import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh, triangulateFaces } from '../src/polyEngine.js';
import { isCoherent, orientCoherently } from '../src/faceOrientation.js';
import { loadLocalPolyhedron, parseMcCooeyTXT } from '../src/mccooey.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { DATA_DIR, loadPoly } from './helpers.js';

const flat = (points) => points.map(([x, y, z = 0]) => [x, y, z]);
const normalOf = (v, { a, b, c }) => {
  const [p, q, r] = [v[a], v[b], v[c]];
  const [u, w] = [q, r].map((s) => s.map((x, k) => x - p[k]));
  return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
};
const triangulate = (points, indices = points.map((_, i) => i)) => {
  const vertices = flat(points);
  return { vertices, tris: triangulateFaces(vertices, [{ indices }]) };
};
/** Signed areas of the triangles of a face lying in the plane z = 0. */
const areas = ({ vertices, tris }) => tris.map((t) => normalOf(vertices, t)[2] / 2);
const sum = (list) => list.reduce((a, b) => a + b, 0);
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

/** The directed edges left once those of neighbouring triangles have cancelled out: the outline of the face. */
function outline(tris) {
  const left = new Map();
  for (const { a, b, c } of tris) {
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      if (left.get(`${q}_${p}`)) left.set(`${q}_${p}`, left.get(`${q}_${p}`) - 1);
      else left.set(`${p}_${q}`, (left.get(`${p}_${q}`) || 0) + 1);
    }
  }
  return [...left].filter(([, n]) => n).map(([k]) => k).sort();
}
const sides = (idx) => idx.map((p, i) => `${p}_${idx[(i + 1) % idx.length]}`).sort();

test('24.1 concave faces: filled without spilling over, whatever the first corner', () => {
  const shapes = [
    [[0, 0], [4, 0], [1, 1], [0, 4]], // arrowhead
    [[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]],
    [[0, 0], [5, 0], [5, 1], [1, 1], [1, 4], [5, 4], [5, 5], [0, 5]], // C
    [[0, 0], [1, 0], [2, 0], [2, 2], [1, 0.5], [0, 2]], // with a straight corner
  ];
  for (const shape of shapes) {
    const area = sum(shape.map(([x, y], i) => {
      const [x2, y2] = shape[(i + 1) % shape.length];
      return (x * y2 - x2 * y) / 2;
    }));
    for (const points of [shape, [...shape].reverse()]) {
      const sign = points === shape ? 1 : -1;
      points.forEach((_, k) => {
        const indices = points.map((_, i) => (i + k) % points.length);
        const t = triangulate(points, indices);
        assert.ok(areas(t).every((a) => a * sign > -1e-9), `${JSON.stringify(points)} from ${k}`);
        near(sum(areas(t)), sign * area);
        assert.deepEqual(outline(t.tris), sides(indices));
        assert.ok(t.tris.every((x) => !x.twoSided));
      });
    }
  }
});

test('24.2 convex and twisted faces: same triangles as ever', () => {
  const abc = ({ tris }) => tris.map(({ a, b, c }) => [a, b, c]);
  assert.deepEqual(abc(triangulate([[0, 0], [2, 0], [3, 2], [0, 1]])), [[1, 2, 3], [1, 3, 0]]); // shorter diagonal
  assert.deepEqual(abc(triangulate([[0, 0, 0.3], [1, 0, -0.3], [1, 1.1, 0.3], [0, 1, -0.3]])), [[1, 2, 3], [1, 3, 0]]); // twisted
  assert.deepEqual(abc(triangulate([[0, 0], [1, 0], [1.5, 1], [0.5, 2], [-0.5, 1]])), [[0, 1, 2], [0, 2, 3], [0, 3, 4]]);
  assert.deepEqual(abc(triangulate([[0, 0], [1, 0], [2, 0], [2, 1], [0, 1]])), [[0, 1, 2], [0, 2, 3], [0, 3, 4]]); // straight corner
  const star = triangulate([0, 2, 4, 1, 3].map((k) => [Math.cos((k * 2 * Math.PI) / 5), Math.sin((k * 2 * Math.PI) / 5)]));
  assert.equal(star.tris.length, 10);
  assert.equal(star.vertices.length, 11);
});

