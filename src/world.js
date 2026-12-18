// ============ Monde : terrain, lac, herbe, arbres, rochers, faune ============
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  WATER_LEVEL, TERRAIN_SIZE, terrainHeight, pathX, distToPath,
  fbm, noise2, sstep, rand, randInt, clamp, TAU, SUN_DIR, IS_MOBILE,
} from './utils.js';

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------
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
    // toutes les géométries doivent être du même type (indexées ou non)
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

// ------------------------------------------------------------------
// Terrain
// ------------------------------------------------------------------
function buildTerrain() {
  const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 230, 230);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
  }
  geo.computeVertexNormals();

  // Couleurs par vertex : herbe, chemin, sable, roche, sous-eau
  const colors = new Float32Array(pos.count * 3);
  const nor = geo.attributes.normal;
  const grassA = new THREE.Color(0x4a8f3c);
  const grassB = new THREE.Color(0x6fae4b);
  const grassDry = new THREE.Color(0x8fae52);
  const dirt = new THREE.Color(0x7a5b3c);
  const dirtDark = new THREE.Color(0x5e452e);
  const sand = new THREE.Color(0xcabb8d);
  const mud = new THREE.Color(0x5d6b4a);
  const rock = new THREE.Color(0x8b857a);
  const rockDark = new THREE.Color(0x6a655c);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ny = nor.getY(i);
    const n = fbm(x * 0.045 + 7.3, z * 0.045 - 2.1, 4);
    const n2 = noise2(x * 0.22, z * 0.22);

    // Herbe variée
    tmp.copy(grassA).lerp(grassB, n);
    if (n2 > 0.62) tmp.lerp(grassDry, (n2 - 0.62) * 1.6);

    // Chemin de terre
    const pd = distToPath(x, z);
    const path = sstep(4.6, 2.4, pd);
    if (path > 0) {
      const edge = sstep(4.6, 3.4, pd);
      tmp.lerp(dirt, path * 0.92);
      if (edge < 1) tmp.lerp(dirtDark, (1 - edge) * 0.35);
      // traces de pas
      tmp.multiplyScalar(0.92 + 0.16 * noise2(z * 0.8, x * 0.8));
    }

    // Plage / sous-eau
    const beach = sstep(WATER_LEVEL + 1.5, WATER_LEVEL + 0.15, y);
    if (beach > 0) tmp.lerp(sand, beach * 0.95);
    if (y < WATER_LEVEL) {
      const depth = clamp((WATER_LEVEL - y) / 5, 0, 1);
      tmp.lerp(mud, 0.55 + depth * 0.4);
    }

    // Pentes rocheuses
    const steep = sstep(0.78, 0.5, ny);
    if (steep > 0) tmp.lerp(rock, steep * 0.85);
    if (y > 6.5) tmp.lerp(rockDark, sstep(6.5, 9.5, y) * 0.7);

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

