/**
 * The standard film of a model, with nothing written: at t = 0 the same base polyhedron, bare (pieces at 2 % of their
 * size, straight, without bevel), at t = 1 the model exactly. Faces grow first, then edges, then vertices; bevels come
 * after; textures appear and the polish comes with them; glow lights up at the end; every colour makes half a turn of
 * the hue circle back to its own. The recipe of the 122 films of 2026-12-14: docs/films-bilan.md.
 *
 * The recipe writes Hedra: each value becomes an expression of t (`0.2e * ease_in_out(0.02, 1, 0, 0.4)`, a draw included:
 * `rand(1.2e, 2.8e) * ease_in_out(0.02, 1, 0, 0.4)`), the colours turn with ANIM::hue and the model with ANIM::turn. The film
 * of the Film button is that program; filmCode() gives it as code, for the user to change.
 *
 *   filmProgram(program) → { program: the animated program, notes: what is animated }
 *   filmCode(program, header) → its Hedra code
 *   animate(program) → { at(t): the program at time t, notes() }
 */
import { parseTimeExpr, programAtTime } from './timeExpr.js';
import { serializeProgramToDSL } from './visualSchema.js';

// --- the parameters and how they grow ---
// from almost nothing (2 %) to the target: lengths and thicknesses
const GROW = new Set(['height', 'depth', 'thickness', 'outset', 'radius', 'major', 'minor', 'arc', 'extend']);
// from 1 (straight, no overhang) to the target: scales
const FROM_ONE = new Set(['scale', 'baseScale', 'scaleX', 'scaleY', 'midScale']);
// from 0 to the target, later: bevels and roundings
const SOFTEN = new Set(['bevel', 'fillet', 'roundSize']);
// from 0 to the target: angles
const TURN = new Set(['twist', 'roll', 'holeTwist', 'altRoll']);
// materials light up at the end
const GLOW = new Set(['emissive']);
// textures appear (veins, grain, knots, weave, varnish, wear); the polish comes with them
const TEXTURE = new Set(['marble', 'granite', 'wood', 'figure', 'knots', 'grain', 'weave', 'twill', 'paper', 'rust',
  'chips', 'aged', 'sheen', 'clearcoat']);
const TEXTURE_WINDOW = [0.15, 0.75];
const ROUGH_START = 0.8;
const GLOW_WINDOW = [0.55, 0.9];
const START = 0.02;

// The rules build one after the other: faces, then edges, then vertices.
const WINDOWS = {
  face: { grow: [0, 0.4], soften: [0.3, 0.6], turn: [0.1, 0.6] },
  shape: { grow: [0, 0.4], soften: [0.3, 0.6], turn: [0.1, 0.6] },
  edge: { grow: [0.2, 0.55], soften: [0.45, 0.7], turn: [0.25, 0.7] },
  vertex: { grow: [0.35, 0.7], soften: [0.55, 0.8], turn: [0.4, 0.8] },
};
// the turn of the film when the model gives none: a quarter turn, slowing down, stopped at 85 %
export const STANDARD_TURN = 'ease_in_out(-90, 0, 0, 0.85)';
// every colour comes half round the hue circle, by 85 %
export const HUE_START = -180;
export const STANDARD_HUE = `ease_in_out(${HUE_START}, 0, 0, 0.85)`;

const num = (n) => String(Math.round(n * 1e6) / 1e6);
const timed = (src) => parseTimeExpr(src);

/** A value as it is written in an expression: a number, a length, a draw of numbers; null for anything else. */
export function valueText(v) {
  if (typeof v === 'number') return num(v);
  if (!v || typeof v !== 'object') return null;
  const u = v.unit || '';
  const all = v.scope === 'global';
  if (v.expr === 'length') return `${num(v.value)}${v.unit}`;
  if (v.expr === 'rand') return `${all ? 'rand_all' : 'rand'}(${num(v.min)}${u}, ${num(v.max)}${u})`;
  // base ± delta is the same draw as rand(base − delta, base + delta)
  if (v.expr === 'jitter') return `${all ? 'rand_all' : 'rand'}(${num(v.base - v.delta)}${u}, ${num(v.base + v.delta)}${u})`;
  if (v.expr === 'pick' && Array.isArray(v.values) && v.values.length) {
    const items = v.values.map((x) => (typeof x === 'number' ? `${num(x)}${u}` : x?.expr === 'length' ? valueText(x) : null));
    if (items.every(Boolean)) return `${all ? 'pick_all' : 'pick'}(${items.join(', ')})`;
  }
  return null;
}

