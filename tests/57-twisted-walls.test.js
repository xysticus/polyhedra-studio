import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh, triangulateFaces } from '../src/polyEngine.js';
import { buildWatertightManifold } from '../src/manifoldBuilder.js';
import { loadPoly } from './helpers.js';

const build = (rules, base = 'Dodecahedron') => {
  const program = parseDSL(`POLYHEDRA::base = ${base}\n${rules}`);
  return { program, mesh: buildPolyhedronMesh(loadPoly(base), program) };
};
const partsOf = (mesh) => [mesh, ...mesh.solids, ...mesh.edgeSolids, ...mesh.vertexSolids].filter((s) => s.faces?.length);

/** Every side of a triangle is met by the next one, the other way round: a closed surface, without cracks. */
function assertClosed({ vertices, faces }) {
  const sides = new Map();
  for (const { a, b, c } of triangulateFaces(vertices, faces)) {
    for (const [p, q] of [[a, b], [b, c], [c, a]]) sides.set(`${p}_${q}`, (sides.get(`${p}_${q}`) || 0) + 1);
  }
  for (const [key, n] of sides) {
    const [p, q] = key.split('_');
    assert.equal(sides.get(`${q}_${p}`), n, `open side ${key}`);
  }
}

/** The sharpest fold (°) across the triangles of one wall. */
function sharpestFold({ vertices, faces }) {
  const normal = (t) => {
    const [a, b, c] = [t.a, t.b, t.c].map((i) => vertices[i]);
    const u = b.map((x, i) => x - a[i]);
    const v = c.map((x, i) => x - a[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    return l > 1e-12 ? n.map((x) => x / l) : null;
  };
  let worst = 0;
  for (const face of faces.filter((f) => f.indices.length === 4)) {
    const across = new Map(); // side → normal of the triangle that has it
    for (const t of triangulateFaces(vertices, [face])) {
      const n = normal(t);
      if (!n) continue; // the flat triangles that close a side
      for (const [p, q] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
        const other = across.get(`${q}_${p}`);
        across.set(`${p}_${q}`, n);
        if (!other) continue;
        const cos = n.reduce((sum, x, k) => sum + x * other[k], 0);
        worst = Math.max(worst, (Math.acos(Math.min(1, cos)) * 180) / Math.PI);
      }
    }
  }
  return worst;
}

const TWISTED = {
  frame: 'face(5) { frame(thickness: 0.12, outset: -0.04, holeScale: 0.72, scale: 1.32, twist: -18, steps: 8, round: 2, bevel: 0.026) }',
  'frame, hole of 6 sides': 'face(5) { frame(thickness: 0.12, holeScale: 0.6, holeSides: 6, twist: 20) }',
  'extrude on the surface': 'face(5) { extrude(height: 0.15, scale: 0.8, twist: 25) }',
  'extrude apart': 'face(5) { extrude(height: 0.15, scale: 0.8, twist: 25, steps: 8, outset: 0.02, bevel: 0.02) }',
  'extrude, one corner colour each': 'face(5) { extrude(height: 0.15, twist: 25, cornerColor: cycle(#ff0000, #00ff00)) }',
  'extrude inwards': 'face(5) { extrude(height: -0.1, scale: 0.7, twist: 25, outset: 0.3) }',
  twist: 'face(5) { twist(angle: 30, height: 0.15) }',
  hollow: 'face(5) { hollow(ratio: 0.2, depth: 0.1, twist: 25, steps: 6) }',
  pyramid: 'face(5) { pyramid(height: 0.4, twist: 60, steps: 12) }',
  'pyramid inwards': 'face(5) { pyramid(height: -0.3, twist: 60, steps: 12) }',
  prism: 'edges { prism(sides: 4, radius: 0.08, twist: 180, steps: 16) }',
  'prism with round ends': 'edges { prism(sides: 4, radius: 0.08, twist: 180, steps: 16, joint: round) }',
  'on the vertices': 'vertices { extrude(radius: 0.15, sides: 4, height: 0.1, twist: 45, steps: 6) }',
};

for (const [name, rules] of Object.entries(TWISTED)) {
  test(`57.1 Twisted walls bend without sharp folds, and stay closed: ${name}`, () => {
    const { mesh } = build(rules);
    const twisted = partsOf(mesh).filter((s) => s.faces.some((f) => f.parts > 1));
    assert.ok(twisted.length > 0, 'nothing is cut');
    for (const solid of twisted) {
      if (solid !== mesh || !mesh.isOpen) assertClosed(solid);
      // 10° along a side, a little more where the layers themselves are far apart; 60 to 100° without the parts
      assert.ok(sharpestFold(solid) < 15, `fold of ${sharpestFold(solid)}°`);
    }
  });
}

test('57.2 Without a twist, or with a single layer, the walls stay whole', () => {
  for (const op of ['extrude(height: 0.2, scale: 0.5, steps: 6)', 'extrude(height: 0.2, twist: 30, steps: 1)', 'frame(thickness: 0.1, bevel: 0.02, round: 2)']) {
    for (const s of partsOf(build(`face(5) { ${op} }`).mesh)) assert.ok(!s.faces.some((f) => f.parts > 1), op);
  }
});

test('57.3 Triangulating twice adds no point the second time', () => {
  const { mesh } = build(TWISTED['extrude on the surface']);
  const first = triangulateFaces(mesh.vertices, mesh.faces);
  const count = mesh.vertices.length;
  assert.deepEqual(triangulateFaces(mesh.vertices, mesh.faces), first);
  assert.equal(mesh.vertices.length, count);
});

test('57.4 The operations that follow a twist still see the corners of the face', () => {
  const { mesh } = build('face(5) { extrude(height: 0.15, scale: 0.8, twist: 25) inset(0.3) pyramid(height: 0.1) }');
  assert.ok(mesh.faces.every((f) => f.indices.length <= 5));
  assertClosed(mesh);
});

test('57.5 A twisted model is still a closed volume for the STL, without crossing triangles', async () => {
  for (const name of ['extrude on the surface', 'hollow', 'pyramid', 'extrude apart']) {
    const { mesh, program } = build(TWISTED[name]);
    const r = await buildWatertightManifold(mesh, program, { skipMesh: true });
    assert.equal(r.looseTriangles, 0, name);
    assert.equal(r.crossingTriangles, 0, name);
  }
});
