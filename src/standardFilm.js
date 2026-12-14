/**
 * The standard film of a model, with nothing written: at t = 0 the same base polyhedron, bare (pieces at 2 % of their
 * size, straight, without bevel), at t = 1 the model exactly. Faces grow first, then edges, then vertices; bevels come
 * after; textures appear and the polish comes with them; glow lights up at the end; every colour makes half a turn of
 * the hue circle back to its own. Works on the parsed program, so draws (rand, pick, ±), palettes and colour
 * parameters animate too. The recipe of the 122 films of 2026-12-14: docs/films-bilan.md.
 *
 * animate(program) → { at(t): the program at time t, notes(): what is animated }
 */
import { adjustColor, hsbTextToHex, isHsbNode } from './colorAdjust.js';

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

/** A material (named, or in material(…)) at time t: textures from 0 to the target, roughness from 0.8 to the target. */
function animateMaterial(def, t, seen) {
  const out = { ...def };
  const f = ease(t, ...TEXTURE_WINDOW);
  for (const [k, v] of Object.entries(def)) {
    if (TEXTURE.has(k) && typeof v === 'number' && v !== 0) { out[k] = v * f; seen.add(`texture:${k}`); }
    else if (k === 'roughness' && typeof v === 'number' && v < ROUGH_START) {
      out[k] = ROUGH_START + (v - ROUGH_START) * f; seen.add('texture:poli');
    } else if (GLOW.has(k) && typeof v === 'number' && v !== 0) { out[k] = v * ease(t, ...GLOW_WINDOW); seen.add('lueur:emissive'); }
  }
  return out;
}

const START = 0.02;

