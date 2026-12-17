/**
 * The pieces: what is seen of the shell from the centre through each face of the polyhedron. Flat underneath, where it
 * holds to its seat; its sides are in planes through the centre; on top, the shell, with a hole in the middle for an eye.
 *
 * A piece therefore stays in the cone of its seat, however high it is. The cones do not overlap, and a rotation brings one
 * exactly onto another: pieces never run into each other at rest, nor when one is pulled straight out.
 */
import { computePolygonNormal } from '../mccooey.js';
import { onShell } from './shell.js';
import { add, cross, dot, length, middle, mix, planeOf, scale, sub, unit } from './vectors.js';

/** In radii of the polyhedron. `gap`: between two pieces, on the polyhedron; `hole`: its radius. */
export const PIECE_LOOK = { gap: 0.007, bevel: 0.006, hole: 0.072, holeDepth: 0.032, segments: 8, rings: 8 };

/** A convex polygon whose sides are brought `by` nearer to its inside, less when a short side would vanish. */
function inset(points, normal, by) {
  const n = points.length;
  const inwards = points.map((p, i) => unit(cross(normal, sub(points[(i + 1) % n], p))));
  const corners = points.map((_, i) => {
    const [a, b] = [inwards[(i + n - 1) % n], inwards[i]];
    return scale(add(a, b), 1 / (1 + dot(a, b)));
  });
  let most = by;
  points.forEach((p, i) => {
    const side = sub(points[(i + 1) % n], p);
    const shorter = -dot(sub(corners[(i + 1) % n], corners[i]), unit(side));
    if (shorter > 0) most = Math.min(most, (0.4 * length(side)) / shorter);
  });
  return points.map((p, i) => add(p, corners[i], most));
}

/** Each side of a polygon cut into `segments`, from its first corner on. */
const cutSides = (points, segments) => points.flatMap((p, i) => {
  const q = points[(i + 1) % points.length];
  return Array.from({ length: segments }, (_, k) => mix(p, q, k / segments));
});

/** Where the line from `p` along the unit vector `axis` meets the shell, near `p`. */
function meetShell(shell, p, axis) {
  const above = (s) => { const q = add(p, axis, s); return length(q) - shell.radius(unit(q)); };
  let [s0, s1] = [0, 1e-3];
  let [f0, f1] = [above(s0), above(s1)];
  for (let i = 0; i < 12 && Math.abs(f1) > 1e-10 && f1 !== f0; i++) {
    const s2 = s1 - (f1 * (s1 - s0)) / (f1 - f0);
    [s0, f0, s1] = [s1, f1, s2];
    f1 = above(s1);
  }
  return add(p, axis, s1);
}

/**
 * The hole of a piece: { position (on the shell), axis (outwards), radius, depth, rim }. It is the same on every piece, but
 * smaller on a narrow or a thin one, so that it goes through neither the sides nor the bottom.
 */
function holeOf(shell, { centre, normal, walls, edge }, look) {
  const position = onShell(shell, centre);
  const axis = shell.normal(unit(centre));
  const [u, v] = planeOf(axis);
  const around = edge.map((p) => { const d = sub(p, position); return [dot(d, u), dot(d, v)]; });
  const radius = Math.min(look.hole, 0.45 * Math.min(...around.map(([x, y]) => Math.hypot(x, y))));
  // each point of the rim faces one of the edge, so that the rings in between do not twist
  const rim = around.map(([x, y]) => {
    const k = radius / Math.hypot(x, y);
    return meetShell(shell, add(add(position, u, k * x), v, k * y), axis);
  });
  let depth = look.holeDepth;
  const keepAbove = (n, level) => {
    const falls = dot(n, axis);
    if (falls > 1e-9) for (const p of rim) depth = Math.min(depth, (0.7 * (dot(n, p) - level)) / falls);
  };
  keepAbove(normal, dot(normal, centre));
  for (const w of walls) keepAbove(w, 0);
  return { position, axis, radius, depth, rim };
}

/**
 * The piece of one face, at its first place: { vertices, faces: [{ indices, part }], normals, hole }. Its faces are
 * triangles that close it; `part`: 'top', 'bevel', 'side', 'bottom' or 'hole'. `normals[i]`: that of the shell, for the
 * corners of the top, which are shaded as one surface. `look`: PIECE_LOOK, or a part of it; no hole when `hole` is 0.
 */
