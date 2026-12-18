import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { supportHold, supportPose } from '../src/support.js';
import { loadPoly } from './helpers.js';

const setUp = async (code) => {
  const program = parseDSL(code);
  const mesh = buildPolyhedronMesh(loadPoly(program.base), program);
  return { program, mesh, pose: await supportPose(mesh, program) };
};
const cube = (rest) => `POLYHEDRA::base = Cube\nface(4) { color(#2f6bd6) }\n${rest}`;
const points = (m) => [m, ...m.solids].flatMap((s) => s.vertices);
const height = (m) => Math.max(...points(m).map((v) => v[1]));
const posedBottom = ({ mesh, pose }) => Math.min(...mesh.vertices.map((v) => new THREE.Vector3(...v).applyQuaternion(pose.quaternion).y + pose.position.y));

test('59.1 POLYHEDRA::stand is kept: a cube on its tip, on an edge or on a face stays so', async () => {
  for (const [stand, count] of [['vertex', 1], ['edge', 2], ['face', 4]]) {
    const { pose } = await setUp(cube(`POLYHEDRA::stand = ${stand}\ntable {}`));
    assert.deepEqual(pose.quaternion.toArray(), [0, 0, 0, 1]);
    assert.equal(pose.contact.length, count);
    assert.equal(pose.socle, null);
  }
  // without it, the most stable side
  const tetra = await setUp('POLYHEDRA::base = Tetrahedron\nface(3) { color(#2f6bd6) }\ntable {}');
  assert.equal(tetra.pose.contact.length, 3);
  assert.ok(Math.abs(posedBottom(tetra)) < 1e-6);
});

test('59.2 Every outline carries the whole support of the model, and size widens it', async () => {
  for (const outline of ['round', 'square', 'hexagon', 'octagon', 'face', '3', '5']) {
    const { pose } = await setUp(cube(`socle(${outline}) {}`));
    const rim = pose.socle.vertices.map(([x, , z]) => [x, z]);
    for (const [x, z] of pose.contact) {
      const reach = Math.hypot(x, z);
      assert.ok(Math.max(...rim.map((p) => (p[0] * x + p[1] * z) / reach)) > reach, outline);
    }
    const wide = await setUp(cube(`socle(${outline}, size: 2) {}`));
    const width = (p) => Math.max(...p.socle.vertices.map((v) => Math.hypot(v[0], v[2])));
    assert.ok(Math.abs(width(wide.pose) / width(pose) - 2) < 1e-6, outline);
  }
  // the square lies along the sides of the cube; a tip still gets a fair plate
  const square = await setUp(cube('socle(square) {}'));
  const [p, q] = square.pose.contact;
  const [a, b] = square.pose.socle.vertices;
  assert.ok(Math.abs((q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[2] - a[2])) < 1e-6 || Math.abs((q[0] - p[0]) * (b[2] - a[2]) - (q[1] - p[1]) * (b[0] - a[0])) < 1e-6);
  const tip = await setUp(cube('POLYHEDRA::stand = vertex\nsocle {}'));
  assert.ok(Math.abs(Math.max(...tip.pose.socle.vertices.map((v) => Math.hypot(v[0], v[2]))) - 0.45) < 1e-2);
});

test('59.3 The model rests on the top of the socle, and a tip goes down into a hollow', async () => {
  const flat = await setUp(cube('socle(round) { extrude(height: 0.3a) }'));
  assert.ok(Math.abs(posedBottom(flat) - (height(flat.pose.socle) - 0.025 * flat.pose.maxRadius)) < 1e-6);
  const on = (ops) => setUp(cube(`POLYHEDRA::stand = vertex\nsocle(round) { extrude(height: 0.6a) ${ops} }`));
  const tip = await on('');
  const cradle = await on('inset(0.3) extrude(height: -0.3a)');
  assert.ok(posedBottom(cradle) < posedBottom(tip) - 0.05);
  assert.ok(posedBottom(cradle) > 0);
});

