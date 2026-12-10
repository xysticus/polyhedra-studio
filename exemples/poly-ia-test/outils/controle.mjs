#!/usr/bin/env node
// Verdict d'impression du studio (analyzePrintability, plus sévère que `hedra check`) sur chaque .hedra.
// Usage : node controle.mjs
import fs from 'node:fs';
import path from 'node:path';
import { parseDSL } from '../../../src/dsl.js';
import { buildPolyhedronMesh } from '../../../src/polyEngine.js';
import { analyzePrintability } from '../../../src/manifoldBuilder.js';
import { loadProgramMotifs } from '../../../bin/svg-motifs.js';
import { charger } from './geometrie.mjs';

const manifeste = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'manifeste.json'), 'utf8'));
for (const { fichier } of Object.values(manifeste).flat()) {
  const programme = parseDSL(fs.readFileSync(path.join(import.meta.dirname, '..', fichier), 'utf8'));
  loadProgramMotifs(programme, [path.join(import.meta.dirname, '../svg')]);
  const r = await analyzePrintability(buildPolyhedronMesh(charger(programme.base), programme), programme);
  console.log(`${r.printable ? '✓' : '✗'} ${fichier} : ${r.reason}`);
}
