/**
 * Deterministic seeded PRNG & random expression evaluator for Hedra DSL.
 * Uses FNV-1a 32-bit hashing + SplitMix32 so every (seed, scope, kind, elemIdx, opIdx, paramKey)
 * gets its own independent deterministic stream — editing one parameter never shifts another's random values.
 */

import { isDependentKey, lengthToNumber } from './lengths.js';
import { evalCalc } from './timeExpr.js';

export function hashString32(str) {
  let h = 0x811c9dc5;
  const s = String(str ?? '0');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function splitmix32(seed) {
  let a = (seed >>> 0) + 0x9e3779b9;
  a = Math.imul(a ^ (a >>> 16), 0x21f0aaad);
  a = Math.imul(a ^ (a >>> 15), 0x735a2d97);
  return ((a ^ (a >>> 15)) >>> 0) / 4294967296;
}

/**
 * Derive a deterministic uniform float in [0, 1) for a specific parameter evaluation.
 */
export function seededUnitFloat({ seed = 0, scope = 'element', kind = 'face', elemIdx = 0, opIdx = 0, key = '' }) {
  const base = typeof seed === 'number' && Number.isFinite(seed) ? (seed | 0) >>> 0 : hashString32(seed);
  const idxPart = scope === 'global' ? 'global' : `${elemIdx}`;
  const keyHash = hashString32(`${kind}:${idxPart}:${opIdx}:${key}`);
  return splitmix32((base ^ Math.imul(keyHash, 0x9e3779b1)) >>> 0);
}

/** Not a plain value: a draw, or a relative length (`0.2e`, see lengths.js). */
export function isRandomExpr(val) {
  return Boolean(val && typeof val === 'object' && typeof val.expr === 'string');
}

/**
 * Deterministic assignment of 0..n-1 to items so that neighbours differ, as far as n allows.
 * `hard[i]`: items that should differ from i (shared edge); `soft[i]`: that should if possible (shared corner).
 */
export function spreadIndices(hard, soft, n, seed = 0, kind = 'face') {
  const size = hard.length;
  if (n <= 1) return new Array(size).fill(0);
  const rnd = (i, round, key) => seededUnitFloat({ seed, kind: `spread:${kind}`, elemIdx: i, opIdx: round, key });
  let best = null;
  // Big geodesic shells: one quick pass in random order
  const small = size <= 300;

  for (let round = 0; round < (small ? 8 : 1); round++) {
    const out = new Array(size).fill(-1);
    const count = new Array(n).fill(0);
    const cost = (i, c) => {
      let sum = count[c] * 1e-3 + rnd(i, round, `c${c}`) * 1e-4;
      for (const j of hard[i]) if (out[j] === c) sum += 1000;
      for (const j of soft[i]) if (out[j] === c) sum += 1;
      return sum;
    };
    const assign = (i) => {
      if (out[i] >= 0) count[out[i]]--;
      let pick = 0;
      let low = Infinity;
      for (let c = 0; c < n; c++) {
        const v = cost(i, c);
        if (v < low) { low = v; pick = c; }
      }
      out[i] = pick;
      count[pick]++;
    };
    // Most constrained first, then a few repair passes
    const rank = hard.map((_, i) => rnd(i, round, 'o'));
    const order = hard.map((_, i) => i).sort((a, b) => rank[a] - rank[b]);
    if (!small) order.forEach(assign);
    const left = new Set(small ? order : []);
    while (left.size) {
      let pick = -1;
      let top = -1;
      for (const i of left) {
        const sat = new Set(hard[i].map((j) => out[j]).filter((c) => c >= 0)).size * 100 + hard[i].length;
        if (sat > top) { top = sat; pick = i; }
      }
      left.delete(pick);
      assign(pick);
    }
    for (let pass = 0; pass < 20; pass++) {
      const before = out.join();
      for (const i of order) assign(i);
      if (out.join() === before) break;
    }
    let score = 0;
    for (let i = 0; i < size; i++) {
      for (const j of hard[i]) if (out[j] === out[i]) score += 1000;
      for (const j of soft[i]) if (out[j] === out[i]) score += 1;
    }
    if (!best || score < best.score) best = { score, out };
    if (score === 0) break;
  }
  return best.out;
}

/**
 * Evaluate a constant or random expression object into a concrete number or string.
 */
export function evalRandomExpr(val, ctx, { clamp = null, integer = false, fallback = undefined } = {}) {
  if (!isRandomExpr(val)) {
    return val !== undefined ? val : fallback;
  }
  const u = seededUnitFloat({
    seed: ctx.seed ?? 0,
    scope: val.scope || 'element',
    kind: ctx.kind || 'face',
    elemIdx: ctx.elemIdx ?? 0,
    opIdx: ctx.opIdx ?? 0,
    key: ctx.key || '',
  });

  let out;
  let unit = val.unit;
  if (val.expr === 'length') {
    out = Number(val.value);
  } else if (val.expr === 'rand') {
    const lo = Number(val.min);
    const hi = Number(val.max);
    out = lo + u * (hi - lo);
  } else if (val.expr === 'jitter') {
    const base = Number(val.base);
    const delta = Math.abs(Number(val.delta));
    out = base + (u * 2 - 1) * delta;
  } else if (val.expr === 'calc') {
    // a time expression with draws, at its time: the first draw is the one the parameter would make alone (so a film
    // ends on the model itself); the same draw written twice is the same number, another draw its own
    const order = new Map();
    out = evalCalc(val, (draw) => {
      if (!order.has(draw.text)) order.set(draw.text, order.size);
      const n = order.get(draw.text);
      const du = seededUnitFloat({
        seed: ctx.seed ?? 0,
        scope: draw.scope || 'element',
        kind: ctx.kind || 'face',
        elemIdx: ctx.elemIdx ?? 0,
        opIdx: ctx.opIdx ?? 0,
        key: n ? `${ctx.key || ''}#${n}` : ctx.key || '',
      });
      if (draw.expr === 'rand') return draw.min + du * (draw.max - draw.min);
      return draw.values[Math.min(draw.values.length - 1, Math.floor(du * draw.values.length))];
    });
  } else if (val.expr === 'color') {
    return val; // a colour adjusted: made by the engine, which knows the current colour (colorAdjust.js)
  } else if (val.expr === 'pick' || val.expr === 'spread') {
    let list = Array.isArray(val.values) ? val.values : null;
    if ((!list || list.length === 0) && val.palette && ctx.palettes) {
      const pal = ctx.palettes[val.palette];
      if (Array.isArray(pal) && pal.length > 0) list = pal;
    }
    if (!list || list.length === 0) return fallback;
    const spreadIdx = val.expr === 'spread' ? ctx.spread?.(list.length) : null;
    out = spreadIdx != null ? list[spreadIdx] : list[Math.min(list.length - 1, Math.floor(u * list.length))];
  } else {
    return fallback;
  }

  if (out?.expr === 'length') {
    unit = out.unit;
    out = Number(out.value);
  }
  if (unit && typeof out === 'number') out = ctx.toNumber ? ctx.toNumber(out, unit) : out;

  if (typeof out === 'number') {
    if (integer) out = Math.round(out);
    if (clamp) out = Math.max(clamp[0], Math.min(clamp[1], out));
  }
  return out;
}

const INT_KEYS = new Set(['steps', 'round', 'bevelSteps', 'holeSides', 'sides', 'segments', 'tubeSegments', 'flutes', 'count']);

const PARAM_CLAMPS = {
  steps: [1, 64],
  round: [0, 3],
  roundSize: [0.02, 1.0],
  bevel: [0, 0.2],
  bevelSteps: [1, 24],
  holeSides: [3, 64],
  sides: [3, 48],
  segments: [4, 48],
  tubeSegments: [5, 24],
  aspect: [0.1, 5.0],
  star: [0.15, 2.0],
  flutes: [3, 32],
  midScale: [0.1, 4.0],
  count: [1, 40],
  spacing: [0.005, 1.0],
  stretch: [0.25, 3.0],
  margin: [0.0, 0.45],
  vary: [0, 1],
  depth: [0.004, 0.25],
  scale: [0.05, 3.0],
  scaleX: [0.0, 3.0],
  scaleY: [0.0, 3.0],
  ratio: [0.02, 0.95],
  thickness: [0.005, 1.0],
  radius: [0.003, 0.5],
  major: [0.004, 0.3],
  minor: [0.002, 0.15],
  metalness: [0, 1],
  roughness: [0.01, 1],
  clearcoat: [0, 1],
  clearcoatRoughness: [0.01, 1],
  transmission: [0, 1],
  ior: [1.0, 2.5],
  emissive: [0, 20],
  grain: [0, 1],
  chips: [0, 1],
  rust: [0, 1],
  wood: [0, 1],
  figure: [0, 1],
  knots: [0, 1],
  aged: [0, 1],
  textureAngle: [0, 180],
  textureScale: [0.2, 5],
};

/**
 * Resolve all random expressions inside an operation object for a specific (kind, elemIdx, opIdx).
 * Fast-path: returns the original `op` untouched if no field contains a random expression.
 */
export function resolveOpParams(op, { seed = 0, palettes = null, kind = 'face', elemIdx = 0, opIdx = 0, spread = null, lengths = null }) {
  if (!op || typeof op !== 'object') return op;
  let hasRand = false;
  for (const v of Object.values(op)) {
    if (isRandomExpr(v)) {
      hasRand = true;
      break;
    }
  }
  if (!hasRand) return op;

  const resolved = { ...op };
  const entries = Object.entries(op);
  if (op.type === 'frame' || op.type === 'hollow') {
    entries.sort(([a], [b]) => Number(isDependentKey(op.type, a)) - Number(isDependentKey(op.type, b)));
  }
  let units = null;
  for (const [k, v] of entries) {
    // several colours, resolved by the engine (see stepColors.js)
    if (!isRandomExpr(v) || k === 'stepColor' || k === 'cornerColor') continue;
    let relative = false;
    const toNumber = (value, unit) => {
      relative = true;
      units ||= typeof lengths === 'function' ? lengths() : lengths;
      return units ? lengthToNumber(resolved, k, value, unit, units, kind) : value;
    };
    const ctx = { seed, palettes, kind, elemIdx, opIdx, spread, key: k, toNumber };
    const clamp = PARAM_CLAMPS[k] || null;
    resolved[k] = evalRandomExpr(v, ctx, { integer: INT_KEYS.has(k) });
    if (clamp && typeof resolved[k] === 'number') {
      // a relative length on a big face may well exceed the usual bounds
      const free = relative && k !== 'scale' && k !== 'ratio' && op.type !== 'engrave';
      resolved[k] = Math.max(clamp[0], Math.min(free ? Infinity : clamp[1], resolved[k]));
    }
  }
  return resolved;
}

/**
 * Serialize a random expression AST node back to Hedra DSL text.
 */
export function formatRandomExpr(val, fmtNum = (n) => String(Math.round(n * 10000) / 10000)) {
  if (!isRandomExpr(val)) {
    return typeof val === 'number' ? fmtNum(val) : String(val);
  }
  if (val.expr === 'time' || val.expr === 'color' || val.expr === 'calc') return val.src;
  if (val.unit) {
    const { unit } = val;
    return formatRandomExpr({ ...val, unit: undefined }, (n) => `${fmtNum(n)}${unit}`);
  }
  if (val.expr === 'length') return fmtNum(val.value);
  const isGlobal = val.scope === 'global';
  if (val.expr === 'rand') {
    const fn = isGlobal ? 'rand_all' : 'rand';
    return `${fn}(${fmtNum(val.min)}, ${fmtNum(val.max)})`;
  }
  if (val.expr === 'jitter') {
    if (isGlobal) {
      return `rand_all(${fmtNum(val.base - val.delta)}, ${fmtNum(val.base + val.delta)})`;
    }
    return `${fmtNum(val.base)} +- ${fmtNum(val.delta)}`;
  }
  if (val.expr === 'pick' || val.expr === 'spread') {
    const fn = val.expr === 'spread' ? 'spread' : isGlobal ? 'pick_all' : 'pick';
    if (val.palette) return `${fn}(${val.palette})`;
    return `${fn}(${formatList(val, fmtNum)})`;
  }
  if (val.expr === 'cycle' || val.expr === 'gradient') {
    const options = [val.space && `space: ${val.space}`, val.path && `path: ${val.path}`].filter(Boolean);
    return `${val.expr}(${[val.palette || formatList(val, fmtNum), ...options].join(', ')})`;
  }
  return '';
}

function formatList(val, fmtNum) {
  return (val.values || []).map((x) => formatRandomExpr(x, fmtNum)).join(', ');
}
