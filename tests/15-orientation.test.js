import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { analyzeRuleActivity, buildPolyhedronMesh, buildRepresentativeSample, summarizePolyhedron } from '../src/polyEngine.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { standPolyhedron, zoneMatches } from '../src/orientation.js';
import { findRuleBlocks, isProgramReplaced, isWholeProgram, joinRules, splitRules } from '../src/ruleReserve.js';
import { loadPoly, assertMeshDataValid } from './helpers.js';

const parse = (base, code) => parseDSL(`POLYHEDRA::base = ${base}\n${code}`);
const build = (base, code) => buildPolyhedronMesh(loadPoly(base), parse(base, code));
const ys = (solid) => solid.vertices.map((v) => v[1]);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

// ---------- Selectors ----------

test('15.1 Selectors: parse and serialize up / down / side, with or without an angle', () => {
  const code = `face(up) {
  color(#ffffff)
}
face(4, down) {
  color(#000000)
}
edges(up: 45) {
  tube(radius: 0.02)
}
edges(3, 4, len: 1, side) {
  tube(radius: 0.02)
}
vertices(down) {
  sphere(radius: 0.03)
}
vertices(all, up) {
  sphere(radius: 0.03)
}`;
  const p = parse('Cube', code);
  assert.deepEqual(p.faceRules.map((r) => [r.sides, r.zone]), [['*', 'up'], [4, 'down']]);
  assert.equal(p.edgeRules[0].zoneAngle, 45);
  assert.equal(p.edgeRules[1].zone, 'side');
  assert.equal(p.vertexRules[1].scope, 'all');
  const text = serializeProgramToDSL(p);
  for (const s of ['face(up) {', 'face(4, down) {', 'edges(up: 45) {', 'edges(3, 4, len: 1, side) {', 'vertices(down) {', 'vertices(all, up) {']) {
    assert.ok(text.includes(s), s);
  }
  assert.equal(serializeProgramToDSL(parseDSL(text)), text);
});

test('15.2 Selectors: mistakes are reported', () => {
  for (const s of ['face(foo)', 'face()', 'face(4, 5)', 'edges(up, down)', 'edges(up: 120)', 'vertices(haut)']) {
    assert.throws(() => parse('Cube', `${s} {\n color(#fff)\n}`), /Sélecteur/, s);
  }
  assert.throws(() => parse('Cube', 'POLYHEDRA::stand = head'), /stand/);
});

test('15.3 The three zones share out the elements, whatever the polyhedron', () => {
  for (let a = 0; a <= 180; a += 1) {
    const rad = (a * Math.PI) / 180;
    const n = [Math.sin(rad), Math.cos(rad), 0];
    const hits = ['up', 'down', 'side'].filter((zone) => zoneMatches(n, { zone }));
    assert.ok(hits.length === 1 || a === 80 || a === 100, `${a}° → ${hits}`);
  }
  for (const base of ['Cube', 'LsnubCube', 'TruncatedIcosahedron']) {
    const all = build(base, 'POLYHEDRA::stand = face\nedges {\n tube(radius: 0.01)\n}').edgeSolids.length;
    const parts = ['up', 'down', 'side'].map((z) => build(base, `POLYHEDRA::stand = face\nedges(${z}) {\n tube(radius: 0.01)\n}`).edgeSolids.length);
    assert.equal(parts.reduce((x, y) => x + y), all, `${base}: ${parts}`);
    assert.ok(parts[0] > 0 && parts[1] > 0);
  }
  assert.equal(build('Cube', 'POLYHEDRA::stand = face\nedges(side) {\n tube(radius: 0.01)\n}').edgeSolids.length, 4);
});

test('15.4 Cascade: an oriented rule replaces the others; face(4, up) wins over face(up) and face(4)', () => {
  const m = build('Cuboctahedron', `POLYHEDRA::stand = face
face(*) {
  color(#111111)
}
face(4) {
  color(#222222)
}
face(up) {
  color(#333333)
}
face(4, up) {
  color(#444444)
}`);
  const colours = {};
  for (const f of m.faces) {
    const n = mean(f.indices.map((i) => m.vertices[i][1]));
    (colours[f.color] ||= []).push(n);
  }
  assert.deepEqual(Object.keys(colours).sort(), ['#111111', '#222222', '#333333', '#444444']);
  for (const c of ['#333333', '#444444']) assert.ok(colours[c].every((y) => y > 0), c);
  assert.ok(m.faces.some((f) => f.ruleKey === 'face:4:up'));

  const tubes = build('Cube', 'edges(4, 4) {\n tube(radius: 0.01, color: #aaaaaa)\n}\nedges(up) {\n tube(radius: 0.01, color: #bbbbbb)\n}').edgeSolids;
  assert.ok(tubes.some((s) => s.faces[0].color === '#bbbbbb' && mean(ys(s)) > 0));
  assert.equal(tubes.length, 12);
});