/** How a setting grows, by its name: 'grow' from almost nothing, 'one' from 1, 'zero' from 0; null: it has no rule. */
export function startMode(key) {
  if (GROW.has(key)) return 'grow';
  if (FROM_ONE.has(key)) return 'one';
  return SOFTEN.has(key) || TURN.has(key) || GLOW.has(key) || TEXTURE.has(key) ? 'zero' : null;
}

/** Whether a value is a length (0.2e, or a draw of lengths). */
function hasUnit(v) {
  if (!v || typeof v !== 'object') return false;
  if (v.unit || v.expr === 'length') return true;
  return Array.isArray(v.values) && v.values.some(hasUnit);
}

/**
 * The value v, animated: 'grow' from 2 % of it, 'one' from 1, 'zero' from 0, between t = a and t = b. The value
 * itself when it does not change (a twist at 0, a scale at 1) or cannot be written so.
 */
function animatedValue(v, mode, [a, b]) {
  // a scale written as a length (+0.01e) is an overhang: it starts from 0, not from 1
  if (mode === 'one' && hasUnit(v)) mode = 'zero';
  if (mode === 'one' ? v === 1 : v === 0) return v;
  // spread(…): its values, one by one (a spread is not a draw that an expression can hold)
  if (v?.expr === 'spread' && Array.isArray(v.values)) return { ...v, values: v.values.map((x) => animatedValue(x, mode, [a, b])) };
  const x = valueText(v);
  if (x === null) return v;
  const w = `${num(a)}, ${num(b)}`;
  if (mode === 'grow') return timed(`${x} * ease_in_out(${START}, 1, ${w})`);
  return timed(`ease_in_out(${mode === 'one' ? 1 : 0}, ${x}, ${w})`);
}

/** A material (named, or in material(…)): textures from 0, roughness from 0.8, the glow at the end. */
function animateMaterial(def, notes) {
  const out = { ...def };
  for (const [k, v] of Object.entries(def)) {
    if (typeof v !== 'number') continue;
    const w = `${num(TEXTURE_WINDOW[0])}, ${num(TEXTURE_WINDOW[1])}`;
    if (TEXTURE.has(k) && v !== 0) {
      out[k] = timed(`ease_in_out(0, ${num(v)}, ${w})`);
      notes.add(`texture:${k}`);
    } else if (k === 'roughness' && v < ROUGH_START) {
      out[k] = timed(`ease_in_out(${ROUGH_START}, ${num(v)}, ${w})`);
      notes.add('texture:poli');
    } else if (GLOW.has(k) && v !== 0) {
      out[k] = timed(`ease_in_out(0, ${num(v)}, ${num(GLOW_WINDOW[0])}, ${num(GLOW_WINDOW[1])})`);
      notes.add('lueur:emissive');
    }
  }
  return out;
}

function animateOp(op, kind, notes) {
  if (op.type === 'shape') return op; // a shape call: the shape itself is animated
  if (op.type === 'material') return animateMaterial(op, notes);
  const w = WINDOWS[kind];
  const out = { ...op };
  for (const [k, v] of Object.entries(op)) {
    if (v === undefined || k === 'type') continue;
    let mode = null;
    let window = null;
    let tag = null;
    if (GROW.has(k)) [mode, window, tag] = ['grow', w.grow, 'croissance'];
    else if (FROM_ONE.has(k)) [mode, window, tag] = ['one', w.grow, 'croissance'];
    else if (SOFTEN.has(k)) [mode, window, tag] = ['zero', w.soften, 'biseaux'];
    else if (TURN.has(k)) [mode, window, tag] = ['zero', w.turn, 'vrille'];
    else if (GLOW.has(k)) [mode, window, tag] = ['zero', GLOW_WINDOW, 'lueur'];
    // a ratio (pyramid, frame, hollow) stays: it would change the shape, not its size
    if (!mode) continue;
    // the step of an engraving: its depth grows, its pattern keeps its size
    if (op.type === 'engrave' && (k === 'scale' || k === 'radius')) continue;
    out[k] = animatedValue(v, mode, window);
    if (out[k] !== v) notes.add(`${tag}:${k}`);
  }
  return out;
}

const animateRules = (rules, kind, notes) => (rules || []).map((r) => ({ ...r, ops: (r.ops || []).map((op) => animateOp(op, kind, notes)) }));

// --- a model almost flat (no relief to grow) assembles instead: its faces start detached and extruded, and close in
// flat on the polyhedron, as the colours come round
const RELIEF_KEYS = new Set([...GROW, ...SOFTEN]);
const FLAT_BELOW = 0.05;
const ASSEMBLY = { height: 0.15, outset: 0.12, bevel: 0.02, window: [0, 0.6] };

