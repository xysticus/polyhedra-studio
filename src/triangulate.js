/**
 * Triangulation of the concave and crossed faces, which a fan cannot fill. Convex faces never get past fanFits().
 */

const CONCAVE_EPS = 1e-6; // relative: the coordinates of the catalog are rounded to 1e-7
const NO_AREA = 1e-9; // squared areas: below this, the two halves of a crossed face cancel out

/** Twice the area vector of the triangle p q r. */
function areaVector(p, q, r) {
  const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
  const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

/** Does the fan from corner `first` fill the face, without any triangle turned the wrong way? Called for every face. */
export function fanFits(vertices, idx, first = 0) {
  const n = idx.length;
  const p = vertices[idx[first]];
  let nx = 0, ny = 0, nz = 0, gross = 0;
  for (let pass = 0; pass < 2; pass++) { // the area vector of the whole face, then the one of each triangle along it
    const area2 = nx * nx + ny * ny + nz * nz;
    if (pass && area2 < NO_AREA * gross) return false;
    const q = vertices[idx[(first + 1) % n]];
    let ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
    for (let i = 2; i < n; i++) {
      const r = vertices[idx[(first + i) % n]];
      const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      if (pass) {
        if (x * nx + y * ny + z * nz < -CONCAVE_EPS * area2) return false;
      } else {
        nx += x; ny += y; nz += z;
        gross += x * x + y * y + z * z;
      }
      ux = vx; uy = vy; uz = vz;
    }
  }
  return true;
}

/**
 * Triangles of a concave or crossed face: { triangles: [[a, b, c]], crossed }, or null if there is none to be found.
 * Where the sides of a flat face cross, the point is added to `vertices` and each loop is filled in the direction it
 * turns. The outline keeps its sides whole (by means of flat triangles), so that neighbouring faces still match.
 */
export function triangulateFace(vertices, idx) {
  const { points, size, flat } = project(vertices, idx);
  if (!(size > 0)) return null;
  const all = points.map((p, i) => ({ id: idx[i], x: p[0], y: p[1] }));
  const { ring, added, flatTriangles } = flat ? insertCrossings(vertices, all, size) : { ring: all, added: [], flatTriangles: [] };
  const triangles = [];
  for (const loop of simpleLoops(ring)) {
    const t = clipEars(loop, 1e-7 * size * size);
    if (!t) return null;
    for (const tri of t) triangles.push(tri);
  }
  for (const p of added) vertices.push(p);
  return { triangles: [...triangles, ...flatTriangles], crossed: added.length > 0 };
}

/** The corners in the plane of the face, seen from its front. */
function project(vertices, idx) {
  const p0 = vertices[idx[0]];
  const normal = [0, 0, 0];
  let gross = 0;
  let largest = normal;
  let largest2 = 0;
  for (let i = 1; i < idx.length - 1; i++) {
    const t = areaVector(p0, vertices[idx[i]], vertices[idx[i + 1]]);
    const t2 = t[0] * t[0] + t[1] * t[1] + t[2] * t[2];
    for (let k = 0; k < 3; k++) normal[k] += t[k];
    gross += t2;
    if (t2 > largest2) [largest, largest2] = [t, t2];
  }
  const n = Math.hypot(...normal) ** 2 < NO_AREA * gross ? largest : normal;
  const len = Math.hypot(...n) || 1;
  const [a, b, c] = n.map((x) => x / len);
  // unit vectors u, v of the plane, with u x v = normal
  const u = Math.abs(a) < 0.9 ? [0, c, -b] : [-c, 0, a];
  const uLen = Math.hypot(...u) || 1;
  for (let k = 0; k < 3; k++) u[k] /= uLen;
  const v = [b * u[2] - c * u[1], c * u[0] - a * u[2], a * u[1] - b * u[0]];

  let size = 0;
  let depth = 0;
  const points = idx.map((i) => {
    const d = vertices[i].map((x, k) => x - p0[k]);
    size = Math.max(size, Math.hypot(...d));
    depth = Math.max(depth, Math.abs(d[0] * a + d[1] * b + d[2] * c));
    return [d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * v[0] + d[1] * v[1] + d[2] * v[2]];
  });
  return { points, size, flat: depth < 1e-3 * size };
}

/** The outline with the points where its sides cross, each met as many times as sides go through it. */
function insertCrossings(vertices, all, size) {
  const n = all.length;
  const added = [];
  const found = []; // the same points, in the plane
  const onSide = all.map(() => []);
  for (let i = 0; i < n; i++) {
    const a = all[i];
    const b = all[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = all[j];
      const d = all[(j + 1) % n];
      const denom = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
      if (Math.abs(denom) < 1e-9 * size * size) continue;
      const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / denom;
      const s = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / denom;
      if (t < 1e-5 || t > 1 - 1e-5 || s < 1e-5 || s > 1 - 1e-5) continue;
      const x = a.x + t * (b.x - a.x);
      const y = a.y + t * (b.y - a.y);
      let point = found.find((p) => Math.hypot(p.x - x, p.y - y) < 1e-5 * size);
      if (!point) {
        point = { id: vertices.length + added.length, x, y };
        found.push(point);
        added.push(vertices[a.id].map((v, k) => v + t * (vertices[b.id][k] - v)));
      }
      for (const [side, at] of [[i, t], [j, s]]) {
        if (!onSide[side].some((o) => o.point === point)) onSide[side].push({ point, at });
      }
    }
  }

  const ring = [];
  const flatTriangles = [];
  all.forEach((a, i) => {
    ring.push(a);
    const points = onSide[i].sort((p, q) => p.at - q.at).map((o) => o.point);
    ring.push(...points);
    let end = all[(i + 1) % n];
    for (const p of points.reverse()) {
      flatTriangles.push([a.id, end.id, p.id]);
      end = p;
    }
  });
  return { ring, added, flatTriangles };
}

/** Cuts an outline into loops that meet none of their points twice. */
function simpleLoops(ring) {
  const loops = [];
  const path = [];
  for (const p of ring) {
    const at = path.findIndex((q) => q.id === p.id);
    if (at >= 0) loops.push(path.splice(at));
    path.push(p);
  }
  return [...loops, path].filter((l) => l.length >= 3);
}

const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** Triangles of a simple loop, shortest diagonals first; null if it cannot be filled. */
function clipEars(loop, eps) {
  const left = [...loop];
  const sign = loop.reduce((s, p, i) => s + turn(loop[0], p, loop[(i + 1) % loop.length]), 0) < 0 ? -1 : 1;
  const triangles = [];
  while (left.length > 3) {
    let best = -1;
    let bestLength = Infinity;
    let straight = -1;
    for (let i = 0; i < left.length; i++) {
      const a = left[(i - 1 + left.length) % left.length];
      const b = left[i];
      const c = left[(i + 1) % left.length];
      const corner = sign * turn(a, b, c);
      if (Math.abs(corner) <= eps) straight = i;
      if (corner <= eps) continue;
      const length = Math.hypot(c.x - a.x, c.y - a.y);
      if (length >= bestLength) continue;
      const blocked = left.some((p) => p !== a && p !== b && p !== c
        && sign * turn(a, b, p) >= -eps && sign * turn(b, c, p) >= -eps && sign * turn(c, a, p) >= -eps);
      if (blocked) continue;
      best = i;
      bestLength = length;
      if (left.length > 100) break; // speed first
    }
    if (best < 0) best = straight; // aligned points: a flat triangle
    if (best < 0) return null;
    triangles.push([left[(best - 1 + left.length) % left.length].id, left[best].id, left[(best + 1) % left.length].id]);
    left.splice(best, 1);
  }
  triangles.push(left.map((p) => p.id));
  return triangles;
}