// ------------------------------------------------------------------
// Lac (shader eau)
// ------------------------------------------------------------------
function buildWater() {
  const geo = new THREE.PlaneGeometry(230, 230, 72, 72);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SUN_DIR.clone() },
      uDeep: { value: new THREE.Color(0x0a2b47) },
      uShallow: { value: new THREE.Color(0x2f7fa8) },
      uSky: { value: new THREE.Color(0xf0c39a) },
      uFogColor: { value: new THREE.Color(0xe8b98d) },
      uFogDensity: { value: 0.0062 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vDepth;

      float wave(vec2 p, float t) {
        float h = 0.0;
        h += sin(p.x * 0.8 + t * 1.5) * 0.055;
        h += sin(p.y * 0.62 - t * 1.15) * 0.05;
        h += sin((p.x + p.y) * 1.15 + t * 2.1) * 0.03;
        h += sin((p.x - p.y * 0.7) * 1.9 - t * 2.6) * 0.016;
        return h;
      }

      void main() {
        vec3 p = position;
        vec4 w0 = modelMatrix * vec4(p, 1.0);
        float h = wave(w0.xz, uTime);
        // dérivées analytiques pour la normale
        float e = 0.35;
        float hx = wave(w0.xz + vec2(e, 0.0), uTime);
        float hz = wave(w0.xz + vec2(0.0, e), uTime);
        p.y += h;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
        vDepth = h;
        vec4 mv = viewMatrix * w;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir, uDeep, uShallow, uSky, uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vDepth;

      void main() {
        vec3 n = normalize(vNormal);
        // agitation micro-détails
        float ripple = sin(vWorld.x * 6.5 + uTime * 3.0) * sin(vWorld.z * 5.5 - uTime * 2.4);
        n.xz += ripple * 0.045;
        n = normalize(n);

        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);

        vec3 col = mix(uDeep, uShallow, clamp(0.35 + vDepth * 5.0, 0.0, 1.0));
        col = mix(col, uSky, fres * 0.8);

        // reflet spéculaire du soleil
        vec3 halfV = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(n, halfV), 0.0), 220.0) * 2.4;
        col += vec3(1.0, 0.9, 0.75) * spec;

        // étincelles
        float spark = pow(max(dot(n, halfV), 0.0), 60.0) * 0.35;
        col += vec3(1.0, 0.85, 0.6) * spark;

        // brume
        float dist = length(cameraPosition - vWorld);
        float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, f);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(58, WATER_LEVEL, -46);
  mesh.receiveShadow = false;
  return { mesh, mat };
}

