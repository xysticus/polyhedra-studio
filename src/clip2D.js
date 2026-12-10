/**
 * Cut 2D shapes `{ outer (CCW), holes (CW) }` by a polygon. Small and synchronous on purpose: the live viewport
 * cannot wait for the Manifold WASM module.
 */

import * as THREE from 'three';

function area(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

function inside(pt, poly) {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}

function dedup(pts, eps) {
  const out = pts.filter((p, i) => {
    const q = pts[(i + 1) % pts.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > eps;
  });
  return out.length >= 3 ? out : [];
}

/**
 * Keep the part of `loops` on the left of the line through `o` with unit direction `d`.
 * Returns null when the crossings cannot be paired (line grazing a vertex): the caller nudges the line.
 */
function cutByLine(loops, o, d) {
  const side = (p) => d[0] * (p[1] - o[1]) - d[1] * (p[0] - o[0]);
  const along = (p) => d[0] * (p[0] - o[0]) + d[1] * (p[1] - o[1]);
  const kept = [];
  const chains = [];
  for (const loop of loops) {
    const s = loop.map(side);
    if (s.every((v) => v >= 0)) { kept.push(loop); continue; }
    const start = s.findIndex((v, i) => v < 0 && s[(i + 1) % s.length] >= 0);
    if (start < 0) continue;
    let chain = null;
    for (let k = 0; k < loop.length; k++) {
      const i = (start + k) % loop.length;
      const j = (i + 1) % loop.length;
      if (s[i] < 0 && s[j] < 0) continue;
      if (s[i] >= 0 && s[j] >= 0) { chain.push(loop[j]); continue; }
      const t = s[i] / (s[i] - s[j]);
      const x = [loop[i][0] + t * (loop[j][0] - loop[i][0]), loop[i][1] + t * (loop[j][1] - loop[i][1])];
      if (s[i] < 0) chain = [x, loop[j]];
      else { chain.push(x); chains.push(chain); chain = null; }
    }
  }
  // Along the line, crossings bound the kept material two by two: each pair joins a chain end to a chain start.
  const ends = chains.flatMap((c, k) => [
    { k, first: true, t: along(c[0]) },
    { k, first: false, t: along(c[c.length - 1]) },
  ]).sort((a, b) => a.t - b.t);
  const next = new Map();
  for (let i = 0; i < ends.length; i += 2) {
    const [a, b] = [ends[i], ends[i + 1]];
    if (a.first === b.first) return null;
    next.set(a.first ? b.k : a.k, a.first ? a.k : b.k);
  }
  const seen = new Set();
  for (let k = 0; k < chains.length; k++) {
    if (seen.has(k)) continue;
    const loop = [];
    for (let c = k; !seen.has(c); c = next.get(c)) { seen.add(c); loop.push(...chains[c]); }
    kept.push(loop);
  }
  return kept;
}

function toShapes(loops, minArea, eps) {
  const clean = loops.map((l) => dedup(l, eps)).filter((l) => l.length >= 3);
  const shapes = clean.filter((l) => area(l) > minArea).map((outer) => ({ outer, holes: [] }));
  for (const hole of clean.filter((l) => area(l) < -minArea)) {
    const owner = shapes.filter((s) => inside(hole[0], s.outer)).sort((a, b) => area(a.outer) - area(b.outer))[0];
    if (owner) owner.holes.push(hole);
  }
  return shapes;
}

function isConvex(poly, tol) {
  let turn = 0;
  for (let i = 0; i < poly.length; i++) {
    const [a, b, c] = [poly[i], poly[(i + 1) % poly.length], poly[(i + 2) % poly.length]];
    const u = [b[0] - a[0], b[1] - a[1]];
    const v = [c[0] - b[0], c[1] - b[1]];
    const z = u[0] * v[1] - u[1] * v[0];
    if (z < -tol) return false;
    turn += Math.atan2(z, u[0] * v[0] + u[1] * v[1]);
  }
  return Math.abs(turn - 2 * Math.PI) < 0.01; // a pentagram turns twice
}

function clipConvex(shapes, poly, margin, size) {
  const eps = size * 1e-6;
  const minArea = size * size * 1e-6;
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { o: a, d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
  });
  const out = [];
  for (const s of shapes) {
    let loops = [s.outer, ...(s.holes || [])];
    for (const { o, d } of lines) {
      let cut = null;
      for (let nudge = 0; nudge < 6 && !cut; nudge++) {
        const m = margin + nudge * size * 1.7e-6;
        cut = cutByLine(loops, [o[0] - d[1] * m, o[1] + d[0] * m], d);
      }
      loops = (cut || []).map((l) => dedup(l, eps)).filter((l) => l.length);
      if (!loops.length) break;
    }
    out.push(...toShapes(loops, minArea, eps));
  }
  return out;
}

/** Cut `shapes` by the CCW polygon `poly`, shrunk by `margin` (convex polygons only). */
export function clipShapes(shapes, poly, margin = 0) {
  const size = Math.max(...poly.map((p) => Math.hypot(p[0], p[1]))) || 1;
  if (isConvex(poly, size * size * 1e-7)) return clipConvex(shapes, poly, margin, size);
  // Concave or crossed faces: clip by each triangle, the pieces are merged again by the STL union
  const tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, y]) => new THREE.Vector2(x, y)), []);
  return tris.flatMap((t) => {
    const tri = t.map((i) => poly[i]);
    return clipConvex(shapes, area(tri) < 0 ? tri.reverse() : tri, 0, size);
  });
}

export function shapeInside(shape, poly) {
  return shape.outer.every((p) => inside(p, poly));
}
