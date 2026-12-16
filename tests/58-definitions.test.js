import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { applyMaterial, definitionUsers } from '../src/definitions.js';

const program = parseDSL(`POLYHEDRA::base = Cube
PALETTE::chaud = #e63946, #f4a261
PALETTE::froid = #2f6bd6, #2a9d8f
MATERIAL::or = metalness: 1
MATERIAL::verni = clearcoat: 1
MATERIAL::seul = roughness: 1
shape tour { material(or) extrude(height: 0.3, steps: 3, stepColor: cycle(chaud)) }
shape vide { color(#ffffff) }
face(4) { color(pick(chaud)) tour() }
edges { material(pick(or, verni)) prism(radius: 0.05) }
face(3) { frame(thickness: 0.1, innerMaterial: Verni) }`);
const keys = (kind, name) => definitionUsers(program, kind, name).map((e) => e.key);

test('58.1 The rules and shapes that use a palette, a material or a shape', () => {
  assert.deepEqual(keys('palette', 'chaud'), ['face:4', 'shape:tour']);
  assert.deepEqual(keys('palette', 'froid'), []);
  assert.deepEqual(keys('material', 'or'), ['edge:0', 'shape:tour']);
  assert.deepEqual(keys('material', 'verni'), ['face:3', 'edge:0']);
  assert.deepEqual(keys('material', 'seul'), []);
  assert.deepEqual(keys('shape', 'tour'), ['face:4']);
  assert.deepEqual(keys('shape', 'vide'), []);
});

test('58.2 A material is given to a rule: before what it builds, or in place of the material it had', () => {
  const rule = { ops: [{ type: 'color', value: '#fff' }, { type: 'extrude' }] };
  applyMaterial(rule, 'or');
  assert.deepEqual(rule.ops.map((o) => o.type), ['color', 'material', 'extrude']);
  rule.ops[1].roughness = 0.5;
  applyMaterial(rule, 'verni');
  assert.deepEqual(rule.ops[1], { type: 'material', value: 'verni' });
  assert.equal(rule.ops.length, 3);
});
