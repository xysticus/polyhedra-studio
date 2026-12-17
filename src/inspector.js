/** What can be selected in the outline and set in the inspector: rules, shapes, materials, the socle, the table, the place and the camera. */

import { EDGE_OP_SCHEMAS, FACE_OP_SCHEMAS, VERTEX_OP_SCHEMAS, formatEdgeSelector, formatVertexSelector } from './visualSchema.js';
import { faceRuleKeys, formatFaceSelector } from './orientation.js';
import { hasPlace } from './backgrounds.js';
import { shapeKeys, shapeUse } from './shapes.js';
import { tr } from './i18n.js';

const SCHEMAS = { face: FACE_OP_SCHEMAS, edge: EDGE_OP_SCHEMAS, vertex: VERTEX_OP_SCHEMAS };

const { color, material } = FACE_OP_SCHEMAS;
const BLOCKS = { socle: { label: 'Socle', schemas: FACE_OP_SCHEMAS }, table: { label: 'Table', schemas: { color, material } } };

/** [{ key, kind, rule, rules, schemas, target }]: `target` is what the tuning window needs to know. */
export function programRules(program) {
  const { faceRules = [], edgeRules = [], vertexRules = [] } = program;
  const shapes = program.shapes || [];
  const faceKeys = faceRuleKeys(faceRules);
  const keys = shapeKeys(shapes);
  const entry = (kind, rule, rules, key, target) => ({
    key, kind, rule, rules, schemas: SCHEMAS[target.kind], target: { ruleKey: key, ...target },
  });
  return [
    ...faceRules.map((rule, i) => entry('face', rule, faceRules, faceKeys[i], { kind: 'face', sides: rule.sides, label: formatFaceSelector(rule) })),
    ...edgeRules.map((rule, i) => entry('edge', rule, edgeRules, `edge:${i}`, { kind: 'edge', ruleIdx: i, label: formatEdgeSelector(rule) })),
    ...vertexRules.map((rule, i) => entry('vertex', rule, vertexRules, `vertex:${i}`, { kind: 'vertex', ruleIdx: i, label: formatVertexSelector(rule) })),
    ...shapes.map((rule, i) => {
      const { kind, rule: user } = shapeUse(program, rule.name);
      return entry('shape', rule, shapes, keys[i], { shape: true, kind, sides: user?.sides ?? '*', label: `🧩 ${rule.name}` });
    }),
    ...Object.entries(BLOCKS).filter(([kind]) => program[kind]).map(([kind, { label, schemas }]) => ({
      key: kind, kind, rule: program[kind], rules: [program[kind]], schemas, target: { kind: 'face', ruleKey: kind, sides: '*', label: tr(label), support: true },
    })),
    ...(hasPlace(program) ? [{ key: 'place', kind: 'place', rule: program.background, rules: [program.background], schemas: {}, target: { label: tr('Lieu') } }] : []),
    ...(program.camera ? [{ key: 'camera', kind: 'camera', rule: program.camera, rules: [program.camera], schemas: {}, target: { label: tr('Caméra') } }] : []),
    ...Object.entries(program.materials || {}).map(([name, rule]) => ({ key: `material:${name}`, kind: 'material', name, rule })),
  ];
}

export const formatRuleLabel = (entry) => (entry.kind === 'material' ? `✨ ${entry.name}` : entry.target.label);
