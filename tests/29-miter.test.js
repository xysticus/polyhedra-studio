import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { loadPoly } from './helpers.js';

const bars = (base, op) => {
  const program = parseDSL(`POLYHEDRA::base = ${base}\nface(*) {\n  hide()\n}\nedges {\n  ${op}\n}`);
  return { program, mesh: buildPolyhedronMesh(loadPoly(base), program) };
};
const len = (v) => Math.hypot(...v);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => a.map((x, k) => x - b[k]);

test('29.1 A mitred bar stays on its side of the planes halfway to its neighbours, and reaches them', () => {
  for (const base of ['Cube', 'GreatStellatedDodecahedron', 'Dodecahedron']) {
    const poly = loadPoly(base);
    const { mesh } = bars(base, 'tube(radius: 0.05, segments: 16, joint: miter)');
    mesh.baseEdges.forEach(([a, b], i) => {
      const unit = (p, q) => sub(q, p).map((x) => x / len(sub(q, p)));
      const V = poly.vertices[a];
      const d = unit(V, poly.vertices[b]);
      const others = mesh.baseEdges.flatMap(([p, q]) => (p === a && q !== b ? [q] : q === a && p !== b ? [p] : []));
      const m = others.map((o) => {
        const n = sub(d, unit(V, poly.vertices[o]));
        const n1 = n.map((x) => x / len(n));
        return Math.min(...mesh.edgeSolids[i].vertices.map((p) => dot(sub(p, V), n1)));
      });
      for (const x of m) assert.ok(x > -2e-4 && x < 1e-3, `${base} edge ${i}: ${x}`);
    });
  }
});

test('29.2 Mitred bars weld into one printable piece, without vertex spheres', async () => {
  for (const [base, op] of [['GreatStellatedDodecahedron', 'tube(radius: 0.08, segments: 16, joint: miter)'],
    ['Cube', 'prism(sides: 4, radius: 0.06, joint: miter)'],
    ['SmallRhombidodecacron', 'tube(radius: 0.06e, segments: 16, joint: miter)']]) {
    const { program, mesh } = bars(base, op);
    const r = await analyzePrintability(mesh, program);
    assert.ok(r.printable, `${base}: ${r.reason}`);
  }
});

test('29.3 Bars that are moved or bent, or that meet no mitred bar, keep flat ends', () => {
  const plain = (op) => bars('Cube', op).mesh.edgeSolids;
  for (const extra of ['outset: 0.1', 'arc: 0.1']) {
    assert.deepEqual(plain(`tube(radius: 0.05, ${extra}, joint: miter)`), plain(`tube(radius: 0.05, ${extra})`));
  }
});

test('29.4 joint is kept by the designer, and absent unless asked', () => {
  const { program } = bars('Cube', 'prism(sides: 4, radius: 0.06, joint: miter)');
  assert.match(serializeProgramToDSL(program), /joint: miter/);
  assert.ok(!('joint' in bars('Cube', 'tube(radius: 0.05)').program.edgeRules[0].ops[0]));
});
