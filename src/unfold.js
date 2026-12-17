/**
 * POLYHEDRA::unfold — the polyhedron opened flat, as a net, for an amount from 0 (closed) to 1 (flat).
 *
 * The faces stay rigid. Each one, but the root (the lowest face), hangs on a neighbour by an edge and turns round it; a
 * face carries those that hang on it. The net grows from the root, the faces nearest to it first, and a face only takes
 * a place where it covers none of those already laid.
 */
import { computePolygonCentroid, computePolygonNormal } from './mccooey.js';

const TRIES = 30; // nets tried, in other orders, when a face finds no free place
const TOUCH = 1e-4; // two faces that only touch do not cover each other

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a) => Math.hypot(...a);
const unit = (a) => { const l = length(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// a rigid move: { r: rows of the rotation, t: translation }
const STILL = { r: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] };
export const movePoint = ({ r, t }, p) => [dot(r[0], p) + t[0], dot(r[1], p) + t[1], dot(r[2], p) + t[2]];
const compose = (a, b) => {
  const cols = [0, 1, 2].map((k) => [b.r[0][k], b.r[1][k], b.r[2][k]]);
  return { r: a.r.map((row) => cols.map((c) => dot(row, c))), t: movePoint(a, b.t) };
};
/** The rotation of `angle` round the axis `k` (unit) through `p`. */
function turnAbout(p, k, angle) {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const r = [0, 1, 2].map((i) => [0, 1, 2].map((j) => {
    const skew = i === j ? 0 : k[3 - i - j] * ((j - i + 3) % 3 === 1 ? -1 : 1);
    return (i === j ? c : 0) + (1 - c) * k[i] * k[j] + s * skew;
  }));
  return { r, t: sub(p, movePoint({ r, t: [0, 0, 0] }, p)) };
}

/** The direction of the lowest face: the one on which the polyhedron opens. */
export function lowestFace({ vertices, faces }) {
  let best = null;
  for (const f of faces) {
    const n = computePolygonNormal(vertices, f);
    if (!best || n[1] < best[1] - 1e-6) best = n;
  }
  return best;
}

/** The face that looks most towards `n`. */
export function faceTowards({ vertices, faces }, n) {
  let best = 0;
  let most = -Infinity;
  faces.forEach((f, i) => {
    const d = dot(computePolygonNormal(vertices, f), n);
    if (d > most + 1e-6) [best, most] = [i, d];
  });
  return best;
}

/** The polyhedron turned so that its face `root` lies flat underneath: the net opens round it, in a level plane. */
export function layOn(poly, root) {
  const n = computePolygonNormal(poly.vertices, poly.faces[root]);
  const axis = cross(n, [0, -1, 0]);
  if (length(axis) < 1e-9 && n[1] < 0) return { ...poly, root };
  const move = turnAbout([0, 0, 0], length(axis) < 1e-9 ? [1, 0, 0] : unit(axis), Math.acos(Math.max(-1, Math.min(1, -n[1]))));
  return { ...poly, root, vertices: poly.vertices.map((v) => movePoint(move, v)) };
}

/** Whether two convex polygons [[x, z]] cover each other (separating sides). */
function cover(p, q) {
  for (const poly of [p, q]) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const n = [b[1] - a[1], a[0] - b[0]];
      const l = Math.hypot(...n);
      if (l < 1e-9) continue;
      const along = (pts) => pts.map((v) => (v[0] * n[0] + v[1] * n[1]) / l);
      const [x, y] = [along(p), along(q)];
      if (Math.max(...x) < Math.min(...y) + TOUCH || Math.max(...y) < Math.min(...x) + TOUCH) return false;
    }
  }
  return true;
}

/** The hinges of a polyhedron: "i_j" → how the face j, which shares a side with the face i, turns to lie in its plane. */
function hingesOf({ vertices, faces }) {
  const normals = faces.map((f) => computePolygonNormal(vertices, f));
  const sides = new Map();
  faces.forEach((f, i) => f.forEach((a, k) => {
    const b = f[(k + 1) % f.length];
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    sides.set(key, [...(sides.get(key) ?? []), { i, a, b }]);
  }));
  const hinges = new Map();
  for (const list of sides.values()) {
    for (const s of list) for (const { i } of list) {
      if (i === s.i || hinges.has(`${s.i}_${i}`)) continue;
      const turn = cross(normals[i], normals[s.i]);
      const l = length(turn);
      const axis = l > 1e-9 ? unit(turn) : unit(sub(vertices[s.b], vertices[s.a]));
      hinges.set(`${s.i}_${i}`, { point: vertices[s.a], axis, angle: Math.atan2(l, dot(normals[i], normals[s.i])) });
    }
  }
  return hinges;
}

