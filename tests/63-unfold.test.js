import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh, buildRepresentativeSample, workingPolyhedron } from '../src/polyEngine.js';
import { faceTowards, layOn, lowestFace, movePoint, netMoves, netRadius, planNet } from '../src/unfold.js';
import { analyzePrintability, resolveCuts } from '../src/manifoldBuilder.js';
import { programUsesTime } from '../src/timeExpr.js';
import { animateSetting, settingGroups } from '../src/timeTrack.js';
import { settingName } from '../src/timeTracks.js';
import { supportHold, supportPose } from '../src/support.js';
import { morphTargetName, withMorphTarget } from '../src/morph.js';
import { translateUI } from '../src/i18n-ui.js';

const DATA = new URL('../public/polyhedra-data/', import.meta.url);
const load = (id) => JSON.parse(fs.readFileSync(new URL(`geom/${id}.json`, DATA), 'utf8'));
const { entries } = JSON.parse(fs.readFileSync(new URL('catalog.json', DATA), 'utf8'));
const build = (code, time = 0) => { const p = { ...parseDSL(code), time }; return buildPolyhedronMesh(load(p.base), p); };
const laid = (id) => { const p = load(id); return layOn(p, faceTowards(p, lowestFace(p))); };
const heights = (vertices) => vertices.map((v) => v[1]);

