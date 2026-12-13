import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability, resolveCuts } from '../src/manifoldBuilder.js';
import { countCrossingTriangles } from '../src/selfCrossing.js';
import { computeFaceOpFlow } from '../src/visualEditor.js';
import { loadPoly } from './helpers.js';

const parse = (base, code) => parseDSL(`POLYHEDRA::base = ${base}\nface(*) { color(#888888) }\n${code}`);
const build = (base, code) => buildPolyhedronMesh(loadPoly(base), parse(base, code));
const ys = (points) => points.map((v) => v[1]);
const bodyTop = (m) => Math.max(...ys(m.vertices));
const edge = (m) => {
  const [a, b] = [m.vertices[m.faces[0].indices[0]], m.vertices[m.faces[0].indices[1]]];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};
const triangles = (s) => s.faces.flatMap(({ indices: ix }) => ix.slice(1, -1).flatMap((_, i) => [s.vertices[ix[0]], s.vertices[ix[i + 1]], s.vertices[ix[i + 2]]]));
const printable = async (base, code) => {
  const p = parse(base, code);
  return analyzePrintability(await resolveCuts(buildPolyhedronMesh(loadPoly(base), p)), p, { diameterMM: 80 });
};

test('45.1 dome: parsed with its defaults and its bounds, written back as it was', () => {
  const op = parse('Cube', 'face(up) { dome(0.4e) }').faceRules.at(-1).ops[0];
  assert.equal(op.type, 'dome');
  assert.deepEqual([op.profile, op.overhang, op.circle, op.top, op.steps], [2, 0, 0.5, 0, 12]);
  const wild = parse('Cube', 'face(up) { dome(height: 1, profile: 20, overhang: 5, circle: 3, top: 2, steps: 500) }').faceRules.at(-1).ops[0];
  assert.deepEqual([wild.profile, wild.overhang, wild.circle, wild.top, wild.steps], [8, 2, 1, 0.95, 64]);
  for (const code of [
    'face(up) { dome(height: 0.4e) }',
    'face(up) { dome(height: -0.3a, profile: 3, overhang: 0.5, circle: 1, top: 0.3, steps: 20, color: #ff0000, stepColor: gradient(#000000, #ffffff)) }',
    'face(up) { dome(height: rand(0.2, 0.4)) }',
  ]) {
    const once = serializeProgramToDSL(parse('Cube', code));
    assert.ok(once.includes('dome('), once);
    assert.equal(serializeProgramToDSL(parseDSL(once)), once);
  }
});

test('45.2 dome: only in face rules', () => {
  assert.throws(() => parseDSL('POLYHEDRA::base = Cube\nedges(*) { dome(0.3) }'), /dome/);
  assert.throws(() => parseDSL('POLYHEDRA::base = Cube\nvertices(*) { dome(0.3) }'), /dome/);
});

test('45.3 dome: a closed solid of the asked height, which does not move the face', () => {
  const plain = build('Cube', '');
  const m = build('Cube', 'face(up) { dome(height: 0.5e) }');
  assert.equal(m.solids.length, 1);
  assert.equal(bodyTop(m), bodyTop(plain), 'the face stays where it was');
  const height = Math.max(...ys(m.solids[0].vertices)) - bodyTop(m);
  assert.ok(Math.abs(height - 0.5 * edge(plain)) < 1e-6, `height ${height}`);
  assert.equal(m.solids[0].softEdges, true);
});

test('45.4 dome: the overhang reaches beyond the face, the profile changes the shape', () => {
  const width = (m) => Math.max(...m.solids[0].vertices.map((v) => Math.abs(v[0])));
  const plain = build('Cube', 'face(up) { dome(height: 0.5e) }');
  const mushroom = build('Cube', 'face(up) { dome(height: 0.5e, overhang: 0.5) }');
  assert.ok(width(mushroom) > width(plain) * 1.4);
  // at mid height, a flattened dome is wider than a pointed one
  const midWidth = (code) => {
    const m = build('Cube', code);
    const base = bodyTop(m);
    const mid = m.solids[0].vertices.filter((v) => Math.abs(v[1] - base - 0.25) < 0.08);
    return Math.max(...mid.map((v) => Math.hypot(v[0], v[2])));
  };
  assert.ok(midWidth('face(up) { dome(height: 0.5, profile: 6) }') > midWidth('face(up) { dome(height: 0.5, profile: 1) }'));
});

test('45.5 dome: no triangle of a dome crosses another, whatever the face', () => {
  for (const base of ['Cube', 'Dodecahedron', 'Icosahedron', 'TruncatedIcosahedron', 'SmallStellatedDodecahedron']) {
    const m = build(base, 'face(*) { dome(height: 0.6e, overhang: 0.3, circle: 1) }');
    for (const s of m.solids) assert.equal(countCrossingTriangles(triangles(s)), 0, base);
  }
});

