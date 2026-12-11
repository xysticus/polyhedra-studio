#!/usr/bin/env node
// Compile les .hedra avec le moteur du studio (src/, inchangé) et range les triangles par matière, pour scene.py.
// Usage : node compiler.mjs <dossier de sortie> [famille…]
import fs from 'node:fs';
import path from 'node:path';
import { parseDSL } from '../../../src/dsl.js';
import { buildPolyhedronMesh, triangulateFaces } from '../../../src/polyEngine.js';
import { resolveCuts } from '../../../src/manifoldBuilder.js';
import { resolveMaterialProps } from '../../../src/materials.js';
import { charger } from './geometrie.mjs';

// SOURCES : un autre dossier, avec son manifeste (voir plateaux.mjs)
const ici = process.env.SOURCES || path.resolve(import.meta.dirname, '..');
const manifeste = JSON.parse(fs.readFileSync(process.env.SOURCES ? path.join(ici, 'manifeste.json') : path.join(import.meta.dirname, 'manifeste.json'), 'utf8'));
const [sortie, ...familles] = process.argv.slice(2);

for (const [famille, boules] of Object.entries(manifeste)) {
  if (familles.length && !familles.includes(famille)) continue;
  for (const { fichier } of boules) {
    const programme = parseDSL(fs.readFileSync(path.join(ici, fichier), 'utf8'));
    const m = await resolveCuts(buildPolyhedronMesh(charger(programme.base), programme));
    const groupes = new Map();
    const ajouter = (sommets, faces) => {
      for (const t of triangulateFaces(sommets, faces || [])) {
        const cle = `${t.material}|${t.color}`;
        if (!groupes.has(cle)) groupes.set(cle, { materiau: t.material, couleur: t.color, p: [] });
        groupes.get(cle).p.push(...sommets[t.a], ...sommets[t.b], ...sommets[t.c]);
      }
    };
    ajouter(m.vertices, m.faces);
    for (const s of [...m.solids, ...m.edgeSolids, ...m.vertexSolids]) if (s.booleanOp !== 'subtract') ajouter(s.vertices, s.faces);
    const base = path.join(sortie, fichier.replace('.hedra', ''));
    fs.mkdirSync(path.dirname(base), { recursive: true });
    const tete = [], donnees = [];
    for (const g of groupes.values()) {
      const props = resolveMaterialProps(g.materiau, programme.materials, { metalness: 0.15, roughness: 0.4 });
      tete.push({ couleur: props.color || g.couleur, props, n: g.p.length / 3 });
      donnees.push(Buffer.from(new Float32Array(g.p).buffer));
    }
    fs.writeFileSync(`${base}.json`, JSON.stringify(tete));
    fs.writeFileSync(`${base}.bin`, Buffer.concat(donnees));
  }
}