// ------------------------------------------------------------------
// Herbe instanciée (shader avec vent)
// ------------------------------------------------------------------
function buildGrass() {
  const COUNT = IS_MOBILE ? 9000 : 22000;
  const blade = new THREE.PlaneGeometry(0.13, 0.72, 1, 3);
  blade.translate(0, 0.36, 0);

  const geo = new THREE.InstancedBufferGeometry();
  geo.index = blade.index;
  geo.attributes.position = blade.attributes.position;
  geo.attributes.uv = blade.attributes.uv;
  geo.attributes.normal = blade.attributes.normal;

  const phases = new Float32Array(COUNT);
  const iMatrix = [];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const colors = [];
  const placements = [];

  let placed = 0;
  let guard = 0;
  while (placed < COUNT && guard < COUNT * 30) {
    guard++;
    const ang = rand(TAU);
    const r = Math.pow(Math.random(), 0.62) * 148;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    const h = terrainHeight(x, z);
    if (h < WATER_LEVEL + 0.35) continue;
    if (distToPath(x, z) < 3.4) continue;
    if (Math.hypot(x, z) < 3.2) continue;
    const n = fbm(x * 0.06, z * 0.06, 3);
    if (n < 0.34) continue; // touffes espacées

    dummy.position.set(x, h - 0.02, z);
    dummy.rotation.set(0, rand(TAU), 0);
    const s = rand(0.65, 1.5) * (0.75 + n * 0.6);
    dummy.scale.set(s * rand(0.8, 1.25), s, s);
    dummy.updateMatrix();
    placements.push(dummy.matrix.clone());
    phases[placed] = rand(TAU);

    // vert variable + quelques touches dorées
    const g = rand(0.24, 0.34);
    color.setHSL(0.26 + (n - 0.5) * 0.08 + rand(-0.02, 0.02), 0.55 + rand(-0.1, 0.15), g);
    if (Math.random() < 0.07) color.setHSL(0.13, 0.5, g + 0.06); // herbe sèche
    colors.push(color.clone());
    placed++;
  }
  const count = placed;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SUN_DIR.clone() },
      uFogColor: { value: new THREE.Color(0xe8b98d) },
      uFogDensity: { value: 0.0062 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aPhase;
      varying vec2 vUv;
      varying vec3 vCol;
      varying float vFog;
      varying vec3 vN;

      void main() {
        vUv = uv;
        vec4 world = instanceMatrix * vec4(position, 1.0);
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = vec3(0.4, 0.6, 0.3);
        #endif

        // rétrécissement de la pointe (lame effilée)
        vec3 pos = position;
        pos.x *= (1.0 - uv.y * 0.88);

        world = instanceMatrix * vec4(pos, 1.0);

        // vent
        float sway = sin(uTime * 1.7 + aPhase + world.x * 0.12 + world.z * 0.1)
                   + 0.45 * sin(uTime * 3.3 + aPhase * 1.7);
        float bend = uv.y * uv.y;
        world.x += sway * bend * 0.16;
        world.z += sway * bend * 0.10;

        vN = normalize(mat3(instanceMatrix) * normal);
        vec4 mv = viewMatrix * world;
        vFog = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir, uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vCol;
      varying float vFog;
      varying vec3 vN;

      void main() {
        vec3 base = vCol * 0.42;
        vec3 tip = vCol * 1.45;
        vec3 col = mix(base, tip, smoothstep(0.0, 1.0, vUv.y));
        float ndl = max(dot(normalize(vN), uSunDir), 0.0);
        col *= 0.72 + 0.55 * ndl;
        col *= 0.9 + 0.2 * vUv.y;
        float f = 1.0 - exp(-uFogDensity * uFogDensity * vFog * vFog);
        col = mix(col, uFogColor, f);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    fog: false,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  for (let i = 0; i < count; i++) {
    mesh.setMatrixAt(i, placements[i]);
    mesh.setColorAt(i, colors[i]);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases.subarray(0, count), 1));
  geo.instanceCount = count;
  mesh.frustumCulled = false;
  return { mesh, mat };
}

// ------------------------------------------------------------------
// Arbres
// ------------------------------------------------------------------
function makeBroadleafGeometry() {
  const trunk = new THREE.CylinderGeometry(0.2, 0.42, 3.4, 7, 1);
  trunk.translate(0, 1.7, 0);
  const parts = [{ geo: trunk, color: 0x5b4430 }];

  // branches
  for (let i = 0; i < 3; i++) {
    const b = new THREE.CylinderGeometry(0.07, 0.14, 1.6, 5);
    const a = (i / 3) * TAU + 0.5;
    b.rotateZ(Math.PI / 2.6);
    b.rotateY(a);
    b.translate(Math.cos(a) * 0.7, 3.1 + i * 0.28, Math.sin(a) * 0.7);
    parts.push({ geo: b, color: 0x5b4430 });
  }

  // feuillage en boules
  const blobs = [
    [0, 4.5, 0, 1.9],
    [1.1, 4.0, 0.6, 1.3],
    [-1.0, 4.1, -0.5, 1.35],
    [0.4, 3.7, -1.1, 1.15],
    [-0.5, 3.8, 1.05, 1.2],
    [0.2, 5.3, -0.3, 1.25],
  ];
  for (const [x, y, z, s] of blobs) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const hue = 0.27 + rand(-0.035, 0.045);
    parts.push({
      geo: g,
      color: new THREE.Color().setHSL(hue, 0.55, rand(0.3, 0.42)),
      p: [x + rand(-0.15, 0.15), y + rand(-0.1, 0.1), z + rand(-0.15, 0.15)],
      s: [s, s * rand(0.8, 1.0), s],
    });
  }
  return mergeParts(parts);
}

function makePineGeometry() {
  const trunk = new THREE.CylinderGeometry(0.16, 0.3, 2.6, 6);
  trunk.translate(0, 1.3, 0);
  const parts = [{ geo: trunk, color: 0x4d3a28 }];
  const tiers = [
    [2.3, 1.75, 2.3],
    [3.5, 1.4, 1.95],
    [4.6, 1.0, 1.5],
    [5.5, 0.65, 1.05],
  ];
  for (const [y, r, h] of tiers) {
    const c = new THREE.ConeGeometry(r, h, 8);
    c.translate(0, y, 0);
    parts.push({ geo: c, color: new THREE.Color().setHSL(0.31, 0.45, rand(0.2, 0.3)) });
  }
  return mergeParts(parts);
}

