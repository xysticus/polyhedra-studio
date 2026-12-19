import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { kelvinToHex, STUDIO_PRESETS, studioAtTime } from '../src/studio.js';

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
  fails('studio { light(key, position: [1, 2, 3], azimuth: 10) }', /position remplace azimuth et elevation/);
  fails('studio { light(key, off, intensity: 1) }', /une lampe éteinte n’a pas de réglages/);
  fails('studio { light(key, power: 1) }', /réglage inconnu « power »/);
  fails('studio { light(key) light(key, off) }', /light\(key, …\) écrit deux fois/);
  fails('studio { reflections(0.5) reflections(0.6) }', /un seul reflections/);
  fails('studio { background(blue) }', /une couleur #rrggbb/);
  fails('studio { box(size: 6) }', /« box\(…\) » inconnu/);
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