/**
 * How the faces hang together: `parents` (-1 for the root, the face `poly.root`) and the `order` from the root.
 * `covered`: how many faces found no free place, 0 for a true net.
 * `looks`: the polyhedron, or several moments of one that changes (its faces in the same order): the faces then hang by
 * sides that they share at every moment, and cover each other at none, so that the net goes by without a jump.
 */
export function planNet(looks) {
  looks = [looks].flat();
  const { faces, root } = looks[0];
  const hinges = looks.map(hingesOf);
  const doors = faces.map(() => []);
  for (const key of hinges[0].keys()) {
    if (!hinges.every((h) => h.has(key))) continue;
    const [from, to] = key.split('_').map(Number);
    doors[from].push({ from, to, turns: hinges.map((h) => h.get(key)) });
  }
  // the plane of the root, at each moment
  const planes = looks.map(({ vertices, faces: fs }) => {
    const middle = computePolygonCentroid(vertices, fs[root]);
    const u = unit(sub(vertices[fs[root][0]], middle));
    return { middle, u, w: cross(computePolygonNormal(vertices, fs[root]), u) };
  });
  const shapesOf = (moves, i) => looks.map(({ vertices, faces: fs }, k) => {
    const { middle, u, w } = planes[k];
    const points = fs[i].map((vi) => { const d = sub(movePoint(moves[k], vertices[vi]), middle); return [dot(d, u), dot(d, w)]; });
    const c = points.reduce((s, p) => [s[0] + p[0] / points.length, s[1] + p[1] / points.length], [0, 0]);
    return { points, c, r: Math.max(...points.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))) };
  });
  const meet = (p, q) => Math.hypot(p.c[0] - q.c[0], p.c[1] - q.c[1]) < p.r + q.r - TOUCH && cover(p.points, q.points);
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  let best = null;
  for (let t = 0; t < TRIES && best?.covered !== 0; t++) {
    const parents = faces.map(() => null);
    const laid = [];
    const order = [];
    let waiting = [];
    const lay = (i, parent, moves, shapes) => {
      parents[i] = parent;
      order.push(i);
      laid.push(shapes);
      for (const d of doors[i]) {
        if (parents[d.to] !== null) continue;
        const next = moves.map((m, k) => compose(m, turnAbout(d.turns[k].point, d.turns[k].axis, d.turns[k].angle)));
        const there = shapesOf(next, d.to);
        const far = there.reduce((s, x) => s + Math.hypot(...x.c), 0) / there.length;
        waiting.push({ d, moves: next, shapes: there, far: far * (1 + (t ? 0.6 * random() : 0)) });
      }
    };
    const still = looks.map(() => STILL);
    lay(root, -1, still, shapesOf(still, root));
    let covered = 0;
    const refused = [];
    while (order.length < faces.length) {
      waiting = waiting.filter((x) => parents[x.d.to] === null);
      let next = null;
      for (const x of waiting) if (!next || x.far < next.far - 1e-9) next = x;
      const forced = !next;
      if (forced) next = refused.find((x) => parents[x.d.to] === null);
      if (!next) break; // a polyhedron in several parts: what is not joined stays where it is
      waiting = waiting.filter((x) => x !== next);
      const hit = laid.some((q) => next.shapes.some((s, k) => meet(s, q[k])));
      if (hit && !forced) { refused.push(next); continue; }
      if (hit) covered++;
      lay(next.d.to, next.d.from, next.moves, next.shapes);
    }
    if (!best || covered < best.covered) best = { parents, order, covered };
  }
  best.parents.forEach((p, i) => { if (p === null) { best.parents[i] = -1; best.order.push(i); } });
  return { ...best, root };
}

/**
 * The move of each face at `amount`. `centred`: the net is brought little by little to the middle of the scene; else it
 * only goes up or down, so that a model lying on a table, which sets its height, does not slide on it.
 */
export function netMoves(poly, plan, amount, { centred = true } = {}) {
  const hinges = hingesOf(poly);
  const movesAt = (k) => {
    const moves = [];
    for (const i of plan.order) {
      const parent = plan.parents[i];
      if (parent < 0) { moves[i] = STILL; continue; }
      const { point, axis, angle } = hinges.get(`${parent}_${i}`);
      moves[i] = compose(moves[parent], turnAbout(point, axis, angle * k));
    }
    return moves;
  };
  const open = movesAt(1);
  const all = poly.faces.flatMap((f, i) => f.map((vi) => movePoint(open[i], poly.vertices[vi])));
  const back = [0, 1, 2].map((k) => {
    if (!centred && k !== 1) return 0;
    const xs = all.map((p) => p[k]);
    return (-amount * (Math.min(...xs) + Math.max(...xs))) / 2;
  });
  return movesAt(amount).map(({ r, t }) => ({ r, t: [t[0] + back[0], t[1] + back[1], t[2] + back[2]] }));
}

