// Inspecte des fichiers GLB : animations, os, meshes, matériaux.
// Usage : node test/glb-inspect.mjs public/models/*.glb
import { readFileSync, readdirSync } from 'fs';

function parseGLB(path) {
  const buf = readFileSync(path);
  const magic = buf.toString('ascii', 0, 4);
  if (magic !== 'glTF') throw new Error(`${path} : pas un GLB`);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  return json;
}

function walkNodes(json, fn, parent = -1, depth = 0) {
  (json.nodes || []).forEach((n, i) => {
    if (i === parent) return;
    fn(n, i, depth);
  });
}

const files = process.argv.slice(2);
for (const f of files) {
  try {
    const j = parseGLB(f);
    const anims = (j.animations || []).map((a) => {
      const name = a.name || '(sans nom)';
      const dur = Math.max(...(a.samplers || []).map((s) => {
        const acc = j.accessors[s.input];
        return acc && acc.max ? acc.max[0] : 0;
      }), 0);
      return `${name} (${dur.toFixed(1)}s)`;
    });
    const meshes = (j.meshes || []).map((m) => m.name || '?');
    // os (noms contenant des mots-clés squelette)
    const boneHints = (j.nodes || [])
      .map((n) => n.name || '')
      .filter((n) => /hips|spine|arm|leg|head|hand|foot|shoulder|tail|ear|jaw|neck/i.test(n));
    const skins = (j.skins || []).length;
    const mats = (j.materials || []).map((m) => m.name || '?');
    console.log(`\n═══ ${f} ═══`);
    console.log(`  animations (${anims.length}) : ${anims.join(' | ') || '—'}`);
    console.log(`  skins (squelettes) : ${skins} · meshes : ${meshes.length} [${meshes.slice(0, 8).join(', ')}${meshes.length > 8 ? '…' : ''}]`);
    console.log(`  matériaux (${mats.length}) : ${mats.slice(0, 12).join(', ')}${mats.length > 12 ? '…' : ''}`);
    console.log(`  os/clés (${boneHints.length}) : ${boneHints.slice(0, 24).join(', ')}${boneHints.length > 24 ? '…' : ''}`);
  } catch (e) {
    console.log(`\n═══ ${f} ═══ ERREUR : ${e.message}`);
  }
}
