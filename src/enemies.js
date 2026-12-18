// ============ Ennemis : mabeasts (limaces, lapins) + boss Lapin Géant ============
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  terrainHeight, WATER_LEVEL, WORLD_BOUND,
  clamp, lerp, damp, dampAngle, angleDelta, rand, TAU,
} from './utils.js';

// ---------- Helpers géométrie ----------
function paint(geo, color) {
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function mergeParts(parts) {
  const geos = parts.map(({ geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] }) => {
    let g = geo;
    if (g.index) {
      const ni = g.toNonIndexed();
      g.dispose();
      g = ni;
    }
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p[0], p[1], p[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2])),
      new THREE.Vector3(s[0], s[1], s[2])
    );
    g.applyMatrix4(m);
    return paint(g, color);
  });
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return merged;
}

const S = (r = 1, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);

// ------------------------------------------------------------------
// Limace (mabeast)
// ------------------------------------------------------------------
function buildSlime() {
  const g = new THREE.Group();
  const mats = [];

  const blobMat = new THREE.MeshStandardMaterial({
    color: 0x4fd471,
    transparent: true,
    opacity: 0.72,
    roughness: 0.12,
    metalness: 0.0,
    emissive: 0x178a3a,
    emissiveIntensity: 0.55,
    depthWrite: true,
  });
  mats.push(blobMat);

  const blob = new THREE.Mesh(S(0.46, 22, 16), blobMat);
  blob.position.y = 0.38;
  blob.scale.set(1, 0.76, 1);
  blob.castShadow = true;
  g.add(blob);

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x8cff9e, emissive: 0x54ff7a, emissiveIntensity: 1.6, roughness: 0.4,
  });
  mats.push(coreMat);
  const core = new THREE.Mesh(S(0.19, 12, 10), coreMat);
  core.position.y = 0.4;
  g.add(core);

  // bulles
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: 0xbfffd0, transparent: true, opacity: 0.55, roughness: 0.1, emissive: 0x2fae52, emissiveIntensity: 0.5,
  });
  mats.push(bubbleMat);
  const bub1 = new THREE.Mesh(S(0.09, 10, 8), bubbleMat);
  bub1.position.set(0.12, 0.72, 0.05);
  g.add(bub1);
  const bub2 = new THREE.Mesh(S(0.06, 10, 8), bubbleMat);
  bub2.position.set(-0.1, 0.68, -0.08);
  g.add(bub2);

  // yeux + bouche
  const faceMat = new THREE.MeshStandardMaterial({ color: 0x0d1a10, roughness: 0.5 });
  mats.push(faceMat);
  const eyeGeo = S(0.065, 10, 8);
  const e1 = new THREE.Mesh(eyeGeo, faceMat);
  e1.position.set(0.15, 0.47, 0.38);
  e1.scale.set(1, 1.15, 0.7);
  g.add(e1);
  const e2 = e1.clone();
  e2.position.x = -0.15;
  g.add(e2);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.04), faceMat);
  mouth.position.set(0, 0.3, 0.42);
  g.add(mouth);

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { group: g, mats, blob, core };
}

