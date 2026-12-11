/**
 * Coherent orientation of the faces of a polyhedron: neighbouring faces go along their common edge in opposite directions,
 * and the volume is positive. On a torus, faces around the hole rightly look towards the centre.
 */

import { triangulateFace } from './triangulate.js';

/**
 * Faces turned outwards, or null if the surface has no inside: open, one-sided, or crossing itself (there, a coherent
 * orientation would show the back of some faces).
 */
export function orientCoherently(vertices, faces) {
  const signs = coherentSigns(vertices, faces);
  if (!signs) return null;
  const oriented = faces.map((f, i) => (signs[i] < 0 ? [...f].reverse() : f));
  return isEmbedded(vertices, oriented) ? oriented : null;
}

/** Every edge is followed once in each direction. */
export function isCoherent(faces) {
  const seen = new Set();
  for (const f of faces) {
    for (let i = 0; i < f.length; i++) {
      const key = `${f[i]}_${f[(i + 1) % f.length]}`;
      if (seen.has(key)) return false;
      seen.add(key);
    }
  }
  return true;
}

/** For each face, 1 to keep it or -1 to reverse it. */
function coherentSigns(vertices, faces) {
  const edges = new Map();
  faces.forEach((f, face) => f.forEach((a, i) => {
    const b = f[(i + 1) % f.length];
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push({ face, forward: a < b });
  }));
  const neighbours = faces.map(() => []);
  for (const pair of edges.values()) {
    if (pair.length !== 2) return null;
    const [p, q] = pair;
    const same = p.forward === q.forward ? -1 : 1;
    neighbours[p.face].push([q.face, same]);
    neighbours[q.face].push([p.face, same]);
  }

  const signs = new Array(faces.length).fill(0);
  for (let start = 0; start < faces.length; start++) {
    if (signs[start]) continue;
    signs[start] = 1;
    const part = [start];
    let volume = 0;
    for (let k = 0; k < part.length; k++) { // `part` grows along the way
      const face = part[k];
      volume += signs[face] * coneVolume(vertices, faces[face]);
      for (const [next, same] of neighbours[face]) {
        if (!signs[next]) {
          signs[next] = signs[face] * same;
          part.push(next);
        } else if (signs[next] !== signs[face] * same) return null; // one-sided
      }
    }
    if (volume < 0) for (const face of part) signs[face] *= -1;
  }
  return signs;
}

/** Six times the volume between a face and the origin. */
function coneVolume(vertices, f) {
  let sum = 0;
  for (let i = 1; i < f.length - 1; i++) sum += det(vertices[f[0]], vertices[f[i]], vertices[f[i + 1]]);
  return sum;
}

function det(a, b, c) {
  return a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
}

/** Is there nothing in front of each face, and the solid behind it? */
function isEmbedded(vertices, faces) {
  const fans = faces.flatMap((f) => f.slice(1, -1).map((_, i) => [vertices[f[0]], vertices[f[i + 1]], vertices[f[i + 2]]]));
  return faces.every((f) => {
    const { triangles } = triangulateFace([...vertices], f) || { triangles: [] };
    return triangles.every((t) => {
      const [a, b, c] = t.map((i) => vertices[i]);
      if (!a || !b || !c) return false; // a crossed face
      const n = [0, 1, 2].map((k) => {
        const [i, j] = [(k + 1) % 3, (k + 2) % 3];
        return (b[i] - a[i]) * (c[j] - a[j]) - (b[j] - a[j]) * (c[i] - a[i]);
      });
      const len = Math.hypot(...n);
      if (len < 1e-6) return true;
      const beside = (d) => [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3 + (d * n[k]) / len);
      return turnsAround(fans, beside(STEP)) === 0 && turnsAround(fans, beside(-STEP)) === 1;
    });
  });
}

const STEP = 1e-4;

/** How many times the surface goes around a point: 0 outside, 1 inside (solid angles of its triangles). */
function turnsAround(fans, [x, y, z]) {
  let angle = 0;
  for (const t of fans) {
    const [a, b, c] = t.map((p) => [p[0] - x, p[1] - y, p[2] - z]);
    const [la, lb, lc] = [Math.hypot(...a), Math.hypot(...b), Math.hypot(...c)];
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    angle += 2 * Math.atan2(det(a, b, c), la * lb * lc + dot(a, b) * lc + dot(b, c) * la + dot(c, a) * lb);
  }
  return Math.round(angle / (4 * Math.PI));
}
