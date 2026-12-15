import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh, buildRepresentativeSample, workingPolyhedron } from '../src/polyEngine.js';
import { modelUsesTime, programUsesTime, scaleAtTime } from '../src/timeExpr.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { computePolygonNormal } from '../src/mccooey.js';
import { translateUI } from '../src/i18n-ui.js';
import { loadPoly, assertMeshDataValid } from './helpers.js';

const parse = (base, code) => parseDSL(`POLYHEDRA::base = ${base}\n${code}`);
const build = (base, code) => buildPolyhedronMesh(loadPoly(base), parse(base, code));
const extent = (vertices, axis) => {
  const xs = vertices.map((v) => v[axis]);
  return Math.max(...xs) - Math.min(...xs);
};

test('43.1 POLYHEDRA::scale: parsed with commas or spaces, kept by the visual editor', () => {
  assert.deepEqual(parse('Cube', 'POLYHEDRA::scale = 1, 0.7, 2.5').scale, [1, 0.7, 2.5]);
  assert.deepEqual(parse('Cube', 'POLYHEDRA::scale = 2 1 1').scale, [2, 1, 1]);
  assert.equal(parse('Cube', 'POLYHEDRA::scale = 1, 1, 1').scale, null);
  assert.equal(parse('Cube', '').scale, null);
  // the directive may be followed by other code on the next line
  const p = parse('Cube', 'POLYHEDRA::scale = 1, 2, 1\nface(4) {\n  color(#ff0000)\n}');
  assert.deepEqual(p.scale, [1, 2, 1]);
  assert.equal(p.faceRules.length, 1);
  const again = parseDSL(serializeProgramToDSL(p));
  assert.deepEqual(again.scale, [1, 2, 1]);
});

test('43.1b POLYHEDRA::scale: each number may be an expression of t, read, written back and followed by the model', () => {
  const line = 'POLYHEDRA::scale = 1, ease_in_out(0.5, 2), 1 + 2 * t';
  const p = parse('Cube', `${line}\nface(4) {\n  color(#ff0000)\n}`);
  assert.ok(serializeProgramToDSL(p).split('\n').includes(line));
  assert.deepEqual([programUsesTime(p), modelUsesTime(p)], [true, true]);
  assert.deepEqual([0, 0.5, 1].map((t) => scaleAtTime(p.scale, t)), [[1, 0.5, 1], [1, 1.25, 2], [1, 2, 3]]);
  const size = (program) => {
    const { vertices } = workingPolyhedron(loadPoly('Cube'), program);
    return [0, 1, 2].map((a) => Math.round((extent(vertices, a) / extent(loadPoly('Cube').vertices, a)) * 1e6) / 1e6);
  };
  assert.deepEqual(size(p), [1, 0.5, 1], 'the first image without a time');
  assert.deepEqual(size({ ...p, time: 1 }), [1, 2, 3]);
  // the whole model follows, and is the one of the same plain numbers
  const at = buildPolyhedronMesh(loadPoly('Cube'), { ...p, time: 0.5 });
  assertMeshDataValid(at);
  assert.deepEqual(at.vertices, build('Cube', 'POLYHEDRA::scale = 1, 1.25, 2\nface(4) {\n  color(#ff0000)\n}').vertices);
  // an expression stays within the limits of the directive: never flat, never inside out
  assert.deepEqual(scaleAtTime(parse('Cube', 'POLYHEDRA::scale = 1, linear(-1, 50), 1').scale, 0), [1, 0.05, 1]);
  assert.deepEqual(scaleAtTime(parse('Cube', 'POLYHEDRA::scale = 1, linear(-1, 50), 1').scale, 1), [1, 20, 1]);
  assert.equal(scaleAtTime(null, 0.5), null);
  for (const bad of ['1, 2 * t', '1, 0, 1 + t', '1, linear(#000000, #ffffff), 1', '1, 0.5e + t, 1']) {
    assert.throws(() => parse('Cube', `POLYHEDRA::scale = ${bad}`), /POLYHEDRA::scale invalide/);
  }
});

test('43.2 POLYHEDRA::scale: a wrong value says so, in every language', () => {
  for (const bad of ['1, 2', '1, 0, 2', '1, -1, 2', 'a, b, c', '1, 2, 3, 4']) {
    assert.throws(() => parse('Cube', `POLYHEDRA::scale = ${bad}`), /POLYHEDRA::scale invalide/);
  }
  try {
    parse('Cube', 'POLYHEDRA::scale = 1, 2');
  } catch (err) {
    assert.match(translateUI(err.message, 'en'), /^Invalid POLYHEDRA::scale: "1, 2"/);
  }
});