// ------------------------------------------------------------------
// Lapin mabeast (normal & boss partagent le même gabarit)
// ------------------------------------------------------------------
function buildRabbit(isBoss = false) {
  const g = new THREE.Group();
  const mats = [];
  const fur = isBoss ? 0x9aa2ab : 0xf3f1ea;
  const furDark = isBoss ? 0x767e88 : 0xdedbd2;
  const inner = isBoss ? 0x8a5a66 : 0xf0a8bc;

  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  mats.push(bodyMat);

  const body = new THREE.Mesh(mergeParts([
    { geo: S(0.45, 20, 16), color: fur, p: [0, 0.46, 0], s: [1, 0.95, 1.2] },
    { geo: S(0.3, 20, 16), color: fur, p: [0, 0.78, 0.4] },
    { geo: S(0.14, 12, 10), color: 0xffffff, p: [0, 0.5, -0.52] }, // queue
    // pattes arrière
    { geo: S(0.13, 12, 10), color: furDark, p: [0.26, 0.13, -0.1], s: [0.8, 0.6, 1.6] },
    { geo: S(0.13, 12, 10), color: furDark, p: [-0.26, 0.13, -0.1], s: [0.8, 0.6, 1.6] },
    // pattes avant
    { geo: S(0.1, 12, 10), color: furDark, p: [0.15, 0.12, 0.34], s: [0.75, 0.6, 1.3] },
    { geo: S(0.1, 12, 10), color: furDark, p: [-0.15, 0.12, 0.34], s: [0.75, 0.6, 1.3] },
    // museau + dents
    { geo: S(0.05, 10, 8), color: 0xe88aa0, p: [0, 0.72, 0.69] },
    { geo: new THREE.BoxGeometry(0.05, 0.09, 0.03), color: 0xffffff, p: [0.035, 0.62, 0.65] },
    { geo: new THREE.BoxGeometry(0.05, 0.09, 0.03), color: 0xffffff, p: [-0.035, 0.62, 0.65] },
    // joues
    { geo: S(0.1, 12, 10), color: fur, p: [0.2, 0.7, 0.5], s: [0.8, 0.8, 0.8] },
    { geo: S(0.1, 12, 10), color: fur, p: [-0.2, 0.7, 0.5], s: [0.8, 0.8, 0.8] },
  ]), bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // yeux rouges (matériau séparé, emissif)
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x1a0000,
    emissive: isBoss ? 0xff1133 : 0xcc1122,
    emissiveIntensity: isBoss ? 2.0 : 1.3,
    roughness: 0.3,
  });
  mats.push(eyeMat);
  const eyeGeo = S(0.068, 12, 10);
  const e1 = new THREE.Mesh(eyeGeo, eyeMat);
  e1.position.set(0.155, 0.83, 0.6);
  g.add(e1);
  const e2 = e1.clone();
  e2.position.x = -0.155;
  g.add(e2);
  if (isBoss) {
    // yeux supplémentaires du boss
    const e3 = new THREE.Mesh(S(0.05, 10, 8), eyeMat);
    e3.position.set(0.0, 0.9, 0.62);
    g.add(e3);
  }

  // oreilles articulées
  const earMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  mats.push(earMat);
  const earGeo = mergeParts([
    { geo: new THREE.CapsuleGeometry(0.075, 0.44, 6, 12), color: fur, p: [0, 0.3, 0] },
    { geo: new THREE.CapsuleGeometry(0.036, 0.34, 6, 10), color: inner, p: [0, 0.3, 0.035], s: [0.9, 1, 0.6] },
  ]);
  const ears = [];
  for (const sx of [1, -1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.13 * sx, 1.0, 0.3);
    const ear = new THREE.Mesh(earGeo, earMat);
    ear.castShadow = true;
    ear.position.y = 0.3;
    pivot.add(ear);
    pivot.rotation.x = -0.32;
    pivot.rotation.z = -0.14 * sx;
    g.add(pivot);
    ears.push(pivot);
  }

  if (isBoss) {
    // petite crête de poils hérissés
    const crestMat = new THREE.MeshStandardMaterial({ color: 0x5c636b, roughness: 0.9 });
    mats.push(crestMat);
    for (let i = 0; i < 5; i++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 5), crestMat);
      c.position.set(0, 0.9 - i * 0.07, 0.12 - i * 0.13);
      c.rotation.x = -0.5 - i * 0.12;
      g.add(c);
    }
  }

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, mats, ears, eyeMat };
}

