import { turnColors } from './colorAdjust.js';

/**
 * Time in the parameters of an animation (ANIM::*): `t` goes from 0 to 1 over the animation.
 *
 *   height: 0.1e + 0.2e * t          arithmetic: + - * / ^, parentheses, pi, sin, cos, abs, min, max, sqrt
 *   height: linear(0.1e, 0.3e)         from a to b, at constant speed
 *   height: ease_in_out(0.1e, 0.3e)         the same, starting and stopping gently
 *   height: ease_in(0.1e, 0.3e)             starting gently, stopping at once; ease_out: the other way round
 *   height: linear(0.1e, 0.3e, 0.2, 0.6)   only between t = 0.2 and t = 0.6, still before and after
 *   outset: pingpong(0, 0.2e)        from a to b and back
 *   scale: wave(0.8, 1.2, 3)         from a to b and back, gently, three times
 *   color: linear(#ff0000, #0000ff)    colours too, in all of them
 *   height: rand(1.2e, 2.8e) * ease_in_out(0.02, 1)   a draw (rand, rand_all, pick, pick_all of numbers) in the expression:
 *                                    drawn once per element, as the same draw alone would be; the same draw written
 *                                    twice is the same number
 *
 * A length unit (`e`, `a`) applies to the whole result: `0.1e + 0.2e * t` is a length in edges. A value with a time
 * expression is a node `{ expr: 'time', src, ast, unit }`, which `atTime` (and `programAtTime`) turn into a plain value.
 */

// the names of the interpolations are those of Blender and of CSS
const TIME_FUNCS = { linear: [2, 4], ease_in: [2, 4], ease_out: [2, 4], ease_in_out: [2, 4], pingpong: [2, 2], wave: [2, 3] };
// a call to one of them, at the beginning of a text or anywhere in it
const CALLS = /\b(?:linear|ease_in|ease_out|ease_in_out|pingpong|wave)\s*\(/i;
// their names until 2026-12-15
const RENAMED = { ramp: 'linear', ease: 'ease_in_out' };
// draws of numbers, made per element by the engine (rng.js): [fewest, most] arguments
const DRAW_FUNCS = { rand: [2, 2], rand_all: [2, 2], pick: [1, 64], pick_all: [1, 64] };
const MATH_FUNCS = { sin: 1, cos: 1, abs: 1, sqrt: 1, min: 2, max: 2 };

const BAD = (src) => `Expression de temps invalide : "${src}"`;

function tokenize(src) {
  const tokens = [];
  const re = /\s*(?:(#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b)|((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([ea](?![a-zA-Z0-9_]))?|([a-zA-Z_][a-zA-Z0-9_]*)|([-+*/^(),]))/y;
  let pos = 0;
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) break;
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m) return null;
    if (m[1]) tokens.push({ kind: 'color', value: m[1] });
    else if (m[2]) tokens.push({ kind: 'num', value: parseFloat(m[2]), unit: m[3] || '' });
    else if (m[4]) tokens.push({ kind: 'id', value: m[4] });
    else tokens.push({ kind: 'op', value: m[5] });
    pos = re.lastIndex;
  }
  return tokens;
}

