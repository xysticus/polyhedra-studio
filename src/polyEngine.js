/**
 * Topological polyhedron modeling engine.
 * Supports per-face-type chained operations (inset, extrude, twist, hollow, pyramid, open)
 * while maintaining clean outward-oriented manifold topology and material/group tags.
 */

import { filledOutlines } from './filledOutlines.js';
import { randomStream, scatterPoints } from './scatter.js';
import { roundedOutline } from './roundedOutline.js';
import { computePolygonCentroid, computePolygonNormal } from './mccooey.js';
import { buildEngraveSolidsOnFace, tryCarveMotifIntoFaceCap, isMotifMoved } from './engraveMotifs.js';
import { directionVector, drawVariants, faceKind, faceRuleKeys, findFaceRule, perpendicular, sameSelector, selectMatchingFaceRules, standPolyhedron, zoneMatches } from './orientation.js';
import { faceApothem, grownOp, growthOf, meanEdge } from './lengths.js';
import { isRandomExpr, resolveOpParams, seededUnitFloat, spreadIndices } from './rng.js';
import { isTimeNode, morphAmountAtTime, programAtTime, scaleAtTime, unfoldAmountAtTime } from './timeExpr.js';
import { morphedPolyhedron } from './morph.js';
import { faceTowards, layOn, lowestFace, openMesh, planNet } from './unfold.js';
import { netStaysPut } from './hasSupport.js';
import { adjustColor, adjustedPalettes, resolveColorParams, resolveHsbColors } from './colorAdjust.js';
import { encodeInlineMaterial } from './materials.js';
import { expandOps, findShape, shapeUse } from './shapes.js';
import { miterSection, miterSlopes } from './miter.js';
import { fanFits, triangulateFace } from './triangulate.js';
import { closeSplit, splitWall, wallParts } from './twistedWalls.js';
import { colorPainter, DEFAULT_STRIPES, extrudeSteps, isStepped, splitAtMidSides } from './stepColors.js';

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scaleVec(v, s) {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function rotateAroundAxis(v, axis, angleRad) {
  if (Math.abs(angleRad) < 1e-9) return v;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const kCrossV = cross(axis, v);
  const kDotV = dot(axis, v);
  return [
    v[0] * c + kCrossV[0] * s + axis[0] * kDotV * (1 - c),
    v[1] * c + kCrossV[1] * s + axis[1] * kDotV * (1 - c),
    v[2] * c + kCrossV[2] * s + axis[2] * kDotV * (1 - c),
  ];
}

/**
 * Compute the dual of a closed polyhedron: by polarity, which makes its faces flat, as long as the centre sees every face
 * from inside (the convex ones, most star ones). For the others (toroids…), its vertices are the middles of the faces.
 */
export function computeDual(poly) {
  const { vertices, faces } = poly;
  const planes = faces.map((f) => {
    const middle = computePolygonCentroid(vertices, f);
    const normal = computePolygonNormal(vertices, f);
    const flat = f.every((vi) => Math.abs(dot(sub(vertices[vi], middle), normal)) < 1e-3); // not a crossed face
    return { middle, normal, distance: flat ? dot(middle, normal) : 0 };
  });
  const farthest = Math.max(...planes.map((p) => p.distance));
  const polar = planes.every((p) => p.distance > 0.1 * farthest);
  const dualVertices = planes.map((p) => (polar ? scaleVec(p.normal, 1 / p.distance) : p.middle));

  // Normalize dual radius to match original max radius (~1)
  let maxR = 0;
  for (const v of dualVertices) {
    const r = Math.hypot(v[0], v[1], v[2]);
    if (r > maxR) maxR = r;
  }
  if (maxR > 0) {
    for (const v of dualVertices) {
      v[0] /= maxR; v[1] /= maxR; v[2] /= maxR;
    }
  }

  // For each original vertex, find all incident faces and order them cyclically around the vertex
  const vertexToFaces = Array.from({ length: vertices.length }, () => []);
  faces.forEach((f, fi) => {
    for (const vi of f) {
      vertexToFaces[vi].push(fi);
    }
  });

  const dualFaces = [];
  for (let vi = 0; vi < vertices.length; vi++) {
    const incident = vertexToFaces[vi];
    if (incident.length < 3) continue;

    const turned = facesAround(vi, incident, faces);
    if (turned) {
      dualFaces.push(turned);
      continue;
    }

    const vPos = vertices[vi];
    const len = Math.hypot(vPos[0], vPos[1], vPos[2]) || 1;
    const normal = [vPos[0] / len, vPos[1] / len, vPos[2] / len];

    // Build tangent basis around normal
    const ref = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = cross(normal, ref);
    const uLen = Math.hypot(u[0], u[1], u[2]) || 1;
    const uUnit = [u[0] / uLen, u[1] / uLen, u[2] / uLen];
    const wUnit = cross(normal, uUnit);

    const ordered = incident
      .map((fi) => {
        const d = sub(dualVertices[fi], vPos);
        const angle = Math.atan2(dot(d, wUnit), dot(d, uUnit));
        return { fi, angle };
      })
      .sort((a, b) => a.angle - b.angle)
      .map((item) => item.fi);

    dualFaces.push(ordered);
  }

  return {
    name: `Dual(${poly.name})`,
    vertices: dualVertices,
    faces: dualFaces,
  };
}

/** The faces around a vertex, counterclockwise seen from outside, or null if they do not make a single loop. */
function facesAround(vi, incident, faces) {
  const sides = incident.map((fi) => {
    const f = faces[fi], at = f.indexOf(vi);
    return { fi, next: f[(at + 1) % f.length], prev: f.at(at - 1) };
  });
  const starting = new Map(sides.map((s) => [s.next, s]));
  const loop = [];
  for (let s = sides[0]; s && !loop.includes(s.fi); s = starting.get(s.prev)) loop.push(s.fi);
  return loop.length === incident.length && starting.get(sides.find((s) => s.fi === loop.at(-1)).prev) === sides[0] ? loop : null;
}

/**
 * Extract unique undirected edges from a polygon list.
 */
export function extractUniqueEdges(faces) {
  const seen = new Set();
  const edges = [];
  for (const f of faces) {
    const n = f.length;
    for (let i = 0; i < n; i++) {
      const a = f[i];
      const b = f[(i + 1) % n];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([a, b]);
      }
    }
  }
  return edges;
}

/**
 * Extract unique undirected edges with topological metadata:
 * adjacent face side counts [minN, maxN], averaged outward normal,
 * length, and 1-based lengthClass (grouped within 1e-3 relative tolerance).
 */
export function extractEdgeTopology(vertices, faces, kinds = null) {
  const edgeMap = new Map();
  const faceNormals = faces.map((f) => computePolygonNormal(vertices, f));

  for (let fi = 0; fi < faces.length; fi++) {
    const f = faces[fi];
    const n = f.length;
    const fNorm = faceNormals[fi];
    for (let i = 0; i < n; i++) {
      const a = f[i];
      const b = f[(i + 1) % n];
      const u = a < b ? a : b;
      const v = a < b ? b : a;
      const key = `${u}_${v}`;
      let rec = edgeMap.get(key);
      if (!rec) {
        rec = {
          a: u,
          b: v,
          sides: [],
          normalSum: [0, 0, 0],
        };
        edgeMap.set(key, rec);
      }
      rec.sides.push(kinds?.[fi] ?? n);
      rec.normalSum[0] += fNorm[0];
      rec.normalSum[1] += fNorm[1];
      rec.normalSum[2] += fNorm[2];
    }
  }

  const edges = [];
  for (const rec of edgeMap.values()) {
    const va = vertices[rec.a];
    const vb = vertices[rec.b];
    const length = Math.hypot(vb[0] - va[0], vb[1] - va[1], vb[2] - va[2]);

    let nx = rec.normalSum[0];
    let ny = rec.normalSum[1];
    let nz = rec.normalSum[2];
    let nLen = Math.hypot(nx, ny, nz);
    if (nLen < 1e-6) {
      nx = (va[0] + vb[0]) * 0.5;
      ny = (va[1] + vb[1]) * 0.5;
      nz = (va[2] + vb[2]) * 0.5;
      nLen = Math.hypot(nx, ny, nz) || 1;
    }

    const sortedSides = [...rec.sides].sort((x, y) => x - y);
    const faceSides =
      sortedSides.length >= 2
        ? [sortedSides[0], sortedSides[sortedSides.length - 1]]
        : [sortedSides[0] || 0, sortedSides[0] || 0];

    edges.push({
      a: rec.a,
      b: rec.b,
      faceSides,
      normal: [nx / nLen, ny / nLen, nz / nLen],
      length,
      lengthClass: 1,
    });
  }

  // Group lengths into 1-based classes sorted from shortest to longest
  const uniqueLengths = [];
  const sortedByLen = [...edges].sort((e1, e2) => e1.length - e2.length);
  for (const e of sortedByLen) {
    let clsIdx = -1;
    for (let k = 0; k < uniqueLengths.length; k++) {
      const ref = uniqueLengths[k];
      if (Math.abs(e.length - ref) <= Math.max(1e-4, ref * 1e-3)) {
        clsIdx = k;
        break;
      }
    }
    if (clsIdx === -1) {
      clsIdx = uniqueLengths.length;
      uniqueLengths.push(e.length);
    }
    e.lengthClass = clsIdx + 1;
  }

  return {
    edges,
    lengthClassCount: uniqueLengths.length,
  };
}

/**
 * Extract topological metadata for each vertex:
 * degree (valence), sorted incident face side counts, averaged outward normal,
 * and a canonical tangent reference direction aligned with the first incident edge.
 */
export function extractVertexTopology(vertices, faces, kinds = null) {
  const nVerts = vertices.length;
  const incidentSides = Array.from({ length: nVerts }, () => []);
  const neighbors = Array.from({ length: nVerts }, () => new Set());
  const normalSums = Array.from({ length: nVerts }, () => [0, 0, 0]);

  for (let fi = 0; fi < faces.length; fi++) {
    const f = faces[fi];
    const fn = f.length;
    const fNorm = computePolygonNormal(vertices, f);
    for (let i = 0; i < fn; i++) {
      const vi = f[i];
      const vNext = f[(i + 1) % fn];
      const vPrev = f[(i - 1 + fn) % fn];
      incidentSides[vi].push(kinds?.[fi] ?? fn);
      neighbors[vi].add(vNext);
      neighbors[vi].add(vPrev);
      normalSums[vi][0] += fNorm[0];
      normalSums[vi][1] += fNorm[1];
      normalSums[vi][2] += fNorm[2];
    }
  }

  const out = [];
  for (let vi = 0; vi < nVerts; vi++) {
    const v = vertices[vi];
    let nx = normalSums[vi][0];
    let ny = normalSums[vi][1];
    let nz = normalSums[vi][2];
    let nLen = Math.hypot(nx, ny, nz);
    if (nLen < 1e-6) {
      nx = v[0];
      ny = v[1];
      nz = v[2];
      nLen = Math.hypot(nx, ny, nz) || 1;
    }
    const normal = [nx / nLen, ny / nLen, nz / nLen];

    const nbrArr = [...neighbors[vi]];
    const degree = nbrArr.length;
    const faceSides = [...incidentSides[vi]].sort((a, b) => a - b);

    let refDir = null;
    if (nbrArr.length > 0) {
      const nb = vertices[nbrArr[0]];
      const d = sub(nb, v);
      const proj = sub(d, scaleVec(normal, dot(d, normal)));
      const pLen = Math.hypot(proj[0], proj[1], proj[2]);
      if (pLen > 1e-5) refDir = scaleVec(proj, 1 / pLen);
    }
    if (!refDir) {
      const ref = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const u = cross(normal, ref);
      const uLen = Math.hypot(u[0], u[1], u[2]) || 1;
      refDir = scaleVec(u, 1 / uLen);
    }

    out.push({
      index: vi,
      pos: v,
      degree,
      faceSides,
      normal,
      refDir,
    });
  }

  return out;
}

/**
 * The polyhedron the rules build on: the dual if asked, on its way to another one (POLYHEDRA::morph), stood on a face, an edge or a vertex, then stretched along
 * the three axes of the scene (POLYHEDRA::scale = x, y, z; y is the vertical). A stretch keeps the faces flat and
 * the standing face horizontal. One that unfolds (POLYHEDRA::unfold) lies on its lowest face. A stretched polyhedron keeps its unstretched vertices in `unstretched`: its
 * selectors (classes of edge lengths) and its unit `e` stay those of the solid before the stretch.
 */
export function workingPolyhedron(basePoly, program) {
  let poly = { name: basePoly.name, vertices: basePoly.vertices.map((v) => [...v]), faces: basePoly.faces.map((f) => [...f]) };
  if (program.dual) poly = computeDual(poly);
  const start = poly;
  if (program.morph) poly = morphedPolyhedron(basePoly, start, program.morph, morphAmountAtTime(program.morph, program.time ?? 0), { whole: !program.unfold });
  poly = standPolyhedron(poly, program.stand, start);
  // the net opens on the lowest face of the start, at every moment of a morph or of a stretch
  const root = program.unfold ? faceTowards(poly, lowestFace(standPolyhedron(start, program.stand, start))) : null;
  const k = scaleAtTime(program.scale, program.time ?? 0);
  if (k && !k.every((x) => x === 1)) {
    poly = { ...poly, vertices: poly.vertices.map((v) => [v[0] * k[0], v[1] * k[1], v[2] * k[2]]), unstretched: poly.vertices };
  }
  return root === null ? poly : layOn(poly, root);
}

const nets = new WeakMap(); // the last net planned from a base: an animation asks for it at each image
const NET_LOOKS = 8;

/** The net of a program, the same one at every moment when its polyhedron changes with time (POLYHEDRA::morph, scale). */
function netOf(basePoly, program, poly) {
  const key = JSON.stringify([program.dual, program.morph, program.stand, program.scale, program.base]);
  if (nets.get(basePoly)?.key !== key) {
    const moving = isTimeNode(program.morph?.amount) || (Array.isArray(program.scale) && program.scale.some(isTimeNode));
    const looks = moving ? Array.from({ length: NET_LOOKS + 1 }, (_, i) => workingPolyhedron(basePoly, { ...program, time: i / NET_LOOKS })) : poly;
    nets.set(basePoly, { key, plan: planNet(looks) });
  }
  return nets.get(basePoly).plan;
}

/** What face(…) calls the face `i`: its number of sides, or, on the way of a morph, those it has where it comes from. */
const kindOfFace = (poly, i) => poly.kinds?.[i] ?? faceKind(poly.vertices, poly.faces[i]);

/** Edge topology of a working polyhedron: its length classes are those of the polyhedron before the stretch. */
function workingEdgeTopology(poly) {
  const topo = extractEdgeTopology(poly.vertices, poly.faces, poly.kinds);
  if (!poly.unstretched) return topo;
  const before = extractEdgeTopology(poly.unstretched, poly.faces, poly.kinds);
  topo.edges.forEach((e, i) => { e.lengthClass = before.edges[i].lengthClass; });
  return { ...topo, lengthClassCount: before.lengthClassCount };
}

/** The unit `e` of a working polyhedron: its mean edge, before the stretch; that of a morph goes evenly from end to end. */
const workingEdgeUnit = (poly) => poly.edgeUnit ?? meanEdge(poly.unstretched ?? poly.vertices, poly.faces);

/**
 * Inspect face, edge, and vertex types of a polyhedron.
 */
/**
 * Each face of a polyhedron, as the face(…, n: …) selector numbers it: { n (from 1), kind (4, or '5/2' for a star),
 * centre, normal (outward, unit) }, rounded to 3 decimals. On a working polyhedron (workingPolyhedron), the centre and
 * the normal are those of the scene: the normal tells which faces face(up), face(down) and face(side) select.
 */
export function listFaces(poly) {
  const r3 = (v) => v.map((x) => Math.round(x * 1000) / 1000 + 0);
  return poly.faces.map((f, i) => ({
    n: i + 1,
    kind: kindOfFace(poly, i),
    centre: r3(computePolygonCentroid(poly.vertices, f)),
    normal: r3(computePolygonNormal(poly.vertices, f)),
  }));
}

export function summarizePolyhedron(poly) {
  const counts = new Map();
  const kinds = poly.faces.map((_, i) => kindOfFace(poly, i));
  for (const kind of kinds) {
    counts.set(kind, (counts.get(kind) || 0) + 1);
  }
  const faceTypes = [...counts.entries()]
    .sort((a, b) => parseInt(a[0], 10) - parseInt(b[0], 10) || String(a[0]).length - String(b[0]).length)
    .map(([sides, count]) => {
      // apothem of the first face of this type (radius of the polyhedron = 1)
      return { sides, count, apothem: faceApothem(poly.vertices, poly.faces[kinds.indexOf(sides)]) };
    });

  const { edges, lengthClassCount } = extractEdgeTopology(poly.vertices, poly.faces, poly.kinds);
  const edgeCounts = new Map();
  for (const e of edges) {
    const key =
      lengthClassCount > 1
        ? `${e.faceSides[0]}_${e.faceSides[1]}_${e.lengthClass}`
        : `${e.faceSides[0]}_${e.faceSides[1]}`;
    const existing = edgeCounts.get(key);
    if (existing) {
      existing.count++;
    } else {
      edgeCounts.set(key, {
        faceSides: e.faceSides,
        lengthClass: lengthClassCount > 1 ? e.lengthClass : null,
        count: 1,
      });
    }
  }
  const edgeTypes = [...edgeCounts.values()].sort(
    (a, b) =>
      a.faceSides[0] - b.faceSides[0] ||
      a.faceSides[1] - b.faceSides[1] ||
      (a.lengthClass || 0) - (b.lengthClass || 0)
  );

  const vertMeta = extractVertexTopology(poly.vertices, poly.faces, poly.kinds);
  const vertCounts = new Map();
  const degreesSeen = new Map();
  for (const vm of vertMeta) {
    const fKey = vm.faceSides.join(',');
    if (!degreesSeen.has(vm.degree)) degreesSeen.set(vm.degree, new Set());
    degreesSeen.get(vm.degree).add(fKey);
    const key = `${vm.degree}__${fKey}`;
    const existing = vertCounts.get(key);
    if (existing) {
      existing.count++;
    } else {
      vertCounts.set(key, {
        degree: vm.degree,
        faceSides: vm.faceSides,
        count: 1,
      });
    }
  }
  const vertexTypes = [...vertCounts.values()]
    .map((vt) => ({
      ...vt,
      needsFaceConfig: (degreesSeen.get(vt.degree)?.size || 0) > 1,
    }))
    .sort(
      (a, b) =>
        a.degree - b.degree || a.faceSides.join(',').localeCompare(b.faceSides.join(','))
    );

  return {
    name: poly.name,
    vertexCount: poly.vertices.length,
    edgeCount: edges.length,
    faceCount: poly.faces.length,
    edgeLength: meanEdge(poly.vertices, poly.faces),
    faceTypes,
    edgeTypes,
    vertexTypes,
    lengthClassCount,
  };
}

/**
 * Apply parsed DSL program to a base McCooey polyhedron.
 * Returns:
 *   - vertices: [[x,y,z], ...]
 *   - faces: [{ indices: [...], material: string, color: string }, ...]
 *   - baseVertices: [[x,y,z], ...]
 *   - baseEdges: [[i,j], ...]
 *   - allEdges: [[i,j], ...]
 *   - isOpen: boolean (true if any face was deleted/opened)
 */
/** An extrusion of no height, no overhang, no bevel and no twist, the same size at both ends: nothing to build. */
function isNullExtrude(op) {
  if (op.type !== 'extrude') return false;
  const zero = (v) => v === undefined || v === 0;
  const one = (v) => v === undefined || v === 1;
  return op.height === 0 && zero(op.outset) && zero(op.bevel) && zero(op.twist) && zero(op.angle) && zero(op.fillet)
    && one(op.scale) && one(op.scaleX) && one(op.scaleY) && one(op.baseScale) && !op.detach;
}

