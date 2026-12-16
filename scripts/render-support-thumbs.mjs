#!/usr/bin/env node
/**
 * Renders the picture of every ready-made socle and table (src/supportPresets.js) into public/supports/<id>.webp,
 * for the « Support » part of the designer.
 *
 *   node scripts/render-support-thumbs.mjs [--only id1,id2]
 *
 * Needs Blender and ImageMagick (magick).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOCLES, TABLES } from '../src/supportPresets.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'supports');
const args = process.argv.slice(2);
const only = args.includes('--only') ? new Set(args[args.indexOf('--only') + 1].split(',')) : null;
const SIZE = 168;

/** What stands on it: a plain solid, on a tip in the cradle, small enough on a table to let the wood or the stone show. */
const scene = ({ id, code }, isTable) => `POLYHEDRA::base = Cuboctahedron
POLYHEDRA::stand = ${id === 'socle_cradle' ? 'vertex' : 'face'}
CAMERA::target = ${isTable ? '0.15, -0.75, 0.3' : 'auto'}
CAMERA::azimuth = 30
CAMERA::elevation = ${isTable ? 34 : 20}
${isTable ? 'CAMERA::distance = 3.1\n' : ''}face(*) {
  color(#7fa8d9)
}
${code}
`;

mkdirSync(outDir, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'supports-'));
for (const [list, isTable] of [[SOCLES, false], [TABLES, true]]) {
  for (const preset of list) {
    if (only && !only.has(preset.id)) continue;
    const hedra = join(tmp, `${preset.id}.hedra`);
    const png = join(tmp, `${preset.id}.png`);
    writeFileSync(hedra, scene(preset, isTable));
    execFileSync('node', [join(root, 'bin', 'hedra.js'), 'build', hedra, '--render', png, '--theme', 'light'], { stdio: 'pipe' });
    execFileSync('magick', [png, '-gravity', 'center', '-crop', '1:1', '+repage', '-resize', `${SIZE}x${SIZE}`, '-quality', '82', join(outDir, `${preset.id}.webp`)]);
    console.log('✓', preset.id);
  }
}
rmSync(tmp, { recursive: true, force: true });
