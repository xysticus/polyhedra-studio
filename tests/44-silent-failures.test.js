import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability, resolveCuts } from '../src/manifoldBuilder.js';
import { loadPoly } from './helpers.js';

const parse = (base, code) => parseDSL(`POLYHEDRA::base = ${base}\n${code}`);
const build = (base, code) => buildPolyhedronMesh(loadPoly(base), parse(base, code));
const top = (points) => Math.max(...points.map((v) => v[1]));
const solidPoints = (m) => m.solids.flatMap((s) => s.vertices);

// ---------- engrave: a hollow after a relief ----------

test('44.1 engrave: a hollow after a relief cuts the relief too (a crater and its rim)', () => {
  const m = build('Cube', `face(up) {
  engrave(motif: circle, mode: relief, scale: 0.8, depth: 0.08)
  engrave(motif: circle, mode: carve, scale: 0.5, depth: 0.08)
}`);
  const rim = m.solids.filter((s) => s.booleanOp === 'union');
  assert.ok(rim.length > 0);
  for (const s of rim) {
    assert.ok(s.cuts?.length > 0, 'the relief is cut');
    // the cutter goes from the bottom of the hollow to above the relief
    const ys = s.cuts.flatMap((c) => c.vertices.map((v) => v[1]));
    assert.ok(Math.max(...ys) > top(s.vertices));
  }
});

test('44.2 engrave: a relief alone, or a hollow alone, is not cut', () => {
  const relief = build('Cube', 'face(up) {\n  engrave(motif: circle, mode: relief, depth: 0.08)\n}');
  assert.ok(relief.solids.every((s) => !s.cuts));
  // the hollow first, then the relief: the relief fills it, as asked
  const filled = build('Cube', `face(up) {
  engrave(motif: circle, mode: carve, scale: 0.5, depth: 0.08)
  engrave(motif: circle, mode: relief, scale: 0.8, depth: 0.08)
}`);
  assert.ok(filled.solids.every((s) => !s.cuts));
});

test('44.3 engrave: the crater is printable, the hollow going through the rim', async () => {
  const p = parse('Cube', `face(*) {
  engrave(motif: circle, mode: relief, scale: 0.8, depth: 0.08)
  engrave(motif: circle, mode: carve, scale: 0.5, depth: 0.08)
}`);
  const plain = parse('Cube', 'face(*) {\n  engrave(motif: circle, mode: relief, scale: 0.8, depth: 0.08)\n}');
  const volume = async (q) => (await analyzePrintability(await resolveCuts(buildPolyhedronMesh(loadPoly('Cube'), q)), q, { diameterMM: 80 })).volumeMM3;
  const crater = await analyzePrintability(await resolveCuts(buildPolyhedronMesh(loadPoly('Cube'), p)), p, { diameterMM: 80 });
  assert.equal(crater.printable, true, crater.reason);
  assert.ok(crater.volumeMM3 < (await volume(plain)) - 1);
});

// ---------- extrude made apart: what follows goes on on its end ----------

test('44.4 extrude(outset): the next operations go on on the top of the extrusion', () => {
  const m = build('Cube', `face(up) {
  extrude(height: 0.3e, outset: 0.2e, scale: 0.7)
  pyramid(height: 0.4e)
}`);
  const e = loadPoly('Cube');
  const unit = Math.hypot(...e.vertices[0].map((x, i) => x - e.vertices[e.faces[0][1]][i]));
  const roof = top(e.vertices);
  assert.ok(Math.abs(top(solidPoints(m)) - (roof + 0.9 * unit)) < 1e-6, 'the tip of the pyramid, over the extrusion');
});

test('44.5 extrude(bevel): what follows goes on its top, and the face under it stays closed', () => {
  const m = build('Cube', `face(*) {
  extrude(height: 0.2e, bevel: 0.02e)
  extrude(height: 0.2e, scale: 0.5)
}`);
  // the body keeps its six faces, closed
  assert.equal(m.isOpen, false);
  const e = loadPoly('Cube');
  const unit = Math.hypot(...e.vertices[0].map((x, i) => x - e.vertices[e.faces[0][1]][i]));
  assert.ok(Math.abs(top(solidPoints(m)) - (top(e.vertices) + 0.4 * unit)) < 1e-6);
});

test('44.6 extrude(outset): an engrave and corners go on its top as well', () => {
  const m = build('Cube', `face(up) {
  extrude(height: 0.2e, outset: 0.1e)
  corners(radius: 0.05e)
}`);
  const e = loadPoly('Cube');
  const unit = Math.hypot(...e.vertices[0].map((x, i) => x - e.vertices[e.faces[0][1]][i]));
  const spheres = m.solids.slice(1);
  assert.equal(spheres.length, 4);
  for (const s of spheres) {
    const c = s.vertices.reduce((a, v) => a + v[1], 0) / s.vertices.length;
    assert.ok(Math.abs(c - (top(e.vertices) + 0.3 * unit)) < 0.02 * unit);
  }
});

test('44.7 after a begin(), each extrusion still starts from the base face', () => {
  const m = build('Cube', `face(up) {
  begin()
  extrude(height: 0.2e, outset: 0.1e)
  extrude(height: 0.1e, outset: 0.1e, scale: 0.5)
}`);
  const e = loadPoly('Cube');
  const unit = Math.hypot(...e.vertices[0].map((x, i) => x - e.vertices[e.faces[0][1]][i]));
  assert.ok(Math.abs(top(solidPoints(m)) - (top(e.vertices) + 0.3 * unit)) < 1e-6);
});

// ---------- corners(stretch): along the normal of the face ----------

test('44.8 corners(stretch): the drops are stretched along the normal of the face', () => {
  const m = build('Cube', 'face(up) {\n  corners(radius: 0.08e, stretch: 3)\n}');
  const s = m.solids[0];
  const ext = (a) => Math.max(...s.vertices.map((v) => v[a])) - Math.min(...s.vertices.map((v) => v[a]));
  assert.ok(Math.abs(ext(1) / ext(0) - 3) < 1e-6);
  assert.ok(Math.abs(ext(1) / ext(2) - 3) < 1e-6);
});
