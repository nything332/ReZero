// ============ Assets : chargement des modèles GLB réels ============
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Fichiers modèles (licences libres : Quaternius, Vuena — CC0). */
export const MODEL_FILES = {
  // personnages & créatures
  player: 'male_casual.glb',     // Quaternius — idle/walk/run/swordslash/death
  fox: 'fox.glb',                // Vuena — quadrupède, 12 anims
  ghost: 'ghost.glb',             // Vuena — monstre flottant, 12 anims
  skeleton: 'skeleton.glb',       // Vuena — 12 anims
  boss: 'pumpkinhead.glb',       // Vuena — boss, 12 anims
  // environnement (Quaternius nature pack)
  tree1: 'CommonTree_1.glb',
  tree2: 'CommonTree_2.glb',
  tree3: 'CommonTree_3.glb',
  pine1: 'Pine_1.glb',
  pine2: 'Pine_2.glb',
  pine3: 'Pine_3.glb',
  twisted: 'TwistedTree_1.glb',
  rock1: 'Rock_Medium_1.glb',
  rock2: 'Rock_Medium_2.glb',
  bush: 'Bush_Common.glb',
  mushroom: 'Mushroom_Common.glb',
};

/** Charge tous les modèles en parallèle. onProgress(0..1, fichier). */
export async function loadAssets(basePath = '/models/', onProgress) {
  const loader = new GLTFLoader();
  const entries = Object.entries(MODEL_FILES);
  const out = {};
  let done = 0;
  await Promise.all(
    entries.map(async ([key, file]) => {
      const gltf = await loader.loadAsync(basePath + file);
      out[key] = gltf;
      done++;
      onProgress?.(done / entries.length, file);
    })
  );
  return out;
}

/** Parse un GLB depuis un ArrayBuffer (utilisé par les tests Node). */
export function parseGLB(buffer) {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', resolve, reject);
  });
}

/** Hauteur (bbox) d'une scène GLTF. */
export function sceneHeight(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  return { box, height: box.max.y - box.min.y };
}

/**
 * Normalise un modèle : échelle cible + pieds à y=0.
 * Retourne le wrapper contenant le modèle.
 */
export function normalizeModel(obj, targetHeight) {
  const box = new THREE.Box3().setFromObject(obj);
  const h = Math.max(0.001, box.max.y - box.min.y);
  const s = targetHeight / h;
  const wrapper = new THREE.Group();
  obj.scale.setScalar(s);
  obj.position.set(-((box.min.x + box.max.x) / 2) * s, -box.min.y * s, -((box.min.z + box.max.z) / 2) * s);
  wrapper.add(obj);
  return wrapper;
}