// ------------------------------------------------------------------
// Fabrique d'ennemi
// ------------------------------------------------------------------
function makeEnemy(type, pos, mgr) {
  let built;
  let radius, hp, speed, dmg, scale;

  if (type === 'slime') {
    built = buildSlime();
    radius = 0.6; hp = 34; speed = 3.3; dmg = 8; scale = 1;
  } else if (type === 'rabbit') {
    built = buildRabbit(false);
    radius = 0.62; hp = 60; speed = 4.7; dmg = 12; scale = 1;
  } else {
    built = buildRabbit(true);
    radius = 2.1; hp = 850; speed = 2.9; dmg = 24; scale = 3.4;
  }
  const isBoss = type === 'boss';

  const group = built.group;
  group.position.copy(pos);
  group.scale.setScalar(scale * 0.01); // pousse depuis 0
  mgr.scene.add(group);

  const e = {
    type, isBoss, group, radius: radius * scale, hp, maxHp: hp, speed, dmg, scale,
    mats: built.mats,
    ears: built.ears || null,
    state: 'spawn',
    t: 0,
    yaw: rand(TAU),
    yawTarget: 0,
    vel: new THREE.Vector3(),
    jumpY: 0,
    jumpV: 0,
    hopping: false,
    hopT: 0,
    hopDur: 0,
    hopFrom: new THREE.Vector3(),
    hopTo: new THREE.Vector3(),
    cooldown: rand(0.4, 1.2),
    staggerT: 0,
    flashT: 0,
    deadT: 0,
    attackCd: rand(0.5, 1.2),
    summonCd: 6,
    breath: rand(TAU),
    baseMats: built.mats.map((m) => ({ e: m.emissive.clone(), i: m.emissiveIntensity ?? 1 })),
    spawnScale: scale,
    dead: false,
  };

  // ---------- Dégâts reçus ----------
  e.hurt = (amount, dir) => {
    if (e.dead || e.state === 'spawn') return false;
    e.hp -= amount;
    e.flashT = 0.14;
    e.staggerT = e.isBoss ? 0.1 : 0.26;
    if (dir) {
      const kb = e.isBoss ? 2.2 : 6.5;
      e.vel.x += dir.x * kb;
      e.vel.z += dir.z * kb;
      if (!e.isBoss && Math.random() < 0.4) e.jumpV = Math.max(e.jumpV, 3.5);
    }
    if (e.hp <= 0) {
      e.dead = true;
      e.state = 'dead';
      e.deadT = 0;
      mgr.onKill(e);
    }
    return true;
  };

  // ---------- IA ----------
  const tmp = new THREE.Vector3();
  const playerPos = () => mgr.player ? mgr.player.pos : new THREE.Vector3();

  function facePlayer(dt, rate = 8) {
    const pp = playerPos();
    e.yawTarget = Math.atan2(pp.x - e.group.position.x, pp.z - e.group.position.z);
    e.yaw = dampAngle(e.yaw, e.yawTarget, rate, dt);
    e.group.rotation.y = e.yaw;
  }

  function distToPlayer() {
    const pp = playerPos();
    return Math.hypot(pp.x - e.group.position.x, pp.z - e.group.position.z);
  }

  function startHop(targetDist, dur, leadPlayer) {
    const pp = playerPos();
    e.hopFrom.copy(e.group.position);
    let tx = pp.x, tz = pp.z;
    if (leadPlayer && mgr.player) {
      tx += mgr.player.vel.x * 0.22;
      tz += mgr.player.vel.z * 0.22;
    }
    let dx = tx - e.group.position.x, dz = tz - e.group.position.z;
    const d = Math.hypot(dx, dz) || 1;
    // saute jusqu'à la cible (légèrement avant pour le contact)
    const stop = Math.max(0.4, d - (e.isBoss ? 1.6 : 0.55));
    dx /= d; dz /= d;
    e.hopTo.set(e.group.position.x + dx * stop, 0, e.group.position.z + dz * stop);
    e.hopDur = dur;
    e.hopT = 0;
    e.hopping = true;
    e.jumpV = e.isBoss ? 7.5 : 5.2;
    e.jumpY = 0;
    e.yawTarget = Math.atan2(dx, dz);
  }

  e.update = (dt, time) => {
    e.t += dt;
    e.breath += dt;

    // flash
    if (e.flashT > 0) {
      e.flashT -= dt;
      for (const m of e.mats) { m.emissive.setRGB(0.9, 0.85, 0.85); m.emissiveIntensity = 1.4; }
    } else {
      for (let i = 0; i < e.mats.length; i++) {
        const m = e.mats[i], b = e.baseMats[i];
        if (!m.emissive.equals(b.e) || (m.emissiveIntensity ?? 1) !== b.i) {
          m.emissive.copy(b.e);
          m.emissiveIntensity = b.i;
        }
      }
    }

    // ---------- Mort ----------
    if (e.state === 'dead') {
      e.deadT += dt;
      const k = clamp(e.deadT / 0.75, 0, 1);
      const sc = e.spawnScale * (1 - k * 0.95);
      e.group.scale.setScalar(Math.max(0.001, sc));
      e.group.position.y -= dt * 0.5;
      e.group.rotation.y += dt * (e.isBoss ? 1.4 : 5);
      return;
    }

    // ---------- Apparition ----------
    if (e.state === 'spawn') {
      e.t += 0;
      const k = clamp(e.t / 0.55, 0, 1);
      const overshoot = 1 + Math.sin(k * Math.PI) * 0.25;
      e.group.scale.setScalar(e.spawnScale * k * k * overshoot);
      e.group.position.y = pos.y + Math.sin(k * Math.PI) * 0.5;
      if (k >= 1) {
        e.state = 'chase';
        e.t = 0;
        e.group.position.y = pos.y;
      }
      e.group.rotation.y = e.yaw += dt * 6;
      return;
    }

    // ---------- Stagger ----------
    if (e.staggerT > 0) e.staggerT -= dt;

    // recul
    e.group.position.x += e.vel.x * dt;
    e.group.position.z += e.vel.z * dt;
    const decay = Math.exp(-7 * dt);
    e.vel.x *= decay;
    e.vel.z *= decay;

    // limite du monde
    const r = Math.hypot(e.group.position.x, e.group.position.z);
    if (r > WORLD_BOUND - 2) {
      const k = (WORLD_BOUND - 2) / r;
      e.group.position.x *= k;
      e.group.position.z *= k;
    }

    const ground = terrainHeight(e.group.position.x, e.group.position.z);

    // saut en cours
    if (e.hopping) {
      e.hopT += dt;
      const p = clamp(e.hopT / e.hopDur, 0, 1);
      e.group.position.x = lerp(e.hopFrom.x, e.hopTo.x, p);
      e.group.position.z = lerp(e.hopFrom.z, e.hopTo.z, p);
      e.jumpV -= 22 * dt;
      e.jumpY += e.jumpV * dt;
      if (e.jumpY <= 0) {
        e.jumpY = 0;
        e.hopping = false;
        // écrasement à l'atterrissage
        e.landT = 0.18;
      }
      e.group.rotation.y = dampAngle(e.group.rotation.y, e.yawTarget, 10, dt);
      e.yaw = e.group.rotation.y;
    } else {
      e.jumpY = Math.max(0, e.jumpY);
      if (e.attackCd > 0) e.attackCd -= dt;
      if (e.cooldown > 0) e.cooldown -= dt;

      const d = distToPlayer();

      if (e.staggerT <= 0) {
        if (e.type === 'slime') {
          facePlayer(dt, 6);
          if (e.cooldown <= 0 && !mgr.player?.isDead) {
            startHop(d, 0.42, false);
            e.cooldown = rand(0.55, 0.85);
          }
        } else if (e.type === 'rabbit') {
          facePlayer(dt, 7);
          if (e.cooldown <= 0 && d > 1.4 && !mgr.player?.isDead) {
            startHop(d, clamp(d * 0.09, 0.3, 0.62), true);
            e.cooldown = d < 6 ? rand(0.7, 1.0) : rand(0.5, 0.85);
          }
        } else {
          // ---- Boss ----
          facePlayer(dt, 4.5);
          e.summonCd -= dt;
          if (e.summonCd <= 0 && mgr.activeCount() < 14) {
            e.summonCd = 9;
            mgr.summonAdds(e, 3);
          }
          if (e.attackCd <= 0 && !mgr.player?.isDead) {
            if (d < 7.5 && e.state !== 'slam') {
              e.state = 'slam';
              e.t = 0;
            } else if (d < 17) {
              startHop(d, 0.6, true);
              e.attackCd = 3.2;
            } else {
              e.attackCd = 0.8;
            }
          }
          if (e.state === 'slam') {
            const st = e.t;
            if (st < 0.8) {
              // préparation : se redresser
              const k = st / 0.8;
              e.group.scale.set(e.spawnScale * (1 - k * 0.08), e.spawnScale * (1 + k * 0.16), e.spawnScale * (1 - k * 0.08));
              e.group.rotation.x = -k * 0.4;
            } else if (!e.slamDone) {
              e.slamDone = true;
              e.group.rotation.x = 0;
              e.group.scale.setScalar(e.spawnScale);
              const pp = playerPos();
              const pd = Math.hypot(pp.x - e.group.position.x, pp.z - e.group.position.z);
              mgr.fx.shockwave(e.group.position, 9, 0xffb3c0);
              mgr.fx.addShake(0.9);
              mgr.audio.shock();
              if (pd < 8.6) mgr.player.takeDamage(26, e.group.position);
            } else if (st > 1.5) {
              e.state = 'chase';
              e.slamDone = false;
              e.attackCd = 3.4;
            }
          }
        }
      }

      // déplacement lent hors saut (boss en chasse)
      if (e.type === 'boss' && e.state === 'chase' && e.staggerT <= 0) {
        const pp = playerPos();
        let dx = pp.x - e.group.position.x, dz = pp.z - e.group.position.z;
        const dd = Math.hypot(dx, dz) || 1;
        if (dd > 5) {
          e.group.position.x += (dx / dd) * e.speed * dt;
          e.group.position.z += (dz / dd) * e.speed * dt;
        }
      }

      // dégâts de contact
      if (e.attackCdContact === undefined) e.attackCdContact = 0;
      e.attackCdContact -= dt;
      const dd = distToPlayer();
      if (dd < e.radius + 0.55 && e.attackCdContact <= 0) {
        if (mgr.player.takeDamage(e.dmg, e.group.position)) {
          e.attackCdContact = 1.1;
        } else if (mgr.player.mode === 'roll') {
          e.attackCdContact = 0.5; // esquivé : petit délai
        }
      }
    }

    // hauteur / atterrissage
    let squash = 1;
    if (e.landT > 0) {
      e.landT -= dt;
      squash = 0.78 + (1 - 0.78) * (1 - e.landT / 0.18);
    }
    e.group.position.y = ground + e.jumpY;

    // squash & stretch + respiration
    const base = e.spawnScale;
    const stretch = e.hopping ? clamp(e.jumpV * 0.06, -0.2, 0.35) : 0;
    const breathe = Math.sin(e.breath * (e.isBoss ? 1.6 : 3)) * 0.04;
    if (e.state !== 'slam') {
      e.group.scale.set(
        base * (1 + stretch * 0.5 + breathe * 0.5) * (2 - squash),
        base * (1 + stretch + breathe) * squash,
        base * (1 + stretch * 0.5 + breathe * 0.5) * (2 - squash)
      );
    }

    // oreilles
    if (e.ears) {
      const lag = clamp(-e.jumpV * 0.05, -0.5, 0.5);
      const wob = Math.sin(e.breath * 5) * 0.06;
      e.ears[0].rotation.x = -0.32 + lag * 0.6 + wob;
      e.ears[1].rotation.x = -0.32 + lag * 0.6 - wob;
      e.ears[0].rotation.z = -0.14 + Math.sin(e.breath * 4.2) * 0.05;
      e.ears[1].rotation.z = 0.14 - Math.sin(e.breath * 4.2) * 0.05;
    }

    // bulles de limace
    if (e.type === 'slime') {
      const blob = e.group.children[0];
      if (blob) {
        blob.rotation.y += dt * 0.6;
        blob.position.y = 0.38 + Math.sin(e.breath * 3.2) * 0.03;
      }
    }
  };

  return e;
}