test('43.3 POLYHEDRA::scale: stretches the body along the axes of the scene', () => {
  const paint = 'face(*) {\n  color(#ff0000)\n}';
  const plain = build('Cube', paint);
  const tall = build('Cube', `POLYHEDRA::scale = 1, 3, 0.5\n${paint}`);
  assertMeshDataValid(tall);
  assert.ok(Math.abs(extent(tall.vertices, 0) - extent(plain.vertices, 0)) < 1e-9);
  assert.ok(Math.abs(extent(tall.vertices, 1) - 3 * extent(plain.vertices, 1)) < 1e-9);
  assert.ok(Math.abs(extent(tall.vertices, 2) - 0.5 * extent(plain.vertices, 2)) < 1e-9);
});

test('43.4 POLYHEDRA::scale: after the stand, the standing face stays flat on the ground', () => {
  const poly = workingPolyhedron(loadPoly('Octahedron'), parse('Octahedron', 'POLYHEDRA::stand = face\nPOLYHEDRA::scale = 2, 0.5, 1.3'));
  const low = Math.min(...poly.vertices.map((v) => v[1]));
  const foot = poly.faces.find((f) => f.every((i) => Math.abs(poly.vertices[i][1] - low) < 1e-9));
  assert.ok(foot, 'one face lies on the ground');
  assert.ok(computePolygonNormal(poly.vertices, foot)[1] < -0.999);
});

test('43.5 POLYHEDRA::scale: up and side follow the stretched normals', () => {
  // a flattened octahedron: its faces lean towards the horizontal, and become `up` or `down` at 30°
  const code = 'face(up: 30) {\n  color(#ff0000)\n}';
  const red = (m) => m.faces.filter((f) => f.color === '#ff0000').length;
  assert.equal(red(build('Octahedron', code)), 0);
  assert.equal(red(build('Octahedron', `POLYHEDRA::scale = 1, 0.2, 1\n${code}`)), 4);
});

test('43.6 POLYHEDRA::scale: e and the length classes stay those of the unstretched solid', () => {
  const p = parse('Cube', 'POLYHEDRA::scale = 1, 2, 3');
  const poly = workingPolyhedron(loadPoly('Cube'), p);
  assert.ok(poly.unstretched);
  // a pyramid of height 1e rises as high above a flattened cube as above a plain one
  const top = 'face(up) {\n  pyramid(height: 1e)\n}';
  const lift = (scale) => {
    const q = parse('Cube', `${scale}\n${top}`);
    const m = buildPolyhedronMesh(loadPoly('Cube'), q);
    const all = m.vertices.concat(m.solids.flatMap((x) => x.vertices));
    const roof = Math.max(...workingPolyhedron(loadPoly('Cube'), q).vertices.map((v) => v[1]));
    return Math.max(...all.map((v) => v[1])) - roof;
  };
  assert.ok(lift('') > 0.5);
  assert.ok(Math.abs(lift('') - lift('POLYHEDRA::scale = 3, 1, 3')) < 1e-6);
  // a rule on the edges of a length class still finds them all, though the stretch made three lengths of one
  const edges = build('Cube', 'POLYHEDRA::scale = 1, 2, 3\nedges(4, 4, len: 1) {\n  tube(radius: 0.02)\n}');
  assert.equal(edges.edgeSolids.length, 12);
});

test('43.7 POLYHEDRA::scale: the samples of the design view are stretched too', () => {
  const sampleOf = (code) => {
    const p = parse('Cube', `${code}\nface(4) {\n  extrude(height: 0.2e)\n}`);
    return buildRepresentativeSample(loadPoly('Cube'), p, { kind: 'face', sides: 4, ruleKey: 'face:4' });
  };
  const plain = sampleOf('');
  const long = sampleOf('POLYHEDRA::scale = 4, 4, 4');
  assert.ok(Math.abs(long.faceRadius / plain.faceRadius - 4) < 1e-6);
  // e does not stretch: the extrusion keeps its height
  const height = (s) => extent(s.meshData.solids.flatMap((x) => x.vertices).concat(s.meshData.vertices), 1);
  assert.ok(Math.abs(height(long) - height(plain)) < 1e-6, `${height(long)} ${height(plain)}`);
});

test('43.8 POLYHEDRA::scale: a stretched model is still printable', async () => {
  const p = parse('Dodecahedron', 'POLYHEDRA::scale = 1, 2.5, 0.8\nface(5) {\n  extrude(height: 0.15e, scale: 0.7)\n}');
  const mesh = buildPolyhedronMesh(loadPoly('Dodecahedron'), p);
  assertMeshDataValid(mesh);
  const verdict = await analyzePrintability(mesh, p, { diameterMM: 80 });
  assert.equal(verdict.watertight, true);
});
