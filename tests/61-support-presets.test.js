import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseDSL } from '../src/dsl.js';
import { SOCLES, TABLES, presetBlock, supportCode } from '../src/supportPresets.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { UI_TEXTS } from '../src/i18n-ui.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { supportPose } from '../src/support.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { programRules } from '../src/inspector.js';
import { definitionUsers } from '../src/definitions.js';
import { animateSetting, settingGroups } from '../src/timeTrack.js';
import { loadPoly } from './helpers.js';

const ALL = [...SOCLES.map((p) => [p, 'socle']), ...TABLES.map((p) => [p, 'table'])];

test('Support presets: each has its picture, its translated name, and comes back the same from its code', () => {
  assert.equal(new Set(ALL.map(([p]) => p.id)).size, ALL.length);
  const codes = new Set();
  for (const [preset, kind] of ALL) {
    assert.ok(fs.existsSync(`public/supports/${preset.id}.webp`), preset.id);
    assert.ok(UI_TEXTS.has(preset.label), preset.label);
    const block = presetBlock(preset, kind);
    const again = parseDSL(serializeProgramToDSL({ ...parseDSL('POLYHEDRA::base = Cube'), [kind]: block }))[kind];
    assert.equal(supportCode(kind, again), supportCode(kind, block));
    codes.add(supportCode(kind, block));
  }
  assert.equal(codes.size, ALL.length);
});

test('Support presets: every socle is one closed volume with its model, on a face and on a tip', async () => {
  for (const preset of SOCLES) {
    for (const stand of ['face', 'vertex']) {
      const program = parseDSL(`POLYHEDRA::base = Cuboctahedron\nPOLYHEDRA::stand = ${stand}\nface(*) { color(#ffffff) }\n${preset.code}`);
      const mesh = buildPolyhedronMesh(loadPoly('Cuboctahedron'), program);
      const poseData = await supportPose(mesh, program);
      const { closed, componentCount } = await analyzePrintability(mesh, program, { diameterMM: 80, poseData });
      assert.deepEqual([closed, componentCount], [true, 1], `${preset.id} ${stand}`);
    }
  }
});

test('Support: the socle and the table are selected, share definitions and are animated like rules', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nMATERIAL::oak = wood: 0.7\nface(*) { color(#ffffff) }\nsocle { material(oak) extrude(height: 0.2a) }\ntable { material(oak) color(#aa8855) }');
  assert.deepEqual(programRules(program).map((e) => e.key), ['face:*', 'socle', 'table', 'studio', 'camera', 'material:oak']);
  assert.deepEqual(Object.keys(programRules(program)[2].schemas), ['color', 'material']);
  assert.deepEqual(definitionUsers(program, 'material', 'oak').map((e) => e.key), ['socle', 'table']);
  const height = settingGroups(program, { key: 'socle' })[0].rows.find((r) => r.path.at(-1) === 'height');
  assert.deepEqual(height.path, ['socle', 'ops', 1, 'height']);
  const moving = serializeProgramToDSL(animateSetting(program, height));
  assert.match(moving, /socle \{[^}]*extrude\(height: ease_in_out\([^}]*\}/);
  assert.doesNotThrow(() => parseDSL(moving));
});
