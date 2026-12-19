import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import * as THREE from 'three';
import { kelvinToHex, STUDIO_PRESETS, studioAtTime } from '../src/studio.js';
import { BOX_DEFAULTS, boxPlacement, buildBoxGeometry, buildBoxMesh } from '../src/studioBox.js';
import { hasScenery } from '../src/backgrounds.js';

const CUBE = 'POLYHEDRA::base = Cube\nface(4) { color(#e63946) }\n';
const at = (code, t = 0) => studioAtTime(parseDSL(CUBE + code), t);

test('72.1 Without studio(…), the classic studio, and the theme decides the background', () => {
  const stage = at('');
  assert.deepEqual(stage.lights.key, { on: true, intensity: 1 });
  assert.deepEqual([stage.reflections, stage.background, stage.gradient, stage.exposure, stage.written], [0.42, null, null, null, false]);
});

test('72.2 studio(bright): the studio of the construction game, its reflections first', () => {
  const stage = at('studio(bright)');
  assert.equal(stage.reflections, 1);
  assert.deepEqual(stage.lights.key, { on: true, intensity: 1.3, color: kelvinToHex(6000) });
  assert.deepEqual(stage.lights.fill, { on: true, intensity: 1.3, color: '#bae6fd' });
  assert.equal(stage.lights.rim.on, false);
  assert.deepEqual([stage.background, stage.gradient, stage.exposure, stage.written], ['#eef2f7', 'light', 1.05, true]);
  // writing studio(…) fixes the background, even the classic one
  assert.equal(at('studio(classic)').background, STUDIO_PRESETS.classic.background);
});

test('72.3 The block changes the preset: a colour replaces its temperature, a rim light put out is lit again by a setting', () => {
  const stage = at('studio(bright) {\n  light(key, color: #ff0000)\n  light(rim, intensity: 2)\n  ambient(ground: #000000)\n  reflections(0.7)\n  background(#123456)\n}');
  assert.deepEqual(stage.lights.key, { on: true, intensity: 1.3, color: '#ff0000' });
  assert.deepEqual(stage.lights.rim, { on: true, intensity: 2 });
  assert.deepEqual(stage.ambient, { sky: '#f8fafc', ground: '#000000', intensity: 1 });
  assert.deepEqual([stage.reflections, stage.background], [0.7, '#123456']);
  assert.deepEqual(at('studio { light(fill, temperature: 2700) }').lights.fill.color, kelvinToHex(2700));
  assert.equal(at('studio { light(key, off) }').lights.key.on, false);
});

test('72.4 A temperature is the colour of a heated body: orange at 2700 K, white near 6500 K, bluish above', () => {
  const rgb = (k) => [1, 3, 5].map((i) => parseInt(kelvinToHex(k).slice(i, i + 2), 16));
  const [warm, day, sky] = [rgb(2700), rgb(6500), rgb(10000)];
  assert.ok(warm[0] === 255 && warm[2] < 180, kelvinToHex(2700));
  assert.ok(Math.min(...day) > 245, kelvinToHex(6500));
  assert.ok(sky[2] === 255 && sky[0] < 220, kelvinToHex(10000));
});

test('72.5 A lamp stands where its angles or its position say', () => {
  const [x, y, z] = at('studio { light(key, azimuth: 90, elevation: 0) }').lights.key.position;
  assert.ok(Math.abs(x - 8.8) < 1e-9 && Math.abs(y) < 1e-9 && Math.abs(z) < 1e-9);
  assert.deepEqual(at('studio { light(fill, position: [1, 2, 3]) }').lights.fill.position, [1, 2, 3]);
  assert.equal(at('studio { light(key, intensity: 1.5) }').lights.key.position, undefined, 'the renderers keep their own place for it');
});

