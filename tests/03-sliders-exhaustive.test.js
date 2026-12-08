import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FACE_OP_SCHEMAS,
  EDGE_OP_SCHEMAS,
  VERTEX_OP_SCHEMAS,
  serializeProgramToDSL,
} from '../src/visualSchema.js';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { loadPoly, assertMeshDataValid } from './helpers.js';

const cube = loadPoly('Cube');
const dodeca = loadPoly('Dodecahedron');

/**
 * Helper to test every slider/select field of a schema category.
 * For each field, tests [min, default, max] (or all options for select):
 *   1. Mutates the op's parameter
 *   2. Serializes to Hedra DSL via serializeProgramToDSL
 *   3. Re-parses via parseDSL
 *   4. Builds 3D geometry via buildPolyhedronMesh and verifies finite vertices & valid indices
 */
function registerSliderTests(categoryName, schemas, makeProgram) {
  for (const [opName, schema] of Object.entries(schemas)) {
    const testableFields = (schema.fields || []).filter(
      (f) => f.type === 'range' || f.type === 'select'
    );
    if (testableFields.length === 0) continue;

    for (const field of testableFields) {
      test(`3.${categoryName} slider: ${opName}.${field.key} (min/def/max or options)`, () => {
        const values =
          field.type === 'select'
            ? field.options.map((o) => o.value)
            : [...new Set([field.min, field.default ?? schema.defaults()[field.key], field.max])].filter(
                (v) => v !== undefined
              );

        for (const val of values) {
          const op = schema.defaults();
          op[field.key] = val;
          // Ensure optional paired params don't break when testing dependent sliders
          if (field.key === 'roundSize' && !op.round) op.round = 1;
          if (field.key === 'bevelSteps' && !op.bevel) op.bevel = 0.01;
          if (field.key === 'holeTwist' && op.holeSides === undefined) op.holeSides = 5;

          const basePoly = opName === 'frame' || opName === 'engrave' ? dodeca : cube;
          const baseName = opName === 'frame' || opName === 'engrave' ? 'Dodecahedron' : 'Cube';
          const prog = makeProgram(baseName, op);

          const dslText = serializeProgramToDSL(prog);
          const reparsed = parseDSL(dslText);
          const mesh = buildPolyhedronMesh(basePoly, reparsed);
          assertMeshDataValid(mesh, {
            requireNonEmpty: opName !== 'open',
            label: `${categoryName}.${opName}.${field.key}=${val}`,
          });
        }
      });
    }
  }
}

registerSliderTests('face', FACE_OP_SCHEMAS, (base, op) => ({
  base,
  dual: false,
  faceRules: [{ sides: '*', hidden: false, ops: [{ type: 'color', value: '#38bdf8' }, op] }],
  edgeRules: [],
  vertexRules: [],
}));

registerSliderTests('edge', EDGE_OP_SCHEMAS, (base, op) => ({
  base,
  dual: false,
  faceRules: [{ sides: '*', hidden: false, ops: [{ type: 'color', value: '#1e293b' }] }],
  edgeRules: [{ scope: 'base', faceSides: null, lengthClass: null, specificity: 0, hidden: false, ops: [op] }],
  vertexRules: [],
}));

registerSliderTests('vertex', VERTEX_OP_SCHEMAS, (base, op) => ({
  base,
  dual: false,
  faceRules: [{ sides: '*', hidden: false, ops: [{ type: 'color', value: '#1e293b' }] }],
  edgeRules: [],
  vertexRules: [{ scope: 'base', degree: null, faceSides: null, specificity: 0, hidden: false, ops: [op] }],
}));