// ---------- POLYHEDRA::stand ----------

test('15.5 stand: rests flat on a face, an edge or a vertex, without distortion', () => {
  const touching = (p) => {
    const low = Math.min(...p.vertices.map((v) => v[1]));
    return p.vertices.filter((v) => v[1] < low + 1e-6).length;
  };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (const base of ['Cube', 'Octahedron', 'LsnubCube', 'Dodecahedron', 'TruncatedIcosahedron']) {
    const p = loadPoly(base);
    const onFace = standPolyhedron(p, 'face');
    assert.ok(touching(onFace) >= 3, base);
    assert.equal(touching(standPolyhedron(p, 'edge')), 2, base);
    assert.equal(touching(standPolyhedron(p, 'vertex')), 1, base);
    for (const [i, j] of [[0, 1], [1, 2], [0, 3]]) {
      assert.ok(Math.abs(dist(p.vertices[i], p.vertices[j]) - dist(onFace.vertices[i], onFace.vertices[j])) < 1e-9);
    }
  }
  // the snub cube is most stable on a square
  assert.equal(touching(standPolyhedron(loadPoly('LsnubCube'), 'face')), 4);
  assert.match(serializeProgramToDSL(parse('Cube', 'POLYHEDRA::stand = edge')), /POLYHEDRA::stand = edge/);
});

// ---------- Direction, outset, spikes ----------

test('15.6 direction: vertex spikes hang straight down, snow sits above its edge', () => {
  const m = build('LsnubCube', 'POLYHEDRA::stand = face\nvertices(down) {\n pyramid(radius: 0.03, height: 0.1, direction: down)\n}');
  assert.ok(m.vertexSolids.length > 0);
  for (const s of m.vertexSolids) {
    const low = s.vertices.reduce((a, b) => (b[1] < a[1] ? b : a));
    const top = s.vertices.filter((v) => v[1] > low[1] + 0.05);
    assert.ok(Math.abs(low[0] - mean(top.map((v) => v[0]))) < 1e-6 && Math.abs(low[2] - mean(top.map((v) => v[2]))) < 1e-6);
  }
  const plain = build('Cube', 'edges(up) {\n tube(radius: 0.02)\n}').edgeSolids;
  const snow = build('Cube', 'edges(up) {\n tube(radius: 0.02, outset: 0.05, direction: up)\n}').edgeSolids;
  plain.forEach((s, i) => assert.ok(Math.abs(mean(ys(snow[i])) - mean(ys(s)) - 0.05) < 1e-9));
});

