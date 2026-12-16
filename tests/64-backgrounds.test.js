import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { PLACE_TABLE, PLACES } from '../src/backgrounds.js';
import { buildGLBExportScene } from '../src/exporters.js';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { computeGeometrySignature } from '../src/poseSolver.js';
import { supportPose } from '../src/support.js';
import { buildTableMesh } from '../src/tableMesh.js';
import { backgroundAtTime, modelUsesTime, programUsesTime, stageAtTime, stageUsesTime } from '../src/timeExpr.js';
import { settingGroups } from '../src/timeTrack.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { loadPoly, ROOT_DIR } from './helpers.js';

const CUBE = 'POLYHEDRA::base = Cube\n';
const backgroundLines = (program) => serializeProgramToDSL(program).split('\n').filter((l) => l.startsWith('BACKGROUND'));

test('64.1 Each place has its two images, the second one with a true sun, and its author in the credits', () => {
  const credits = fs.readFileSync(path.join(ROOT_DIR, 'public/credits.js'), 'utf8');
  for (const [id, { title, author, asset }] of Object.entries(PLACES)) {
    const file = (ext) => fs.readFileSync(path.join(ROOT_DIR, 'public/backgrounds', `${id}.${ext}`));
    assert.equal(file('webp').toString('latin1', 8, 12), 'WEBP');
    assert.match(file('hdr').toString('latin1', 0, 80), /^#\?RADIANCE[^]*-Y 256 \+X 512\n/);
    assert.ok(credits.includes(`['${title}', '${asset}', '${author}']`), id);
  }
  // the shared exponent of the brightest pixel of the meadow: its sun
  const hdr = fs.readFileSync(path.join(ROOT_DIR, 'public/backgrounds/meadow.hdr')).subarray(-512 * 256 * 4);
  let top = 0;
  for (let i = 3; i < hdr.length; i += 4) top = Math.max(top, hdr[i]);
  assert.ok(2 ** (top - 128) > 10000);
});

test('64.2 BACKGROUND::* is read and written back, and refused when it makes no sense', () => {
  const program = parseDSL(`${CUBE}BACKGROUND::place = Meadow  # sunny\nBACKGROUND::turn = 90 * t\nBACKGROUND::light = 1.5\nBACKGROUND::blur = 3\n`);
  assert.deepEqual(backgroundLines(program), ['BACKGROUND::place = meadow', 'BACKGROUND::turn = 90 * t', 'BACKGROUND::light = 1.5', 'BACKGROUND::blur = 1']);
  assert.deepEqual(parseDSL(serializeProgramToDSL(program)).background, program.background);
  assert.deepEqual(backgroundLines(parseDSL(CUBE)), []);
  assert.throws(() => parseDSL(`${CUBE}BACKGROUND::place = moon`), /Lieu inconnu : "moon".*meadow, chapel/);
  assert.throws(() => parseDSL(`${CUBE}BACKGROUND::place = constructor`), /Lieu inconnu/);
  assert.throws(() => parseDSL(`${CUBE}BACKGROUND::blur = lots`), /BACKGROUND::blur/);
  assert.throws(() => parseDSL(`${CUBE}BACKGROUND::colour = 3`), /BACKGROUND::colour/);
});

test('64.3 A place puts the lamps out, except one that the code sets; without a place nothing changes', () => {
  const at = (code, t = 0) => stageAtTime(parseDSL(CUBE + code), t);
  assert.deepEqual(at(''), { lights: {}, background: null });
  assert.deepEqual(at('BACKGROUND::turn = 40'), { lights: {}, background: null });
  assert.deepEqual(at('BACKGROUND::place = cave'), {
    lights: { keyIntensity: 0, fillIntensity: 0 }, background: { place: 'cave', turn: 0, light: 1, blur: 0 },
  });
  assert.deepEqual(at('BACKGROUND::place = cave\nLIGHT::key_azimuth = 20').lights, { keyAzimuth: 20, fillIntensity: 0 });
  const moving = 'BACKGROUND::place = snow\nBACKGROUND::turn = 90 * t\nBACKGROUND::blur = linear(0, 2)\n';
  assert.deepEqual(at(moving, 1).background, { place: 'snow', turn: 90, light: 1, blur: 1 });
});

test('64.4 A place that turns is an animation, but not one of the model', () => {
  const still = parseDSL(`${CUBE}BACKGROUND::place = snow`);
  const moving = parseDSL(`${CUBE}BACKGROUND::place = snow\nBACKGROUND::turn = 90 * t`);
  assert.deepEqual([still, moving].map(programUsesTime), [false, true]);
  assert.deepEqual([still, moving].map(stageUsesTime), [false, true]);
  assert.equal(modelUsesTime(moving), false);
  assert.equal(computeGeometrySignature(still), computeGeometrySignature(parseDSL(CUBE)));
  assert.equal(backgroundAtTime(moving.background, 0.5).turn, 45);
  // its settings have tracks, once there is a place
  const ids = (program) => settingGroups(program)[0].rows.filter((r) => r.path[0] === 'background').map((r) => [r.path[1], r.animated]);
  assert.deepEqual(ids(moving), [['turn', true], ['light', false], ['blur', false]]);
  assert.deepEqual(ids(parseDSL(CUBE)), []);
});

test('64.5 The table of a place is a closed round table, all its sides facing out', async () => {
  const program = parseDSL(`${CUBE}BACKGROUND::place = chapel\nface(4) { color(#ff0000) }\ntable { color(#c8995f) }`);
  const { table, maxRadius } = await supportPose(buildPolyhedronMesh(loadPoly('Cube'), program), program);
  assert.ok(Math.abs(table.radius - PLACE_TABLE.radius * maxRadius) < 1e-9);
  const geometry = buildTableMesh(table).geometry;
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  let volume = 0;
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k));
    volume += a.dot(b.clone().cross(c)) / 6;
    const facing = b.sub(a).cross(c.sub(a));
    assert.ok(facing.dot(new THREE.Vector3().fromBufferAttribute(n, i)) > 0);
  }
  const expected = Math.PI * table.radius ** 2 * table.thickness;
  assert.ok(Math.abs(volume / expected - 1) < 0.01, `${volume} / ${expected}`);
});

test('64.6 The GLB tells Blender which place it was in, and says nothing of a plain studio', () => {
  const sceneOf = (code) => buildGLBExportScene(new THREE.Group(), { stage: stageAtTime(parseDSL(CUBE + code), 0) }).exportScene;
  assert.equal(sceneOf('BACKGROUND::place = chapel').userData.hedraStage.background.place, 'chapel');
  assert.deepEqual(sceneOf('').userData, {});
});
