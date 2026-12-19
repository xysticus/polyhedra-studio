import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { PLACE_TABLES, placeName, placeOf, placePage, PLACES, stageFor } from '../src/backgrounds.js';
import { buildGLBExportScene } from '../src/exporters.js';
import { parseDSL } from '../src/dsl.js';
import { UI_TEXTS } from '../src/i18n-ui.js';
import { programRules } from '../src/inspector.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { lightDirections, sunOf, withoutSun } from '../src/placeShadow.js';
import { developPanorama, placeGain } from '../src/polyhaven.js';
import { computeGeometrySignature } from '../src/poseSolver.js';
import { supportPose } from '../src/support.js';
import { buildTableMesh } from '../src/tableMesh.js';
import { modelUsesTime, programUsesTime } from '../src/timeExpr.js';
import { placeAtTime, studioAtTime, studioUsesTime } from '../src/studio.js';
import { settingGroups } from '../src/timeTrack.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { loadPoly, ROOT_DIR } from './helpers.js';

const CUBE = 'POLYHEDRA::base = Cube\n';
const placeLines = (program) => serializeProgramToDSL(program).split('\n').filter((l) => /^\s*place\(/.test(l)).map((l) => l.trim());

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

test('64.2 studio { place(…) } is read and written back, and refused when it makes no sense', () => {
  const program = parseDSL(`${CUBE}studio {\n  place(Meadow, turn: 90 * t, light: 1.5, blur: 3)  # sunny\n}\n`);
  assert.deepEqual(placeLines(program), ['place(meadow, turn: 90 * t, light: 1.5, blur: 1)']);
  assert.deepEqual(parseDSL(serializeProgramToDSL(program)).background, program.background);
  assert.deepEqual(placeLines(parseDSL(CUBE)), []);
  assert.throws(() => parseDSL(`${CUBE}studio { place(moon) }`), /Lieu inconnu : "moon".*meadow, chapel/);
  assert.throws(() => parseDSL(`${CUBE}studio { place(constructor) }`), /Lieu inconnu/);
  assert.throws(() => parseDSL(`${CUBE}studio { place(snow, blur: lots) }`), /place\(…\) : blur invalide/);
  assert.throws(() => parseDSL(`${CUBE}studio { place(snow, colour: 3) }`), /place\(…\) : réglage inconnu « colour »/);
  assert.throws(() => parseDSL(`${CUBE}studio { place(snow) place(cave) }`), /un seul place/);
});

test('64.2b The old BACKGROUND::* lines: still read, written as studio { place(…) }', () => {
  const program = parseDSL(`${CUBE}BACKGROUND::place = Meadow  # sunny\nBACKGROUND::turn = 90 * t\nBACKGROUND::light = 1.5\nBACKGROUND::blur = 3\n`);
  assert.deepEqual(placeLines(program), ['place(meadow, turn: 90 * t, light: 1.5, blur: 1)']);
  assert.throws(() => parseDSL(`${CUBE}BACKGROUND::blur = lots`), /BACKGROUND::blur/);
  assert.throws(() => parseDSL(`${CUBE}BACKGROUND::colour = 3`), /BACKGROUND::colour/);
});

test('64.3 A place puts the lamps out, except one that the code sets; without a place nothing changes', () => {
  const at = (code, t = 0) => studioAtTime(parseDSL(CUBE + code), t);
  const on = (stage) => Object.values(stage.lights).map((l) => l.on);
  assert.deepEqual([on(at('')), at('').place], [[true, true, true], null]);
  assert.deepEqual(at('studio { place(cave) }').place, { place: 'cave', turn: 0, light: 1, blur: 0 });
  assert.deepEqual(on(at('studio { place(cave) }')), [false, false, false]);
  assert.deepEqual(on(at('studio {\n  light(key, azimuth: 20)\n  place(cave)\n}')), [true, false, false]);
  const moving = 'studio { place(snow, turn: 90 * t, blur: linear(0, 2)) }\n';
  assert.deepEqual(at(moving, 1).place, { place: 'snow', turn: 90, light: 1, blur: 1 });
});

test('64.4 A place that turns is an animation, but not one of the model', () => {
  const still = parseDSL(`${CUBE}studio { place(snow) }`);
  const moving = parseDSL(`${CUBE}studio { place(snow, turn: 90 * t) }`);
  assert.deepEqual([still, moving].map(programUsesTime), [false, true]);
  assert.deepEqual([still, moving].map(studioUsesTime), [false, true]);
  assert.equal(modelUsesTime(moving), false);
  assert.equal(computeGeometrySignature(still), computeGeometrySignature(parseDSL(CUBE)));
  assert.equal(placeAtTime(moving.background, 0.5).turn, 45);
  // its settings have tracks, once there is a place
  const ids = (program) => settingGroups(program)[0].rows.filter((r) => r.path[0] === 'background').map((r) => [r.path[1], r.animated]);
  assert.deepEqual(ids(moving), [['turn', true], ['light', false], ['blur', false]]);
  assert.deepEqual(ids(parseDSL(CUBE)), []);
});

test('64.5 The table of a place is a closed round table, all its sides facing out', async () => {
  const program = parseDSL(`${CUBE}studio { place(chapel) }\nface(4) { color(#ff0000) }\ntable { color(#c8995f) }`);
  const { table, maxRadius } = await supportPose(buildPolyhedronMesh(loadPoly('Cube'), program), program);
  assert.ok(Math.abs(table.radius - PLACE_TABLES.round.radius * maxRadius) < 1e-9);
  assert.ok(table.foot > table.thickness);
  const geometry = buildTableMesh({ ...table, foot: 0 }).geometry;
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

test('64.6 The GLB tells Blender which place and which studio it was in', () => {
  const sceneOf = (code) => buildGLBExportScene(new THREE.Group(), { stage: studioAtTime(parseDSL(CUBE + code), 0) }).exportScene;
  assert.equal(sceneOf('studio { place(chapel) }').userData.hedraStage.place.place, 'chapel');
  assert.equal(sceneOf('studio(bright)').userData.hedraStage.reflections, 1);
  assert.deepEqual(buildGLBExportScene(new THREE.Group()).exportScene.userData, {});
});

/** A panorama of one light everywhere, with a bright spot: RGBA half floats, its top first. */
function panorama(spot) {
  const [width, height] = [64, 32];
  const data = new Uint16Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const light = spot && i === spot.at ? spot.light : 1;
    data.set([light, light, light, 1].map(THREE.DataUtils.toHalfFloat), 4 * i);
  }
  return { data, width, height };
}

test('64.7 The sun of a place: found where it is, taken out of the image; none under a sky that is bright everywhere', () => {
  assert.equal(sunOf(panorama()), null);
  // row 8 of 32: 45° up (its middle 42°); column 48 of 64: a quarter turn, along +z
  const image = panorama({ at: 8 * 64 + 48, light: 5000 });
  const sun = sunOf(image);
  assert.ok(sun.direction.distanceTo(new THREE.Vector3(-0.036, 0.672, 0.74)) < 0.02, sun.direction.toArray().join());
  assert.ok(sun.spread < 0.01);
  const texture = new THREE.DataTexture(image.data, image.width, image.height, THREE.RGBAFormat, THREE.HalfFloatType);
  assert.equal(sunOf(withoutSun(texture).image), null);
  assert.ok(sunOf(texture.image), 'the image itself is left as it was');
});

test('64.8 The light of the floor: from everywhere under an even sky, mostly from the sun in the sun', () => {
  const sums = (list) => [0, 1, 2].map((k) => list.reduce((s, d) => s + d.weight[k], 0));
  const even = lightDirections(panorama());
  const middle = even.reduce((v, { direction, weight }) => v.addScaledVector(direction, weight[0]), new THREE.Vector3());
  assert.ok(even.length > 100 && Math.hypot(middle.x, middle.z) < 0.12 && Math.abs(middle.y - 2 / 3) < 0.02, middle.toArray().join());
  const sunny = panorama({ at: 8 * 64 + 48, light: 5000 });
  const strongest = (list) => Math.max(...list.map((d) => d.weight[0]));
  assert.ok(strongest(lightDirections(sunny)) > 0.8);
  assert.ok(strongest(lightDirections(sunny, { sunless: true })) < 0.05);
  for (const list of [even, lightDirections(sunny)]) for (const s of sums(list)) assert.ok(Math.abs(s - 1) < 1e-9);
});

test('64.9 Blender gives a ground to a socle without a table, in a place only', () => {
  const stage = studioAtTime(parseDSL(`${CUBE}studio { place(snow) }`), 0);
  assert.equal(stageFor(stage, { mode: 'resting', table: null }).place.ground, true);
  for (const pose of [null, { mode: 'hanging' }, { mode: 'resting', table: {} }]) assert.equal(stageFor(stage, pose).place.ground, undefined);
  assert.equal(stageFor(studioAtTime(parseDSL(CUBE), 0), { mode: 'resting' }).place, null);
});

test('64.10 Places in the designer: a picture and a translated name each, selected and animated like a rule', () => {
  for (const [id, { name }] of Object.entries(PLACES)) {
    assert.ok(fs.existsSync(`public/backgrounds/thumbs/${id}.webp`), id);
    assert.ok(UI_TEXTS.has(name), name);
  }
  const program = parseDSL('POLYHEDRA::base = Cube\nstudio { place(cave) }\nface(*) { color(#ffffff) }');
  assert.deepEqual(programRules(program).map((e) => e.key), ['face:*', 'studio', 'place', 'camera']);
  assert.deepEqual(programRules(parseDSL('POLYHEDRA::base = Cube\nBACKGROUND::turn = 40')).map((e) => e.key), ['studio', 'camera']);
  const [group, ...others] = settingGroups(program, { key: 'place' });
  assert.equal(others.length, 0);
  assert.deepEqual(group.rows.map((r) => r.id), ['background.turn', 'background.light', 'background.blur']);
});

test('64.11 An address of Poly Haven is a place, written back as the address of its page', () => {
  const page = 'https://polyhaven.com/a/venice_sunset';
  for (const text of [page, `${page}/`, `${page}?x=1`, 'polyhaven.com/a/venice_sunset', 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/venice_sunset_4k.hdr']) assert.equal(placeOf(text), page, text);
  for (const text of ['https://example.org/a/x', 'https://polyhaven.com/hdris', 'https://polyhaven.com/a/../x', 'https://polyhaven.com.example.org/a/x']) assert.equal(placeOf(text), null, text);
  const program = parseDSL(`${CUBE}studio {\n  place(${page}, turn: 30) // a sunset\n}\n`);
  assert.deepEqual(program.background, { place: page, turn: 30 });
  assert.deepEqual(placeLines(program), [`place(${page}, turn: 30)`]);
  assert.equal(placeName(page), 'Venice Sunset');
  assert.equal(placePage('meadow'), 'https://polyhaven.com/a/meadow_2');
});

test('64.12 A panorama made into a place: a usual light is kept, a night is brightened but stays a night', () => {
  assert.equal(placeGain(1), 1);
  const night = 0.1 * placeGain(0.1);
  assert.ok(night > 0.25 && night < 0.7, String(night));
  assert.ok(4 * placeGain(4) < 4);
  const [width, height] = [1024, 512];
  const grey = (v) => {
    const data = new Uint16Array(4 * width * height).fill(THREE.DataUtils.toHalfFloat(v));
    return developPanorama({ data, width, height });
  };
  const place = grey(1);
  assert.deepEqual([place.lightWidth, place.lightHeight, place.seen.length], [512, 256, 4 * width * height]);
  assert.ok(Math.abs(THREE.DataUtils.fromHalfFloat(place.light[0]) - 1) < 0.01);
  // a grey stays grey, and a light of 0.18 comes out of AgX as a middle grey
  const [r, g, b] = grey(0.18 / placeGain(0.18)).seen;
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 2, [r, g, b].join());
  assert.ok(r > 90 && r < 160, String(r));
});

test('64.13 The foot of a round table goes down to the ground, closed, its sides facing out; a wide table has none', async () => {
  const tableOf = async (head) => {
    const program = parseDSL(`${CUBE}studio { place(chapel) }\nface(4) { color(#ff0000) }\n${head} { color(#c8995f) }`);
    return { program, pose: await supportPose(buildPolyhedronMesh(loadPoly('Cube'), program), program) };
  };
  const { program, pose } = await tableOf('table(round)');
  const { table } = pose;
  assert.equal(program.table.shape, undefined);
  const whole = buildTableMesh(table).geometry;
  const top = buildTableMesh({ ...table, foot: 0 }).geometry;
  whole.computeBoundingBox();
  assert.ok(Math.abs(whole.boundingBox.min.y - (table.y - table.foot)) < 1e-6);
  const p = whole.getAttribute('position');
  const n = whole.getAttribute('normal');
  let volume = 0;
  const edges = new Map();
  const name = (v) => v.toArray().map((x) => Math.round(x * 1e4) + 0).join();
  for (let i = top.getAttribute('position').count; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k));
    volume += a.dot(b.clone().cross(c)) / 6;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) edges.set(`${name(u)}>${name(v)}`, 1);
    const facing = b.clone().sub(a).cross(c.clone().sub(a));
    assert.ok(facing.dot(new THREE.Vector3().fromBufferAttribute(n, i)) > 0);
  }
  assert.ok(volume > 0);
  for (const e of edges.keys()) assert.ok(edges.has(e.split('>').reverse().join('>')), e);
  const stage = studioAtTime(program, 0);
  assert.equal(stageFor(stage, pose).place.ground, true);

  const wide = await tableOf('table(wide)');
  assert.equal(wide.pose.table.foot, 0);
  assert.ok(wide.pose.table.radius > 3 * table.radius);
  assert.equal(stageFor(stage, wide.pose).place.ground, undefined);
  assert.match(serializeProgramToDSL(wide.program), /^table\(wide\) \{$/m);
  assert.throws(() => parseDSL('table(long) { color(#ffffff) }'), /long/);
});

test('64.14 table(straight) has a straight edge, as far as asked, across the camera; closed, its sides facing out', async () => {
  const tableOf = async (head, camera = '') => {
    const program = parseDSL(`${CUBE}${camera}studio { place(chapel) }\nface(4) { color(#ff0000) }\n${head} { color(#c8995f) material(default, wood: 0.7, textureAngle: 30) }`);
    const { table, maxRadius } = await supportPose(buildPolyhedronMesh(loadPoly('Cube'), program), program);
    return { program, table, R: maxRadius };
  };
  const { program, table, R } = await tableOf('table(straight, edge: 2.5, turn: 10)', 'camera(azimuth: 50)\n');
  assert.deepEqual([program.table.shape, program.table.edge, program.table.turn], ['straight', 2.5, 10]);
  assert.match(serializeProgramToDSL(program), /^table\(straight, edge: 2\.5, turn: 10\) \{$/m);
  const geometry = buildTableMesh(table).geometry;
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const away = [-Math.sin(Math.PI / 3), -Math.cos(Math.PI / 3)]; // 50 + 10 degrees, away from the camera
  let [far, volume] = [0, 0];
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k));
    for (const v of [a, b, c]) far = Math.max(far, v.x * away[0] + v.z * away[1]);
    volume += a.dot(b.clone().cross(c)) / 6;
    assert.ok(b.sub(a).cross(c.sub(a)).dot(new THREE.Vector3().fromBufferAttribute(n, i)) > -1e-9);
  }
  assert.ok(Math.abs(far - 2.5 * R) < 1e-3 * R, `${far / R}`);
  assert.ok(Math.abs(volume / (24 * 14.5 * R * R * table.thickness) - 1) < 0.01);

  const wide = await tableOf('table(wide, edge: 4)');
  assert.ok(Math.abs(wide.table.radius - 4 * wide.R) < 1e-9);
  assert.throws(() => parseDSL(`${CUBE}table(wide, size: 4) { }`), /size/);
  assert.throws(() => parseDSL(`${CUBE}table(wide, edge: far) { }`), /edge/);
});