/** The size of a value, whatever its form (number, 0.1e, draw, list): its largest magnitude. */
function magnitude(v) {
  if (typeof v === 'number') return Math.abs(v);
  if (Array.isArray(v)) return Math.max(0, ...v.map(magnitude));
  if (!v || typeof v !== 'object') return 0;
  if (v.expr === 'length') return Math.abs(v.value);
  if (v.expr === 'rand') return Math.max(Math.abs(v.min), Math.abs(v.max));
  if (v.expr === 'jitter') return Math.abs(v.base) + Math.abs(v.delta);
  if (Array.isArray(v.values)) return magnitude(v.values);
  return 0;
}

/**
 * True when the model has (almost) no relief: its edges and vertices bear only colour and material, nothing on its
 * faces grows longer than FLAT_BELOW, and nothing is built from shapes.
 */
export function isFlatModel(program) {
  if ((program.shapes || []).length) return false;
  const surface = new Set(['color', 'material']);
  for (const rules of [program.edgeRules, program.vertexRules]) {
    for (const r of rules || []) if ((r.ops || []).some((op) => !surface.has(op.type))) return false;
  }
  let relief = 0;
  for (const r of program.faceRules || []) {
    for (const op of r.ops || []) {
      if (op.type === 'shape') return false;
      for (const [k, v] of Object.entries(op)) {
        // the reach of a rounding counts only when the rounding is on (it has a default of its own)
        if (k === 'roundSize' && !(op.round > 0)) continue;
        if (RELIEF_KEYS.has(k)) relief = Math.max(relief, magnitude(v));
      }
    }
  }
  return relief < FLAT_BELOW;
}

/** The detached prism a face of a flat model starts from: it closes down to nothing, which leaves the face as it is. */
function assemblyOp() {
  const w = `${num(ASSEMBLY.window[0])}, ${num(ASSEMBLY.window[1])}`;
  return {
    type: 'extrude',
    height: timed(`ease_in_out(${ASSEMBLY.height}, 0, ${w})`),
    outset: timed(`ease_in_out(${ASSEMBLY.outset}, 0, ${w})`),
    bevel: timed(`ease_in_out(${ASSEMBLY.bevel}, 0, ${w})`),
    bevelSteps: 3,
    scale: 1,
    baseScale: 1,
  };
}

/** The standard film as a program: every value an expression of t, the colours turning with ANIM::hue. */
export function filmProgram(program) {
  const notes = new Set();
  const p = { ...program };
  p.shapes = (program.shapes || []).map((s) => ({ ...s, ops: s.ops.map((op) => animateOp(op, 'shape', notes)) }));
  p.faceRules = animateRules(program.faceRules, 'face', notes);
  // a flat model: each face rule gets its detached prism, after its colour and material (the prism takes them, so the
  // colour and the texture come gently, not when the prism goes)
  if (isFlatModel(program)) {
    p.faceRules = p.faceRules.map((r) => {
      // hidden or removed faces stay so
      if (r.hidden || r.ops.some((op) => op.type === 'hide' || op.type === 'delete')) return r;
      notes.add('assemblage:faces');
      let at = r.ops.findIndex((op) => op.type !== 'color' && op.type !== 'material');
      if (at < 0) at = r.ops.length;
      return { ...r, ops: [...r.ops.slice(0, at), assemblyOp(), ...r.ops.slice(at)] };
    });
  }
  p.edgeRules = animateRules(program.edgeRules, 'edge', notes);
  p.vertexRules = animateRules(program.vertexRules, 'vertex', notes);
  // named materials: textures and polish appear, the glow lights up at the end
  p.materials = Object.fromEntries(Object.entries(program.materials || {}).map(([name, def]) => [name, animateMaterial(def, notes)]));
  p.anim = { ...(program.anim || {}), hue: timed(STANDARD_HUE), turn: program.anim?.turn ?? timed(STANDARD_TURN) };
  return { program: p, notes: [...notes].sort() };
}

/** The Hedra code of the standard film of a program; `header`, comment lines to put first (the model's own). */
export function filmCode(program, header = '') {
  const code = serializeProgramToDSL(filmProgram(program).program);
  return header ? `${header.trimEnd()}\n${code}` : code;
}

/** The animated program at time t (0 to 1). at(1) gives the target as it is. */
export function animate(program) {
  const { program: film, notes } = filmProgram(program);
  return {
    at: (t) => (t >= 1 ? program : programAtTime(film, t)),
    notes: () => notes,
  };
}
