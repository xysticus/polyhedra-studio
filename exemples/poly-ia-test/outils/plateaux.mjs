#!/usr/bin/env node
// Compile les presets « Plateau » du studio (src/tablePresets.js), pour scene.py, avec leur manifeste.
// Usage : node plateaux.mjs <dossier de sortie>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { TABLE_PRESETS } from '../../../src/tablePresets.js';
import { parseDSL } from '../../../src/dsl.js';
import { charger, unite, rotationPose } from './geometrie.mjs';

const sortie = path.resolve(process.argv[2]);
fs.mkdirSync(sortie, { recursive: true });
const manifeste = {};
for (const { id, code } of TABLE_PRESETS) {
  const { base } = parseDSL(code);
  const p = charger(base);
  fs.writeFileSync(path.join(sortie, `${id}.hedra`), `${code}\n`);
  (manifeste[id.slice(0, -base.length - 1)] ||= []).push({
    nom: id, base, fichier: `${id}.hedra`, unite: unite(p), rotation: rotationPose(p).matrice,
  });
}
fs.writeFileSync(path.join(sortie, 'manifeste.json'), JSON.stringify(manifeste));
execFileSync('node', [path.join(import.meta.dirname, 'compiler.mjs'), sortie], { env: { ...process.env, SOURCES: sortie }, stdio: 'inherit' });
