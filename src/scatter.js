/**
 * Places for scatter(…): points spread over a face, drawn with the seed.
 *
 * Dart throwing: each point is drawn at random in the face and kept if it is not too near the points already placed nor
 * the outline; the least distance shrinks when the face is too full. The points do not overlap, yet they lie as chance
 * puts them: no grid, no pattern repeated from face to face. The places depend only on
 * the face, `count` and the seed: two scatter(…) with the same count and seed fall in the same places (a trunk, then its
 * crown).
 */

import { hashString32, splitmix32 } from './rng.js';

const GAP = 0.75; // the least distance between two points, as a share of the spacing a hexagonal packing gives them
const RIM = 0.4; // the least distance to the outline, as a share of that distance
const TRIES = 60;

/** A stream of numbers in [0, 1), the same for the same key. */
export function randomStream(key) {
  let state = hashString32(key);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    return splitmix32(state);
  };
}

/** The point of the segment a b nearest to p. */
function nearestOnSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return [ax + t * dx, ay + t * dy];
}

/**
 * `poly`: the outline, [x, y] points around (0, 0), its centre (star-shaped around it, as faces are). Returns `count`
 * points [x, y] inside it.
 */
export function scatterPoints(poly, count, random) {
  const n = poly.length;
  if (n < 3 || count < 1) return [];
  // triangles from the centre, to draw points evenly over the face
  const areas = poly.map((a, i) => {
    const b = poly[(i + 1) % n];
    return Math.abs(a[0] * b[1] - a[1] * b[0]) / 2;
  });
  const total = areas.reduce((s, a) => s + a, 0);
  if (!(total > 1e-12)) return [];
  const draw = () => {
    let r = random() * total;
    let i = 0;
    while (i < n - 1 && r > areas[i]) r -= areas[i++];
    let u = random();
    let v = random();
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const a = poly[i];
    const b = poly[(i + 1) % n];
    return [u * a[0] + v * b[0], u * a[1] + v * b[1]];
  };
  // how far the outline is
  const toOutline = (p) => {
    let dist = Infinity;
    for (let i = 0; i < n; i++) {
      const q = nearestOnSegment(p, poly[i], poly[(i + 1) % n]);
      dist = Math.min(dist, Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
    return dist;
  };

  // dart throwing: a point drawn anywhere is kept if it keeps its distance from the others and from the outline;
  // when the face is too full for it, the distance shrinks a little
  const spacing = Math.sqrt((2 * total) / (Math.sqrt(3) * count)); // a hexagonal packing
  let gap = GAP * spacing;
  const points = [];
  let misses = 0;
  while (points.length < count) {
    const p = draw();
    const fits = toOutline(p) >= gap * RIM && points.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= gap);
    if (fits) {
      points.push(p);
      misses = 0;
    } else if (++misses >= TRIES) {
      gap *= 0.9;
      misses = 0;
    }
  }
  return points;
}