export function buildPolyhedronMesh(basePoly, program) {
  const timed = program;
  // the model at one time of its animation (program.time, from 0 to 1; 0 when it is not animated)
  program = programAtTime(program, program.time ?? 0);
  // hsb(…) made #rrggbb, now that its numbers are known
  program = resolveHsbColors(program);
  // palettes with their settings (PALETTE::name = #a, #b, hue: 30): their colours adjusted once, for every rule
  if (program.paletteAdjust && Object.keys(program.paletteAdjust).length) {
    program = { ...program, palettes: adjustedPalettes(program.palettes || {}, program.paletteAdjust) };
  }
  const workingPoly = workingPolyhedron(basePoly, program);
  // what the unit `e` stands for; a lone sample face keeps the one of its polyhedron
  program = { ...program, edgeUnit: program.edgeUnit ?? workingEdgeUnit(workingPoly) };

  const baseVertices = workingPoly.vertices.map((v) => [...v]);
  const baseEdgeTopo = workingEdgeTopology(workingPoly);
  const baseVertexTopo = extractVertexTopology(workingPoly.vertices, workingPoly.faces, workingPoly.kinds);
  const baseEdges = baseEdgeTopo.edges.map((e) => [e.a, e.b]);

  const vertices = workingPoly.vertices.map((v) => [...v]);
  const outFaces = [];
  const solids = [];
  const bodyCuts = []; // solids to remove from the closed body (see cuts.js)
  const wideCuts = []; // those of begin(subtract, from: all)
  const homes = new Map(); // the face, the edge or the vertex that each solid belongs to
  const faceOwners = []; // the face that each of outFaces comes from
  const ownCuts = new Map(); // what cuts a face of an open shell, and no other
  const amount = unfoldAmountAtTime(program.unfold); // opened, each face of the body becomes a plate (see unfold.js)
  let isOpen = false;

  const defaultColor = '#5b8def';
  const progSeed = program.seed ?? 0;
  const progPalettes = program.palettes || null;

  // Pre-scan: determine if any face type present on the polyhedron leaves the base shell open
  // (missing/hidden rule, open(), frame, corners, or detached extrude/pyramid).
  // When the base shell is already open, standalone extrude/pyramid ops on other face types
  // automatically emit closed watertight solids instead of open-bottomed shell caps.
  const opIsInherentlyDetached = (rawOp) => {
    // a draw or a relative length: its value is not known yet, count it as different from the default
    const op = Object.values(rawOp).some(isRandomExpr)
      ? Object.fromEntries(Object.entries(rawOp).map(([k, v]) => [k, isRandomExpr(v) ? (k === 'baseScale' ? 2 : 1) : v]))
      : rawOp;
    if (op.type === 'frame' || op.type === 'corners' || op.type === 'dome' || op.type === 'scatter') return true;
    if (op.type === 'extrude' || op.type === 'twist') {
      return (
        Math.abs(op.outset ?? 0) > 1e-6 ||
        (op.anchor ?? 'out') !== 'out' ||
        Math.abs((op.baseScale ?? 1) - 1) > 1e-4 ||
        Math.abs(op.roll ?? 0) > 1e-4 ||
        isStepped(op) ||
        Boolean(op.cornerColor) ||
        (op.round ?? 0) > 0 ||
        (op.fillet ?? 0) > 1e-6 ||
        (op.bevel ?? 0) > 1e-6
      );
    }
    if (op.type === 'pyramid' || op.type === 'stellate') {
      return (
        Math.abs(op.outset ?? 0) > 1e-6 ||
        (op.anchor ?? 'out') !== 'out' ||
        Math.abs((op.baseScale ?? 1) - 1) > 1e-4 ||
        Math.abs(op.roll ?? 0) > 1e-4 ||
        Math.abs(op.twist ?? 0) > 1e-4 ||
        Boolean(op.cornerColor) ||
        (op.round ?? 0) > 0
      );
    }
    return false;
  };

  // An extrusion made apart only for its outline (bevel, round, fillet, corner colours) that starts right on the
  // face, outwards. A base resized or turned (baseScale, roll) takes the place of the face instead.
  const standsOnFace = (op) => {
    if (op.type !== 'extrude' && op.type !== 'twist') return false;
    if ((op.anchor ?? 'out') !== 'out' || (op.outset ?? 0) !== 0) return false;
    if ((op.baseScale ?? 1) !== 1 || (op.roll ?? 0) !== 0) return false;
    const h = op.height ?? 0.2;
    return (typeof h === 'number' ? h : h?.expr === 'length' ? h.value : NaN) > 0;
  };
  // Plain stairs rise from the face, and so does an extrusion standing on it: the face stays in place under
  // them, closed, and holds them to the body
  const restsOnFace = (rawOp) =>
    rawOp.type === 'dome' ||
    rawOp.type === 'scatter' ||
    (isStepped(rawOp) && !(rawOp.height <= 0) && !opIsInherentlyDetached({ ...rawOp, stepped: false })) ||
    (opIsInherentlyDetached(rawOp) && standsOnFace(rawOp));

  // An extrusion made apart: the operations after it go on on its end, and no longer touch the shell
  const leavesTheShell = (rawOp) => rawOp.type === 'dome' || ((rawOp.type === 'extrude' || rawOp.type === 'twist') && opIsInherentlyDetached(rawOp));

  // Operations that build the shell of the polyhedron: those that follow a begin(...) only add or remove solids
  const mainBranch = (ops) => {
    const i = ops.findIndex((op) => op.type === 'begin');
    return i < 0 ? ops : ops.slice(0, i);
  };

  let shellWillBeOpen = Boolean(program.isolated);
  const drawIdx = (i) => workingPoly.ids?.[i] ?? i; // a face draws the same values all along a morph
  const faceRulesOf = workingPoly.faces.map((f, idx) => drawVariants(
    selectMatchingFaceRules(kindOfFace(workingPoly, idx), computePolygonNormal(workingPoly.vertices, f), program.faceRules, idx),
    { seed: progSeed, kind: 'face', idx: drawIdx(idx) }
  ));
  const faceKeys = faceRuleKeys(program.faceRules);
  // visible rules of each face, with the operations of the shapes they call
  const faceRunsOf = faceRulesOf.map((rules, idx) => rules
    .filter((r) => !r.hidden)
    .map((rule) => ({ rule, ops: expandOps(rule.ops, program, { seed: progSeed, kind: 'face', idx: drawIdx(idx) }) }))
    .filter(({ ops }) => !ops.some((op) => op.type === 'hide')));
  const distinctRuns = new Map(faceRunsOf.map((runs, idx) => [
    program.shapes?.length ? idx : runs.map((r) => program.faceRules.indexOf(r.rule)).join(), runs,
  ]));
  for (const activeRules of distinctRuns.values()) {
    if (activeRules.length === 0) {
      shellWillBeOpen = true;
      break;
    }
    let typeDetached = false;
    let typeSurface = false;
    for (const rawOp of mainBranch(activeRules.flatMap((r) => r.ops))) {
      if (rawOp.hidden) continue;
      if (rawOp.type === 'open' || rawOp.type === 'delete' || rawOp.type === 'hide') {
        shellWillBeOpen = true;
        break;
      }
      if (restsOnFace(rawOp)) {
        if (leavesTheShell(rawOp)) break;
        continue;
      }
      if (opIsInherentlyDetached(rawOp)) {
        typeDetached = true;
        if (leavesTheShell(rawOp)) break;
      } else if (
        rawOp.type === 'inset' ||
        rawOp.type === 'hollow' ||
        rawOp.type === 'extrude' ||
        rawOp.type === 'twist' ||
        rawOp.type === 'pyramid' ||
        rawOp.type === 'stellate' ||
        (rawOp.type === 'engrave' && rawOp.mode === 'carve')
      ) {
        typeSurface = true;
      }
    }
    if (shellWillBeOpen || (typeDetached && !typeSurface)) {
      shellWillBeOpen = true;
      break;
    }
  }

  const hasLaterSurfaceOp = (opsList, startIdx) => {
    for (let j = startIdx + 1; j < opsList.length; j++) {
      const next = opsList[j];
      if (!next || next.hidden) continue;
      if (next.type === 'begin' || leavesTheShell(next)) return false;
      if (
        next.type === 'inset' ||
        next.type === 'hollow' ||
        next.type === 'open' ||
        next.type === 'delete' ||
        (next.type === 'engrave' && next.mode === 'carve')
      ) {
        return true;
      }
      if (
        (next.type === 'extrude' || next.type === 'twist' || next.type === 'pyramid' || next.type === 'stellate') &&
        !opIsInherentlyDetached(next)
      ) {
        return true;
      }
    }
    return false;
  };

  // spread(): neighbours are looked up among the faces sharing the same rules
  const spreadFace = makeSpreader('face', progSeed, workingPoly.faces, (f, i) => program.faceRules.indexOf(faceRulesOf[i][0]), (f) => {
    const edges = f.map((a, i) => {
      const b = f[(i + 1) % f.length];
      return a < b ? `${a}_${b}` : `${b}_${a}`;
    });
    return { hard: edges, soft: f };
  });

  // cornerColor: drawn per vertex, whatever the face or the operation, so that all faces around a vertex agree
  const spreadCorner = makeSpreader('vertex', progSeed, baseVertexTopo, () => 0, (v) => ({
    hard: baseEdgeTopo.edges.filter((e) => e.a === v.index || e.b === v.index).map((e) => `${e.a}_${e.b}`),
    soft: [],
  }));
  const cornerPainter = (val, vertIdx, current) => colorPainter(val, {
    current,
    seed: progSeed,
    palettes: progPalettes,
    kind: 'vertex',
    elemIdx: vertIdx,
    key: 'cornerColor',
    spread: (n) => spreadCorner(vertIdx, n),
  });

  for (let faceIdx = 0; faceIdx < workingPoly.faces.length; faceIdx++) {
    const origFace = workingPoly.faces[faceIdx];
    const sides = origFace.length;
    const activeRules = faceRunsOf[faceIdx];

    if (activeRules.length === 0) {
      isOpen = true;
      continue;
    }

    // Chain all ops from matching rules on this face
    const ruleKey = faceKeys[program.faceRules.indexOf(activeRules[0].rule)];
    const faceStartIdx = outFaces.length;
    const solidStartIdx = solids.length;
    let currentRing = [...origFace];
    let closed = false;
    let explicitlyOpened = false;
    let hasDetachedSolid = false;
    let hasSurfaceOp = false;
    let currentColor = defaultColor;
    // the colour of an extrusion resting on the face (extrude(color: …)) for its cap, which stays the face's ring:
    // it holds while that ring is the one closed at the end and no color(…) comes after
    let capColor = null;
    let capRing = null;
    let currentMat = `face_${sides}`;

    const ops = activeRules.flatMap((r) => r.ops);
    const mainOps = mainBranch(ops);

    // begin(...): the next operations start again from the base face, and leave the shell alone
    let branch = null; // { mode, hidden, start: index of its first solid }
    let mainState = null; // state of the first branch, found again at the end
    // after an extrusion made apart, the next operations go on on its end, away from the shell: the state of the face
    let aside = null;
    let ended = false; // a dome closed in a point: nothing more can go on it
    const reliefs = []; // the reliefs engraved on the face so far: { solids, top }
    const backToFace = () => {
      if (!aside) return;
      ({ currentRing, closed, hasDetachedSolid, hasSurfaceOp } = aside);
      vertices.length = aside.vertexCount;
      aside = null;
      ended = false;
    };
    const faceCuts = [];
    const faceWideCuts = []; // { cutters, start: index of the first solid made after them }
    const endBranch = () => {
      if (branch?.mode !== 'subtract') return;
      const made = solids.splice(branch.start);
      const cutters = made.filter((s) => s.booleanOp !== 'subtract');
      solids.push(...made.filter((s) => s.booleanOp === 'subtract'));
      for (const c of cutters) stretchCutter(c, computePolygonNormal(vertices, origFace));
      if (!cutters.length) return;
      if (branch.from === 'all') {
        faceWideCuts.push({ cutters, start: branch.start });
        return;
      }
      for (let k = solidStartIdx; k < branch.start; k++) {
        if (solids[k].booleanOp !== 'subtract') solids[k].cuts = [...(solids[k].cuts || []), ...cutters];
      }
      faceCuts.push(...cutters);
    };

    const growth = program.morph ? growthOf(vertices, origFace, program.edgeUnit) : 1;
    const lengths = () => ({ e: program.edgeUnit * growth, a: faceApothem(vertices, origFace), ring: faceApothem(vertices, currentRing) });
    for (let opIdx = 0; opIdx < ops.length; opIdx++) {
      const rawOp = ops[opIdx];
      if (rawOp.type === 'begin') {
        endBranch();
        backToFace();
        mainState ||= { currentRing, closed, hasDetachedSolid, hasSurfaceOp, currentColor, currentMat, vertexCount: vertices.length };
        branch = { mode: rawOp.mode, from: rawOp.from, hidden: Boolean(rawOp.hidden), start: solids.length };
        currentRing = [...origFace];
        closed = false;
        continue;
      }
      if (rawOp.hidden || branch?.hidden) continue;
      const op = resolveColorParams(resolveOpParams(grownOp(rawOp, growth), {
        seed: progSeed,
        palettes: progPalettes,
        kind: 'face',
        elemIdx: drawIdx(faceIdx),
        opIdx,
        spread: (n) => spreadFace(faceIdx, n),
        lengths,
      }), currentColor);
      const stepPaint = colorPainter(op.stepColor, {
        current: currentColor,
        seed: progSeed,
        palettes: progPalettes,
        kind: 'face',
        elemIdx: drawIdx(faceIdx),
        opIdx,
        key: 'stepColor',
        spread: (n) => spreadFace(faceIdx, n),
      }, { perStep: true });
      const cornerPaint = op.cornerColor ? origFace.map((vi) => cornerPainter(op.cornerColor, vi, currentColor)) : null;
      // an extrusion grown down to nothing (a film's assembly prism, once closed) leaves the face as it is
      if (isNullExtrude(op)) continue;
      if (op.type === 'color') {
        currentColor = adjustColor(op.value ?? currentColor, op);
        capColor = null;
        continue;
      }
      if (op.type === 'material') {
        currentMat = encodeInlineMaterial(op.value, op);
        continue;
      }
      if (ended) continue;

      if (op.type === 'dome') {
        const made = buildDomes(vertices, currentRing, {
          height: op.height ?? 0.3,
          profile: op.profile ?? 2,
          overhang: op.overhang ?? 0,
          circle: op.circle ?? 0.5,
          top: op.top ?? 0,
          slope: op.slope ?? 90,
          steps: op.steps ?? 12,
          material: currentMat,
          color: op.color || currentColor,
          stepPaint,
        });
        if (!made) continue;
        if ((op.height ?? 0.3) < 0 && branch?.mode !== 'subtract') {
          // a hollow: cut from the body and from the shapes of the face
          for (const x of solids.slice(solidStartIdx)) if (x.booleanOp !== 'subtract') x.cuts = [...(x.cuts || []), ...made.solids];
          faceCuts.push(...made.solids);
        } else {
          solids.push(...made.solids);
          if (!aside && (shellWillBeOpen || branch)) hasDetachedSolid = true;
        }
        // what follows goes on on its flat top, if it has one; the face stays as it is
        if (!branch) {
          aside ||= { currentRing, closed, hasDetachedSolid, hasSurfaceOp, vertexCount: vertices.length };
          if (made.top) {
            currentRing = made.top.map((pt) => vertices.push(pt) - 1);
            closed = false;
          } else ended = true;
        }
        continue;
      }
      if (op.type === 'scatter') {
        const random = randomStream(`${progSeed}:${drawIdx(faceIdx)}:${rawOp.seed ?? 1}`);
        for (const [i, { at, normal }] of scatterSpots(vertices, currentRing, op.count ?? 7, random).entries()) {
          // each piece draws its own values: rand() and pick() differ from one to the next
          const item = resolveOpParams(grownOp(rawOp, growth), { seed: progSeed, palettes: progPalettes, kind: 'face', elemIdx: drawIdx(faceIdx), opIdx: `${opIdx}.${i}`, lengths });
          const solid = buildScatterPiece(at, normal, item, { material: currentMat, color: item.color || currentColor, turn: random() * Math.PI * 2 });
          if (!solid) continue;
          if (item.form !== 'sphere' && item.height < 0 && branch?.mode !== 'subtract') {
            // going in: a hole cut from the body and from the shapes of the face (craters, windows)
            for (const x of solids.slice(solidStartIdx)) if (x.booleanOp !== 'subtract') x.cuts = [...(x.cuts || []), solid];
            faceCuts.push(solid);
          } else solids.push(solid);
        }
        if (!aside && (shellWillBeOpen || branch)) hasDetachedSolid = true;
        continue;
      }
      if (op.type === 'engrave' && (op.mode === 'through' || (op.mode === 'carve' && isMotifMoved(op)))) {
        const main = mainState || { hasDetachedSolid, hasSurfaceOp };
        const cutting = branch?.mode === 'subtract';
        const own = solids.slice(solidStartIdx, cutting ? branch.start : undefined).filter((s) => s.booleanOp !== 'subtract');
        // right through the shapes of the face, and through the whole body when they are joined to it
        const pieces = own.map((s) => s.vertices);
        if (cutting || !own.length || !main.hasDetachedSolid || main.hasSurfaceOp) pieces.push(vertices);
        const range = op.mode === 'through'
          ? throughRange(pieces, computePolygonCentroid(vertices, currentRing), computePolygonNormal(vertices, currentRing))
          : [(op.outset ?? 0) - op.depth, (op.outset ?? 0) + 0.006];
        const cutters = buildEngraveSolidsOnFace(vertices, currentRing, op, currentColor, currentMat, range);
        if (cutting) {
          solids.push(...cutters);
        } else {
          for (const s of own) s.cuts = [...(s.cuts || []), ...cutters];
          faceCuts.push(...cutters);
        }
        continue;
      }

      if (op.type === 'engrave') {
        // a hollow after a relief on the face (a crater and its rim): it cuts the relief too
        if (op.mode === 'carve' && reliefs.length) {
          const top = Math.max(...reliefs.map((r) => r.top));
          const depth = Math.max(0.004, Math.abs(op.depth ?? 0.03));
          const cutters = buildEngraveSolidsOnFace(vertices, currentRing, op, currentColor, currentMat, [(op.outset ?? 0) - depth, top + 0.006]);
          for (const r of reliefs) for (const s of r.solids) s.cuts = [...(s.cuts || []), ...cutters];
        }
        if (op.mode === 'carve' && !closed && !branch && !aside) {
          const carvedDirectly = tryCarveMotifIntoFaceCap(
            vertices,
            outFaces,
            currentRing,
            op,
            currentColor,
            currentMat
          );
          if (carvedDirectly) {
            hasSurfaceOp = true;
            closed = true;
            continue;
          }
        }
        const engraveSolids = buildEngraveSolidsOnFace(
          vertices,
          currentRing,
          op,
          currentColor,
          currentMat
        );
        for (const s of engraveSolids) solids.push(s);
        if (op.mode !== 'carve' && engraveSolids.length) {
          reliefs.push({ solids: engraveSolids, top: (op.outset ?? 0) + Math.max(0.004, Math.abs(op.depth ?? 0.03)) });
        }
        continue;
      }

      if (op.type === 'corners') {
        const fNormal = computePolygonNormal(vertices, currentRing);
        const col = op.color || currentColor;
        for (const vi of currentRing) {
          const solid = buildSphereSolid(vertices[vi], fNormal, {
            radius: op.radius ?? 0.032,
            segments: op.segments ?? 12,
            stretch: op.stretch ?? 1.0,
            outset: op.outset ?? 0,
            material: `${currentMat}_corners`,
            color: col,
          });
          if (solid) solids.push(solid);
        }
        hasDetachedSolid = true;
        continue;
      }

      if (op.type === 'frame') {
        const thickness = Math.max(0.005, op.thickness ?? 0.12);
        const outset = op.outset ?? 0;
        const anchor = op.anchor ?? 'out';
        const ratio = clamp(op.ratio ?? 0.32, 0.05, 0.92);
        const holeScale = op.holeScale !== undefined ? clamp(op.holeScale, 0.05, 0.95) : 1 - ratio;
        const outerScale = op.scale ?? 1.0;
        const baseScale = op.baseScale ?? op.backScale ?? outerScale;
        const rollRad = ((op.roll ?? 0) * Math.PI) / 180;
        const twistRad = ((op.twist ?? 0) * Math.PI) / 180;
        const steps = Math.max(1, Math.min(48, Math.round(op.steps ?? (Math.abs(twistRad) > 1e-6 ? 8 : 1))));
        const round = Math.max(0, Math.min(4, Math.round(op.round ?? 0)));
        const roundSize = clamp(op.roundSize ?? 0.1, 0.02, 1.0);
        const bevel = Math.max(0, op.bevel ?? 0);
        const bevelSteps = Math.max(1, Math.min(24, Math.round(op.bevelSteps ?? 6)));
        const holeTwistRad = ((op.holeTwist ?? 0) * Math.PI) / 180;
        const solid = buildThickPiercedFace(vertices, currentRing, {
          thickness,
          outset,
          anchor,
          outerScale,
          baseScale,
          rollRad,
          holeScale,
          holeSides: op.holeSides,
          twistRad,
          steps,
          round,
          roundSize,
          bevel,
          bevelSteps,
          holeTwistRad,
          material: currentMat,
          color: op.color || currentColor,
          innerColor: op.innerColor || op.color || currentColor,
          innerMaterial: op.innerMaterial,
          sideColor: op.sideColor,
          sideMaterial: op.sideMaterial,
          stepPaint,
          cornerPaint,
          ownInnerColor: op.innerColor,
        });
        solids.push(solid);
        hasDetachedSolid = true;
        continue;
      }

      if (op.type === 'extrude' || op.type === 'twist') {
        const height = op.height ?? (op.type === 'twist' ? 0.25 : 0.2);
        // scaleX and scaleY take the place of scale along the two axes of the face (see faceAxisX)
        const scale = op.scaleY ?? op.scale ?? 1.0;
        const scaleX = op.scaleX ?? op.scale ?? 1.0;
        const baseScale = op.baseScale ?? 1.0;
        const outset = op.outset ?? 0;
        const anchor = op.anchor ?? 'out';
        const roll = op.roll ?? 0;
        const twist = op.twist ?? op.angle ?? 0;
        const round = Math.max(0, Math.min(3, Math.round(op.round ?? 0)));
        const roundSize = clamp(op.roundSize ?? 0.1, 0.02, 1.0);
        const fillet = Math.max(0, op.fillet ?? 0);
        const bevel = Math.max(0, op.bevel ?? 0);
        const bevelSteps = Math.max(1, Math.min(16, Math.round(op.bevelSteps ?? 4)));
        const steps = Math.max(1, Math.min(64, Math.round(extrudeSteps(op, stepPaint))));

        const isDetached =
          Boolean(branch) ||
          Boolean(aside) ||
          isStepped(op) ||
          Math.abs(outset) > 1e-6 ||
          anchor !== 'out' ||
          Math.abs(baseScale - 1) > 1e-4 ||
          Math.abs(roll) > 1e-4 ||
          Boolean(cornerPaint) ||
          round > 0 ||
          fillet > 1e-6 ||
          bevel > 1e-6 ||
          (shellWillBeOpen && !hasSurfaceOp && !hasLaterSurfaceOp(mainOps, opIdx));

        if (isDetached) {
          const made = (isStepped(op) ? buildSteppedExtrude : buildDetachedExtrude)(vertices, currentRing, {
            height,
            scale,
            scaleX,
            baseScale,
            outset,
            anchor,
            rollRad: (roll * Math.PI) / 180,
            twistRad: (twist * Math.PI) / 180,
            steps,
            round,
            roundSize,
            fillet,
            bevel,
            bevelSteps,
            material: currentMat,
            color: op.color || currentColor,
            sideColor: op.sideColor,
            sideMaterial: op.sideMaterial,
            stepPaint,
            cornerPaint,
          });
          if (made) {
            solids.push(...[made].flat());
            if (!aside && (shellWillBeOpen || branch || !restsOnFace(rawOp))) hasDetachedSolid = true;
            // what follows goes on on its end, and leaves the face as it is now. After a begin(), each operation
            // starts again from the base face, as before.
            if (!branch) {
              aside ||= { currentRing, closed, hasDetachedSolid, hasSurfaceOp, vertexCount: vertices.length };
              currentRing = extrusionEndRing(vertices, currentRing, {
                height, scale, scaleX, outset, anchor, rollRad: (roll * Math.PI) / 180, twistRad: (twist * Math.PI) / 180,
              });
              closed = false;
            }
          }
          continue;
        }
        if (closed) continue;

        currentRing = extrudeRing(vertices, outFaces, currentRing, {
          height,
          scale,
          scaleX,
          twist,
          steps,
          material: op.sideMaterial || currentMat,
          color: op.sideColor || op.color || currentColor,
          stepPaint,
        });
        // its colour goes on its cap too, as for a detached extrusion
        if (op.color) {
          capColor = op.color;
          capRing = currentRing;
        }
        hasSurfaceOp = true;
        continue;
      }

      if (op.type === 'pyramid' || op.type === 'stellate') {
        const height = op.height ?? 0.35;
        const baseScale = op.baseScale ?? 1.0;
        const outset = op.outset ?? 0;
        const anchor = op.anchor ?? 'out';
        const roll = op.roll ?? 0;
        const twist = op.twist ?? 0;
        const round = Math.max(0, Math.min(3, Math.round(op.round ?? 0)));
        const roundSize = clamp(op.roundSize ?? 0.1, 0.02, 1.0);
        const bevel = 0; // Disabled on pyramid: rounding is cleaner and sufficient
        const bevelSteps = 4;

        const isDetached =
          Boolean(branch) ||
          Boolean(aside) ||
          Math.abs(outset) > 1e-6 ||
          anchor !== 'out' ||
          Math.abs(baseScale - 1) > 1e-4 ||
          Math.abs(roll) > 1e-4 ||
          Math.abs(twist) > 1e-4 ||
          Boolean(cornerPaint) ||
          round > 0 ||
          bevel > 1e-6 ||
          (shellWillBeOpen && !hasSurfaceOp && !hasLaterSurfaceOp(mainOps, opIdx));

        if (isDetached) {
          const solid = buildDetachedPyramid(vertices, currentRing, {
            height,
            baseScale,
            outset,
            anchor,
            rollRad: (roll * Math.PI) / 180,
            twistRad: (twist * Math.PI) / 180,
            steps: op.steps,
            round,
            roundSize,
            bevel,
            bevelSteps,
            material: currentMat,
            color: op.color || currentColor,
            sideColor: op.sideColor,
            sideMaterial: op.sideMaterial,
            stepPaint,
            cornerPaint,
          });
          if (solid) {
            solids.push(solid);
            if (!aside) hasDetachedSolid = true;
          }
          continue;
        }
        if (closed) continue;

        const centroid = computePolygonCentroid(vertices, currentRing);
        const normal = computePolygonNormal(vertices, currentRing);
        const stripes = stepPaint ? Math.max(1, Math.min(48, Math.round(op.steps ?? DEFAULT_STRIPES))) : 1;
        if (stripes > 1) {
          // the pyramid without its tip, one ring per step
          currentRing = extrudeRing(vertices, outFaces, currentRing, {
            height: (height * (stripes - 1)) / stripes,
            scale: 1 / stripes,
            twist: 0,
            steps: stripes - 1,
            material: currentMat,
            color: op.color || currentColor,
            stepPaint,
            stripes,
          });
        }
        const apexIdx = vertices.length;
        vertices.push(add(centroid, scaleVec(normal, height)));
        const n = currentRing.length;
        for (let i = 0; i < n; i++) {
          outFaces.push({
            indices: [currentRing[i], currentRing[(i + 1) % n], apexIdx],
            material: currentMat,
            color: stepPaint?.at(stripes - 1, stripes) || op.color || currentColor,
            sideColor: op.sideColor,
            sideMaterial: op.sideMaterial,
          });
        }
        hasSurfaceOp = true;
        closed = true;
        continue;
      }

      if (closed) continue;

      if (op.type === 'inset') {
        const ratio = clamp(op.ratio ?? 0.25, 0.01, 0.98);
        const scale = 1 - ratio;
        currentRing = extrudeRing(vertices, branch || aside ? [] : outFaces, currentRing, {
          height: op.outset ?? 0,
          scale,
          twist: op.roll ?? 0,
          steps: 1,
          material: currentMat,
          color: op.color || currentColor,
        });
        hasSurfaceOp = true;
      } else if (op.type === 'hollow') {
        const ratio = clamp(op.ratio ?? 0.25, 0.01, 0.95);
        const depth = Math.abs(op.depth ?? 0.18);
        const outset = op.outset ?? 0;
        const roll = op.roll ?? 0;
        const twist = op.twist ?? 0;
        const bevel = Math.max(0, op.bevel ?? 0);
        const steps = Math.max(1, Math.min(32, Math.round(op.steps ?? (Math.abs(twist) > 0 ? 4 : 1))));
        // Step 1: inset rim (with optional outset & roll)
        currentRing = extrudeRing(vertices, branch || aside ? [] : outFaces, currentRing, {
          height: outset,
          scale: 1 - ratio,
          twist: roll,
          steps: 1,
          material: currentMat,
          color: op.color || currentColor,
        });
        const hollowInnerMat = op.innerMaterial || `${currentMat}_inner`;
        if (branch || aside) {
          // the recess alone, as a closed solid
          const solid = buildDetachedExtrude(vertices, currentRing, {
            height: -depth,
            scale: op.scale ?? 0.92,
            twistRad: (twist * Math.PI) / 180,
            steps,
            material: hollowInnerMat,
            color: op.innerColor || op.color || currentColor,
          });
          if (solid) solids.push(solid);
          continue;
        }
        // Optional chamfered lip into the recess
        const lipBevel = bevel > 0 ? Math.min(bevel, depth * 0.4) : 0;
        if (lipBevel > 1e-5) {
          currentRing = extrudeRing(vertices, outFaces, currentRing, {
            height: -lipBevel,
            scale: 0.94,
            twist: 0,
            steps: 1,
            material: hollowInnerMat,
            color: op.innerColor || op.color || currentColor,
          });
        }
        // Step 2: recess inward
        currentRing = extrudeRing(vertices, outFaces, currentRing, {
          height: -(depth - lipBevel),
          scale: op.scale ?? 0.92,
          twist,
          steps,
          material: hollowInnerMat,
          color: op.innerColor || op.color || currentColor,
        });
        hasSurfaceOp = true;
      } else if (!branch && !aside && (op.type === 'open' || op.type === 'delete')) {
        closed = true;
        explicitlyOpened = true;
        isOpen = true;
      }
    }

    endBranch();
    backToFace();
    for (const { cutters, start } of faceWideCuts) {
      for (const c of cutters) c.ruleKey = ruleKey;
      wideCuts.push({ cutters, spared: new Set(solids.slice(start)) });
    }
    if (mainState) {
      ({ currentRing, closed, hasDetachedSolid, hasSurfaceOp, currentColor, currentMat } = mainState);
      vertices.length = mainState.vertexCount;
    }

    if (hasDetachedSolid && !hasSurfaceOp) {
      isOpen = true;
    } else if (!closed && currentRing.length >= 3) {
      outFaces.push({
        indices: currentRing,
        material: `${currentMat}_cap`,
        color: capColor && capRing === currentRing ? capColor : currentColor,
      });
    }

    // If the polyhedron shell is open (e.g. another face rule uses hide() or frame() only)
    // and this face built chained surface geometry (e.g. extrude -> hollow) without open(),
    // close its base with reversed origFace and promote it to a watertight closed solid.
    const apart = shellWillBeOpen && hasSurfaceOp && !explicitlyOpened && outFaces.length > faceStartIdx;
    if (apart && amount > 0) {
      ownCuts.set(faceIdx, faceCuts);
    } else if (apart) {
      const faceSlice = outFaces.splice(faceStartIdx);
      faceSlice.push({
        indices: [...origFace].reverse(),
        material: `${currentMat}_base`,
        color: currentColor,
      });
      const vertMap = new Map();
      const solidVerts = [];
      const solidFaces = faceSlice.map((f) => ({
        ...f,
        indices: f.indices.map((vi) => {
          let ni = vertMap.get(vi);
          if (ni === undefined) {
            ni = solidVerts.length;
            vertMap.set(vi, ni);
            solidVerts.push([...vertices[vi]]);
          }
          return ni;
        }),
      }));
      solids.push({ vertices: solidVerts, faces: solidFaces, ruleKey: ruleKey, ...(faceCuts.length ? { cuts: faceCuts } : {}) });
    } else if (!hasDetachedSolid || hasSurfaceOp) {
      bodyCuts.push(...faceCuts);
    }
    for (const c of faceCuts) c.ruleKey = ruleKey;

    for (let k = faceStartIdx; k < outFaces.length; k++) {
      outFaces[k].ruleKey = ruleKey;
      faceOwners[k] = faceIdx;
    }
    for (let k = solidStartIdx; k < solids.length; k++) {
      solids[k].ruleKey = ruleKey;
      homes.set(solids[k], { face: faceIdx });
    }
  }

  const allEdges = extractUniqueEdges(outFaces.map((f) => f.indices));
  const edgeSolids = buildEdgeSolidsForProgram(
    program,
    baseVertices,
    baseEdgeTopo.edges,
    vertices,
    outFaces,
    wideCuts,
    homes
  );
  const vertexSolids = buildVertexSolidsForProgram(
    program,
    baseVertexTopo,
    vertices,
    outFaces,
    baseEdgeTopo.edges,
    wideCuts,
    homes
  );
  const body = program.hideBody || !outFaces.length ? null : { vertices, cuts: bodyCuts };
  shareWideCuts(wideCuts, [...(program.hideBody ? [] : solids), ...edgeSolids, ...vertexSolids], body);

  const mesh = {
    name: workingPoly.name,
    vertices,
    faces: outFaces,
    solids,
    bodyCuts,
    wideCutters: wideCuts.flatMap((w) => w.cutters),
    edgeSolids,
    vertexSolids,
    baseVertices,
    baseEdges,
    allEdges,
    isOpen,
    // to find which face was clicked: the faces of the polyhedron, and the key of the rule drawing each
    baseFaces: workingPoly.faces,
    baseFaceRuleKeys: faceRunsOf.map((runs) => (runs.length ? faceKeys[program.faceRules.indexOf(runs[0].rule)] : null)),
  };
  return amount > 0 ? openMesh(workingPoly, mesh, netOf(basePoly, timed, workingPoly), amount, { homes, faceOwners, ownCuts, centred: !netStaysPut(program) }) : mesh;
}

