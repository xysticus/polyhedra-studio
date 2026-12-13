/**
 * Places for scatter(…): points spread over a face, drawn with the seed.
 *
 * Best-candidate sampling: each new point is, among a few candidates drawn at random in the face, the one farthest from
 * the points already placed and from the outline; then a few passes push apart the points still too near. It always
 * places `count` points, as far apart as the face allows, without the regular look of a grid. The places depend only on
 * the face, `count` and the seed: two scatter(…) with the same count and seed fall in the same places (a trunk, then its
 * crown).
 */

import { hashString32, splitmix32 } from './rng.js';

const CANDIDATES = 40;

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

function inside([x, y], poly) {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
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
  // the nearest point of the outline, and how far it is
  const outlineNear = (p) => {
    let best = null;
    let dist = Infinity;
    for (let i = 0; i < n; i++) {
      const q = nearestOnSegment(p, poly[i], poly[(i + 1) % n]);
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < dist) [best, dist] = [q, d];
    }
    return { at: best, dist };
  };
  const toOutline = (p) => outlineNear(p).dist;

  const points = [];
  for (let k = 0; k < count; k++) {
    let best = null;
    let bestScore = -Infinity;
    for (let c = 0; c < CANDIDATES; c++) {
      const p = draw();
      // twice the way to the outline: a point keeps as far from it as half the way to its neighbours
      let score = 2 * toOutline(p);
      for (const q of points) score = Math.min(score, Math.hypot(p[0] - q[0], p[1] - q[1]));
      if (score > bestScore) [best, bestScore] = [p, score];
    }
    points.push(best);
  }
  relax(points, total, count, poly, outlineNear);
  return points;
}

/** A few passes that push apart the points nearer than the spacing a face of this area gives them, and off the rim. */
function relax(points, area, count, poly, outlineNear) {
  const spacing = Math.sqrt((2 * area) / (Math.sqrt(3) * count)); // a hexagonal packing
  for (let pass = 0; pass < 24; pass++) {
    const moves = points.map((p, i) => {
      let mx = 0;
      let my = 0;
      points.forEach((q, j) => {
        if (i === j) return;
        const dx = p[0] - q[0];
        const dy = p[1] - q[1];
        const d = Math.hypot(dx, dy);
        if (d >= spacing) return;
        // two points on the same spot part along a direction of their own
        const [ux, uy] = d > 1e-9 ? [dx / d, dy / d] : [Math.cos(i), Math.sin(i)];
        mx += (ux * (spacing - d)) / 4;
        my += (uy * (spacing - d)) / 4;
      });
      const rim = outlineNear(p);
      if (rim.dist < spacing / 2 && rim.dist > 1e-9) {
        mx += ((p[0] - rim.at[0]) / rim.dist) * (spacing / 2 - rim.dist) / 2;
        my += ((p[1] - rim.at[1]) / rim.dist) * (spacing / 2 - rim.dist) / 2;
      }
      return [mx, my];
    });
    points.forEach((p, i) => {
      const moved = [p[0] + moves[i][0], p[1] + moves[i][1]];
      if (inside(moved, poly)) points[i] = moved;
    });
  }
}