// ------------------------------------------------------------------
// Gestionnaire
// ------------------------------------------------------------------
export function createEnemyManager(scene, fx, audio) {
  const mgr = {
    scene, fx, audio,
    list: [],
    queue: [],
    player: null,
    boss: null,
    kills: 0,
    onKillCb: null,
  };

  function activeCount() {
    let n = 0;
    for (const e of mgr.list) if (!e.dead) n++;
    return n;
  }

  function spawnPoint(playerPos) {
    for (let i = 0; i < 40; i++) {
      const a = rand(TAU);
      const d = rand(26, 46);
      const x = playerPos.x + Math.cos(a) * d;
      const z = playerPos.z + Math.sin(a) * d;
      if (Math.hypot(x, z) > WORLD_BOUND - 8) continue;
      const h = terrainHeight(x, z);
      if (h < WATER_LEVEL + 0.6) continue;
      return new THREE.Vector3(x, h, z);
    }
    const a = rand(TAU);
    const x = clamp(playerPos.x + Math.cos(a) * 30, -WORLD_BOUND + 10, WORLD_BOUND - 10);
    const z = clamp(playerPos.z + Math.sin(a) * 30, -WORLD_BOUND + 10, WORLD_BOUND - 10);
    return new THREE.Vector3(x, terrainHeight(x, z), z);
  }

  function add(type, playerPos, delay = 0) {
    mgr.queue.push({ type, delay, playerPos: playerPos.clone() });
  }

  function spawnNow(type, playerPos) {
    const pos = spawnPoint(playerPos);
    const e = makeEnemy(type, pos, mgr);
    mgr.list.push(e);
    fx.portal(pos);
    audio.summon();
    if (e.isBoss) mgr.boss = e;
    return e;
  }

  function summonAdds(boss, count) {
    const pp = mgr.player ? mgr.player.pos : boss.group.position;
    for (let i = 0; i < count; i++) {
      const a = rand(TAU);
      const d = rand(3, 6);
      const x = boss.group.position.x + Math.cos(a) * d;
      const z = boss.group.position.z + Math.sin(a) * d;
      if (Math.hypot(x, z) > WORLD_BOUND - 6) continue;
      const h = terrainHeight(x, z);
      if (h < WATER_LEVEL + 0.6) continue;
      const pos = new THREE.Vector3(x, h, z);
      const e = makeEnemy('rabbit', pos, mgr);
      mgr.list.push(e);
      fx.portal(pos);
    }
    fx.addShake(0.4);
    audio.bossRoar();
  }

  function onKill(e) {    mgr.kills++;
    const col = e.type === 'slime' ? [0x54ff8a, 0x9dffbc, 0x2fae52]
      : e.isBoss ? [0xff4b63, 0xffffff, 0xb79bff]
      : [0xffffff, 0xffd9e2, 0xf3f1ea];
    fx.particles(e.isBoss ? new THREE.Vector3(e.group.position.x, e.group.position.y + 2, e.group.position.z) : e.group.position, {
      count: e.isBoss ? 90 : 26,
      color: col,
      speed: e.isBoss ? 9 : 5,
      up: 3,
      life: e.isBoss ? 1.3 : 0.8,
      size: e.isBoss ? 1.1 : 0.55,
      gravity: 7,
    });
    audio.enemyDie();
    if (e.isBoss) {
      fx.addShake(1.4);
      mgr.boss = null;
      audio.bossRoar();
    } else {
      fx.addShake(0.15);
    }
    if (mgr.onKillCb) mgr.onKillCb(e);
  }

  // ---------- Vagues ----------
  mgr.activeCount = activeCount;
  mgr.summonAdds = summonAdds;
  mgr.onKill = onKill;

  function startWave(n, playerPos) {
    mgr.queue.length = 0;
    let delay = 0;
    const step = 0.38;

    if (n % 4 === 0) {
      // Vague de boss
      add('boss', playerPos, 0.4);
      const adds = 4 + Math.floor(n * 0.6);
      for (let i = 0; i < adds; i++) add(Math.random() < 0.5 ? 'rabbit' : 'slime', playerPos, 2.5 + i * step);
    } else {
      const pool = [];
      const slimes = Math.min(13, 4 + Math.floor(n * 0.9));
      const rabbits = Math.min(13, 1 + Math.floor(n * 1.4));
      for (let i = 0; i < slimes; i++) pool.push('slime');
      for (let i = 0; i < rabbits; i++) pool.push('rabbit');
      // mélange
      for (let i = pool.length - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const total = Math.min(22, pool.length);
      for (let i = 0; i < total; i++) {
        add(pool[i], playerPos, delay);
        delay += step;
      }
    }
  }

  function update(dt, time) {
    // file d'apparition
    for (let i = mgr.queue.length - 1; i >= 0; i--) {
      const q = mgr.queue[i];
      q.delay -= dt;
      if (q.delay <= 0) {
        spawnNow(q.type, q.playerPos);
        mgr.queue.splice(i, 1);
      }
    }
    for (let i = mgr.list.length - 1; i >= 0; i--) {
      const e = mgr.list[i];
      e.update(dt, time);
      if (e.state === 'dead' && e.deadT > 0.8) {
        mgr.scene.remove(e.group);
        e.group.traverse((o) => {
          if (o.isMesh) {
            o.geometry?.dispose?.();
            if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
            else o.material?.dispose?.();
          }
        });
        mgr.list.splice(i, 1);
      }
    }
  }

  function clearAll() {
    for (const e of mgr.list) mgr.scene.remove(e.group);
    mgr.list.length = 0;
    mgr.queue.length = 0;
    mgr.boss = null;
  }

  /** Coup d'épée : renvoie le nombre de cibles touchées. */
  function meleeHit(origin, yaw, dmg, halfAngle, range, kbDir) {
    let hits = 0;
    for (const e of mgr.list) {
      if (e.dead || e.state === 'spawn') continue;
      const dx = e.group.position.x - origin.x;
      const dz = e.group.position.z - origin.z;
      const d = Math.hypot(dx, dz);
      if (d > range + e.radius) continue;
      const ang = Math.atan2(dx, dz);
      const pad = Math.atan2(e.radius, Math.max(d, 0.35));
      if (Math.abs(angleDelta(yaw, ang)) > halfAngle + pad) continue;
      const killed = e.hurt(dmg, kbDir || { x: Math.sin(yaw), z: Math.cos(yaw) });
      if (killed) {
        fx.damageNumber(
          new THREE.Vector3(e.group.position.x, e.group.position.y + e.radius + 0.9, e.group.position.z),
          String(Math.round(dmg)),
          'crit'
        );
      }
      hits++;
    }
    return hits;
  }

  return {
    enemies: mgr.list,
    startWave,
    update,
    clearAll,
    meleeHit,
    summonAdds,
    activeCount,
    get kills() { return mgr.kills; },
    get boss() { return mgr.boss; },
    get queueEmpty() { return mgr.queue.length === 0; },
    setPlayer(p) { mgr.player = p; },
    setOnKill(cb) { mgr.onKillCb = cb; },
  };
}
