/**
 * Time in the parameters of an animation (ANIM::*): `t` goes from 0 to 1 over the animation.
 *
 *   height: 0.1e + 0.2e * t          arithmetic: + - * / ^, parentheses, pi, sin, cos, abs, min, max, sqrt
 *   height: ramp(0.1e, 0.3e)         from a to b, at constant speed
 *   height: ease(0.1e, 0.3e)         from a to b, starting and stopping gently
 *   height: ramp(0.1e, 0.3e, 0.2, 0.6)   only between t = 0.2 and t = 0.6, still before and after
 *   outset: pingpong(0, 0.2e)        from a to b and back
 *   scale: wave(0.8, 1.2, 3)         from a to b and back, gently, three times
 *   color: ramp(#ff0000, #0000ff)    colours too, in ramp, ease, pingpong and wave
 *
 * A length unit (`e`, `a`) applies to the whole result: `0.1e + 0.2e * t` is a length in edges. A value with a time
 * expression is a node `{ expr: 'time', src, ast, unit }`, which `atTime` (and `programAtTime`) turn into a plain value.
 */

const TIME_FUNCS = { ramp: [2, 4], ease: [2, 4], pingpong: [2, 2], wave: [2, 3] };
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

  const ast = sum();
  if (i !== tokens.length) fail();
  if (units.size > 1) throw new Error('Les valeurs d’un même tirage doivent avoir la même unité');
  return { ast, unit: [...units][0] || '' };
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
  if (!/\bt\b|\b(?:ramp|ease|pingpong|wave)\s*\(/i.test(src)) return null;
  let parsed;
  try {
    parsed = parse(src);
  } catch (err) {
    // a time function, or t in a sum or a product: a mistake to point out; otherwise a name (a palette called t)
    if (/\b(?:ramp|ease|pingpong|wave)\s*\(/i.test(src) || /\bt\s*[-+*/^]|[-+*/^]\s*t\b/i.test(src)) throw err;
    return null;
  }
  if (!parsed || !usesTime(parsed.ast)) return null;
  const node = { expr: 'time', src, ast: parsed.ast, ...(parsed.unit ? { unit: parsed.unit } : {}) };
  // a wrong mix (a colour in a sum, a colour and a number in one ramp) shows at once, not at the first image
  atTime(node, 0);
  atTime(node, 1);
  return node;
}

const isTimeNode = (v) => Boolean(v && typeof v === 'object' && v.expr === 'time');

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

function evalNode(node, t, src) {
  if (node.num !== undefined) return node.num;
  if (node.t) return t;
  if (node.color) return node.color;
  if (node.fn) {
    const args = node.args.map((a) => evalNode(a, t, src));
    if (TIME_FUNCS[node.fn]) {
      const [a, b, ...rest] = args;
      if (rest.some((x) => typeof x !== 'number')) throw new Error(BAD(src));
      let k;
      if (node.fn === 'ramp') k = window01(t, rest[0], rest[1]);
      else if (node.fn === 'ease') {
        const u = window01(t, rest[0], rest[1]);
        k = u * u * (3 - 2 * u);
      } else if (node.fn === 'pingpong') k = 1 - Math.abs(2 * (t - Math.floor(t)) - 1);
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
  const a = evalNode(node.a, t, src);
  const b = node.b ? evalNode(node.b, t, src) : 0;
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
  const v = evalNode(node.ast, t, node.src);
  if (typeof v === 'number') {
    const n = Number.isFinite(v) ? Math.round(v * 1e9) / 1e9 : 0;
    return node.unit ? { expr: 'length', value: n, unit: node.unit } : n;
  }
  return v;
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

/** Whether the program has a parameter that changes with time. */
export function programUsesTime(program) {
  const visit = (val) => {
    if (isTimeNode(val)) return true;
    if (Array.isArray(val)) return val.some(visit);
    if (val && typeof val === 'object') return Object.values(val).some(visit);
    return false;
  };
  return ['shapes', 'faceRules', 'edgeRules', 'vertexRules', 'paletteAdjust'].some((k) => visit(program[k]));
}

/** The program at time t (0 to 1): the same program, its time expressions replaced by their values. */
export function programAtTime(program, t = 0) {
  let out = null;
  for (const k of ['shapes', 'faceRules', 'edgeRules', 'vertexRules', 'paletteAdjust']) {
    const r = resolveDeep(program[k], t);
    if (r !== program[k]) (out ||= { ...program })[k] = r;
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
