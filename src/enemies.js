// ============ Ennemis : mabeasts — modèles GLB réels animés ============
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { terrainHeight, WATER_LEVEL, WORLD_BOUND, clamp, lerp, damp, dampAngle, angleDelta, rand, TAU } from './utils.js';
import { normalizeModel } from './assets.js';

// ------------------------------------------------------------------
// Table des types de mabeasts
// ------------------------------------------------------------------
const TYPES = {
  wraith: {   // spectre flottant (ancienne limace)
    asset: 'ghost', height: 1.6, radius: 0.62, hp: 34, speed: 3.4, dmg: 8,
    hover: 0.55, stop: 0.9, runDist: 99, humanoid: true,
  },
  fox: {      // renard mabeast rapide (ancien lapin)
    asset: 'fox', height: 0.8, radius: 0.68, hp: 60, speed: 5.0, dmg: 12,
    hover: 0, stop: 1.0, runDist: 6, humanoid: false,
  },
  skeleton: { // squelette guerrier
    asset: 'skeleton', height: 1.75, radius: 0.62, hp: 90, speed: 4.1, dmg: 14,
    hover: 0, stop: 0.95, runDist: 9, humanoid: true,
  },
  boss: {     // Grand Mabeast (tête de citrouille)
    asset: 'boss', height: 3.1, radius: 1.5, hp: 850, speed: 2.9, dmg: 24,
    hover: 0, stop: 5.5, runDist: 99, humanoid: true,
  },
};

// ------------------------------------------------------------------
// Instanciation d'un modèle GLB (clone squelette + matériaux)
// ------------------------------------------------------------------
function instantiate(gltf, targetHeight) {
  const obj = cloneSkeleton(gltf.scene);
  obj.updateMatrixWorld(true);
  const wrapper = normalizeModel(obj, targetHeight);
  const mats = [];
  wrapper.traverse((o) => {
    if (o.isMesh || o.isSkinnedMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (/LOD1/i.test(o.name)) o.visible = false; // LOD basse qualité
      const cloneMat = (m) => {
        const c = m.clone();
        if (!mats.includes(c)) mats.push(c);
        return c;
      };
      o.material = Array.isArray(o.material) ? o.material.map(cloneMat) : cloneMat(o.material);
    }
  });

  const mixer = new THREE.AnimationMixer(wrapper);
  const actions = {};
  for (const clip of gltf.animations || []) actions[clip.name] = mixer.clipAction(clip);
  return { wrapper, mixer, actions, mats };
}

