/**
 * Walls of a twisted shape. Between two layers, a twist makes a straight side lean one way at one end and the other way
 * at the other end: in two triangles, the wall folds sharply along its diagonal, and the folds of the layers make teeth.
 * The sides are cut into parts, few enough degrees apart to look smooth.
 *
 * The faces keep their four corners: only their triangles know the parts, so that edges, caps and the operations that
 * follow do not change.
 */

/** Angle (°) that a wall may turn by from one part of a side to the next. */
const MAX_FOLD = 10;
const MAX_PARTS = 24;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Parts to cut each side into, the same for all the layers: one number per side, or null for walls that stay whole
 * (no twist, or a single layer: its two flat triangles are then what was asked for).
 * rings: indices of `vertices`, layer by layer, all of the same length.
 */
export function wallParts(vertices, rings, steps, twist) {
  if (steps < 2 || Math.abs(twist) < 1e-6) return null;
  return rings[0].map((_, i) => {
    const j = (i + 1) % rings[0].length;
    let fold = 0;
    for (let k = 1; k < rings.length; k++) {
      const [p, q, r, s] = [rings[k - 1][i], rings[k - 1][j], rings[k][j], rings[k][i]].map((v) => vertices[v]);
      const side = sub(q, p).map((x, axis) => x + r[axis] - s[axis]);
      const start = cross(side, sub(s, p));
      const end = cross(side, sub(r, q));
      fold = Math.max(fold, Math.atan2(Math.hypot(...cross(start, end)), dot(start, end)));
    }
    // the wall turns faster in the middle of the side than at its ends
    const fastest = fold < Math.PI ? (2 * Math.tan(fold / 2) * 180) / Math.PI : Infinity;
    return Math.max(1, Math.min(MAX_PARTS, Math.ceil(fastest / MAX_FOLD - 1e-6)));
  });
}

/** Points added to a list of vertices, so that triangulating it again finds them instead of adding others. */
const added = new WeakMap();

/** The points of the side a → b cut into parts, ends included; they are added to `vertices` the first time. */
function pointsAlong(vertices, a, b, parts) {
  if (!added.has(vertices)) added.set(vertices, new Map());
  const known = added.get(vertices);
  const [from, to] = a < b ? [a, b] : [b, a];
  const key = `${from}_${to}_${parts}`;
  if (!known.has(key)) {
    const p = vertices[from];
    const d = sub(vertices[to], p);
    known.set(key, Array.from({ length: parts - 1 }, (_, k) => {
      vertices.push(p.map((x, axis) => x + (d[axis] * (k + 1)) / parts));
      return vertices.length - 1;
    }));
  }
  const inside = known.get(key);
  return { key, points: a < b ? [a, ...inside, b] : [a, ...[...inside].reverse(), b] };
}

/**
 * Triangles of a wall [p, q, r, s] whose sides p–q and s–r are cut into `face.parts`.
 * `splits` holds the cut sides that only one wall has used so far (see closeSplit).
 */
export function splitWall(vertices, face, splits) {
  const [p, q, r, s] = face.indices;
  const near = pointsAlong(vertices, p, q, face.parts);
  const far = pointsAlong(vertices, r, s, face.parts);
  for (const { key, points } of [near, far]) {
    if (!splits.delete(key)) splits.set(key, { points, face });
  }
  const low = near.points;
  const high = [...far.points].reverse();
  const length = (a, b) => Math.hypot(...sub(vertices[a], vertices[b]));
  const triangles = [];
  for (let k = 0; k < face.parts; k++) {
    const [a, b, c, d] = [low[k], low[k + 1], high[k + 1], high[k]];
    if (length(a, c) <= length(b, d)) triangles.push([a, b, c], [a, c, d]);
    else triangles.push([a, b, d], [b, c, d]);
  }
  return triangles;
}

/** Where a cut side meets a face that keeps it whole (a cap, the next face): flat triangles between the two. */
export function closeSplit({ points, face }) {
  const { material, color, ruleKey = null } = face;
  const [a, ...others] = points;
  return others.slice(1).map((c, k) => ({ a, b: c, c: others[k], material, color, ruleKey }));
}