/** How far the open net reaches from the middle of the scene, for the camera to hold it; `centred` as for netMoves(). */
export function netRadius(poly, { centred = true } = {}) {
  const open = netMoves(poly, planNet(poly), 1, { centred });
  return Math.max(...poly.faces.flatMap((f, i) => f.map((vi) => length(movePoint(open[i], poly.vertices[vi])))));
}

const THICKNESS = 0.05; // of the plate that a face becomes, in radii of the polyhedron
const UNDER = 0.02; // what stays under its deepest hollow

/**
 * A face of the body as a closed plate of its own: its patch (the faces that its operations made of it), then sides and
 * a back, turned towards the centre so that the plates of two neighbours fit together when the polyhedron is closed.
 */
function plateOf({ vertices, patch, ring, centre, radius, look }) {
  const normal = computePolygonNormal(vertices, ring);
  const index = new Map();
  const points = [];
  const at = (vi) => {
    if (!index.has(vi)) { index.set(vi, points.length); points.push([...vertices[vi]]); }
    return index.get(vi);
  };
  const faces = patch.map((f) => ({ ...f, indices: f.indices.map(at) }));
  const outline = ring.map(at);
  const n = ring.length;

  const level = dot(normal, vertices[ring[0]]);
  const apart = level - dot(normal, centre); // from the centre to the face
  const deepest = Math.max(0, ...points.map((p) => level - dot(normal, p)));
  const depth = Math.max(Math.min(THICKNESS * radius, 0.3 * Math.abs(apart) || Infinity), deepest > 1e-6 ? deepest + UNDER * radius : 0);

  // the sides lean towards the foot of the centre when it is inside the face, less when a hollow needs the room
  let foot = [0, 1, 2].map((k) => centre[k] + normal[k] * apart);
  const sides = ring.map((vi, i) => {
    const out = unit(cross(sub(vertices[ring[(i + 1) % n]], vertices[vi]), normal));
    return { out, far: dot(out, sub(vertices[vi], foot)) };
  });
  let lean = apart > 1e-6 ? Math.min(0.9, depth / apart) : 0;
  if (sides.some((s) => s.far < 1e-6)) lean = 0;
  if (lean) {
    for (const p of points) {
      const z = level - dot(normal, p);
      if (z < 1e-6) continue;
      const room = 1 - Math.max(...sides.map((s) => dot(s.out, sub(p, foot)) / s.far)) - 0.01;
      lean = Math.max(0, Math.min(lean, (room * depth) / z));
    }
  } else foot = centre;
  const back = outline.map((i) => {
    const p = points[i];
    return points.push(p.map((x, k) => x + (foot[k] - x) * lean - normal[k] * depth)) - 1;
  });

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push({ ...look, indices: [outline[j], outline[i], back[i], back[j]] });
  }
  // open(): the back goes round the hole
  const used = new Set(faces.flatMap(({ indices: f }) => f.map((a, i) => `${a}_${f[(i + 1) % f.length]}`)));
  const next = new Map();
  for (const { indices: f } of patch.map((_, i) => faces[i])) f.forEach((a, i) => {
    const b = f[(i + 1) % f.length];
    if (!used.has(`${b}_${a}`)) next.set(b, a);
  });
  if (next.size === n) {
    const hole = [];
    for (let i = next.keys().next().value; hole.length < n; i = next.get(i)) hole.push(i);
    // each of its corners is joined to the corner of the face that it was made from
    const first = patchRoot(patch, ring, index, hole);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push({ ...look, indices: [back[j], back[i], hole[(first + i) % n], hole[(first + j) % n]] });
    }
  } else faces.push({ ...look, indices: [...back].reverse() });
  return { vertices: points, faces };
}

/** Which corner of the hole comes from the first corner of the face: rings follow each other, side by side, in the patch. */
function patchRoot(patch, ring, index, hole) {
  const inner = new Set(hole);
  let here = ring[0];
  let there = ring[1];
  for (let guard = 0; guard < 4096 && !inner.has(index.get(here)); guard++) {
    const f = patch.find(({ indices: q }) => q.some((a, i) => a === here && q[(i + 1) % q.length] === there))?.indices;
    if (!f || f.length !== 4) break;
    const k = f.indexOf(here);
    [here, there] = [f[(k + 3) % 4], f[(k + 2) % 4]];
  }
  return Math.max(0, hole.indexOf(index.get(here)));
}

const boxOf = (vertices) => [0, 1, 2].map((k) => [Math.min(...vertices.map((v) => v[k])), Math.max(...vertices.map((v) => v[k]))]);
const boxesMeet = (a, b) => a.every(([lo, hi], k) => lo <= b[k][1] && hi >= b[k][0]);