test('59.4 The operations of the faces work on the socle, closed and in one piece with the model', async () => {
  const socles = [
    'socle(square, height: 0.02) { color(#111111) material(satin) extrude(height: 0.28a, scale: 0.8) }',
    'socle(round) { color(#f1efe9) extrude(height: 0.12a, bevel: 0.05a, bevelSteps: 8) }',
    'socle(round) { inset(0.12) extrude(height: 0.1a) inset(0.15) extrude(height: 0.1a) }',
    'socle(round) { inset(0.2) extrude(height: 0.9a) extrude(height: 0.08a, scale: 1.25) extrude(height: 0.06a) }',
    'socle(face) { pied() }\nshape pied { twist(height: 0.3a, angle: 20, steps: 4) }',
    'socle(6) { corners(radius: 0.06) }',
    'socle(square, size: 1.4) { extrude(height: 0.2a) engrave(motif: star, mode: carve, depth: 0.05) }',
  ];
  for (const code of socles) {
    const { program, mesh, pose } = await setUp(cube(code));
    const facts = await analyzePrintability(mesh, program, { diameterMM: 80, poseData: pose });
    assert.ok(facts.closed && facts.componentCount === 1, `${code}: ${facts.reason}`);
  }
});

test('59.5 A hidden block counts for nothing, and a model without a visible face has no pose', async () => {
  assert.equal((await setUp(cube('socle { hide() }'))).pose, null);
  const { pose } = await setUp(cube('socle { hide() }\ntable {}'));
  assert.equal(pose.socle, null);
  assert.ok(pose.table.radius > 5);
  assert.equal((await setUp('POLYHEDRA::base = Cube\ntable {}')).pose, null);
});

test('59.6 Over an animation the model keeps its side and its socle its size, while the height follows', async () => {
  const program = parseDSL(cube('table {}\nedges { tube(radius: 0.02) }\nsocle { extrude(height: ease_in_out(0.05, 0.4)) }\nvertices { sphere(radius: ease_in_out(0.02, 0.3)) }'));
  const poly = loadPoly('Cube');
  const hold = await supportHold(poly, program);
  const at = async (time) => {
    const p = { ...program, time };
    return supportPose(buildPolyhedronMesh(poly, p), p, hold);
  };
  const [first, last] = [await at(0), await at(1)];
  assert.deepEqual(first.quaternion.toArray(), last.quaternion.toArray());
  const width = (m) => Math.max(...m.vertices.map((v) => Math.hypot(v[0], v[2])));
  assert.ok(Math.abs(width(first.socle) - width(last.socle)) < 1e-9);
  assert.equal(first.table.radius, last.table.radius);
  assert.ok(height(last.socle) > height(first.socle) + 0.2);
  assert.equal(await supportHold(poly, parseDSL(cube('table {}'))), null);
});

test('59.7 The socle stays as at the last moment: neither ANIM::hue nor a model that grows changes it', async () => {
  const program = parseDSL(cube('ANIM::hue = linear(0, 180)\nsocle { color(#c0392b) }\nvertices { sphere(radius: ease_in_out(0.02, 0.3)) }'));
  const poly = loadPoly('Cube');
  const hold = await supportHold(poly, program);
  const at = async (time) => {
    const p = { ...program, time };
    return supportPose(buildPolyhedronMesh(poly, p), p, hold);
  };
  const [first, middle] = [await at(0), await at(0.5)];
  assert.equal(first.socle, middle.socle);
  assert.ok(middle.socle.faces.every((f) => f.color.toLowerCase() === '#c0392b'), 'the hue of the socle does not turn');
  // a socle whose own code follows t is rebuilt at each moment
  const own = parseDSL(cube('socle { extrude(height: ease_in_out(0.05, 0.4)) }\nvertices { sphere(radius: ease_in_out(0.02, 0.3)) }'));
  const ownHold = await supportHold(poly, own);
  const pose = async (time) => supportPose(buildPolyhedronMesh(poly, { ...own, time }), { ...own, time }, ownHold);
  assert.notEqual((await pose(0)).socle, (await pose(1)).socle);
});