// ------------------------------------------------------------------
// Fabrique d'ennemi
// ------------------------------------------------------------------
function makeEnemy(type, pos, mgr) {
  const cfg = TYPES[type];
  const isBoss = type === 'boss';
  const inst = instantiate(mgr.assets[cfg.asset], cfg.height);
  const { wrapper: group, mixer, actions, mats } = inst;

  group.position.copy(pos);
  group.scale.setScalar(0.01); // pousse depuis 0
  mgr.scene.add(group);

  const baseMats = mats.map((m) => ({ e: m.emissive.clone(), i: m.emissiveIntensity ?? 1 }));

  const e = {
    type, isBoss, cfg, group, mixer, actions, mats, baseMats,
    radius: cfg.radius, hp: cfg.hp, maxHp: cfg.hp, speed: cfg.speed, dmg: cfg.dmg,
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
    animLock: 0,
    curAnim: '',
    dead: false,
    slamDone: false,
    spawnScale: 1,
  };

  // ---------- Animation (one-shot + locomotion) ----------
  e.play = (name, { once = false, fade = 0.14, timeScale = 1, lock = 0 } = {}) => {
    const next = actions[name];
    if (!next) return;
    if (e.curAnim === name && !once) { next.timeScale = timeScale; return; }
    const cur = actions[e.curAnim];
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.timeScale = timeScale;
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    if (cur && cur !== next) cur.crossFadeTo(next, fade, false);
    e.curAnim = name;
    if (lock > 0) e.animLock = lock;
  };

  // ---------- Dégâts reçus ----------
  e.hurt = (amount, dir) => {
    if (e.dead || e.state === 'spawn') return false;
    e.hp -= amount;
    e.flashT = 0.14;
    e.staggerT = isBoss ? 0.1 : 0.3;
    if (!e.dead && actions.hit && e.state !== 'dead') {
      e.play('hit', { once: true, fade: 0.06, lock: 0.55 });
    }
    if (dir) {
      const kb = isBoss ? 2.2 : 6.5;
      e.vel.x += dir.x * kb;
      e.vel.z += dir.z * kb;
    }
    if (e.hp <= 0) {
      e.dead = true;
      e.state = 'dead';
      e.deadT = 0;
      e.animLock = 99;
      e.play('death', { once: true, fade: 0.1 });
      mgr.onKill(e);
    }
    return true;
  };

  // ---------- IA ----------
  const playerPos = () => (mgr.player ? mgr.player.pos : new THREE.Vector3());
  const distToPlayer = () => {
    const pp = playerPos();
    return Math.hypot(pp.x - e.group.position.x, pp.z - e.group.position.z);
  };

  function facePlayer(dt, rate = 8) {
    const pp = playerPos();
    e.yawTarget = Math.atan2(pp.x - e.group.position.x, pp.z - e.group.position.z);
    e.yaw = dampAngle(e.yaw, e.yawTarget, rate, dt);
    e.group.rotation.y = e.yaw;
  }

  function startHop(dur, leadPlayer) {
    const pp = playerPos();
    e.hopFrom.copy(e.group.position);
    let tx = pp.x, tz = pp.z;
    if (leadPlayer && mgr.player) {
      tx += mgr.player.vel.x * 0.22;
      tz += mgr.player.vel.z * 0.22;
    }
    let dx = tx - e.group.position.x, dz = tz - e.group.position.z;
    const d = Math.hypot(dx, dz) || 1;
    const stop = Math.max(0.4, d - (isBoss ? 1.6 : 0.7));
    dx /= d; dz /= d;
    e.hopTo.set(e.group.position.x + dx * stop, 0, e.group.position.z + dz * stop);
    e.hopDur = dur;
    e.hopT = 0;
    e.hopping = true;
    e.jumpV = isBoss ? 7.5 : 5.6;
    e.jumpY = 0;
    e.yawTarget = Math.atan2(dx, dz);
    if (actions.jump) e.play('jump', { once: true, fade: 0.08, lock: dur + 0.35 });
  }

  e.update = (dt, time) => {
    e.t += dt;
    e.breath += dt;
    if (e.animLock > 0) e.animLock -= dt;
    let wantsMove = false;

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
      const k = clamp(e.deadT / 1.4, 0, 1);
      e.group.scale.setScalar(Math.max(0.001, 1 - k * 0.9));
      e.group.position.y -= dt * 0.35;
      mixer.update(dt);
      return;
    }

    // ---------- Apparition ----------
    if (e.state === 'spawn') {
      const k = clamp(e.t / 0.55, 0, 1);
      const overshoot = 1 + Math.sin(k * Math.PI) * 0.18;
      e.group.scale.setScalar(k * k * overshoot);
      e.group.position.y = pos.y + Math.sin(k * Math.PI) * 0.4;
      if (k >= 1) {
        e.state = 'chase';
        e.t = 0;
        e.group.position.y = pos.y;
        e.group.scale.setScalar(1);
        if (!actions.spawn && !actions.idle) e.play('idle');
      } else {
        e.group.rotation.y = e.yaw += dt * 6;
        mixer.update(dt);
        return;
      }
    }

    if (e.staggerT > 0) e.staggerT -= dt;

    // recul
    e.group.position.x += e.vel.x * dt;
    e.group.position.z += e.vel.z * dt;
    const decay = Math.exp(-7 * dt);
    e.vel.x *= decay;
    e.vel.z *= decay;

    const r = Math.hypot(e.group.position.x, e.group.position.z);
    if (r > WORLD_BOUND - 2) {
      const k = (WORLD_BOUND - 2) / r;
      e.group.position.x *= k;
      e.group.position.z *= k;
    }

    const ground = terrainHeight(e.group.position.x, e.group.position.z);
    const d = distToPlayer();
    const playerDead = mgr.player?.isDead;

    // ---------- Saut (renard / boss) ----------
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
      }
      e.group.rotation.y = dampAngle(e.group.rotation.y, e.yawTarget, 10, dt);
      e.yaw = e.group.rotation.y;
    } else {
      if (e.attackCd > 0) e.attackCd -= dt;
      if (e.cooldown > 0) e.cooldown -= dt;
      if (e.attackCdContact > 0) e.attackCdContact -= dt;

      // ---------- Chasse continue ----------
      wantsMove = false;
      if (e.state === 'chase' && e.staggerT <= 0 && !playerDead) {
        facePlayer(dt, isBoss ? 4.5 : 7);
        wantsMove = d > e.cfg.stop;

        if (type === 'fox') {
          // bond d'attaque
          if (e.cooldown <= 0 && d > 2.2 && d < 14) {
            startHop(clamp(d * 0.09, 0.3, 0.6), true);
            e.cooldown = rand(0.7, 1.2);
            wantsMove = false;
          }
        } else if (type === 'boss') {
          e.summonCd -= dt;
          if (e.summonCd <= 0 && mgr.activeCount() < 14) {
            e.summonCd = 9;
            mgr.summonAdds(e, 3);
            if (actions.roar) e.play('roar', { once: true, fade: 0.1, lock: 1.5 });
          }
          if (e.attackCd <= 0) {
            if (d < 7.5 && e.state !== 'slam') {
              e.state = 'slam';
              e.t = 0;
              if (actions.attack_2) e.play('attack_2', { once: true, fade: 0.08, lock: 1.45 });
            } else if (d < 17) {
              startHop(0.6, true);
              e.attackCd = 3.2;
            } else {
              e.attackCd = 0.8;
            }
          }
        }

        if (wantsMove) {
          let dx = playerPos().x - e.group.position.x;
          let dz = playerPos().z - e.group.position.z;
          const dd = Math.hypot(dx, dz) || 1;
          e.group.position.x += (dx / dd) * e.speed * dt;
          e.group.position.z += (dz / dd) * e.speed * dt;
        }
      }

      // ---------- Coup de boss ----------
      if (e.state === 'slam') {
        const st = e.t;
        if (st < 0.8) {
          const k = st / 0.8;
          e.group.scale.set(1 - k * 0.06, 1 + k * 0.14, 1 - k * 0.06);
          e.group.rotation.x = -k * 0.35;
        } else if (!e.slamDone) {
          e.slamDone = true;
          e.group.rotation.x = 0;
          e.group.scale.setScalar(1);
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

      // ---------- Dégâts de contact ----------
      if (e.attackCdContact === undefined) e.attackCdContact = 0;
      if (d < e.radius + 0.55 && e.attackCdContact <= 0 && e.state !== 'slam') {
        if (e.state === 'chase' || e.hopping) {
          if (mgr.player.takeDamage(e.dmg, e.group.position)) {
            e.attackCdContact = 1.1;
            if (actions.attack_1 && !e.hopping) e.play('attack_1', { once: true, fade: 0.08, lock: 0.7 });
          } else if (mgr.player.mode === 'roll') {
            e.attackCdContact = 0.5;
          }
        }
      }
    }

    // ---------- Hauteur ----------
    if (e.hopping) {
      e.group.position.y = ground + e.jumpY;
    } else if (cfg.hover > 0) {
      e.group.position.y = ground + cfg.hover + Math.sin(e.breath * 2.2) * 0.12;
    } else {
      e.group.position.y = ground;
    }

    // ---------- Choix d'animation ----------
    if (e.animLock <= 0) {
      if (e.hopping) {
        if (actions.jump) e.play('jump', { once: true, fade: 0.08, lock: e.hopDur + 0.3 });
      } else if (e.staggerT > 0 && actions.hit) {
        e.play('hit', { once: true, fade: 0.06, lock: 0.5 });
      } else if (wantsMove) {
        const runIt = d > e.cfg.runDist;
        if (runIt && actions.run) e.play('run');
        else if (actions.walk) e.play('walk');
        else if (actions.idle) e.play('idle');
      } else if (actions.idle) {
        e.play('idle');
      }
    }

    mixer.update(dt);
  };

  return e;
}