function scatter(count, minR, opts = {}) {
  const out = [];
  let guard = 0;
  while (out.length < count && guard < count * 60) {
    guard++;
    const ang = rand(TAU);
    const r = rand(minR, opts.maxR ?? 200);
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    const h = terrainHeight(x, z);
    if (h < WATER_LEVEL + 0.8) continue;
    if (distToPath(x, z) < (opts.pathClear ?? 5)) continue;
    if (Math.hypot(x, z) < (opts.centerClear ?? 11)) continue;
    if (opts.slopeCheck) {
      const e = 1.2;
      const sx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
      const sz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
      if (Math.hypot(sx, sz) / (2 * e) > 0.55) continue;
    }
    out.push({ x, z, h });
  }
  return out;
}

function buildTrees() {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0,
    flatShading: true,
  });
  const group = new THREE.Group();

  const broadGeo = makeBroadleafGeometry();
  const pineGeo = makePineGeometry();

  const broadSpots = scatter(75, 14, { maxR: 205, centerClear: 13, slopeCheck: true });
  const pineSpots = scatter(65, 16, { maxR: 208, centerClear: 15, slopeCheck: true });

  const dummy = new THREE.Object3D();
  const broad = new THREE.InstancedMesh(broadGeo, mat, broadSpots.length);
  broadSpots.forEach((s, i) => {
    dummy.position.set(s.x, s.h - 0.1, s.z);
    dummy.rotation.set(rand(-0.05, 0.05), rand(TAU), rand(-0.05, 0.05));
    const sc = rand(0.75, 1.65);
    dummy.scale.set(sc * rand(0.9, 1.15), sc, sc * rand(0.9, 1.15));
    dummy.updateMatrix();
    broad.setMatrixAt(i, dummy.matrix);
  });
  broad.castShadow = true;
  broad.receiveShadow = true;
  broad.instanceMatrix.needsUpdate = true;
  group.add(broad);

  const pine = new THREE.InstancedMesh(pineGeo, mat, pineSpots.length);
  pineSpots.forEach((s, i) => {
    dummy.position.set(s.x, s.h - 0.1, s.z);
    dummy.rotation.set(rand(-0.04, 0.04), rand(TAU), rand(-0.04, 0.04));
    const sc = rand(0.7, 1.6);
    dummy.scale.set(sc, sc * rand(0.9, 1.3), sc);
    dummy.updateMatrix();
    pine.setMatrixAt(i, dummy.matrix);
  });
  pine.castShadow = true;
  pine.receiveShadow = true;
  pine.instanceMatrix.needsUpdate = true;
  group.add(pine);

  return group;
}

