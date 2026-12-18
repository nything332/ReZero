// ============ Effets : particules, arcs d'épée, secousses, dégâts flottants ============
import * as THREE from 'three';

const MAX_PARTICLES = 2000;

function makeParticleSystem() {
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const colors = new Float32Array(MAX_PARTICLES * 3);
  const sizes = new Float32Array(MAX_PARTICLES);
  const alphas = new Float32Array(MAX_PARTICLES);
  const vels = new Float32Array(MAX_PARTICLES * 3);
  const life = new Float32Array(MAX_PARTICLES);
  const maxLife = new Float32Array(MAX_PARTICLES);
  const gravity = new Float32Array(MAX_PARTICLES);
  const drag = new Float32Array(MAX_PARTICLES);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) } },
    vertexShader: /* glsl */ `
      uniform float uPixelRatio;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      varying vec3 vCol;
      varying float vA;
      void main() {
        vCol = aColor;
        vA = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * (105.0 / max(-mv.z, 1.0));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      varying float vA;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q);
        float a = smoothstep(0.5, 0.08, d) * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vCol * 1.6, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  let cursor = 0;
  const c = new THREE.Color();

  function spawn(pos, opts) {
    const count = opts.count ?? 12;
    for (let k = 0; k < count; k++) {
      const i = cursor;
      cursor = (cursor + 1) % MAX_PARTICLES;
      const ix = i * 3;
      positions[ix] = pos.x;
      positions[ix + 1] = pos.y;
      positions[ix + 2] = pos.z;

      const speed = opts.speed ?? 4;
      const dir = opts.dir ?? null;
      let vx = Math.random() - 0.5;
      let vy = Math.random() - 0.5;
      let vz = Math.random() - 0.5;
      const len = Math.hypot(vx, vy, vz) || 1;
      vx /= len; vy /= len; vz /= len;
      if (dir) {
        vx = dir.x + vx * 0.7;
        vy = dir.y + vy * 0.7;
        vz = dir.z + vz * 0.7;
        const l2 = Math.hypot(vx, vy, vz) || 1;
        vx /= l2; vy /= l2; vz /= l2;
      }
      const sp = speed * (0.45 + Math.random() * 0.9);
      vels[ix] = vx * sp;
      vels[ix + 1] = vy * sp + (opts.up ?? 0);
      vels[ix + 2] = vz * sp;

      if (Array.isArray(opts.color)) {
        c.setHex(opts.color[(Math.random() * opts.color.length) | 0]);
      } else {
        c.setHex(opts.color ?? 0xffffff);
      }
      colors[ix] = c.r; colors[ix + 1] = c.g; colors[ix + 2] = c.b;

      sizes[i] = (opts.size ?? 0.5) * (0.6 + Math.random() * 0.9);
      const l = (opts.life ?? 0.7) * (0.7 + Math.random() * 0.6);
      life[i] = l;
      maxLife[i] = l;
      alphas[i] = 1;
      gravity[i] = opts.gravity ?? 9;
      drag[i] = opts.drag ?? 1.6;
    }
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  function update(dt) {
    let any = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (life[i] <= 0) continue;
      any = true;
      life[i] -= dt;
      const ix = i * 3;
      vels[ix + 1] -= gravity[i] * dt;
      const d = Math.exp(-drag[i] * dt);
      vels[ix] *= d;
      vels[ix + 1] *= d;
      vels[ix + 2] *= d;
      positions[ix] += vels[ix] * dt;
      positions[ix + 1] += vels[ix + 1] * dt;
      positions[ix + 2] += vels[ix + 2] * dt;
      const t = Math.max(0, life[i] / maxLife[i]);
      alphas[i] = t * t;
      if (life[i] <= 0) alphas[i] = 0;
    }
    if (any) {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
    }
  }

  return { points, spawn, update };
}

export function createFX() {
  const particles = makeParticleSystem();

  // ---------- Arcs d'épée ----------
  const slashGeo = new THREE.RingGeometry(1.0, 1.55, 36, 1, 0, 2.1);
  const activeSlashes = [];

  function slash(origin, yaw, side = 1) {
    const mat = new THREE.MeshBasicMaterial({
      color: side > 0 ? 0xdff2ff : 0xcfe4ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(slashGeo, mat);
    // plan vertical contenant l'avant du joueur ; normale = droite du joueur
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    mesh.quaternion.copy(q);
    mesh.rotateZ(side > 0 ? -2.2 : 0.1); // le segment balaye l'arc du coup
    mesh.position.copy(origin);
    // recentre l'arc sur le joueur
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    mesh.position.addScaledVector(fwd, 0.6);
    mesh.position.y = origin.y + 0.1;
    mesh.renderOrder = 5;
    sceneRef?.add(mesh);
    activeSlashes.push({ mesh, t: 0, life: 0.24, side, yaw, origin: origin.clone() });
    return mesh;
  }

  // ---------- Ondes de choc ----------
  const shockGeo = new THREE.RingGeometry(0.88, 1, 64);
  const activeShocks = [];

  function shockwave(pos, maxR = 7, color = 0xbfe0ff) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(shockGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(pos);
    mesh.position.y += 0.15;
    mesh.renderOrder = 5;
    sceneRef?.add(mesh);
    activeShocks.push({ mesh, t: 0, life: 0.55, maxR });
    return mesh;
  }

  function portal(pos) {
    shockwave(pos, 3.2, 0xa66bff);
    particles.spawn(new THREE.Vector3(pos.x, pos.y + 0.6, pos.z), {
      count: 22, color: [0x9a5cff, 0xd7b3ff, 0x6d28d9], speed: 3.4, up: 2.4,
      life: 0.8, size: 0.55, gravity: 3, drag: 2.2,
    });
  }

  // ---------- Chiffres de dégâts (DOM) ----------
  const floaters = [];
  const floaterRoot = document.getElementById('floaters');
  const proj = new THREE.Vector3();

  function damageNumber(worldPos, text, cls = '') {
    const el = document.createElement('div');
    el.className = `dmg ${cls}`;
    el.textContent = text;
    floaterRoot.appendChild(el);
    floaters.push({
      el,
      pos: worldPos.clone(),
      vel: new THREE.Vector3((Math.random() - 0.5) * 1.4, 2.6, (Math.random() - 0.5) * 1.4),
      life: 1.05,
    });
  }

  // ---------- Secousse caméra ----------
  let shake = 0;
  function addShake(a) { shake = Math.min(1.6, shake + a); }

  const tmpOffset = new THREE.Vector3();
  function applyShake(camera, dt) {
    if (shake > 0.001) {
      const s = shake * shake * 0.32;
      tmpOffset.set(
        (Math.random() - 0.5) * s,
        (Math.random() - 0.5) * s,
        (Math.random() - 0.5) * s * 0.5
      );
      camera.position.add(tmpOffset);
      shake = Math.max(0, shake - dt * 3.4);
    }
  }

  let sceneRef = null;
  function attach(scene) {
    sceneRef = scene;
    scene.add(particles.points);
  }

  function update(dt, camera) {
    particles.update(dt);

    for (let i = activeSlashes.length - 1; i >= 0; i--) {
      const s = activeSlashes[i];
      s.t += dt;
      const p = s.t / s.life;
      if (p >= 1) {
        sceneRef?.remove(s.mesh);
        s.mesh.material.dispose();
        activeSlashes.splice(i, 1);
        continue;
      }
      // balayage + fondu
      const swing = s.side > 0 ? -2.2 + p * 2.6 : 0.1 - p * 2.6;
      s.mesh.rotation.set(0, s.yaw, swing);
      s.mesh.material.opacity = (1 - p) * 0.95;
      s.mesh.scale.setScalar(1 + p * 0.35);
    }

    for (let i = activeShocks.length - 1; i >= 0; i--) {
      const s = activeShocks[i];
      s.t += dt;
      const p = s.t / s.life;
      if (p >= 1) {
        sceneRef?.remove(s.mesh);
        s.mesh.material.dispose();
        activeShocks.splice(i, 1);
        continue;
      }
      const e = 1 - Math.pow(1 - p, 2.2);
      s.mesh.scale.setScalar(0.4 + e * s.maxR);
      s.mesh.material.opacity = (1 - p) * 0.9;
    }

    // flottants
    const w = window.innerWidth, h = window.innerHeight;
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.pos.addScaledVector(f.vel, dt);
      f.vel.y -= dt * 1.6;
      if (f.life <= 0) {
        f.el.remove();
        floaters.splice(i, 1);
        continue;
      }
      proj.copy(f.pos).project(camera);
      if (proj.z > 1) { f.el.style.opacity = '0'; continue; }
      const x = (proj.x * 0.5 + 0.5) * w;
      const y = (-proj.y * 0.5 + 0.5) * h;
      f.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(Math.min(1, f.life * 2.2));
    }
  }

  return {
    attach,
    update,
    particles: particles.spawn,
    slash,
    shockwave,
    portal,
    damageNumber,
    addShake,
    applyShake,
  };
}