/**
 * Make a cutting solid a hair longer at both ends, along the normal of its face: when it stops exactly level with the
 * shape it cuts, no film of matter must remain.
 */
function stretchCutter(solid, normal) {
  const EPS = 1e-4;
  const z = solid.vertices.map((v) => dot(v, normal));
  const lo = Math.min(...z);
  const hi = Math.max(...z);
  if (hi - lo < 1e-9) return;
  solid.vertices = solid.vertices.map((v, i) => add(v, scaleVec(normal, EPS * ((2 * (z[i] - lo)) / (hi - lo) - 1))));
}

/** Operations to run: neither the hidden ones, nor those of a hidden begin(...). */
function runningOps(ops) {
  let off = false;
  return ops.filter((op) => {
    if (op.type === 'begin') off = Boolean(op.hidden);
    return !off && !op.hidden;
  });
}

/**
 * begin(...) in the rule of an edge or a vertex, whose solids are added to the end of `list`.
 * `begin(op)` starts a branch; `end()` closes the last one, once the element is done.
 */
function trackBranches(list, normal, ruleKey, wideCuts) {
  const first = list.length;
  const wide = [];
  let branch = null;
  const close = () => {
    if (branch?.mode !== 'subtract') return;
    const cutters = list.splice(branch.start);
    if (!cutters.length) return;
    for (const c of cutters) {
      c.ruleKey = ruleKey;
      stretchCutter(c, normal);
    }
    if (branch.from === 'all') wide.push({ cutters, start: branch.start });
    else for (let k = first; k < branch.start; k++) list[k].cuts = [...(list[k].cuts || []), ...cutters];
  };
  return {
    begin(op) {
      close();
      branch = { mode: op.mode, from: op.from, start: list.length };
    },
    /** engrave(...) at the places [{ pos, dir, ref }]: a relief, or cuts in the shapes of the element made so far. */
    engrave(spots, op, { body, sides, material, color }) {
      const cutting = branch?.mode === 'subtract';
      const own = list.slice(first, cutting ? branch.start : undefined);
      const pieces = own.map((s) => s.vertices);
      if (cutting && (!own.length || branch.from === 'all')) pieces.push(body);
      const made = spots.flatMap((spot) => engraveSpot(spot, own, pieces, op, { sides, material, color }));
      for (const s of made) s.ruleKey = ruleKey;
      if (cutting || op.mode === 'relief') list.push(...made);
      else for (const s of own) s.cuts = [...(s.cuts || []), ...made];
    },
    end() {
      close();
      for (const { cutters, start } of wide) wideCuts.push({ cutters, spared: new Set(list.slice(start)) });
    },
  };
}

/** From below to above all `pieces` (lists of points), along `dir` from `origin`. */
function throughRange(pieces, origin, dir) {
  const PAD = 0.01;
  let lo = 0;
  let hi = 0;
  for (const list of pieces) for (const v of list) {
    const z = dot(sub(v, origin), dir);
    lo = Math.min(lo, z);
    hi = Math.max(hi, z);
  }
  return [lo - PAD, hi + PAD];
}

/** Height of the outermost surface of `solids` above `pos` along `dir`, or 0. */
function surfaceAbove(solids, pos, dir) {
  let top = 0;
  for (const { vertices, faces } of solids) {
    for (const t of triangulateFaces(vertices, faces)) {
      const [a, b, c] = [vertices[t.a], vertices[t.b], vertices[t.c]];
      const e1 = sub(b, a);
      const e2 = sub(c, a);
      const p = cross(dir, e2);
      const det = dot(e1, p);
      if (Math.abs(det) < 1e-14) continue;
      const s = sub(pos, a);
      const u = dot(s, p) / det;
      const q = cross(s, e1);
      const v = dot(dir, q) / det;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) top = Math.max(top, dot(e2, q) / det);
    }
  }
  return top;
}

/** engrave(...) on an edge or a vertex: the motif, of radius op.radius, around `pos`, facing `dir`, turned towards `ref`. */
function engraveSpot({ pos, dir, ref }, own, pieces, op, { sides, material, color }) {
  const radius = op.radius ?? 0.03;
  if (!(radius > 1e-5)) return [];
  // a small face whose inscribed circle has this radius
  const { verts, ring } = buildVertexTangentRing(pos, dir, perpendicular(dir, ref), { sides, radius: radius / Math.cos(Math.PI / sides) });
  const all = throughRange(pieces, pos, dir);
  let range = all;
  if (op.mode !== 'through') {
    const top = surfaceAbove(own, pos, dir) + (op.outset ?? 0);
    const depth = Math.max(0.004, Math.abs(op.depth ?? 0.03));
    // a relief stands on the axis of the bar, so as to hold even on a round one
    range = op.mode === 'carve' ? [top - depth, Math.max(all[1], top + 0.006)] : [Math.min(0, top - 0.006), top + depth];
  }
  const plain = { ...op, scale: 1, radius: undefined, place: undefined, fit: undefined, tile: undefined, symmetry: undefined };
  return buildEngraveSolidsOnFace(verts, ring, plain, color, material, range);
}

function boundsOf(vertices) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const v of vertices) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], v[k]);
      hi[k] = Math.max(hi[k], v[k]);
    }
  }
  return { lo, hi };
}

/** Give the shapes of begin(subtract, from: all) to everything they may touch: each solid, and the body { vertices, cuts }. */
function shareWideCuts(wideCuts, solids, body = null) {
  if (!wideCuts.length) return;
  const targets = solids.filter((s) => s.booleanOp !== 'subtract').map((s) => ({ solid: s, ...boundsOf(s.vertices) }));
  const bodyBounds = body && boundsOf(body.vertices);
  for (const { cutters, spared } of wideCuts) {
    for (const c of cutters) {
      const { lo, hi } = boundsOf(c.vertices);
      const touches = (t) => [0, 1, 2].every((k) => t.lo[k] <= hi[k] && t.hi[k] >= lo[k]);
      for (const t of targets) {
        if (!spared.has(t.solid) && touches(t)) t.solid.cuts = [...(t.solid.cuts || []), c];
      }
      if (body && touches(bodyBounds)) body.cuts.push(c);
    }
  }
}

/**
 * Corner rounding on a closed polygon of 3D offset vectors.
 * - roundSize >= 0.99: classic full Chaikin subdivision (100% backward compatible).
 * - 0 < roundSize < 0.99: tangent quadratic Bézier corner fillets leaving straight
 *   edges intact between rounded corners (small roundSize = crisp corners only).
 */
function roundPolygonOffsets(offsets, iterations, roundSize = 0.1) {
  if (!iterations || iterations <= 0) return offsets;
  const size = clamp(roundSize ?? 0.1, 0.02, 1.0);
  if (size >= 0.99) {
    return chaikinSubdivide(offsets, iterations);
  }

  const cut = size * 0.49; // strictly < 0.5 so adjacent corner fillets never overlap
  const segs = Math.max(2, iterations * 3);
  const len = offsets.length;
  const out = [];

  for (let i = 0; i < len; i++) {
    const a = offsets[(i - 1 + len) % len];
    const b = offsets[i];
    const c = offsets[(i + 1) % len];

    const q1 = [
      b[0] * (1 - cut) + a[0] * cut,
      b[1] * (1 - cut) + a[1] * cut,
      b[2] * (1 - cut) + a[2] * cut,
    ];
    const q2 = [
      b[0] * (1 - cut) + c[0] * cut,
      b[1] * (1 - cut) + c[1] * cut,
      b[2] * (1 - cut) + c[2] * cut,
    ];

    for (let k = 0; k <= segs; k++) {
      const u = k / segs;
      const om = 1 - u;
      out.push([
        om * om * q1[0] + 2 * om * u * b[0] + u * u * q2[0],
        om * om * q1[1] + 2 * om * u * b[1] + u * u * q2[1],
        om * om * q1[2] + 2 * om * u * b[2] + u * u * q2[2],
      ]);
    }
  }
  return out;
}

/**
 * Chaikin corner-cutting subdivision on a closed polygon of 3D offset vectors.
 * Turns sharp corners into smooth, soft organic curves.
 */
function chaikinSubdivide(offsets, iterations) {
  let pts = offsets;
  for (let iter = 0; iter < iterations; iter++) {
    const next = [];
    const len = pts.length;
    for (let i = 0; i < len; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % len];
      next.push([
        a[0] * 0.75 + b[0] * 0.25,
        a[1] * 0.75 + b[1] * 0.25,
        a[2] * 0.75 + b[2] * 0.25,
      ]);
      next.push([
        a[0] * 0.25 + b[0] * 0.75,
        a[1] * 0.25 + b[1] * 0.75,
        a[2] * 0.25 + b[2] * 0.75,
      ]);
    }
    pts = next;
  }
  return pts;
}

/**
 * The far end of an extrusion made apart (outset, anchor, bevel…), as a ring of new points of `vertices`: where the next
 * operations of the rule go on, as on the top of a plain extrusion. Its sides turn the way the extrusion goes.
 */
function extrusionEndRing(vertices, ring, { height, scale, scaleX = scale, outset, anchor, rollRad, twistRad }) {
  const centroid = computePolygonCentroid(vertices, ring);
  const normal = computePolygonNormal(vertices, ring);
  const { zStart, zEnd } = resolveAnchoredSpan(outset, height, anchor);
  const center = add(centroid, scaleVec(normal, zEnd));
  const axis = rotateAroundAxis(faceAxisX(normal), normal, rollRad + twistRad);
  const end = ring.map((vi) => {
    const off = rotateAroundAxis(sub(vertices[vi], centroid), normal, rollRad + twistRad);
    vertices.push(add(center, scaleAlong(off, axis, scale, scaleX)));
    return vertices.length - 1;
  });
  return zEnd < zStart ? end.reverse() : end;
}

function resolveAnchoredSpan(outset, size, anchor = 'out') {
  if (anchor === 'center') {
    return { zStart: outset - size * 0.5, zEnd: outset + size * 0.5 };
  }
  if (anchor === 'in') {
    return { zStart: outset - size, zEnd: outset };
  }
  return { zStart: outset, zEnd: outset + size };
}

const HOLE_REACH = 0.95; // how far a hole may go towards the sides of its frame (1: it touches them)

/** The scale at which the hole would touch a side of the face; no limit for a face that is not convex. */
function largestHole(outline, hole, normal) {
  let largest = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const side = sub(outline[(i + 1) % outline.length], a);
    const len = Math.hypot(...side);
    if (len < 1e-9) continue;
    const out = scaleVec(cross(side, normal), 1 / len);
    const away = dot(a, out);
    if (outline.some((p) => dot(p, out) > away + 1e-6)) return Infinity;
    for (const h of hole) if (dot(h, out) > 1e-9) largest = Math.min(largest, away / dot(h, out));
  }
  return largest;
}

