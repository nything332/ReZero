// ============ Joueur : Subaru — modèle GLB réel + contrôleur ============
import * as THREE from 'three';
import { terrainHeight, WORLD_BOUND, clamp, lerp, damp, dampAngle, TAU } from './utils.js';
import { normalizeModel } from './assets.js';

const MAX_HP = 100;
const WALK_SPEED = 4.6;
const SPRINT_SPEED = 7.6;
const ROLL_SPEED = 11.5;
const ROLL_DUR = 0.5;
const ROLL_CD = 0.85;
const ATTACK_DUR = 0.55;
const ATTACK_HIT_T = 0.24;
const ATTACK_RANGE = 3.0;
const ATTACK_HALF_ANGLE = 1.32;

// ------------------------------------------------------------------
// Épée (prop) — tenue par l'os MiddleHand.R du modèle
// ------------------------------------------------------------------
function buildSword() {
  const g = new THREE.Group();
  const matMetal = new THREE.MeshStandardMaterial({
    color: 0xd6dde8, roughness: 0.24, metalness: 0.88,
    emissive: 0x1b2c4a, emissiveIntensity: 0.4,
  });
  const matGuard = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.75 });
  const matGrip = new THREE.MeshStandardMaterial({ color: 0x2b2b33, roughness: 0.85 });

  const add = (geo, mat, y) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.castShadow = true;
    g.add(m);
    return m;
  };
  add(new THREE.CylinderGeometry(0.022, 0.024, 0.19, 8), matGrip, -0.05);
  add(new THREE.SphereGeometry(0.034, 10, 8), matGuard, -0.15);
  add(new THREE.BoxGeometry(0.19, 0.035, 0.06), matGuard, 0.06);
  add(new THREE.BoxGeometry(0.045, 0.78, 0.105), matMetal, 0.47);
  const tip = add(new THREE.ConeGeometry(0.055, 0.14, 4), matMetal, 0.93);
  tip.rotation.y = Math.PI / 4;
  tip.scale.set(0.82, 1, 1.9);
  add(new THREE.BoxGeometry(0.012, 0.74, 0.115), matGuard, 0.47);
  return g;
}