test('15.7 spikes: count, irregularity, seed, and never below the ground', () => {
  const code = (o) => `POLYHEDRA::stand = face\nPOLYHEDRA::seed = 3\nedges(down) {\n spikes(count: 3, radius: 0.02, height: 0.3, direction: down${o})\n}`;
  const m = build('LsnubCube', code(''));
  assert.ok(m.edgeSolids.length > 10);
  const ground = Math.min(...m.baseVertices.map((v) => v[1]));
  for (const s of m.edgeSolids) assert.ok(Math.min(...ys(s)) >= ground - 1e-9);
  assertMeshDataValid(m);
  assert.deepEqual(build('LsnubCube', code('')).edgeSolids[5].vertices, m.edgeSolids[5].vertices, 'same seed, same spikes');

  const heights = (o) => new Set(build('Cube', `edges(up) {\n spikes(count: 2, height: 0.3, direction: up${o})\n}`).edgeSolids.map((s) => Math.round((Math.max(...ys(s)) - Math.min(...ys(s))) * 1e6)));
  assert.equal(heights(', vary: 0').size, 1);
  assert.ok(heights(', vary: 1').size > 1);

  const text = serializeProgramToDSL(parse('Cube', 'edges {\n spikes(count: 2, radius: 0.02, height: 0.1, vary: 0.2, sides: 8, outset: 0.01, direction: down, color: #abcdef)\n}'));
  assert.match(text, /spikes\(count: 2, radius: 0.02, height: 0.1, vary: 0.2, sides: 8, color: #abcdef, outset: 0.01, direction: down\)/);
  assert.equal(serializeProgramToDSL(parseDSL(text)), text);
});

test('15.8 A winter model is one printable piece', async () => {
  const code = `POLYHEDRA::stand = face
edges {
  tube(radius: 0.03)
}
edges(up) {
  tube(radius: 0.03)
  tube(radius: 0.04, outset: 0.03, direction: up)
}
edges(down) {
  tube(radius: 0.03)
  spikes(count: 3, radius: 0.04, height: 0.3, direction: down)
}
face(*) {
  color(#aaccee)
}`;
  const r = await analyzePrintability(build('Cuboctahedron', code), parse('Cuboctahedron', code));
  assert.ok(r.printable, r.reason);
});

// ---------- Around the language ----------

test('15.9 Reserve: oriented rules have their own key, and survive a split / join', () => {
  const code = 'POLYHEDRA::base = Cube\n\nface(4) {\n  color(#fff)\n}\n\nface(4, up) {\n  color(#eee)\n}\n\nface(6, up) {\n  color(#ddd)\n}\n';
  assert.deepEqual(findRuleBlocks(code).map((b) => b.key), ['face:4', 'face:4:up', 'face:6:up']);
  const { inactiveKeys } = analyzeRuleActivity(parseDSL(code), summarizePolyhedron(loadPoly('Cube')));
  assert.deepEqual([...inactiveKeys], ['face:6:up']);
  const { main, reserve } = splitRules(code, inactiveKeys);
  assert.ok(!main.includes('face(6, up)') && reserve.includes('face(6, up)'));
  assert.equal(parseDSL(joinRules(main, reserve)).faceRules.length, 3);
});

test('15.10 Design sub-view: an oriented rule still gets its sample', () => {
  const poly = loadPoly('LsnubCube');
  const p = parse('LsnubCube', 'POLYHEDRA::stand = face\nface(3) {\n color(#111111)\n}\nface(3, down) {\n color(#222222)\n}\nedges(down) {\n spikes(count: 3, direction: down)\n}\nvertices(down) {\n sphere(radius: 0.03)\n}');
  const face = buildRepresentativeSample(poly, p, { kind: 'face', ruleKey: 'face:3:down', sides: 3 });
  assert.ok(face.meshData.faces.length > 0 && face.meshData.faces.every((f) => f.color === '#222222'));
  assert.ok(buildRepresentativeSample(poly, p, { kind: 'face', ruleKey: 'face:3', sides: 3 }).meshData.faces.every((f) => f.color === '#111111'));
  assert.ok(buildRepresentativeSample(poly, p, { kind: 'edge', ruleKey: 'edge:0', ruleIdx: 0 }).meshData.edgeSolids.length > 0);
  assert.ok(buildRepresentativeSample(poly, p, { kind: 'vertex', ruleKey: 'vertex:0', ruleIdx: 0 }).meshData.vertexSolids.length > 0);
});

test('15.11 spread: oriented faces are neighbours of their own rule', () => {
  const m = build('Octahedron', 'POLYHEDRA::stand = vertex\nface(up) {\n color(spread(#aa0000, #00aa00))\n}\nface(*) {\n color(#333333)\n}');
  const count = {};
  for (const f of m.faces) count[f.color] = (count[f.color] || 0) + 1;
  assert.deepEqual(count, { '#aa0000': 2, '#00aa00': 2, '#333333': 4 });
});

test('15.12 Reserve: telling a replaced program from an ordinary edit', () => {
  const old = 'POLYHEDRA::base = Cube\n\nface(4) {\n  color(#fff)\n}\n\nedges {\n  tube(radius: 0.02)\n}\n';
  const other = 'POLYHEDRA::base = Octahedron\nface(3) {\n  color(#000)\n}\n';
  assert.equal(isProgramReplaced(old, other), true);
  assert.equal(isProgramReplaced(`# title\n${old}`, `# title\n${other}`), true);
  assert.equal(isProgramReplaced(old, ' \n'), true);
  for (const edit of [
    old.replace('Cube', 'Octahedron'),
    old.replace(/face[\s\S]*?\}/, ''),
    old.slice(0, old.indexOf('face')),
    old + other.slice(other.indexOf('face')),
  ]) assert.equal(isProgramReplaced(old, edit), false, edit);
  assert.equal(isProgramReplaced('POLYHEDRA::base = Cube\n', 'POLYHEDRA::base = Cub\n'), false);
  assert.equal(isWholeProgram(other), true);
  assert.equal(isWholeProgram('POLYHEDRA::base = Cube'), false);
  assert.equal(isWholeProgram('face(3) {\n}'), false);
});
