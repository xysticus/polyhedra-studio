import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { analyzeRuleActivity, buildPolyhedronMesh, summarizeProgram, workingPolyhedron } from '../src/polyEngine.js';
import { isConvex, morphTargetName, prepareMorph, withMorphTarget } from '../src/morph.js';
import { meanEdge } from '../src/lengths.js';
import { programUsesTime } from '../src/timeExpr.js';
import { animateSetting, settingGroups } from '../src/timeTrack.js';
import { supportHold, supportPose } from '../src/support.js';
import { nextStep } from '../src/sliderControl.js';
import { computePolygonNormal } from '../src/mccooey.js';
import { translateUI } from '../src/i18n-ui.js';

const DATA = new URL('../public/polyhedra-data/', import.meta.url);
const load = (id) => JSON.parse(fs.readFileSync(new URL(`geom/${id}.json`, DATA), 'utf8'));
const baseOf = (program) => { const to = morphTargetName(program); return withMorphTarget(load(program.base), to && load(to)); };
const at = (code, time = 0) => workingPolyhedron(baseOf(parseDSL(code)), { ...parseDSL(code), time });
const kinds = (poly) => poly.faces.map((f) => f.length).sort((a, b) => a - b).join('');

/** Closed, convex (hence flat faces), one piece without a hole, and as large as a polyhedron of the catalogue. */
function assertSound(poly, where) {
  const sides = new Set(poly.faces.flatMap((f) => f.map((a, i) => `${a}_${f[(i + 1) % f.length]}`)));
  const count = poly.faces.reduce((n, f) => n + f.length, 0);
  assert.equal(sides.size, count, `${where}: a side is used twice`);
  assert.ok([...sides].every((s) => sides.has(s.split('_').reverse().join('_'))), `${where}: open`);
  assert.equal(poly.vertices.length - count / 2 + poly.faces.length, 2, `${where}: Euler`);
  assert.ok(isConvex(poly), `${where}: not convex`);
  assert.ok(Math.abs(Math.max(...poly.vertices.map((v) => Math.hypot(...v))) - 1) < 1e-6, `${where}: size`);
}

test('62.1 Truncation: the cube goes to the octahedron through the cuboctahedron', () => {
  const way = prepareMorph(load('Cube'), load('Octahedron'));
  assert.deepEqual([0, 0.25, 0.5, 0.75, 1].map((k) => kinds(way(k))), ['444444', '33333333888888', '33333333444444', '44444466666666', '33333333']);
  for (const id of ['Tetrahedron', 'Dodecahedron', 'TruncatedIcosahedron', 'RhombicDodecahedron']) {
    const toDual = prepareMorph(load(id), null, 'truncate');
    for (const k of [0.001, 0.3, 0.5, 0.7, 0.999]) assertSound(toDual(k), `${id} ${k}`);
  }
});

test('62.2 Blend: any two convex polyhedra, with the same faces all the way', () => {
  for (const [a, b] of [['Cube', 'Dodecahedron'], ['Icosahedron', 'Cube'], ['TruncatedIcosidodecahedron', 'Tetrahedron']]) {
    const way = prepareMorph(load(a), load(b));
    const faces = [0.001, 0.3, 0.5, 0.999].map((k) => { assertSound(way(k), `${a} → ${b} ${k}`); return kinds(way(k)); });
    assert.equal(new Set(faces).size, 1);
    assert.equal(kinds(way(0)), kinds(load(a)));
    assert.equal(kinds(way(1)), kinds(load(b)));
  }
});

test('62.3 Blend: closed for pairs taken across the whole catalogue', () => {
  const { entries } = JSON.parse(fs.readFileSync(new URL('catalog.json', DATA), 'utf8'));
  for (const e of Object.values(entries)) if (e.vertexCount <= 130) assert.equal(Boolean(e.convex), isConvex(load(e.id)), e.id);
  const convex = Object.values(entries).filter((e) => e.convex && e.vertexCount <= 130).map((e) => load(e.id));
  convex.forEach((a, i) => {
    const b = convex[(i * 37 + 11) % convex.length];
    assertSound(prepareMorph(a, b)(0.4), `${a.name} → ${b.name}`);
  });
});

