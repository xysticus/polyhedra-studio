import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { createThreeMaterial, createVeilMaterial, isStackedGlass, realGlass } from '../src/materials.js';
import { TABLE_PRESETS } from '../src/tablePresets.js';
import { loadPoly } from './helpers.js';

const stacked = (code) => {
  const program = parseDSL(code);
  return isStackedGlass(buildPolyhedronMesh(loadPoly(program.base), program), program.materials);
};

test('31.1 Only layers of glass are drawn as veils: not a solid ball of glass, nor stones over an opaque ground', () => {
  for (const { id, code } of TABLE_PRESETS) assert.equal(stacked(code), /^(frosted|stained_glass)_/.test(id), id);
  assert.equal(stacked('POLYHEDRA::base = Cube\nface(*) { material(glass) color(#ff0000) }'), false);
});

test('31.2 A veil keeps its glass for the exports, where it is unchanged', () => {
  const glass = createThreeMaterial('#9FC3EE', 'glass');
  const veil = createVeilMaterial(glass);
  assert.equal(veil.transmission, 0);
  assert.ok(veil.transparent && !veil.depthWrite);
  assert.equal(realGlass(veil), glass);
  assert.ok(glass.transmission > 0.9);
  assert.equal(glass.color.getHexString(), '9fc3ee');
  assert.equal(realGlass(glass), undefined);
});