test('72.6 What studio(…) refuses, and says so', () => {
  const fails = (code, message) => assert.throws(() => parseDSL(CUBE + code), message);
  fails('studio(dark)', /studio inconnu « dark » \(attendu : classic, bright\)/);
  fails('studio { light(top, intensity: 1) }', /lampe inconnue « top »/);
  fails('studio { light(key, color: #fff, temperature: 3000) }', /color remplace temperature/);
  fails('studio { light(key, position: [1, 2, 3], azimuth: 10) }', /position remplace azimuth, elevation et distance/);
  fails('studio { light(key, position: [1, 2, 3], distance: 4) }', /position remplace azimuth, elevation et distance/);
  fails('studio { light(key, off, intensity: 1) }', /une lampe éteinte n’a pas de réglages/);
  fails('studio { light(key, power: 1) }', /réglage inconnu « power »/);
  fails('studio { light(key) light(key, off) }', /light\(key, …\) écrit deux fois/);
  fails('studio { reflections(0.5) reflections(0.6) }', /un seul reflections/);
  fails('studio { background(blue) }', /une couleur #rrggbb/);
  fails('studio { floor(size: 6) }', /« floor\(…\) » inconnu/);
  fails('studio(bright)\nstudio(classic)', /Un seul studio\(…\) par modèle/);
});

test('72.7 studio(…) is written back as it was read, and changes with t', () => {
  const code = [
    'studio(bright) {',
    '  light(key, azimuth: 360 * t, temperature: 5600)',
    '  light(rim, off)',
    '  ambient(sky: #ffffff, ground: #334155, intensity: 0.8)',
    '  reflections(linear(0.42, 1))',
    '  background(#eef2f7)',
    '  place(snow, turn: 90)',
    '}',
  ];
  const program = parseDSL(CUBE + code.join('\n'));
  const written = serializeProgramToDSL(program).split('\n');
  assert.deepEqual(written.slice(written.indexOf('studio(bright) {'), written.indexOf('studio(bright) {') + code.length), code);
  assert.equal(studioAtTime(program, 0.5).reflections, 0.71);
  assert.deepEqual(serializeProgramToDSL(parseDSL(`${CUBE}studio(bright)`)).split('\n').filter((l) => l.startsWith('studio')), ['studio(bright)']);
});

test('72.8 box(…): read, written back, its colour that of the background by default', () => {
  const code = ['studio(bright) {', '  box(color: #d9cfc0, material: satin, size: 8, height: 4, curve: 1.5, turn: -20, walls: 3)', '}'];
  const program = parseDSL(CUBE + code.join('\n'));
  assert.deepEqual(program.studio.box, { color: '#d9cfc0', material: 'satin', size: 8, height: 4, curve: 1.5, turn: -20, walls: 3 });
  const written = serializeProgramToDSL(program).split('\n');
  const start = written.indexOf('studio(bright) {');
  assert.deepEqual(written.slice(start, start + code.length), code);
  assert.ok(hasScenery(program), 'a table in the box takes the shapes of a place');
  // without a colour, the box takes that of the background, which studio(…) fixes
  assert.equal(at('studio { box() background(#123456) }').box.color, '#123456');
  assert.equal(at('studio(bright) { box() }').box.color, STUDIO_PRESETS.bright.background);
  assert.equal(at('studio { reflections(0.5) }').box, null);
  // a number out of bounds is brought back within them
  assert.equal(parseDSL(`${CUBE}studio { box(size: 100) }`).studio.box.size, 40);
});

test('72.9 What box(…) refuses, and says so', () => {
  const fails = (code, message) => assert.throws(() => parseDSL(CUBE + code), message);
  fails('studio { box(6) }', /box\(…\) : « 6 » sans nom/);
  fails('studio { box(walls: 2) }', /walls vaut 1 \(le fond seul\) ou 3/);
  fails('studio { box(size: 4 + 4 * t) }', /box\(…\) : size ne suit pas t/);
  fails('studio { box(color: blue) }', /une couleur #rrggbb/);
  fails('studio { box() place(snow) }', /box\(…\) et place\(…\) s’excluent/);
  fails('studio { box(hidden: 2) }', /hidden vaut 1 \(la boîte cachée\) ou 0/);
});

test('72.10 The box: a floor and a wall joined by a curve, all faces inward, fading towards its border', () => {
  for (const walls of [1, 3]) {
    const geometry = buildBoxGeometry({ ...BOX_DEFAULTS, walls });
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    assert.deepEqual([min.x, min.y, min.z, max.x, max.y, max.z].map((v) => Math.round(v * 1e6) / 1e6), [-3, 0, -3, 3, 3, 3]);
    // every face looks towards the inside of the box: towards a point above the floor, in front of the wall
    const pos = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const inside = new THREE.Vector3(0, 1.5, 0);
    let outward = 0;
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1));
      c.fromBufferAttribute(pos, index.getX(i + 2));
      const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      if (normal.lengthSq() > 1e-12 && normal.dot(inside.clone().sub(a)) < 0) outward++;
    }
    assert.equal(outward, 0, `walls: ${walls}`);
    // uv1.x: 0 at the centre of the floor, 1 at the border
    const border = geometry.getAttribute('uv1');
    let centre = Infinity;
    let far = 0;
    for (let i = 0; i < border.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (Math.abs(x) < 0.2 && Math.abs(z) < 0.2 && pos.getY(i) === 0) centre = Math.min(centre, border.getX(i));
      far = Math.max(far, border.getX(i));
    }
    assert.ok(centre < 0.1, `the centre is far from the border: ${centre}`);
    assert.ok(far > 0.99);
  }
});

