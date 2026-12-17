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
export const PIECE_LOOK = { gap: 0.012, bevel: 0.012, hole: 0.07, holeDepth: 0.09, segments: 8, rings: 8 };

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
    band(bottom, below, 'side');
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
