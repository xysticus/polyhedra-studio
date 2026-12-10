import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh, buildRepresentativeSample } from '../src/polyEngine.js';
import { analyzePrintability, buildWatertightManifold, resolveCuts } from '../src/manifoldBuilder.js';
import { computeFaceOpFlow } from '../src/visualEditor.js';
import { loadPoly } from './helpers.js';

const parse = (base, code) => parseDSL(`POLYHEDRA::base = ${base}\n${code}`);
const raw = (base, code) => buildPolyhedronMesh(loadPoly(base), parse(base, code));
const build = async (base, code) => resolveCuts(raw(base, code));

/** Signed volume of a closed mesh. */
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
const cubeVolume = volume(raw('Cube', 'face(*) { color(#ffffff) }'));
const L = Math.cbrt(cubeVolume); // edge of the cube

test('18.1 begin: parse, serialize, reject', () => {
  const code = 'face(*) {\n  extrude(height: 0.2)\n  begin(subtract)\n  inset(0.2)\n  begin()\n  begin(subtract, hidden: 1)\n}';
  const prog = parseDSL(code);
  assert.deepEqual(prog.faceRules[0].ops.filter((o) => o.type === 'begin'), [
    { type: 'begin', mode: 'subtract' }, { type: 'begin', mode: 'union' }, { type: 'begin', mode: 'subtract', hidden: true },
  ]);
  assert.deepEqual(parseDSL(serializeProgramToDSL(prog)), prog);
  assert.equal(parseDSL('face(*) { begin(mode: carve) }').faceRules[0].ops[0].mode, 'subtract');
  assert.throws(() => parseDSL('face(*) { begin(foo) }'), /mode inconnu "foo"/);
  for (const sel of ['edges', 'vertices']) assert.throws(() => parseDSL(`${sel} { begin(subtract) }`), /règles de faces/);
});

test('18.2 a separate solid is cut by the shapes that follow, and only those of its face', async () => {
  const solid = 'extrude(outset: 0.01, height: 0.2)';
  const m = await build('Cube', `face(*) { color(#ff0000)\n ${solid}\n begin(subtract)\n color(#00ff00)\n extrude(outset: -3, height: 9, scale: 0.5, baseScale: 0.5) }`);
  assert.equal(m.cutFailed, false);
  assert.equal(m.solids.length, 6);
  for (const s of m.solids) {
    near(volume(s), L * L * 0.2 * 0.75);
    assert.deepEqual(new Set(s.faces.map((f) => f.color)), new Set(['#ff0000', '#00ff00']));
    assert.ok(s.ruleKey);
    assert.equal(s.cuts, undefined);
  }
});

test('18.3 shapes joined to the body: the body is pierced', async () => {
  const hole = 'begin(subtract)\n extrude(outset: -0.1, height: 0.5, scale: 0.5, baseScale: 0.5)';
  const m = await build('Cube', `face(*) { color(#ff0000)\n extrude(height: 0.2)\n ${hole} }`);
  assert.equal(m.isOpen, false);
  assert.equal(m.cutFailed, false);
  near(volume(m), cubeVolume + 6 * L * L * 0.2 - 6 * 0.25 * L * L * 0.3);

  // nothing before begin: the flat face itself is pierced, with inset and hollow too
  for (const op of ['inset(0.5)\n extrude(-0.1)', 'extrude(outset: -0.1, height: 0.2, scale: 0.5, baseScale: 0.5)', 'hollow(ratio: 0.5, depth: 0.1, scale: 1)']) {
    const flat = await build('Cube', `face(*) { begin(subtract)\n ${op} }`);
    near(volume(flat), cubeVolume - 6 * 0.25 * L * L * 0.1);
  }
});

test('18.4 no film is left when the hole stops level with the shape', async () => {
  const m = await build('Cube', 'face(*) { extrude(outset: 0.01, height: 0.2)\n begin(subtract)\n extrude(outset: 0.01, height: 0.2, scale: 0.5, baseScale: 0.5) }');
  for (const s of m.solids) {
    near(volume(s), L * L * 0.2 * 0.75);
    // seen from above, no triangle over the centre of the hole: every vertex is away from it
    const c = [0, 1, 2].map((k) => (Math.min(...s.vertices.map((v) => v[k])) + Math.max(...s.vertices.map((v) => v[k]))) / 2);
    for (const { indices } of s.faces) {
      const g = [0, 1, 2].map((k) => indices.reduce((sum, i) => sum + s.vertices[i][k], 0) / 3);
      assert.ok(Math.hypot(g[0] - c[0], g[1] - c[1], g[2] - c[2]) > L * 0.2);
    }
  }
});

test('18.5 begin() adds solids without touching the shell nor the colour of the cap', async () => {
  const plain = raw('Cube', 'face(*) { color(#ff0000)\n inset(0.2)\n extrude(height: 0.1) }');
  const m = raw('Cube', 'face(*) { color(#ff0000)\n inset(0.2)\n extrude(height: 0.1)\n begin()\n color(#0000ff)\n inset(0.5)\n pyramid(height: 0.4)\n open() }');
  assert.deepEqual(m.faces, plain.faces);
  assert.deepEqual(m.vertices, plain.vertices);
  assert.equal(m.isOpen, false);
  assert.equal(m.solids.length, 6);
  assert.ok(m.solids.every((s) => s.faces.every((f) => f.color === '#0000ff')));
});