test('62.4 The shape moves without a jump, and so does the unit e', () => {
  for (const [a, b] of [['Cube', null], ['Cube', 'Dodecahedron']]) {
    const way = prepareMorph(load(a), b && load(b));
    const reach = (k) => way(k).vertices;
    const far = (p, q) => Math.max(...p.map((v) => Math.min(...q.map((w) => Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2])))));
    for (const k of [0, 0.5, 1]) {
      for (const near of [k - 2e-4, k + 2e-4].filter((x) => x >= 0 && x <= 1)) {
        assert.ok(far(reach(k), reach(near)) < 2e-3 && far(reach(near), reach(k)) < 2e-3, `${a} ${k} ${near}`);
        assert.ok(Math.abs(way(k).edgeUnit - way(near).edgeUnit) < 1e-3);
      }
    }
    for (const k of [0, 1]) assert.ok(Math.abs(way(k).edgeUnit - meanEdge(way(k).vertices, way(k).faces)) < 1e-9);
  }
});

test('62.5 The directive: read, written back, animated, refused with a translated message', () => {
  const code = 'POLYHEDRA::base = Cube\nPOLYHEDRA::morph = Octahedron, ease_in_out(0, 1), mode: blend\nface(*) { color(#ff0000) }';
  const program = parseDSL(code);
  assert.equal(morphTargetName(program), 'Octahedron');
  assert.ok(programUsesTime(program));
  assert.match(serializeProgramToDSL(program), /^POLYHEDRA::morph = Octahedron, ease_in_out\(0, 1\), mode: blend$/m);
  assert.deepEqual(parseDSL(serializeProgramToDSL(program)).morph, program.morph);
  assert.deepEqual(parseDSL('POLYHEDRA::morph = Dual').morph, { to: 'dual', amount: 0.5 });
  assert.equal(morphTargetName(parseDSL('POLYHEDRA::morph = dual, 0.2')), null);
  for (const bad of ['Octahedron, 2', 'Octahedron, x', ', 0.5', 'Octahedron, 0.5, 3', 'Octahedron, 0.5, mode: magic']) {
    assert.throws(() => parseDSL(`POLYHEDRA::morph = ${bad}`), (e) => translateUI(e.message, 'en') !== e.message, bad);
  }
  assert.throws(() => at('POLYHEDRA::base = GreatDodecahedron\nPOLYHEDRA::morph = Cube, 0.5'), /convexe/);
  assert.throws(() => at('POLYHEDRA::base = Cube\nPOLYHEDRA::morph = Dodecahedron, 0.5, mode: truncate'), /mode: blend/);

  const fixed = parseDSL('POLYHEDRA::base = Cube\nPOLYHEDRA::morph = dual, 0.5');
  const row = settingGroups(fixed, null).flatMap((g) => g.rows).find((r) => r.path.join('.') === 'morph.amount');
  assert.match(serializeProgramToDSL(animateSetting(fixed, row)), /morph = dual, ease_in_out\(0, 1\)/);
});

test('62.6 With dual, stand and scale: it goes from the dual, keeps its turn, then is stretched', () => {
  const code = 'POLYHEDRA::base = Octahedron\nPOLYHEDRA::dual = true\nPOLYHEDRA::morph = dual, t\nPOLYHEDRA::stand = vertex\nPOLYHEDRA::scale = 1, 2, 1';
  assert.equal(kinds(at(code, 0)), '444444');
  assert.equal(kinds(at(code, 1)), '33333333');
  const low = (poly) => Math.min(...poly.vertices.map((v) => v[1]));
  assert.ok(Math.abs(low(at(code, 0)) + 2) < 1e-6);
  assert.ok(Math.abs(low(at(code, 0)) - low(at(code, 0.001))) < 0.01, 'the turn of the start is kept');
});

