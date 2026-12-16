/**
 * The definitions shared by the rules (palettes, materials, shapes): which rules and shapes use one of them, and how a
 * rule is given a material.
 */
import { programRules } from './inspector.js';

const same = (a, b) => typeof a === 'string' && a.trim().toLowerCase() === b.toLowerCase();

/** A palette is named by a draw or a distribution: pick(x), spread(x), cycle(x), gradient(x), at any depth. */
function namesPalette(v, name) {
  if (!v || typeof v !== 'object') return false;
  if (v.palette === name) return true;
  return Object.values(v).some((x) => namesPalette(x, name));
}

/** A material is the value of material(…), or of a setting innerMaterial, sideMaterial…; pick(a, b) names several. */
function namesMaterial(op, name) {
  return Object.entries(op).some(([key, v]) => {
    if (!(key === 'value' ? op.type === 'material' : /material$/i.test(key))) return false;
    // pick(or) is read as a palette: a list of a single name
    return same(v, name) || same(v?.palette, name) || Boolean(v?.values?.some((x) => same(x, name)));
  });
}

const USES = {
  palette: namesPalette,
  material: namesMaterial,
  shape: (op, name) => op.type === 'shape' && op.name === name,
};

/** Does this rule, or this block of the socle or the table, use the palette, material or shape? */
export const usesDefinition = (rule, kind, name) => Boolean(rule.ops?.some((op) => USES[kind](op, name)));

/** The rules and shapes (entries of programRules) with an operation using this palette, material or shape. */
export function definitionUsers(program, kind, name) {
  return programRules(program).filter((e) => usesDefinition(e.rule, kind, name));
}

/** Gives a rule this material: in place of its first one, or before its first operation that builds something. */
export function applyMaterial(rule, name) {
  const op = { type: 'material', value: name };
  const at = rule.ops.findIndex((o) => o.type === 'material');
  if (at >= 0) {
    rule.ops[at] = op;
    return op;
  }
  const first = rule.ops.findIndex((o) => o.type !== 'color');
  rule.ops.splice(first < 0 ? rule.ops.length : first, 0, op);
  return op;
}
