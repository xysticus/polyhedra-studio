import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { analyzeRuleActivity, buildPolyhedronMesh, buildRepresentativeSample, summarizePolyhedron } from '../src/polyEngine.js';
import { findRuleBlocks, joinRules, splitRules } from '../src/ruleReserve.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { loadPoly } from './helpers.js';

const build = (code, id) => buildPolyhedronMesh(loadPoly(id), parseDSL(`POLYHEDRA::base = ${id}\n${code}`));
/** Number of elements that got each rule. */
const tally = (parts) => {
  const out = {};
  for (const p of parts) out[p.ruleKey] = (out[p.ruleKey] || 0) + 1;
  return out;
};
const COLORS = (w = '') => `face(3) { color(#ff0000) frame(thickness: 0.1) }\nface(3${w}) { color(#00ff00) frame(thickness: 0.1) }`;

test('20.1 Each face gets one of the rules, never both', () => {
  const m = build(`POLYHEDRA::seed = 5\n${COLORS()}`, 'Icosahedron');
  assert.equal(m.solids.length, 20);
  const t = tally(m.solids);
  assert.deepEqual(Object.keys(t).sort(), ['face:3', 'face:3#2']);
  for (const s of m.solids) assert.equal(s.faces[0].color, s.ruleKey === 'face:3' ? '#ff0000' : '#00ff00');
});

test('20.2 The draw depends on the seed, not on the parameters', () => {
  const keys = (code) => build(code, 'Icosahedron').solids.map((s) => s.ruleKey).join();
  const a = keys(`POLYHEDRA::seed = 5\n${COLORS()}`);
  assert.equal(keys(`POLYHEDRA::seed = 5\n${COLORS().replaceAll('0.1', '0.2')}`), a);
  assert.notEqual(keys(`POLYHEDRA::seed = 6\n${COLORS()}`), a);
});

test('20.3 Weights', () => {
  let second = 0;
  let total = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const t = tally(build(`POLYHEDRA::seed = ${seed}\n${COLORS(', weight: 3')}`, 'Icosahedron').solids);
    second += t['face:3#2'] || 0;
    total += 20;
  }
  assert.ok(Math.abs(second / total - 0.75) < 0.04, `${second / total}`);
  const none = tally(build(`POLYHEDRA::seed = 1\n${COLORS(', weight: 0')}`, 'Icosahedron').solids);
  assert.deepEqual(none, { 'face:3': 20 });
  for (const w of ['-1', 'lourd']) assert.throws(() => parseDSL(`face(3, weight: ${w}) {}`), /poids/, w);
});

test('20.4 Edges and vertices too', () => {
  const m = build('POLYHEDRA::seed = 2\nedges { tube(radius: 0.02) }\nedges(weight: 2) { prism(radius: 0.03) }\nvertices { sphere(radius: 0.05) }\nvertices { none() }', 'Icosahedron');
  assert.equal(m.edgeSolids.length, 30);
  assert.deepEqual(Object.keys(tally(m.edgeSolids)).sort(), ['edge:0', 'edge:1']);
  assert.ok(m.vertexSolids.length > 0 && m.vertexSolids.length < 12);
});

test('20.5 Different selectors are not variants', () => {
  const m = build('POLYHEDRA::seed = 2\nface(4) { frame(thickness: 0.1) }\nface(4, up) { frame(thickness: 0.2) }\nface(4, up) { hide() }', 'Cube');
  const t = tally(m.solids);
  assert.equal(t['face:4'], 5); // all but the top, which gets one of the two "up" rules
});

test('20.6 An empty rule leaves the face bare; hide() opens it', () => {
  const bare = build('POLYHEDRA::seed = 3\nface(3) { pyramid(0.2) }\nface(3) {}', 'Icosahedron');
  assert.equal(bare.isOpen, false);
  const caps = bare.faces.length;
  assert.ok(caps > 20 && caps < 60, `${caps}`);
  assert.equal(build('POLYHEDRA::seed = 3\nface(3) { pyramid(0.2) }\nface(3) { hide() }', 'Icosahedron').isOpen, true);
});

test('20.7 Lossless round-trip of the weights', () => {
  const code = 'face(4, weight: 3) {}\nface(up, weight: 0.5) {}\nface(4) {}\nedges(weight: 2) {}\nedges(5, 6, weight: 2) {}\nvertices(3, weight: 4) {}\nvertices(all, weight: 2) {}';
  const ast = parseDSL(code);
  const again = parseDSL(serializeProgramToDSL(ast));
  for (const k of ['faceRules', 'edgeRules', 'vertexRules']) assert.deepEqual(again[k], ast[k], k);
  assert.deepEqual(ast.faceRules.map((r) => r.weight), [3, 0.5, undefined]);
});

test('20.8 The reserve keeps all the variants, in order', () => {
  const code = 'POLYHEDRA::base = Cube\n\nface(3) {\n  color(#111111)\n}\n\nface(4) {\n  color(#222222)\n}\n\nface(3, weight: 2) {\n  color(#333333)\n}\n';
  assert.deepEqual(findRuleBlocks(code).map((b) => b.key), ['face:3', 'face:4', 'face:3#2']);
  const { inactiveKeys } = analyzeRuleActivity(parseDSL(code), summarizePolyhedron(loadPoly('Cube')));
  assert.deepEqual([...inactiveKeys], ['face:3', 'face:3#2']);
  const { main, reserve } = splitRules(code, inactiveKeys);
  assert.equal(findRuleBlocks(main).length, 1);
  assert.deepEqual(parseDSL(joinRules(main, reserve)).faceRules.filter((r) => r.sides === 3).map((r) => r.weight), [undefined, 2]);
});

test('20.9 The tuning window shows the variant it was asked for', () => {
  const program = parseDSL('face(3) { pyramid(0.2) }\nface(3) { frame(thickness: 0.1) }');
  const sample = (ruleKey) => buildRepresentativeSample(loadPoly('Icosahedron'), program, { kind: 'face', ruleKey, sides: 3 }).meshData.solids.length;
  assert.equal(sample('face:3'), 0);
  assert.equal(sample('face:3#2'), 1);
});

test('20.10 A random mix is printable', async () => {
  const program = parseDSL('POLYHEDRA::base = Cuboctahedron\nPOLYHEDRA::seed = 4\nface(*) { extrude(height: 0.2e, scale: 0.8) }\nface(*) { pyramid(0.8a) }\nface(*) {}');
  const r = await analyzePrintability(buildPolyhedronMesh(loadPoly('Cuboctahedron'), program), program);
  assert.ok(r.printable, r.reason);
});
