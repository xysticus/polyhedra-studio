/**
 * Triangles of one piece that pass through other triangles of the same piece.
 *
 * Manifold-3D takes each piece it fuses for a clean volume: one that crosses itself (the body of a star polyhedron,
 * the plate of a crossed face) is kept as it is, and called manifold. This test finds them before the union.
 *
 * Each triangle is first shrunk a little towards its centre: triangles that only touch, along a shared edge or at a
 * shared corner, then no longer meet. Two triangles cross if an edge of one goes through the other.
 *
 * Needles are left out: triangles whose width (twice their area over their longest edge) is under NEEDLE times the
 * size of the piece. Manifold leaves such slivers along the rim of a hole it cuts (width ~1e-5 for a model of
 * radius 1), and the float32 rounding of its corners makes two of them pass through each other by a hair. They
 * cross nothing a printer could see; a real crossing (a star polyhedron, a crossed face) is made of triangles of
 * the model's own size, which are still all compared.
 */

const SHRINK = 1e-5;
const NEEDLE = 1e-4;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Does the segment p → q go through the triangle (a, b, c)? (Möller–Trumbore; segments parallel to it excluded) */
function segmentCrosses(p, q, [a, b, c]) {
  const d = sub(q, p);
  const e1 = sub(b, a);
  const e2 = sub(c, a);
  const h = cross(d, e2);
  const det = dot(e1, h);
  // det = segment · normal: a segment (nearly) in the plane of the triangle does not go through it
  if (Math.abs(det) <= 1e-7 * Math.hypot(...d) * Math.hypot(...cross(e1, e2))) return false;
  const s = sub(p, a);
  const u = dot(s, h) / det;
  if (u < 0 || u > 1) return false;
  const k = cross(s, e1);
  const v = dot(d, k) / det;
  if (v < 0 || u + v > 1) return false;
  const t = dot(e2, k) / det;
  return t >= 0 && t <= 1;
}

function trianglesCross(A, B) {
  for (let i = 0; i < 3; i++) {
    if (segmentCrosses(A[i], A[(i + 1) % 3], B) || segmentCrosses(B[i], B[(i + 1) % 3], A)) return true;
  }
  return false;
}

/** `corners`: the corners of the triangles, three by three ([x, y, z]). Returns how many triangles cross another. */
export function countCrossingTriangles(corners) {
  const n = Math.floor(corners.length / 3);
  if (n < 2) return 0;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of corners) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
  }
  const minWidth = NEEDLE * Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const tris = [];
  const boxes = [];
  const kept = [];
  for (let i = 0; i < n; i++) {
    const P = [corners[i * 3], corners[i * 3 + 1], corners[i * 3 + 2]];
    const longest = Math.max(...[0, 1, 2].map((k) => Math.hypot(...sub(P[(k + 1) % 3], P[k]))));
    const width = longest > 0 ? Math.hypot(...cross(sub(P[1], P[0]), sub(P[2], P[0]))) / longest : 0;
    if (width >= minWidth) kept.push(i);
    const c = [0, 1, 2].map((k) => (P[0][k] + P[1][k] + P[2][k]) / 3);
    const T = P.map((p) => p.map((x, k) => x + (c[k] - x) * SHRINK));
    tris.push(T);
    boxes.push([0, 1, 2].map((k) => [Math.min(T[0][k], T[1][k], T[2][k]), Math.max(T[0][k], T[1][k], T[2][k])]));
  }
  // sweep along x: only the triangles whose boxes overlap are compared
  const order = kept.sort((i, j) => boxes[i][0][0] - boxes[j][0][0]);
  const crossing = new Uint8Array(n);
  for (let a = 0; a < order.length; a++) {
    const i = order[a];
    const bi = boxes[i];
    for (let b = a + 1; b < order.length; b++) {
      const j = order[b];
      const bj = boxes[j];
      if (bj[0][0] > bi[0][1]) break;
      if (bj[1][0] > bi[1][1] || bj[1][1] < bi[1][0] || bj[2][0] > bi[2][1] || bj[2][1] < bi[2][0]) continue;
      if (crossing[i] && crossing[j]) continue;
      if (trianglesCross(tris[i], tris[j])) {
        crossing[i] = 1;
        crossing[j] = 1;
      }
    }
  }
  return crossing.reduce((s, x) => s + x, 0);
}