// ------------------------------------------------------------------
export function createPlayer(scene, fx, audio, assets) {
  const root = new THREE.Group(); // position au sol + lacet
  scene.add(root);

  // ---------- Modèle réel ----------
  const gltf = assets.player;
  const src = gltf.scene;
  const model = normalizeModel(src, 1.75); // pieds à y=0, hauteur 1,75 m
  root.add(model);

  // ombre de contact
  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.26, depthWrite: false })
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.02;
  root.add(contact);

  // matériaux + recolorage tracksuit vert de Subaru
  const mats = [];
  model.traverse((o) => {
    if (o.isMesh || o.isSkinnedMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      const apply = (mat) => {
        if (!mats.includes(mat)) mats.push(mat);
        const n = (mat.name || '').toLowerCase();
        if (n.includes('shirt')) mat.color.setHex(0x2f7d4f);
        else if (n.includes('pants')) mat.color.setHex(0x22563a);
        else if (n.includes('hair')) mat.color.setHex(0x15151d);
        else if (n.includes('socks')) mat.color.setHex(0xf2f2f2);
      };
      if (Array.isArray(o.material)) o.material.forEach(apply);
      else apply(o.material);
    }
  });
  const baseEmissive = mats.map((m) => m.emissive.clone());
  const baseEmissiveI = mats.map((m) => m.emissiveIntensity ?? 1);

  // ---------- Épée dans la main droite ----------
  const sword = buildSword();
  const hand = model.getObjectByName('MiddleHandR') || model.getObjectByName('MiddleHand.R')
    || model.getObjectByName('LowerArmR') || model.getObjectByName('LowerArm.R');
  if (hand) {
    sword.position.set(0, 0.04, 0);
    hand.add(sword);
  }

  // ---------- Animations ----------
  const mixer = new THREE.AnimationMixer(model);
  const clips = gltf.animations || [];
  const findClip = (n) => clips.find((c) => c.name === n);
  const A = {};
  const def = {
    idle: 'Man_Idle', walk: 'Man_Walk', run: 'Man_Run',
    slash: 'Man_SwordSlash', punch: 'Man_Punch',
    death: 'Man_Death', jump: 'Man_Jump', sit: 'Man_Sitting',
  };
  for (const [k, n] of Object.entries(def)) {
    const c = findClip(n);
    if (c) A[k] = mixer.clipAction(c);
  }
  const clipDur = (k) => (A[k] ? A[k].getClip().duration : 1);

  let curAnim = '';
  function play(name, { fade = 0.16, once = false, timeScale = 1 } = {}) {
    const next = A[name];
    if (!next) return;
    if (curAnim === name && !once) { next.timeScale = timeScale; return; }
    const cur = A[curAnim];
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.timeScale = timeScale;
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    if (cur && cur !== next) cur.crossFadeTo(next, fade, false);
    curAnim = name;
  }

  const state = {
    hp: MAX_HP,
    maxHp: MAX_HP,
    mode: 'idle', // idle | move | attack | roll | hurt | dead
    attackT: -1,
    attackSide: 1,
    attackHitDone: false,
    comboCount: 0,
    comboTimer: 0,
    rollT: -1,
    rollCD: 0,
    rollDir: new THREE.Vector3(0, 0, 1),
    hurtT: 0,
    deadT: 0,
    slashEvent: false,
    slashSide: 1,
    invulnT: 0,
    speed: 0,
    facing: 0,
    yawTarget: 0,
    vel: new THREE.Vector3(),
    flashT: 0,
  };

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const wish = new THREE.Vector3();

  const groundedPos = (x, z) => terrainHeight(x, z);

  function startAttack() {
    if (state.mode === 'dead' || state.mode === 'roll') return false;
    if (state.mode === 'hurt' && state.hurtT > 0.18) return false;
    if (state.mode === 'attack' && state.attackT < 0.2) return false;

    state.comboTimer = 1.0;
    state.comboCount = state.attackT > 0 ? state.comboCount + 1 : 1;
    state.attackSide = state.comboCount % 2 === 0 ? -1 : 1;
    state.attackT = 0;
    state.attackHitDone = false;
    state.mode = 'attack';
    // vraie animation de coup d'épée, synchronisée sur la fenêtre de dégâts
    play('slash', { fade: 0.07, once: true, timeScale: clipDur('slash') / ATTACK_DUR });
    audio.swing();
    return true;
  }

  function startRoll(camYaw) {
    if (state.mode === 'dead' || state.rollCD > 0) return false;
    if (state.mode === 'roll') return false;
    if (state.mode === 'attack' && state.attackT < 0.26) return false;

    const moving = state.vel.lengthSq() > 1;
    if (moving) state.rollDir.copy(state.vel).setY(0).normalize();
    else state.rollDir.set(-Math.sin(camYaw), 0, -Math.cos(camYaw));
    state.rollT = 0;
    state.rollCD = ROLL_CD;
    state.mode = 'roll';
    state.invulnT = 0.42;
    play('jump', { fade: 0.06, once: true, timeScale: clipDur('jump') / ROLL_DUR });
    audio.roll();
    return true;
  }

  function takeDamage(amount, fromPos) {
    if (state.mode === 'dead') return false;
    if (state.invulnT > 0 || state.mode === 'roll') return false;

    state.hp = Math.max(0, state.hp - amount);
    state.hurtT = 0.42;
    state.invulnT = 0.85;
    state.mode = 'hurt';
    state.flashT = 0.22;

    if (fromPos) {
      const d = new THREE.Vector3().subVectors(root.position, fromPos).setY(0);
      if (d.lengthSq() < 0.0001) d.set(0, 0, 1);
      d.normalize().multiplyScalar(4.2);
      state.vel.add(d);
    }
    audio.playerHurt();
    fx.addShake(0.5);
    if (state.hp <= 0) {
      state.mode = 'dead';
      state.deadT = 0;
      play('death', { fade: 0.12, once: true });
      audio.death();
    }
    return true;
  }

  function heal(amount) {
    state.hp = Math.min(state.maxHp, state.hp + amount);
  }

  function respawn(pos) {
    state.hp = state.maxHp;
    state.mode = 'idle';
    state.attackT = -1;
    state.rollT = -1;
    state.rollCD = 0;
    state.hurtT = 0;
    state.deadT = 0;
    state.invulnT = 0.6;
    state.vel.set(0, 0, 0);
    state.flashT = 0;
    model.rotation.set(0, 0, 0);
    model.position.y = 0;
    root.position.copy(pos);
    root.position.y = groundedPos(pos.x, pos.z);
    state.facing = root.rotation.y;
    curAnim = '';
    play('idle', { fade: 0 });
  }

  function consumeSlash() {
    if (state.slashEvent) {
      state.slashEvent = false;
      return state.slashSide;
    }
    return 0;
  }

  // ---------- Mise à jour ----------
  function update(dt, input, camYaw, time) {
    const s = state;

    if (s.comboTimer > 0) s.comboTimer -= dt;
    if (s.rollCD > 0) s.rollCD -= dt;
    if (s.invulnT > 0) s.invulnT -= dt;
    if (s.flashT > 0) s.flashT -= dt;

    // direction souhaitée
    fwd.set(-Math.sin(camYaw), 0, -Math.cos(camYaw));
    right.set(Math.cos(camYaw), 0, -Math.sin(camYaw));
    wish.set(0, 0, 0);
    if (input.f) wish.add(fwd);
    if (input.b) wish.sub(fwd);
    if (input.r) wish.add(right);
    if (input.l) wish.sub(right);
    if (input.ax) wish.addScaledVector(right, input.ax);
    if (input.ay) wish.addScaledVector(fwd, input.ay);
    const wishLen = wish.length();
    const hasWish = wishLen > 0.0001;
    if (hasWish) wish.divideScalar(wishLen);
    const analogScale = (input.ax || input.ay) ? Math.min(1, wishLen) : 1;

    const canControl = s.mode !== 'dead' && s.mode !== 'roll' && !(s.mode === 'attack' && s.attackT < 0.3);
    let targetSpeed = 0;
    if (canControl && hasWish) {
      targetSpeed = (input.sprint ? SPRINT_SPEED : WALK_SPEED) * analogScale;
      if (s.mode === 'attack') targetSpeed *= 0.3;
      if (s.mode === 'hurt') targetSpeed *= 0.25;
    }

    const accel = s.mode === 'roll' ? 0 : (targetSpeed > 0 ? 12 : 9);
    s.vel.x = damp(s.vel.x, wish.x * targetSpeed, accel, dt);
    s.vel.z = damp(s.vel.z, wish.z * targetSpeed, accel, dt);

    if (s.mode === 'roll') {
      s.rollT += dt;
      const p = s.rollT / ROLL_DUR;
      const burst = p < 0.7 ? 1 : (1 - p) / 0.3;
      s.vel.x = s.rollDir.x * ROLL_SPEED * burst;
      s.vel.z = s.rollDir.z * ROLL_SPEED * burst;
      if (s.rollT >= ROLL_DUR) {
        s.mode = hasWish ? 'move' : 'idle';
        s.rollT = -1;
      }
    }

    root.position.x += s.vel.x * dt;
    root.position.z += s.vel.z * dt;

    const r = Math.hypot(root.position.x, root.position.z);
    if (r > WORLD_BOUND) {
      const k = WORLD_BOUND / r;
      root.position.x *= k;
      root.position.z *= k;
      s.vel.multiplyScalar(0.4);
    }
    root.position.y = groundedPos(root.position.x, root.position.z);

    s.speed = Math.hypot(s.vel.x, s.vel.z);

    // ---------- Attaque ----------
    if (s.mode === 'attack') {
      s.attackT += dt;
      if (!s.attackHitDone && s.attackT >= ATTACK_HIT_T) {
        s.attackHitDone = true;
        s.slashEvent = true;
        s.slashSide = s.attackSide;
      }
      if (s.attackT >= ATTACK_DUR) {
        s.mode = s.speed > 0.6 ? 'move' : 'idle';
        s.attackT = -1;
      }
    }

    if (s.mode === 'hurt') {
      s.hurtT -= dt;
      if (s.hurtT <= 0) s.mode = s.speed > 0.6 ? 'move' : 'idle';
    }

    if (s.mode === 'idle' || s.mode === 'move') {
      s.mode = s.speed > 0.5 ? 'move' : 'idle';
    }

    // ---------- Orientation ----------
    if (s.mode === 'roll') {
      s.yawTarget = Math.atan2(s.rollDir.x, s.rollDir.z);
    } else if (canControl && hasWish) {
      s.yawTarget = Math.atan2(wish.x, wish.z);
    } else if (s.mode === 'attack') {
      s.yawTarget = Math.atan2(-Math.sin(camYaw), -Math.cos(camYaw));
    }
    s.facing = dampAngle(s.facing, s.yawTarget, 14, dt);
    root.rotation.y = s.facing;

    // ---------- Animations ----------
    if (s.mode === 'dead') {
      s.deadT += dt;
      const k = clamp(s.deadT / 0.7, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      model.rotation.x = damp(model.rotation.x, -1.45 * e, 10, dt);
      model.position.y = damp(model.position.y, 0, 10, dt);
    } else if (s.mode === 'roll' && s.rollT >= 0) {
      const t = clamp(s.rollT / ROLL_DUR, 0, 1);
      model.rotation.x = t * TAU;
      model.position.y = Math.sin(t * Math.PI) * 0.16;
    } else {
      model.rotation.x = damp(model.rotation.x, 0, 12, dt);
      model.position.y = damp(model.position.y, 0, 12, dt);
      // locomotion
      if (s.mode === 'idle' || s.mode === 'move' || s.mode === 'hurt') {
        if (s.speed > 5.7) play('run', { timeScale: clamp(s.speed / SPRINT_SPEED, 0.6, 1.7) });
        else if (s.speed > 0.4) play('walk', { timeScale: clamp(s.speed / WALK_SPEED, 0.5, 1.8) });
        else play('idle');
      }
    }

    mixer.update(dt);

    // ---------- Flash dégâts ----------
    const flashing = s.flashT > 0 || (s.mode === 'dead' && s.deadT < 0.5);
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (flashing) {
        m.emissive.setRGB(0.55, 0.06, 0.1);
        m.emissiveIntensity = 1;
      } else if (m.emissiveIntensity !== baseEmissiveI[i] || !m.emissive.equals(baseEmissive[i])) {
        m.emissive.copy(baseEmissive[i]);
        m.emissiveIntensity = baseEmissiveI[i];
      }
    }
  }

  return {
    root,
    model,
    state,
    mixer,
    get pos() { return root.position; },
    get hp() { return state.hp; },
    get maxHp() { return state.maxHp; },
    get mode() { return state.mode; },
    get facing() { return state.facing; },
    get speed() { return state.speed; },
    get vel() { return state.vel; },
    get attackInfo() { return { range: ATTACK_RANGE, halfAngle: ATTACK_HALF_ANGLE }; },
    get isDead() { return state.mode === 'dead'; },
    startAttack,
    startRoll,
    takeDamage,
    heal,
    respawn,
    consumeSlash,
    update,
    headPos(out) {
      out.copy(root.position);
      out.y += 1.9;
      return out;
    },
  };
}