/** The syntax tree of src, or null if it is not an arithmetic expression. Throws on a known function misused. */
function parse(src) {
  const tokens = tokenize(src);
  if (!tokens?.length) return null;
  let i = 0;
  const units = new Set();
  const peek = () => tokens[i];
  const isOp = (v) => peek()?.kind === 'op' && peek().value === v;
  const fail = () => { throw new Error(BAD(src)); };

  function sum() {
    let node = product();
    while (isOp('+') || isOp('-')) node = { op: tokens[i++].value, a: node, b: product() };
    return node;
  }
  function product() {
    let node = unary();
    while (isOp('*') || isOp('/')) node = { op: tokens[i++].value, a: node, b: unary() };
    return node;
  }
  function unary() {
    if (isOp('-')) { i++; return { op: 'neg', a: unary() }; }
    if (isOp('+')) { i++; return unary(); }
    const base = atom();
    if (isOp('^')) { i++; return { op: '^', a: base, b: unary() }; }
    return base;
  }
  function atom() {
    const tok = tokens[i++];
    if (!tok) fail();
    if (tok.kind === 'num') {
      if (tok.unit) units.add(tok.unit);
      return { num: tok.value };
    }
    if (tok.kind === 'color') return { color: tok.value };
    if (tok.kind === 'op' && tok.value === '(') {
      const node = sum();
      if (!isOp(')')) fail();
      i++;
      return node;
    }
    if (tok.kind === 'id') {
      const name = tok.value.toLowerCase();
      if (name === 't') return { t: true };
      if (name === 'pi') return { num: Math.PI };
      if (DRAW_FUNCS[name] && isOp('(')) return drawLeaf(name);
      const arity = TIME_FUNCS[name] ?? MATH_FUNCS[name];
      if (arity === undefined || !isOp('(')) fail();
      i++;
      const args = [];
      if (!isOp(')')) {
        args.push(sum());
        while (isOp(',')) { i++; args.push(sum()); }
      }
      if (!isOp(')')) fail();
      i++;
      const [lo, hi] = Array.isArray(arity) ? arity : [arity, arity];
      if (args.length < lo || args.length > hi) fail();
      return { fn: name, args };
    }
    fail();
  }

  // a draw: its arguments are plain numbers (they may carry a unit), written once in canonical form
  function drawLeaf(name) {
    i++;
    const args = [];
    if (!isOp(')')) {
      args.push(sum());
      while (isOp(',')) { i++; args.push(sum()); }
    }
    if (!isOp(')')) fail();
    i++;
    const [lo, hi] = DRAW_FUNCS[name];
    if (args.length < lo || args.length > hi) fail();
    const nums = args.map((a) => {
      if (usesTime(a) || hasDraw(a)) fail();
      const v = evalNode(a, 0, src);
      if (typeof v !== 'number') fail();
      return v;
    });
    const scope = name.endsWith('_all') ? 'global' : 'element';
    const draw = name.startsWith('rand')
      ? { expr: 'rand', min: Math.min(nums[0], nums[1]), max: Math.max(nums[0], nums[1]), scope }
      : { expr: 'pick', values: nums, scope };
    return { draw: { ...draw, text: `${name}(${nums.join(',')})` } };
  }

  const ast = sum();
  if (i !== tokens.length) fail();
  if (units.size > 1) throw new Error('Les valeurs d’un même tirage doivent avoir la même unité');
  return { ast, unit: [...units][0] || '' };
}

function hasDraw(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.draw) return true;
  return [node.a, node.b, ...(node.args || [])].some(hasDraw);
}

function usesTime(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.t || TIME_FUNCS[node.fn]) return true;
  return [node.a, node.b, ...(node.args || [])].some(usesTime);
}

/**
 * The time node of a parameter value, or null if raw does not depend on time (it is then read as before).
 * Throws when the value looks like a time expression but is not a valid one.
 */
export function parseTimeExpr(raw) {
  const src = String(raw).trim();
  const old = src.match(/\b(ramp|ease)\s*\(/i)?.[1].toLowerCase();
  if (old) throw new Error(`« ${old}(…) » s’appelle maintenant « ${RENAMED[old]}(…) »`);
  if (!/\bt\b/i.test(src) && !CALLS.test(src)) return null;
  let parsed;
  try {
    parsed = parse(src);
  } catch (err) {
    // a time function, or t in a sum or a product: a mistake to point out; otherwise a name (a palette called t)
    if (CALLS.test(src) || /\bt\s*[-+*/^]|[-+*/^]\s*t\b/i.test(src)) throw err;
    return null;
  }
  // nothing readable after a time function: « ease_in(0, 1, out: 2) » must not pass for the usual value
  if (!parsed && src.search(CALLS) === 0) throw new Error(BAD(src));
  if (!parsed || !usesTime(parsed.ast)) return null;
  const node = { expr: 'time', src, ast: parsed.ast, ...(parsed.unit ? { unit: parsed.unit } : {}) };
  // a wrong mix (a colour in a sum, a colour and a number in one movement) shows at once, not at the first image
  for (const t of [0, 1]) evalNode(node.ast, t, src, () => 0.5);
  return node;
}

export const isTimeNode = (v) => Boolean(v && typeof v === 'object' && v.expr === 'time');

function hexToRgb(hex) {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));
}

function rgbToHex(rgb) {
  return `#${rgb.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('')}`;
}

/** Where t stands between from and to, as a fraction (0 before, 1 after). */
function window01(t, from = 0, to = 1) {
  if (to <= from) return t >= to ? 1 : 0;
  return Math.max(0, Math.min(1, (t - from) / (to - from)));
}

// the share of the way done, for the share of the time gone
const EASINGS = {
  linear: (u) => u,
  ease_in: (u) => u * u,
  ease_out: (u) => u * (2 - u),
  ease_in_out: (u) => u * u * (3 - 2 * u),
};

