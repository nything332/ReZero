// ============ Joueur : Subaru (modèle 3D procédural + contrôleur) ============
import * as THREE from 'three';
import { terrainHeight, WORLD_BOUND, clamp, lerp, damp, dampAngle, angleDelta, TAU } from './utils.js';

const MAX_HP = 100;
const WALK_SPEED = 4.6;
const SPRINT_SPEED = 7.6;
const ROLL_SPEED = 11.5;
const ROLL_DUR = 0.5;
const ROLL_CD = 0.85;
const ATTACK_DUR = 0.44;
const ATTACK_HIT_T = 0.155;
const ATTACK_RANGE = 3.0;
const ATTACK_HALF_ANGLE = 1.32; // radians (~76°)

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ------------------------------------------------------------------
// Modèle de Subaru
// ------------------------------------------------------------------
function buildSubaru() {
  const model = new THREE.Group(); // pivot pour roulade / chute
  const mats = [];

  const M = (params) => {
    const m = new THREE.MeshStandardMaterial(params);
    mats.push(m);
    return m;
  };

  const matSkin = M({ color: 0xf3c6a0, roughness: 0.72 });
  const matHair = M({ color: 0x16161e, roughness: 0.55 });
  const matGreen = M({ color: 0x2f7d4f, roughness: 0.78 });
  const matGreenDark = M({ color: 0x276a43, roughness: 0.8 });
  const matStripe = M({ color: 0xf2f2f2, roughness: 0.65 });
  const matRed = M({ color: 0xc93a45, roughness: 0.6 });
  const matShoe = M({ color: 0xe8e8ec, roughness: 0.55 });
  const matWhite = M({ color: 0xf6f6f8, roughness: 0.6 });
  const matEyeW = M({ color: 0xffffff, roughness: 0.3 });
  const matIris = M({ color: 0x39b7c9, roughness: 0.25, emissive: 0x0e4a55, emissiveIntensity: 0.55 });
  const matPupil = M({ color: 0x0c0c14, roughness: 0.3 });
  const matMouth = M({ color: 0x7a3d43, roughness: 0.8 });
  const matMetal = M({ color: 0xd6dde8, roughness: 0.24, metalness: 0.88, emissive: 0x1b2c4a, emissiveIntensity: 0.35 });
  const matGuard = M({ color: 0xc9a24a, roughness: 0.35, metalness: 0.75 });
  const matGrip = M({ color: 0x2b2b33, roughness: 0.85 });

  // ---------- Tête ----------
  const head = new THREE.Group();
  head.position.y = 0.63;
  const skull = mesh(new THREE.SphereGeometry(0.21, 26, 20), matSkin);
  skull.scale.set(1, 1.04, 0.95);
  head.add(skull);

  // oreilles
  head.add(mesh(new THREE.SphereGeometry(0.05, 10, 8), matSkin, 0.2, 0.0, 0.0));
  head.add(mesh(new THREE.SphereGeometry(0.05, 10, 8), matSkin, -0.2, 0.0, 0.0));

  // yeux
  const eyeGeo = new THREE.SphereGeometry(0.052, 12, 10);
  const irisGeo = new THREE.SphereGeometry(0.03, 10, 8);
  const pupilGeo = new THREE.SphereGeometry(0.015, 8, 6);
  for (const sx of [1, -1]) {
    const white = mesh(eyeGeo, matEyeW, 0.077 * sx, 0.03, 0.163);
    white.scale.set(1, 1.08, 0.55);
    head.add(white);
    const iris = mesh(irisGeo, matIris, 0.077 * sx, 0.03, 0.187);
    iris.scale.set(1, 1.05, 0.5);
    head.add(iris);
    head.add(mesh(pupilGeo, matPupil, 0.077 * sx, 0.03, 0.2));
    // sourcils
    const brow = mesh(new THREE.BoxGeometry(0.075, 0.016, 0.02), matHair, 0.077 * sx, 0.105, 0.185);
    brow.rotation.z = -0.12 * sx;
    head.add(brow);
  }

  // bouche
  const mouth = mesh(new THREE.BoxGeometry(0.06, 0.014, 0.02), matMouth, 0, -0.085, 0.185);
  head.add(mouth);

  // ---------- Cheveux (piquants noirs) ----------
  const hairSpike = new THREE.ConeGeometry(0.075, 0.3, 6);
  const spikeDefs = [
    // [x, y, z, rx, rz, s]
    [0, 0.19, 0.02, -0.15, 0, 1.15],
    [0.1, 0.17, 0.08, -0.5, -0.2, 1.0],
    [-0.1, 0.17, 0.08, -0.5, 0.2, 1.0],
    [0.16, 0.13, 0.0, -0.2, -0.7, 0.95],
    [-0.16, 0.13, 0.0, -0.2, 0.7, 0.95],
    [0.14, 0.14, -0.1, 0.5, -0.5, 1.05],
    [-0.14, 0.14, -0.1, 0.5, 0.5, 1.05],
    [0, 0.16, -0.14, 0.85, 0, 1.2],
    [0.07, 0.12, -0.19, 1.15, -0.25, 1.1],
    [-0.07, 0.12, -0.19, 1.15, 0.25, 1.1],
    // mèches sur le front
    [0.06, 0.14, 0.15, -1.25, -0.15, 0.9],
    [-0.05, 0.145, 0.155, -1.3, 0.2, 0.9],
    [0.13, 0.11, 0.13, -1.15, -0.5, 0.85],
    [-0.13, 0.11, 0.13, -1.15, 0.5, 0.85],
    [0.0, 0.15, 0.16, -1.45, 0.05, 0.95],
  ];
  for (const [x, y, z, rx, rz, s] of spikeDefs) {
    const sp = mesh(hairSpike, matHair, x, y, z);
    sp.rotation.set(rx, 0, rz);
    sp.scale.set(s, s, s);
    head.add(sp);
  }
  // nuque pleine
  const nape = mesh(new THREE.SphereGeometry(0.215, 18, 14), matHair, 0, 0.03, -0.045);
  nape.scale.set(1.04, 0.95, 0.98);
  head.add(nape);

  // ---------- Corps ----------
  const torso = new THREE.Group();
  torso.position.y = 0.1;
  const chest = mesh(new THREE.CapsuleGeometry(0.19, 0.3, 8, 16), matGreen, 0, 0.27, 0);
  chest.scale.set(1.2, 1, 0.78);
  torso.add(chest);
  // zip + col
  const zip = mesh(new THREE.BoxGeometry(0.035, 0.5, 0.02), matStripe, 0, 0.27, 0.155);
  torso.add(zip);
  const collar = mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.1, 14), matRed, 0, 0.53, 0);
  collar.scale.set(1.15, 1, 0.9);
  torso.add(collar);
  // bandes latérales du blouson
  for (const sx of [1, -1]) {
    const band = mesh(new THREE.BoxGeometry(0.03, 0.44, 0.16), matStripe, 0.2 * sx, 0.28, 0);
    torso.add(band);
  }
  // bas du blouson
  const hem = mesh(new THREE.CylinderGeometry(0.21, 0.2, 0.09, 14), matGreenDark, 0, 0.05, 0);
  hem.scale.set(1.15, 1, 0.8);
  torso.add(hem);

  const neck = mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 10), matSkin, 0, 0.55, 0);
  torso.add(neck);

  // ---------- Bras ----------
  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.245 * side, 0.46, 0);
    const upper = mesh(new THREE.CapsuleGeometry(0.075, 0.2, 6, 12), matGreen, 0, -0.16, 0);
    shoulder.add(upper);
    // 2 bandes blanches sur le bras
    for (let i = 0; i < 2; i++) {
      const st = mesh(new THREE.BoxGeometry(0.02, 0.24, 0.05), matStripe, 0.075 * side, -0.16, 0.045 + i * 0.045);
      shoulder.add(st);
    }
    const elbow = new THREE.Group();
    elbow.position.y = -0.33;
    shoulder.add(elbow);
    const fore = mesh(new THREE.CapsuleGeometry(0.062, 0.18, 6, 12), matGreenDark, 0, -0.14, 0);
    elbow.add(fore);
    const cuff = mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 10), matStripe, 0, -0.26, 0);
    elbow.add(cuff);
    const hand = mesh(new THREE.SphereGeometry(0.072, 12, 10), matSkin, 0, -0.32, 0);
    hand.scale.set(1, 1.1, 0.85);
    elbow.add(hand);
    return { shoulder, elbow, hand };
  }
  const armL = buildArm(-1);
  const armR = buildArm(1);
  torso.add(armL.shoulder, armR.shoulder);

  // ---------- Épée (dans la main droite) ----------
  const sword = new THREE.Group();
  sword.position.set(0, -0.34, 0.02);
  const grip = mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.19, 8), matGrip, 0, -0.05, 0);
  sword.add(grip);
  const pommel = mesh(new THREE.SphereGeometry(0.034, 10, 8), matGuard, 0, -0.15, 0);
  sword.add(pommel);
  const guard = mesh(new THREE.BoxGeometry(0.19, 0.035, 0.06), matGuard, 0, 0.06, 0);
  sword.add(guard);
  const blade = mesh(new THREE.BoxGeometry(0.045, 0.78, 0.105), matMetal, 0, 0.47, 0);
  sword.add(blade);
  const tip = mesh(new THREE.ConeGeometry(0.055, 0.14, 4), matMetal, 0, 0.93, 0);
  tip.rotation.y = Math.PI / 4;
  tip.scale.set(0.82, 1, 1.9);
  sword.add(tip);
  // ligne de lueur sur la lame
  const fuller = mesh(new THREE.BoxGeometry(0.012, 0.74, 0.115), matGuard, 0, 0.47, 0);
  fuller.material = matGuard;
  sword.add(fuller);
  armR.elbow.add(sword);
  // garde la lame vers l'arrière au repos
  sword.rotation.set(Math.PI * 0.94, 0, 0.12);

  // ---------- Jambes ----------
  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(0.125 * side, -0.02, 0);
    const thigh = mesh(new THREE.CapsuleGeometry(0.105, 0.24, 6, 12), matGreenDark, 0, -0.19, 0);
    hip.add(thigh);
    // bande latérale
    const band = mesh(new THREE.BoxGeometry(0.022, 0.3, 0.05), matStripe, 0.1 * side, -0.19, 0.04);
    hip.add(band);
    const knee = new THREE.Group();
    knee.position.y = -0.38;
    hip.add(knee);
    const shin = mesh(new THREE.CapsuleGeometry(0.085, 0.22, 6, 12), matGreenDark, 0, -0.17, 0);
    knee.add(shin);
    const sock = mesh(new THREE.CylinderGeometry(0.08, 0.078, 0.07, 10), matStripe, 0, -0.3, 0);
    knee.add(sock);
    // chaussure
    const foot = new THREE.Group();
    foot.position.y = -0.345;
    knee.add(foot);
    const shoe = mesh(new THREE.BoxGeometry(0.155, 0.11, 0.29), matRed, 0, -0.03, 0.05);
    foot.add(shoe);
    const sole = mesh(new THREE.BoxGeometry(0.16, 0.05, 0.3), matShoe, 0, -0.085, 0.05);
    foot.add(sole);
    const toe = mesh(new THREE.SphereGeometry(0.075, 10, 8), matShoe, 0, -0.03, 0.18);
    toe.scale.set(1, 0.7, 0.8);
    foot.add(toe);
    return { hip, knee, foot };
  }
  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // ---------- Assemblage ----------
  const hips = new THREE.Group();
  hips.position.y = 0.855; // pieds posés au sol
  const pelvis = mesh(new THREE.CapsuleGeometry(0.15, 0.1, 6, 12), matGreenDark, 0, -0.03, 0);
  pelvis.scale.set(1.3, 1, 0.9);
  hips.add(pelvis);
  hips.add(torso);
  hips.add(legL.hip, legR.hip);
  model.add(hips);
  torso.add(head);

  // ombre douce sous les pieds (fake contact shadow)
  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.02;
  model.add(contact);

  return {
    model, mats,
    rig: { hips, torso, head, armL, armR, legL, legR, sword },
  };
}

