import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { analyzeRuleActivity, buildPolyhedronMesh, summarizePolyhedron } from '../src/polyEngine.js';
import { faceKind, formatFaceSelector } from '../src/orientation.js';
import { applyLook } from '../src/newLooks.js';
import { loadPoly } from './helpers.js';

const ring = (n, k) => Array.from({ length: n }, (_, i) => [Math.cos((2 * Math.PI * i * k) / n), 0, Math.sin((2 * Math.PI * i * k) / n)]);
const kindOf = (pts) => faceKind(pts, pts.map((_, i) => i));

test('37.1 A star is named {n/d}, whichever way it turns; convex faces and bow ties keep their number', () => {
  assert.equal(kindOf(ring(8, 1)), 8);
  assert.equal(kindOf(ring(8, 3)), '8/3');
  assert.equal(kindOf(ring(8, 3).reverse()), '8/3');
  assert.equal(kindOf(ring(5, 2)), '5/2');
  assert.equal(kindOf([[1, 0, 1], [-1, 0, -1], [-1, 0, 1], [1, 0, -1]]), 4);
});

test('37.2 face(8/3) is read and written back, and a fraction that is no star is refused', () => {
  const { faceRules } = parseDSL('face(8/3, up) { color(#ff0000) }');
  assert.equal(faceRules[0].sides, '8/3');
  assert.equal(formatFaceSelector(faceRules[0]), 'face(8/3, up)');
  for (const bad of ['8/1', '8/4', '8/5']) assert.throws(() => parseDSL(`face(${bad}) { open() }`));
});

test('37.3 Octagrams have their own type and their own rule, and face(8) still covers them without one', async () => {
  const poly = loadPoly('CubitruncatedCuboctahedron');
  const summary = summarizePolyhedron(poly);
  assert.deepEqual(summary.faceTypes.map((t) => [t.sides, t.count]), [[6, 8], [8, 6], ['8/3', 6]]);

  const colors = (code) => {
    const program = parseDSL(`POLYHEDRA::base = CubitruncatedCuboctahedron\n${code}`);
    const mesh = buildPolyhedronMesh(poly, program);
    return { used: new Set(mesh.faces.map((f) => f.color)), idle: analyzeRuleActivity(program, summary).inactiveKeys };
  };
  const both = colors('face(6) { color(#111111) }\nface(8) { color(#222222) }\nface(8/3) { color(#333333) }');
  assert.deepEqual([...both.used].sort(), ['#111111', '#222222', '#333333']);
  assert.equal(both.idle.size, 0);
  assert.deepEqual([...colors('face(8) { color(#222222) }\nface(6) { color(#111111) }').used].sort(), ['#111111', '#222222']);

  const plain = applyLook(parseDSL('POLYHEDRA::base = CubitruncatedCuboctahedron'), 'colored', summary);
  assert.deepEqual(plain.faceRules.map((r) => r.sides), [6, 8, '8/3']);
  assert.equal(new Set(plain.faceRules.map((r) => r.ops[0].value)).size, 3);
});

test('37.4 Each look replaces the rules of its own kind only, with one colour per type', () => {
  const poly = loadPoly('TruncatedIcosahedron');
  const summary = summarizePolyhedron(poly);
  const start = parseDSL(`POLYHEDRA::base = TruncatedIcosahedron
PALETTE::p = #111111, #222222
STL::size = 60
shape bead { sphere(radius: 0.05) }
face(*) { color(#000000) bead() }
edges { tube(radius: 0.01) }
vertices { sphere(radius: 0.02) }`);
  const tubes = applyLook(start, 'tubes', summary);
  assert.deepEqual(tubes.faceRules, start.faceRules);
  assert.deepEqual(tubes.vertexRules, start.vertexRules);
  assert.deepEqual(tubes.shapes, start.shapes);
  assert.deepEqual(tubes.palettes, start.palettes);
  assert.equal(tubes.stl.size, 60);
  assert.equal(tubes.edgeRules.length, 2);
  assert.equal(new Set(tubes.edgeRules.map((r) => r.ops[1].value)).size, 2);

  const all = ['extruded', 'tubes', 'balls'].reduce((p, look) => applyLook(p, look, summary), start);
  assert.equal(all.shapes.length, 1); // shapes are never removed
  assert.equal(analyzeRuleActivity(all, summary).inactiveKeys.size, 0);
  assert.ok(buildPolyhedronMesh(poly, all).edgeSolids.length > 0);
});
