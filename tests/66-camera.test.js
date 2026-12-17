import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { cameraFromFraming, framingFromCamera, isFramed, keptCamera } from '../src/cameraFraming.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { supportHold, supportPose } from '../src/support.js';
import { loadPoly } from './helpers.js';
import { settingGroups } from '../src/timeTrack.js';

const CUBE = 'POLYHEDRA::base = Cube\n';

test('66.1 A kept view is the same one when the code is read again', () => {
  const seen = { position: [3, 2.5, -4], target: [0.3, 0.4, 0], up: [0, 1, 0] };
  const program = parseDSL(`${CUBE}CAMERA::fov = 30`);
  assert.equal(isFramed(program.camera), false, 'the field of view alone does not say where the camera is');
  program.camera = keptCamera(program.camera, framingFromCamera(seen));
  const { camera } = parseDSL(serializeProgramToDSL(program));
  assert.equal(isFramed(camera), true);
  assert.equal(camera.fov, 30);
  const again = cameraFromFraming(camera);
  for (const k of ['position', 'target']) again[k].forEach((x, i) => assert.ok(Math.abs(x - seen[k][i]) < 0.02, `${k} ${again[k]}`));
});

test('66.2 Only what matters is written: no target at the origin, no roll when upright', () => {
  const kept = keptCamera({}, { azimuth: 12.345, elevation: 20, distance: 4.5678, target: [0, 0.001, 0], roll: 0.01 });
  assert.deepEqual(kept, { azimuth: 12.3, elevation: 20, distance: 4.57 });
});

test('66.3 The camera is selected as a rule is, with its own tracks', () => {
  const program = parseDSL(`${CUBE}CAMERA::azimuth = 35 + 360 * t\nCAMERA::distance = 5\nface(4) { color(#ff0000) }`);
  const [group] = settingGroups(program, { key: 'camera', op: null });
  assert.equal(group.kind, 'camera');
  assert.deepEqual(group.rows.map((r) => [r.id, r.animated]), [['camera.azimuth', true], ['camera.distance', false]]);
});

test('66.4 On a table or a socle, the camera is measured from one height while the model unfolds', async () => {
  const poly = loadPoly('Cube');
  for (const support of ['table { color(#c8995f) }', 'socle { color(#333333) }']) {
    const program = parseDSL(`${CUBE}POLYHEDRA::unfold = linear(0, 1)\nface(4) { color(#ff0000) extrude(height: 0.1) }\n${support}`);
    const hold = await supportHold(poly, program);
    const poses = [];
    for (const time of [0, 0.5, 1]) {
      const at = { ...program, time };
      poses.push(await supportPose(buildPolyhedronMesh(poly, at), at, hold));
    }
    assert.ok(Math.abs(poses[0].position.y - poses[2].position.y) > 0.1, 'the centre of the model does come down');
    assert.equal(new Set(poses.map((p) => p.steadyY)).size, 1, support);
    assert.ok(Math.abs(poses[2].steadyY - poses[2].position.y) < 1e-6, support);
  }
});

test('66.5 A flat net lies on its socle, not inside it', async () => {
  const program = { ...parseDSL(`${CUBE}POLYHEDRA::unfold = 1\nface(4) { color(#ff0000) }\nsocle(square) { color(#333333) }`) };
  const pose = await supportPose(buildPolyhedronMesh(loadPoly('Cube'), program), program);
  const top = Math.max(...[pose.socle, ...pose.socle.solids].flatMap((s) => s.vertices.map((v) => v[1])));
  const highest = pose.position.y + (pose.boundsY.max - pose.groundY);
  const height = pose.boundsY.max - pose.boundsY.min;
  assert.ok(highest - top > 0.5 * height, `${highest} ${top} ${height}`);
});