/**
 * Build a self-contained closed watertight toroidal slab (thick face pierced
 * by a smaller copy of itself, or by a regular polygon with `holeSides` sides),
 * with optional smooth helical `twist` over `steps` rings, `round` Chaikin corner
 * softening, `anchor` (out | center | in), and `baseScale -> outerScale` flare.
 */
function buildThickPiercedFace(
  globalVertices,
  ring,
  {
    thickness,
    outset = 0,
    anchor = 'out',
    outerScale,
    baseScale,
    backScale,
    rollRad = 0,
    holeScale,
    holeSides,
    twistRad = 0,
    steps = 1,
    round = 0,
    roundSize = 0.1,
    bevel = 0,
    bevelSteps = 3,
    holeTwistRad = 0,
    material,
    color,
    innerColor,
    innerMaterial,
    sideColor,
    sideMaterial,
    stepPaint = null,
    cornerPaint = null,
    ownInnerColor,
  }
) {
  const effectiveBaseScale = baseScale ?? backScale ?? outerScale;
  const centroid = computePolygonCentroid(globalVertices, ring);
  const normal = computePolygonNormal(globalVertices, ring);
  let baseOffsets = ring.map((idx) => sub(globalVertices[idx], centroid));
  if (Math.abs(rollRad) > 1e-6) {
    baseOffsets = baseOffsets.map((off) => rotateAroundAxis(off, normal, rollRad));
  }
  const corners = baseOffsets;
  if (round > 0) {
    baseOffsets = roundPolygonOffsets(baseOffsets, round, roundSize);
  }

  let avgR = 0;
  for (const off of baseOffsets) avgR += Math.hypot(off[0], off[1], off[2]);
  avgR = avgR / baseOffsets.length || 1;

  const { zStart, zEnd } = resolveAnchoredSpan(outset, thickness, anchor);
  const zBack = Math.min(zStart, zEnd);
  const zFront = Math.max(zStart, zEnd);

  const useCustomHole = holeSides !== undefined && holeSides >= 3;

  // Tangent orthonormal basis (U, W) in the face plane
  const b0Proj = sub(baseOffsets[0], scaleVec(normal, dot(baseOffsets[0], normal)));
  const b0Len = Math.hypot(b0Proj[0], b0Proj[1], b0Proj[2]) || 1;
  const U = scaleVec(b0Proj, 1 / b0Len);
  const W = cross(normal, U);

  const { offsets, owner } = cutByCorner(baseOffsets, corners.length, round, roundSize, cornerPaint);
  baseOffsets = offsets;
  const n = baseOffsets.length;
  const m = useCustomHole ? holeSides : n;

  const baseHoleOffsets = [];
  if (useCustomHole) {
    for (let j = 0; j < m; j++) {
      const ang = holeTwistRad + (2 * Math.PI * j) / m;
      baseHoleOffsets.push(add(scaleVec(U, Math.cos(ang) * avgR), scaleVec(W, Math.sin(ang) * avgR)));
    }
  } else {
    for (let i = 0; i < n; i++) {
      baseHoleOffsets.push(rotateAroundAxis(baseOffsets[i], normal, holeTwistRad));
    }
  }

  // a hole turned or with other sides than the face has its corners in front of the sides: it stops before them
  if (useCustomHole || Math.abs(holeTwistRad) > 1e-6) holeScale = Math.min(holeScale, HOLE_REACH * largestHole(baseOffsets, baseHoleOffsets, normal));

  // Build vertical profile samples { z, inset } with optional rounded/elliptical bevel.
  // rZ is limited by half-thickness; rX can grow wider (up to maxRadialBevel) so
  // increasing `bevel` on a thin petal visibly widens and softens the profile!
  const minScale = Math.min(effectiveBaseScale, outerScale);
  const maxRadialBevel = avgR * minScale * (1 - holeScale) * 0.45;
  const rZ = bevel > 0 ? Math.min(bevel, thickness * 0.49) : 0;
  const rX = bevel > 0 ? Math.min(bevel, maxRadialBevel) : 0;

  const profile = [];
  if (rZ > 1e-6 && rX > 1e-6) {
    // Bottom quarter-ellipse bevel: zBack -> zBack + rZ
    for (let s = 0; s <= bevelSteps; s++) {
      const phi = (s / bevelSteps) * (Math.PI / 2);
      profile.push({
        z: zBack + rZ * (1 - Math.cos(phi)),
        inset: rX * (1 - Math.sin(phi)),
      });
    }
    // Middle section: zBack + rZ -> zFront - rZ
    const zMid0 = zBack + rZ;
    const zMid1 = zFront - rZ;
    for (let k = 1; k <= steps; k++) {
      const u = k / steps;
      profile.push({
        z: zMid0 + (zMid1 - zMid0) * u,
        inset: 0,
      });
    }
    // Top quarter-ellipse bevel: zFront - rZ -> zFront
    for (let s = 1; s <= bevelSteps; s++) {
      const phi = (s / bevelSteps) * (Math.PI / 2);
      profile.push({
        z: zFront - rZ + rZ * Math.sin(phi),
        inset: rX * (1 - Math.cos(phi)),
      });
    }
  } else {
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      profile.push({
        z: zBack + (zFront - zBack) * t,
        inset: 0,
      });
    }
  }

  const localVerts = [];
  const outerRings = [];
  const innerRings = [];

  for (const sample of profile) {
    const t = thickness > 1e-9 ? (sample.z - zBack) / thickness : 0;
    const sOutBase = effectiveBaseScale + (outerScale - effectiveBaseScale) * t;
    const sInBase = sOutBase * holeScale;
    const deltaS = sample.inset / avgR;
    const sOut = sOutBase - deltaS;
    const sIn = sInBase + deltaS;
    const ang = twistRad * t;
    const center = add(centroid, scaleVec(normal, sample.z));

    const oRing = [];
    for (let i = 0; i < n; i++) {
      const rot = rotateAroundAxis(baseOffsets[i], normal, ang);
      oRing.push(localVerts.length);
      localVerts.push(add(center, scaleVec(rot, sOut)));
    }
    outerRings.push(oRing);

    const iRing = [];
    for (let j = 0; j < m; j++) {
      const rot = rotateAroundAxis(baseHoleOffsets[j], normal, ang);
      iRing.push(localVerts.length);
      localVerts.push(add(center, scaleVec(rot, sIn)));
    }
    innerRings.push(iRing);
  }

  const ringCount = outerRings.length;
  const OB = outerRings[0];
  const OF = outerRings[ringCount - 1];
  const IB = innerRings[0];
  const IF = innerRings[ringCount - 1];

  const localFaces = [];

  const outerSideColor = sideColor || color;
  const outerSideMat = sideMaterial || (sideColor && sideColor !== color ? `${material}_side` : material);

  const cornerOf = (s) => (owner ? cornerPaint[owner[s % n]] : null);
  // Corner facing the side of the hole between points j and j + 1
  const holeCorner = (j) => {
    if (!owner) return null;
    if (!useCustomHole) return cornerOf(j);
    const mid = add(baseHoleOffsets[j % m], baseHoleOffsets[(j + 1) % m]);
    const cos = corners.map((c) => dot(c, mid) / (Math.hypot(...c) || 1));
    return cornerPaint[cos.indexOf(Math.max(...cos))];
  };
  const bands = ringCount - 1;
  const stepAt = stepIndexer(bands, steps);

  const outerParts = wallParts(localVerts, outerRings, steps, twistRad);
  const innerParts = wallParts(localVerts, innerRings, steps, twistRad);

  // Outer side walls (step by step from back to front)
  for (let k = 0; k < ringCount - 1; k++) {
    const prev = outerRings[k];
    const curr = outerRings[k + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      localFaces.push({ indices: [prev[i], prev[j], curr[j], curr[i]], material: outerSideMat, color: wallColorAt(stepPaint, sideColor, cornerOf(i), stepAt(k), steps) || outerSideColor, parts: outerParts?.[i] });
    }
  }

  const innerMat = innerMaterial || (innerColor === color ? material : `${material}_inner`);

  // Inner hole walls (step by step from front to back)
  for (let k = 0; k < ringCount - 1; k++) {
    const prev = innerRings[k];
    const curr = innerRings[k + 1];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      localFaces.push({ indices: [curr[i], curr[j], prev[j], prev[i]], material: innerMat, color: (!ownInnerColor && holeCorner(i)?.at(stepAt(k), steps)) || innerColor, parts: innerParts?.[i] });
    }
  }

  if (!useCustomHole) {
    // 1-to-1 quads for front & back rims (same material so smooth shading welds across bevel seams!)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      localFaces.push({ indices: [OF[i], OF[j], IF[j], IF[i]], material, color: cornerOf(i)?.front || color });
      localFaces.push({ indices: [IB[i], IB[j], OB[j], OB[i]], material, color: cornerOf(i)?.back || color });
    }
  } else {
    // Angle-merge triangulation for arbitrary (n, m) outer/inner rings
    const angleOf = (vec) => Math.atan2(dot(vec, W), dot(vec, U));
    const unwrapRing = (offsets) => {
      const raw = offsets.map(angleOf);
      const out = [raw[0]];
      for (let k = 1; k < raw.length; k++) {
        let a = raw[k];
        while (a < out[k - 1]) a += 2 * Math.PI;
        out.push(a);
      }
      return out;
    };

    const outAngBase = unwrapRing(baseOffsets);
    const inAngRaw = baseHoleOffsets.map(angleOf);

    let startJ = 0;
    let bestDelta = Infinity;
    for (let j = 0; j < m; j++) {
      let d = inAngRaw[j] - outAngBase[0];
      while (d < 0) d += 2 * Math.PI;
      if (d < bestDelta) {
        bestDelta = d;
        startJ = j;
      }
    }

    const IFrot = Array.from({ length: m }, (_, k) => IF[(startJ + k) % m]);
    const IBrot = Array.from({ length: m }, (_, k) => IB[(startJ + k) % m]);
    const inOffRot = Array.from({ length: m }, (_, k) => baseHoleOffsets[(startJ + k) % m]);
    const inAngBase = unwrapRing(inOffRot);
    const shift = Math.ceil((outAngBase[0] - inAngBase[0]) / (2 * Math.PI)) * 2 * Math.PI;
    const inAng = [...inAngBase.map((a) => a + shift), inAngBase[0] + shift + 2 * Math.PI];
    const outAng = [...outAngBase, outAngBase[0] + 2 * Math.PI];

    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      const takeOuter = i < n && (j === m || outAng[i + 1] <= inAng[j + 1]);
      if (takeOuter) {
        const i0 = i % n;
        const i1 = (i + 1) % n;
        const j0 = j % m;
        localFaces.push({ indices: [OF[i0], OF[i1], IFrot[j0]], material, color: cornerOf(i0)?.front || color });
        localFaces.push({ indices: [OB[i0], IBrot[j0], OB[i1]], material, color: cornerOf(i0)?.back || color });
        i++;
      } else {
        const i0 = i % n;
        const j0 = j % m;
        const j1 = (j + 1) % m;
        localFaces.push({ indices: [OF[i0], IFrot[j1], IFrot[j0]], material, color: holeCorner(startJ + j)?.front || color });
        localFaces.push({ indices: [OB[i0], IBrot[j0], IBrot[j1]], material, color: holeCorner(startJ + j)?.back || color });
        j++;
      }
    }
  }

  return { vertices: localVerts, faces: localFaces };
}

/**
 * Build a self-contained closed watertight extruded prism/column on a face
 * supporting outset, baseScale -> scale, roll, twist, Chaikin round, and bevel.
 */
function buildDetachedExtrude(globalVertices, ring, options) {
  const outlines = options.cornerPaint ? null : crossedFaceOutlines(globalVertices, ring);
  if (!outlines) return buildSimpleExtrude(globalVertices, ring, options);
  return outlines.map((points) => buildSimpleExtrude(points, points.map((_, i) => i), { ...options, trueArcs: true })).filter(Boolean);
}

/** The simple outlines, in space, of a face whose sides cross; null for the others. */
function crossedFaceOutlines(vertices, ring) {
  if (ring.length < 4) return null;
  const centroid = computePolygonCentroid(vertices, ring);
  const normal = facePlaneNormal(vertices, ring);
  if (!normal) return null;
  const toFirst = sub(vertices[ring[0]], centroid);
  const ref = Math.hypot(...toFirst) > 1e-6 ? toFirst : sub(vertices[ring[1]], vertices[ring[0]]);
  const u = scaleVec(ref, 1 / Math.hypot(...ref));
  const w = cross(normal, u);
  const v = scaleVec(w, 1 / (Math.hypot(...w) || 1));
  const outlines = filledOutlines(ring.map((i) => {
    const d = sub(vertices[i], centroid);
    return [dot(d, u), dot(d, v)];
  }));
  return outlines?.map((pts) => pts.map(([x, y]) => add(centroid, add(scaleVec(u, x), scaleVec(v, y))))) || null;
}

/** Normal of the plane of a face, outwards: the two halves of a bow tie may cancel out in the usual one. */
function facePlaneNormal(vertices, ring) {
  const p = vertices[ring[0]];
  let best = null;
  let bestLen = 0;
  for (let i = 1; i < ring.length - 1; i++) {
    const c = cross(sub(vertices[ring[i]], p), sub(vertices[ring[i + 1]], p));
    const len = Math.hypot(...c);
    if (len > bestLen) [best, bestLen] = [c, len];
  }
  if (!(bestLen > 1e-9)) return null;
  const n = scaleVec(best, 1 / bestLen);
  return dot(n, p) < -1e-9 ? scaleVec(n, -1) : n;
}

function buildSimpleExtrude(
  globalVertices,
  ring,
  {
    height = 0.2,
    scale = 1.0,
    baseScale = 1.0,
    scaleX = scale,
    baseScaleX = baseScale,
    outset = 0,
    anchor = 'out',
    rollRad = 0,
    twistRad = 0,
    steps = 1,
    round = 0,
    roundSize = 0.1,
    fillet = 0,
    trueArcs = false,
    bevel = 0,
    bevelSteps = 4,
    material,
    color,
    sideColor,
    sideMaterial,
    stepPaint = null,
    cornerPaint = null,
  }
) {
  if (Math.abs(height) < 1e-5) return null;
  const centroid = computePolygonCentroid(globalVertices, ring);
  const normal = computePolygonNormal(globalVertices, ring);
  let baseOffsets = ring.map((idx) => sub(globalVertices[idx], centroid));
  if (Math.abs(rollRad) > 1e-6) {
    baseOffsets = baseOffsets.map((off) => rotateAroundAxis(off, normal, rollRad));
  }
  const corners = baseOffsets.length;
  // True arcs and bevels of a constant width; the older rounding, a share of each side, shrinks around the centre
  const arcs = fillet > 0 || trueArcs || !round ? roundedOutline(baseOffsets, normal, {
    fillet,
    share: round > 0 ? clamp(roundSize, 0.02, 1) : 0,
    fineness: round,
  }) : null;
  if (!arcs) baseOffsets = roundPolygonOffsets(baseOffsets, round, roundSize);
  let avgR = 0;
  for (const off of baseOffsets) avgR += Math.hypot(off[0], off[1], off[2]);
  avgR = avgR / baseOffsets.length || 1;
  const cutUp = (points) => (arcs && cornerPaint
    ? splitAtMidSides(points, corners, (i) => arcs.ends[i])
    : { points, owner: null });
  const ringOffsets = arcs ? (s, inset) => cutUp(arcs.at(s, inset)).points : null;
  const cutOlder = arcs ? null : cutByCorner(baseOffsets, corners, round, roundSize, cornerPaint);
  const owner = arcs ? cutUp(arcs.at(1, 0)).owner : cutOlder.owner;
  if (cutOlder) baseOffsets = cutOlder.offsets;
  const n = arcs ? ringOffsets(1, 0).length : baseOffsets.length;

  // Ensure monotonic zLow -> zHigh along +normal for consistent outward winding
  const { zStart, zEnd } = resolveAnchoredSpan(outset, height, anchor);
  const flip = zEnd < zStart;
  const zLow = flip ? zEnd : zStart;
  const zHigh = flip ? zStart : zEnd;
  const span = zHigh - zLow;
  const sLow = flip ? scale : baseScale;
  const sHigh = flip ? baseScale : scale;
  // scaleX: another scale along the horizontal of the face, turned with roll and twist
  const xLow = flip ? scaleX : baseScaleX;
  const xHigh = flip ? baseScaleX : scaleX;
  const axisX = rotateAroundAxis(faceAxisX(normal), normal, rollRad);
  const twLow = flip ? twistRad : 0;
  const twHigh = flip ? 0 : twistRad;

  const rZ = bevel > 0 ? Math.min(bevel, span * 0.49) : 0;
  const sMin = Math.max(0.02, Math.min(sLow, sHigh));
  const rX = bevel > 0 ? Math.min(bevel, avgR * sMin * 0.45, arcs ? arcs.maxInset * sMin : Infinity) : 0;

  // Sunk into the face, the bottom is hidden: no bevel there, so that sunk neighbours still meet
  const bevelLow = zLow > -1e-6;
  const profile = [];
  if (rZ > 1e-6 && rX > 1e-6) {
    // Bottom quarter-ellipse bevel: zLow -> zLow + rZ (same as frame)
    for (let s = 0; s <= (bevelLow ? bevelSteps : 0); s++) {
      const phi = (s / bevelSteps) * (Math.PI / 2);
      profile.push(bevelLow ? {
        z: zLow + rZ * (1 - Math.cos(phi)),
        inset: rX * (1 - Math.sin(phi)),
      } : { z: zLow, inset: 0 });
    }
    const zMid0 = bevelLow ? zLow + rZ : zLow;
    const zMid1 = zHigh - rZ;
    for (let k = 1; k <= steps; k++) {
      const u = k / steps;
      profile.push({ z: zMid0 + (zMid1 - zMid0) * u, inset: 0 });
    }
    // Top quarter-ellipse bevel: zHigh - rZ -> zHigh
    for (let s = 1; s <= bevelSteps; s++) {
      const phi = (s / bevelSteps) * (Math.PI / 2);
      profile.push({
        z: zHigh - rZ + rZ * Math.sin(phi),
        inset: rX * (1 - Math.cos(phi)),
      });
    }
  } else {
    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      profile.push({ z: zLow + span * u, inset: 0 });
    }
  }

  const localVerts = [];
  const rings = [];
  for (const sample of profile) {
    const t = span > 1e-9 ? (sample.z - zLow) / span : 0;
    const size = sLow + (sHigh - sLow) * t;
    const s = arcs ? 1 : Math.max(0.02, size - sample.inset / avgR);
    const offsets = arcs ? ringOffsets(Math.max(0.02, size), sample.inset) : baseOffsets;
    const ang = twLow + (twHigh - twLow) * t;
    const center = add(centroid, scaleVec(normal, sample.z));
    const sizeX = xLow + (xHigh - xLow) * t;
    const stretchX = Math.max(0.02, sizeX) / Math.max(0.02, size);
    const axis = rotateAroundAxis(axisX, normal, ang);
    const r = [];
    for (let i = 0; i < n; i++) {
      const rot = scaleVec(rotateAroundAxis(offsets[i], normal, ang), s);
      r.push(localVerts.length);
      localVerts.push(add(center, scaleAlong(rot, axis, 1, stretchX)));
    }
    rings.push(r);
  }

  const cornerOf = (s) => (owner ? cornerPaint[owner[s]] : null);
  const stepAt = stepIndexer(rings.length - 1, steps);
  const wallColor = sideColor || color;
  const wallMat = sideMaterial || (sideColor && sideColor !== color ? `${material}_side` : material);
  const parts = wallParts(localVerts, rings, steps, twistRad);
  const localFaces = [];
  for (let k = 0; k < rings.length - 1; k++) {
    const prev = rings[k];
    const curr = rings[k + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      localFaces.push({ indices: [prev[i], prev[j], curr[j], curr[i]], material: wallMat, color: wallColorAt(stepPaint, sideColor, cornerOf(i), flip ? steps - 1 - stepAt(k) : stepAt(k), steps) || wallColor, parts: parts?.[i] });
    }
  }

  const centerLow = localVerts.length;
  localVerts.push(add(centroid, scaleVec(normal, zLow)));
  const centerHigh = localVerts.length;
  localVerts.push(add(centroid, scaleVec(normal, zHigh)));

  const rFirst = rings[0];
  const rLast = rings[rings.length - 1];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    localFaces.push({ indices: [centerLow, rFirst[j], rFirst[i]], material, color: cornerOf(i)?.[flip ? 'front' : 'back'] || color });
    localFaces.push({ indices: [centerHigh, rLast[i], rLast[j]], material, color: cornerOf(i)?.[flip ? 'back' : 'front'] || color });
  }

  // rounded edges: shaded without facets, the sharp ones kept (see viewer.js)
  return { vertices: localVerts, faces: localFaces, softEdges: (bevel > 0 && bevelSteps > 1) || fillet > 0 || round > 0 };
}

/**
 * `stepped: true`: a staircase of straight slabs, from baseScale (first one) to scale and twist (last one).
 * One closed solid per slab, each sunk a hair into the previous one so that they always join.
 */