test('72.11 The box stands under the model and behind it, as the camera of the code sees it', () => {
  const program = parseDSL(`${CUBE}camera(azimuth: 30)\nstudio { box(turn: 10) }`);
  // a model that rests on nothing: the floor a little under it
  const free = boxPlacement(program, { extent: { centre: [0, 0, 0], radius: 2 } });
  assert.deepEqual(free, { radius: 2, floorY: -2.5, rise: 0, turn: 40 });
  // on a table on a foot: the floor under the foot, the wall grown by it
  const resting = boxPlacement(program, { pose: { mode: 'resting', maxRadius: 1, table: { y: -1, foot: 3 } } });
  assert.deepEqual(resting, { radius: 1, floorY: -4, rise: 3, turn: 40 });
  const mesh = buildBoxMesh(program.studio.box, free, { background: '#123456' });
  assert.equal(mesh.name, 'StudioBox');
  assert.equal(mesh.scale.x, 2);
  // the wall faces the camera: its normal points along the azimuth of the camera
  const wall = new THREE.Vector3(0, 0, 1).applyEuler(mesh.rotation);
  assert.ok(Math.abs(Math.atan2(wall.x, wall.z) * 180 / Math.PI - 40) < 1e-9);
  assert.equal(`#${mesh.material.color.getHexString()}`, '#123456');
  assert.equal(boxPlacement(parseDSL(CUBE), {}), null);
});

test('72.12 The game lights its pieces as studio(bright) written its way: the lamps it has always had, no reflections', async () => {
  const { gameStudio } = await import('../src/jeu/gameStudio.js');
  const { viewLamps } = await import('../src/studio.js');
  const close = (a, b) => Math.abs(a - b) <= 0.025;
  for (const dark of [false, true]) {
    const stage = studioAtTime(gameStudio(dark), 0);
    const lamps = viewLamps(stage);
    // the lamps of the game before it read the studio: key 2.1, fill 0.85, a white bounce 0.65 from below
    assert.ok(close(lamps.key.intensity, 2.1) && close(lamps.fill.intensity, 0.85) && close(lamps.rim.intensity, 0.65));
    assert.deepEqual([lamps.key.color, lamps.fill.color, lamps.rim.color], [kelvinToHex(6000), '#bae6fd', '#ffffff']);
    assert.deepEqual([lamps.key.position, lamps.fill.position, lamps.rim.position], [[5, 7, 6], [-5, 3, -4], [2, -6, 3]]);
    assert.ok(close(lamps.hemi.intensity, dark ? 0.55 : 0.85));
    assert.deepEqual([lamps.hemi.sky, lamps.hemi.ground], ['#f8fafc', '#334155']);
    assert.equal(stage.reflections, 0);
    assert.equal(stage.exposure, 1.05);
    assert.equal(stage.background, dark ? '#0f172a' : '#eef2f7');
  }
});

test('72.13 In the view, the floor of the box lights the model from below, unless ambient(ground: …) is written', async () => {
  const { viewLamps } = await import('../src/studio.js');
  const stage = at('studio { box(color: #f5c211) }');
  assert.equal(stage.bounce, '#f5c211');
  assert.equal(viewLamps(stage).hemi.ground, '#f5c211');
  // the colour from below of the ambient light stays the one written, and the one of the studio without a box
  assert.equal(at('studio { box(color: #f5c211) ambient(ground: #123456) }').bounce, null);
  assert.equal(viewLamps(at('studio { box(color: #f5c211) ambient(ground: #123456) }')).hemi.ground, '#123456');
  assert.equal(viewLamps(at('studio(bright)')).hemi.ground, STUDIO_PRESETS.bright.ambient.ground);
  // a box without a colour sends back that of the background
  assert.equal(at('studio(bright) { box() }').bounce, STUDIO_PRESETS.bright.background);
});

