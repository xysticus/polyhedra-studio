/**
 * Lengths relative to the polyhedron: `0.2e` (mean edge of the polyhedron, so that the pieces of all faces, edges
 * and vertices fit together) and `0.8a` (apothem: from the centre of a face to its sides).
 * In the program: { expr: 'length', value, unit }, or a random expression with a `unit`.
 */

const LENGTHS = new Set(['height', 'depth', 'thickness', 'outset', 'radius', 'bevel', 'fillet', 'spacing', 'major', 'minor', 'arc', 'extend', 'x', 'y', 'tile']);
const BORDERS = { inset: ['ratio'], hollow: ['ratio'], frame: ['ratio'] };
const OFFSETS = {
  extrude: ['scale', 'baseScale', 'scaleX', 'scaleY'],
  twist: ['scale', 'baseScale', 'scaleX', 'scaleY'],
  pyramid: ['baseScale'],
  frame: ['scale', 'baseScale', 'holeScale'],
  hollow: ['scale'],
};

/**
 * What a relative length means for a parameter:
 *  - 'length': a plain distance
 *  - 'border': the width of a border, for a ratio of the face
 *  - 'offset': by how much the sides move outwards (+) or inwards (-), for a scale
 *  - null: the parameter does not accept one
 */
export function lengthRole(kind, type, key) {
  if (LENGTHS.has(key)) return 'length';
  if (kind !== 'face') return null;
  if (BORDERS[type]?.includes(key)) return 'border';
  if (OFFSETS[type]?.includes(key)) return 'offset';
  return null;
}

const GROWN = 0.2; // a face whose nearest side is at least 0.2e from its centre has its full lengths

/**
 * How much of its lengths a face takes while the polyhedron turns into another one (POLYHEDRA::morph), from 0 to 1: a face
 * being born would otherwise carry an extrusion as high as that of the others, a needle.
 */
export function growthOf(vertices, face, edgeUnit) {
  return Math.min(1, ...sideDistances(vertices, face).map((d) => d / (GROWN * edgeUnit)));
}

/** An operation with the lengths written without a unit multiplied by `growth` (those in `e` follow the unit). */
export function grownOp(op, growth) {
  if (growth === 1) return op;
  return Object.fromEntries(Object.entries(op).map(([k, v]) => [k, typeof v === 'number' && LENGTHS.has(k) ? v * growth : v]));
}

/** Parameters worked out after the others, because they are relative to a face already resized by them. */
export function isDependentKey(type, key) {
  return (type === 'frame' && (key === 'ratio' || key === 'holeScale')) || (type === 'hollow' && key === 'scale');
}

/** Apothem of the face that `key` rescales, given the other parameters of `op`. */
function apothemFor(op, key, apothem) {
  const num = (v, d) => (typeof v === 'number' && v > 0 ? v : d);
  if (op.type === 'frame' && (key === 'ratio' || key === 'holeScale')) return apothem * num(op.scale, 1);
  if (op.type === 'hollow' && key === 'scale') return apothem * (1 - Math.min(0.95, num(op.ratio, 0)));
  return apothem;
}

/**
 * Number meant by `value` `unit` for the parameter `key` of `op`.
 * lengths: { e, a, ring } = mean edge of the polyhedron, apothem of the base face, apothem of the active face.
 */
export function lengthToNumber(op, key, value, unit, lengths, kind = 'face') {
  const dist = value * (unit === 'a' ? lengths.a : lengths.e);
  const role = lengthRole(kind, op.type, key);
  if (role === 'length' || !role) return dist;
  const ring = lengths.ring ?? lengths.a;
  const apothem = apothemFor(op, key, ring) || 1;
  if (role === 'border') return dist / apothem;
  if (op.type === 'frame' && key === 'holeScale') return (ring + dist) / apothem;
  return 1 + dist / apothem;
}

/** The reverse of lengthToNumber. */
export function numberToLength(op, key, number, unit, lengths, kind = 'face') {
  const one = (unit === 'a' ? lengths.a : lengths.e) || 1;
  const role = lengthRole(kind, op.type, key);
  if (role === 'length' || !role) return number / one;
  const ring = lengths.ring ?? lengths.a;
  const apothem = apothemFor(op, key, ring) || 1;
  if (role === 'border') return (number * apothem) / one;
  if (op.type === 'frame' && key === 'holeScale') return (number * apothem - ring) / one;
  return ((number - 1) * apothem) / one;
}

const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

/** Mean edge of a polyhedron, each edge counted once. */
export function meanEdge(vertices, faces) {
  const seen = new Set();
  let sum = 0;
  for (const f of faces) {
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (seen.has(key)) return;
      seen.add(key);
      sum += dist(vertices[a], vertices[b]);
    });
  }
  return sum / (seen.size || 1);
}

/** Distances from the centre of a face to its sides. */
function sideDistances(vertices, face) {
  const n = face.length;
  const c = [0, 1, 2].map((k) => face.reduce((sum, vi) => sum + vertices[vi][k], 0) / n);
  return face.flatMap((vi, i) => {
    const p = vertices[vi];
    const q = vertices[face[(i + 1) % n]];
    const side = dist(p, q);
    if (side < 1e-9) return [];
    const d = [0, 1, 2].map((k) => (q[k] - p[k]) / side);
    const t = [0, 1, 2].reduce((acc, k) => acc + (c[k] - p[k]) * d[k], 0);
    return [dist(c, [0, 1, 2].map((k) => p[k] + t * d[k]))];
  });
}

/** Mean distance from the centre of a face to its sides. */
export function faceApothem(vertices, face) {
  return sideDistances(vertices, face).reduce((sum, d) => sum + d, 0) / face.length;
}