test('45.6 dome: with a flat top, the next operations go on on it; with a point, nothing follows', () => {
  const flat = build('Cube', 'face(up) { dome(height: 0.5e, top: 0.4) extrude(height: 0.3e, scale: 0.5) }');
  assert.equal(flat.solids.length, 2);
  const domeTop = Math.max(...ys(flat.solids[0].vertices));
  assert.ok(Math.max(...ys(flat.solids[1].vertices)) > domeTop + 0.1, 'the extrusion stands on the top');
  assert.ok(Math.min(...ys(flat.solids[1].vertices)) > domeTop - 1e-6);
  const pointed = build('Cube', 'face(up) { dome(height: 0.5e) extrude(height: 0.3e) pyramid(0.3) }');
  assert.equal(pointed.solids.length, 1);
  assert.equal(bodyTop(pointed), bodyTop(build('Cube', '')));
  // a begin() starts again from the face
  const again = build('Cube', 'face(up) { dome(height: 0.5e) begin() inset(0.5) extrude(height: 0.8e) }');
  assert.equal(again.solids.length, 2);
  assert.ok(Math.min(...ys(again.solids[1].vertices)) < bodyTop(again) + 1e-6, 'from the face, not from the dome');
});

test('45.7 dome: a negative height hollows the face', async () => {
  const m = build('Cube', 'face(up) { dome(height: -0.3e) }');
  assert.equal(m.solids.length, 0);
  const full = await printable('Cube', '');
  const hollow = await printable('Cube', 'face(up) { dome(height: -0.3e) }');
  assert.ok(hollow.printable, JSON.stringify(hollow.problems));
  // same size, less matter
  assert.ok(hollow.volumeMM3 < full.volumeMM3 * 0.95);
});

test('45.8 dome: printable in one piece, alone, as a mushroom on a stem, or with a flat top', async () => {
  for (const [base, code] of [
    ['Dodecahedron', 'face(*) { dome(height: 0.6e) }'],
    ['Cube', 'face(up) { inset(0.55) extrude(height: 0.7e, scale: 0.8) dome(height: 0.5e, overhang: 0.9, profile: 2.5) }'],
    ['Cube', 'face(up) { dome(height: 0.5e, top: 0.4) extrude(height: 0.3e, scale: 0.5) }'],
    ['TruncatedIcosahedron', 'face(up) { dome(height: -0.4a, circle: 1) }'],
    ['TruncatedIcosahedron', 'face(*) { inset(0.85) dome(height: -0.4a, circle: 1) }'],
  ]) {
    const v = await printable(base, code);
    assert.ok(v.printable, `${base} ${code}: ${JSON.stringify(v.problems)}`);
    assert.equal(v.componentCount, 1);
  }
});

test('45.9 dome: the badges of the designer', () => {
  const flows = (code) => computeFaceOpFlow(parse('Cube', code).faceRules.at(-1).ops);
  assert.deepEqual(flows('face(up) { dome(0.4e) extrude(0.2) begin() extrude(0.2) }').map((f) => f.flow), ['solid', 'ignored', 'base', 'solid']);
  const flat = flows('face(up) { dome(height: 0.4e, top: 0.3) extrude(0.2) }');
  assert.deepEqual(flat.map((f) => f.flow), ['solid', 'solid']);
  assert.equal(flat[0].onTop, true);
  assert.equal(flows('face(up) { dome(-0.3e) }')[0].subKind, 'carve');
});

test('45.10 dome: slope sets the angle with the face at the rim, as far as the height allows', () => {
  const rim = (args) => {
    const m = build('Cube', `face(up) { dome(${args}, circle: 0, steps: 64) }`);
    const v = m.solids[0].vertices;
    const [a, b] = v.filter((p) => Math.abs(p[2]) < 1e-6 && p[0] > 0).sort((p, q) => p[1] - q[1]);
    return { angle: (Math.atan2(b[1] - a[1], a[0] - b[0]) * 180) / Math.PI, height: Math.max(...ys(v)) - bodyTop(m) };
  };
  assert.ok(rim('height: 0.1').angle > 85, 'upright by default');
  for (const slope of [30, 45, 60]) {
    const { angle, height } = rim(`height: 0.1, slope: ${slope}`);
    assert.ok(Math.abs(angle - slope) < 6, `${slope}° asked, ${angle}° made`);
    assert.ok(Math.abs(height - 0.1) < 1e-6);
  }
  // too low for the height: as gentle as it can, still convex and of the asked height
  const tall = rim('height: 0.3, slope: 5');
  assert.ok(tall.angle < rim('height: 0.3').angle && tall.angle > 5);
  assert.ok(Math.abs(tall.height - 0.3) < 1e-6);
  assert.equal(parse('Cube', 'face(up) { dome(height: 0.1, slope: 0) }').faceRules.at(-1).ops[0].slope, 5);
  assert.ok(serializeProgramToDSL(parse('Cube', 'face(up) { dome(height: 0.1, slope: 25) }')).includes('slope: 25'));
});

test('45.11 dome: a polyhedron under pressure is printable in one piece', async () => {
  const v = await printable('Dodecahedron', 'face(*) { dome(height: 0.1e, slope: 25, circle: 0, steps: 16) }');
  assert.ok(v.printable, JSON.stringify(v.problems));
  assert.equal(v.componentCount, 1);
});
