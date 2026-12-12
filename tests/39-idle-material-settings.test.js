import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL, PRESETS } from '../src/dsl.js';
import { findIdleMaterialSettings } from '../src/materialChecks.js';

const idle = (rules, head = '') => findIdleMaterialSettings(parseDSL(`POLYHEDRA::base = Cube\n${head}\n${rules}`));

test('39.1 A setting that needs another one is reported when that one is missing', () => {
  assert.deepEqual(idle('face(4) { material(default, knots: 0.5) }'), ['material(default) : knots est sans effet sans wood.']);
  assert.deepEqual(idle('face(4) { material(matte, rust: 0.4) }'), ['material(matte) : rust est sans effet sans chips.']);
  assert.deepEqual(idle('face(4) { material(matte, clearcoatRoughness: 0.4) }'), [
    'material(matte) : clearcoatRoughness est sans effet sans clearcoat.',
  ]);
  assert.match(idle('face(4) { material(matte, ior: 1.3) }')[0], /ior est sans effet sans transmission/);
  assert.match(idle('face(4) { material(matte, textureAngle: 45) }')[0], /textureAngle est sans effet sans texture/);
});

test('39.2 Nothing is reported when the needed setting is there, by the material or by its MATERIAL:: definition', () => {
  assert.deepEqual(idle('face(4) { material(default, wood: 0.4, knots: 0.5, figure: 0.2, aged: 0.3) }'), []);
  assert.deepEqual(idle('face(4) { material(pin, knots: 1) }', 'MATERIAL::pin = wood: 0.6'), []);
  assert.deepEqual(idle('face(4) { material(matte, chips: rand(0, 0.5), rust: 0.4) }'), []);
  // a preset's own values are not the user's: matte has a clear coat roughness but no clear coat
  assert.deepEqual(idle('face(4) { material(matte) }'), []);
});

test('39.3 A MATERIAL:: definition is checked where it is used, and textures that replace others are reported', () => {
  assert.deepEqual(idle('face(4) { material(x) }', 'MATERIAL::x = knots: 1'), ['material(x) : knots est sans effet sans wood.']);
  const w = idle('face(4) { material(matte, marble: 0.3, wood: 0.5, weave: 0.2, twill: 0.3) }');
  assert.ok(w.includes('material(matte) : wood est sans effet avec marble, qui remplace grain, chips et wood.'));
  assert.ok(w.includes('material(matte) : weave et twill ne se cumulent pas, le tissage est un sergé.'));
});

test('39.4 No preset has a setting with no effect', () => {
  for (const p of PRESETS) assert.deepEqual(findIdleMaterialSettings(parseDSL(p.code)), [], p.id);
});
