import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildEdgeSolid, buildPolyhedronMesh, computeDual } from '../src/polyEngine.js';
import { analyzePrintability, resolveCuts } from '../src/manifoldBuilder.js';
import { computePolygonCentroid, computePolygonNormal } from '../src/mccooey.js';
import { PRESETS, parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { DATA_DIR, loadPoly } from './helpers.js';

const planes = ({ vertices, faces }) => faces.map((f) => {
  const n = computePolygonNormal(vertices, f), c = computePolygonCentroid(vertices, f);
  return { f, at: (v) => n[0] * (v[0] - c[0]) + n[1] * (v[1] - c[1]) + n[2] * (v[2] - c[2]) };
});
/** Each edge once in each direction; and the volume. */
function check({ vertices: p, faces }, label) {
  let volume = 0;
  const seen = new Set();
  for (const face of faces) {
    const f = face.indices || face;
    f.forEach((a, i) => {
      const key = `${a}>${f[(i + 1) % f.length]}`;
      assert.ok(!seen.has(key), `${label}: ${key} twice`);
      seen.add(key);
    });
    for (let i = 1; i < f.length - 1; i++) {
      const [a, b, c] = [p[f[0]], p[f[i]], p[f[i + 1]]];
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
  }
  for (const key of seen) assert.ok(seen.has(key.split('>').reverse().join('>')), `${label}: ${key} open`);
  return volume;
}

test('34.1 The dual of every convex polyhedron of the catalog is closed, with flat faces', () => {
  let count = 0;
  for (const file of fs.readdirSync(path.join(DATA_DIR, 'geom'))) {
    const id = file.slice(0, -5);
    const poly = loadPoly(id);
    if (!planes(poly).every(({ at }) => poly.vertices.every((v) => at(v) < 1e-4))) continue;
    count++;
    const dual = computeDual(poly);
    assert.equal(dual.faces.length, poly.vertices.length, id);
    for (const { f, at } of planes(dual)) for (const i of f) assert.ok(Math.abs(at(dual.vertices[i])) < 1e-3, `${id}: bent face`);
    assert.ok(check(dual, id) > 0, id);
  }
  assert.ok(count > 500);
});

test('34.2 joint: round ends a bar in half cylinders, closed, whatever its section', () => {
  const bar = (o) => check(buildEdgeSolid([0, 0, 0], [1, 0, 0], [0, 1, 0], { radius: 0.1, ...o }), JSON.stringify(o));
  const w = 0.1 * Math.SQRT2;
  assert.ok(Math.abs(bar({ roundEnds: true }) - (w * w + (Math.PI * w * w * w) / 4)) < 2e-5);
  for (const o of [{ roll: 30 }, { twist: 90, steps: 8 }, { arc: 0.2 }, { sides: 12 }, { sides: 5 }, { sides: 3 }, { round: 2 }, { aspect: 0.5 }]) {
    assert.ok(bar({ ...o, roundEnds: true }) > 1.03 * bar(o), JSON.stringify(o));
  }
});

test('34.3 joint: round is written back, and the pierced beams can be printed', async () => {
  const { code } = PRESETS.find((p) => p.id === 'pierced_beams');
  const program = parseDSL(code);
  assert.equal(program.edgeRules[0].ops.find((o) => o.type === 'prism').joint, 'round');
  assert.match(serializeProgramToDSL(program), /joint: round/);
  const mesh = await resolveCuts(buildPolyhedronMesh(loadPoly(program.base), program));
  assert.notEqual(mesh.cutFailed, true);
  const result = await analyzePrintability(mesh, program);
  assert.ok(result.isPrintable ?? result.printable ?? result.ok, JSON.stringify(result));
});