test('62.7 A face being born carries no needle: its lengths grow with it', () => {
  const ops = (height) => `POLYHEDRA::base = Cube\nPOLYHEDRA::morph = Octahedron, 0.02\nface(3) { extrude(height: ${height}, scale: 1) }\nface(*) { color(#ff0000) }`;
  for (const height of ['0.5e', '0.5']) {
    const program = parseDSL(ops(height));
    const { vertices } = buildPolyhedronMesh(baseOf(program), program);
    assert.ok(Math.max(...vertices.map((v) => Math.hypot(...v))) < 1.06, height);
  }
  // without a morph, nothing changes
  const still = parseDSL('POLYHEDRA::base = TruncatedCube\nface(3) { extrude(height: 0.5, scale: 1) }\nface(*) { color(#ff0000) }');
  assert.ok(Math.max(...buildPolyhedronMesh(load('TruncatedCube'), still).vertices.map((v) => Math.hypot(...v))) > 1.3);
});

test('62.8 A rule that counts at one moment of the morph is not put in reserve', () => {
  const rules = 'face(3) { color(#ff0000) }\nface(4) { color(#00ff00) }\nface(6) { color(#0000ff) }\nface(8) { color(#ffff00) }\nface(5) { color(#ffffff) }';
  const inactive = (amount) => {
    const program = parseDSL(`POLYHEDRA::base = Cube\nPOLYHEDRA::morph = Octahedron, ${amount}\n${rules}`);
    return [...analyzeRuleActivity(program, summarizeProgram(baseOf(program), program)).inactiveKeys].sort();
  };
  // the truncated squares are still face(4), the truncated triangles face(3)
  assert.deepEqual(inactive('t'), ['face:5', 'face:6', 'face:8']);
  assert.deepEqual(inactive('0'), ['face:3', 'face:5', 'face:6', 'face:8']);
});

test('62.9 The socle and the table stay themselves while the model morphs on them', async () => {
  const program = { ...parseDSL('POLYHEDRA::base = Cube\nPOLYHEDRA::morph = dual, t\nface(*) { color(#ff0000) }\nsocle { extrude(height: 0.1a) }\ntable { color(#c8995f) }'), time: 0.4 };
  const base = baseOf(program);
  const hold = await supportHold(base, program);
  const pose = await supportPose(buildPolyhedronMesh(base, program), program, hold);
  assert.ok(pose.socle && pose.table);
});

test('62.10 The arrows of a number field go to the next whole step, within its limits', () => {
  const scale = { min: 0.05, max: 20, step: 0.1 };
  assert.deepEqual([nextStep(1, 1, scale), nextStep(1, -1, scale), nextStep(1.03, 1, scale), nextStep(1.03, -1, scale)], [1.1, 0.9, 1.1, 1]);
  assert.deepEqual([nextStep(0.1, -1, scale), nextStep(0.05, 1, scale), nextStep(1, 1, scale, 10)], [0.05, 0.1, 2]);
  assert.equal(nextStep(80, 1, { min: 5, max: 500, step: 5 }), 85);
});

test('62.11 A face keeps its rule and its draws all along, the first and the last image included', () => {
  const rules = [3, 4, 5, 6].map((n) => `face(${n}) { color(pick(#${n}00000, #0${n}0000, #00${n}000)) }`).join('\n');
  for (const [base, to] of [['TruncatedIcosahedron', 'dual'], ['Cube', 'Dodecahedron'], ['Cube', 'Octahedron, t, mode: blend']]) {
    const program = parseDSL(`POLYHEDRA::base = ${base}\nPOLYHEDRA::morph = ${to.includes(',') ? to : `${to}, t`}\n${rules}`);
    const looks = (time) => {
      const { baseFaces, baseVertices, faces } = buildPolyhedronMesh(baseOf(program), { ...program, time });
      return baseFaces.map((f, i) => ({ normal: computePolygonNormal(baseVertices, f), look: `${faces[i].ruleKey} ${faces[i].color}` }));
    };
    const way = looks(0.3);
    for (const time of [0, 0.001, 0.499, 0.501, 0.999, 1]) {
      for (const { normal, look } of looks(time)) {
        const same = way.find((w) => w.normal.reduce((d, x, i) => d + x * normal[i], 0) > 1 - 1e-6);
        assert.equal(look, same?.look, `${base} → ${to}, ${time}`);
      }
    }
  }
});