test('18.6 order: a shape added after the cut is left whole', async () => {
  const cut = 'begin(subtract)\n extrude(outset: -1, height: 3, scale: 0.5, baseScale: 0.5)';
  const peg = 'begin()\n extrude(height: 0.3, scale: 0.2, baseScale: 0.2)';
  const m = await build('Cube', `face(*) { extrude(outset: 0.01, height: 0.2)\n ${cut}\n ${peg} }`);
  const vols = m.solids.map(volume).sort((a, b) => a - b);
  near(vols[0], L * L * 0.04 * 0.3);
  near(vols[11], L * L * 0.2 * 0.75);
  // and cut when it comes before
  const n = await build('Cube', `face(*) { extrude(outset: 0.01, height: 0.2)\n ${peg}\n ${cut} }`);
  assert.equal(n.solids.length, 6);
});

test('18.7 a hidden begin disables its whole branch', () => {
  const m = raw('Cube', 'face(*) { extrude(outset: 0.01, height: 0.2)\n begin(subtract, hidden: 1)\n extrude(height: 3)\n frame(thickness: 0.1) }');
  assert.equal(m.solids.length, 6);
  assert.ok(m.solids.every((s) => !s.cuts));
  assert.equal(m.bodyCuts.length, 0);
});

test('18.8 shapes promoted to closed solids (other faces hidden) are cut too', async () => {
  const m = await build('Cuboctahedron', 'face(3) { hide() }\nface(4) { inset(0.1)\n extrude(height: 0.2)\n begin(subtract)\n extrude(outset: -1, height: 3, scale: 0.4, baseScale: 0.4) }');
  assert.equal(m.cutFailed, false);
  const before = raw('Cuboctahedron', 'face(3) { hide() }\nface(4) { inset(0.1)\n extrude(height: 0.2) }');
  assert.equal(m.solids.length, 6);
  for (const s of m.solids) assert.ok(volume(s) < volume(before.solids[0]) - 0.02);
});

test('18.9 a cut that cannot be made is reported, and the shape left as is', async () => {
  const code = 'face(3) { open() }\nface(4) { begin(subtract)\n extrude(-0.1) }';
  const m = await build('Cuboctahedron', code);
  assert.equal(m.cutFailed, true);
  assert.equal(m.faces.length, 6);
});

test('18.10 a shape removed altogether disappears', async () => {
  const m = await build('Cube', 'face(*) { extrude(outset: 0.01, height: 0.1)\n begin(subtract)\n extrude(outset: -1, height: 3, scale: 2, baseScale: 2) }');
  assert.equal(m.solids.length, 0);
});

test('18.11 exports and printability see the cut, whether it was made before or not', async () => {
  const code = 'face(*) { extrude(height: 0.2)\n begin(subtract)\n extrude(outset: -0.1, height: 0.5, scale: 0.5, baseScale: 0.5) }';
  const prog = parse('Cube', code);
  const a = await buildWatertightManifold(raw('Cube', code), prog);
  const b = await buildWatertightManifold(await build('Cube', code), prog);
  near(a.volumeMM3, b.volumeMM3, 1e-4);
  const whole = await buildWatertightManifold(raw('Cube', 'face(*) { extrude(height: 0.2) }'), prog);
  assert.ok(a.volumeMM3 < whole.volumeMM3 * 0.95);
  assert.ok((await analyzePrintability(await build('Cube', code), prog)).printable);
});

test('18.12 stripes and corner colours survive the cut', async () => {
  const m = await build('LsnubCube', `face(*) {
  extrude(height: 0.12, scale: 1.1, baseScale: 1.2, twist: 30, steps: 6, cornerColor: cycle(spread(#100000, #200000, #300000), spread(#100001, #200001, #300001)))
  begin(subtract)
  color(#00ff00)
  extrude(outset: -0.1, height: 0.4, scale: 0.95, baseScale: 0.95)
}`);
  assert.equal(m.cutFailed, false);
  assert.equal(m.solids.length, 38);
  assert.equal(new Set(m.solids.flatMap((s) => s.faces.map((f) => f.color))).size, 7);
});

test('18.13 in the designer: pills, and a lone face that shows its cut', async () => {
  const prog = parse('Cube', 'face(*) { extrude(height: 0.2)\n begin(subtract)\n inset(0.3)\n extrude(height: 0.4)\n open()\n begin(hidden: 1)\n extrude(height: 1) }');
  assert.deepEqual(computeFaceOpFlow(prog.faceRules[0].ops).map((f) => f.flow), ['cap', 'base', 'cap', 'solid', 'ignored', 'hidden', 'hidden']);
  const sample = buildRepresentativeSample(loadPoly('Cube'), prog, { kind: 'face', sides: '*', ruleKey: 'face:*' });
  const cut = await resolveCuts(sample.meshData);
  assert.equal(cut.cutFailed, false);
  assert.equal(cut.solids.length, 1);
  assert.ok(volume(cut.solids[0]) < volume(sample.meshData.solids[0]));
});
