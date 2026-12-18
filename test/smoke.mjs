// Test de fumée headless : simule le cœur du jeu sans WebGL ni navigateur.
// Usage : node test/smoke.mjs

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

const THREE = await import('three');
const { createWorld } = await import('../src/world.js');
const { createPlayer } = await import('../src/player.js');
const { createEnemyManager } = await import('../src/enemies.js');
const { createFX } = await import('../src/fx.js');
const { createAudio } = await import('../src/audio.js');
const { createUI } = await import('../src/ui.js');
const { terrainHeight, WORLD_BOUND, WATER_LEVEL } = await import('../src/utils.js');

let failures = 0;
function check(cond, msg) {
  if (cond) {
    console.log(`  ✓ ${msg}`);
  } else {
    failures++;
    console.error(`  ✗ ÉCHEC : ${msg}`);
  }
}

// ---------- 1. Terrain ----------
console.log('\n[1] Terrain');
{
  let finite = true;
  let min = Infinity, max = -Infinity;
  for (let x = -220; x <= 220; x += 7) {
    for (let z = -220; z <= 220; z += 7) {
      const h = terrainHeight(x, z);
      if (!Number.isFinite(h)) finite = false;
      min = Math.min(min, h); max = Math.max(max, h);
    }
  }
  check(finite, 'hauteurs toutes finies');
  check(min < WATER_LEVEL, `lac présent (min=${min.toFixed(2)} < eau=${WATER_LEVEL})`);
  check(max > 4, `collines présentes (max=${max.toFixed(2)})`);
  const spawn = terrainHeight(0, 0);
  check(Math.abs(spawn) < 1.5, `point d'apparition quasi plat (h=${spawn.toFixed(2)})`);
}

// ---------- 2. Construction du monde ----------
console.log('\n[2] Monde');
const scene = new THREE.Scene();
const fx = createFX();
fx.attach(scene);
const world = createWorld(scene);
check(true, 'monde construit (terrain, eau, herbe, arbres, rochers, fleurs, baleine, lucioles)');

const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 900);
camera.position.set(0, 5, 10);
camera.lookAt(0, 1.5, 0);

// ---------- 3. Joueur + ennemis ----------
console.log('\n[3] Joueur & ennemis');
const ui = createUI();
const audio = createAudio();
const player = createPlayer(scene, fx, audio);
player.respawn(new THREE.Vector3(0, 0, 0));
const enemies = createEnemyManager(scene, fx, audio);
enemies.setPlayer(player);
enemies.setOnKill(() => {});

const startPos = player.pos.clone();
const input = { f: true, b: false, l: false, r: false, sprint: true };
let time = 0;
const dt = 1 / 60;

// ---------- 4. Simulation de 45 s avec combat ----------
console.log('\n[4] Simulation 45 s (vague 1 + combat)');
enemies.startWave(1, player.pos);
let attacks = 0, totalHits = 0, spawned = 0, maxAlive = 0;
const seenTypes = new Set();

for (let i = 0; i < 60 * 45; i++) {
  time += dt;
  world.update(time, dt, player.pos);

  // vise le plus proche
  let nearest = null, nd = Infinity;
  for (const e of enemies.enemies) {
    if (e.dead || e.state === 'spawn') continue;
    const d = Math.hypot(e.group.position.x - player.pos.x, e.group.position.z - player.pos.z);
    if (d < nd) { nd = d; nearest = e; }
  }
  let camYaw = 0.7;
  if (nearest) {
    const a = Math.atan2(nearest.group.position.x - player.pos.x, nearest.group.position.z - player.pos.z);
    camYaw = a + Math.PI;
  }

  player.update(dt, input, camYaw, time);
  if (i % 24 === 0 && player.startAttack()) attacks++;
  const side = player.consumeSlash();
  if (side) {
    const { range, halfAngle } = player.attackInfo;
    totalHits += enemies.meleeHit(player.pos, player.facing, 24, halfAngle, range,
      { x: Math.sin(player.facing), z: Math.cos(player.facing) });
  }
  enemies.update(dt, time);
  fx.update(dt, camera);
  maxAlive = Math.max(maxAlive, enemies.activeCount());

  if (enemies.enemies.length > spawned) {
    for (let k = spawned; k < enemies.enemies.length; k++) seenTypes.add(enemies.enemies[k].type);
    spawned = enemies.enemies.length;
  }

  if (!Number.isFinite(player.pos.x) || !Number.isFinite(player.pos.y) || !Number.isFinite(player.pos.z)) {
    check(false, `position joueur NaN à l'instant ${i}`);
    break;
  }
  for (const e of enemies.enemies) {
    if (!Number.isFinite(e.group.position.x) || !Number.isFinite(e.group.position.y)) {
      check(false, `position ennemi NaN (${e.type}) à l'instant ${i}`);
      break;
    }
  }
}