function buildSteppedExtrude(globalVertices, ring, opts) {
  const { height = 0.2, scale = 1, baseScale = 1, outset = 0, anchor = 'out', rollRad = 0, twistRad = 0, steps, color, stepPaint, cornerPaint } = opts;
  const { scaleX = scale, baseScaleX = baseScale } = opts;
  if (Math.abs(height) < 1e-5) return null;
  const { zStart } = resolveAnchoredSpan(outset, height, anchor);
  const slab = height / steps;
  const fixed = (c) => (c ? { at: () => c, back: c, front: c } : null);
  return Array.from({ length: steps }, (_, k) => {
    const t = steps > 1 ? k / (steps - 1) : 0;
    const overlap = k ? Math.sign(height) * 1e-4 : 0;
    const size = baseScale + (scale - baseScale) * t;
    const sizeX = baseScaleX + (scaleX - baseScaleX) * t;
    const stripe = stepPaint?.at(k, steps);
    return buildDetachedExtrude(globalVertices, ring, {
      ...opts,
      height: slab + overlap,
      outset: zStart + k * slab - overlap,
      anchor: 'out',
      scale: size,
      baseScale: size,
      scaleX: sizeX,
      baseScaleX: sizeX,
      rollRad: rollRad + twistRad * t,
      twistRad: 0,
      steps: 1,
      color: (k < steps - 1 && stripe) || color,
      stepPaint: fixed(stripe),
      cornerPaint: cornerPaint?.map((p) => p && fixed(p.at(k, steps))),
    });
  }).flat().filter(Boolean);
}

/**
 * Build a self-contained closed watertight pyramid/spire on a face
 * supporting outset, baseScale, roll, twist, steps, Chaikin round, and tip bevel.
 */
/**
 * dome(...): a closed solid that swells a face, following its outline: a cap of an ellipsoid, from the outline (its
 * base, on the face) up to `height` along the normal. `profile`: 2 an ellipse, 1 straight sides (a cone), more than 2
 * a cushion, flatter. `overhang`: the cap bulges out of the outline by this share before it closes (a mushroom cap).
 * `circle`: the rings turn round as they rise (0: they keep the shape of the face). `top`: the cap stops at this share
 * of the outline, flat; 0: it closes in a point. `slope`: the angle (°) it makes with the face at its base, 90 upright;
 * lower, only the top of the superellipse is kept (without overhang). A negative height goes in: a cutter, its base a hair above the face.
 * Returns { solid, top: the points of the flat top on the corners of the outline, or null }.
 */
function buildDomeSolid(globalVertices, ring, {
  height = 0.5,
  profile = 2,
  overhang = 0,
  circle = 0.5,
  top = 0,
  slope = 90,
  steps = 12,
  material,
  color,
  stepPaint = null,
}) {
  if (Math.abs(height) < 1e-5 || ring.length < 3) return null;
  const centroid = computePolygonCentroid(globalVertices, ring);
  const normal = computePolygonNormal(globalVertices, ring);
  const n = ring.length;
  // the outline, its sides cut into equal parts, so that the rings can turn round
  const per = Math.max(1, Math.ceil(24 / n));
  const outline = [];
  for (let i = 0; i < n; i++) {
    const a = sub(globalVertices[ring[i]], centroid);
    const b = sub(globalVertices[ring[(i + 1) % n]], centroid);
    // a hollow stops a little short of the sides: cut right along them, it would leave a rim of no thickness
    const fit = height < 0 ? 0.98 : 1;
    for (let k = 0; k < per; k++) outline.push(scaleVec(add(scaleVec(a, 1 - k / per), scaleVec(b, k / per)), fit));
  }
  const radius = outline.reduce((acc, o) => acc + Math.hypot(...o), 0) / outline.length;
  const round = outline.map((o) => scaleVec(o, radius / (Math.hypot(...o) || 1)));

  const e = 2 / clamp(profile, 0.5, 8);
  const spow = (x, k) => Math.sign(x) * Math.abs(x) ** k;
  const wide = 1 + clamp(overhang, 0, 2);
  const top0 = clamp(top, 0, 0.95);
  // The cap is the part of a superellipse from th0 to th1, scaled so that its base is the outline and its height
  // `height`. Below the equator (th0 < 0) when it overhangs; above it (th0 > 0) when it meets the face at `slope`.
  const shape = (th0) => {
    const c0 = wide * spow(Math.cos(th0), e); // width of the superellipse at the base
    const th1 = Math.acos(clamp(((top0 * c0) / wide) ** (1 / e), 0, 1));
    const z0 = spow(Math.sin(th0), e);
    const span = spow(Math.sin(th1), e) - z0;
    return {
      th0,
      th1,
      size: (th) => (wide * spow(Math.cos(th), e)) / c0,
      z: (th) => (Math.abs(height) * (spow(Math.sin(th), e) - z0)) / span,
    };
  };
  let cap = shape(-Math.acos(clamp((1 / wide) ** (1 / e), 0, 1)));
  const slopeDeg = clamp(slope, 1, 90);
  if (wide === 1 && slopeDeg < 89.9) {
    // the angle at the base falls as the cap starts higher up: find where it is `slope`, as far as the height allows
    const rimAngle = (c) => {
      const d = (c.th1 - c.th0) * 1e-3;
      return (Math.atan2(c.z(c.th0 + d), radius * (1 - c.size(c.th0 + d))) * 180) / Math.PI;
    };
    let [lo, hi] = [0, Math.PI / 2 - 1e-3];
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      const c = shape(mid);
      if (c.th1 - c.th0 < 1e-6 || rimAngle(c) < slopeDeg) hi = mid;
      else lo = mid;
    }
    cap = shape(lo);
  }
  const { th0, th1 } = cap;
  const sign = height < 0 ? -1 : 1;
  // a hollow starts a hair above the face, so that it opens: a tenth of its depth at most, for the tiny ones
  const lift = Math.min(0.006, Math.abs(height) * 0.1);
  const count = Math.max(2, Math.min(64, Math.round(steps)));
  const closes = top0 < 1e-6;

  const verts = [];
  const rings = [];
  const last = closes ? count - 1 : count;
  for (let k = 0; k <= last; k++) {
    const th = th0 + ((th1 - th0) * k) / count;
    const size = k === 0 ? 1 : cap.size(th);
    const z = k === 0 ? (sign < 0 ? lift : 0) : sign * cap.z(th);
    const w = clamp(circle, 0, 1) * (k / count);
    const at = add(centroid, scaleVec(normal, z));
    rings.push(outline.map((o, i) => {
      verts.push(add(at, scaleVec(add(scaleVec(o, 1 - w), scaleVec(round[i], w)), size)));
      return verts.length - 1;
    }));
  }
  const m = outline.length;
  const faces = [];
  const paint = (k) => stepPaint?.at(k, count) || color;
  // the base, in a fan from its centre: its sides are cut into points in a line, which make flat triangles otherwise
  verts.push(add(centroid, scaleVec(normal, sign < 0 ? lift : 0)));
  const centre = verts.length - 1;
  for (let i = 0; i < m; i++) faces.push({ indices: [rings[0][(i + 1) % m], rings[0][i], centre], material, color });
  for (let k = 1; k < rings.length; k++) {
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      faces.push({ indices: [rings[k - 1][i], rings[k - 1][j], rings[k][j], rings[k][i]], material, color: paint(k - 1) });
    }
  }
  const lastRing = rings[rings.length - 1];
  if (closes) {
    verts.push(add(centroid, scaleVec(normal, height)));
    const apex = verts.length - 1;
    for (let i = 0; i < m; i++) faces.push({ indices: [lastRing[i], lastRing[(i + 1) % m], apex], material, color: paint(count - 1) });
  } else {
    faces.push({ indices: [...lastRing], material, color: paint(count - 1) });
  }
  // going in, every face turns the other way
  if (sign < 0) for (const f of faces) f.indices.reverse();
  return {
    solid: { vertices: verts, faces, softEdges: true },
    top: closes ? null : ring.map((_, i) => verts[lastRing[i * per]]),
  };
}

/** A dome on each simple outline of the face (two for a bow tie, the filled star for a pentagram). */
function buildDomes(globalVertices, ring, options) {
  const outlines = crossedFaceOutlines(globalVertices, ring);
  if (!outlines) {
    const made = buildDomeSolid(globalVertices, ring, options);
    return made && { solids: [made.solid], top: made.top };
  }
  const made = outlines.map((points) => buildDomeSolid(points, points.map((_, i) => i), options)).filter(Boolean);
  if (!made.length) return null;
  return { solids: made.map((m) => m.solid), top: made.length === 1 ? made[0].top : null };
}

/** Where scatter(…) puts its pieces on a face: `count` places, with the normal of the face. */
function scatterSpots(vertices, ring, count, random) {
  // a face whose sides cross: its largest simple outline (the filled star)
  const outlines = crossedFaceOutlines(vertices, ring) || [ring.map((i) => vertices[i])];
  const area = (pts) => {
    const c = pts.reduce((acc, p) => add(acc, p), [0, 0, 0]).map((x) => x / pts.length);
    return pts.reduce((acc, p, i) => acc + Math.hypot(...cross(sub(p, c), sub(pts[(i + 1) % pts.length], c))), 0);
  };
  const pts = outlines.reduce((a, b) => (area(b) > area(a) ? b : a));
  const idx = pts.map((_, i) => i);
  const centre = computePolygonCentroid(pts, idx);
  const normal = computePolygonNormal(pts, idx);
  const first = sub(pts[0], centre);
  const u = scaleVec(first, 1 / (Math.hypot(...first) || 1));
  const v = cross(normal, u);
  const flat = pts.map((p) => [dot(sub(p, centre), u), dot(sub(p, centre), v)]);
  return scatterPoints(flat, count, random).map(([x, y]) => ({ at: add(centre, add(scaleVec(u, x), scaleVec(v, y))), normal }));
}

/** One piece of scatter(…), standing at `at` on a face of normal `normal`. */
function buildScatterPiece(at, normal, op, { material, color, turn = 0 }) {
  const form = op.form ?? 'sphere';
  const radius = Math.max(1e-4, op.radius ?? 0.05);
  const outset = op.outset ?? 0;
  if (form === 'sphere') {
    return buildSphereSolid(at, normal, { radius, segments: op.sides ?? 12, stretch: op.stretch ?? 1, outset, material, color });
  }
  const sides = op.sides ?? (form === 'dome' ? 16 : 8);
  const height = op.height ?? (form === 'dome' ? radius : 2 * radius);
  // its base: a regular polygon, turned at random so that the pieces do not all line up
  const ref = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = cross(normal, ref);
  const uu = scaleVec(u, 1 / Math.hypot(...u));
  const vv = cross(normal, uu);
  // a hair into the face, so that it holds to it (a base right on a slanted face is not joined to it); going in, a hair
  // out of it, so that the hole opens
  const SINK = Math.min(0.004, radius * 0.05, Math.abs(height) * 0.1);
  const base = add(at, scaleVec(normal, outset - Math.sign(height || 1) * SINK));
  const pts = Array.from({ length: sides }, (_, k) => {
    const t = turn + (2 * Math.PI * k) / sides;
    return add(base, add(scaleVec(uu, radius * Math.cos(t)), scaleVec(vv, radius * Math.sin(t))));
  });
  const ring = pts.map((_, i) => i);
  const tall = height + Math.sign(height) * SINK;
  if (form === 'cone') return buildDetachedPyramid(pts, ring, { height: tall, material, color });
  // as many rings up the dome as half its sides: small pieces stay light
  if (form === 'dome') return buildDomeSolid(pts, ring, { height: tall, circle: 1, steps: Math.max(3, Math.round(sides / 2)), material, color })?.solid ?? null;
  return buildSimpleExtrude(pts, ring, { height: tall, scale: op.scale ?? 1, material, color });
}

function buildDetachedPyramid(
  globalVertices,
  ring,
  {
    height = 0.3,
    baseScale = 1.0,
    outset = 0,
    anchor = 'out',
    rollRad = 0,
    twistRad = 0,
    steps,
    round = 0,
    roundSize = 0.1,
    bevel = 0,
    bevelSteps = 4,
    material,
    color,
    sideColor,
    sideMaterial,
    stepPaint = null,
    cornerPaint = null,
  }
) {
  if (Math.abs(height) < 1e-5) return null;
  const centroid = computePolygonCentroid(globalVertices, ring);
  const normal = computePolygonNormal(globalVertices, ring);
  let baseOffsets = ring.map((idx) => sub(globalVertices[idx], centroid));
  if (Math.abs(rollRad) > 1e-6) {
    baseOffsets = baseOffsets.map((off) => rotateAroundAxis(off, normal, rollRad));
  }
  const corners = baseOffsets.length;
  if (round > 0) {
    baseOffsets = roundPolygonOffsets(baseOffsets, round, roundSize);
  }
  const { offsets, owner } = cutByCorner(baseOffsets, corners, round, roundSize, cornerPaint);
  baseOffsets = offsets;
  const n = baseOffsets.length;
  let zBase = outset;
  let zApex = outset + height;
  if (anchor === 'center') {
    zBase = outset - height * 0.5;
    zApex = outset + height * 0.5;
  } else if (anchor === 'in') {
    zBase = outset;
    zApex = outset - height;
  }
  const effHeight = zApex - zBase;
  const dir = effHeight >= 0 ? 1 : -1;
  const H = Math.abs(effHeight);
  const numSteps = Math.max(
    1,
    Math.min(
      48,
      Math.round(
        steps ?? (Math.abs(twistRad) > 1e-4 ? Math.max(4, Math.ceil((Math.abs(twistRad) * 180) / Math.PI / 15)) : stepPaint ? DEFAULT_STRIPES : 1)
      )
    )
  );

  const rZ = bevel > 0 ? Math.min(bevel, H * 0.45) : 0;
  const tBevel = rZ > 1e-6 ? 1 - rZ / H : 1;

  const samples = [];
  if (rZ > 1e-6) {
    // Tapered body up to tBevel
    for (let k = 0; k <= numSteps; k++) {
      const t = (k / numSteps) * tBevel;
      samples.push({
        z: zBase + dir * H * t,
        s: Math.max(0.01, baseScale * (1 - t)),
        ang: twistRad * t,
      });
    }
    // Rounded dome tip from tBevel to apex
    const sAtB = baseScale * (1 - tBevel);
    for (let k = 1; k < bevelSteps; k++) {
      const phi = (k / bevelSteps) * (Math.PI / 2);
      const t = tBevel + (1 - tBevel) * Math.sin(phi);
      samples.push({
        z: zBase + dir * (H * tBevel + rZ * Math.sin(phi)),
        s: Math.max(0.005, sAtB * Math.cos(phi)),
        ang: twistRad * t,
      });
    }
  } else {
    for (let k = 0; k < numSteps; k++) {
      const t = k / numSteps;
      samples.push({
        z: zBase + dir * H * t,
        s: Math.max(0.01, baseScale * (1 - t)),
        ang: twistRad * t,
      });
    }
  }

  const localVerts = [];
  const rings = [];
  for (const sample of samples) {
    const center = add(centroid, scaleVec(normal, sample.z));
    const r = [];
    for (let i = 0; i < n; i++) {
      const rot = rotateAroundAxis(baseOffsets[i], normal, sample.ang);
      r.push(localVerts.length);
      localVerts.push(add(center, scaleVec(rot, sample.s)));
    }
    rings.push(r);
  }

  const centerBase = localVerts.length;
  localVerts.push(add(centroid, scaleVec(normal, zBase)));
  const apexIdx = localVerts.length;
  localVerts.push(add(centroid, scaleVec(normal, zApex)));

  const localFaces = [];
  const parts = wallParts(localVerts, rings, numSteps, twistRad);
  const cornerOf = (s) => (owner ? cornerPaint[owner[s]] : null);
  const wallAt = (k, i) => wallColorAt(stepPaint, null, cornerOf(i), k, rings.length) || color;
  const r0 = rings[0];
  const rLast = rings[rings.length - 1];

  if (dir > 0) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      localFaces.push({ indices: [centerBase, r0[j], r0[i]], material, color: cornerOf(i)?.back || color });
    }
    for (let k = 0; k < rings.length - 1; k++) {
      const prev = rings[k];
      const curr = rings[k + 1];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        localFaces.push({ indices: [prev[i], prev[j], curr[j], curr[i]], material, color: wallAt(k, i), parts: parts?.[i] });
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      localFaces.push({ indices: [rLast[i], rLast[j], apexIdx], material, color: wallAt(rings.length - 1, i) });
    }
  } else {
    // Inverted pyramid (height < 0): flip winding to keep outward normals
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      localFaces.push({ indices: [centerBase, r0[i], r0[j]], material, color: cornerOf(i)?.back || color });
    }
    for (let k = 0; k < rings.length - 1; k++) {
      const prev = rings[k];
      const curr = rings[k + 1];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        localFaces.push({ indices: [prev[j], prev[i], curr[i], curr[j]], material, color: wallAt(k, i), parts: parts?.[i] });
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      localFaces.push({ indices: [rLast[j], rLast[i], apexIdx], material, color: wallAt(rings.length - 1, i) });
    }
  }

  return { vertices: localVerts, faces: localFaces };
}

/** Cut an outline at the middle of its sides when its corners are painted: `owner[s]` = corner of segment s. */
function cutByCorner(offsets, corners, round, roundSize, cornerPaint) {
  if (!cornerPaint) return { offsets, owner: null };
  const per = offsets.length / corners;
  // Chaikin rounds from the sides, the fillets from the corners
  const fromSides = round > 0 && clamp(roundSize ?? 0.1, 0.02, 1) >= 0.99;
  const { points, owner } = splitAtMidSides(offsets, corners, (i) => (fromSides ? i * per : i * per + per - 1));
  return { offsets: points, owner };
}

/** Step that each band of a wall belongs to: the bands of the bevels take the colour of the end steps. */
function stepIndexer(bands, steps) {
  const bevel = (bands - steps) / 2;
  return (k) => Math.max(0, Math.min(steps - 1, k - bevel));
}

/** Colour of a wall, the most specific parameter first; undefined when none applies. */
function wallColorAt(stepPaint, sideColor, cornerPaint, step, steps) {
  return stepPaint?.at(step, steps) || sideColor || cornerPaint?.at(step, steps);
}

/**
 * The axis of a face along which scaleX works: its horizontal, or the x axis of the scene on a face lying flat. scaleY
 * works along the other one, up the face (normal × x).
 */
export function faceAxisX(normal) {
  const x = cross([0, 1, 0], normal);
  const len = Math.hypot(...x);
  if (len > 1e-3) return scaleVec(x, 1 / len);
  const p = sub([1, 0, 0], scaleVec(normal, normal[0]));
  return scaleVec(p, 1 / (Math.hypot(...p) || 1));
}

/** `off` scaled by `s`, but by `sx` along `axis`. */
function scaleAlong(off, axis, s, sx) {
  return sx === s ? scaleVec(off, s) : add(scaleVec(off, s), scaleVec(axis, dot(off, axis) * (sx - s)));
}

function extrudeRing(vertices, outFaces, ring, { height, scale, scaleX = scale, twist, steps, material, color, stepPaint = null, stripes = steps }) {
  const centroid = computePolygonCentroid(vertices, ring);
  const normal = computePolygonNormal(vertices, ring);
  const n = ring.length;
  const baseOffsets = ring.map((idx) => sub(vertices[idx], centroid));
  const axisX = faceAxisX(normal);

  const rings = [ring];

  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    const h = height * t;
    const s = 1 + (scale - 1) * t;
    const sx = 1 + (scaleX - 1) * t;
    const angleRad = ((twist * Math.PI) / 180) * t;
    const centerAtStep = add(centroid, scaleVec(normal, h));
    // the axes turn with the twist: a flat fin twists as a whole
    const axis = rotateAroundAxis(axisX, normal, angleRad);

    const nextRing = [];
    for (let i = 0; i < n; i++) {
      const rotated = rotateAroundAxis(baseOffsets[i], normal, angleRad);
      const pos = add(centerAtStep, scaleAlong(rotated, axis, s, sx));
      const newIdx = vertices.length;
      vertices.push(pos);
      nextRing.push(newIdx);
    }
    rings.push(nextRing);
  }

  const parts = wallParts(vertices, rings, steps, twist);
  for (let step = 1; step <= steps; step++) {
    const prevRing = rings[step - 1];
    const nextRing = rings[step];
    for (let i = 0; i < n; i++) {
      const iNext = (i + 1) % n;
      outFaces.push({
        indices: [prevRing[i], prevRing[iNext], nextRing[iNext], nextRing[i]],
        material,
        color: stepPaint?.at(step - 1, stripes) || color,
        parts: parts?.[i],
      });
    }
  }

  return rings.at(-1);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Triangulate polygon faces cleanly (fan for convex/planar, shorter-diagonal for quads, see triangulate.js for the
 * others). The walls of a twist are cut along their sides (`parts`, see twistedWalls.js). May add points to `vertices`. The triangles of a crossed face are `twoSided`: some show their back.
 */
export function triangulateFaces(vertices, faces) {
  const triangles = [];
  const splits = new Map(); // sides cut into parts by a twisted wall, until its neighbour closes them
  for (const face of faces) {
    const idx = face.indices;
    const n = idx.length;
    const { material, color } = face;
    const ruleKey = face.ruleKey || null;
    if (face.parts > 1) {
      for (const [a, b, c] of splitWall(vertices, face, splits)) triangles.push({ a, b, c, material, color, ruleKey });
      continue;
    }
    if (n === 3) {
      triangles.push({ a: idx[0], b: idx[1], c: idx[2], material, color, ruleKey });
      continue;
    }
    // Detect self-intersecting star faces ({5/2}, {8/3}, {10/3}, ...) and triangulate cleanly
    // without coplanar overlapping triangles; simple convex polygons keep the exact vertex-0 fan.
    const starTris = tryTriangulateStarFace(vertices, idx, material, color, ruleKey);
    if (starTris) {
      for (const st of starTris) triangles.push(st);
      continue;
    }
    // Split quads along the shorter diagonal for cleaner twisted ones
    const first = n === 4 && distSq(vertices[idx[0]], vertices[idx[2]]) > distSq(vertices[idx[1]], vertices[idx[3]]) ? 1 : 0;
    const split = fanFits(vertices, idx, first) ? null : triangulateFace(vertices, idx);
    if (split) {
      for (const [a, b, c] of split.triangles) {
        triangles.push({ a, b, c, material, color, ruleKey, ...(split.crossed ? { twoSided: true } : {}) });
      }
      continue;
    }
    for (let i = 1; i < n - 1; i++) {
      triangles.push({ a: idx[first], b: idx[first + i], c: idx[(first + i + 1) % n], material, color, ruleKey });
    }
  }
  for (const split of splits.values()) triangles.push(...closeSplit(split));
  return triangles;
}

