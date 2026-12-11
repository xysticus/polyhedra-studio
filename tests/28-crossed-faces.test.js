import test from 'node:test';
import assert from 'node:assert/strict';
import { filledOutlines } from '../src/filledOutlines.js';
import { TABLE_PRESETS } from '../src/tablePresets.js';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { assertMeshDataValid, loadPoly } from './helpers.js';

const star = (n, k) => Array.from({ length: n }, (_, i) => [Math.cos((2 * Math.PI * i * k) / n), Math.sin((2 * Math.PI * i * k) / n)]);
const area = (o) => o.reduce((s, [x, y], i) => s + (x * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * y) / 2, 0);

test('28.1 A pentagram is outlined as a star of ten corners, a bow tie as two triangles, whichever way they turn', () => {
  for (const pts of [star(5, 2), star(5, 2).reverse()]) {
    const [o, ...rest] = filledOutlines(pts);
    assert.equal(rest.length, 0);
    assert.equal(o.length, 10);
    assert.ok(area(o) > 1.1 && area(o) < 1.2, `${area(o)}`);
  }
  const bow = filledOutlines([[-1, -1], [1, 1], [1, -1], [-1, 1]]);
  assert.deepEqual(bow.map((o) => [o.length, area(o).toFixed(6)]), [[3, '1.000000'], [3, '1.000000']]);
});

test('28.2 A face that does not cross itself is left alone', () => {
  assert.equal(filledOutlines(star(5, 1)), null);
  assert.equal(filledOutlines([[0, 0], [2, 0], [2, 2], [1, 0.5], [0, 2]]), null);
});

test('28.3 The plates of crossed faces are closed solids: two per bow tie, one per star', async () => {
  for (const [base, solids] of [['SmallRhombihexacron', 48], ['SmallStellatedDodecahedron', 12]]) {
    const program = parseDSL(`POLYHEDRA::base = ${base}\nface(*) {\n  extrude(anchor: center, height: 0.05e, bevel: 0.02e)\n}`);
    const mesh = buildPolyhedronMesh(loadPoly(base), program);
    assert.equal(mesh.solids.length, solids, base);
    assert.ok((await analyzePrintability(mesh, program)).printable, base);
  }
});

test('28.4 The presets in series: all build, none alike, the most delicate ones are printable', async () => {
  assert.equal(new Set(TABLE_PRESETS.map((p) => p.id)).size, TABLE_PRESETS.length);
  const delicate = ['metal_stars_SmallStellatedDodecahedron', 'metal_stars_GreatStellatedDodecahedron', 'crossed_duals_SmallRhombihexacron',
    'crossed_duals_GreatRhombidodecacron', 'catalan_jewels_6TruncatedTriakisTetrahedron2'];
  for (const p of TABLE_PRESETS) {
    const program = parseDSL(p.code);
    const mesh = buildPolyhedronMesh(loadPoly(program.base), program);
    assertMeshDataValid(mesh, { label: p.id });
    if (!delicate.includes(p.id)) continue;
    const r = await analyzePrintability(mesh, program);
    assert.ok(r.printable, `${p.id}: ${r.reason}`);
  }
});