test('72.14 light(…, distance: …, size: …): how far the lamp stands, and how wide its panel is', () => {
  const length = (v) => Math.hypot(...v);
  // the distance alone keeps the usual direction of the lamp
  const near = at('studio { light(key, distance: 3) }').lights.key;
  assert.ok(Math.abs(length(near.position) - 3) < 1e-9);
  const usual = at('studio { light(key, azimuth: 38, elevation: 43) }').lights.key.position;
  near.position.forEach((v, i) => assert.ok(Math.abs(v / 3 - usual[i] / length(usual)) < 1e-9));
  assert.ok(Math.abs(length(at('studio { light(fill, azimuth: 0, elevation: 0, distance: 12) }').lights.fill.position) - 12) < 1e-9);
  // the size goes to the renderers that draw panels; none written: theirs
  assert.equal(at('studio { light(fill, size: 1.5) }').lights.fill.size, 1.5);
  assert.equal(at('studio { light(fill, intensity: 2) }').lights.fill.size, undefined);
  // out of bounds, brought back within them; with t, at each time
  assert.equal(parseDSL(`${CUBE}studio { light(key, distance: 100, size: 0) }`).lights.key.distance, 40);
  assert.equal(parseDSL(`${CUBE}studio { light(key, distance: 100, size: 0) }`).lights.key.size, 0.1);
  assert.ok(Math.abs(length(at('studio { light(key, distance: 2 + 8 * t) }', 0.5).lights.key.position) - 6) < 1e-9);
  // written back as it was read
  const code = 'studio {\n  light(key, azimuth: 20, elevation: 30, distance: 4, size: 1.2)\n}';
  assert.ok(serializeProgramToDSL(parseDSL(CUBE + code)).includes('light(key, azimuth: 20, elevation: 30, distance: 4, size: 1.2)'));
});

test('72.15 box(hidden: 1): the box keeps its settings in the code, and is nowhere', () => {
  const program = parseDSL(`${CUBE}studio { box(color: #f5c211, size: 5, hidden: 1) }`);
  assert.deepEqual(program.studio.box, { color: '#f5c211', size: 5, hidden: 1 });
  const stage = studioAtTime(program, 0);
  assert.equal(stage.box, null);
  assert.equal(stage.bounce, null, 'a hidden box sends no light back');
  assert.ok(serializeProgramToDSL(program).includes('box(color: #f5c211, size: 5, hidden: 1)'));
  // hidden: 0 is the box shown, and is not written
  assert.equal(parseDSL(`${CUBE}studio { box(hidden: 0) }`).studio.box.hidden, undefined);
  assert.equal(at('studio { box(hidden: 0) }').box.color, STUDIO_PRESETS.classic.background);
});

test('72.16 In a box, a model stood on a face or unfolding lies on the floor, and the box keeps its size while it changes', async () => {
  const { hasSupport, netStaysPut } = await import('../src/hasSupport.js');
  const program = (code) => parseDSL(`${CUBE}${code}`);
  assert.equal(hasSupport(program('studio { box() }')), false, 'otherwise it floats above the floor');
  assert.equal(hasSupport(program('POLYHEDRA::stand = face\nstudio { box() }')), true);
  assert.equal(hasSupport(program('POLYHEDRA::unfold = t\nstudio { box() }')), true);
  assert.equal(hasSupport(program('POLYHEDRA::stand = face\nstudio { box(hidden: 1) }')), false);
  assert.equal(hasSupport(program('POLYHEDRA::stand = face')), false);
  // the face down does not slide on the floor, nor on a socle
  assert.equal(netStaysPut(program('POLYHEDRA::unfold = t\nstudio { box() }')), true);
  assert.equal(netStaysPut(program('POLYHEDRA::unfold = t')), false);
  assert.equal(netStaysPut(program('POLYHEDRA::unfold = t\nsocle(square) {}')), true);
  // the box is sized on the finished model
  const box = program('studio { box() }');
  const pose = { mode: 'resting', maxRadius: 1, steadyRadius: 3 };
  assert.equal(boxPlacement(box, { pose }).radius, 3);
  assert.equal(boxPlacement(box, { pose }).floorY, 0);
});