// ------------------------------------------------------------------
// Rochers
// ------------------------------------------------------------------
function buildRocks() {
  const base = new THREE.IcosahedronGeometry(1, 1);
  const pos = base.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = Math.round(v.x * 50) * 73856093 ^ Math.round(v.y * 50) * 19349663 ^ Math.round(v.z * 50) * 83492791;
    const s = 0.72 + ((Math.abs(key) % 1000) / 1000) * 0.6;
    v.multiplyScalar(s);
    pos.setXYZ(i, v.x, v.y * 0.8, v.z);
  }
  base.computeVertexNormals();
  const n = base.attributes.position.count;
  const cols = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.setHSL(0.09, 0.08, rand(0.34, 0.5));
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  base.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  const spots = scatter(95, 8, { maxR: 200, centerClear: 7, pathClear: 4 });
  const mesh = new THREE.InstancedMesh(base, mat, spots.length);
  const dummy = new THREE.Object3D();
  spots.forEach((s, i) => {
    const sc = rand(0.35, 1.9);
    dummy.position.set(s.x, s.h - sc * rand(0.1, 0.4), s.z);
    dummy.rotation.set(rand(-0.5, 0.5), rand(TAU), rand(-0.5, 0.5));
    dummy.scale.set(sc, sc * rand(0.6, 1.1), sc);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

// ------------------------------------------------------------------
// Fleurs
// ------------------------------------------------------------------
function buildFlowers() {
  const a = new THREE.PlaneGeometry(0.22, 0.3);
  a.translate(0, 0.15, 0);
  const b = a.clone();
  b.rotateY(Math.PI / 2);
  const geo = mergeGeometries([a, b], false);
  a.dispose(); b.dispose();
  paint(geo, 0xffffff); // couleur de base blanche (l'instance colore)

  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const COUNT = IS_MOBILE ? 550 : 950;
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const palette = [0xff9ecf, 0xffffff, 0xffe36b, 0xff6b6b, 0xc79bff];
  let i = 0;
  let guard = 0;
  while (i < COUNT && guard < COUNT * 40) {
    guard++;
    const ang = rand(TAU);
    const r = Math.pow(Math.random(), 0.7) * 120;
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
    const h = terrainHeight(x, z);
    if (h < WATER_LEVEL + 0.6) continue;
    if (distToPath(x, z) < 3.6) continue;
    if (Math.hypot(x, z) < 4) continue;
    if (fbm(x * 0.06, z * 0.06, 3) < 0.4) continue;
    dummy.position.set(x, h, z);
    dummy.rotation.set(0, rand(TAU), 0);
    const s = rand(0.7, 1.5);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    col.setHex(palette[randInt(0, palette.length - 1)]);
    mesh.setColorAt(i, col);
    i++;
  }
  mesh.count = i;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.receiveShadow = false;
  return mesh;
}

// ------------------------------------------------------------------
// Baleine Blanche — créature ambiante dans le ciel
// ------------------------------------------------------------------
function buildWhale() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xdfe7ee,
    roughness: 0.65,
    metalness: 0.05,
    emissive: 0x243447,
    emissiveIntensity: 0.35,
  });
  const belly = new THREE.MeshStandardMaterial({ color: 0xb9c4cf, roughness: 0.7 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), mat);
  body.scale.set(4.2, 2.0, 10.5);
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat);
  head.scale.set(3.6, 2.1, 3.4);
  head.position.z = 7.4;
  g.add(head);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), belly);
  jaw.scale.set(3.0, 1.1, 4.4);
  jaw.position.set(0, -1.0, 6.6);
  g.add(jaw);

  // nageoires
  const finGeo = new THREE.SphereGeometry(1, 12, 8);
  const finL = new THREE.Mesh(finGeo, mat);
  finL.scale.set(3.4, 0.28, 1.6);
  finL.position.set(3.6, -0.6, 2.4);
  finL.rotation.z = -0.45;
  g.add(finL);
  const finR = finL.clone();
  finR.position.x = -3.6;
  finR.rotation.z = 0.45;
  g.add(finR);

  // queue
  const tailPivot = new THREE.Group();
  tailPivot.position.z = -9.6;
  const flukeGeo = new THREE.SphereGeometry(1, 12, 8);
  const fl1 = new THREE.Mesh(flukeGeo, mat);
  fl1.scale.set(3.6, 0.3, 2.4);
  fl1.position.set(2.6, 0, -1.4);
  fl1.rotation.y = -0.5;
  tailPivot.add(fl1);
  const fl2 = fl1.clone();
  fl2.position.x = -2.6;
  fl2.rotation.y = 0.5;
  tailPivot.add(fl2);
  g.add(tailPivot);

  // petite dorsale
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.2, 6), mat);
  dorsal.position.set(0, 1.9, -3.5);
  dorsal.rotation.x = -0.5;
  g.add(dorsal);

  // yeux
  const eyeGeo = new THREE.SphereGeometry(0.32, 10, 8);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x10151c, roughness: 0.3 });
  const e1 = new THREE.Mesh(eyeGeo, eyeMat);
  e1.position.set(2.9, 0.5, 8.2);
  g.add(e1);
  const e2 = e1.clone();
  e2.position.x = -2.9;
  g.add(e2);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  g.scale.setScalar(2.6);
  return { group: g, tailPivot };
}

