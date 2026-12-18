/**
 * `shape name { … }`: a list of operations to reuse in several rules. A call, `name()`, is replaced by its content.
 * A shape written several times has variants, drawn at random with their weights, as for rules.
 * In the program: shapes = [{ name, weight?, hidden, ops }]; a call is an operation { type: 'shape', name }.
 */
import { drawVariants } from './orientation.js';

/** More operations than this for a single element would only come from a mistake. */
const MAX_OPS = 500;
const RESERVED = new Set(('face edges vertices shape hide color material begin inset extrude twist hollow pyramid stellate dome scatter frame pierce '
  + 'open delete none tube prism beads rings chain spikes sphere corners nodes engrave motif socle table camera').split(' '));
const EDGE_ONLY = new Set(['tube', 'prism', 'beads', 'rings', 'spikes']);

export function isReservedName(name) {
  return RESERVED.has(name.toLowerCase());
}

export function shapesNamed(program, name) {
  return (program.shapes || []).filter((s) => s.name === name);
}

export function shapeNames(program) {
  return [...new Set((program.shapes || []).map((s) => s.name))];
}

/** Unique key of each shape: shape:name, then shape:name#2… for its variants. */
export function shapeKeys(shapes = []) {
  return shapes.map((s, i) => {
    const n = shapes.slice(0, i).filter((o) => o.name === s.name).length + 1;
    return `shape:${s.name}${n > 1 ? `#${n}` : ''}`;
  });
}

export function findShape(key, shapes = []) {
  return shapes[shapeKeys(shapes).indexOf(key)] || null;
}

/** Operations with every call replaced by its content, for the element `idx`. */
export function expandOps(ops, program, { seed = 0, kind = 'face', idx = 0 }) {
  if (!ops.some((op) => op.type === 'shape')) return ops;
  const out = [];
  const calls = new Map();
  const walk = (list) => {
    for (const op of list) {
      if (op.type !== 'shape') out.push(op);
      else if (!op.hidden) {
        const n = calls.get(op.name) || 0;
        calls.set(op.name, n + 1);
        const [shape] = drawVariants(shapesNamed(program, op.name), { seed, kind: `${kind}:${op.name}:${n}`, idx });
        if (shape?.hidden) out.push({ type: 'hide' });
        else if (shape) walk(shape.ops);
      }
    }
  };
  walk(ops);
  return out;
}

/** Does this list of operations call the shape, even through another one? */
export function callsShape(ops, program, name) {
  const seen = new Set();
  const look = (list) => list.some((op) => {
    if (op.type !== 'shape') return false;
    if (op.name === name) return true;
    if (seen.has(op.name)) return false;
    seen.add(op.name);
    return shapesNamed(program, op.name).some((s) => look(s.ops));
  });
  return look(ops);
}

/** The first rule using a shape: { kind, rule }. Without any, the kind is guessed from its operations. */
export function shapeUse(program, name) {
  for (const [kind, rules] of rulesByKind(program)) {
    const rule = rules.find((r) => callsShape(r.ops, program, name));
    if (rule) return { kind, rule };
  }
  const ops = shapesNamed(program, name).flatMap((s) => s.ops);
  const kind = ops.some((o) => EDGE_ONLY.has(o.type)) ? 'edge' : ops.some((o) => o.type === 'sphere') ? 'vertex' : 'face';
  return { kind, rule: null };
}

export function isEdgeOp(op) {
  return EDGE_ONLY.has(op.type);
}

/** Operations of a shape whose content is not meant for this kind of rule (its schemas, see visualSchema.js). */
export function shapeFits(program, name, schemas) {
  return shapesNamed(program, name).every((s) => s.ops.every((op) => (op.type === 'shape' ? shapeFits(program, op.name, schemas) : schemas[op.type])));
}

/** Removes a shape; with its last variant go the calls to it. */
export function removeShape(program, shape) {
  program.shapes = program.shapes.filter((s) => s !== shape);
  if (shapesNamed(program, shape.name).length) return;
  for (const list of [program.faceRules, program.edgeRules, program.vertexRules, program.shapes, program.socle ? [program.socle] : []]) {
    for (const r of list || []) r.ops = r.ops.filter((op) => op.type !== 'shape' || op.name !== shape.name);
  }
}

function rulesByKind(program) {
  return [['face', program.faceRules || []], ['edge', program.edgeRules || []], ['vertex', program.vertexRules || []], ['face', program.socle ? [program.socle] : []]];
}

/** After parsing: settles the case of the names, then refuses unknown shapes, recursion and misplaced operations (`checkOp`). */
export function checkShapes(program, checkOp) {
  const spelling = new Map();
  for (const s of program.shapes) {
    const low = s.name.toLowerCase();
    if (!spelling.has(low)) spelling.set(low, s.name);
    s.name = spelling.get(low);
  }
  const every = [...program.shapes, ...rulesByKind(program).flatMap(([, rules]) => rules)];
  for (const op of every.flatMap((r) => r.ops)) {
    if (op.type !== 'shape') continue;
    const name = spelling.get(op.name.toLowerCase());
    if (!name) throw new Error(`Opération inconnue : "${op.name.toLowerCase()}(...)"`);
    if (op.args) throw new Error(`La forme « ${name} » ne prend pas de paramètres`);
    delete op.args;
    op.name = name;
  }

  const size = new Map();
  const sizeOf = (name) => {
    if (size.get(name) === 'busy') throw new Error(`La forme « ${name} » s’appelle elle-même`);
    if (!size.has(name)) {
      size.set(name, 'busy');
      const n = Math.max(...shapesNamed(program, name).map((s) => count(s.ops)));
      if (n > MAX_OPS) throw new Error(`La forme « ${name} » produit trop d’opérations`);
      size.set(name, n);
    }
    return size.get(name);
  };
  const count = (ops) => ops.reduce((n, op) => n + (op.type === 'shape' ? sizeOf(op.name) : 1), 0);
  for (const name of spelling.values()) sizeOf(name);

  for (const [kind, rules] of rulesByKind(program)) {
    for (const s of program.shapes) {
      if (rules.some((r) => callsShape(r.ops, program, s.name))) for (const op of s.ops) checkOp(op, kind);
    }
  }
}
