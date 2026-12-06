/**
 * Topological polyhedron modeling engine.
 * Supports per-face-type chained operations (inset, extrude, twist, hollow, pyramid, open)
 * while maintaining clean outward-oriented manifold topology and material/group tags.
 */

import { computePolygonCentroid, computePolygonNormal } from './mccooey.js';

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
 * Compute the topological dual of a closed polyhedron.
 */
export function computeDual(poly) {
  const { vertices, faces } = poly;
  const dualVertices = faces.map((f) => computePolygonCentroid(vertices, f));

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
 * Inspect face types of a polyhedron (grouped by vertex count).
 */
export function summarizePolyhedron(poly) {
  const counts = new Map();
  for (const f of poly.faces) {
    counts.set(f.length, (counts.get(f.length) || 0) + 1);
  }
  const faceTypes = [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([sides, count]) => ({ sides, count }));

  return {
    name: poly.name,
    vertexCount: poly.vertices.length,
    edgeCount: extractUniqueEdges(poly.faces).length,
    faceCount: poly.faces.length,
    faceTypes,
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
export function buildPolyhedronMesh(basePoly, program) {
  let workingPoly = {
    name: basePoly.name,
    vertices: basePoly.vertices.map((v) => [...v]),
    faces: basePoly.faces.map((f) => [...f]),
  };

  if (program.dual) {
    workingPoly = computeDual(workingPoly);
  }

  const baseVertices = workingPoly.vertices.map((v) => [...v]);
  const baseEdges = extractUniqueEdges(workingPoly.faces);

  const vertices = workingPoly.vertices.map((v) => [...v]);
  const outFaces = [];
  const solids = [];
  let isOpen = false;

  const defaultColor = '#5b8def';

  for (const origFace of workingPoly.faces) {
    const sides = origFace.length;
    // Find all matching face rules (specific face(N) overrides or combines with face(*))
    const specificRules = program.faceRules.filter((r) => r.sides === sides);
    const wildcardRules = program.faceRules.filter((r) => r.sides === '*');
    const matchingRules = specificRules.length > 0 ? specificRules : wildcardRules;

    if (matchingRules.length === 0) {
      isOpen = true;
      continue;
    }

    // Chain all ops from matching rules on this face
    let currentRing = [...origFace];
    let closed = false;
    let currentColor = defaultColor;
    let currentMat = `face_${sides}`;

    const ops = matchingRules.flatMap((r) => r.ops);

    for (const op of ops) {
      if (op.type === 'color') {
        currentColor = op.value;
        continue;
      }
      if (op.type === 'material') {
        currentMat = op.value;
        continue;
      }
      if (closed) continue;

      if (op.type === 'inset') {
        const ratio = clamp(op.ratio ?? 0.25, 0.01, 0.98);
        const scale = 1 - ratio;
        currentRing = extrudeRing(vertices, outFaces, currentRing, {
          height: 0,
          scale,
          twist: 0,
          steps: 1,
          material: currentMat,
          color: op.color || currentColor,
        });
      } else if (op.type === 'extrude' || op.type === 'twist') {
        const height = op.height ?? (op.type === 'twist' ? 0.25 : 0.2);
        const scale = op.scale ?? 1.0;
        const twist = op.twist ?? op.angle ?? 0;
        const steps = Math.max(1, Math.min(64, Math.round(op.steps ?? (Math.abs(twist) > 0 ? 6 : 1))));
        currentRing = extrudeRing(vertices, outFaces, currentRing, {
          height,
          scale,
          twist,
          steps,
          material: currentMat,
          color: op.color || currentColor,
        });
      } else if (op.type === 'hollow') {
        const ratio = clamp(op.ratio ?? 0.25, 0.01, 0.95);
        const depth = Math.abs(op.depth ?? 0.18);
        const twist = op.twist ?? 0;
        const steps = Math.max(1, Math.min(32, Math.round(op.steps ?? (Math.abs(twist) > 0 ? 4 : 1))));
        // Step 1: inset rim
        currentRing = extrudeRing(vertices, outFaces, currentRing, {
          height: 0,
          scale: 1 - ratio,
          twist: 0,
          steps: 1,
          material: currentMat,
          color: op.color || currentColor,
        });
        // Step 2: recess inward
        currentRing = extrudeRing(vertices, outFaces, currentRing, {
          height: -depth,
          scale: op.scale ?? 0.92,
          twist,
          steps,
          material: `${currentMat}_inner`,
          color: op.innerColor || op.color || currentColor,
        });
      } else if (op.type === 'pyramid' || op.type === 'stellate') {
        const height = op.height ?? 0.35;
        const centroid = computePolygonCentroid(vertices, currentRing);
        const normal = computePolygonNormal(vertices, currentRing);
        const apexIdx = vertices.length;
        vertices.push(add(centroid, scaleVec(normal, height)));
        const n = currentRing.length;
        for (let i = 0; i < n; i++) {
          outFaces.push({
            indices: [currentRing[i], currentRing[(i + 1) % n], apexIdx],
            material: currentMat,
            color: op.color || currentColor,
          });
        }
        closed = true;
      } else if (op.type === 'frame') {
        const thickness = Math.max(0.005, op.thickness ?? 0.12);
        const outset = op.outset ?? thickness * 0.25;
        const ratio = clamp(op.ratio ?? 0.32, 0.05, 0.92);
        const holeScale = op.holeScale !== undefined ? clamp(op.holeScale, 0.05, 0.95) : 1 - ratio;
        const outerScale = op.scale ?? 1.0;
        const backScale = op.backScale ?? outerScale;
        const twistRad = ((op.twist ?? 0) * Math.PI) / 180;
        const steps = Math.max(1, Math.min(48, Math.round(op.steps ?? (Math.abs(twistRad) > 1e-6 ? 8 : 1))));
        const round = Math.max(0, Math.min(4, Math.round(op.round ?? 0)));
        const bevel = Math.max(0, op.bevel ?? 0);
        const bevelSteps = Math.max(1, Math.min(24, Math.round(op.bevelSteps ?? 6)));
        const holeTwistRad = ((op.holeTwist ?? 0) * Math.PI) / 180;
        const solid = buildThickPiercedFace(vertices, currentRing, {
          thickness,
          outset,
          outerScale,
          backScale,
          holeScale,
          holeSides: op.holeSides,
          twistRad,
          steps,
          round,
          bevel,
          bevelSteps,
          holeTwistRad,
          material: currentMat,
          color: op.color || currentColor,
          innerColor: op.innerColor || op.color || currentColor,
        });
        solids.push(solid);
        closed = true;
        isOpen = true;
      } else if (op.type === 'open' || op.type === 'delete') {
        closed = true;
        isOpen = true;
      }
    }

    if (!closed && currentRing.length >= 3) {
      outFaces.push({
        indices: currentRing,
        material: `${currentMat}_cap`,
        color: currentColor,
      });
    }
  }

  const allEdges = extractUniqueEdges(outFaces.map((f) => f.indices));

  return {
    name: workingPoly.name,
    vertices,
    faces: outFaces,
    solids,
    baseVertices,
    baseEdges,
    allEdges,
    isOpen,
  };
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
 * Build a self-contained closed watertight toroidal slab (thick face pierced
 * by a smaller copy of itself, or by a regular polygon with `holeSides` sides),
 * with optional smooth helical `twist` over `steps` rings, `round` Chaikin corner
 * softening, and `backScale -> outerScale` flare.
 */
function buildThickPiercedFace(
  globalVertices,
  ring,
  {
    thickness,
    outset,
    outerScale,
    backScale = outerScale,
    holeScale,
    holeSides,
    twistRad = 0,
    steps = 1,
    round = 0,
    bevel = 0,
    bevelSteps = 3,
    holeTwistRad = 0,
    material,
    color,
    innerColor,
  }
) {
  const centroid = computePolygonCentroid(globalVertices, ring);
  const normal = computePolygonNormal(globalVertices, ring);
  let baseOffsets = ring.map((idx) => sub(globalVertices[idx], centroid));
  if (round > 0) {
    baseOffsets = chaikinSubdivide(baseOffsets, round);
  }
  const n = baseOffsets.length;

  let avgR = 0;
  for (const off of baseOffsets) avgR += Math.hypot(off[0], off[1], off[2]);
  avgR = avgR / n || 1;

  const zBack = outset - thickness;
  const zFront = outset;

  const useCustomHole = holeSides !== undefined && holeSides >= 3;
  const m = useCustomHole ? holeSides : n;

  // Tangent orthonormal basis (U, W) in the face plane
  const b0Proj = sub(baseOffsets[0], scaleVec(normal, dot(baseOffsets[0], normal)));
  const b0Len = Math.hypot(b0Proj[0], b0Proj[1], b0Proj[2]) || 1;
  const U = scaleVec(b0Proj, 1 / b0Len);
  const W = cross(normal, U);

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

  // Build vertical profile samples { z, inset } with optional rounded/elliptical bevel.
  // rZ is limited by half-thickness; rX can grow wider (up to maxRadialBevel) so
  // increasing `bevel` on a thin petal visibly widens and softens the profile!
  const minScale = Math.min(backScale, outerScale);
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
    const sOutBase = backScale + (outerScale - backScale) * t;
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

  // Outer side walls (step by step from back to front)
  for (let k = 0; k < ringCount - 1; k++) {
    const prev = outerRings[k];
    const curr = outerRings[k + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      localFaces.push({ indices: [prev[i], prev[j], curr[j], curr[i]], material, color });
    }
  }

  const innerMat = innerColor === color ? material : `${material}_inner`;

  // Inner hole walls (step by step from front to back)
  for (let k = 0; k < ringCount - 1; k++) {
    const prev = innerRings[k];
    const curr = innerRings[k + 1];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      localFaces.push({ indices: [curr[i], curr[j], prev[j], prev[i]], material: innerMat, color: innerColor });
    }
  }

  if (!useCustomHole) {
    // 1-to-1 quads for front & back rims (same material so smooth shading welds across bevel seams!)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      localFaces.push({ indices: [OF[i], OF[j], IF[j], IF[i]], material, color });
      localFaces.push({ indices: [IB[i], IB[j], OB[j], OB[i]], material, color });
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
        localFaces.push({ indices: [OF[i0], OF[i1], IFrot[j0]], material, color });
        localFaces.push({ indices: [OB[i0], IBrot[j0], OB[i1]], material, color });
        i++;
      } else {
        const i0 = i % n;
        const j0 = j % m;
        const j1 = (j + 1) % m;
        localFaces.push({ indices: [OF[i0], IFrot[j1], IFrot[j0]], material, color });
        localFaces.push({ indices: [OB[i0], IBrot[j0], IBrot[j1]], material, color });
        j++;
      }
    }
  }

  return { vertices: localVerts, faces: localFaces };
}

function extrudeRing(vertices, outFaces, ring, { height, scale, twist, steps, material, color }) {
  const centroid = computePolygonCentroid(vertices, ring);
  const normal = computePolygonNormal(vertices, ring);
  const n = ring.length;
  const baseOffsets = ring.map((idx) => sub(vertices[idx], centroid));

  let prevRing = ring;

  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    const h = height * t;
    const s = 1 + (scale - 1) * t;
    const angleRad = ((twist * Math.PI) / 180) * t;
    const centerAtStep = add(centroid, scaleVec(normal, h));

    const nextRing = [];
    for (let i = 0; i < n; i++) {
      const rotated = rotateAroundAxis(baseOffsets[i], normal, angleRad);
      const pos = add(centerAtStep, scaleVec(rotated, s));
      const newIdx = vertices.length;
      vertices.push(pos);
      nextRing.push(newIdx);
    }

    for (let i = 0; i < n; i++) {
      const iNext = (i + 1) % n;
      outFaces.push({
        indices: [prevRing[i], prevRing[iNext], nextRing[iNext], nextRing[i]],
        material,
        color,
      });
    }

    prevRing = nextRing;
  }

  return prevRing;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Triangulate polygon faces cleanly (fan for convex/planar, shorter-diagonal for quads).
 */
export function triangulateFaces(vertices, faces) {
  const triangles = [];
  for (const face of faces) {
    const idx = face.indices;
    if (idx.length === 3) {
      triangles.push({ a: idx[0], b: idx[1], c: idx[2], material: face.material, color: face.color });
    } else if (idx.length === 4) {
      // Split along shorter diagonal for cleaner twisted quads
      const d02 = distSq(vertices[idx[0]], vertices[idx[2]]);
      const d13 = distSq(vertices[idx[1]], vertices[idx[3]]);
      if (d02 <= d13) {
        triangles.push({ a: idx[0], b: idx[1], c: idx[2], material: face.material, color: face.color });
        triangles.push({ a: idx[0], b: idx[2], c: idx[3], material: face.material, color: face.color });
      } else {
        triangles.push({ a: idx[1], b: idx[2], c: idx[3], material: face.material, color: face.color });
        triangles.push({ a: idx[1], b: idx[3], c: idx[0], material: face.material, color: face.color });
      }
    } else if (idx.length > 4) {
      // Centroid fan or ear fan — vertex-0 fan is exact for convex polygons and preserves watertightness without new vertices!
      for (let i = 1; i < idx.length - 1; i++) {
        triangles.push({ a: idx[0], b: idx[i], c: idx[i + 1], material: face.material, color: face.color });
      }
    }
  }
  return triangles;
}

function distSq(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}
