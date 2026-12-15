import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { autoFraming, cameraAtTime, cameraFromFraming, extentOfPoints, framingFromCamera, heldFraming, isRolled } from '../src/cameraFraming.js';
import { cameraUsesTime, modelUsesTime, programAtTime, programUsesTime } from '../src/timeExpr.js';

const close = (a, b, eps = 1e-6) => a.every((x, i) => Math.abs(x - b[i]) < eps);

test('42.1 CAMERA::target and CAMERA::roll are read and written back', () => {
  const program = parseDSL(
    'POLYHEDRA::base = Cube\nCAMERA::azimuth = 36.4\nCAMERA::target = 0.06, 0.19, -0.12\nCAMERA::roll = -20.3\nface(4) { color(#ff0000) }'
  );
  assert.deepEqual(program.camera, { azimuth: 36.4, target: [0.06, 0.19, -0.12], roll: -20.3 });
  const lines = serializeProgramToDSL(program).split('\n').filter((l) => l.startsWith('CAMERA::'));
  assert.deepEqual(lines, ['CAMERA::azimuth = 36.4', 'CAMERA::target = 0.06, 0.19, -0.12', 'CAMERA::roll = -20.3']);
  assert.equal(parseDSL('CAMERA::roll = 400').camera.roll, 180);
  for (const bad of ['1, 2', '1, 2, x', '1, 2, 3, 4']) {
    assert.throws(() => parseDSL(`CAMERA::target = ${bad}`), /CAMERA::target invalide/);
  }
});

test('42.2 framing → camera: upright without roll, around the target, leaning to the right with a positive roll', () => {
  const upright = cameraFromFraming({ azimuth: 0, elevation: 0, distance: 4, target: [1, 2, 3] });
  assert.ok(close(upright.position, [1, 2, 7]));
  assert.ok(close(upright.up, [0, 1, 0]));
  assert.equal(isRolled(upright.up), false);
  // from above too: without roll, the view does not need free rotation
  assert.equal(isRolled(cameraFromFraming({ azimuth: 35, elevation: 28 }).up), false);
  assert.equal(isRolled(cameraFromFraming({ azimuth: 35, elevation: 28, roll: 10 }).up), true);
  // looking down -Z, the right is +X: a camera leaning right has its up turned toward +X
  const leaning = cameraFromFraming({ azimuth: 0, elevation: 0, distance: 4, roll: 90 });
  assert.ok(close(leaning.up, [1, 0, 0]), String(leaning.up));
  assert.equal(isRolled(leaning.up), true);
});

test('42.3 camera → framing → camera gives the same view back, tilt included', () => {
  const cam = { position: [2.744, 2.65, 3.5165], target: [0.0629, 0.1892, -0.1211], up: [-0.392, 0.9194, 0.033] };
  const framing = framingFromCamera(cam);
  assert.ok(framing.roll < -5, `a leaning camera has a roll: ${framing.roll}`);
  const back = cameraFromFraming(framing);
  assert.ok(close(back.position, cam.position, 2e-3), String(back.position));
  // three.js keeps an up that need not be square to the line of sight: compare what the camera makes of it
  const forward = cam.target.map((t, i) => t - cam.position[i]);
  const fl = Math.hypot(...forward);
  const square = (u) => {
    const d = u.reduce((sum, x, i) => sum + (x * forward[i]) / fl, 0);
    const p = u.map((x, i) => x - (d * forward[i]) / fl);
    const l = Math.hypot(...p);
    return p.map((x) => x / l);
  };
  assert.ok(close(square(back.up), square(cam.up), 2e-3));
});

