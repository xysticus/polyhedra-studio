#!/usr/bin/env node
/**
 * Study of the STL export: writes the STL of a sample of models, with what the studio says of each
 * (watertight, connected pieces, printable), so that another tool (MeshLab, see etude-stl-meshlab.py)
 * can measure the same files.
 *
 *   node scripts/etude-stl.mjs <output folder>
 *
 * Writes <output folder>/<case>.stl and <output folder>/studio.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { PRESETS, parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh, summarizePolyhedron } from '../src/polyEngine.js';
import { analyzePrintability, buildWatertightManifold, resolveCuts } from '../src/manifoldBuilder.js';
import { applyLook } from '../src/newLooks.js';

const DATA = path.resolve(import.meta.dirname, '../public/polyhedra-data/geom');

/** Polyhedra of the sample, by family. */
export const SAMPLE = {
  convexe: ['Tetrahedron', 'Cube', 'Dodecahedron', 'TruncatedIcosahedron', 'Rhombicosidodecahedron', 'LsnubDodecahedron',
    'RhombicTriacontahedron', 'SnubDisphenoid', 'Bilunabirotunda', 'ElongatedPentagonalGyrobirotunda'],
  'auto-intersectant': ['SmallStellatedDodecahedron', 'GreatStellatedDodecahedron', 'GreatDodecahedron', 'GreatIcosahedron',
    'SmallDitrigonalIcosidodecahedron', 'CubitruncatedCuboctahedron', 'Tetrahemihexahedron', 'SmallCubicuboctahedron'],
  'faces non convexes': ['Szilassi1', 'Csaszar1', 'KleinBasic', 'HeptagonalDodecahedronA_C3_1', 'RegularHexagonalToroid13A'],
};

function loadPoly(id) {
  const { vertices, faces, name } = JSON.parse(fs.readFileSync(path.join(DATA, `${id}.json`), 'utf8'));
  return { name: name || id, vertices, faces };
}

function stlBuffer({ vertProperties, triVerts, numProp }) {
  const n = triVerts.length / 3;
  const buf = Buffer.alloc(84 + n * 50);
  buf.write('Polyhedra Studio - etude STL', 0, 'ascii');
  buf.writeUInt32LE(n, 80);
  let o = 84;
  for (let i = 0; i < n; i++) {
    const p = [0, 1, 2].map((k) => {
      const j = triVerts[i * 3 + k] * numProp;
      return [vertProperties[j], vertProperties[j + 1], vertProperties[j + 2]];
    });
    const u = p[1].map((x, k) => x - p[0][k]);
    const v = p[2].map((x, k) => x - p[0][k]);
    const nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...nrm) || 1;
    for (const x of nrm) { buf.writeFloatLE(x / l, o); o += 4; }
    for (const c of p) for (const x of c) { buf.writeFloatLE(x, o); o += 4; }
    buf.writeUInt16LE(0, o);
    o += 2;
  }
  return buf;
}

async function study(name, family, mode, program, poly) {
  const meshData = await resolveCuts(buildPolyhedronMesh(poly, program));
  const badge = await analyzePrintability(meshData, program, {});
  const stl = await buildWatertightManifold(meshData, program, {});
  return {
    name, family, mode, base: program.base,
    badge: { watertight: badge.watertight, connected: badge.connected, printable: badge.printable, componentCount: badge.componentCount, reason: badge.reason },
    stl: { triangles: stl.numTri, fusedManifold: stl.isManifold, components: stl.componentCount, looseTriangles: stl.looseTriangles, loose: stl.loose, cavities: stl.cavityCount, crossingTriangles: stl.crossingTriangles, volumeMM3: Math.round(stl.volumeMM3) },
    buffer: stlBuffer(stl),
  };
}

const out = process.argv[2];
if (!out) {
  console.error('Usage: node scripts/etude-stl.mjs <output folder>');
  process.exit(1);
}
fs.mkdirSync(out, { recursive: true });

const cases = [];
for (const [family, ids] of Object.entries(SAMPLE)) {
  for (const id of ids) {
    const poly = loadPoly(id);
    const summary = summarizePolyhedron(poly);
    for (const mode of ['colored', 'extruded']) {
      const program = applyLook(parseDSL(`POLYHEDRA::base = ${id}`), mode, summary);
      cases.push(() => study(`${id}__${mode}`, family, mode === 'colored' ? 'faces simples' : 'extrusion légère', program, poly));
    }
  }
}
for (const preset of PRESETS) {
  cases.push(() => {
    const program = parseDSL(preset.code);
    return study(`preset__${preset.id}`, 'exemple', preset.label, program, loadPoly(program.base));
  });
}

const results = [];
for (const run of cases) {
  try {
    const { buffer, ...r } = await run();
    fs.writeFileSync(path.join(out, `${r.name}.stl`), buffer);
    results.push(r);
    process.stdout.write('.');
  } catch (err) {
    results.push({ name: String(run), error: err.message });
    process.stdout.write('x');
  }
}
fs.writeFileSync(path.join(out, 'studio.json'), JSON.stringify(results, null, 1));
console.log(`\n${results.length} cas, ${results.filter((r) => r.error).length} en erreur`);
