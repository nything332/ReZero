// ============ Re:ZERO — Return by Death : orchestration du jeu ============
import * as THREE from 'three';
import { createScene } from './scene.js';
import { createWorld } from './world.js';
import { createPlayer } from './player.js';
import { createEnemyManager } from './enemies.js';
import { createFX } from './fx.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';
import { loadAssets } from './assets.js';
import { terrainHeight, clamp, damp } from './utils.js';

// ------------------------------------------------------------------
// Initialisation
// ------------------------------------------------------------------
const app = document.getElementById('app');
const sceneApi = createScene(app);
const { scene, camera, renderer } = sceneApi;

const fx = createFX();
fx.attach(scene);

const audio = createAudio();
const ui = createUI();

// Remplis après le chargement des modèles (voir boot)
let world = null;
let player = null;
let enemies = null;

function onEnemyKilled(e) {
  ui.setStats({ kills: enemies.kills });
  if (e.isBoss) {
    ui.hideBoss();
    bossShown = false;
    ui.banner('GRAND MABEAST VAINCU', 'TU TES SOUVENU DE CETTE MORT…', 3200);
    fx.particles(new THREE.Vector3(e.group.position.x, e.group.position.y + 3, e.group.position.z), {
      count: 70, color: [0xffd166, 0xffffff, 0xb79bff], speed: 8, up: 5, life: 1.6, size: 1.2, gravity: 3,
    });
  }
}

// ------------------------------------------------------------------
// État du jeu
// ------------------------------------------------------------------
let gameState = 'boot'; // boot | menu | playing | paused | dying
let wave = 0;
let deaths = 0;
let waveBreakT = -1;
const waveStartPos = new THREE.Vector3(0, 0, 0);
let hitstopT = 0;
let firstFrame = true;
let lastAttackTime = -10;

const keys = { f: false, b: false, l: false, r: false, sprint: false };
const input = { f: false, b: false, l: false, r: false, sprint: false, ax: 0, ay: 0 };

let camYaw = 0.75;
let camPitch = 0.3;
let camDist = 8.2;
let menuAngle = 0.6;
let mouseHeld = false;
let dragging = false;
let downX = 0, downY = 0, lastX = 0, lastY = 0;
let bossShown = false;

// ------------------------------------------------------------------
// Entrées clavier
// ------------------------------------------------------------------
const KEYMAP = {
  KeyW: 'f', ArrowUp: 'f',
  KeyS: 'b', ArrowDown: 'b',
  KeyA: 'l', ArrowLeft: 'l',
  KeyD: 'r', ArrowRight: 'r',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
};

function togglePause() {
  if (gameState === 'playing') {
    gameState = 'paused';
    ui.showPause();
    releaseKeys();
    resetTouch();
  } else if (gameState === 'paused') {
    gameState = 'playing';
    ui.hidePause();
    audio.resume();
  }
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();

  const k = KEYMAP[e.code];
  if (k) keys[k] = true;

  if (e.repeat) return;

  if (e.code === 'Space' && gameState === 'playing') {
    player.startRoll(camYaw);
  } else if (e.code === 'Escape') {
    togglePause();
  } else if (e.code === 'KeyM') {
    const muted = audio.toggleMute();
    ui.toastMsg(muted ? 'SON COUPÉ' : 'SON ACTIVÉ', 1200);
  }
});

window.addEventListener('keyup', (e) => {
  const k = KEYMAP[e.code];
  if (k) keys[k] = false;
});

function releaseKeys() {
  keys.f = keys.b = keys.l = keys.r = keys.sprint = false;
}

window.addEventListener('blur', releaseKeys);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && gameState === 'playing') {
    gameState = 'paused';
    ui.showPause();
    releaseKeys();
  }
});

// ------------------------------------------------------------------
// Entrées souris
// ------------------------------------------------------------------
const canvas = renderer.domElement;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || gameState !== 'playing') return;
  mouseHeld = true;
  dragging = false;
  downX = lastX = e.clientX;
  downY = lastY = e.clientY;
});

window.addEventListener('mousemove', (e) => {
  if (!mouseHeld || gameState !== 'playing') return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) {
    dragging = true;
    canvas.classList.add('dragging');
  }
  if (dragging) {
    camYaw -= dx * 0.0042;
    camPitch = clamp(camPitch + dy * 0.003, -0.18, 1.2);
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button !== 0) return;
  const wasClick = mouseHeld && !dragging;
  mouseHeld = false;
  dragging = false;
  canvas.classList.remove('dragging');
  if (wasClick && gameState === 'playing') tryAttack();
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  camDist = clamp(camDist + e.deltaY * 0.012, 3.6, 14);
}, { passive: false });

function tryAttack() {
  if (player.startAttack()) {
    lastAttackTime = clock.elapsedTime;
  }
}