test('42.4 CAMERA::target = auto: read and written back, made plain from the middle and the size of the model', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nCAMERA::azimuth = 20\nCAMERA::target = auto\nface(4) { color(#ff0000) }');
  assert.equal(program.camera.target, 'auto');
  assert.ok(serializeProgramToDSL(program).includes('CAMERA::target = auto'));
  assert.throws(() => parseDSL('CAMERA::target = automatic'), /x, y, z ou auto/);

  // a box from (1, 0, 0) to (3, 2, 0): its middle, and the farthest corner from it
  const corners = [[1, 0, 0], [3, 0, 0], [1, 2, 0], [3, 2, 0]];
  const extent = extentOfPoints((visit) => corners.forEach((c) => visit(...c)));
  assert.ok(close(extent.centre, [2, 1, 0]));
  assert.ok(Math.abs(extent.radius - Math.SQRT2) < 1e-9);
  assert.equal(extentOfPoints(() => {}), null);

  const framed = autoFraming({ azimuth: 20, target: 'auto' }, extent, { fov: 60 });
  assert.deepEqual(framed.target, [2, 1, 0]);
  assert.equal(framed.azimuth, 20);
  // the sphere of radius √2 fits in a field of 60°, with a margin: sin(30°) = 0.5
  assert.ok(Math.abs(framed.distance - 1.1 * Math.SQRT2 * 2) < 1e-3, `${framed.distance}`);
  // a tall picture is narrower than high: the camera stands farther
  assert.ok(autoFraming({ target: 'auto' }, extent, { fov: 60, aspect: 0.5 }).distance > framed.distance);
  // a distance given stays; any other framing is left as it is
  assert.equal(autoFraming({ target: 'auto', distance: 7 }, extent).distance, 7);
  const fixed = { target: [1, 2, 3] };
  assert.equal(autoFraming(fixed, extent), fixed);
  // with nothing built, the target is dropped: the origin
  assert.deepEqual(cameraFromFraming(autoFraming({ target: 'auto' }, null)).target, [0, 0, 0]);
});

test('42.5 A camera that moves: expressions of t in CAMERA::*, read, written back and given their values', () => {
  const lines = [
    'CAMERA::azimuth = 35 + 360 * t',
    'CAMERA::elevation = ease_in_out(10, 40)',
    'CAMERA::distance = linear(6, 3)',
    'CAMERA::target = 0, ease_in_out(0, 0.5, 0.2, 0.8), -0.1',
    'CAMERA::roll = wave(-10, 10)',
    'CAMERA::fov = linear(60, 30)',
  ];
  const program = parseDSL(`POLYHEDRA::base = Cube\n${lines.join('\n')}\nface(4) { color(#ff0000) }`);
  assert.deepEqual(serializeProgramToDSL(program).split('\n').filter((l) => l.startsWith('CAMERA::')), lines);
  assert.deepEqual(cameraAtTime(program.camera, 0), { azimuth: 35, elevation: 10, distance: 6, target: [0, 0, -0.1], roll: -10, fov: 60 });
  assert.deepEqual(cameraAtTime(program.camera, 0.5), { azimuth: 215, elevation: 25, distance: 4.5, target: [0, 0.25, -0.1], roll: 10, fov: 45 });
  assert.equal(programAtTime(program, 1).camera.azimuth, 395);

  // the model itself stays: only the camera is to be placed again for each image
  assert.deepEqual([programUsesTime(program), cameraUsesTime(program), modelUsesTime(program)], [true, true, false]);
  assert.equal(modelUsesTime(parseDSL('ANIM::hue = 360')), true);
  assert.equal(cameraUsesTime(parseDSL('CAMERA::azimuth = 35')), false);
});

test('42.6 A moving camera: kept within the limits, and wrong values pointed out', () => {
  const { camera } = parseDSL('CAMERA::elevation = 200 * t\nCAMERA::distance = 1 - 2 * t\nCAMERA::fov = 200 * t');
  assert.deepEqual(cameraAtTime(camera, 1), { elevation: 85, distance: 0.2, fov: 120 });
  assert.deepEqual(cameraAtTime(undefined, 0.5), {});
  for (const bad of ['0.2e * t', 'linear(#ff0000, #0000ff)', 'rand(1, 2) * t']) {
    assert.throws(() => parseDSL(`CAMERA::azimuth = ${bad}`), /CAMERA::azimuth invalide/, bad);
    assert.throws(() => parseDSL(`CAMERA::target = 0, ${bad}, 0`), /CAMERA::target invalide/, bad);
  }
  assert.throws(() => parseDSL('CAMERA::azimuth = 35 + * t'), /Expression de temps invalide/);
});

test('42.7 CAMERA::target = auto under a moving camera stays where it was measured', () => {
  const held = autoFraming({ target: 'auto' }, { centre: [1, 2, 3], radius: 1 });
  const framed = heldFraming({ azimuth: 90, target: 'auto' }, held);
  assert.deepEqual(framed, { azimuth: 90, target: [1, 2, 3], distance: held.distance });
  assert.equal(heldFraming({ target: 'auto', distance: 5 }, held).distance, 5);
  const fixed = { target: [0, 0, 0] };
  assert.equal(heldFraming(fixed, held), fixed);
});
