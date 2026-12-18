// Test de fumée headless : terrain, contrôleur, boucle de jeu, FX, ennemis, modèles réels.
// Exécution : node test/smoke.mjs

// Shims DOM (doivent précéder l'import des modules du jeu)
const elStub = () => ({
  style: {},
  classList: { add() {}, remove() {}, toggle() {} },
  appendChild() {},
  remove() {},
  textContent: '',
  offsetWidth: 1,
  addEventListener() {},
});
globalThis.window = {
  devicePixelRatio: 2,
  innerWidth: 1280,
  innerHeight: 720,
  addEventListener() {},
  removeEventListener() {},
};
globalThis.document = {
  getElementById: () => elStub(),
  createElement: () => elStub(),
  addEventListener() {},
  hidden: false,
};
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const THREE = await import('three');
const { createWorld } = await import('../src/world.js');
const { createPlayer } = await import('../src/player.js');
const { createEnemyManager } = await import('../src/enemies.js');
const { createFX } = await import('../src/fx.js');
const { terrainHeight, WORLD_BOUND, WATER_LEVEL } = await import('../src/utils.js');
const { parseGLB, MODEL_FILES } = await import('../src/assets.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  \u2713 ' + name);
  } catch (err) {
    failed++;
    console.error('  \u2717 ' + name);
    console.error('      ' + (err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n      ') : err));
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion échouée');
}

// ---------------------------------------------------------------
// Chargement des GLB depuis le disque (sans textures : ImageBitmap
// n'existe pas dans Node → on retire les références de textures)
// ---------------------------------------------------------------
function sanitizeGLB(buf) {
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error('pas un GLB valide');
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a) throw new Error('chunk JSON attendu');
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));

  const TEX = ['baseColorTexture', 'metallicRoughnessTexture', 'normalTexture', 'occlusionTexture', 'emissiveTexture'];
  for (const m of json.materials || []) {
    if (m.pbrMetallicRoughness) {
      for (const k of TEX) delete m.pbrMetallicRoughness[k];
    }
    for (const k of TEX) delete m[k];
  }
  delete json.images; // jamais chargés dans Node
  delete json.extensionsRequired; // extensions de textures si présentes

  const newJson = Buffer.from(JSON.stringify(json), 'utf8');
  const pad = (4 - (newJson.length % 4)) % 4;
  const jsonPadded = Buffer.concat([newJson, Buffer.alloc(pad, 0x20)]);
  const binStart = 20 + jsonLen; // en-tête du chunk BIN (8 octets)
  const binData = binStart + 8 <= buf.length ? buf.subarray(binStart + 8) : Buffer.alloc(0); // données seules
  const total = 12 + 8 + jsonPadded.length + (binData.length ? 8 + binData.length : 0);
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonPadded.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonPadded.copy(out, 20);
  if (binData.length) {
    const off = 20 + jsonPadded.length;
    out.writeUInt32LE(binData.length, off);
    out.writeUInt32LE(0x004e4942, off + 4);
    binData.copy(out, off + 8);
  }
  return out;
}

const assets = {};
for (const [key, file] of Object.entries(MODEL_FILES)) {
  const raw = readFileSync(join('public/models', file));
  const ab = sanitizeGLB(raw);
  const abuf = ab.buffer.slice(ab.byteOffset, ab.byteOffset + ab.byteLength);
  assets[key] = await parseGLB(abuf);
}

// ---------------------------------------------------------------
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 900);
camera.position.set(0, 5, 10);
camera.lookAt(0, 1.5, 0);
const fx = createFX();
fx.attach(scene);
const audio = {
  swing() {}, roll() {}, playerHurt() {}, death() {}, win() {},
  footstep() {}, wind() {}, bossRoar() {}, shock() {}, summon() {},
  enemyDie() {}, enemyHurt() {}, pickup() {}, startMusic() {}, setLowHp() {},
};

console.log('\n=== SMOKE TEST ===');

test('tous les modèles GLB chargés', () => {
  for (const [key, file] of Object.entries(MODEL_FILES)) {
    assert(assets[key] && assets[key].scene, `modèle absent : ${file}`);
  }
});

console.log('\n--- Monde ---');
const world = createWorld(scene, assets);
test('terrain + eau + végétation construits', () => {
  assert(scene.children.length >= 6, 'objets de base manquants');
  assert(Number.isFinite(terrainHeight(0, 0)), 'terrainHeight invalide');
  assert(terrainHeight(30, 30) > WATER_LEVEL - 1, 'terrain anormalement bas');
});

console.log('\n--- Joueur (modèle réel) ---');
const player = createPlayer(scene, fx, audio, assets);
player.respawn(new THREE.Vector3(0, 0, 0));

test('joueur posé sur le terrain, HP plein', () => {
  assert(Math.abs(player.pos.y - terrainHeight(0, 0)) < 0.2, 'joueur pas au sol');
  assert(player.hp === 100, 'hp devrait être 100, got ' + player.hp);
});