/**
 * If `idx` forms a planar self-intersecting star polygon (winding |k| >= 2, e.g. {5/2}, {8/3}, {10/3}),
 * computes its exact non-overlapping outer star boundary (Q_0, V_0, Q_1, V_1, ...) and fans from the
 * centroid so there are zero overlapping coplanar triangles (no z-fighting in Three.js or Cycles).
 * Returns null for ordinary simple/convex polygons (fast path).
 */
function tryTriangulateStarFace(vertices, idx, material, color, ruleKey) {
  const n = idx.length;
  if (n < 5) return null;

  // Centroid & Newell normal
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const v = vertices[idx[i]];
    cx += v[0]; cy += v[1]; cz += v[2];
  }
  const centroid = [cx / n, cy / n, cz / n];
  const normal = computePolygonNormal(vertices, idx);
  if (Math.hypot(normal[0], normal[1], normal[2]) < 1e-8) return null;

  // Orthonormal basis (U, V) in the face plane with U x V = +normal
  const ref = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const rawU = cross(normal, ref);
  const uLen = Math.hypot(rawU[0], rawU[1], rawU[2]);
  if (uLen < 1e-8) return null;
  const U = [rawU[0] / uLen, rawU[1] / uLen, rawU[2] / uLen];
  const V = cross(normal, U);

  const pts = [];
  for (let i = 0; i < n; i++) {
    const d = sub(vertices[idx[i]], centroid);
    const x = dot(d, U);
    const y = dot(d, V);
    pts.push({ origIdx: idx[i], x, y, ang: Math.atan2(y, x), rSq: x * x + y * y });
  }

  // Compute total signed winding angle around centroid
  let sumAngle = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const cr = a.x * b.y - a.y * b.x;
    const dt = a.x * b.x + a.y * b.y;
    sumAngle += Math.atan2(cr, dt);
  }
  const winding = Math.round(Math.abs(sumAngle) / (2 * Math.PI));
  if (winding < 2) return null;

  // Compute all strict interior edge-edge intersections in 2D
  const isects = [];
  for (let i = 0; i < n; i++) {
    const a1 = pts[i];
    const a2 = pts[(i + 1) % n];
    const dax = a2.x - a1.x;
    const day = a2.y - a1.y;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent
      const b1 = pts[j];
      const b2 = pts[(j + 1) % n];
      const dbx = b2.x - b1.x;
      const dby = b2.y - b1.y;
      const denom = dax * dby - day * dbx;
      if (Math.abs(denom) < 1e-10) continue;
      const rx = b1.x - a1.x;
      const ry = b1.y - a1.y;
      const t = (rx * dby - ry * dbx) / denom;
      const u = (rx * day - ry * dax) / denom;
      if (t > 1e-4 && t < 1 - 1e-4 && u > 1e-4 && u < 1 - 1e-4) {
        const ix = a1.x + t * dax;
        const iy = a1.y + t * day;
        isects.push({ x: ix, y: iy, ang: Math.atan2(iy, ix), rSq: ix * ix + iy * iy });
      }
    }
  }
  if (isects.length < n) return null;

  // Sort original outer tips in CCW polar order (matching +normal)
  const sorted = [...pts].sort((a, b) => a.ang - b.ang);
  const flipWinding = sumAngle < 0;

  // For each angular sector [a0, a1], find the outermost intersection point (the valley V_k)
  const valleys = [];
  const TWO_PI = Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const a0 = sorted[k].ang;
    let a1 = sorted[(k + 1) % n].ang;
    if (a1 <= a0) a1 += TWO_PI;

    let best = null;
    for (const p of isects) {
      let pa = p.ang;
      while (pa < a0 - 1e-6) pa += TWO_PI;
      if (pa > a0 + 1e-5 && pa < a1 - 1e-5) {
        if (!best || p.rSq > best.rSq) best = p;
      }
    }
    if (!best) return null;
    valleys.push(best);
  }

  // Append centroid + n valley vertices in 3D
  const cIdx = vertices.length;
  vertices.push(centroid);
  const vIndices = [];
  for (const vp of valleys) {
    vIndices.push(vertices.length);
    vertices.push([
      centroid[0] + vp.x * U[0] + vp.y * V[0],
      centroid[1] + vp.x * U[1] + vp.y * V[1],
      centroid[2] + vp.x * U[2] + vp.y * V[2],
    ]);
  }

  const out = [];
  for (let k = 0; k < n; k++) {
    const q0 = sorted[k].origIdx;
    const q1 = sorted[(k + 1) % n].origIdx;
    const vIdx = vIndices[k];
    if (flipWinding) {
      out.push({ a: cIdx, b: vIdx, c: q0, material, color, ruleKey });
      out.push({ a: cIdx, b: q1, c: vIdx, material, color, ruleKey });
    } else {
      out.push({ a: cIdx, b: q0, c: vIdx, material, color, ruleKey });
      out.push({ a: cIdx, b: vIdx, c: q1, material, color, ruleKey });
    }
  }
  return out;
}