/** Every side of every face is met once, the other way round, by another face; the volume is positive. */
function assertClosed({ vertices, faces }, where) {
  const sides = new Set(faces.flatMap(({ indices: f }) => f.map((a, i) => `${a}_${f[(i + 1) % f.length]}`)));
  assert.equal(sides.size, faces.reduce((n, f) => n + f.indices.length, 0), `${where}: a side is used twice`);
  assert.ok([...sides].every((s) => sides.has(s.split('_').reverse().join('_'))), `${where}: open`);
  let volume = 0;
  for (const { indices: f } of faces) for (let i = 1; i < f.length - 1; i++) {
    const [a, b, c] = [f[0], f[i], f[i + 1]].map((k) => vertices[k]);
    volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  assert.ok(volume > 0, `${where}: inside out`);
}

test('63.1 The net of every convex polyhedron of the catalogue is flat, held by its sides, and does not cover itself', () => {
  for (const e of Object.values(entries).filter((x) => x.convex && x.faceCount <= 1000)) {
    const poly = laid(e.id);
    const plan = planNet(poly);
    assert.equal(plan.covered, 0, e.id);
    assert.equal(new Set(plan.order).size, poly.faces.length, e.id);
    const open = netMoves(poly, plan, 1);
    // every face but the root hangs by a whole side, never by a corner, and that side stays joined once flat
    plan.parents.forEach((parent, i) => {
      const shared = parent < 0 ? [] : poly.faces[i].filter((vi) => poly.faces[parent].includes(vi));
      assert.equal(shared.length, i === poly.root ? 0 : 2, `${e.id}: the face ${i}`);
      for (const vi of shared) {
        const [p, q] = [i, parent].map((f) => movePoint(open[f], poly.vertices[vi]));
        assert.ok(Math.hypot(...p.map((x, k) => x - q[k])) < 1e-4, `${e.id}: the face ${i} comes off`);
      }
    });
    const y = heights(poly.faces.flatMap((f, i) => f.map((vi) => movePoint(open[i], poly.vertices[vi]))));
    assert.ok(Math.max(...y) - Math.min(...y) < 1e-5, `${e.id}: not flat`);
  }
});

test('63.2 The faces stay rigid and joined by their hinges all the way', () => {
  const poly = laid('TruncatedIcosahedron');
  const plan = planNet(poly);
  for (const k of [0, 0.3, 1]) {
    const moves = netMoves(poly, plan, k);
    plan.parents.forEach((parent, i) => {
      const shared = parent < 0 ? [] : poly.faces[i].filter((vi) => poly.faces[parent].includes(vi));
      assert.equal(shared.length, parent < 0 ? 0 : 2);
      for (const vi of shared) movePoint(moves[i], poly.vertices[vi]).forEach((x, a) => assert.ok(Math.abs(x - movePoint(moves[parent], poly.vertices[vi])[a]) < 1e-5));
      const [p, q] = [poly.vertices[poly.faces[i][0]], poly.vertices[poly.faces[i][2]]];
      const [p2, q2] = [p, q].map((v) => movePoint(moves[i], v));
      assert.ok(Math.abs(Math.hypot(...p.map((x, a) => x - q[a])) - Math.hypot(...p2.map((x, a) => x - q2[a]))) < 1e-9);
    });
  }
});

test('63.3 Each face of the body becomes a closed plate, whatever its operations', () => {
  const rules = ['color(#ffffff)', 'inset(0.2) hollow(0.2, depth: 0.2)', 'hollow(0.3, depth: 0.1) open()', 'inset(0.3) open()', 'extrude(0.2, scale: 0.6, twist: 20) pyramid(0.2)'];
  for (const id of ['Cube', 'Dodecahedron', 'TruncatedIcosahedron', 'ElongatedPentagonalPyramid']) {
    for (const rule of rules) for (const k of [0.01, 0.5, 1]) {
      const mesh = build(`POLYHEDRA::base = ${id}\nPOLYHEDRA::unfold = ${k}\nface(*) { ${rule} }`);
      assert.equal(mesh.faces.length, 0);
      assert.equal(mesh.solids.length, load(id).faces.length);
      mesh.solids.forEach((s) => assertClosed(s, `${id}, ${rule}, ${k}`));
    }
  }
});

test('63.4 The decoration follows: as many pieces, cuts included, and the net can be printed', async () => {
  const code = (k) => `POLYHEDRA::base = Cuboctahedron
${k === null ? '' : `POLYHEDRA::unfold = ${k}`}
face(4) { inset(0.2) begin(subtract) extrude(-0.1, scale: 0.4) }
face(3) { frame(0.3, thickness: 0.06) }
edges { tube(0.02) }
vertices { sphere(0.05) }`;
  const closed = build(code(null));
  for (const k of [0.4, 1]) {
    const open = build(code(k));
    assert.equal(open.edgeSolids.length, closed.edgeSolids.length);
    assert.equal(open.vertexSolids.length, closed.vertexSolids.length);
    const cut = await resolveCuts(open);
    assert.ok(!cut.cutFailed);
    const verdict = await analyzePrintability(cut, parseDSL(code(k)), { diameterMM: 80 });
    assert.ok(verdict.watertight, `${k}: ${verdict.reason}`);
    assert.equal(verdict.crossingTriangles, 0);
  }
  // flat: every ball at the same height, astride the net
  const balls = build(code(1)).vertexSolids.map((s) => heights(s.vertices).reduce((a, b) => a + b) / s.vertices.length);
  assert.ok(Math.max(...balls) - Math.min(...balls) < 1e-6);
});

test('63.5 The directive: read, written back, animated, refused with a translated message', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nPOLYHEDRA::unfold = ease_in_out(0, 1)\nface(*) { color(#ff0000) }');
  assert.ok(programUsesTime(program));
  assert.match(serializeProgramToDSL(program), /^POLYHEDRA::unfold = ease_in_out\(0, 1\)$/m);
  assert.deepEqual(parseDSL(serializeProgramToDSL(program)).unfold, program.unfold);
  for (const bad of ['2', 'x', '']) {
    assert.throws(() => parseDSL(`POLYHEDRA::unfold = ${bad}`), (e) => translateUI(e.message, 'en') !== e.message, bad);
  }
  const row = settingGroups(parseDSL('POLYHEDRA::base = Cube\nPOLYHEDRA::unfold = 0.5'), null).flatMap((g) => g.rows).find((r) => r.path[0] === 'unfold');
  assert.ok(settingName(row));
  assert.match(serializeProgramToDSL(animateSetting(parseDSL('POLYHEDRA::base = Cube\nPOLYHEDRA::unfold = 0.5'), row)), /unfold = ease_in_out\(0, 1\)/);
});

test('63.6 It opens on its lowest face, kept level, and the model lies on its table without its socle unfolding', async () => {
  const code = 'POLYHEDRA::base = Dodecahedron\nPOLYHEDRA::unfold = t\nface(*) { inset(0.2) }\nsocle { color(#334155) }\ntable { color(#ffffff) }';
  const program = parseDSL(code);
  const base = load('Dodecahedron');
  const top = workingPolyhedron(base, program);
  const low = Math.min(...heights(top.vertices));
  assert.equal(heights(top.vertices).filter((y) => Math.abs(y - low) < 1e-5).length, 5);
  const hold = await supportHold(base, program);
  for (const time of [0, 0.5, 1]) {
    const at = { ...program, time };
    const pose = await supportPose(buildPolyhedronMesh(base, at), at, hold);
    assert.ok(Math.abs(Math.abs(pose.quaternion.w) - 1) < 1e-9, 'not turned over');
    assert.ok(pose.socle.faces.length > 0, 'the socle stays one closed plate');
  }
  assert.ok(netRadius(top) > 2);
});

test('63.7 The sample of a rule is shown as on the closed polyhedron', () => {
  const sample = (line) => buildRepresentativeSample(load('Cube'), parseDSL(`POLYHEDRA::base = Cube\n${line}\nface(*) { inset(0.2) }`), { kind: 'face', ruleKey: 'face:*', sides: '*' });
  assert.equal(sample('POLYHEDRA::unfold = 1').meshData.faces.length, sample('').meshData.faces.length);
});

test('63.8 With an animated morph or stretch, one net serves all along: no jump, and no face over another', () => {
  for (const [base, change] of [['LsnubCube', 'morph = dual, t'], ['Cube', 'morph = dual, t'], ['Cube', 'morph = Dodecahedron, t'], ['Dodecahedron', 'scale = 1, ease_in_out(0.3, 2), 1']]) {
    const program = parseDSL(`POLYHEDRA::base = ${base}\nPOLYHEDRA::${change}\nPOLYHEDRA::unfold = t\nface(*) { color(#ffffff) }`);
    const target = morphTargetName(program);
    const poly = withMorphTarget(load(base), target && load(target));
    assert.equal(planNet(Array.from({ length: 9 }, (_, i) => workingPolyhedron(poly, { ...program, time: i / 8 }))).covered, 0, change);
    let before = null;
    for (let i = 0; i <= 100; i++) {
      const { baseVertices, baseFaces } = buildPolyhedronMesh(poly, { ...program, time: i / 100 });
      const middles = baseFaces.map((f) => [0, 1, 2].map((k) => f.reduce((s, vi) => s + baseVertices[vi][k], 0) / f.length));
      if (before) {
        assert.equal(middles.length, before.length);
        middles.forEach((m, j) => assert.ok(Math.hypot(...m.map((x, k) => x - before[j][k])) < 0.15, `${base}, ${change}: the face ${j} jumps at ${i / 100}`));
      }
      before = middles;
    }
  }
});

test('63.9 On a table or a socle, the face that it opens on does not slide, whichever way the film goes', async () => {
  for (const id of ['8TruncatedTriakisOctahedron2', 'Dodecahedron', 'Cube']) {
    for (const amount of ['t', '1 - t']) for (const support of ['table', 'socle']) {
      const program = parseDSL(`POLYHEDRA::base = ${id}\nPOLYHEDRA::unfold = ${amount}\nface(*) { color(#ffffff) }\n${support} { color(#ffffff) }`);
      const base = load(id);
      const { root } = planNet(workingPolyhedron(base, program));
      const hold = await supportHold(base, program);
      let before = null;
      for (const time of [0, 0.3, 0.7, 1]) {
        const at = { ...program, time };
        const mesh = buildPolyhedronMesh(base, at);
        const { quaternion, position } = await supportPose(mesh, at, hold);
        const points = mesh.baseFaces[root].map((vi) => position.clone().fromArray(mesh.baseVertices[vi]).applyQuaternion(quaternion).add(position));
        before ??= points;
        points.forEach((p, i) => assert.ok(Math.hypot(p.x - before[i].x, p.z - before[i].z) < 1e-6, `${id}, ${amount}, ${support}: it slides at ${time}`));
      }
      // the closed polyhedron stands on the middle of the table
      assert.ok(Math.hypot(hold.position.x, hold.position.z) < 1e-3, id);
    }
  }
});