check(player.pos.distanceTo(startPos) > 1, `le joueur se déplace (Δ=${player.pos.distanceTo(startPos).toFixed(1)} m)`);
check(maxAlive >= 5, `${maxAlive} ennemis en même temps (vague 1)`);
check(seenTypes.has('slime'), 'limaces apparues');
check(attacks > 10, `${attacks} attaques lancées`);
check(totalHits > 0, `${totalHits} coups portés`);
check(enemies.kills > 0, `${enemies.kills} ennemis tués`);
check(player.hp < 100 || enemies.kills > 0, `le joueur a interagi (PV=${player.hp})`);

// ---------- 5. Dégâts, mort, respawn ----------
console.log('\n[5] Dégâts / mort / respawn');
const hpBefore = player.hp;
player.takeDamage(15, new THREE.Vector3(player.pos.x + 1, 0, player.pos.z));
check(player.hp === hpBefore - 15, `dégâts appliqués (${hpBefore} → ${player.hp})`);
check(player.takeDamage(10, null) === false, 'invulnérabilité après coup');
for (let i = 0; i < 90; i++) player.update(dt, input, 0, time += dt);

player.takeDamage(9999, new THREE.Vector3(1, 0, 0));
check(player.isDead, 'mort du joueur déclenchée');
player.respawn(new THREE.Vector3(0, 0, 0));
check(player.hp === 100, 'résurrection à PV pleins');
check(player.mode !== 'dead', 'état vivant restauré');

// ---------- 6. Vague de boss ----------
console.log('\n[6] Vague de boss (vague 4)');
enemies.clearAll();
enemies.startWave(4, player.pos);
for (let i = 0; i < 60 * 8; i++) {
  time += dt;
  player.update(dt, { f: false, b: false, l: false, r: false, sprint: false }, 0.7, time);
  enemies.update(dt, time);
  fx.update(dt, camera);
}
check(!!enemies.boss, 'boss apparu');
check(enemies.activeCount() >= 5, `boss + ${enemies.activeCount() - 1} adds`);
if (enemies.boss) {
  const b = enemies.boss;
  check(b.hp === b.maxHp && b.maxHp === 850, `PV du boss (${b.hp}/${b.maxHp})`);
  // frappe le boss
  const hitsBefore = enemies.kills;
  for (let k = 0; k < 60; k++) {
    b.hurt(50, { x: 1, z: 0 });
  }
  check(b.dead || b.hp < b.maxHp, 'le boss encaisse des dégâts');
}

// ---------- 7. Limites du monde ----------
console.log('\n[7] Limites & robustesse');
player.respawn(new THREE.Vector3(0, 0, 0));
player.root.position.set(999, 0, 999);
for (let i = 0; i < 30; i++) player.update(dt, { f: false, b: false, l: false, r: false, sprint: false }, 0, time += dt);
const r = Math.hypot(player.pos.x, player.pos.z);
check(r <= WORLD_BOUND + 0.5, `joueur maintenu dans le monde (r=${r.toFixed(1)} ≤ ${WORLD_BOUND})`);

// roulade
player.respawn(new THREE.Vector3(0, 0, 0));
check(player.startRoll(0) === true, 'esquive déclenchée');
let rollOk = true;
for (let i = 0; i < 60; i++) {
  player.update(dt, { f: false, b: false, l: false, r: false, sprint: false }, 0, time += dt);
  if (!Number.isFinite(player.pos.x)) rollOk = false;
}
check(rollOk && player.mode !== 'roll', 'roulade complète sans NaN');

// ---------- Bilan ----------
console.log(`\n${failures === 0 ? '✅ TOUS LES TESTS PASSENT' : `❌ ${failures} ÉCHEC(S)`}\n`);
process.exit(failures === 0 ? 0 : 1);