// ------------------------------------------------------------------
// Contrôles tactiles (mobile)
// ------------------------------------------------------------------
const touchUI = document.getElementById('touch-ui');
const isTouchUI =
  (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ||
  (('ontouchstart' in window) && window.innerWidth < 1100);

let touchAX = 0;   // joystick : -1 gauche … +1 droite
let touchAY = 0;   // joystick : -1 arrière … +1 avant
let touchSprint = false;
let stickId = null;
let lookId = null;
let stickOx = 0, stickOy = 0;
let lookX = 0, lookY = 0;
let attackHoldTimer = null;
let touchUIVisible = false;

const stickZone = document.getElementById('stick-zone');
const lookZone = document.getElementById('look-zone');
const stickBase = document.getElementById('stick-base');
const stickKnob = document.getElementById('stick-knob');
const STICK_R = 58;

function resetTouch() {
  stickId = null;
  lookId = null;
  touchAX = 0;
  touchAY = 0;
  stickBase.style.display = 'none';
  if (attackHoldTimer) { clearInterval(attackHoldTimer); attackHoldTimer = null; }
}

function findTouch(list, id) {
  for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
  return null;
}

if (isTouchUI) {
  stickZone.addEventListener('touchstart', (e) => {
    if (gameState !== 'playing') return;
    e.preventDefault();
    audio.resume();
    if (stickId !== null) return;
    const t = e.changedTouches[0];
    stickId = t.identifier;
    stickOx = t.clientX;
    stickOy = t.clientY;
    stickBase.style.display = 'block';
    stickBase.style.left = `${stickOx}px`;
    stickBase.style.top = `${stickOy}px`;
    stickKnob.style.left = '65px';
    stickKnob.style.top = '65px';
  }, { passive: false });

  lookZone.addEventListener('touchstart', (e) => {
    if (gameState !== 'playing') return;
    e.preventDefault();
    audio.resume();
    if (lookId !== null) return;
    const t = e.changedTouches[0];
    lookId = t.identifier;
    lookX = t.clientX;
    lookY = t.clientY;
  }, { passive: false });

  window.addEventListener('touchmove', (e) => {
    if (gameState !== 'playing') return;
    const touches = e.changedTouches;
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      if (t.identifier === stickId) {
        let dx = t.clientX - stickOx;
        let dy = t.clientY - stickOy;
        const len = Math.hypot(dx, dy);
        if (len > STICK_R) { dx = (dx / len) * STICK_R; dy = (dy / len) * STICK_R; }
        const base = stickBase.offsetWidth / 2 || 65;
        stickKnob.style.left = `${base + dx}px`;
        stickKnob.style.top = `${base + dy}px`;
        touchAX = dx / STICK_R;
        touchAY = -dy / STICK_R;
        if (Math.hypot(touchAX, touchAY) < 0.2) { touchAX = 0; touchAY = 0; }
      } else if (t.identifier === lookId) {
        const dx = t.clientX - lookX;
        const dy = t.clientY - lookY;
        lookX = t.clientX;
        lookY = t.clientY;
        camYaw -= dx * 0.0048;
        camPitch = clamp(camPitch + dy * 0.0034, -0.18, 1.2);
      }
    }
    if (stickId !== null || lookId !== null) e.preventDefault();
  }, { passive: false });

  const endTouches = (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === stickId) {
        stickId = null;
        touchAX = 0;
        touchAY = 0;
        stickBase.style.display = 'none';
      }
      if (t.identifier === lookId) lookId = null;
    }
  };
  window.addEventListener('touchend', endTouches);
  window.addEventListener('touchcancel', endTouches);

  // ---- Boutons ----
  const btnAttack = document.getElementById('btn-attack');
  const btnRoll = document.getElementById('btn-roll');
  const btnSprint = document.getElementById('btn-sprint');
  const btnPauseT = document.getElementById('btn-pause-t');

  btnAttack.addEventListener('touchstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (gameState !== 'playing') return;
    audio.resume();
    tryAttack();
    if (attackHoldTimer) clearInterval(attackHoldTimer);
    attackHoldTimer = setInterval(() => {
      if (gameState === 'playing') tryAttack();
      else { clearInterval(attackHoldTimer); attackHoldTimer = null; }
    }, 340);
  }, { passive: false });
  const stopAttackHold = (e) => {
    e.preventDefault();
    if (attackHoldTimer) { clearInterval(attackHoldTimer); attackHoldTimer = null; }
  };
  btnAttack.addEventListener('touchend', stopAttackHold, { passive: false });
  btnAttack.addEventListener('touchcancel', stopAttackHold, { passive: false });

  btnRoll.addEventListener('touchstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (gameState !== 'playing') return;
    audio.resume();
    player.startRoll(camYaw);
  }, { passive: false });

  btnSprint.addEventListener('touchstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (gameState !== 'playing') return;
    touchSprint = !touchSprint;
    btnSprint.classList.toggle('active', touchSprint);
  }, { passive: false });

  btnPauseT.addEventListener('touchstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
    togglePause();
  }, { passive: false });

  // taper sur l'écran de pause pour reprendre
  document.getElementById('pause-overlay').addEventListener('click', () => {
    if (gameState === 'paused') togglePause();
  });
}

