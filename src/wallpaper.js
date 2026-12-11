/**
 * The 17 wallpaper groups, for engrave(tile: …, symmetry: …): how the copies of a motif are turned and mirrored in each
 * cell of the tiling.
 * An operation maps the coordinates (u, v) of a point, counted along the two sides of the cell, to
 * (a·u + b·v + tu, c·u + d·v + tv). The cell is a square, or a rhombus of 60° for the groups with turns of a third or a
 * sixth of a turn. The other cells are rectangles, as long as the copies are packed the closest.
 */

const S3 = Math.sqrt(3) / 2;

// square cell
const R2 = [-1, 0, 0, -1, 0, 0]; // half turn
const R4 = [0, -1, 1, 0, 0, 0]; // quarter turn
const MX = [-1, 0, 0, 1, 0, 0]; // mirror, its line upright
const MY = [1, 0, 0, -1, 0, 0]; // mirror, its line across
const C = [1, 0, 0, 1, 0.5, 0.5]; // centring: a second copy in the middle of the cell
const glide = (tu, tv) => [-1, 0, 0, 1, tu, tv];
// rhombic cell, its sides (1, 0) and (1/2, √3/2)
const R6 = [0, -1, 1, 1, 0, 0]; // sixth of a turn
const R3 = [-1, -1, 1, 0, 0, 0]; // third of a turn
const M1 = [-1, -1, 0, 1, 0, 0]; // mirror, its line upright: it goes through every centre of a third of a turn
const M2 = [1, 1, 0, -1, 0, 0]; // mirror along a side of the cell

const GENERATORS = {
  p1: [], p2: [R2], pm: [MX], pg: [glide(0, 0.5)], cm: [MX, C], pmm: [MX, MY], pmg: [R2, glide(0.5, 0)],
  pgg: [R2, glide(0.5, 0.5)], cmm: [MX, MY, C], p4: [R4], p4m: [R4, MX], p4g: [R4, glide(0.5, 0.5)],
  p3: [R3], p3m1: [R3, M1], p31m: [R3, M2], p6: [R6], p6m: [R6, M1],
};

export const WALLPAPER_GROUPS = Object.keys(GENERATORS);

const frac = (x) => {
  const f = x - Math.floor(x);
  return f > 1 - 1e-9 ? 0 : f;
};
const compose = ([a, b, c, d, tu, tv], [e, f, g, h, su, sv]) =>
  [a * e + b * g, a * f + b * h, c * e + d * g, c * f + d * h, frac(a * su + b * sv + tu), frac(c * su + d * sv + tv)];

/** Every operation of the group, within one cell: the generators and all that they make. */
function closure(gens) {
  const out = [[1, 0, 0, 1, 0, 0]];
  const key = (m) => m.map((x) => x.toFixed(6)).join(',');
  const seen = new Set(out.map(key));
  for (let i = 0; i < out.length; i++) {
    for (const g of gens) {
      const m = compose(g, out[i]);
      if (!seen.has(key(m))) {
        seen.add(key(m));
        out.push(m);
      }
    }
  }
  return out;
}

const cache = new Map();

/**
 * The group `name`: its operations, the sides of its cell `basis` ([[x, y], [x, y]], the step being 1), the point `at`
 * (u, v) where the first copy stands, and `gap`, the distance from there to the nearest other copy. That point is the
 * one farthest from all the others, so that nothing makes the copies overlap but their size.
 */
export function wallpaperGroup(name) {
  if (cache.has(name)) return cache.get(name);
  if (!Object.hasOwn(GENERATORS, name)) return null;
  const hex = ['p3', 'p3m1', 'p31m', 'p6', 'p6m'].includes(name);
  const ops = closure(GENERATORS[name]);
  // a square cell when a quarter turn needs it; otherwise the rectangle in which the copies are packed the closest
  const ratios = hex || name.startsWith('p4') ? [1] : Array.from({ length: 17 }, (_, k) => 2 ** ((k - 8) / 8));
  let best = null;
  for (const ratio of ratios) {
    const basis = hex ? [[1, 0], [0.5, S3]] : [[1, 0], [0, ratio]];
    const area = basis[0][0] * basis[1][1] - basis[0][1] * basis[1][0];
    const gapAt = (u, v) => {
      let min = Infinity;
      ops.forEach(([a, b, c, d, tu, tv], k) => {
        // from the first copy to this one, brought back into the neighbouring cells
        const du = frac(a * u + b * v + tu - u), dv = frac(c * u + d * v + tv - v);
        for (let i = -2; i <= 1; i++) for (let j = -2; j <= 1; j++) {
          if (k === 0 && i === 0 && j === 0) continue;
          const x = (du + i) * basis[0][0] + (dv + j) * basis[1][0], y = (du + i) * basis[0][1] + (dv + j) * basis[1][1];
          min = Math.min(min, Math.hypot(x, y));
        }
      });
      return min;
    };
    const N = 48;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const at = [(i + 0.5) / N, (j + 0.5) / N];
      const gap = gapAt(...at);
      const score = gap / Math.sqrt(area);
      if (!best || score > best.score + 1e-9) best = { score, basis, at, gap };
    }
  }
  const { basis, at, gap } = best;
  const group = { ops, basis, at, gap, hex };
  cache.set(name, group);
  return group;
}
