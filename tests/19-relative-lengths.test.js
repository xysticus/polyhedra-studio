import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL, PRESETS } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh, summarizePolyhedron } from '../src/polyEngine.js';
import { lengthToNumber, numberToLength } from '../src/lengths.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { loadPoly } from './helpers.js';

const build = (body, id) => buildPolyhedronMesh(loadPoly(id), parseDSL(`POLYHEDRA::base = ${id}\n${body}`));
const points = (m) => [m, ...m.solids, ...m.edgeSolids, ...m.vertexSolids].flatMap((x) => x.vertices);
const same = (a, b, label) => {
  const [p, q] = [points(a), points(b)];
  assert.equal(p.length, q.length, label);
  p.forEach((v, i) => v.forEach((x, k) => assert.ok(Math.abs(x - q[i][k]) < 1e-9, `${label}: ${x} ${q[i][k]}`)));
};
const unitsOf = (id, sides) => {
  const s = summarizePolyhedron(loadPoly(id));
  return { e: s.edgeLength, a: s.faceTypes.find((f) => f.sides === sides).apothem };
};

test('19.1 e is the edge and a the apothem', () => {
  const { e, a } = unitsOf('Cube', 4);
  assert.ok(Math.abs(e - 2 / Math.sqrt(3)) < 1e-6 && Math.abs(a - e / 2) < 1e-6);
  same(build('face(4) { pyramid(0.8a) }', 'Cube'), build(`face(4) { pyramid(${0.8 * a}) }`, 'Cube'), 'pyramid');
  same(build('edges { tube(radius: 0.05e) }', 'Cube'), build(`edges { tube(radius: ${0.05 * e}) }`, 'Cube'), 'tube');
  same(build('vertices { sphere(radius: 0.1e) }', 'Cube'), build(`vertices { sphere(radius: ${0.1 * e}) }`, 'Cube'), 'sphere');
});

test('19.2 Scales are offsets of the sides, ratios are widths of the border', () => {
  for (const [id, n] of [['Cube', 4], ['Dodecahedron', 5], ['Octahedron', 3]]) {
    const { e, a } = unitsOf(id, n);
    same(build('face(*) { extrude(height: 0.2e, scale: -0.1e, baseScale: +0.1e) }', id),
      build(`face(*) { extrude(height: ${0.2 * e}, scale: ${1 - (0.1 * e) / a}, baseScale: ${1 + (0.1 * e) / a}) }`, id), `extrude ${id}`);
    same(build('face(*) { inset(0.2a) pyramid(0.5a) }', id), build(`face(*) { inset(0.2) pyramid(${0.5 * a}) }`, id), `inset ${id}`);
    // on an active face already reduced, the offset is the same distance
    same(build('face(*) { inset(0.5) extrude(height: 0.1, scale: -0.1a) }', id), build('face(*) { inset(0.5) extrude(height: 0.1, scale: 0.8) }', id), `after inset ${id}`);
    // the hole of a frame that overflows
    same(build('face(*) { frame(thickness: 0.1, scale: +0.5a, holeScale: -0.25a) }', id), build('face(*) { frame(thickness: 0.1, scale: 1.5, holeScale: 0.5) }', id), `hole ${id}`);
    same(build('face(*) { frame(thickness: 0.1, scale: +0.5a, ratio: 0.75a) }', id), build('face(*) { frame(thickness: 0.1, scale: 1.5, ratio: 0.5) }', id), `frame ${id}`);
    same(build('face(*) { hollow(ratio: 0.5a, depth: 0.1, scale: -0.1a) }', id), build('face(*) { hollow(ratio: 0.5, depth: 0.1, scale: 0.8) }', id), `hollow ${id}`);
  }
});

test('19.3 On unequal edges, e is their mean, so that tubes and nodes fit together', () => {
  const id = 'DeltoidalIcositetrahedron';
  const { e } = unitsOf(id, 4);
  same(build('edges { tube(radius: 0.1e) }', id), build(`edges { tube(radius: ${0.1 * e}) }`, id), id);
});

test('19.4 Lengths in draws, and lossless round-trip', () => {
  const { e } = unitsOf('Cube', 4);
  for (const x of ['rand(0.1U, 0.2U)', '0.2U +- 0.05U', 'pick(0.1U, 0.3U)', 'rand_all(0.1U, 0.2U)', 'spread(0.1U, 0.2U)']) {
    const body = (u) => `POLYHEDRA::seed = 3\nface(4) { extrude(height: ${x.replaceAll(/([\d.]+)U/g, u)}) }`;
    const relative = body('$1e');
    same(build(relative, 'Cube'), build(body((_, n) => String(n * e)), 'Cube'), x);
    const ast = parseDSL(`POLYHEDRA::base = Cube\n${relative}`);
    assert.deepEqual(parseDSL(serializeProgramToDSL(ast)).faceRules, ast.faceRules, x);
  }
  const text = serializeProgramToDSL(parseDSL('face(4) { extrude(height: 0.18e, scale: 0.05e, baseScale: -0.1a) }'));
  assert.match(text, /extrude\(height: 0\.18e, scale: \+0\.05e, baseScale: -0\.1a\)/);
});

test('19.5 Misuses are refused', () => {
  for (const code of ['face(4) { extrude(twist: 2e) }', 'face(4) { extrude(steps: 2e) }', 'face(4) { engrave(scale: 0.5e) }',
    'edges { tube(radius: 0.1a) }', 'vertices { extrude(scale: 0.1e) }', 'face(3) { extrude(height: rand(0.1e, 2)) }', 'face(3) { extrude(height: 0.1e +- 2) }']) {
    assert.throws(() => parseDSL(code), Error, code);
  }
  // scientific notation is still a plain number
  assert.equal(parseDSL('face(3) { extrude(height: 2e-1) }').faceRules[0].ops[0].height, 0.2);
});

test('19.6 Conversions between units are exact', () => {
  const lengths = { e: 0.7, a: 0.4, ring: 0.3 };
  for (const [op, key] of [[{ type: 'extrude' }, 'height'], [{ type: 'extrude' }, 'scale'], [{ type: 'inset' }, 'ratio'],
    [{ type: 'frame', scale: 1.4 }, 'holeScale'], [{ type: 'frame', scale: 1.4 }, 'ratio'], [{ type: 'hollow', ratio: 0.3 }, 'scale']]) {
    for (const unit of ['e', 'a']) {
      const n = lengthToNumber(op, key, numberToLength(op, key, 0.6, unit, lengths), unit, lengths);
      assert.ok(Math.abs(n - 0.6) < 1e-12, `${op.type} ${key} ${unit}`);
    }
  }
});

test('19.7 A detached solid is foreseen when its offset is a length or a draw', () => {
  for (const outset of ['0.1e', 'rand(0.1, 0.2)']) {
    const m = build(`face(3) { extrude(height: 0.2, outset: ${outset}) }\nface(4) { extrude(height: 0.1) }`, 'Cuboctahedron');
    assert.equal(m.solids.length, 14, outset);
  }
});

test('19.8 The Spring preset is printable on other polyhedra', async () => {
  const preset = PRESETS.find((p) => p.id === 'spring_flowers');
  for (const id of ['Cuboctahedron', 'Rhombicosidodecahedron', 'TruncatedIcosahedron']) {
    const program = parseDSL(preset.code.replace('LsnubCube', id));
    const r = await analyzePrintability(buildPolyhedronMesh(loadPoly(id), program), program);
    assert.ok(r.printable, `${id}: ${r.reason}`);
  }
});