export function buildPiece(poly, shell, face, look = {}) {
  look = { ...PIECE_LOOK, ...look };
  const corners = poly.faces[face].map((i) => poly.vertices[i]);
  const normal = computePolygonNormal(poly.vertices, poly.faces[face]);
  const centre = middle(corners);
  const foot = inset(corners, normal, look.gap / 2);
  const outline = cutSides(foot, look.segments);
  const n = outline.length;

  const vertices = [];
  const faces = [];
  const normals = [];
  const put = (points) => points.map((p) => vertices.push(p) - 1);
  const putOnTop = (points) => {
    const ring = put(points);
    for (const i of ring) normals[i] = shell.normal(unit(vertices[i]));
    return ring;
  };
  /** The band between two rings, the second one inside or above the first. */
  const band = (a, b, part) => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push({ indices: [a[i], a[j], b[j]], part }, { indices: [a[i], b[j], b[i]], part });
    }
  };
  const cap = (ring, c, part) => {
    for (let i = 0; i < n; i++) faces.push({ indices: [ring[i], ring[(i + 1) % n], c], part });
  };

  const thickness = Math.min(...outline.map((p) => length(onShell(shell, p)) - length(p)));
  const bevel = Math.min(look.bevel, 0.3 * thickness);
  const shoulder = bevel > 0 ? cutSides(inset(foot, normal, bevel), look.segments) : outline;
  const edge = shoulder.map((p) => onShell(shell, p));

  const bottom = put(outline);
  cap([...bottom].reverse(), put([centre])[0], 'bottom');
  let below = bottom;
  if (bevel > 0) {
    below = put(outline.map((p) => { const q = onShell(shell, p); return scale(q, 1 - bevel / length(q)); }));
    // Build each side wall with a deep recessed hollow pocket while preserving the outer curved shell lip and internal corner edge lines
    const recess = Math.min(0.11, 0.62 * thickness);
    const lip = Math.min(0.02, 0.18 * thickness);
    const segs = look.segments;
    const m = corners.length;
    if (recess > 0.004 && segs >= 3) {
      for (let s = 0; s < m; s++) {
        const botSide = [];
        const topSide = [];
        for (let k = 0; k <= segs; k++) {
          const idx = (s * segs + k) % n;
          botSide.push(bottom[idx]);
          topSide.push(below[idx]);
        }
        // Check if this side is wide enough and tall enough to recess cleanly
        const wallLen = length(sub(vertices[botSide[segs]], vertices[botSide[0]]));
        const wallH = Math.min(...botSide.map((bi, k) => length(sub(vertices[topSide[k]], vertices[bi]))));
        if (wallLen < 0.09 || wallH < 0.07) {
          for (let k = 0; k < segs; k++) {
            faces.push({ indices: [botSide[k], botSide[k + 1], topSide[k + 1]], part: 'side' });
            faces.push({ indices: [botSide[k], topSide[k + 1], topSide[k]], part: 'side' });
          }
          continue;
        }
        // Pull inner vertices strictly towards the cone centerline `centre` at the same height above the face
        const cDir = unit(centre);
        const cDotN = dot(cDir, normal);
        const pushIn = (pt) => {
          const h = dot(pt, normal);
          const target = scale(cDir, h / cDotN);
          const dist = length(sub(target, pt));
          return dist > 1e-6 ? mix(pt, target, Math.min(0.62, recess / dist)) : pt;
        };
        const tFrac = Math.min(0.28, lip / wallLen);
        const vFrac = Math.min(0.28, lip / wallH);
        const innerBot = [];
        const innerTop = [];
        for (let k = 0; k <= segs; k++) {
          const u = tFrac + (1 - 2 * tFrac) * (k / segs);
          const fk = u * segs;
          const i0 = Math.min(segs - 1, Math.floor(fk));
          const frac = fk - i0;
          const pb = mix(vertices[botSide[i0]], vertices[botSide[i0 + 1]], frac);
          const pt = mix(vertices[topSide[i0]], vertices[topSide[i0 + 1]], frac);
          const qb = mix(pb, pt, vFrac);
          const qt = mix(pb, pt, 1 - vFrac);
          innerBot.push(vertices.push(pushIn(qb)) - 1);
          innerTop.push(vertices.push(pushIn(qt)) - 1);
        }
        // Bottom lip, top curved lip, recessed back wall
        for (let k = 0; k < segs; k++) {
          faces.push({ indices: [botSide[k], botSide[k + 1], innerBot[k + 1]], part: 'side' });
          faces.push({ indices: [botSide[k], innerBot[k + 1], innerBot[k]], part: 'side' });
          faces.push({ indices: [innerBot[k], innerBot[k + 1], innerTop[k + 1]], part: 'side' });
          faces.push({ indices: [innerBot[k], innerTop[k + 1], innerTop[k]], part: 'side' });
          faces.push({ indices: [innerTop[k], innerTop[k + 1], topSide[k + 1]], part: 'side' });
          faces.push({ indices: [innerTop[k], topSide[k + 1], topSide[k]], part: 'side' });
        }
        // Left and right corner ribs (preserving internal edge lines)
        faces.push({ indices: [botSide[0], innerBot[0], innerTop[0]], part: 'side' });
        faces.push({ indices: [botSide[0], innerTop[0], topSide[0]], part: 'side' });
        faces.push({ indices: [innerBot[segs], botSide[segs], topSide[segs]], part: 'side' });
        faces.push({ indices: [innerBot[segs], topSide[segs], innerTop[segs]], part: 'side' });
      }
    } else {
      band(bottom, below, 'side');
    }
  }
  let ring = putOnTop(edge);
  band(below, ring, bevel > 0 ? 'bevel' : 'side');

  const walls = corners.map((p, i) => unit(cross(p, corners[(i + 1) % corners.length])));
  const hole = look.hole > 0 ? holeOf(shell, { centre, normal, walls, edge }, look) : null;
  // the rings of the top are laid on the plane of the face, then raised to the shell
  const level = dot(normal, centre);
  const inner = hole ? hole.rim.map((p) => scale(p, level / dot(normal, p))) : outline.map(() => centre);
  for (let k = 1; k < look.rings; k++) {
    const next = putOnTop(shoulder.map((p, i) => onShell(shell, mix(p, inner[i], k / look.rings))));
    band(ring, next, 'top');
    ring = next;
  }
  if (!hole) {
    cap(ring, putOnTop([onShell(shell, centre)])[0], 'top');
    return { vertices, faces, normals, hole };
  }
  const { rim: around, ...kept } = hole;
  const rim = putOnTop(around);
  band(ring, rim, 'top');
  const floor = put(around.map((p) => add(p, hole.axis, -hole.depth)));
  band(rim, floor, 'hole');
  cap(floor, put([add(hole.position, hole.axis, -hole.depth)])[0], 'hole');
  return { vertices, faces, normals, hole: kept };
}
