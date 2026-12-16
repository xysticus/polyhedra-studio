/**
 * POLYHEDRA::morph — the shape between a convex polyhedron and another one, for an amount from 0 to 1.
 *
 * Two ways, both exact, with flat faces all along:
 * - truncate: from a polyhedron to its dual. The corners are cut deeper and deeper, until the cuts meet in the middle of
 *   the way (the cube and the octahedron meet in the cuboctahedron). It needs edges that all touch one sphere: the
 *   Platonic, Archimedean and Catalan solids.
 * - blend: the Minkowski sum (1 − k) A ⊕ k B, for any two convex polyhedra. Its faces are those of A, those of B, and a
 *   parallelogram for each edge of A that crosses an edge of B; they are the same ones from 0 to 1, both excluded.
 *
 * A face keeps all along the kind that it has in the polyhedron it comes from (`kinds`): a triangle whose corners are cut is
 * still face(3), a square still face(4), so that no rule changes on the way. The parallelograms of a blend are face(4).
 * `ids` numbers the faces the same way from 0 to 1, both included, for their random draws.
 *
 * Every shape has its farthest corner at distance 1, like the polyhedra of the catalogue.
 */
import { meanEdge } from './lengths.js';
import { computePolygonNormal } from './mccooey.js';
import { computeDual, extractUniqueEdges } from './polyEngine.js';

export const MORPH_MODES = ['truncate', 'blend'];
/** The target that needs no name: the dual of the base. */
export const MORPH_DUAL = 'dual';
const FLAT = 1e-4;
const END = 1e-4; // closer than this to an end, the shape is the polyhedron of that end

const NEARLY = 1e-3; // as close to the ends as a shape that unfolds goes: the faces that hold its net never vanish

const MOST_CROSSINGS = 2.5e6; // edges of A times edges of B, each pair being looked at once: about one second

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const times = (a, k) => a.map((x) => x * k);
const mix = (a, b, k) => [0, 1, 2].map((i) => a[i] * (1 - k) + b[i] * k);
const length = (a) => Math.hypot(...a);
const unit = (a) => times(a, 1 / (length(a) || 1));

const edgeCount = ({ vertices, faces }) => vertices.length + faces.length - 2;

/** The polyhedron with its farthest corner at distance 1. */
function sized(poly) {
  const r = Math.max(...poly.vertices.map(length));
  return { ...poly, vertices: poly.vertices.map((v) => times(v, 1 / r)) };
}

/** Whether every corner is behind the plane of every face, the centre strictly. */
export function isConvex({ vertices, faces }) {
  return faces.every((f) => {
    const n = computePolygonNormal(vertices, f);
    const d = dot(vertices[f[0]], n);
    return d > FLAT && vertices.every((v) => dot(v, n) < d + FLAT) && f.every((i) => dot(vertices[i], n) > d - FLAT);
  });
}

/** For each edge "a_b" (a < b), the point where it touches the sphere tangent to all edges; null without such a sphere. */
function tangentPoints({ vertices, faces }) {
  const points = new Map();
  let radius = null;
  for (const [a, b] of extractUniqueEdges(faces)) {
    const along = sub(vertices[b], vertices[a]);
    const k = -dot(vertices[a], along) / dot(along, along);
    if (!(k > FLAT && k < 1 - FLAT)) return null;
    const p = mix(vertices[a], vertices[b], k);
    radius ??= length(p);
    if (Math.abs(length(p) - radius) > FLAT) return null;
    points.set(edgeKey(a, b), p);
  }
  return points;
}
const edgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

/** The polyhedron, its corners cut at the fraction `s` of the way to the middle of the edges (1: the cuts meet). */
function truncated(poly, points, s) {
  const { vertices, faces } = poly;
  const out = { name: poly.name, vertices: [], faces: [] };
  const index = new Map();
  const whole = s > 1 - END;
  const at = (a, b) => {
    const key = whole ? edgeKey(a, b) : `${a}>${b}`;
    if (!index.has(key)) {
      index.set(key, out.vertices.length);
      out.vertices.push(mix(vertices[a], points.get(edgeKey(a, b)), whole ? 1 : s));
    }
    return index.get(key);
  };
  const cuts = vertices.map(() => new Map()); // around each corner: the edge that follows each edge
  for (const f of faces) {
    out.faces.push(f.flatMap((a, i) => {
      const prev = f.at(i - 1);
      const next = f[(i + 1) % f.length];
      cuts[a].set(next, prev);
      return whole ? [at(a, next)] : [at(a, prev), at(a, next)];
    }));
  }
  cuts.forEach((after, a) => {
    if (!after.size) return;
    const face = [];
    const first = after.keys().next().value;
    let b = first;
    do { face.push(at(a, b)); b = after.get(b); } while (b !== first && face.length < after.size);
    out.faces.push(face);
  });
  return out;
}

/**
 * When two directions, or two heights, are the same one. The catalogue is written to 1e-6 at worst: on 1,670 pairs, the
 * first setting gives a closed shape but for one, which the second one closes.
 */