function distSq(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Lazy evaluator of spread(): index of item `i` among `n` values. Items of the same group are neighbours when
 * they share a `hard` key (must differ) or a `soft` key (should differ).
 */
function makeSpreader(kind, seed, items, groupOf, keysOf) {
  const cache = new Map();
  let links = null;
  const linkItems = () => {
    const hard = items.map(() => new Set());
    const soft = items.map(() => new Set());
    const byKey = new Map();
    items.forEach((it, i) => {
      const group = groupOf(it, i);
      const keys = keysOf(it);
      for (const type of ['hard', 'soft']) for (const k of keys[type]) {
        const id = `${type}|${group}|${k}`;
        if (!byKey.has(id)) byKey.set(id, []);
        byKey.get(id).push(i);
      }
    });
    for (const [id, list] of byKey) {
      const target = id.startsWith('hard') ? hard : soft;
      for (const i of list) for (const j of list) if (i !== j) target[i].add(j);
    }
    return { hard: hard.map((s) => [...s]), soft: soft.map((s) => [...s]) };
  };
  return (i, n) => {
    if (!cache.has(n)) {
      links ||= linkItems();
      cache.set(n, spreadIndices(links.hard, links.soft, n, seed, kind));
    }
    return cache.get(n)[i];
  };
}

/**
 * Evaluate program.edgeRules against base or all edges and generate closed watertight solids.
 */
function buildEdgeSolidsForProgram(program, baseVertices, baseEdgeMeta, allVertices, outFaces, wideCuts = [], homes = new Map()) {
  if (program.hideEdges) return [];
  const rules = program.edgeRules || [];
  if (rules.length === 0) return [];

  const baseRules = rules.filter((r) => r.scope !== 'all');
  const allRules = rules.filter((r) => r.scope === 'all');
  const edgeSolids = [];
  // spikes hanging from a polyhedron that stands never reach the ground
  const groundLevel = baseVertices.reduce((m, v) => Math.min(m, v[1]), Infinity);

  const applyRulesToEdgeList = (edgeList, verts, ruleList) => {
    if (ruleList.length === 0) return;
    const progSeed = program.seed ?? 0;
    const progPalettes = program.palettes || null;
    const rulesOf = (e, idx) => drawVariants(selectMatchingEdgeRules(e, ruleList), { seed: progSeed, kind: 'edge', idx });
    const spreadEdge = makeSpreader('edge', progSeed, edgeList,
      (e, i) => rules.indexOf(rulesOf(e, i).find((r) => !r.hidden)),
      (e) => ({ hard: [e.a, e.b], soft: [] }));
    const barsAt = mitredBars(edgeList, verts, (e, i) => rulesOf(e, i)
      .filter((r) => !r.hidden)
      .flatMap((r) => expandOps(r.ops, program, { seed: progSeed, kind: 'edge', idx: i })));
    for (let edgeIdx = 0; edgeIdx < edgeList.length; edgeIdx++) {
      const edge = edgeList[edgeIdx];
      const matched = rulesOf(edge, edgeIdx);
      if (matched.length === 0) continue;

      const activeMatched = matched.filter((r) => !r.hidden);
      if (activeMatched.length === 0) continue;

      const edgeRuleIdx = rules.indexOf(activeMatched[0]);
      const edgeRuleKey = `edge:${edgeRuleIdx}`;
      const edgeStartIdx = edgeSolids.length;
      const branches = trackBranches(edgeSolids, edge.normal, edgeRuleKey, wideCuts);

      const ops = activeMatched.flatMap((r) => expandOps(r.ops, program, { seed: progSeed, kind: 'edge', idx: edgeIdx }));
      const visibleOps = runningOps(ops);
      if (visibleOps.some((o) => o.type === 'open' || o.type === 'hide')) continue;

      const vertA = verts[edge.a];
      const vertB = verts[edge.b];
      let currentColor = '#f59e0b';
      let currentMat = `edge_${edge.faceSides[0]}_${edge.faceSides[1]}`;
      let generatedAny = false;
      let bar = { a: vertA, b: vertB, arc: 0 }; // the last shape, which engrave(...) follows
      const hadGeomOp = ops.some((o) => o.type !== 'color' && o.type !== 'material');

      for (let opIdx = 0; opIdx < visibleOps.length; opIdx++) {
        if (visibleOps[opIdx].type === 'begin') {
          branches.begin(visibleOps[opIdx]);
          continue;
        }
        const op = resolveColorParams(resolveOpParams(visibleOps[opIdx], {
          seed: progSeed,
          palettes: progPalettes,
          kind: 'edge',
          elemIdx: edgeIdx,
          opIdx,
          spread: (n) => spreadEdge(edgeIdx, n),
          lengths: { e: program.edgeUnit },
        }), currentColor);
        if (op.type === 'color') {
          currentColor = adjustColor(op.value ?? currentColor, op);
          continue;
        }
        if (op.type === 'material') {
          currentMat = encodeInlineMaterial(op.value, op);
          continue;
        }

        const color = op.color || currentColor;
        const material = currentMat;

        const dir = directionVector(op.direction, edge.normal, program.vertical);
        if (op.type === 'engrave') {
          const spots = edgeSpots(bar, edge.normal, op).map((s) => (op.direction ? { ...s, dir } : s));
          branches.engrave(spots, op, { body: verts, sides: 4, material, color });
          continue;
        }
        const shift = scaleVec(dir, op.outset ?? 0);
        const a = add(vertA, shift);
        const b = add(vertB, shift);
        bar = { a, b, arc: op.arc ?? 0 };
        // bars that were moved or bent do not meet at the vertex any more
        const miter = op.joint === 'miter' && !op.outset && !op.arc
          ? { start: barsAt(edge.a, edge.b), end: barsAt(edge.b, edge.a) }
          : null;

        if (op.type === 'spikes') {
          const ground = program.stand && op.direction === 'down' ? groundLevel : -Infinity;
          const rnd = (k, what) => seededUnitFloat({ seed: progSeed, kind: 'edge', elemIdx: edgeIdx, opIdx, key: `spike${k}${what}` });
          edgeSolids.push(...buildEdgeSpikes(a, b, dir, op, { rnd, ground, material, color }));
          generatedAny = true;
        } else if (op.type === 'tube') {
          // round: any direction will do, and this one mirrors that of the bars it meets
          const solid = buildEdgeSolid(a, b, miter ? add(a, b) : edge.normal, {
            sides: op.segments ?? 10,
            radius: op.radius ?? 0.025,
            aspect: 1.0,
            round: 0,
            roll: 0,
            twist: 0,
            steps: op.steps,
            midScale: 1.0,
            arc: op.arc ?? 0,
            extend: op.extend ?? 0,
            material,
            color,
            miter,
            smoothHint: true,
          });
          if (solid) edgeSolids.push(solid);
          generatedAny = true;
        } else if (op.type === 'prism') {
          const solid = buildEdgeSolid(a, b, edge.normal, {
            sides: op.sides ?? 4,
            radius: op.radius ?? 0.03,
            aspect: op.aspect ?? 1.0,
            star: op.star,
            flutes: op.flutes,
            round: op.round ?? 0,
            roundSize: op.roundSize ?? 0.1,
            roll: op.roll ?? 0,
            twist: op.twist ?? 0,
            steps: op.steps,
            midScale: op.midScale ?? 1.0,
            arc: op.arc ?? 0,
            extend: op.extend ?? 0,
            material,
            color,
            miter,
            roundEnds: op.joint === 'round',
            stepPaint: colorPainter(op.stepColor, {
              current: currentColor,
              seed: progSeed,
              palettes: progPalettes,
              kind: 'edge',
              elemIdx: edgeIdx,
              opIdx,
              key: 'stepColor',
              spread: (n) => spreadEdge(edgeIdx, n),
            }, { perStep: true }),
            smoothHint: (op.sides ?? 4) >= 12 || (op.round ?? 0) >= 2,
          });
          if (solid) edgeSolids.push(solid);
          generatedAny = true;
        } else if (op.type === 'beads') {
          const beads = buildEdgeBeads(a, b, edge.normal, {
            count: op.count ?? 5,
            spacing: op.spacing,
            radius: op.radius ?? 0.026,
            midScale: op.midScale ?? 1.0,
            stretch: op.stretch ?? 1.0,
            margin: op.margin ?? 0.14,
            arc: op.arc ?? 0,
            segments: op.segments ?? 12,
            material,
            color,
          });
          for (const s of beads) edgeSolids.push(s);
          generatedAny = true;
        } else if (op.type === 'rings') {
          const rings = buildEdgeRings(a, b, edge.normal, {
            count: op.count ?? 5,
            spacing: op.spacing,
            major: op.major ?? 0.032,
            minor: op.minor ?? 0.01,
            align: op.align ?? 'radial',
            roll: op.roll ?? 0,
            altRoll: op.altRoll ?? 0,
            twist: op.twist ?? 0,
            margin: op.margin ?? 0.12,
            arc: op.arc ?? 0,
            segments: op.segments ?? 12,
            tubeSegments: op.tubeSegments ?? 8,
            material,
            color,
          });
          for (const s of rings) edgeSolids.push(s);
          generatedAny = true;
        }
      }

      // If a rule only specified color/material without an explicit geometry op, default to tube
      if (!generatedAny && !hadGeomOp && visibleOps.length > 0) {
        const solid = buildEdgeSolid(vertA, vertB, edge.normal, {
          sides: 10,
          radius: 0.025,
          material: currentMat,
          color: currentColor,
          smoothHint: true,
        });
        if (solid) edgeSolids.push(solid);
      }

      branches.end();
      for (let k = edgeStartIdx; k < edgeSolids.length; k++) {
        edgeSolids[k].ruleKey = edgeRuleKey;
        homes.set(edgeSolids[k], edge);
      }
    }
  };

  if (baseRules.length > 0) {
    applyRulesToEdgeList(baseEdgeMeta, baseVertices, baseRules);
  }
  if (allRules.length > 0 && outFaces.length > 0) {
    const allTopo = extractEdgeTopology(
      allVertices,
      outFaces.map((f) => f.indices)
    );
    applyRulesToEdgeList(allTopo.edges, allVertices, allRules);
  }

  return edgeSolids;
}

/** Places of an engrave(...) along an edge bar: on the outside, or turned around the bar by `around` degrees. */
function edgeSpots({ a, b, arc }, normal, op) {
  const frame = computeEdgeFrame(a, b, normal);
  if (!frame) return [];
  const { T, U, W, len } = frame;
  const count = Math.max(1, Math.round(op.count ?? 1));
  const margin = op.margin ?? 0.2;
  const turn = ((op.around ?? 0) * Math.PI) / 180;
  return Array.from({ length: count }, (_, k) => {
    const t = count === 1 ? 0.5 : margin + ((1 - 2 * margin) * k) / (count - 1);
    const { pos, Uloc, Wloc, Tloc } = sampleEdgeCurve(a, len, T, U, W, arc, t);
    return { pos, dir: add(scaleVec(Uloc, Math.cos(turn)), scaleVec(Wloc, Math.sin(turn))), ref: Tloc };
  });
}

/** For the joint: miter, the directions of the other mitred bars that leave a vertex: (vertex, other end of the bar) => [...]. */
function mitredBars(edges, verts, opsOf) {
  const ends = new Map();
  edges.forEach((e, i) => {
    const ops = runningOps(opsOf(e, i));
    if (!ops.some((op) => op.joint === 'miter') || ops.some((op) => op.type === 'open' || op.type === 'hide')) return;
    for (const [from, to] of [[e.a, e.b], [e.b, e.a]]) {
      if (!ends.has(from)) ends.set(from, []);
      ends.get(from).push(to);
    }
  });
  return (from, to) => (ends.get(from) || []).filter((v) => v !== to).map((v) => {
    const d = sub(verts[v], verts[from]);
    return scaleVec(d, 1 / (Math.hypot(...d) || 1));
  });
}

function edgeMatchesRule(edge, rule) {
  if (!zoneMatches(edge.normal, rule)) return false;
  if (rule.lengthClass !== null && edge.lengthClass !== rule.lengthClass) {
    return false;
  }
  if (rule.faceSides !== null) {
    const [r0, r1] = rule.faceSides;
    const [e0, e1] = edge.faceSides;
    if (r1 === '*') {
      if (e0 !== r0 && e1 !== r0) return false;
    } else {
      if (e0 !== r0 || e1 !== r1) return false;
    }
  }
  return true;
}

function selectMatchingEdgeRules(edge, ruleList) {
  let bestSpec = -1;
  const best = [];
  for (const r of ruleList) {
    if (!edgeMatchesRule(edge, r)) continue;
    if (r.specificity > bestSpec) {
      bestSpec = r.specificity;
      best.length = 0;
      best.push(r);
    } else if (r.specificity === bestSpec) {
      best.push(r);
    }
  }
  return best;
}

/**
 * Compute canonical right-handed orthonormal frame (U, W, T) for an edge A -> B.
 * U points radially outward along the averaged adjacent face normal; W = T x U.
 */
function computeEdgeFrame(a, b, refNormal) {
  const dir = sub(b, a);
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  if (len < 1e-6) return null;
  const T = scaleVec(dir, 1 / len);

  const tryOrtho = (vec) => {
    if (!vec) return null;
    const proj = sub(vec, scaleVec(T, dot(vec, T)));
    const pLen = Math.hypot(proj[0], proj[1], proj[2]);
    return pLen > 1e-5 ? scaleVec(proj, 1 / pLen) : null;
  };

  let U = tryOrtho(refNormal);
  if (!U) U = tryOrtho(scaleVec(add(a, b), 0.5));
  if (!U) U = tryOrtho(Math.abs(T[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
  const W = cross(T, U);

  return { T, U, W, len };
}

/**
 * Sample position and right-handed frame (U_loc, W, T_loc) along an optionally arced edge.
 */
function sampleEdgeCurve(aExt, Lext, T, U, W, arc, t) {
  const pos = add(
    add(aExt, scaleVec(T, Lext * t)),
    scaleVec(U, arc * Math.sin(Math.PI * t))
  );
  if (Math.abs(arc) < 1e-7) {
    return { pos, Uloc: U, Wloc: W, Tloc: T };
  }
  const dPos = add(scaleVec(T, Lext), scaleVec(U, arc * Math.PI * Math.cos(Math.PI * t)));
  const dLen = Math.hypot(dPos[0], dPos[1], dPos[2]) || 1;
  const Tloc = scaleVec(dPos, 1 / dLen);
  const Uloc = cross(W, Tloc);
  return { pos, Uloc, Wloc: W, Tloc };
}

/**
 * Build a 2D closed cross-section polygon in the (U, W) plane.
 */
function buildEdgeSection2D({ sides = 4, radius = 0.03, aspect = 1.0, star, flutes, round = 0, roundSize = 0.1 }) {
  const pts = [];
  const hasStar = star !== undefined || flutes !== undefined;
  if (hasStar) {
    const n = Math.max(3, flutes ?? sides);
    const innerRatio = star ?? 0.65;
    for (let i = 0; i < n * 2; i++) {
      const ang = (Math.PI * i) / n;
      const r = i % 2 === 0 ? radius : radius * innerRatio;
      pts.push([Math.cos(ang) * r * aspect, Math.sin(ang) * r, 0]);
    }
  } else {
    const n = Math.max(3, sides);
    // Offset square/even prisms by pi/n so flat faces align with U/W
    const offset = n === 4 ? Math.PI / 4 : 0;
    for (let i = 0; i < n; i++) {
      const ang = offset + (2 * Math.PI * i) / n;
      pts.push([Math.cos(ang) * radius * aspect, Math.sin(ang) * radius, 0]);
    }
  }

  const finalPts = round > 0 ? roundPolygonOffsets(pts, round, roundSize) : pts;
  return finalPts.map((p) => [p[0], p[1]]);
}

/** The points of a section turned by an angle, with more of them along each side: [x, y, index of the corner it starts from]. */
function refineSection(section, angle, count = 20) {
  const turned = section.map(([x, y]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]);
  const half = Math.max(...turned.map(([, w]) => Math.abs(w)));
  const levels = Array.from({ length: count - 1 }, (_, k) => half * Math.cos((Math.PI * (k + 1)) / count));
  return turned.flatMap((p, i) => {
    const q = turned[(i + 1) % turned.length];
    const inside = levels.map((w) => (w - p[1]) / (q[1] - p[1])).filter((t) => t > 1e-6 && t < 1 - 1e-6).sort((a, b) => a - b);
    return [0, ...inside].map((t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, i]);
  });
}

/** Triangles of a convex ring, as triples of its indices, each across the width `w` so as to follow a cap rounded along it. */
function zipRing(w) {
  const n = w.length;
  const low = w.indexOf(Math.min(...w)), high = w.indexOf(Math.max(...w));
  const triangles = [];
  let i = low, j = low; // i goes up one side, j the other
  while (i !== high || j !== high) {
    const ni = (i + 1) % n, nj = (j + n - 1) % n;
    const forward = j === high || (i !== high && w[ni] <= w[nj]);
    const t = forward ? [i, ni, j] : [i, nj, j];
    if (new Set(t).size === 3) triangles.push(t);
    if (forward) i = ni;
    else j = nj;
  }
  return triangles;
}

/**
 * Build a closed watertight sculpted edge bar (`prism` or `tube`) between A and B.
 */
export function buildEdgeSolid(
  a,
  b,
  refNormal,
  {
    sides = 4,
    radius = 0.03,
    aspect = 1.0,
    star,
    flutes,
    round = 0,
    roundSize = 0.1,
    roll = 0,
    twist = 0,
    steps,
    midScale = 1.0,
    arc = 0,
    extend = 0,
    material = 'edge',
    color = '#f59e0b',
    smoothHint = false,
    stepPaint = null,
    roundEnds = false,
    miter = null, // { start, end }: directions of the other bars at both ends
  } = {}
) {
  const frame = computeEdgeFrame(a, b, refNormal);
  if (!frame) return null;
  const { T, U, W, len } = frame;

  let section = buildEdgeSection2D({ sides, radius, aspect, star, flutes, round, roundSize });
  const rollRad = (roll * Math.PI) / 180;
  const twistRad = (twist * Math.PI) / 180;
  let cut = null;
  if (miter) {
    cut = miterSection(section, {
      start: miterSlopes(T, miter.start, U, W),
      end: miterSlopes(scaleVec(T, -1), miter.end, U, W),
      turnStart: rollRad,
      turnEnd: rollRad + twistRad,
      length: len,
    });
    section = cut.section;
    extend = 0;
  }
  const rounded = roundEnds && !cut && star === undefined && flutes === undefined;
  const m = section.length;

  // Auto-adapt step count when twist, arc, or midScale is used
  let numSteps = steps;
  if (numSteps === undefined) {
    const twistSteps = Math.abs(twist) > 1e-4 ? Math.ceil(Math.abs(twist) / 15) : 1;
    const arcSteps = Math.abs(arc) > 1e-4 ? 12 : 1;
    const scaleSteps = Math.abs(midScale - 1) > 1e-3 ? 10 : 1;
    numSteps = Math.max(1, Math.min(48, Math.max(twistSteps, arcSteps, scaleSteps, stepPaint ? DEFAULT_STRIPES : 1)));
  }

  const aExt = sub(a, scaleVec(T, extend));
  const Lext = Math.max(1e-5, len + 2 * extend);
  const localVerts = [];
  const rings = [];

  for (let k = 0; k <= numSteps; k++) {
    const t = k / numSteps;
    const { pos, Uloc, Wloc } = sampleEdgeCurve(aExt, Lext, T, U, W, arc, t);
    const s = 1 + (midScale - 1) * Math.sin(Math.PI * t);
    const theta = rollRad + twistRad * t;
    const c = Math.cos(theta);
    const sn = Math.sin(theta);

    const ring = [];
    for (let i = 0; i < m; i++) {
      const sx = section[i][0] * s;
      const sy = section[i][1] * s;
      const rx = sx * c - sy * sn;
      const ry = sx * sn + sy * c;
      ring.push(localVerts.length);
      const along = cut ? cut.start.points[i] * (1 - t) - cut.end.points[i] * t : 0;
      localVerts.push(add(add(pos, scaleVec(T, along)), add(scaleVec(Uloc, rx), scaleVec(Wloc, ry))));
    }
    rings.push(ring);
  }

  const localFaces = [];
  const parts = wallParts(localVerts, rings, numSteps, twistRad);

  // Side walls (outward normals verified: (prev[j]-prev[i]) x (curr[i]-prev[i]) = +U)
  for (let k = 0; k < numSteps; k++) {
    const prev = rings[k];
    const curr = rings[k + 1];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      localFaces.push({ indices: [prev[i], prev[j], curr[j], curr[i]], material, color: stepPaint?.at(k, numSteps) || color, parts: parts?.[i] });
    }
  }

  if (rounded) {
    // half a cylinder at each end, its axis in the direction of the thickness
    for (const end of [0, 1]) {
      const ring = rings[end ? numSteps : 0];
      const { pos, Uloc, Wloc, Tloc } = sampleEdgeCurve(aExt, Lext, T, U, W, arc, end);
      const points = refineSection(section, rollRad + twistRad * end);
      const widths = points.map(([, w]) => w);
      const half = Math.max(...widths.map(Math.abs));
      const tip = points.map(([x, w, corner], i) => {
        const along = Math.sqrt(Math.max(0, half * half - w * w));
        const isCorner = corner !== points.at(i - 1)[2];
        if (isCorner && along < 1e-4 * half) return ring[corner];
        localVerts.push(add(add(pos, scaleVec(Tloc, along * (end ? 1 : -1))), add(scaleVec(Uloc, x), scaleVec(Wloc, w))));
        return localVerts.length - 1;
      });
      const paint = stepPaint?.at(end ? numSteps - 1 : 0, numSteps) || color;
      const face = (indices) => localFaces.push({ indices: end ? indices : indices.reverse(), material, color: paint });
      for (let c = 0; c < m; c++) {
        const first = points.findIndex((p) => p[2] === c);
        const side = tip.slice(first, points.findLastIndex((p) => p[2] === c) + 1);
        side.push(tip[(first + side.length) % tip.length]);
        const outline = [...new Set([ring[c], ring[(c + 1) % m], ...side.reverse()])];
        if (outline.length >= 3) face(outline);
      }
      for (const t of zipRing(widths)) face([...t].sort((a, b) => a - b).map((i) => tip[i]));
    }
    return { vertices: localVerts, faces: localFaces, smoothHint };
  }

  // Center-fan end caps (works for both convex and star/concave cross-sections)
  const capACenterIdx = localVerts.length;
  localVerts.push(add(sampleEdgeCurve(aExt, Lext, T, U, W, arc, 0).pos, scaleVec(T, cut ? cut.start.centre : 0)));
  const capBCenterIdx = localVerts.length;
  localVerts.push(add(sampleEdgeCurve(aExt, Lext, T, U, W, arc, 1).pos, scaleVec(T, cut ? -cut.end.centre : 0)));

  const rStart = rings[0];
  const rEnd = rings[numSteps];
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    localFaces.push({ indices: [capACenterIdx, rStart[j], rStart[i]], material, color: stepPaint?.at(0, numSteps) || color });
    localFaces.push({ indices: [capBCenterIdx, rEnd[i], rEnd[j]], material, color: stepPaint?.at(numSteps - 1, numSteps) || color });
  }

  return { vertices: localVerts, faces: localFaces, smoothHint };
}

/**
 * Build a string of closed watertight beads (spheres / ellipsoids) along edge A -> B.
 */
export function buildEdgeBeads(
  a,
  b,
  refNormal,
  {
    count = 5,
    spacing,
    radius = 0.026,
    midScale = 1.0,
    stretch = 1.0,
    margin = 0.14,
    arc = 0,
    segments = 12,
    material = 'edge_beads',
    color = '#fbbf24',
  } = {}
) {
  const frame = computeEdgeFrame(a, b, refNormal);
  if (!frame) return [];
  const { T, U, W, len } = frame;

  const arcLen = Math.hypot(len, arc * 2);
  const effectiveCount =
    spacing && spacing > 1e-4
      ? Math.max(1, Math.min(40, Math.round((arcLen * (1 - 2 * margin)) / spacing) + 1))
      : count;

  const solids = [];
  const lonSegs = Math.max(6, segments);
  const latSegs = Math.max(4, Math.round(lonSegs * 0.65));

  for (let idx = 0; idx < effectiveCount; idx++) {
    const t =
      effectiveCount === 1 ? 0.5 : margin + ((1 - 2 * margin) * idx) / (effectiveCount - 1);
    const { pos, Uloc, Wloc, Tloc } = sampleEdgeCurve(a, len, T, U, W, arc, t);
    const s = 1 + (midScale - 1) * Math.sin(Math.PI * t);
    const r = radius * s;
    const rt = r * stretch;

    const verts = [];
    const faces = [];

    const southIdx = verts.length;
    verts.push(sub(pos, scaleVec(Tloc, rt)));

    const latRings = [];
    for (let la = 1; la < latSegs; la++) {
      const theta = (Math.PI * la) / latSegs;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const ring = [];
      for (let lo = 0; lo < lonSegs; lo++) {
        const phi = (2 * Math.PI * lo) / lonSegs;
        const p = add(
          pos,
          add(
            add(scaleVec(Uloc, r * sinT * Math.cos(phi)), scaleVec(Wloc, r * sinT * Math.sin(phi))),
            scaleVec(Tloc, -rt * cosT)
          )
        );
        ring.push(verts.length);
        verts.push(p);
      }
      latRings.push(ring);
    }

    const northIdx = verts.length;
    verts.push(add(pos, scaleVec(Tloc, rt)));

    // South cap
    const firstRing = latRings[0];
    for (let lo = 0; lo < lonSegs; lo++) {
      const next = (lo + 1) % lonSegs;
      faces.push({ indices: [southIdx, firstRing[next], firstRing[lo]], material, color });
    }

    // Middle latitude bands
    for (let rIdx = 0; rIdx < latRings.length - 1; rIdx++) {
      const r0 = latRings[rIdx];
      const r1 = latRings[rIdx + 1];
      for (let lo = 0; lo < lonSegs; lo++) {
        const next = (lo + 1) % lonSegs;
        faces.push({ indices: [r0[lo], r0[next], r1[next], r1[lo]], material, color });
      }
    }

    // North cap
    const lastRing = latRings[latRings.length - 1];
    for (let lo = 0; lo < lonSegs; lo++) {
      const next = (lo + 1) % lonSegs;
      faces.push({ indices: [northIdx, lastRing[lo], lastRing[next]], material, color });
    }

    solids.push({ vertices: verts, faces, smoothHint: true });
  }

  return solids;
}

/** Pointed spikes at random places along an edge, e.g. icicles with dir = down. `vary` sets how irregular they are. */
function buildEdgeSpikes(a, b, dir, op, { rnd, ground, material, color }) {
  const solids = [];
  const count = Math.max(1, Math.round(op.count ?? 3));
  const margin = op.margin ?? 0.14;
  const vary = op.vary ?? 0.5;
  const radius = op.radius ?? 0.03;
  for (let k = 0; k < count; k++) {
    const place = k + 0.5 + (rnd(k, 'place') - 0.5) * 0.8 * vary;
    const t = margin + ((1 - 2 * margin) * place) / count;
    const pos = add(scaleVec(a, 1 - t), scaleVec(b, t));
    let height = (op.height ?? 0.2) * (1 - vary * rnd(k, 'height'));
    if (dir[1] < 0) height = Math.min(height, pos[1] - ground - radius * 0.5);
    if (height < radius) continue;
    const { verts, ring } = buildVertexTangentRing(pos, dir, perpendicular(dir, sub(b, a)), {
      sides: op.sides ?? 6,
      radius: radius * (1 - 0.5 * vary * rnd(k, 'radius')),
    });
    const solid = buildDetachedPyramid(verts, ring, { height, material, color });
    if (!solid) continue;
    solid.smoothHint = (op.sides ?? 6) >= 12;
    solids.push(solid);
  }
  return solids;
}

/**
 * Build a string of closed watertight tori (`rings` / `chain`) along edge A -> B.
 */
export function buildEdgeRings(
  a,
  b,
  refNormal,
  {
    count = 5,
    spacing,
    major = 0.032,
    minor = 0.01,
    align = 'radial',
    roll = 0,
    altRoll = 0,
    twist = 0,
    margin = 0.12,
    arc = 0,
    segments = 12,
    tubeSegments = 8,
    material = 'edge_rings',
    color = '#38bdf8',
  } = {}
) {
  const frame = computeEdgeFrame(a, b, refNormal);
  if (!frame) return [];
  const { T, U, W, len } = frame;

  const arcLen = Math.hypot(len, arc * 2);
  const effectiveCount =
    spacing && spacing > 1e-4
      ? Math.max(1, Math.min(40, Math.round((arcLen * (1 - 2 * margin)) / spacing) + 1))
      : count;

  const solids = [];
  const majSegs = Math.max(6, segments);
  const minSegs = Math.max(5, tubeSegments);
  const safeMinor = Math.min(minor, major * 0.92);

  for (let idx = 0; idx < effectiveCount; idx++) {
    const t =
      effectiveCount === 1 ? 0.5 : margin + ((1 - 2 * margin) * idx) / (effectiveCount - 1);
    const { pos, Uloc, Wloc, Tloc } = sampleEdgeCurve(a, len, T, U, W, arc, t);

    const angRad = ((roll + idx * altRoll + twist * t) * Math.PI) / 180;
    const c = Math.cos(angRad);
    const sn = Math.sin(angRad);
    const Urot = add(scaleVec(Uloc, c), scaleVec(Wloc, sn));
    const Wrot = add(scaleVec(Uloc, -sn), scaleVec(Wloc, c));

    let E1, E2, Axis;
    if (align === 'radial') {
      // Torus perpendicular to edge Tloc (collars / washers)
      E1 = Urot;
      E2 = Wrot;
      Axis = Tloc;
    } else {
      // 'chain' or 'flat': torus lies in a plane containing Tloc
      E1 = Wrot;
      E2 = Tloc;
      Axis = Urot;
    }

    const verts = [];
    const faces = [];

    for (let i = 0; i < majSegs; i++) {
      const u = (2 * Math.PI * i) / majSegs;
      const cosU = Math.cos(u);
      const sinU = Math.sin(u);
      const Rhat = add(scaleVec(E1, cosU), scaleVec(E2, sinU));
      for (let j = 0; j < minSegs; j++) {
        const v = (2 * Math.PI * j) / minSegs;
        const cosV = Math.cos(v);
        const sinV = Math.sin(v);
        const rOut = major + safeMinor * cosV;
        const p = add(pos, add(scaleVec(Rhat, rOut), scaleVec(Axis, safeMinor * sinV)));
        verts.push(p);
      }
    }

    for (let i = 0; i < majSegs; i++) {
      const iNext = (i + 1) % majSegs;
      for (let j = 0; j < minSegs; j++) {
        const jNext = (j + 1) % minSegs;
        const v00 = i * minSegs + j;
        const v10 = iNext * minSegs + j;
        const v11 = iNext * minSegs + jNext;
        const v01 = i * minSegs + jNext;
        faces.push({ indices: [v00, v10, v11, v01], material, color });
      }
    }

    solids.push({ vertices: verts, faces, smoothHint: true });
  }

  return solids;
}

/**
 * Build a closed watertight UV sphere / ellipsoid at `center` aligned with `normal`.
 */
export function buildSphereSolid(
  center,
  normal,
  {
    radius = 0.045,
    segments = 14,
    stretch = 1.0,
    outset = 0,
    material = 'vertex_sphere',
    color = '#fbbf24',
  } = {}
) {
  if (radius <= 1e-6) return null;
  const nLen = Math.hypot(normal[0], normal[1], normal[2]) || 1;
  const Tloc = scaleVec(normal, 1 / nLen);
  const ref = Math.abs(Tloc[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const uRaw = cross(Tloc, ref);
  const uLen = Math.hypot(uRaw[0], uRaw[1], uRaw[2]) || 1;
  const Uloc = scaleVec(uRaw, 1 / uLen);
  const Wloc = cross(Tloc, Uloc);

  const pos = add(center, scaleVec(Tloc, outset));
  const r = radius;
  const rt = radius * stretch;
  const lonSegs = Math.max(6, segments);
  const latSegs = Math.max(4, Math.round(lonSegs * 0.65));

  const verts = [];
  const faces = [];

  const southIdx = verts.length;
  verts.push(sub(pos, scaleVec(Tloc, rt)));

  const latRings = [];
  for (let la = 1; la < latSegs; la++) {
    const theta = (Math.PI * la) / latSegs;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const ring = [];
    for (let lo = 0; lo < lonSegs; lo++) {
      const phi = (2 * Math.PI * lo) / lonSegs;
      const p = add(
        pos,
        add(
          add(scaleVec(Uloc, r * sinT * Math.cos(phi)), scaleVec(Wloc, r * sinT * Math.sin(phi))),
          scaleVec(Tloc, -rt * cosT)
        )
      );
      ring.push(verts.length);
      verts.push(p);
    }
    latRings.push(ring);
  }

  const northIdx = verts.length;
  verts.push(add(pos, scaleVec(Tloc, rt)));

  const firstRing = latRings[0];
  for (let lo = 0; lo < lonSegs; lo++) {
    const next = (lo + 1) % lonSegs;
    faces.push({ indices: [southIdx, firstRing[next], firstRing[lo]], material, color });
  }

  for (let rIdx = 0; rIdx < latRings.length - 1; rIdx++) {
    const r0 = latRings[rIdx];
    const r1 = latRings[rIdx + 1];
    for (let lo = 0; lo < lonSegs; lo++) {
      const next = (lo + 1) % lonSegs;
      faces.push({ indices: [r0[lo], r0[next], r1[next], r1[lo]], material, color });
    }
  }

  const lastRing = latRings[latRings.length - 1];
  for (let lo = 0; lo < lonSegs; lo++) {
    const next = (lo + 1) % lonSegs;
    faces.push({ indices: [northIdx, lastRing[lo], lastRing[next]], material, color });
  }

  return { vertices: verts, faces, smoothHint: true };
}

/**
 * Build a virtual CCW polygon in the tangent plane at vertex `vPos`
 * so all face generators (frame, extrude, twist, pyramid) can be reused directly!
 */
function buildVertexTangentRing(vPos, normal, refDir, { sides = 5, radius = 0.12, star }) {
  const tips = Math.max(3, Math.round(sides));
  const n = star === undefined ? tips : 2 * tips;
  const U = refDir;
  const W = cross(normal, U);
  const verts = [];
  const ring = [];
  for (let i = 0; i < n; i++) {
    const ang = (2 * Math.PI * i) / n;
    const r = star !== undefined && i % 2 ? radius * star : radius;
    verts.push(
      add(vPos, add(scaleVec(U, Math.cos(ang) * r), scaleVec(W, Math.sin(ang) * r)))
    );
    ring.push(i);
  }
  return { verts, ring };
}

function vertexMatchesRule(vm, rule) {
  if (!zoneMatches(vm.normal, rule)) return false;
  if (rule.faceSides !== null) {
    if (vm.faceSides.length !== rule.faceSides.length) return false;
    for (let i = 0; i < rule.faceSides.length; i++) {
      if (vm.faceSides[i] !== rule.faceSides[i]) return false;
    }
  }
  if (rule.degree !== null && vm.degree !== rule.degree) {
    return false;
  }
  return true;
}

function selectMatchingVertexRules(vm, ruleList) {
  let bestSpec = -1;
  const best = [];
  for (const r of ruleList) {
    if (!vertexMatchesRule(vm, r)) continue;
    if (r.specificity > bestSpec) {
      bestSpec = r.specificity;
      best.length = 0;
      best.push(r);
    } else if (r.specificity === bestSpec) {
      best.push(r);
    }
  }
  return best;
}

/**
 * Evaluate program.vertexRules against base (or all) vertices and produce closed watertight solids
 * reusing sphere + tangent-plane face generators (frame, extrude, twist, pyramid).
 */
function buildVertexSolidsForProgram(program, baseVertexTopo, allVertices, outFaces, baseEdges = [], wideCuts = [], homes = new Map()) {
  if (program.hideVertices) return [];
  const rules = program.vertexRules || [];
  if (rules.length === 0) return [];

  const baseRules = rules.filter((r) => r.scope !== 'all');
  const allRules = rules.filter((r) => r.scope === 'all');
  const vertexSolids = [];

  const applyToVerts = (vertList, ruleList, edges) => {
    const edgeKeysOf = (vi) => edges.filter((e) => e.a === vi || e.b === vi).map((e) => `${e.a}_${e.b}`);
    if (ruleList.length === 0) return;
    const progSeed = program.seed ?? 0;
    const progPalettes = program.palettes || null;
    const rulesOf = (v, idx) => drawVariants(selectMatchingVertexRules(v, ruleList), { seed: progSeed, kind: 'vertex', idx });
    const spreadVertex = makeSpreader('vertex', progSeed, vertList,
      (v, i) => rules.indexOf(rulesOf(v, i).find((r) => !r.hidden)),
      (v) => ({ hard: edgeKeysOf(v.index), soft: [] }));
    for (let vertIdx = 0; vertIdx < vertList.length; vertIdx++) {
      const vm = vertList[vertIdx];
      const matched = rulesOf(vm, vertIdx);
      if (matched.length === 0) continue;

      const activeMatched = matched.filter((r) => !r.hidden);
      if (activeMatched.length === 0) continue;

      const vertRuleIdx = rules.indexOf(activeMatched[0]);
      const vertRuleKey = `vertex:${vertRuleIdx}`;
      const vertStartIdx = vertexSolids.length;
      const branches = trackBranches(vertexSolids, vm.normal, vertRuleKey, wideCuts);

      const ops = activeMatched.flatMap((r) => expandOps(r.ops, program, { seed: progSeed, kind: 'vertex', idx: vertIdx }));
      const visibleOps = runningOps(ops);
      if (visibleOps.some((o) => o.type === 'open' || o.type === 'hide')) continue;

      let currentColor = '#fbbf24';
      let currentMat = `vertex_d${vm.degree}`;
      let generatedAny = false;
      const hadGeomOp = ops.some((o) => o.type !== 'color' && o.type !== 'material');

      for (let opIdx = 0; opIdx < visibleOps.length; opIdx++) {
        if (visibleOps[opIdx].type === 'begin') {
          branches.begin(visibleOps[opIdx]);
          continue;
        }
        const op = resolveColorParams(resolveOpParams(visibleOps[opIdx], {
          seed: progSeed,
          palettes: progPalettes,
          kind: 'vertex',
          elemIdx: vertIdx,
          opIdx,
          spread: (n) => spreadVertex(vertIdx, n),
          lengths: { e: program.edgeUnit },
        }), currentColor);
        if (op.type === 'color') {
          currentColor = adjustColor(op.value ?? currentColor, op);
          continue;
        }
        if (op.type === 'material') {
          currentMat = encodeInlineMaterial(op.value, op);
          continue;
        }

        const color = op.color || currentColor;
        const material = currentMat;
        const stepPaint = colorPainter(op.stepColor, {
          current: currentColor,
          seed: progSeed,
          palettes: progPalettes,
          kind: 'vertex',
          elemIdx: vertIdx,
          opIdx,
          key: 'stepColor',
          spread: (n) => spreadVertex(vertIdx, n),
        }, { perStep: true });
        const dir = directionVector(op.direction, vm.normal, program.vertical);
        const refDir = op.direction ? perpendicular(dir, vm.refDir) : vm.refDir;

        if (op.type === 'engrave') {
          const body = baseVertexTopo.map((v) => v.pos);
          branches.engrave([{ pos: vm.pos, dir, ref: refDir }], op, { body, sides: Math.max(3, vm.degree || 5), material, color });
          continue;
        }

        if (op.type === 'sphere') {
          const solid = buildSphereSolid(vm.pos, dir, {
            radius: op.radius ?? 0.045,
            segments: op.segments ?? 14,
            stretch: op.stretch ?? 1.0,
            outset: op.outset ?? 0,
            material,
            color,
          });
          if (solid) vertexSolids.push(solid);
          generatedAny = true;
        } else if (op.type === 'frame') {
          const { verts, ring } = buildVertexTangentRing(vm.pos, dir, refDir, {
            sides: op.sides ?? Math.max(3, vm.degree || 5),
            radius: op.radius ?? 0.12,
          });
          const thickness = Math.max(0.005, op.thickness ?? 0.06);
          const outset = op.outset ?? 0;
          const anchor = op.anchor ?? 'out';
          const ratio = clamp(op.ratio ?? 0.35, 0.05, 0.92);
          const holeScale = op.holeScale !== undefined ? clamp(op.holeScale, 0.05, 0.95) : 1 - ratio;
          const outerScale = op.scale ?? 1.0;
          const baseScale = op.baseScale ?? op.backScale ?? outerScale;
          const twistRad = ((op.twist ?? 0) * Math.PI) / 180;
          const solid = buildThickPiercedFace(verts, ring, {
            thickness,
            outset,
            anchor,
            outerScale,
            baseScale,
            rollRad: ((op.roll ?? 0) * Math.PI) / 180,
            holeScale,
            holeSides: op.holeSides,
            twistRad,
            steps: Math.max(1, Math.min(48, Math.round(op.steps ?? (Math.abs(twistRad) > 1e-6 ? 8 : 1)))),
            round: Math.max(0, Math.min(4, Math.round(op.round ?? 0))),
            roundSize: clamp(op.roundSize ?? 0.1, 0.02, 1.0),
            bevel: Math.max(0, op.bevel ?? 0),
            bevelSteps: Math.max(1, Math.min(24, Math.round(op.bevelSteps ?? 6))),
            holeTwistRad: ((op.holeTwist ?? 0) * Math.PI) / 180,
            material,
            color,
            innerColor: op.innerColor || color,
            innerMaterial: op.innerMaterial,
            sideColor: op.sideColor,
            sideMaterial: op.sideMaterial,
            stepPaint,
          });
          if (solid) {
            solid.smoothHint = (op.round ?? 0) >= 2 || (op.bevel ?? 0) > 0;
            vertexSolids.push(solid);
          }
          generatedAny = true;
        } else if (op.type === 'extrude' || op.type === 'twist') {
          const { verts, ring } = buildVertexTangentRing(vm.pos, dir, refDir, {
            sides: op.sides ?? Math.max(3, vm.degree || 5),
            radius: op.radius ?? 0.1,
            star: op.star,
          });
          const twist = op.twist ?? op.angle ?? 0;
          const made = (isStepped(op) ? buildSteppedExtrude : buildDetachedExtrude)(verts, ring, {
            height: op.height ?? 0.08,
            scale: op.scale ?? 0.85,
            baseScale: op.baseScale ?? 1.0,
            outset: op.outset ?? 0,
            anchor: op.anchor ?? 'out',
            rollRad: ((op.roll ?? 0) * Math.PI) / 180,
            twistRad: (twist * Math.PI) / 180,
            steps: Math.max(1, Math.min(48, Math.round(extrudeSteps(op, stepPaint)))),
            round: Math.max(0, Math.min(3, Math.round(op.round ?? 0))),
            roundSize: clamp(op.roundSize ?? 0.1, 0.02, 1.0),
            bevel: Math.max(0, op.bevel ?? 0),
            bevelSteps: Math.max(1, Math.min(16, Math.round(op.bevelSteps ?? 4))),
            material,
            color,
            stepPaint,
            fillet: Math.max(0, op.fillet ?? 0),
          });
          for (const solid of made ? [made].flat() : []) {
            solid.smoothHint = (op.round ?? 0) >= 2 || (op.bevel ?? 0) > 0;
            vertexSolids.push(solid);
          }
          generatedAny = true;
        } else if (op.type === 'pyramid' || op.type === 'stellate') {
          const { verts, ring } = buildVertexTangentRing(vm.pos, dir, refDir, {
            sides: op.sides ?? Math.max(3, vm.degree || 5),
            radius: op.radius ?? 0.09,
          });
          const solid = buildDetachedPyramid(verts, ring, {
            height: op.height ?? 0.16,
            baseScale: op.baseScale ?? 1.0,
            outset: op.outset ?? 0,
            anchor: op.anchor ?? 'out',
            rollRad: ((op.roll ?? 0) * Math.PI) / 180,
            twistRad: ((op.twist ?? 0) * Math.PI) / 180,
            steps: op.steps,
            round: Math.max(0, Math.min(3, Math.round(op.round ?? 0))),
            roundSize: clamp(op.roundSize ?? 0.1, 0.02, 1.0),
            bevel: 0,
            bevelSteps: 4,
            material,
            color,
            stepPaint,
          });
          if (solid) {
            solid.smoothHint = (op.round ?? 0) >= 2;
            vertexSolids.push(solid);
          }
          generatedAny = true;
        }
      }

      if (!generatedAny && !hadGeomOp && visibleOps.length > 0) {
        const solid = buildSphereSolid(vm.pos, vm.normal, {
          radius: 0.045,
          segments: 14,
          material: currentMat,
          color: currentColor,
        });
        if (solid) vertexSolids.push(solid);
      }

      branches.end();
      for (let k = vertStartIdx; k < vertexSolids.length; k++) {
        vertexSolids[k].ruleKey = vertRuleKey;
        homes.set(vertexSolids[k], vm);
      }
    }
  };

  if (baseRules.length > 0) {
    applyToVerts(baseVertexTopo, baseRules, baseEdges);
  }
  if (allRules.length > 0 && outFaces.length > 0) {
    const allVertTopo = extractVertexTopology(
      allVertices,
      outFaces.map((f) => f.indices)
    );
    applyToVerts(allVertTopo, allRules, extractEdgeTopology(allVertices, outFaces.map((f) => f.indices)).edges);
  }

  return vertexSolids;
}

const MORPH_LOOKS = 24;

/**
 * The types of faces, edges and vertices that the rules of a program can meet. A morph that is animated meets others on its
 * way: those of every moment are listed, each with its largest count.
 */
export function summarizeProgram(basePoly, program) {
  if (!program.morph) return summarizePolyhedron(program.dual ? computeDual(basePoly) : basePoly);
  const moving = isTimeNode(program.morph.amount);
  const all = new Map();
  for (let i = 0; i <= (moving ? MORPH_LOOKS : 0); i++) {
    const time = moving ? i / MORPH_LOOKS : program.time ?? 0;
    const poly = workingPolyhedron(basePoly, { base: program.base, dual: program.dual, morph: program.morph, time });
    const kinds = JSON.stringify([poly.faces.map((f) => f.length), poly.kinds]);
    if (!all.has(kinds)) all.set(kinds, summarizePolyhedron(poly));
  }
  const [first, ...others] = all.values();
  const out = { ...first, name: [first, ...others].find((s) => s.name.includes('→'))?.name ?? first.name };
  const same = { faceTypes: (x) => `${x.sides}`, edgeTypes: (x) => `${x.faceSides}|${x.lengthClass}`, vertexTypes: (x) => `${x.faceSides}` };
  for (const s of others) {
    for (const k of ['faceCount', 'edgeCount', 'vertexCount']) out[k] = Math.max(out[k], s[k]);
    for (const [k, id] of Object.entries(same)) {
      const types = new Map((out[k] ?? []).map((x) => [id(x), x]));
      for (const x of s[k] ?? []) if (!(types.get(id(x))?.count >= x.count)) types.set(id(x), x);
      out[k] = [...types.values()];
    }
  }
  return out;
}

/**
 * Determine which face, edge, and vertex rules in `program` actually match
 * the currently selected base polyhedron (`summary`). Unmatched ("dead") rules
 * are kept in the Hedra program so switching polyhedra restores them automatically.
 */
export function analyzeRuleActivity(program, summary) {
  const inactiveKeys = new Set();
  if (!program || !summary) return { inactiveKeys };

  const faceTypes = summary.faceTypes || [];
  const edgeTypes = summary.edgeTypes || [];
  const vertexTypes = summary.vertexTypes || [];

  // rules are judged on the types of elements only, not on their orientation
  const specificSides = new Set(
    (program.faceRules || []).filter((r) => r.sides !== '*' && !r.zone && !r.faces).map((r) => r.sides)
  );

  const faceKeys = faceRuleKeys(program.faceRules || []);
  // face(8) also covers the octagrams (8/3) that have no rule of their own
  const matches = (sides, ft) => ft.sides === sides || (parseInt(ft.sides, 10) === sides && !specificSides.has(ft.sides));
  (program.faceRules || []).forEach((r, idx) => {
    let active;
    if (r.faces) {
      // a numbered rule: one of its faces exists (its type is checked when the model is built)
      active = r.faces.some((n) => n <= (summary.faceCount || 0));
    } else if (r.sides === '*') {
      active = faceTypes.some((ft) => r.zone || (!specificSides.has(ft.sides) && !specificSides.has(parseInt(ft.sides, 10))));
    } else {
      active = faceTypes.some((ft) => matches(r.sides, ft));
    }
    if (!active) inactiveKeys.add(faceKeys[idx]);
  });

  (program.edgeRules || []).forEach((r, idx) => {
    const active =
      r.scope === 'all'
        ? (summary.edgeCount || 0) > 0
        : edgeTypes.some((et) => edgeMatchesRule(et, r));
    if (!active) inactiveKeys.add(`edge:${idx}`);
  });

  (program.vertexRules || []).forEach((r, idx) => {
    const active =
      r.scope === 'all'
        ? (summary.vertexCount || 0) > 0
        : vertexTypes.some((vt) => vertexMatchesRule(vt, r));
    if (!active) inactiveKeys.add(`vertex:${idx}`);
  });

  return { inactiveKeys };
}

/** A shape is shown as a rule of its own, with the colour and the material of the first rule using it. */
function shapeSample(program, shape, target) {
  const { kind, rule } = shapeUse(program, shape.name);
  const looks = (rule?.ops || []).filter((op) => op.type === 'color' || op.type === 'material');
  const ops = [...looks, ...shape.ops];
  if (kind === 'face') {
    return [
      { ...program, faceRules: [{ sides: '*', hidden: false, ops }] },
      { kind, ruleKey: 'face:*', sides: rule?.sides ?? '*' },
    ];
  }
  const key = kind === 'edge' ? 'edgeRules' : 'vertexRules';
  const any = { scope: 'base', faceSides: null, lengthClass: null, degree: null, specificity: 0 };
  return [{ ...program, [key]: [{ ...(rule || any), hidden: false, ops }] }, { ...target, shape: false, kind, ruleIdx: 0 }];
}

/**
 * Build an ultra-fast (< 1 ms) isolated representative sample of a single face, edge,
 * or vertex rule, oriented in a canonical local frame (+Y = outward normal, centered at origin),
 * along with faint ghost neighbor polygons for context in the design sub-view.
 */
export function buildRepresentativeSample(basePoly, program, target) {
  if (!basePoly || !program || !target) return null;
  if (target.shape) {
    const shape = findShape(target.ruleKey, program.shapes);
    return shape && buildRepresentativeSample(basePoly, ...shapeSample(program, shape, target));
  }
  const working = workingPolyhedron(basePoly, program);
  const verts = working.vertices;
  const faces = working.faces;
  if (!verts?.length || !faces?.length) return null;

  const edgeUnit = workingEdgeUnit(working);
  const vecLen = (v) => Math.hypot(v[0], v[1], v[2]);
  const vecNorm = (v) => {
    const l = vecLen(v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };

  const makeLocalizer = (origin, axisX, axisY, axisZ) => (p) => {
    const rx = p[0] - origin[0];
    const ry = p[1] - origin[1];
    const rz = p[2] - origin[2];
    return [
      rx * axisX[0] + ry * axisX[1] + rz * axisX[2],
      rx * axisY[0] + ry * axisY[1] + rz * axisY[2],
      rx * axisZ[0] + ry * axisZ[1] + rz * axisZ[2],
    ];
  };

  if (target.kind === 'face') {
    const wantSides = target.sides;
    const found = findFaceRule(target.ruleKey, program.faceRules);
    const rule = found || { sides: wantSides };
    const fits = (ok) => faces.findIndex((f, i) => ok(f, i) && zoneMatches(computePolygonNormal(verts, f), rule));
    let fIdx = rule.faces?.length && rule.faces[0] <= faces.length ? rule.faces[0] - 1 : -1;
    if (fIdx < 0) fIdx = fits((f, i) => wantSides === '*' || kindOfFace(working, i) === wantSides);
    if (fIdx < 0) fIdx = fits((f) => f.length === wantSides);
    if (fIdx < 0) fIdx = 0;
    const face = faces[fIdx];
    const center = computePolygonCentroid(verts, face);
    const axisY = computePolygonNormal(verts, face);
    const toV0 = sub(verts[face[0]], center);
    const proj = sub(toV0, scaleVec(axisY, dot(toV0, axisY)));
    const axisX = vecNorm(vecLen(proj) > 1e-6 ? proj : (Math.abs(axisY[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
    const axisZ = vecNorm(cross(axisX, axisY));
    const toLocal = makeLocalizer(center, axisX, axisY, axisZ);

    const localVerts = face.map((vi) => toLocal(verts[vi]));
    let faceRadius = 0;
    for (const lv of localVerts) {
      const r = Math.hypot(lv[0], lv[2]);
      if (r > faceRadius) faceRadius = r;
    }

    const miniPoly = {
      name: `Sample face(${wantSides})`,
      vertices: localVerts,
      faces: [localVerts.map((_, i) => i)],
    };
    const miniProgram = {
      ...program,
      edgeUnit,
      dual: false,
      morph: null,
      unfold: null,
      stand: null,
      scale: null,
      faceRules: rule.zone || rule.faces
        ? [{ sides: rule.sides, hidden: rule.hidden, ops: rule.ops }]
        : (program.faceRules || []).filter((r) => !r.zone && !r.faces && (!found || r === rule || !sameSelector(r, rule))), // this variant only
      hideBody: false,
      hideEdges: true,
      hideVertices: true,
      edgeRules: [],
      vertexRules: [],
    };
    // a lone face has no body to cut: its shapes become closed solids
    miniProgram.isolated = miniProgram.faceRules.some((r) => expandOps(r.ops, program, { seed: program.seed ?? 0 }).some((op) => op.type === 'begin'));
    const meshData = buildPolyhedronMesh(miniPoly, miniProgram);

    const faceSet = new Set(face);
    const ghostPolygons = [];
    for (let i = 0; i < faces.length; i++) {
      if (i === fIdx) continue;
      let shared = 0;
      for (const vi of faces[i]) {
        if (faceSet.has(vi)) shared++;
      }
      if (shared >= 2) {
        ghostPolygons.push(faces[i].map((vi) => toLocal(verts[vi])));
      }
    }

    return {
      kind: 'face',
      meshData,
      program: miniProgram,
      ghostPolygons,
      extent: faceRadius || 0.5,
      faceRadius: faceRadius || 0.5,
      lengths: { e: edgeUnit, a: faceApothem(verts, face) },
    };
  }

  if (target.kind === 'edge') {
    const rule = (program.edgeRules || [])[target.ruleIdx];
    if (!rule) return null;
    const edgeTopo = workingEdgeTopology(working);
    let edge = edgeTopo.edges.find((e) => selectMatchingEdgeRules(e, [rule]).length > 0);
    if (!edge) edge = edgeTopo.edges[0];
    if (!edge) return null;

    const va = verts[edge.a];
    const vb = verts[edge.b];
    const mid = scaleVec(add(va, vb), 0.5);
    const edgeVec = sub(vb, va);
    const edgeLength = vecLen(edgeVec) || 1;
    const axisX = scaleVec(edgeVec, 1 / edgeLength);
    const nRaw = sub(edge.normal, scaleVec(axisX, dot(edge.normal, axisX)));
    const axisY = vecNorm(vecLen(nRaw) > 1e-6 ? nRaw : [0, 1, 0]);
    const axisZ = vecNorm(cross(axisX, axisY));
    const toLocal = makeLocalizer(mid, axisX, axisY, axisZ);

    const localVerts = [toLocal(va), toLocal(vb)];
    const localEdge = {
      ...edge,
      a: 0,
      b: 1,
      normal: [0, 1, 0],
    };
    const singleRule = { ...rule, zone: undefined, hidden: false, scope: rule.scope === 'all' ? 'base' : rule.scope };
    const miniProgram = {
      ...program,
      edgeUnit,
      dual: false,
      morph: null,
      unfold: null,
      stand: null,
      scale: null,
      vertical: [axisX[1], axisY[1], axisZ[1]],
      hideBody: true,
      hideEdges: false,
      hideVertices: true,
      edgeRules: [singleRule],
      vertexRules: [],
    };
    const wideCuts = [];
    const edgeSolids = buildEdgeSolidsForProgram(miniProgram, localVerts, [localEdge], localVerts, [], wideCuts);
    shareWideCuts(wideCuts, edgeSolids);

    const ghostPolygons = [];
    for (const f of faces) {
      if (f.includes(edge.a) && f.includes(edge.b)) {
        ghostPolygons.push(f.map((vi) => toLocal(verts[vi])));
      }
    }

    return {
      kind: 'edge',
      meshData: {
        name: 'Sample edge',
        vertices: [],
        faces: [],
        solids: [],
        wideCutters: wideCuts.flatMap((w) => w.cutters),
        edgeSolids,
        vertexSolids: [],
        isOpen: false,
      },
      program: miniProgram,
      ghostPolygons,
      extent: edgeLength * 0.55,
      edgeLength,
      lengths: { e: edgeUnit },
    };
  }

  if (target.kind === 'vertex') {
    const rule = (program.vertexRules || [])[target.ruleIdx];
    if (!rule) return null;
    const vertTopo = extractVertexTopology(verts, faces, working.kinds);
    let vm = vertTopo.find((v) => selectMatchingVertexRules(v, [rule]).length > 0);
    if (!vm) vm = vertTopo[0];
    if (!vm) return null;

    const axisY = vecNorm(vm.normal);
    const refProj = sub(vm.refDir, scaleVec(axisY, dot(vm.refDir, axisY)));
    const axisX = vecNorm(vecLen(refProj) > 1e-6 ? refProj : (Math.abs(axisY[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
    const axisZ = vecNorm(cross(axisX, axisY));
    const toLocal = makeLocalizer(vm.pos, axisX, axisY, axisZ);

    const localVm = {
      ...vm,
      pos: [0, 0, 0],
      normal: [0, 1, 0],
      refDir: [1, 0, 0],
    };
    const singleRule = { ...rule, zone: undefined, hidden: false, scope: rule.scope === 'all' ? 'base' : rule.scope };
    const miniProgram = {
      ...program,
      edgeUnit,
      dual: false,
      morph: null,
      unfold: null,
      stand: null,
      scale: null,
      vertical: [axisX[1], axisY[1], axisZ[1]],
      hideBody: true,
      hideEdges: true,
      hideVertices: false,
      edgeRules: [],
      vertexRules: [singleRule],
    };
    const wideCuts = [];
    const vertexSolids = buildVertexSolidsForProgram(miniProgram, [localVm], [[0, 0, 0]], [], [], wideCuts);
    shareWideCuts(wideCuts, vertexSolids);

    const ghostPolygons = [];
    for (const f of faces) {
      if (f.includes(vm.index)) {
        ghostPolygons.push(f.map((vi) => toLocal(verts[vi])));
      }
    }

    return {
      kind: 'vertex',
      meshData: {
        name: 'Sample vertex',
        vertices: [],
        faces: [],
        solids: [],
        wideCutters: wideCuts.flatMap((w) => w.cutters),
        edgeSolids: [],
        vertexSolids,
        isOpen: false,
      },
      program: miniProgram,
      ghostPolygons,
      extent: 0.35,
      faceRadius: 0.2,
      lengths: { e: edgeUnit },
    };
  }

  return null;
}
