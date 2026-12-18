// ============ Utilitaires : maths, bruit procédural, terrain ============
import * as THREE from 'three';

export const TAU = Math.PI * 2;

/** Direction du soleil (du sol vers le soleil) — heure dorée. */
export const SUN_DIR = new THREE.Vector3(0.55, 0.34, -0.72).normalize();

/** True sur appareil tactile (qualité réduite pour la fluidité). */
export const IS_MOBILE =
  typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];

/** Smoothstep standard (supporte e0 > e1 pour les fonctions décroissantes). */
export const sstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

/** Angle le plus court de a vers b. */
export function angleDelta(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function dampAngle(a, b, lambda, dt) {
  return a + angleDelta(a, b) * (1 - Math.exp(-lambda * dt));
}

// ---------- Bruit procédural ----------
export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  return lerp(
    lerp(hash2(ix, iy), hash2(ix + 1, iy), ux),
    lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), ux),
    uy
  );
}

export function fbm(x, y, oct = 4) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    v += a * noise2(x * f, y * f);
    f *= 2.03;
    a *= 0.5;
  }
  return v;
}

// ---------- Monde ----------
export const WATER_LEVEL = -1.6;
export const WORLD_BOUND = 150; // rayon jouable
export const TERRAIN_SIZE = 440;

/** Hauteur du terrain en (x, z). Colline douce + lac + place d'apparition aplanie. */
export function terrainHeight(x, z) {
  let h = 0;
  h += Math.sin(x * 0.021) * 2.8;
  h += Math.cos(z * 0.017) * 2.4;
  h += Math.sin((x + z) * 0.043) * 1.1;
  h += Math.sin(x * 0.085 + Math.cos(z * 0.052) * 2.1) * 0.55;
  h += Math.cos(z * 0.09 - Math.sin(x * 0.06) * 1.7) * 0.45;

  // Bassin du lac (à l'est-sud du point d'apparition)
  const d = Math.hypot(x - 58, z + 46);
  const basin = sstep(40, 8, d);
  h = h * (1 - basin * 0.9) - basin * 6.5;

  // Place aplanie autour de l'origine (zone de combat)
  const ds = Math.hypot(x, z);
  const flat = sstep(26, 8, ds);
  h = h * (1 - flat * 0.75);

  return h;
}

/** Chemin de terre sinueux traversant le monde (axe nord-sud). */
export function pathX(z) {
  return Math.sin(z * 0.035) * 22 + Math.sin(z * 0.011) * 9;
}

export function distToPath(x, z) {
  return Math.abs(x - pathX(z));
}

/** Point d'apparition sûr (au centre de la place). */
export function groundAt(x, z) {
  return terrainHeight(x, z);
}