// ------------------------------------------------------------------
// Début de partie
// ------------------------------------------------------------------
document.getElementById('btn-play').addEventListener('click', () => {
  audio.init();
  audio.resume();
  audio.startMusic();
  audio.click();
  ui.hideTitle();
  ui.showHUD();
  gameState = 'playing';
  releaseKeys();
  startWave(1);
});

function startWave(n) {
  wave = n;
  waveBreakT = -1;
  waveStartPos.copy(player.pos);
  enemies.startWave(n, player.pos);
  const isBoss = n % 4 === 0;
  ui.setStats({ wave: n, kills: enemies.kills });
  ui.banner(`VAGUE ${n}`, isBoss ? 'QUELQUE CHOSE DE GÉANT APPROCHE…' : 'LES MABEASTS APPROCHENT', 2500);
  audio.wave();
}

// ------------------------------------------------------------------
// Caméra
// ------------------------------------------------------------------
const focus = new THREE.Vector3();
const offset = new THREE.Vector3();

function updateCamera(dt) {
  if (gameState === 'menu') {
    menuAngle += dt * 0.14;
    const p = player.pos;
    camera.position.set(
      p.x + Math.sin(menuAngle) * 9.5,
      p.y + 3.9,
      p.z + Math.cos(menuAngle) * 9.5
    );
    camera.lookAt(p.x, p.y + 1.45, p.z);
    if (Math.abs(camera.fov - 60) > 0.05) {
      camera.fov = damp(camera.fov, 60, 6, dt);
      camera.updateProjectionMatrix();
    }
    return;
  }

  focus.set(player.pos.x, player.pos.y + 1.55, player.pos.z);
  offset.set(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch)
  ).multiplyScalar(camDist);
  camera.position.copy(focus).add(offset);

  // ne pas passer sous le terrain
  const gh = terrainHeight(camera.position.x, camera.position.z) + 0.65;
  if (camera.position.y < gh) camera.position.y = gh;

  // FOV dynamique en sprint
  const sprinting = input.sprint && player.speed > 4.5;
  const targetFov = sprinting ? 66.5 : 60;
  if (Math.abs(camera.fov - targetFov) > 0.03) {
    camera.fov = damp(camera.fov, targetFov, 5, dt);
    camera.updateProjectionMatrix();
  }

  camera.lookAt(focus);
  fx.applyShake(camera, dt);
}

// ------------------------------------------------------------------
// Boucle principale
// ------------------------------------------------------------------
const clock = new THREE.Clock();
const headTmp = new THREE.Vector3();

