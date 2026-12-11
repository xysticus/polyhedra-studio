import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { loadPoly } from './helpers.js';

const len = (v) => Math.hypot(...v);

test('27.1 extrude(star) on a vertex: one corner in two is sunk', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nvertices {\n  extrude(sides: 4, star: 0.3, radius: 0.2, height: 0.1)\n}');
  const [solid] = buildPolyhedronMesh(loadPoly('Cube'), program).vertexSolids;
  const pos = loadPoly('Cube').vertices[0];
  const radii = solid.vertices.slice(0, 8).map((v) => len(v.map((x, k) => x - pos[k])));
  radii.forEach((r, i) => assert.ok(Math.abs(r - (i % 2 ? 0.06 : 0.2)) < 1e-6, `${i}: ${r}`));
});

test('27.2 star is kept by the designer, and absent unless asked', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nvertices {\n  extrude(sides: 4, star: 0.3, radius: 0.2, height: 0.1)\n}');
  assert.match(serializeProgramToDSL(program), /star: 0\.3/);
  assert.equal(parseDSL(serializeProgramToDSL(program)).vertexRules[0].ops[0].star, 0.3);
  assert.ok(!('star' in parseDSL('vertices {\n  extrude(sides: 4)\n}').vertexRules[0].ops[0]));
});

test('27.3 The plates and beams presets are printable', async () => {
  for (const id of ['studded_plates', 'pierced_beams']) {
    const program = parseDSL(PRESETS.find((p) => p.id === id).code);
    const r = await analyzePrintability(buildPolyhedronMesh(loadPoly(program.base), program), program);
    assert.ok(r.printable, `${id}: ${r.reason}`);
  }
});
