import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL, PRESETS } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh, buildRepresentativeSample } from '../src/polyEngine.js';
import { analyzePrintability, buildWatertightManifold, resolveCuts } from '../src/manifoldBuilder.js';
import { loadPoly } from './helpers.js';

const parse = (base, code) => parseDSL(`POLYHEDRA::base = ${base}\n${code}`);
const build = async (base, code) => resolveCuts(buildPolyhedronMesh(loadPoly(base), parse(base, code)));

function volume({ vertices, faces }) {
  let v = 0;
  for (const { indices: f } of faces) {
    for (let i = 1; i < f.length - 1; i++) {
      const [a, b, c] = [vertices[f[0]], vertices[f[i]], vertices[f[i + 1]]];
      v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
  }
  return v / 6;
}
const near = (a, b, tol = 0.004) => assert.ok(Math.abs(a - b) <= tol * Math.max(1e-9, Math.abs(b)), `${a} ≠ ${b}`);
const PLATES = 'face(*) { color(#ff0000)\n extrude(outset: 0.01, height: 0.1) }';
const BORE = 'extrude(sides: 24, radius: 0.2, outset: -0.5, height: 1, color: #00ff00)';

test('23.1 from: all: parse, serialize, reject', () => {
  const code = `face(*) { begin(subtract, from: all)\n pyramid(0.1) }\nedges { begin(subtract, from: all)\n tube(radius: 0.1)\n begin()\n tube(radius: 0.02) }
vertices { begin(mode: carve, from: ALL)\n sphere(radius: 0.1)\n begin(subtract, from: self)\n sphere(radius: 0.1)\n begin(subtract, from: all, hidden: 1) }`;
  const prog = parseDSL(code);
  const all = { type: 'begin', mode: 'subtract', from: 'all' };
  assert.deepEqual(prog.faceRules[0].ops[0], all);
  assert.deepEqual(prog.edgeRules[0].ops[0], all);
  assert.deepEqual(prog.vertexRules[0].ops.filter((o) => o.type === 'begin'), [all, { type: 'begin', mode: 'subtract' }, { ...all, hidden: true }]);
  assert.deepEqual(parseDSL(serializeProgramToDSL(prog)), prog);
  assert.throws(() => parseDSL('vertices { begin(subtract, from: foo) }'), /from inconnu "foo"/);
  assert.equal(parseDSL('face(*) { begin(union, from: all) }').faceRules[0].ops[0].from, undefined);
});

test('23.2 a vertex pierces the body, and the hole takes its colour', async () => {
  const whole = await build('Cube', 'face(*) { color(#ff0000) }');
  const m = await build('Cube', `face(*) { color(#ff0000) }\nvertices { begin(subtract, from: all)\n ${BORE} }`);
  assert.equal(m.cutFailed, false);
  assert.equal(m.vertexSolids.length, 0);
  assert.ok(volume(m) < volume(whole) - 0.01);
  assert.deepEqual(new Set(m.faces.map((f) => f.color)), new Set(['#ff0000', '#00ff00']));
});

test('23.3 a vertex pierces plates, edges and what precedes it, not what follows', async () => {
  const edges = 'edges { tube(radius: 0.05) }';
  const ball = 'sphere(radius: 0.15)';
  const before = await build('Cube', `${PLATES}\n${edges}\nvertices { ${ball} }`);
  const cut = await build('Cube', `${PLATES}\n${edges}\nvertices { ${ball}\n begin(subtract, from: all)\n ${BORE}\n begin()\n ${ball} }`);
  assert.equal(cut.cutFailed, false);
  before.solids.forEach((s, i) => assert.ok(volume(cut.solids[i]) < volume(s) - 1e-4));
  before.edgeSolids.forEach((s, i) => assert.ok(volume(cut.edgeSolids[i]) < volume(s) - 1e-4));
  // the first ball, entirely inside the bore, is gone; the second is whole
  assert.equal(cut.vertexSolids.length, 8);
  cut.vertexSolids.forEach((s, i) => near(volume(s), volume(before.vertexSolids[i])));
});

test('23.4 an edge, then a face, cut their neighbours', async () => {
  const before = await build('Cube', PLATES);
  const byEdge = await build('Cube', `${PLATES}\nedges { begin(subtract, from: all)\n tube(radius: 0.2) }`);
  byEdge.solids.forEach((s, i) => assert.ok(volume(s) < volume(before.solids[i])));
  assert.equal(byEdge.edgeSolids.length, 0);
  // a wide slab over each face eats its own plate and the sides of the neighbouring ones
  const wide = (from) => build('Cube', `face(*) { extrude(outset: 0.01, height: 0.1, scale: 1.3, baseScale: 1.3)\n begin(subtract${from})\n extrude(outset: 0.03, height: 0.2, scale: 1.4, baseScale: 1.4) }`);
  const [self, all] = [await wide(''), await wide(', from: all')];
  const total = (m) => m.solids.reduce((v, s) => v + volume(s), 0);
  assert.ok(total(all) < total(self) - 1e-3);
});

test('23.5 without from: all, an edge or a vertex only cuts its own shapes', async () => {
  const before = await build('Cube', `${PLATES}\nvertices { sphere(radius: 0.15) }`);
  const m = await build('Cube', `${PLATES}\nvertices { sphere(radius: 0.15)\n begin(subtract)\n extrude(sides: 24, radius: 0.05, outset: -1, height: 2) }`);
  m.solids.forEach((s, i) => near(volume(s), volume(before.solids[i])));
  assert.equal(m.vertexSolids.length, 8);
  m.vertexSolids.forEach((s, i) => assert.ok(volume(s) < volume(before.vertexSolids[i]) * 0.95));
});

test('23.6 hidden: a branch, the vertices or the body', async () => {
  const before = await build('Cube', PLATES);
  for (const extra of [`vertices { begin(subtract, from: all, hidden: 1)\n ${BORE} }`, `VIEW::hide_vertices = true\nvertices { begin(subtract, from: all)\n ${BORE} }`]) {
    const m = await build('Cube', `${PLATES}\n${extra}`);
    assert.equal(m.vertexSolids.length, 0);
    m.solids.forEach((s, i) => near(volume(s), volume(before.solids[i]), 1e-9));
  }
  const bare = await build('Cube', `VIEW::hide_body = true\nface(4) { open() }\nvertices { begin(subtract, from: all)\n ${BORE} }`);
  assert.ok(!bare.cutFailed);
});

test('23.7 in a shape, and in the exports', async () => {
  const code = `shape bore { begin(subtract, from: all)\n ${BORE} }\nface(*) { color(#ff0000) }\nvertices { bore() }`;
  const mesh = buildPolyhedronMesh(loadPoly('Cube'), parse('Cube', code));
  const a = await buildWatertightManifold(mesh, parse('Cube', code));
  const b = await buildWatertightManifold(await resolveCuts(mesh), parse('Cube', code));
  near(a.volumeMM3, b.volumeMM3, 1e-4);
  assert.ok((await analyzePrintability(mesh, parse('Cube', code))).printable);
});

test('23.8 the tuning window gets the cutting shapes', () => {
  for (const [kind, code] of [['vertex', `vertices { begin(subtract, from: all)\n ${BORE}\n begin()\n sphere(radius: 0.1) }`], ['edge', 'edges { begin(subtract, from: all)\n tube(radius: 0.1)\n begin()\n tube(radius: 0.02) }']]) {
    const { meshData } = buildRepresentativeSample(loadPoly('Cube'), parse('Cube', code), { kind, ruleIdx: 0, ruleKey: `${kind}:0` });
    assert.equal(meshData.wideCutters.length, 1);
    assert.equal(meshData[`${kind}Solids`].length, 1);
  }
});

test('23.9 the Spring preset: wells, printable', async () => {
  const prog = parseDSL(PRESETS.find((p) => p.id === 'spring_flowers').code);
  const m = await resolveCuts(buildPolyhedronMesh(loadPoly(prog.base), prog));
  assert.equal(m.cutFailed, false);
  assert.equal(m.vertexSolids.length, 24);
  assert.ok((await analyzePrintability(m, prog)).printable);
});