function evalNode(node, t, src, drawOf = null) {
  if (node.num !== undefined) return node.num;
  if (node.draw) {
    if (!drawOf) throw new Error(BAD(src));
    return drawOf(node.draw);
  }
  if (node.t) return t;
  if (node.color) return node.color;
  if (node.fn) {
    const args = node.args.map((a) => evalNode(a, t, src, drawOf));
    if (TIME_FUNCS[node.fn]) {
      const [a, b, ...rest] = args;
      if (rest.some((x) => typeof x !== 'number')) throw new Error(BAD(src));
      let k;
      const ease = EASINGS[node.fn];
      if (ease) k = ease(window01(t, rest[0], rest[1]));
      else if (node.fn === 'pingpong') k = 1 - Math.abs(2 * (t - Math.floor(t)) - 1);
      else k = (1 - Math.cos(2 * Math.PI * (rest[0] ?? 1) * t)) / 2;
      if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * k;
      if (typeof a === 'string' && typeof b === 'string') {
        const [ca, cb] = [hexToRgb(a), hexToRgb(b)];
        return rgbToHex(ca.map((c, j) => c + (cb[j] - c) * k));
      }
      throw new Error(BAD(src));
    }
    if (args.some((x) => typeof x !== 'number')) throw new Error(BAD(src));
    return Math[node.fn](...args);
  }
  const a = evalNode(node.a, t, src, drawOf);
  const b = node.b ? evalNode(node.b, t, src, drawOf) : 0;
  if (typeof a !== 'number' || typeof b !== 'number') throw new Error(BAD(src));
  switch (node.op) {
    case 'neg': return -a;
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return b === 0 ? 0 : a / b;
    default: return a ** b;
  }
}

/** The value of a time node at time t: a number, a relative length `{ expr: 'length' }`, or a colour. */
export function atTime(node, t) {
  // with a draw, the value is made per element: a node { expr: 'calc' } that the engine finishes (evalCalc)
  if (hasDraw(node.ast)) return { expr: 'calc', src: node.src, ast: node.ast, t, ...(node.unit ? { unit: node.unit } : {}) };
  const v = evalNode(node.ast, t, node.src);
  if (typeof v === 'number') {
    const n = Number.isFinite(v) ? Math.round(v * 1e9) / 1e9 : 0;
    return node.unit ? { expr: 'length', value: n, unit: node.unit } : n;
  }
  return v;
}

/** The value of a node { expr: 'calc' } (a time expression with draws), `drawOf(draw)` giving each draw's number. */
export function evalCalc(node, drawOf) {
  const v = evalNode(node.ast, node.t, node.src, drawOf);
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e9) / 1e9 : v;
}

/** The value itself, with every time node inside replaced by its value at time t. */
function resolveDeep(val, t) {
  if (isTimeNode(val)) return atTime(val, t);
  if (Array.isArray(val)) {
    const out = val.map((v) => resolveDeep(v, t));
    return out.some((v, i) => v !== val[i]) ? out : val;
  }
  if (val && typeof val === 'object') {
    let out = null;
    for (const [k, v] of Object.entries(val)) {
      const r = resolveDeep(v, t);
      if (r !== v) (out ||= { ...val })[k] = r;
    }
    return out || val;
  }
  return val;
}

// what a time expression may change in a program: the model, the camera that looks at it (camera(…)), its lights
// (LIGHT::*) and the place around it (BACKGROUND::*); ANIM::hue turns the colours of the rules, shapes, palettes and table,
// not those of the socle, which stays as it is
const MODEL_KEYS = ['morph', 'unfold', 'scale', 'shapes', 'faceRules', 'edgeRules', 'vertexRules', 'paletteAdjust', 'materials', 'socle', 'table'];
const TIMED_KEYS = [...MODEL_KEYS, 'camera', 'lights', 'background'];
const COLOURED_KEYS = ['shapes', 'faceRules', 'edgeRules', 'vertexRules', 'palettes', 'table'];

function hasTime(val) {
  if (isTimeNode(val)) return true;
  if (Array.isArray(val)) return val.some(hasTime);
  if (val && typeof val === 'object') return Object.values(val).some(hasTime);
  return false;
}

/** Whether the program has a value that changes with time: in the model, the camera, the lights or the place. */
export function programUsesTime(program) {
  return TIMED_KEYS.some((k) => hasTime(program[k]));
}

/** Whether the model itself changes with time, colours included, so that each image needs its own. */
export function modelUsesTime(program) {
  return MODEL_KEYS.some((k) => hasTime(program[k])) || Boolean(program.anim?.hue);
}