/** A gentle rise from 0 to 1 between a and b (0 before, 1 after). */
function ease(t, a, b) {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// The rules build one after the other: faces, then edges, then vertices.
const WINDOWS = {
  face: { grow: [0, 0.4], soften: [0.3, 0.6], turn: [0.1, 0.6] },
  shape: { grow: [0, 0.4], soften: [0.3, 0.6], turn: [0.1, 0.6] },
  edge: { grow: [0.2, 0.55], soften: [0.45, 0.7], turn: [0.25, 0.7] },
  vertex: { grow: [0.35, 0.7], soften: [0.55, 0.8], turn: [0.4, 0.8] },
};
const HUE = [0, 0.85];
// the turn of the film when the model gives none: a quarter turn, slowing down, stopped at 85 %
export const STANDARD_TURN = 'ease(-90, 0, 0, 0.85)';
const GLOW_WINDOW = [0.55, 0.9];
export const HUE_START = -180;

/** A value (number, length 0.2e, draw) times f; mode 'one': 1 + (v − 1) × f. */
function scaleValue(v, f, mode) {
  const num = (x) => (mode === 'one' ? 1 + (x - 1) * f : x * f);
  if (typeof v === 'number') return num(v);
  if (!v || typeof v !== 'object' || typeof v.expr !== 'string') return v;
  // a length given as a scale (+0.01e) is an overhang: it starts from 0
  if (v.expr === 'length') return { ...v, value: v.value * f };
  if (v.expr === 'rand') {
    if (v.unit) return { ...v, min: v.min * f, max: v.max * f };
    return { ...v, min: num(v.min), max: num(v.max) };
  }
  if (v.expr === 'jitter') {
    if (v.unit) return { ...v, base: v.base * f, delta: v.delta * f };
    return { ...v, base: num(v.base), delta: v.delta * f };
  }
  if (v.expr === 'pick' || v.expr === 'spread') {
    if (Array.isArray(v.values)) return { ...v, values: v.values.map((x) => scaleValue(x, f, mode)) };
  }
  return v;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Turns every hex colour found in v (string, list, draw, object). */
function turnColors(v, hue) {
  if (!hue) return v;
  if (typeof v === 'string') {
    if (HEX.test(v.trim())) return adjustColor(v.trim(), { hue });
    const hsb = hsbTextToHex(v); // hsb(220, 0.7, 0.84) in a palette
    return hsb ? adjustColor(hsb, { hue }) : v;
  }
  if (Array.isArray(v)) return v.map((x) => turnColors(x, hue));
  // hsb(…): its hue turns
  if (isHsbNode(v) && typeof v.hsb[0] === 'number') return { ...v, hsb: [v.hsb[0] + hue, ...v.hsb.slice(1)] };
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = turnColors(x, hue);
    return out;
  }
  return v;
}

function animateOp(op, kind, t, hue, seen) {
  const w = WINDOWS[kind];
  const out = { ...op };
  if (op.type === 'shape') return out; // a shape call: the shape itself is animated
  if (op.type === 'material') return animateMaterial(op, t, seen);
  for (const [k, v] of Object.entries(op)) {
    if (v === undefined || k === 'type') continue;
    let f = null;
    let mode = 'zero';
    let tag = null;
    if (GROW.has(k)) { f = START + (1 - START) * ease(t, ...w.grow); tag = 'croissance'; }
    else if (FROM_ONE.has(k)) { f = ease(t, ...w.grow); mode = 'one'; tag = 'croissance'; }
    else if (SOFTEN.has(k)) { f = ease(t, ...w.soften); tag = 'biseaux'; }
    else if (TURN.has(k)) { f = ease(t, ...w.turn); tag = 'vrille'; }
    else if (GLOW.has(k)) { f = ease(t, ...GLOW_WINDOW); tag = 'lueur'; }
    // a ratio (pyramid, frame, hollow) stays: it would change the shape, not its size
    if (f === null) continue;
    // the step of an engraving: its depth grows, its pattern keeps its size
    if (op.type === 'engrave' && (k === 'scale' || k === 'radius')) continue;
    // a scatter keeps its places: only its pieces grow
    out[k] = scaleValue(v, f, mode);
    // noted only if it really changes (a twist at 0, a scale at 1 stay as they are)
    if (JSON.stringify(scaleValue(v, 0, mode)) !== JSON.stringify(v)) seen.add(`${tag}:${k}`);
  }
  return turnColors(out, hue);
}

function animateRules(rules, kind, t, hue, seen) {
  return (rules || []).map((r) => ({ ...r, ops: (r.ops || []).map((op) => animateOp(op, kind, t, hue, seen)) }));
}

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

/** The detached prism a face of a flat model starts from, at time t (null once closed). */
function assemblyOp(t) {
  const f = ease(t, ...ASSEMBLY.window);
  if (f >= 1) return null;
  const k = 1 - f;
  return { type: 'extrude', height: ASSEMBLY.height * k, outset: ASSEMBLY.outset * k, bevel: ASSEMBLY.bevel * k,
    bevelSteps: 3, scale: 1, baseScale: 1 };
}

/** The animated program. at(1) gives the target as it is. */
export function animate(program) {
  const seen = new Set();
  const flat = isFlatModel(program);
  const at = (t) => {
    if (t >= 1) return program;
    const hue = HUE_START * (1 - ease(t, ...HUE));
    const p = { ...program };
    p.shapes = (program.shapes || []).map((s) => ({ ...s, ops: s.ops.map((op) => animateOp(op, 'shape', t, hue, seen)) }));
    p.faceRules = animateRules(program.faceRules, 'face', t, hue, seen);
    // a flat model: each face rule gets its detached prism, after its colour and material (the prism takes them, so
    // the colour and the texture come gently, not when the prism goes)
    if (flat) {
      const prism = assemblyOp(t);
      if (prism) {
        p.faceRules = p.faceRules.map((r) => {
          // hidden or removed faces stay so
          if (r.hidden || r.ops.some((op) => op.type === 'hide' || op.type === 'delete')) return r;
          seen.add('assemblage:faces');
          let at = r.ops.findIndex((op) => op.type !== 'color' && op.type !== 'material');
          if (at < 0) at = r.ops.length;
          return { ...r, ops: [...r.ops.slice(0, at), prism, ...r.ops.slice(at)] };
        });
      }
    }
    p.edgeRules = animateRules(program.edgeRules, 'edge', t, hue, seen);
    p.vertexRules = animateRules(program.vertexRules, 'vertex', t, hue, seen);
    p.palettes = turnColors(program.palettes || {}, hue);
    // named materials: textures and polish appear, the glow lights up at the end
    const mats = {};
    for (const [name, def] of Object.entries(program.materials || {})) mats[name] = animateMaterial(def, t, seen);
    p.materials = mats;
    if (program.socle?.color) p.socle = { ...program.socle, color: turnColors(program.socle.color, hue) };
    return p;
  };
  // one pass halfway, to fill the notes
  at(0.5);
  return { at, notes: () => [...seen].sort() };
}