test('24.3 crossed faces: both loops, and an outline that keeps its sides whole', () => {
  const even = triangulate([[0, 0], [2, 2], [2, 0], [0, 2]]); // bow tie: its two halves cancel out
  near(sum(areas(even).map(Math.abs)), 2);
  near(sum(areas(even)), 0);
  assert.deepEqual(even.vertices[4], [1, 1, 0]);
  assert.deepEqual(outline(even.tris), sides([0, 1, 2, 3]));
  assert.ok(even.tris.every((t) => t.twoSided));
  const uneven = triangulate([[0, 0], [4, 0], [4, 3], [1, -1], [0, 3]]);
  assert.deepEqual(outline(uneven.tris), sides([0, 1, 2, 3, 4]));
  assert.ok(uneven.tris.every((t) => t.twoSided));
});

const CUBE = {
  vertices: [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
  faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
};

test('24.4 orientation: spread from face to face, outwards; nothing for a surface without inside', () => {
  assert.ok(isCoherent(CUBE.faces));
  const mixed = CUBE.faces.map((f, i) => (i % 2 ? [...f].reverse() : f));
  assert.ok(!isCoherent(mixed));
  const normals = (faces) => faces.map(([a, b, c]) => normalOf(CUBE.vertices, { a, b, c }).map((x) => Math.sign(x)));
  for (const faces of [mixed, CUBE.faces.map((f) => [...f].reverse())]) {
    const oriented = orientCoherently(CUBE.vertices, faces);
    assert.deepEqual(normals(oriented), normals(CUBE.faces));
  }
  assert.equal(orientCoherently(CUBE.vertices, CUBE.faces.slice(1)), null); // open
  for (const id of ['Tetrahemihexahedron', 'SmallCubicuboctahedron']) { // one-sided, crossing itself
    const poly = loadPoly(id);
    assert.equal(orientCoherently(poly.vertices, poly.faces), null, id);
  }
});

test('24.5 tori: coherent in the dataset, and once loaded again', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const file = path.join(DATA_DIR, 'geom', path.basename(String(url)));
    return { ok: true, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
  };
  try {
    const { categories } = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'catalog.json'), 'utf8'));
    const ids = categories.filter((c) => /Toroidal/.test(c.title)).flatMap((c) => c.items);
    assert.ok(ids.length > 120, `${ids.length}`);
    for (const id of ids) {
      assert.ok(isCoherent(loadPoly(id).faces), id);
      assert.deepEqual((await loadLocalPolyhedron(id)).faces, loadPoly(id).faces, id);
    }
  } finally {
    globalThis.fetch = realFetch;
  }

  // the same from a file of the original site
  const { vertices, faces } = loadPoly('Szilassi1');
  const text = [
    'Szilassi', ...vertices.map((v, i) => `V${i} = (${v.map((x) => x.toFixed(7)).join(', ')})`), 'Faces:',
    ...faces.map((f, i) => `{ ${(i % 2 ? [...f].reverse() : f).join(', ')} }`),
  ].join('\n');
  assert.ok(isCoherent(parseMcCooeyTXT(text).faces));
});

test('24.6 polyhedra with concave faces can be printed', async () => {
  for (const id of ['Szilassi1', 'KleinBasic', 'RegularHexagonalToroid13A', 'Csaszar1', 'HeptagonalDodecahedronA_C3_1']) {
    for (const op of ['', 'extrude(height: 0.05, scale: 0.9)']) {
      const prog = parseDSL(`POLYHEDRA::base = ${id}\nface(*) { color(#38bdf8)\n ${op} }`);
      const p = await analyzePrintability(buildPolyhedronMesh(loadPoly(id), prog), prog);
      // one closed piece; the caps of an extrusion on concave faces may cross each other (Szilassi1: 34 triangles,
      // as MeshLab counts them, docs/etude-export-stl.md)
      assert.ok(p.closed && p.componentCount === 1, `${id} ${op}: ${p.reason}`);
      if (!op) assert.equal(p.crossingTriangles, 0, `${id}: ${p.reason}`);
    }
  }
});

test('A frame whose hole is turned stays in one piece: the hole stops before the sides of the face', async () => {
  for (const hole of ['holeTwist: 60', 'holeSides: 5, holeScale: 0.9']) {
    const program = parseDSL(`POLYHEDRA::base = Octahedron\nface(3) { frame(thickness: 0.1, ratio: 0.36, anchor: in, ${hole}) }`);
    const verdict = await analyzePrintability(buildPolyhedronMesh(loadPoly('Octahedron'), program), program, { diameterMM: 80 });
    assert.equal(verdict.crossingTriangles, 0, hole);
    assert.ok(verdict.watertight, hole);
  }
});