// ------------------------------------------------------------------
export function createPlayer(scene, fx, audio) {
  const root = new THREE.Group(); // position au sol + lacet
  const { model, mats, rig } = buildSubaru();
  root.add(model);
  scene.add(root);

  const state = {
    hp: MAX_HP,
    maxHp: MAX_HP,
    phase: 0,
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

  const baseEmissive = mats.map((m) => m.emissive.clone());
  const baseEmissiveI = mats.map((m) => m.emissiveIntensity ?? 1);

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const wish = new THREE.Vector3();

  function groundedPos(x, z) {
    return terrainHeight(x, z);
  }

  function startAttack() {
    if (state.mode === 'dead' || state.mode === 'roll') return false;
    if (state.mode === 'hurt' && state.hurtT > 0.18) return false;
    if (state.mode === 'attack' && state.attackT < 0.17) return false;

    state.comboTimer = 1.0;
    state.comboCount = state.comboTimer > 0 && state.attackT > 0 ? state.comboCount + 1 : 1;
    state.attackSide = state.comboCount % 2 === 0 ? -1 : 1;
    state.attackT = 0;
    state.attackHitDone = false;
    state.mode = 'attack';
    audio.swing();
    return true;
  }

  function startRoll(camYaw) {
    if (state.mode === 'dead' || state.rollCD > 0) return false;
    if (state.mode === 'roll') return false;
    if (state.mode === 'attack' && state.attackT < 0.24) return false;

    // direction : mouvement courant, sinon face à la caméra
    const moving = state.vel.lengthSq() > 1;
    if (moving) {
      state.rollDir.copy(state.vel).setY(0).normalize();
    } else {
      state.rollDir.set(-Math.sin(camYaw), 0, -Math.cos(camYaw));
    }
    state.rollT = 0;
    state.rollCD = ROLL_CD;
    state.mode = 'roll';
    state.invulnT = 0.42;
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

    // recul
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
    state.phase = 0;
    model.rotation.set(0, 0, 0);
    model.position.y = 0;
    root.position.copy(pos);
    root.position.y = groundedPos(pos.x, pos.z);
    state.facing = root.rotation.y;
    // reset pose
    rig.torso.rotation.set(0, 0, 0);
    rig.head.rotation.set(0, 0, 0);
  }

  function consumeSlash() {
    if (state.slashEvent) {
      state.slashEvent = false;
      return state.slashSide;
    }
    return 0;
  }

  // ---------- Mise à jour ----------
  const tmpF = new THREE.Vector3();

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
    // joystick analogique (mobile) : ax = droite, ay = avant
    if (input.ax) wish.addScaledVector(right, input.ax);
    if (input.ay) wish.addScaledVector(fwd, input.ay);
    const wishLen = wish.length();
    const hasWish = wishLen > 0.0001;
    if (hasWish) wish.divideScalar(wishLen);
    // vitesse proportionnelle à l'enfoncement du joystick
    const analogScale = (input.ax || input.ay) ? Math.min(1, wishLen) : 1;

    const canControl = s.mode !== 'dead' && s.mode !== 'roll' && !(s.mode === 'attack' && s.attackT < 0.3);
    let targetSpeed = 0;
    if (canControl && hasWish) {
      targetSpeed = (input.sprint ? SPRINT_SPEED : WALK_SPEED) * analogScale;
      if (s.mode === 'attack') targetSpeed *= 0.3;
      if (s.mode === 'hurt') targetSpeed *= 0.25;
    }

    // accélération
    const accel = s.mode === 'roll' ? 0 : (targetSpeed > 0 ? 12 : 9);
    const tx = wish.x * targetSpeed;
    const tz = wish.z * targetSpeed;
    s.vel.x = damp(s.vel.x, tx, accel, dt);
    s.vel.z = damp(s.vel.z, tz, accel, dt);

    // roulade : vitesse fixe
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

    // position
    root.position.x += s.vel.x * dt;
    root.position.z += s.vel.z * dt;

    // limite du monde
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

    // ---------- Hurts ----------
    if (s.mode === 'hurt') {
      s.hurtT -= dt;
      if (s.hurtT <= 0) s.mode = s.speed > 0.6 ? 'move' : 'idle';
    }

    // ---------- État marche / repos ----------
    if (s.mode === 'idle' || s.mode === 'move') {
      s.mode = s.speed > 0.5 ? 'move' : 'idle';
    }

    // ---------- Orientation ----------
    if (s.mode === 'roll') {
      s.yawTarget = Math.atan2(s.rollDir.x, s.rollDir.z);
    } else if (canControl && hasWish) {
      s.yawTarget = Math.atan2(wish.x, wish.z);
    } else if (s.mode === 'attack') {
      // attaque face à la caméra si immobile
      s.yawTarget = Math.atan2(-Math.sin(camYaw), -Math.cos(camYaw));
    }
    s.facing = dampAngle(s.facing, s.yawTarget, 14, dt);
    root.rotation.y = s.facing;

    // ---------- Pose / animation ----------
    animate(dt, time, s);

    // ---------- Flash dégâts ----------
    const flashing = s.flashT > 0 || (s.mode === 'dead' && s.deadT < 0.5);
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (flashing) {
        m.emissive.setRGB(0.55, 0.06, 0.1);
        m.emissiveIntensity = 1;
      } else if (m.emissiveIntensity !== baseEmissiveI[i] || m.emissive.r !== baseEmissive[i].r || m.emissive.g !== baseEmissive[i].g || m.emissive.b !== baseEmissive[i].b) {
        m.emissive.copy(baseEmissive[i]);
        m.emissiveIntensity = baseEmissiveI[i];
      }
    }
  }

  function animate(dt, time, s) {
    const amp = clamp(s.speed / WALK_SPEED, 0, 1.6);
    const runF = clamp(s.speed / SPRINT_SPEED, 0, 1);

    if (s.mode !== 'roll' && s.mode !== 'dead') {
      if (s.speed > 0.4) s.phase += dt * (5.0 + s.speed * 1.25);
    }
    const p = s.phase;
    const sn = Math.sin(p);

    // ---- jambes ----
    let legAmp = clamp(amp, 0, 1.15);
    if (s.mode === 'attack') legAmp *= 0.45;
    rig.legL.hip.rotation.x = sn * 0.8 * legAmp;
    rig.legR.hip.rotation.x = -sn * 0.8 * legAmp;
    rig.legL.knee.rotation.x = Math.max(0, -sn) * 1.15 * legAmp + 0.06;
    rig.legR.knee.rotation.x = Math.max(0, sn) * 1.15 * legAmp + 0.06;
    rig.legL.foot.rotation.x = -sn * 0.3 * legAmp;
    rig.legR.foot.rotation.x = sn * 0.3 * legAmp;

    // ---- hanches / buste ----
    const breathe = Math.sin(time * 1.9) * 0.018;
    rig.hips.position.y = 0.855 + Math.abs(Math.sin(p)) * 0.05 * legAmp;
    rig.torso.rotation.x = 0.03 + runF * 0.26 + breathe;
    rig.torso.rotation.y = sn * 0.1 * legAmp;
    rig.torso.rotation.z = Math.sin(p) * 0.03 * legAmp;
    rig.head.rotation.x = -runF * 0.16 + breathe * 0.6;
    rig.head.rotation.y = -sn * 0.05 * legAmp;

    // ---- bras ----
    let armLx = -sn * 0.62 * legAmp + breathe;
    let armRx = sn * 0.42 * legAmp + breathe;
    let armLz = 0.06, armRz = -0.06;
    let elbowLx = 0.28 + Math.max(0, sn) * 0.35 * legAmp;
    let elbowRx = 0.35 + Math.max(0, -sn) * 0.3 * legAmp;

    if (s.mode === 'idle') {
      armLx = breathe * 1.6;
      armRx = breathe * 1.4;
      armLz = 0.08;
      armRz = -0.1;
      elbowLx = 0.3;
      elbowRx = 0.4;
      rig.legL.hip.rotation.x = 0;
      rig.legR.hip.rotation.x = 0;
      rig.legL.knee.rotation.x = 0.05;
      rig.legR.knee.rotation.x = 0.05;
      rig.legL.foot.rotation.x = 0;
      rig.legR.foot.rotation.x = 0;
    }

    // ---- attaque ----
    if (s.mode === 'attack' && s.attackT >= 0) {
      const t = clamp(s.attackT / ATTACK_DUR, 0, 1);
      const side = s.attackSide;
      const base = armRx;
      let ax, ay, az, ex;
      if (t < 0.32) {
        const k = t / 0.32;
        const e = k * k * (3 - 2 * k);
        ax = lerp(base, -2.55, e);
        ay = lerp(sn * 0.1 * legAmp, -0.6 * side, e);
        az = lerp(-0.06, 0.55 * side, e);
        ex = lerp(0.35, 1.35, e);
      } else if (t < 0.62) {
        const k = (t - 0.32) / 0.3;
        const e = 1 - Math.pow(1 - k, 3);
        ax = lerp(-2.55, 1.2, e);
        ay = lerp(-0.6 * side, 0.7 * side, e);
        az = lerp(0.55 * side, -0.4 * side, e);
        ex = lerp(1.35, 0.25, e);
      } else {
        const k = (t - 0.62) / 0.38;
        const e = k * k * (3 - 2 * k);
        ax = lerp(1.2, base, e);
        ay = lerp(0.7 * side, sn * 0.1 * legAmp, e);
        az = lerp(-0.4 * side, -0.06, e);
        ex = lerp(0.25, 0.35, e);
      }
      armRx = ax;
      armRz = az;
      elbowRx = ex;
      rig.torso.rotation.y = ay;
      rig.torso.rotation.x = 0.1 + Math.abs(Math.sin(t * Math.PI)) * 0.1;
      rig.head.rotation.y = ay * 0.35;
      // bras gauche en garde
      armLx = -0.9;
      elbowLx = 1.5;
      armLz = 0.5;
    }

    // ---- roulade ----
    if (s.mode === 'roll' && s.rollT >= 0) {
      const t = clamp(s.rollT / ROLL_DUR, 0, 1);
      model.rotation.x = t * TAU;
      model.position.y = Math.sin(t * Math.PI) * 0.18;
      rig.legL.hip.rotation.x = -1.7;
      rig.legR.hip.rotation.x = -1.7;
      rig.legL.knee.rotation.x = 2.1;
      rig.legR.knee.rotation.x = 2.1;
      rig.armL.shoulder.rotation.x = -2.2;
      rig.armR.shoulder.rotation.x = -2.2;
      rig.armL.shoulder.rotation.z = 0.6;
      rig.armR.shoulder.rotation.z = -0.6;
      rig.armL.elbow.rotation.x = 2.3;
      rig.armR.elbow.rotation.x = 2.3;
      rig.torso.rotation.x = 0.5;
      rig.head.rotation.x = 0.5;
    } else if (s.mode === 'dead' || (model.rotation.x !== 0 && s.mode !== 'roll')) {
      // retour à zéro propre
      model.rotation.x = damp(model.rotation.x, 0, 10, dt);
      model.position.y = damp(model.position.y, 0, 10, dt);
    }

    // ---- mort ----
    if (s.mode === 'dead') {
      s.deadT += dt;
      const k = clamp(s.deadT / 0.7, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      model.rotation.x = -1.45 * e;
      rig.armL.shoulder.rotation.x = lerp(rig.armL.shoulder.rotation.x, -0.5, e * 0.3);
      rig.armR.shoulder.rotation.x = lerp(rig.armR.shoulder.rotation.x, -0.4, e * 0.3);
      rig.armL.shoulder.rotation.z = 0.7 * e;
      rig.armR.shoulder.rotation.z = -0.7 * e;
      rig.legL.hip.rotation.x = 0.25 * e;
      rig.legR.hip.rotation.x = -0.15 * e;
      rig.legL.knee.rotation.x = 0.5 * e;
      rig.head.rotation.x = -0.4 * e;
      rig.torso.rotation.x = 0.1;
    } else {
      // reset épaules si besoin
      rig.armL.shoulder.rotation.z = damp(rig.armL.shoulder.rotation.z, 0, 12, dt);
      rig.armR.shoulder.rotation.z = damp(rig.armR.shoulder.rotation.z, 0, 12, dt);
    }

    // appliquer les rotations de bras calculées (hors roulade/mort)
    if (s.mode !== 'roll' && s.mode !== 'dead') {
      rig.armL.shoulder.rotation.x = armLx;
      rig.armR.shoulder.rotation.x = armRx;
      rig.armL.shoulder.rotation.z = armLz;
      rig.armR.shoulder.rotation.z = armRz;
      rig.armL.elbow.rotation.x = elbowLx;
      rig.armR.elbow.rotation.x = elbowRx;
    }
  }

  return {
    root,
    model,
    state,
    rig,
    get pos() { return root.position; },
    get hp() { return state.hp; },
    get maxHp() { return state.maxHp; },
    get mode() { return state.mode; },
    get facing() { return state.facing; },
    get speed() { return state.speed; },
    get vel() { return state.vel; },
    get attackInfo() {
      return { range: ATTACK_RANGE, halfAngle: ATTACK_HALF_ANGLE };
    },
    get isDead() { return state.mode === 'dead'; },
    startAttack,
    startRoll,
    takeDamage,
    heal,
    respawn,
    consumeSlash,
    update,
    /** Position approximative du haut du personnage (chiffres de dégâts). */
    headPos(out) {
      out.copy(root.position);
      out.y += 1.9;
      return out;
    },
  };
}