// ------------------------------------------------------------------
// Lucioles / poussière lumineuse
// ------------------------------------------------------------------
function buildFireflies() {
  const COUNT = IS_MOBILE ? 240 : 420;
  const positions = new Float32Array(COUNT * 3);
  const phases = new Float32Array(COUNT);
  const sizes = new Float32Array(COUNT);
  const vels = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    positions[i * 3] = rand(-55, 55);
    positions[i * 3 + 1] = rand(0.4, 7);
    positions[i * 3 + 2] = rand(-55, 55);
    phases[i] = rand(TAU);
    sizes[i] = rand(0.5, 1.6);
    vels[i * 3] = rand(-0.35, 0.35);
    vels[i * 3 + 1] = rand(-0.1, 0.22);
    vels[i * 3 + 2] = rand(-0.35, 0.35);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uColor: { value: new THREE.Color(0xffd9a0) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uPixelRatio;
      attribute float aPhase, aSize;
      varying float vTw;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.6 + aPhase) * 1.4;
        p.y += sin(uTime * 0.9 + aPhase * 1.7) * 0.7;
        p.z += cos(uTime * 0.5 + aPhase * 1.3) * 1.4;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vTw = 0.55 + 0.45 * sin(uTime * 2.2 + aPhase * 3.0);
        gl_PointSize = aSize * uPixelRatio * (62.0 / max(-mv.z, 1.0));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vTw;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q);
        float a = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(uColor * vTw * 1.6, a * vTw);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, mat, positions, vels, phases, count: COUNT };
}

// ------------------------------------------------------------------
// Monde complet
// ------------------------------------------------------------------
export function createWorld(scene) {
  const terrain = buildTerrain();
  scene.add(terrain);

  const water = buildWater();
  scene.add(water.mesh);

  const grass = buildGrass();
  scene.add(grass.mesh);

  const trees = buildTrees();
  scene.add(trees);

  const rocks = buildRocks();
  scene.add(rocks);

  const flowers = buildFlowers();
  scene.add(flowers);

  // Baleine en fond
  const whale = buildWhale();
  scene.add(whale.group);
  let whaleAngle = rand(TAU);

  const fireflies = buildFireflies();
  scene.add(fireflies.points);

  const tmp = new THREE.Vector3();

  function update(time, dt, playerPos) {
    water.mat.uniforms.uTime.value = time;
    grass.mat.uniforms.uTime.value = time;
    fireflies.mat.uniforms.uTime.value = time;

    // Baleine : grand cercle lent dans le ciel
    whaleAngle += dt * 0.021;
    const wr = 215;
    const wx = Math.cos(whaleAngle) * wr;
    const wz = Math.sin(whaleAngle) * wr;
    const wy = 62 + Math.sin(whaleAngle * 2.3) * 9;
    whale.group.position.set(wx, wy, wz);
    whale.group.rotation.y = -whaleAngle + Math.PI / 2 + Math.PI;
    whale.tailPivot.rotation.x = Math.sin(time * 1.1) * 0.35;
    whale.group.rotation.z = Math.sin(time * 0.5) * 0.06;

    // Lucioles : dérive + wrap autour du joueur
    const pos = fireflies.positions;
    const vel = fireflies.vels;
    for (let i = 0; i < fireflies.count; i++) {
      const ix = i * 3;
      pos[ix] += vel[ix] * dt;
      pos[ix + 1] += vel[ix + 1] * dt;
      pos[ix + 2] += vel[ix + 2] * dt;
      if (pos[ix + 1] < 0.3 || pos[ix + 1] > 9) vel[ix + 1] *= -1;

      tmp.set(pos[ix] - playerPos.x, 0, pos[ix + 2] - playerPos.z);
      const d = Math.hypot(tmp.x, tmp.z);
      if (d > 58) {
        const ang = rand(TAU);
        const r = rand(8, 46);
        pos[ix] = playerPos.x + Math.cos(ang) * r;
        pos[ix + 1] = rand(0.5, 6.5);
        pos[ix + 2] = playerPos.z + Math.sin(ang) * r;
      }
    }
    fireflies.points.geometry.attributes.position.needsUpdate = true;
  }

  return { terrain, water, grass, trees, rocks, flowers, whale, fireflies, update };
}