const TOLERANCES = [
  { height: 1e-5, normal: 1e-9, side: 1e-7 },
  { height: 1e-6, normal: 1e-10, side: 1e-8 },
  { height: 3e-6, normal: 3e-10, side: 1e-7 },
];

function blendFaces(A, B) {
  let sum;
  for (const tolerance of TOLERANCES) {
    sum = minkowskiFaces(A, B, tolerance);
    if (isClosed(sum.faces)) break;
  }
  return sum;
}

/** Whether each side of a face is the side of one other face, the other way. */
function isClosed(faces) {
  const sides = new Set();
  let count = 0;
  for (const f of faces) f.forEach((a, i) => { count++; sides.add(`${a}_${f[(i + 1) % f.length]}`); });
  return sides.size === count && [...sides].every((s) => sides.has(s.split('_').reverse().join('_')));
}

/** The faces of the Minkowski sum of two convex polyhedra; a corner is a pair: one corner of A, one of B. */
function minkowskiFaces(A, B, tolerance) {
  const normals = [];
  const add = (n) => { if (!normals.some((m) => dot(m, n) > 1 - tolerance.normal)) normals.push(n); };
  const normalsOf = (p) => p.faces.map((f) => computePolygonNormal(p.vertices, f));
  const [nA, nB] = [normalsOf(A), normalsOf(B)];
  nA.forEach(add);
  nB.forEach(add);
  // an edge is an arc between the normals of its two faces: two arcs that cross make a parallelogram
  const arcs = (p, n) => {
    const sides = new Map();
    p.faces.forEach((f, fi) => f.forEach((a, i) => {
      const key = edgeKey(a, f[(i + 1) % f.length]);
      sides.set(key, [...(sides.get(key) ?? []), fi]);
    }));
    return [...sides].map(([key, [f, g]]) => {
      const [a, b] = key.split('_').map(Number);
      return { along: unit(sub(p.vertices[b], p.vertices[a])), from: n[f], to: n[g] };
    });
  };
  const inside = (arc, n) => dot(cross(arc.from, n), cross(arc.from, arc.to)) > tolerance.side && dot(cross(n, arc.to), cross(arc.from, arc.to)) > tolerance.side;
  const arcsB = arcs(B, nB);
  for (const a of arcs(A, nA)) {
    for (const b of arcsB) {
      const c = cross(a.along, b.along);
      if (length(c) < 1e-6) continue;
      const n = unit(c);
      for (const m of [n, times(n, -1)]) if (inside(a, m) && inside(b, m)) add(m);
    }
  }

  const farthest = (p, n) => {
    const d = p.vertices.map((v) => dot(v, n));
    const max = Math.max(...d);
    return d.flatMap((x, i) => (x > max - tolerance.height ? [i] : []));
  };
  const pairs = [];
  const index = new Map();
  const corner = (a, b) => {
    const key = `${a}|${b}`;
    if (!index.has(key)) { index.set(key, pairs.length); pairs.push([a, b]); }
    return index.get(key);
  };
  // the outline of a face goes round the outlines of both, their sides sorted by direction
  const sides = (p, ids, u, v) => {
    const c = ids.reduce((s, i) => s.map((x, k) => x + p.vertices[i][k] / ids.length), [0, 0, 0]);
    const flat = ids.map((i) => { const d = sub(p.vertices[i], c); return { i, x: dot(d, u), y: dot(d, v) }; })
      .sort((s, r) => Math.atan2(s.y, s.x) - Math.atan2(r.y, r.x));
    if (flat.length === 1) return [];
    return flat.map((s, k) => {
      const r = flat[(k + 1) % flat.length];
      return { from: s.i, to: r.i, angle: Math.atan2(r.y - s.y, r.x - s.x) };
    });
  };
  const faces = normals.map((n) => {
    const u = unit(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const v = cross(n, u);
    const [idsA, idsB] = [farthest(A, n), farthest(B, n)];
    const turn = [
      ...sides(A, idsA, u, v).map((s) => ({ ...s, of: 0 })),
      ...sides(B, idsB, u, v).map((s) => ({ ...s, of: 1 })),
    ].sort((s, r) => s.angle - r.angle);
    const at = [0, 1].map((k) => turn.find((s) => s.of === k)?.from ?? [idsA, idsB][k][0]);
    const face = [];
    turn.forEach((s, k) => {
      const next = turn[(k + 1) % turn.length];
      at[s.of] = s.to;
      const gap = (next.angle - s.angle + 2 * Math.PI) % (2 * Math.PI);
      if (Math.min(gap, 2 * Math.PI - gap) > 1e-4) face.push(corner(...at)); // two parallel sides make one
    });
    return face;
  });
  // the kind of each face: first those of A, then those of B that are not also in A, then the parallelograms
  const kinds = normals.map((n) => {
    const sidesIn = (p, of) => p.faces[of.findIndex((m) => dot(m, n) > 1 - tolerance.normal)]?.length;
    const [a, b] = [sidesIn(A, nA), sidesIn(B, nB)];
    return [a ?? b ?? 4, b ?? a ?? 4]; // a face of both takes the kind of A, then of B
  });
  return { pairs, faces, kinds };
}

/**
 * Prepare the way from A to B: the function gives the polyhedron at an amount k from 0 to 1, with `edgeUnit`, the unit `e`
 * of its lengths. This unit goes evenly from the mean edge of A to that of B: the mean edge of the shape itself jumps when
 * its small faces are born, and the thicknesses would jump with it.
 * `B` null: the dual of A.
 */
export function prepareMorph(A, B = null, mode = null) {
  for (const p of [A, B]) {
    if (p && !isConvex(p)) throw new Error(`POLYHEDRA::morph : « ${p.name} » n’est pas convexe (il faut deux polyèdres convexes)`);
  }
  const start = sized(A);
  const dual = sized(computeDual(start));
  const points = tangentPoints(start);
  const isDual = !B || sameCorners(dual, sized(B));
  const end = B ? sized(B) : dual;
  if (mode === 'truncate' && !(isDual && points)) {
    throw new Error(`POLYHEDRA::morph : la troncature demande un polyèdre et son dual, aux arêtes tangentes à une même sphère ; « ${A.name} » et « ${end.name} » se mélangent avec mode: blend`);
  }
  let between;
  if (points && isDual && mode !== 'blend') {
    const back = tangentPoints(dual);
    // the faces of the base first, those of its dual after, on both halves of the way
    const kinds = [start, dual].flatMap((p) => p.faces.map((f) => f.length));
    const ofDual = dual.faces.length;
    between = (k) => {
      if (k <= 0.5) return { ...truncated(start, points, 2 * k), kinds };
      const { vertices, faces } = truncated(dual, back, 2 - 2 * k);
      return { vertices, faces: [...faces.slice(ofDual), ...faces.slice(0, ofDual)], kinds };
    };
  } else {
    if (edgeCount(start) * edgeCount(end) > MOST_CROSSINGS) {
      throw new Error(`POLYHEDRA::morph : « ${A.name} » et « ${end.name} » ont trop d’arêtes pour être mélangés`);
    }
    const { pairs, faces, kinds } = blendFaces(start, end);
    const halves = [0, 1].map((i) => kinds.map((kind) => kind[i]));
    between = (k) => ({ vertices: pairs.map(([a, b]) => mix(start.vertices[a], end.vertices[b], k)), faces, kinds: halves[k <= 0.5 ? 0 : 1] });
  }
  // at the end, a face is the one that had its direction on the way
  const normals = (p) => p.faces.map((f) => computePolygonNormal(p.vertices, f));
  const onTheWay = normals(between(1 - END));
  const endIds = normals(end).map((n) => nearest(onTheWay, n));
  const units = [A, end].map((p) => meanEdge(p.vertices, p.faces));
  return (amount, { whole = true } = {}) => {
    const k = whole ? Math.max(0, Math.min(1, amount)) : Math.max(NEARLY, Math.min(1 - NEARLY, amount));
    if (k < END) return { ...A, edgeUnit: units[0] };
    const name = `${A.name} → ${end.name}`;
    if (k > 1 - END) return { ...end, name, ids: endIds, edgeUnit: units[1] };
    return { ...sized({ ...between(k), name }), edgeUnit: units[0] * (1 - k) + units[1] * k };
  };
}

/** The base with the polyhedron it goes to; `target`: null when the code does not name one. Every reader of a base calls it. */
export function withMorphTarget(basePoly, target) {
  return target ? { ...basePoly, morphTo: target } : basePoly;
}

/** The catalogue name of the polyhedron that a program goes to, or null: without a morph, or towards the dual. */
export function morphTargetName(program) {
  const to = program?.morph?.to;
  return to && to !== MORPH_DUAL ? to : null;
}

const prepared = new WeakMap(); // the last way prepared from a base: an animation asks for it at each image

/**
 * The shape of a base at `amount` (0 to 1) of its morph { to, mode }; `from`: the base itself, or its dual.
 * `whole: false` stops just before both ends, so that the shape keeps the same faces, in the same order.
 */
export function morphedPolyhedron(basePoly, from, { to, mode = null }, amount, options) {
  const target = to === MORPH_DUAL ? null : basePoly.morphTo;
  if (target === undefined) throw new Error(`POLYHEDRA::morph : polyèdre « ${to} » non chargé`);
  const key = `${from.vertices.length}|${from.name}|${to}|${mode}`;
  let way = prepared.get(basePoly);
  if (way?.key !== key) prepared.set(basePoly, (way = { key, at: prepareMorph(from, target, mode) }));
  return way.at(amount, options);
}

/** The index of the direction closest to `n`. */
function nearest(normals, n) {
  let best = 0;
  normals.forEach((m, i) => { if (dot(m, n) > dot(normals[best], n)) best = i; });
  return best;
}

function sameCorners(p, q) {
  return p.vertices.length === q.vertices.length && p.vertices.every((v) => q.vertices.some((w) => length(sub(v, w)) < 1e-3));
}
