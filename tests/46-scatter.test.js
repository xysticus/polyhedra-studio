import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability, resolveCuts } from '../src/manifoldBuilder.js';
import { computeFaceOpFlow } from '../src/visualEditor.js';
import { randomStream, scatterPoints } from '../src/scatter.js';
import { countCrossingTriangles } from '../src/selfCrossing.js';
import { loadPoly } from './helpers.js';

const parse = (base, code) => parseDSL(`POLYHEDRA::base = ${base}\n${code}`);
const build = (base, code) => buildPolyhedronMesh(loadPoly(base), parse(base, code));
const centre = (s) => s.vertices.reduce((acc, v) => acc.map((x, k) => x + v[k] / s.vertices.length), [0, 0, 0]);
const printable = async (base, code) => {
  const p = parse(base, code);
  return analyzePrintability(await resolveCuts(buildPolyhedronMesh(loadPoly(base), p)), p, { diameterMM: 80 });
};

test('46.1 scatterPoints: count points inside the outline, spread apart, the same for the same seed', () => {
  const square = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const pts = scatterPoints(square, 9, randomStream('a'));
  assert.equal(pts.length, 9);
  for (const [x, y] of pts) assert.ok(Math.abs(x) < 1 && Math.abs(y) < 1);
  let closest = Infinity;
  for (const [i, p] of pts.entries()) for (const q of pts.slice(i + 1)) closest = Math.min(closest, Math.hypot(p[0] - q[0], p[1] - q[1]));
  // nine points spread over a square of side 2: a grid would put them 1 apart, chance puts them a little nearer
  assert.ok(closest > 0.4, `closest ${closest}`);
  assert.deepEqual(scatterPoints(square, 9, randomStream('a')), pts);
  assert.notDeepEqual(scatterPoints(square, 9, randomStream('b')), pts);
});

test('46.2 scatter: parsed, written back as it was, only in face rules, its forms checked', () => {
  const op = parse('Cube', 'face(up) { scatter(count: 5, radius: 0.08e) }').faceRules[0].ops[0];
  assert.deepEqual([op.type, op.form, op.count, op.seed], ['scatter', 'sphere', 5, 1]);
  assert.equal(op.height, undefined, 'left to the default of the form');
  for (const code of [
    'face(up) { scatter(count: 5, radius: 0.08e) }',
    'face(up) { scatter(form: cone, count: 12, radius: rand(0.04e, 0.06e), height: 0.3e, sides: 6, outset: 0.1e, seed: 3, color: pick(#225522, #336633)) }',
    'face(up) { scatter(form: cylinder, count: 4, radius: 0.03, scale: 0.6) }',
  ]) {
    const once = serializeProgramToDSL(parse('Cube', code));
    assert.ok(once.includes('scatter('), once);
    assert.equal(serializeProgramToDSL(parseDSL(once)), once);
  }
  assert.throws(() => parse('Cube', 'edges(*) { scatter(count: 3) }'), /scatter/);
  assert.throws(() => parse('Cube', 'face(*) { scatter(form: cube) }'), /form/);
});

test('46.3 scatter: count pieces on each face, standing on it, the face left in place', () => {
  const plain = build('Cube', 'face(*) { color(#888888) }');
  const m = build('Cube', 'face(*) { scatter(count: 6, radius: 0.05e, form: cone) inset(0.2) }');
  assert.equal(m.solids.length, 36);
  const top = Math.max(...plain.vertices.map((v) => v[1]));
  const onTop = m.solids.filter((s) => centre(s)[1] > top);
  assert.equal(onTop.length, 6);
  for (const s of onTop) assert.ok(Math.min(...s.vertices.map((v) => v[1])) > top - 0.01, 'on the face');
  // the inset after it still works on the face
  assert.ok(m.faces.length > plain.faces.length);
});

test('46.4 scatter: each piece draws its own values; same count and seed, same places', () => {
  const m = build('Cube', 'face(up) { scatter(count: 8, radius: rand(0.02e, 0.1e), color: pick(#ff0000, #00ff00, #0000ff)) }');
  const sizes = new Set(m.solids.map((s) => Math.round(Math.max(...s.vertices.map((v) => v[1])) * 1000)));
  assert.ok(sizes.size > 4, 'radii differ');
  assert.ok(new Set(m.solids.map((s) => s.faces[0].color)).size > 1, 'colors differ');
  const pair = build('Cube', `face(up) {
  scatter(count: 7, radius: 0.03e, form: cylinder, height: 0.2e, seed: 5)
  scatter(count: 7, radius: 0.1e, form: cone, height: 0.3e, outset: 0.2e, seed: 5)
}`);
  const xz = (s) => [centre(s)[0], centre(s)[2]];
  const trunks = pair.solids.slice(0, 7).map(xz);
  const crowns = pair.solids.slice(7).map(xz);
  for (const t of trunks) assert.ok(crowns.some((c) => Math.hypot(c[0] - t[0], c[1] - t[1]) < 0.02), 'a crown over each trunk');
  const other = build('Cube', 'face(up) { scatter(count: 7, radius: 0.03e, form: cylinder, height: 0.2e, seed: 6) }');
  assert.notDeepEqual(other.solids.map(xz), trunks);
});