function loop() {
  const rawDt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  let dt = rawDt;

  // hitstop (ralenti bref à l'impact)
  if (hitstopT > 0) {
    hitstopT -= rawDt;
    dt *= 0.12;
  }

  const active = gameState !== 'paused';

  if (active) {
    // copie de l'input (seulement en jeu)
    if (gameState === 'playing') {
      input.f = keys.f; input.b = keys.b; input.l = keys.l;
      input.r = keys.r; input.sprint = keys.sprint || touchSprint;
      input.ax = touchAX; input.ay = touchAY;
    } else {
      input.f = input.b = input.l = input.r = input.sprint = false;
      input.ax = 0; input.ay = 0;
    }

    // afficher / masquer les commandes tactiles
    if (isTouchUI) {
      const vis = gameState === 'playing';
      if (vis !== touchUIVisible) {
        touchUIVisible = vis;
        touchUI.classList.toggle('hidden', !vis);
        if (!vis) resetTouch();
      }
    }

    world.update(time, dt, player.pos);

    if (gameState === 'playing' || gameState === 'dying' || gameState === 'menu') {
      player.update(dt, input, camYaw, time);
    }

    if (gameState === 'playing') {
      // attaque maintenue (clic maintenu sans déplacer)
      if (mouseHeld && !dragging && time - lastAttackTime > 0.36) tryAttack();

      // coup d'épée -> résolution
      const side = player.consumeSlash();
      if (side) {
        fx.slash(
          new THREE.Vector3(player.pos.x, player.pos.y + 0.95, player.pos.z),
          player.facing,
          side
        );
        const { range, halfAngle } = player.attackInfo;
        const combo = player.state.comboCount;
        const dmg = combo % 3 === 0 && combo > 0 ? 34 : 24;
        const kb = { x: Math.sin(player.facing), z: Math.cos(player.facing) };
        const hits = enemies.meleeHit(player.pos, player.facing, dmg, halfAngle, range, kb);
        if (hits > 0) {
          audio.hit();
          if (combo % 3 === 0 && combo > 0) audio.crit();
          fx.addShake(0.32);
          hitstopT = 0.055;
        }
      }

      // ennemis
      const prevHp = player.hp;
      enemies.update(dt, time);
      if (player.hp < prevHp) {
        ui.hitFlash();
        player.headPos(headTmp);
        fx.damageNumber(headTmp, String(Math.round(prevHp - player.hp)), 'player-hurt');
      }

      // mort
      if (player.isDead) {
        startDeath();
      }

      // fin de vague
      if (waveBreakT < 0 && enemies.activeCount() === 0 && enemies.queueEmpty && wave > 0) {
        waveBreakT = 2.3;
        ui.banner(`VAGUE ${wave} TERMINÉE`, 'RESPIRATION…  +30 PV', 2100);
        player.heal(30);
        ui.setHP(player.hp, player.maxHp);
        audio.heal();
        fx.particles(player.headPos(headTmp).clone(), {
          count: 24, color: [0x7dffb0, 0xd7ffe9], speed: 2.5, up: 3.5, life: 1.1, size: 0.5, gravity: -2,
        });
      }
      if (waveBreakT > 0) {
        waveBreakT -= rawDt;
        if (waveBreakT <= 0) startWave(wave + 1);
      }
    } else if (gameState === 'dying') {
      enemies.update(dt, time);
    }

    fx.update(dt, camera);
  }

  // HUD
  if (gameState === 'playing' || gameState === 'dying') {
    ui.setHP(player.hp, player.maxHp);
    const boss = enemies.boss;
    if (boss && !boss.dead) {
      if (!bossShown) {
        bossShown = true;
        ui.showBoss('GRAND MABEAST');
        audio.bossRoar();
      }
      ui.setBossHP(boss.hp / boss.maxHp);
    } else if (bossShown) {
      bossShown = false;
      ui.hideBoss();
    }
  }

  updateCamera(active ? dt : 0);
  sceneApi.updateEnvironment(player.pos, time, rawDt);
  sceneApi.render(rawDt);

  if (firstFrame) {
    firstFrame = false;
    setTimeout(() => {
      ui.hideLoader();
      ui.showTitle();
      gameState = 'menu';
    }, 450);
  }
}

// ------------------------------------------------------------------
// Séquence Return by Death
// ------------------------------------------------------------------
function startDeath() {
  gameState = 'dying';
  deaths++;
  ui.setStats({ deaths });
  ui.showDeath(deaths);
  ui.hideBoss();
  fx.addShake(1.3);
  player.headPos(headTmp);
  fx.particles(headTmp, {
    count: 70, color: [0x9a5cff, 0xd7b3ff, 0xffffff, 0x6d28d9],
    speed: 6, up: 4.5, life: 1.7, size: 1.0, gravity: 1.5,
  });
  fx.shockwave(player.pos, 6, 0xa66bff);
  audio.stopMusic();

  setTimeout(() => {
    enemies.clearAll();
    bossShown = false;
    ui.hideBoss();
    player.respawn(waveStartPos);
    startWave(wave);
    ui.hideDeath();
    ui.setHP(player.hp, player.maxHp);
    gameState = 'playing';
    audio.startMusic();
    ui.toastMsg('LE TEMPS EST REVENU EN ARRIÈRE', 2400);
  }, 4200);
}

// ------------------------------------------------------------------
// Démarrage : chargement des modèles 3D réels puis boucle
// ------------------------------------------------------------------
async function boot() {
  ui.setLoading('Chargement des modèles 3D… 0%');
  const assets = await loadAssets('/models/', (p) => {
    ui.setLoading(`Chargement des modèles 3D… ${Math.round(p * 100)}%`);
  });

  world = createWorld(scene, assets);
  player = createPlayer(scene, fx, audio, assets);
  player.respawn(new THREE.Vector3(0, 0, 0));
  enemies = createEnemyManager(scene, fx, audio, assets);
  enemies.setPlayer(player);
  enemies.setOnKill(onEnemyKilled);

  renderer.setAnimationLoop(loop);
  console.log('[Re:ZERO] Modèles 3D chargés — bonne chance, Subaru.');
}

boot().catch((err) => {
  console.error('[Re:ZERO] Échec du chargement :', err);
  ui.setLoading('Erreur de chargement des modèles… recharge la page.');
});

// PWA : service worker (uniquement sur build de production)
if (import.meta.env.PROD && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
