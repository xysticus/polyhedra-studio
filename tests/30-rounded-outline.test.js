import test from 'node:test';
import assert from 'node:assert/strict';
import { roundedOutline } from '../src/roundedOutline.js';
import { softNormals } from '../src/softNormals.js';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { assertMeshDataValid, loadPoly } from './helpers.js';

const Z = [0, 0, 1];
const rect = [[-2, -1, 0], [2, -1, 0], [2, 1, 0], [-2, 1, 0]];
const star = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 0.4 : 1;
  return [r * Math.cos((Math.PI * i) / 5), r * Math.sin((Math.PI * i) / 5), 0];
});

test('30.1 The sides move by a constant distance, whatever the shape of the face', () => {
  const pts = roundedOutline(rect, Z).at(1, 0.1);
  assert.deepEqual(pts.map((p) => p.map((x) => +x.toFixed(6) + 0)), [[-1.9, -0.9, 0], [1.9, -0.9, 0], [1.9, 0.9, 0], [-1.9, 0.9, 0]]);
});

test('30.2 The corners are arcs of the radius asked for, and those of the bevel keep the same centre', () => {
  const o = roundedOutline(rect, Z, { fillet: 0.3 });
  for (const [inset, r] of [[0, 0.3], [0.1, 0.2]]) {
    const corner = o.at(1, inset).slice(0, o.ends[0] + 1);
    assert.ok(corner.length > 4);
    for (const [x, y] of corner) assert.ok(Math.abs(Math.hypot(x + 1.7, y + 0.7) - r) < 1e-9);
  }
});

test('30.3 The inward corners of a star stay sharp', () => {
  const { ends } = roundedOutline(star, Z, { fillet: 0.05 });
  const counts = ends.map((e, i) => e - (i ? ends[i - 1] : -1));
  counts.forEach((c, i) => (i % 2 ? assert.equal(c, 1) : assert.ok(c > 4)));
});

test('30.4 A radius or a bevel far too big never turns the outline over', () => {
  for (const shape of [rect, star]) {
    const o = roundedOutline(shape, Z, { fillet: 50 });
    const pts = o.at(1, Math.min(o.maxInset, 0.45));
    const area = pts.reduce((s, [x, y], i) => s + (x * pts[(i + 1) % pts.length][1] - y * pts[(i + 1) % pts.length][0]) / 2, 0);
    assert.ok(pts.flat().every(Number.isFinite));
    assert.ok(area > 0);
  }
});

test('30.5 fillet: plain, crossed, stepped, painted by corner and on vertices', async () => {
  for (const [base, rule] of [
    ['Cube', 'face(*) { extrude(height: 0.2, fillet: 0.1) }'],
    ['SmallStellatedDodecahedron', 'face(*) { extrude(anchor: center, height: 0.05e, bevel: 0.02e, fillet: 0.05e) }'],
    ['Cube', 'face(*) { extrude(height: 0.3, scale: 0.5, steps: 3, stepped: true, fillet: 0.1) }'],
    ['Cube', 'face(*) { extrude(height: 0.2, fillet: 0.1, bevel: 0.03, cornerColor: cycle(#ff0000, #00ff00)) }'],
    ['Cube', 'vertices(*) { extrude(radius: 0.2, sides: 5, star: 0.5, height: 0.2, anchor: center, bevel: 0.03, fillet: 0.05) }'],
  ]) {
    const program = parseDSL(`POLYHEDRA::base = ${base}\n${rule}`);
    const mesh = buildPolyhedronMesh(loadPoly(base), program);
    assertMeshDataValid(mesh, { label: rule });
    for (const { vertices, faces } of [...mesh.solids, ...mesh.vertexSolids]) {
      // closed: every side of a face is also that of its neighbour, the other way round
      const sides = new Set(faces.flatMap(({ indices: f }) => f.map((a, i) => `${a},${f[(i + 1) % f.length]}`)));
      for (const side of sides) assert.ok(sides.has(side.split(',').reverse().join()), rule);
      assert.ok(vertices.flat().every(Number.isFinite), rule);
    }
    if (base !== 'Cube') assert.ok((await analyzePrintability(mesh, program)).printable, rule);
  }
  assert.match(serializeProgramToDSL(parseDSL('face(*) { extrude(height: 0.2, fillet: 0.04e) }')), /fillet: 0\.04e/);
});

test('30.6 Shading: smooth over a slight fold, sharp over a big one', () => {
  const fold = (h) => softNormals([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, h, 0, 1, 0]);
  assert.ok(Math.abs(fold(0.1)[3]) > 1e-3);
  assert.deepEqual([...fold(2).slice(3, 6)], [0, 0, 1]);
});

test('30.7 A bevelled extrusion sunk into its face, or standing on it, stays joined to its neighbours', async () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nface(*) { extrude(outset: -0.03e, height: 0.2e, bevel: 0.08e) }');
  const mesh = buildPolyhedronMesh(loadPoly('Cube'), program);
  const check = await analyzePrintability(mesh, program);
  assert.ok(check.printable, JSON.stringify(check));
  // standing right on the face, rounded or bevelled: the face stays closed under it and holds it
  for (const op of ['bevel: 0.08e', 'round: 2', 'fillet: 0.05e']) {
    const prog = parseDSL(`POLYHEDRA::base = Cube\nface(*) { extrude(height: 0.2e, ${op}) }`);
    assert.ok((await analyzePrintability(buildPolyhedronMesh(loadPoly('Cube'), prog), prog)).printable, op);
  }
  // floating above it, or with a base resized, it still takes the place of the face
  const floating = parseDSL('POLYHEDRA::base = Cube\nface(*) { extrude(outset: 0.05e, height: 0.2e, bevel: 0.05e) }');
  assert.ok(buildPolyhedronMesh(loadPoly('Cube'), floating).isOpen);
  const wider = parseDSL('POLYHEDRA::base = Cube\nface(*) { extrude(height: 0.2e, baseScale: 1.1, bevel: 0.05e) }');
  assert.ok(buildPolyhedronMesh(loadPoly('Cube'), wider).isOpen);
  // resting on the face, the bottom keeps its bevel
  const resting = buildPolyhedronMesh(loadPoly('Cube'), parseDSL('POLYHEDRA::base = Cube\nface(4) { extrude(height: 0.2, bevel: 0.05) }'));
  const sunk = buildPolyhedronMesh(loadPoly('Cube'), parseDSL('POLYHEDRA::base = Cube\nface(4) { extrude(outset: -0.05, height: 0.25, bevel: 0.05) }'));
  // half-width of the lowest ring of the first piece, measured from its axis
  const widthAtBottom = ({ solids: [{ vertices }] }) => {
    const c = [0, 1, 2].map((k) => vertices.reduce((a, v) => a + v[k], 0) / vertices.length);
    const n = c.map((x) => x / Math.hypot(...c));
    const h = (v) => v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
    const low = Math.min(...vertices.map(h));
    const ring = vertices.filter((v) => h(v) - low < 1e-6);
    return Math.max(...ring.map((v) => Math.sqrt(Math.max(0, Math.hypot(...v) ** 2 - h(v) ** 2))));
  };
  assert.ok(widthAtBottom(sunk) > widthAtBottom(resting) + 1e-3);
});
