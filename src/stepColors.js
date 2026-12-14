/**
 * Colours that vary along the steps of an operation (`stepColor`) or around a face (`cornerColor`).
 */

import { evalRandomExpr, isRandomExpr, seededUnitFloat } from './rng.js';
import { colorOfNode, isColorNode, mixHsb } from './colorAdjust.js';

/** Steps of an operation that has a `stepColor` and neither `steps` nor twist. */
export const DEFAULT_STRIPES = 6;

/** `stepped: true`: the steps make a staircase instead of a slope. The studio writes the value as text. */
export function isStepped(op) {
  return String(op.stepped) === 'true';
}

/** Number of steps of an extrusion. */
export function extrudeSteps(op, hasStepColor) {
  if (isStepped(op) && !(op.steps > 1)) return DEFAULT_STRIPES;
  return op.steps ?? (Math.abs(op.twist ?? op.angle ?? 0) > 0 ? 6 : hasStepColor ? DEFAULT_STRIPES : 1);
}

/** `cycle(...)` and `gradient(...)` only make sense where there are steps. */
export function isStepExpr(val) {
  return isRandomExpr(val) && (val.expr === 'cycle' || val.expr === 'gradient');
}

function parseHex(color) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color).trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/**
 * Colour at `t` (0..1) along a list of evenly spaced colours: mixed in RGB, or with `space: 'hsb'` in hue, saturation
 * and brightness, the hue turning by `path` (short, up or down).
 */
export function mixColors(colors, t, { space, path } = {}) {
  const x = Math.max(0, Math.min(1, t)) * (colors.length - 1);
  const i = Math.min(Math.floor(x), colors.length - 2);
  if (colors.length < 2) return colors[0];
  const a = parseHex(colors[i]);
  const b = parseHex(colors[i + 1]);
  const u = x - i;
  if (space === 'hsb') return mixHsb(colors[i], colors[i + 1], u, path);
  if (!a || !b) return u < 0.5 ? colors[i] : colors[i + 1];
  return `#${a.map((v, k) => Math.round(v + (b[k] - v) * u).toString(16).padStart(2, '0')).join('')}`;
}

/** A colour of a list: a colour adjusted, color(#hex, hue: 30) or color(bright: -0.3), is made from ctx.current. */
function made(c, ctx) {
  return isColorNode(c) ? colorOfNode(c, ctx.current ?? DEFAULT_CURRENT) : c;
}
const DEFAULT_CURRENT = '#5b8def';

function listOf(val, ctx) {
  const raw = val.values?.length ? val.values : ctx.palettes?.[val.palette];
  return (raw || [])
    .map((v, i) => made(evalRandomExpr(v, { ...ctx, key: `${ctx.key}.${i}` }), ctx))
    .filter((c) => c !== undefined && c !== null)
    .map(String);
}

/**
 * Turn a colour parameter into { at(step, steps), back, front }: one colour per step, and those of both ends.
 * `ctx.current`: the current colour of the rule, for the colours adjusted without a colour of their own.
 * `perStep`: pick() draws at every step, and spread() never draws the same colour twice in a row.
 */
export function colorPainter(val, ctx, { perStep = false } = {}) {
  if (val === undefined || val === null || val === '') return null;
  const flat = (c) => ({ at: () => c, back: c, front: c });
  if (!isRandomExpr(val)) return flat(String(val));
  if (isColorNode(val)) return flat(made(val, ctx));

  if (val.expr === 'cycle' || val.expr === 'gradient') {
    const list = listOf(val, ctx);
    if (!list.length) return null;
    if (val.expr === 'cycle') return { at: (k) => list[k % list.length], back: list[0], front: list[0] };
    return {
      at: (k, n) => mixColors(list, n > 1 ? k / (n - 1) : 1, val),
      back: list[0],
      front: list[list.length - 1],
    };
  }

  if (perStep && (val.expr === 'pick' || val.expr === 'spread')) {
    const list = listOf(val, ctx);
    if (!list.length) return null;
    const draw = (k, n) => {
      const scope = val.scope || 'element';
      return Math.min(n - 1, Math.floor(seededUnitFloat({ ...ctx, scope, key: `${ctx.key}:${k}` }) * n));
    };
    const drawn = [];
    const index = (k) => {
      for (let i = drawn.length; i <= k; i++) {
        const other = val.expr === 'spread' && i > 0 && list.length > 1;
        drawn.push(other ? (drawn[i - 1] + 1 + draw(i, list.length - 1)) % list.length : draw(i, list.length));
      }
      return drawn[k];
    };
    return { at: (k) => list[index(k)], back: list[index(0)], front: list[index(0)] };
  }

  const c = made(evalRandomExpr(val, ctx), ctx);
  return c === undefined ? null : flat(String(c));
}

/** Closed polygon cut at the middle of its sides: `owner[s]` is the corner that segment s -> s+1 belongs to. */
export function splitAtMidSides(points, corners, crossingOf) {
  const out = [];
  const owner = [];
  const n = points.length;
  for (let i = 0; i < corners; i++) {
    const from = crossingOf((i - 1 + corners) % corners);
    const to = crossingOf(i);
    const a = points[from];
    const b = points[(from + 1) % n];
    out.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    owner.push(i);
    const count = ((to - from + n) % n) || n;
    for (let k = 1; k <= count; k++) {
      out.push(points[(from + k) % n]);
      owner.push(i);
    }
  }
  return { points: out, owner };
}