/** Whether the code of the socle itself follows t (its colour, its size…): else it stays as at the last moment. */
export function socleUsesTime(program) {
  return hasTime(program?.socle);
}

/** Whether the camera moves over the animation: a time expression in camera(…). */
export function cameraUsesTime(program) {
  return hasTime(program?.camera);
}

/** Whether a light changes over the animation: a time expression in a LIGHT::* directive. */
export function lightsUseTime(program) {
  return hasTime(program?.lights);
}

/** The LIGHT::* settings at time t, as plain values, kept within the limits of the directives. */
export function lightsAtTime(lights = {}, t = 0) {
  const out = { ...resolveDeep(lights, t) };
  for (const lamp of ['key', 'fill']) {
    const [intensity, elevation] = [`${lamp}Intensity`, `${lamp}Elevation`];
    if (out[intensity] !== undefined) out[intensity] = Math.max(0, out[intensity]);
    if (out[elevation] !== undefined) out[elevation] = Math.max(-89, Math.min(89, out[elevation]));
  }
  return out;
}

/** Whether what lights the model changes over the animation: its lamps, or the place around it (BACKGROUND::*). */
export function stageUsesTime(program) {
  return lightsUseTime(program) || Boolean(program?.background?.place && hasTime(program.background));
}

/** The place around the model at time t: { place, turn (degrees), light, blur }, or null in the plain studio. */
export function backgroundAtTime(background, t = 0) {
  if (!background?.place) return null;
  const { place, turn = 0, light = 1, blur = 0 } = resolveDeep(background, t);
  return { place, turn, light: Math.max(0, Math.min(10, light)), blur: Math.max(0, Math.min(1, blur)) };
}

/**
 * What lights the model at time t: { lights, background }. A place brings its own light: the lamps of the studio go
 * out, except one that a LIGHT::* line sets.
 */
export function stageAtTime(program, t = 0) {
  const lights = lightsAtTime(program?.lights, t);
  const background = backgroundAtTime(program?.background, t);
  if (background) {
    for (const lamp of ['key', 'fill']) {
      if (!Object.keys(lights).some((k) => k.startsWith(lamp))) lights[`${lamp}Intensity`] = 0;
    }
  }
  return { lights, background };
}

/** POLYHEDRA::scale at time t: three plain numbers within the limits of the directive, or null without a stretch. */
export function scaleAtTime(scale, t = 0) {
  if (!Array.isArray(scale)) return null;
  return resolveDeep(scale, t).map((k) => Math.max(0.05, Math.min(20, k)));
}

/** The amount of POLYHEDRA::morph at time t, from 0 (the base) to 1 (the other polyhedron). */
export function morphAmountAtTime(morph, t = 0) {
  return Math.max(0, Math.min(1, resolveDeep(morph, t).amount));
}

/** The amount of POLYHEDRA::unfold at time t, from 0 (the closed polyhedron, or no directive) to 1 (its flat net). */
export function unfoldAmountAtTime(unfold, t = 0) {
  return unfold ? Math.max(0, Math.min(1, resolveDeep(unfold, t).amount)) : 0;
}

/** The program at time t (0 to 1): the same program, its time expressions replaced by their values. */
export function programAtTime(program, t = 0) {
  let out = null;
  for (const k of TIMED_KEYS) {
    const r = resolveDeep(program[k], t);
    if (r !== program[k]) (out ||= { ...program })[k] = r;
  }
  // ANIM::hue: every colour turned round the hue circle, once (the program given back no longer has it)
  const hue = program.anim?.hue;
  if (hue !== undefined) {
    out ||= { ...program };
    const turn = turnAt(hue, t);
    if (typeof turn === 'number' && turn) for (const k of COLOURED_KEYS) out[k] = turnColors(out[k], turn);
    out.anim = { ...program.anim };
    delete out.anim.hue;
  }
  return out || program;
}

/** The turn of the model on itself at time t, in degrees: ANIM::turn = 360 turns by 360 × t; an expression gives it. */
export function turnAt(turn, t) {
  if (!turn) return 0;
  if (typeof turn === 'number') return turn * t;
  const v = atTime(turn, t);
  return typeof v === 'number' ? v : 0;
}

/** The time of image i of an animation: from 0 to 1; a loop stops one step before 1, which is image 0 again. */
export function frameTime(i, frames, loop = false) {
  if (frames <= 1) return 0;
  return loop ? i / frames : i / (frames - 1);
}