// ------------------------------------------------------------------
// Gestionnaire
// ------------------------------------------------------------------
export function createEnemyManager(scene, fx, audio, assets) {
  const mgr = {
    scene, fx, audio, assets,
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
    if (e.actions.spawn) e.play('spawn', { once: true, fade: 0.05, lock: 1.15 });
    fx.portal(pos);
    audio.summon();
    if (e.isBoss) mgr.boss = e;
    return e;
  }

  function summonAdds(boss, count) {
    for (let i = 0; i < count; i++) {
      const a = rand(TAU);
      const d = rand(3, 6);
      const x = boss.group.position.x + Math.cos(a) * d;
      const z = boss.group.position.z + Math.sin(a) * d;
      if (Math.hypot(x, z) > WORLD_BOUND - 6) continue;
      const h = terrainHeight(x, z);
      if (h < WATER_LEVEL + 0.6) continue;
      const pos = new THREE.Vector3(x, h, z);
      const type = Math.random() < 0.5 ? 'fox' : 'skeleton';
      const e = makeEnemy(type, pos, mgr);
      mgr.list.push(e);
      if (e.actions.spawn) e.play('spawn', { once: true, fade: 0.05, lock: 1.15 });
      fx.portal(pos);
    }
    fx.addShake(0.4);
    audio.bossRoar();
  }

  function onKill(e) {
    mgr.kills++;
    const col = e.type === 'wraith' ? [0x9dffbc, 0x54ff8a, 0xd7ffe9]
      : e.isBoss ? [0xff4b63, 0xffd166, 0xffffff]
      : [0xffffff, 0xffd9e2, 0xb79bff];
    fx.particles(
      e.isBoss
        ? new THREE.Vector3(e.group.position.x, e.group.position.y + 2, e.group.position.z)
        : e.group.position,
      {
        count: e.isBoss ? 90 : 26,
        color: col,
        speed: e.isBoss ? 9 : 5,
        up: 3,
        life: e.isBoss ? 1.3 : 0.8,
        size: e.isBoss ? 1.1 : 0.55,
        gravity: 7,
      }
    );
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

  mgr.activeCount = activeCount;
  mgr.summonAdds = summonAdds;
  mgr.onKill = onKill;

  // ---------- Vagues ----------
  function startWave(n, playerPos) {
    mgr.queue.length = 0;
    let delay = 0;
    const step = 0.38;

    if (n % 4 === 0) {
      add('boss', playerPos, 0.4);
      const adds = 4 + Math.floor(n * 0.6);
      for (let i = 0; i < adds; i++) {
        add(Math.random() < 0.5 ? 'fox' : 'skeleton', playerPos, 2.5 + i * step);
      }
    } else {
      const pool = [];
      const wraiths = Math.min(12, 4 + Math.floor(n * 0.8));
      const foxes = Math.min(12, 1 + Math.floor(n * 1.2));
      const skeletons = n >= 3 ? Math.min(7, n - 2) : 0;
      for (let i = 0; i < wraiths; i++) pool.push('wraith');
      for (let i = 0; i < foxes; i++) pool.push('fox');
      for (let i = 0; i < skeletons; i++) pool.push('skeleton');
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
      if (e.state === 'dead' && e.deadT > (e.isBoss ? 1.9 : 1.5)) {
        mgr.scene.remove(e.group);
        e.group.traverse((o) => {
          if (o.isMesh && o.material) {
            if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
            else o.material.dispose(); // géométrie partagée : ne pas disposer
          }
        });
        mgr.list.splice(i, 1);
      }
    }
  }

  function clearAll() {
    for (const e of mgr.list) {
      mgr.scene.remove(e.group);
      e.group.traverse((o) => {
        if (o.isMesh && o.material) {
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    }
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