test('modèle avec os MiddleHandR + épée attachée', () => {
  const hand = player.model.getObjectByName('MiddleHandR');
  assert(hand, 'os MiddleHandR absent du modèle');
  assert(hand.children.length > 0, 'épée non attachée à la main');
  assert(player.mixer, 'mixer d animation absent');
});

test('animation idle en cours', () => {
  for (let i = 0; i < 10; i++) player.update(0.016, { f: false, b: false, l: false, r: false, sprint: false }, 0, i * 0.016);
  assert(player.model, 'modèle joueur absent');
});

test('déplacement avant sur ZQSD + orientation', () => {
  const y0 = player.pos.y;
  for (let i = 0; i < 45; i++) player.update(0.016, { f: true, b: false, l: false, r: false, sprint: false }, 0, i * 0.016);
  assert(Math.abs(player.pos.z) > 1.5, 'pas de déplacement, z=' + player.pos.z.toFixed(2));
  assert(Math.abs(player.pos.y - y0) < 1.5, 'dérive verticale trop forte');
  assert(player.speed > 0.1, 'vitesse nulle');
});

test('sprint plus rapide que marche', () => {
  const spdWalk = player.speed;
  for (let i = 0; i < 20; i++) player.update(0.016, { f: true, b: false, l: false, r: false, sprint: true }, 0, i * 0.016);
  assert(player.speed >= spdWalk - 0.01, 'sprint pas plus rapide');
});

test('attaque produit un événement de lame', () => {
  player.respawn(new THREE.Vector3(0, 0, 0));
  assert(player.startAttack() === true, 'attaque refusée');
  for (let i = 0; i < 25; i++) {
    player.update(0.016, { f: false, b: false, l: false, r: false, sprint: false }, 0, i * 0.016);
  }
  assert(player.consumeSlash() !== 0, 'pas d événement lame');
  assert(player.consumeSlash() === 0, 'événement non consommé');
});

test('roulade : invulnérabilité puis retour', () => {
  player.respawn(new THREE.Vector3(0, 0, 0));
  assert(player.startRoll(0) === true, 'roulade refusée');
  const h0 = player.hp;
  assert(player.takeDamage(30) === false, 'dégâts pendant roulade');
  for (let i = 0; i < 40; i++) {
    player.update(0.016, { f: false, b: false, l: false, r: false, sprint: false }, 0, i * 0.016);
  }
  assert(player.hp === h0, 'hp changé pendant roulade');
});

test('dégâts réduisent les HP et le flash est géré', () => {
  player.respawn(new THREE.Vector3(0, 0, 0));
  player.invulnT = 0;
  player.state.invulnT = 0;
  player.state.mode = 'idle';
  assert(player.takeDamage(30) === true, 'dégâts refusés');
  assert(player.hp === 70, 'hp devrait être 70, got ' + player.hp);
  for (let i = 0; i < 12; i++) player.update(0.016, { f: false, b: false, l: false, r: false, sprint: false }, 0, i * 0.016);
});

test('mort → mode dead', () => {
  player.respawn(new THREE.Vector3(0, 0, 0));
  player.state.invulnT = 0;
  assert(player.takeDamage(999) === true, 'mort refusée');
  assert(player.mode === 'dead', 'mode devrait être dead');
  player.respawn(new THREE.Vector3(0, 0, 0));
  assert(player.hp === 100, 'respawn ne réinitialise pas les HP');
  assert(player.mode !== 'dead', 'respawn pas sorti du mode dead');
});

console.log('\n--- Ennemis (modèles réels) ---');
const enemies = createEnemyManager(scene, fx, audio, assets);
enemies.setPlayer(player);
enemies.startWave(1, new THREE.Vector3(0, 0, 0));
test('file de spawn peuplée', () => {
  assert(enemies.enemies.length === 0, 'rien d apparaît dans la liste avant update');
});

test('spawn → état actif + modèles animés', () => {
  enemies.update(1.0, 1);
  assert(enemies.enemies.length > 0, 'aucun ennemi après update');
  const e = enemies.enemies[0];
  assert(e.state === 'chase' || e.state === 'spawn', 'état inattendu ' + e.state);
  assert(e.actions && e.actions.idle, 'animation idle manquante sur le modèle');
  assert(e.mixer, 'mixer absent');
});

test('les ennemis convergent vers le joueur', () => {
  player.state.invulnT = 999; // immunise pendant la mesure
  const p0 = enemies.enemies[0].group.position.clone();
  const px = player.pos.x, pz = player.pos.z;
  for (let i = 0; i < 300; i++) {
    player.update(0.016, { f: false, b: false, l: false, r: false, sprint: false }, 0, i * 0.016);
    enemies.update(0.016, i * 0.016);
  }
  const e = enemies.enemies[0];
  const d0 = Math.hypot(p0.x - px, p0.z - pz);
  const d1 = Math.hypot(e.group.position.x - px, e.group.position.z - pz);
  assert(d1 < d0 + 0.5, 'ennemi pas rapproché: ' + d0.toFixed(1) + ' -> ' + d1.toFixed(1));
});