test('46.5 scatter: printable in one piece, every form, on slanted faces too; craters after begin(subtract)', async () => {
  for (const form of ['sphere', 'cone', 'cylinder', 'dome']) {
    const v = await printable('Icosahedron', `face(*) { scatter(count: 4, radius: 0.05e, form: ${form}) }`);
    assert.ok(v.printable, `${form}: ${JSON.stringify(v.problems)}`);
    assert.equal(v.componentCount, 1);
  }
  // a negative height goes in, with or without begin(subtract): craters, windows
  const full = await printable('Cube', 'face(*) { color(#888888) }');
  for (const code of [
    'face(*) { scatter(count: 5, radius: 0.08e, form: dome, height: -0.06e) }',
    'face(*) { begin(subtract) scatter(count: 5, radius: 0.08e, form: dome, height: -0.06e) }',
    'face(*) { scatter(count: 3, radius: 0.06e, form: cylinder, height: -0.1e) }',
  ]) {
    const holes = await printable('Cube', code);
    assert.ok(holes.printable, `${code}: ${JSON.stringify(holes.problems)}`);
    assert.equal(holes.cavityCount ?? 0, 0, 'open holes, not closed cavities');
    assert.ok(holes.volumeMM3 < full.volumeMM3 * 0.995, code);
  }
  const m = build('Cube', 'face(*) { scatter(count: 5, radius: 0.08e, form: dome, height: -0.06e) }');
  assert.equal(m.solids.length, 0, 'cutters, not pieces');
});

test('46.6 scatter: the badge of the designer, a solid that does not move the face', () => {
  const flows = computeFaceOpFlow(parse('Cube', 'face(up) { scatter(count: 3) extrude(0.2) }').faceRules[0].ops);
  assert.deepEqual(flows.map((f) => f.flow), ['solid', 'cap']);
});

test('46.7 crossing triangles: the needles Manifold leaves on the rim of a hole are not counted, real crossings are', async () => {
  // two needles 1e-6 wide that go through each other, two big triangles that do
  const needles = [[-0.5, 0, 0], [0.5, 0, 0], [0, 1e-6, 0], [0, 5e-7, -0.5], [0, 5e-7, 0.5], [1e-6, 5e-7, 0]];
  const big = [[2, -1, 0], [4, -1, 0], [3, 1, 0], [3, 0, -1], [3, 0, 1], [3.5, 0.5, 0]];
  assert.equal(countCrossingTriangles(big), 2);
  assert.equal(countCrossingTriangles([...needles, ...big]), 2);
  // the cut left two needles crossing each other on the rim of one crater
  const holes = await printable('Icosahedron', 'face(*) { scatter(count: 4, radius: 0.06e, form: dome, height: -0.06e) }');
  assert.equal(holes.crossingTriangles, 0, holes.reason);
  assert.ok(holes.printable, JSON.stringify(holes.problems));
  // star polyhedra still cross themselves, cut or not
  for (const base of ['SmallStellatedDodecahedron', 'GreatStellatedDodecahedron']) {
    assert.equal((await printable(base, 'face(*) { color(#888888) }')).crossingTriangles, 120, base);
  }
  const cutStar = await printable('SmallStellatedDodecahedron', 'face(*) { scatter(count: 2, radius: 0.06e, form: dome, height: -0.06e) }');
  assert.ok(cutStar.crossingTriangles > 100, cutStar.reason);
});

test('46.8 scatterPoints: a few points lie as chance puts them, not always in the same symmetric pattern', () => {
  const hexagon = [...Array(6)].map((_, i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)]);
  // four points as far apart as they can be make a figure centred on the face; drawn at random, they lean to one side
  let offCentre = 0;
  for (let s = 0; s < 30; s++) {
    const pts = scatterPoints(hexagon, 4, randomStream(`s${s}`));
    offCentre += Math.hypot(pts.reduce((a, p) => a + p[0], 0) / 4, pts.reduce((a, p) => a + p[1], 0) / 4) / 30;
  }
  assert.ok(offCentre > 0.05, `the four points are centred on the face on average by ${offCentre}`);
});
