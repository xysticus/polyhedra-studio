import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh, buildRepresentativeSample } from '../src/polyEngine.js';
import { findUnknownMotifs } from '../src/engraveMotifs.js';
import { removeShape, shapeUse } from '../src/shapes.js';
import { computeFaceOpFlow } from '../src/visualEditor.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { loadPoly } from './helpers.js';

const build = (code, id = 'Cuboctahedron') => buildPolyhedronMesh(loadPoly(id), parseDSL(code));
const plain = (m) => JSON.stringify([m.vertices, m.faces, m.solids, m.edgeSolids, m.vertexSolids]);
const BUD = 'inset(0.2)\nextrude(height: 0.2e, scale: 0.7)\npyramid(0.3a)';

test('21.1 A call is the same as its content, wherever the shape is written', () => {
  const direct = plain(build(`face(3) { color(#ff0000) ${BUD} }\nface(4) { color(#00ff00) ${BUD} }`));
  const rules = 'face(3) { color(#ff0000) bud() }\nface(4) { color(#00ff00) Bud() }\n';
  assert.equal(plain(build(`shape bud { ${BUD} }\n${rules}`)), direct);
  assert.equal(plain(build(`${rules}shape bud { ${BUD} }`)), direct);
  assert.equal(plain(build(`${rules}shape bud { inset(0.2)\nend() }\nshape end { extrude(height: 0.2e, scale: 0.7)\npyramid(0.3a) }`)), direct);
});

test('21.2 Edges and vertices', () => {
  const direct = plain(build('edges { tube(radius: 0.1e) }\nvertices { sphere(radius: 0.1) }'));
  assert.equal(plain(build('shape bar { tube(radius: 0.1e) }\nshape ball { sphere(radius: 0.1) }\nedges { bar() }\nvertices { ball() }')), direct);
});

test('21.3 Variants: drawn per element, with the seed and the weights', () => {
  const code = (seed, w) => `POLYHEDRA::seed = ${seed}\nshape x { frame(thickness: 0.1) }\nshape x(weight: ${w}) { pyramid(0.2) }\nface(3) { x() }`;
  const frames = (seed, w) => build(code(seed, w), 'Icosahedron').solids.filter((s) => s.faces.length > 6).length;
  let n = 0;
  for (let seed = 1; seed <= 60; seed++) n += frames(seed, 3);
  assert.ok(Math.abs(n / 1200 - 0.25) < 0.05, `${n / 1200}`);
  assert.equal(frames(1, 0), 20);
  // two calls on the same face are drawn apart
  const twice = build('POLYHEDRA::seed = 3\nshape c { color(#ff0000) }\nshape c { color(#00ff00) }\nface(3) { c()\nframe(thickness: 0.1)\nc()\nframe(thickness: 0.1, outset: 0.3) }', 'Icosahedron');
  assert.ok(Array.from({ length: 20 }, (_, i) => twice.solids[2 * i].faces[0].color === twice.solids[2 * i + 1].faces[0].color).includes(false));
});

test('21.4 hide() in a shape opens the face; a hidden call does nothing', () => {
  const all = build('face(3) { }\nface(4) { }').faces.length;
  assert.equal(build('shape no { hide() }\nface(3) { no() }\nface(4) { }').faces.length, all - 8);
  assert.equal(build('shape no { hide() }\nface(3) { no(hidden: 1) }\nface(4) { }').faces.length, all);
  assert.equal(build('shape no { hide() }\nedges { no()\ntube(0.02) }').edgeSolids.length, 0);
});

test('21.5 Errors', () => {
  const bad = (code, re) => assert.throws(() => parseDSL(code), re, code);
  bad('face(3) { bud() }', /inconnue/);
  bad('shape bud { bud() }', /elle-même/);
  bad('shape a { b() }\nshape b { a() }\nface(3) { a() }', /elle-même/);
  bad('shape bud { inset(0.2) }\nface(3) { bud(0.4) }', /paramètres/);
  bad('shape frame { inset(0.2) }', /mot du langage/);
  bad('shape bar { begin()\ntube(0.1) }\nedges { bar() }', /begin/);
  bad('shape bar { tube(radius: 0.1a) }\nedges { bar() }', /apothème/);
  bad(`shape s0 { inset(0.1) }\n${Array.from({ length: 12 }, (_, i) => `shape s${i + 1} { s${i}() s${i}() }`).join('\n')}`, /trop/);
  bad('shape bud(weight: -1) { }', /poids/);
});

test('21.6 Lossless round-trip', () => {
  const code = 'shape bud { inset(0.2)\nextrude(height: 0.2e)\nbegin(subtract)\npyramid(0.3a) }\nshape bud(weight: 3) { hide() }\nshape bar { color(#ff0000)\ntube(radius: 0.1e)\nspikes(direction: down) }\nshape ball { bar()\nsphere(radius: 0.1)\nextrude(radius: 0.1, direction: up) }\nface(3) { bud()\nbud(hidden: 1) }\nedges { bar() }\nvertices { ball() }';
  const ast = parseDSL(code);
  const again = parseDSL(serializeProgramToDSL(ast));
  for (const k of ['shapes', 'faceRules', 'edgeRules', 'vertexRules']) assert.deepEqual(again[k], ast[k], k);
  assert.equal(serializeProgramToDSL(again), serializeProgramToDSL(ast));
});

test('21.7 What the studio asks of them', () => {
  const p = parseDSL('POLYHEDRA::seed = 1\nshape bud { frame(thickness: 0.1) }\nshape bud { engrave(motif: svg:lost) }\nshape leaf { bud() }\nface(3) { color(#ff0000) leaf() }\nshape bar { tube(0.02) }\nedges { bar() }');
  assert.deepEqual(findUnknownMotifs(p), ['svg:lost']);
  assert.equal(shapeUse(p, 'bud').rule, p.faceRules[0]);
  const sample = (kind, ruleKey) => buildRepresentativeSample(loadPoly('Icosahedron'), p, { shape: true, kind, ruleKey }).meshData;
  assert.equal(sample('face', 'shape:bud').solids[0].faces[0].color, '#ff0000');
  assert.ok(sample('face', 'shape:bud#2').solids.length > 0);
  assert.equal(sample('edge', 'shape:bar').edgeSolids.length, 1);
  assert.deepEqual(computeFaceOpFlow(parseDSL('shape end { pyramid(0.2) }\nface(3) { inset(0.1)\nend()\ninset(0.1)\nend() }').faceRules[0].ops, { shapes: [{ name: 'end', ops: [{ type: 'pyramid' }] }] }).map((f) => f.flow), ['cap', 'state', 'ignored', 'ignored']);

  removeShape(p, p.shapes[0]);
  assert.equal(p.faceRules[0].ops.length, 2); // another variant is left
  removeShape(p, p.shapes[0]);
  assert.equal(p.shapes[0].ops.length, 0); // leaf() called it
  parseDSL(serializeProgramToDSL(p));
});

test('21.8 A model made of shapes is printable', async () => {
  const p = parseDSL(`POLYHEDRA::base = Cuboctahedron\nshape bud { ${BUD} }\nshape bud { }\nshape bar { tube(radius: 0.08e) }\nface(*) { bud() }\nedges { bar() }`);
  const r = await analyzePrintability(buildPolyhedronMesh(loadPoly('Cuboctahedron'), p), p);
  assert.ok(r.printable, r.reason);
});