/**
 * The mesh of a closed polyhedron, opened at `amount` as `plan` (planNet) says. `homes` tells what each solid belongs to: a Map from the solid to
 * { face }, to an edge { a, b } or to a vertex { index }; `faceOwners`, the face that each of `mesh.faces` comes from.
 * `ownCuts`, the solids that cut one face only (those of `mesh.bodyCuts` cut every plate that they touch).
 * The decoration was made on the closed polyhedron, and follows its face as it is. `centred`: see netMoves().
 */
export function openMesh(poly, mesh, plan, amount, { homes, faceOwners, ownCuts, centred = true }) {
  const { vertices, faces } = poly;
  const moves = netMoves(poly, plan, amount, { centred });
  const rank = [];
  plan.order.forEach((f, i) => { rank[f] = i; });
  const normals = faces.map((f) => computePolygonNormal(vertices, f));
  const centre = [0, 1, 2].map((k) => vertices.reduce((s, v) => s + v[k], 0) / vertices.length);
  const radius = Math.max(...vertices.map((v) => length(sub(v, centre))));

  const around = vertices.map(() => []); // the faces round each vertex, the nearest to the root first
  for (const i of plan.order) for (const vi of faces[i]) around[vi].push(i);
  const ownerOfPoint = new Map(); // corners that the operations added
  mesh.faces.forEach((f, i) => { for (const vi of f.indices) if (vi >= vertices.length && !ownerOfPoint.has(vi)) ownerOfPoint.set(vi, faceOwners[i]); });

  /** The face `i`, plus a turn round `point` that brings the direction `from` to its normal once flat. */
  const leaning = (i, point, from) => {
    const axis = cross(from, normals[i]);
    const l = length(axis);
    if (l < 1e-9) return moves[i];
    return compose(moves[i], turnAbout(point, unit(axis), Math.atan2(l, dot(from, normals[i])) * amount));
  };
  const moveOf = ({ face, a, b, index, normal }) => {
    if (face !== undefined) return moves[face];
    const ends = index === undefined ? [a, b] : [index];
    const added = ends.find((vi) => vi >= vertices.length);
    if (added !== undefined) return moves[ownerOfPoint.get(added) ?? plan.root];
    const home = around[ends[0]].find((i) => ends.every((vi) => faces[i].includes(vi)));
    return home === undefined ? moves[plan.root] : leaning(home, vertices[ends[0]], normal);
  };

  const moved = new Map(); // a cutter keeps one copy per move: it is made once only
  const moveSolid = (solid, move) => {
    if (!moved.has(move)) moved.set(move, new Map());
    const done = moved.get(move);
    if (!done.has(solid)) {
      done.set(solid, {
        ...solid,
        vertices: solid.vertices.map((v) => movePoint(move, v)),
        ...(solid.cuts?.length ? { cuts: solid.cuts.map((c) => moveSolid(c, move)) } : {}),
      });
    }
    return done.get(solid);
  };
  const follow = (list) => list.map((s) => moveSolid(s, moveOf(homes.get(s) ?? { face: plan.root })));

  const cutters = mesh.bodyCuts.map((c) => ({ c, box: boxOf(c.vertices) }));
  const patches = new Map();
  mesh.faces.forEach((f, i) => patches.set(faceOwners[i], [...(patches.get(faceOwners[i]) ?? []), f]));
  const plates = [...patches].map(([i, patch]) => {
    const { material, color, ruleKey } = patch[0]; // the rim, when the operations made one
    const look = { material, color, ruleKey };
    const plate = { ...plateOf({ vertices: mesh.vertices, patch, ring: faces[i], centre, radius, look }), ruleKey };
    const box = boxOf(plate.vertices);
    const cuts = [...(ownCuts.get(i) ?? []), ...cutters.filter((x) => boxesMeet(box, x.box)).map((x) => x.c)];
    return moveSolid({ ...plate, ...(cuts.length ? { cuts } : {}) }, moves[i]);
  });

  // the faces of the polyhedron, for the pointer: each with corners of its own
  const baseVertices = [];
  const baseFaces = faces.map((f, i) => f.map((vi) => baseVertices.push(movePoint(moves[i], vertices[vi])) - 1));
  return {
    ...mesh,
    vertices: [],
    faces: [],
    solids: [...plates, ...follow(mesh.solids)],
    edgeSolids: follow(mesh.edgeSolids),
    vertexSolids: follow(mesh.vertexSolids),
    bodyCuts: [],
    wideCutters: [],
    baseVertices,
    baseFaces,
    baseEdges: baseFaces.flatMap((f) => f.map((a, i) => [a, f[(i + 1) % f.length]])),
    allEdges: [],
  };
}