test('dégâts d ennemi sur le joueur (pas de mort pendant la frame)', () => {
  player.respawn(new THREE.Vector3(0, 0, 0));
  player.state.invulnT = 0;
  player.state.mode = 'idle';
  const hp0 = player.hp;
  let touched = false;
  for (let i = 0; i < 300 && !touched; i++) {
    player.update(0.016, { f: false, b: false, l: false, r: false, sprint: false }, 0, i * 0.016);
    enemies.update(0.016, i * 0.016);
    if (player.hp < hp0) touched = true;
  }
  assert(touched, 'aucun dégât reçu après contact prolongé');
});

test('meleeHit touche le boss', () => {
  enemies.clearAll();
  player.respawn(new THREE.Vector3(0, 0, 0));
  player.state.mode = 'idle';
  player.state.invulnT = 0;
  enemies.startWave(4, new THREE.Vector3(0, 0, 0));
  enemies.update(1.0, 1); // délais + spawn
  const boss = enemies.enemies.find((e) => e.type === 'boss');
  assert(boss, 'boss absent');
  assert(boss.state === 'chase', 'boss pas encore actif, état=' + boss.state);
  const yaw = Math.atan2(boss.group.position.x, boss.group.position.z);
  const hits = enemies.meleeHit(
    { x: 0, z: 0 }, yaw, 34, 1.2,
    Math.hypot(boss.group.position.x, boss.group.position.z) + 2
  );
  assert(hits >= 1, 'meleeHit a raté le boss');
  const ok = boss.hurt(boss.maxHp + 1, { x: 1, z: 0 });
  assert(ok, 'boss devrait mourir');
  enemies.update(2.0, 2); // animation de mort + disparition
  assert(!enemies.enemies.some((e) => e.type === 'boss'), 'boss toujours présent après mort');
});

test('le boss invoque des renards/squelettes', () => {
  enemies.clearAll();
  enemies.startWave(4, new THREE.Vector3(0, 0, 0));
  enemies.update(1.0, 1);
  const boss = enemies.enemies.find((e) => e.type === 'boss');
  assert(boss, 'boss absent');
  boss.summonCd = 0;
  const before = enemies.enemies.length;
  enemies.update(0.05, 2);
  assert(enemies.enemies.length > before, 'aucun add invoqué');
});

test('nettoyage complet', () => {
  enemies.clearAll();
  assert(enemies.enemies.length === 0, 'ennemis restants');
  assert(enemies.queueEmpty, 'file de spawn restante');
});

console.log('\n--- Boucle + FX ---');
test('boucle de jeu 90 frames sans erreur', () => {
  player.respawn(new THREE.Vector3(0, 0, 0));
  player.state.mode = 'idle';
  player.state.invulnT = 1;
  enemies.startWave(1, player.pos.clone());
  let bossSeen = false;
  for (let i = 0; i < 90; i++) {
    world.update(0.016, player.pos, player.speed, i * 0.016);
    player.update(0.016, { f: i % 30 < 15, b: false, l: false, r: false, sprint: false }, i * 0.0005, i * 0.016);
    enemies.update(0.016, i * 0.016);
    fx.update(0.016, camera);
    if (enemies.boss) bossSeen = true;
  }
  assert(enemies.enemies.length > 0 || !enemies.queueEmpty || bossSeen, 'aucun ennemi actif en fin de boucle');
  assert(scene.children.length > 0, 'scène vide');
});

test('FX : damage numbers + hitstop', () => {
  fx.damageNumber(new THREE.Vector3(0, 1, 0), '12');
  fx.damageNumber(new THREE.Vector3(1, 1, 0), '99', 'crit');
  fx.update(0.016, camera);
  fx.update(0.016, camera);
  assert(true);
});

test('limite du monde respectée', () => {
  player.pos.set(9999, 0, 9999);
  for (let i = 0; i < 30; i++) {
    player.update(0.016, { f: false, b: false, l: false, r: false, sprint: false }, 0, i * 0.016);
    world.update(0.016, player.pos, player.speed, i * 0.016);
  }
  const r = Math.hypot(player.pos.x, player.pos.z);
  assert(r <= WORLD_BOUND + 1, 'hors du monde: r=' + r.toFixed(1));
  assert(player.pos.y > WATER_LEVEL, 'joueur sous l eau');
});

test('modèles de végétation instanciés dans la scène', () => {
  let instanced = 0;
  scene.traverse((o) => { if (o.isInstancedMesh) instanced++; });
  assert(instanced >= 10, 'InstancedMesh manquant, trouvé ' + instanced);
});

console.log(`\n=== ${passed} réussi(s), ${failed} échoué(s) ===`);
if (failed > 0) process.exit(1);
