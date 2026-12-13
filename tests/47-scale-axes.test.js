import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh, faceAxisX } from '../src/polyEngine.js';
import { analyzePrintability, resolveCuts } from '../src/manifoldBuilder.js';
import { loadPoly } from './helpers.js';

const parse = (code) => parseDSL(`POLYHEDRA::base = Cube\nface(*) { color(#888888) }\n${code}`);
const build = (code) => buildPolyhedronMesh(loadPoly('Cube'), parse(code));
const size = (pts) => [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k])));
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// the cube: faces of side 1.155, the front one facing +z, the top one +y
const frontTip = (m, z) => size([...m.vertices, ...m.solids.flatMap((s) => s.vertices)].filter((v) => v[2] > z - 1e-6));
const W = 1.1547;

test('47.1 faceAxisX: the horizontal of the face, or the x axis on a face lying flat', () => {
  assert.deepEqual(faceAxisX([0, 0, 1]).map((x) => Math.round(x * 1e6) / 1e6), [1, 0, 0]);
  assert.deepEqual(faceAxisX([1, 0, 0]).map((x) => Math.round(x * 1e6) / 1e6), [0, 0, -1]);
  assert.deepEqual(faceAxisX([0, 1, 0]).map((x) => Math.round(x * 1e6) / 1e6), [1, 0, 0]);
  const slanted = faceAxisX([0, 0.6, 0.8]);
  assert.ok(near(slanted[1], 0), 'horizontal');
});

test('47.2 scaleX and scaleY take the place of scale along each axis, on the shell', () => {
  const tipZ = 0.57735 + 1 - 1e-4;
  let s = frontTip(build('face(side) { extrude(height: 1, scaleX: 0.1) }'), tipZ);
  assert.ok(near(s[0], 0.1 * W, 1e-3) && near(s[1], W, 1e-3), `${s}`);
  s = frontTip(build('face(side) { extrude(height: 1, scale: 0.5, scaleY: 0.1) }'), tipZ);
  assert.ok(near(s[0], 0.5 * W, 1e-3) && near(s[1], 0.1 * W, 1e-3), `${s}`);
  // two in a row multiply
  s = frontTip(build('face(side) { extrude(height: 0.5, scaleX: 0.3) extrude(height: 0.5, scaleX: 0.3) }'), tipZ);
  assert.ok(near(s[0], 0.09 * W, 1e-3), `${s}`);
});

test('47.3 scaleX: made apart, in steps, turned with roll, and the next operations on its top', () => {
  const tipZ = 0.57735 + 1 - 1e-4;
  let s = frontTip(build('face(side) { extrude(height: 1, scaleX: 0.1, bevel: 0.01) }'), tipZ - 0.02);
  assert.ok(s[0] < 0.2 * W && s[1] > 0.9 * W, `bevel ${s}`);
  s = frontTip(build('face(side) { extrude(height: 1, scaleX: 0.1, roll: 90, anchor: center) }'), tipZ - 0.5);
  assert.ok(s[1] < 0.2 * W && s[0] > 0.9 * W, `roll ${s}`);
  s = frontTip(build('face(side) { extrude(height: 1, scaleX: 0.1, steps: 4, stepped: true) }'), tipZ - 1e-3);
  assert.ok(near(s[0], 0.1 * W, 1e-3), `stepped ${s}`);
  // on the top of an extrusion made apart: the pyramid stands on a thin ring
  const m = build('face(side) { extrude(height: 0.5, scaleX: 0.2, bevel: 0.01) pyramid(0.3) }');
  const tip = m.solids.at(-1).vertices.filter((v) => v[2] > 0.57735 + 0.49);
  assert.ok(size(tip)[0] < 0.25 * W, `${size(tip)}`);
});

test('47.4 twist: the flat blade turns as a whole', () => {
  const top = (a) => {
    const m = build(`face(up) { twist(angle: ${a}, height: 1, scaleX: 0.1, scaleY: 1, steps: 12) }`);
    const y = Math.max(...m.vertices.map((v) => v[1]));
    return size(m.vertices.filter((v) => near(v[1], y)));
  };
  const flat = top(0);
  const turned = top(90);
  assert.ok(near(flat[0], 0.1 * W, 1e-3) && near(flat[2], W, 1e-3), `${flat}`);
  assert.ok(near(turned[0], W, 1e-3) && near(turned[2], 0.1 * W, 1e-3), `${turned}`);
});

test('47.5 scaleX and scaleY: written back, relative lengths, face rules only', async () => {
  const code = 'face(side) { extrude(height: 0.8e, scale: 1, scaleX: 0.1, scaleY: 0.6) }';
  const once = serializeProgramToDSL(parse(code));
  assert.ok(once.includes('scaleX: 0.1') && once.includes('scaleY: 0.6'), once);
  assert.equal(serializeProgramToDSL(parseDSL(once)), once);
  // -0.4e: the sides come in by 0.4 edge, as for scale
  const s = frontTip(build('face(side) { extrude(height: 1, scaleX: -0.4e) }'), 0.57735 + 1 - 1e-4);
  assert.ok(near(s[0], W - 2 * 0.4 * W, 1e-3), `${s}`);
  assert.throws(() => parseDSL('POLYHEDRA::base = Cube\nedges(*) { extrude(scaleX: 0.5) }'), /scaleX/);
  const p = parse('face(side) { extrude(height: 0.8e, scaleX: 0.1, scaleY: 0.6) }');
  const v = await analyzePrintability(await resolveCuts(buildPolyhedronMesh(loadPoly('Cube'), p)), p, { diameterMM: 80 });
  assert.ok(v.printable, JSON.stringify(v.problems));
});
