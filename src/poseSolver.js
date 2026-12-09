/**
 * Physical pose solver for Polyhedra Studio:
 * - "resting" (Posé): finds the most statically stable resting orientation using
 *   exact center of mass + 3D convex hull (works even on spiky / stellated polyhedra),
 *   plus optional watertight pedestal ("socle").
 * - "hanging" (Suspendu): aligns the center of mass vertically beneath the most salient
 *   attachment vertex, plus optional watertight hanging ring ("anneau").
 */

import * as THREE from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { triangulateFaces } from './polyEngine.js';

/**
 * Deterministic geometry signature of a Hedra program, ignoring color-only properties
 * (including `color(...)` ops in faceRules, `color`/`innerColor` params, and `smooth`).
 * Color changes keep the same signature so the calculated pose is preserved.
 */
export function computeGeometrySignature(program) {
  if (!program) return '';
  const stripColors = (val) => {
    if (Array.isArray(val)) {
      return val
        .filter((item) => !(item && typeof item === 'object' && (item.type === 'color' || item.type === 'material')))
        .map(stripColors);
    }
    if (val && typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (
          k === 'color' ||
          k === 'innerColor' ||
          k === 'smooth' ||
          k === 'stl' ||
          k === 'blender' ||
          k === 'camera' ||
          k === 'lights' ||
          k === 'socle' ||
          k === 'palettes' ||
          k === 'materials'
        ) continue;
        out[k] = stripColors(v);
      }
      return out;
    }
    return val;
  };
  return JSON.stringify(stripColors(program));
}

/**
 * Collect all visible solid meshes from meshData according to program visibility flags.
 */
function collectVisibleSolids(meshData, program) {
  const solids = [];
  if (!program.hideBody) {
    if (meshData.faces && meshData.faces.length > 0 && meshData.vertices?.length > 0) {
      solids.push({ vertices: meshData.vertices, faces: meshData.faces });
    }
    if (meshData.solids) {
      for (const s of meshData.solids) {
        if (s?.booleanOp === 'subtract') continue;
        if (s?.faces?.length > 0 && s.vertices?.length > 0) solids.push(s);
      }
    }
  }
  if (!program.hideEdges && meshData.edgeSolids) {
    for (const s of meshData.edgeSolids) {
      if (s?.faces?.length > 0 && s.vertices?.length > 0) solids.push(s);
    }
  }
  if (!program.hideVertices && meshData.vertexSolids) {
    for (const s of meshData.vertexSolids) {
      if (s?.faces?.length > 0 && s.vertices?.length > 0) solids.push(s);
    }
  }
  return solids;
}

/**
 * Compute center of mass (signed tetrahedra volume formula, with area-weighted fallback),
 * bounding sphere radius from origin, and deduplicated vertex list.
 */
function analyzeVisibleGeometry(meshData, program) {
  const solids = collectVisibleSolids(meshData, program);
  if (solids.length === 0) {
    throw new Error('Aucune géométrie visible pour calculer la pose.');
  }

  let totalV6 = 0;
  let vxSum = 0;
  let vySum = 0;
  let vzSum = 0;

  let totalArea = 0;
  let axSum = 0;
  let aySum = 0;
  let azSum = 0;

  let maxRadiusSq = 0;
  const uniqueMap = new Map();
  const uniquePoints = [];

  for (const solid of solids) {
    const verts = solid.vertices;
    for (let i = 0; i < verts.length; i++) {
      const p = verts[i];
      const rSq = p[0] * p[0] + p[1] * p[1] + p[2] * p[2];
      if (rSq > maxRadiusSq) maxRadiusSq = rSq;

      const key = `${Math.round(p[0] * 2000)},${Math.round(p[1] * 2000)},${Math.round(p[2] * 2000)}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, true);
        uniquePoints.push(new THREE.Vector3(p[0], p[1], p[2]));
      }
    }

    const tris = triangulateFaces(verts, solid.faces);
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      const a = verts[t.a];
      const b = verts[t.b];
      const c = verts[t.c];

      // Signed volume * 6 = a . (b x c)
      const bxcX = b[1] * c[2] - b[2] * c[1];
      const bxcY = b[2] * c[0] - b[0] * c[2];
      const bxcZ = b[0] * c[1] - b[1] * c[0];
      const v6 = a[0] * bxcX + a[1] * bxcY + a[2] * bxcZ;

      totalV6 += v6;
      vxSum += v6 * (a[0] + b[0] + c[0]) * 0.25;
      vySum += v6 * (a[1] + b[1] + c[1]) * 0.25;
      vzSum += v6 * (a[2] + b[2] + c[2]) * 0.25;

      // Area-weighted fallback for open/thin shells
      const abX = b[0] - a[0], abY = b[1] - a[1], abZ = b[2] - a[2];
      const acX = c[0] - a[0], acY = c[1] - a[1], acZ = c[2] - a[2];
      const crX = abY * acZ - abZ * acY;
      const crY = abZ * acX - abX * acZ;
      const crZ = abX * acY - abY * acX;
      const area2 = Math.hypot(crX, crY, crZ);
      if (area2 > 1e-12) {
        totalArea += area2;
        axSum += area2 * (a[0] + b[0] + c[0]) / 3;
        aySum += area2 * (a[1] + b[1] + c[1]) / 3;
        azSum += area2 * (a[2] + b[2] + c[2]) / 3;
      }
    }
  }

  let com;
  if (Math.abs(totalV6) > 1e-7) {
    com = new THREE.Vector3(vxSum / totalV6, vySum / totalV6, vzSum / totalV6);
  } else if (totalArea > 1e-9) {
    com = new THREE.Vector3(axSum / totalArea, aySum / totalArea, azSum / totalArea);
  } else {
    com = new THREE.Vector3(0, 0, 0);
  }

  return {
    com,
    maxRadius: Math.sqrt(maxRadiusSq) || 1,
    points: uniquePoints,
  };
}

/**
 * 2D Convex Hull (Andrew's monotone chain) returning CCW vertices.
 */
function convexHull2D(pts) {
  if (pts.length <= 2) return pts.slice();
  const sorted = pts.slice().sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-9) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-9) {
      upper.pop();
    }
    upper.push(p);
  }

  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/**
 * Signed minimum distance from point (px, py) to edges of a CCW 2D convex polygon.
 * Positive => strictly inside; negative => outside.
 */
function polygonStabilityMetrics(poly, px, py) {
  const n = poly.length;
  if (n < 3) return { minMargin: -Infinity, area: 0, maxR: 0 };

  let minMargin = Infinity;
  let area2 = 0;
  let maxR = 0;

  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    area2 += a.x * b.y - b.x * a.y;

    const r = Math.hypot(a.x - px, a.y - py);
    if (r > maxR) maxR = r;

    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const len = Math.hypot(ex, ey);
    if (len < 1e-9) continue;

    // Inward normal for CCW polygon: (-ey / len, ex / len)
    const dist = ((px - a.x) * -ey + (py - a.y) * ex) / len;
    if (dist < minMargin) minMargin = dist;
  }

  return {
    minMargin,
    area: Math.abs(area2) * 0.5,
    maxR,
  };
}

/**
 * Decimate point cloud only if huge, preserving extremal points in 162 directions
 * so the 3D convex hull stays accurate and fast.
 */
function prepareHullPoints(points, maxPoints = 4500) {
  if (points.length <= maxPoints) return points;

  const selected = new Set();
  // Dense golden-spiral directions to capture sharp spikes/tips on high-poly models
  const dirs = 512;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < dirs; i++) {
    const y = 1 - (i / (dirs - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const dx = Math.cos(theta) * radius;
    const dz = Math.sin(theta) * radius;

    let bestIdx = 0;
    let bestDot = -Infinity;
    for (let j = 0; j < points.length; j++) {
      const p = points[j];
      const d = p.x * dx + p.y * y + p.z * dz;
      if (d > bestDot) {
        bestDot = d;
        bestIdx = j;
      }
    }
    selected.add(bestIdx);
  }

  const stride = Math.max(1, Math.floor(points.length / Math.max(1, maxPoints - selected.size)));
  for (let i = 0; i < points.length && selected.size < maxPoints; i += stride) {
    selected.add(i);
  }

  const out = [];
  for (const idx of selected) out.push(points[idx]);
  return out;
}

/**
 * Compute resting ("Posé") pose: most statically stable support plane on the 3D convex hull.
 */
function solveRestingPose(analysis) {
  const { com, maxRadius, points } = analysis;
  const hullPts = prepareHullPoints(points);

  const hull = new ConvexHull();
  hull.setFromPoints(hullPts);

  // Exact outer-hull refinement: if decimation missed any extremal spike/tip that pokes outside
  // any hull face, add those exact farthest violating points and recompute (guarantees 100% exact support).
  if (hullPts.length < points.length) {
    const eps = maxRadius * 5e-4;
    for (let pass = 0; pass < 4; pass++) {
      const added = new Set();
      for (const face of hull.faces) {
        const n = face.normal;
        const d = n.dot(face.edge.vertex.point);
        let bestIdx = -1;
        let bestVal = d + eps;
        for (let j = 0; j < points.length; j++) {
          const p = points[j];
          const val = p.x * n.x + p.y * n.y + p.z * n.z;
          if (val > bestVal) {
            bestVal = val;
            bestIdx = j;
          }
        }
        if (bestIdx >= 0) added.add(bestIdx);
      }
      if (added.size === 0) break;
      for (const idx of added) hullPts.push(points[idx]);
      hull.setFromPoints(hullPts);
    }
  }

  // Merge coplanar hull faces into support polygons
  const planes = [];
  const normalCosTol = 0.9995; // ~1.8 deg
  const distTol = maxRadius * 2e-3;

  for (const face of hull.faces) {
    const n = face.normal.clone().normalize();
    const verts = [];
    let edge = face.edge;
    let guard = 0;
    do {
      verts.push(edge.vertex.point);
      edge = edge.next;
      guard++;
    } while (edge && edge !== face.edge && guard < 128);

    if (verts.length < 3) continue;
    const d = n.dot(verts[0]);

    let group = null;
    for (const p of planes) {
      if (p.unitNormal.dot(n) >= normalCosTol && Math.abs(p.d - d) <= distTol) {
        group = p;
        break;
      }
    }
    if (!group) {
      group = { unitNormal: n.clone(), normalSum: new THREE.Vector3(), d, verts: [], areaSum: 0 };
      planes.push(group);
    }
    const w = Math.max(face.area || 1e-4, 1e-4);
    group.normalSum.addScaledVector(n, w);
    group.areaSum += w;
    group.unitNormal.copy(group.normalSum).normalize();
    for (const v of verts) group.verts.push(v);
  }

  // Evaluate stability of each support plane
  const candidates = [];
  const upRefA = new THREE.Vector3(1, 0, 0);
  const upRefB = new THREE.Vector3(0, 0, 1);

  for (const p of planes) {
    const N = p.normalSum.clone().normalize();
    // Plane offset: farthest point along outward normal N
    let maxD = -Infinity;
    for (const v of p.verts) {
      const dv = N.dot(v);
      if (dv > maxD) maxD = dv;
    }

    // Orthonormal basis (U, V) on the support plane
    const ref = Math.abs(N.dot(upRefA)) < 0.9 ? upRefA : upRefB;
    const U = new THREE.Vector3().crossVectors(N, ref).normalize();
    const V = new THREE.Vector3().crossVectors(N, U).normalize();
    const origin = N.clone().multiplyScalar(maxD);

    // Project group vertices to 2D and compute convex support polygon
    const pts2D = p.verts.map((v) => {
      const rel = v.clone().sub(origin);
      return { x: rel.dot(U), y: rel.dot(V) };
    });
    const poly2D = convexHull2D(pts2D);
    if (poly2D.length < 3) continue;

    // Project CoM onto support plane
    const comRel = com.clone().sub(origin);
    const cx = comRel.dot(U);
    const cy = comRel.dot(V);
    const comHeight = maxD - N.dot(com); // height of CoM above resting plane (N points downward)

    const { minMargin, area, maxR } = polygonStabilityMetrics(poly2D, cx, cy);
    const stable = minMargin > -maxRadius * 1e-4 && comHeight > 0;

    // Score prefers wide stability margin relative to CoM height, larger footprint, and lower CoM
    const normMargin = minMargin / Math.max(comHeight, maxRadius * 0.08);
    const normArea = Math.sqrt(area) / maxRadius;
    const normHeight = comHeight / maxRadius;
    // Slight tie-breaker preferring faces already close to -Y for visual continuity
    const continuity = -N.y * 0.02;
    const score = normMargin * 2.2 + normArea * 0.65 - normHeight * 0.45 + continuity;

    candidates.push({
      normal: N,
      stable,
      minMargin,
      area,
      contactRadius: maxR,
      supportVerticesCount: poly2D.length,
      comHeight,
      score,
    });
  }

  if (candidates.length === 0) {
    throw new Error('Impossible de déterminer un plan de pose stable.');
  }

  const stableOnes = candidates.filter((c) => c.stable);
  const pool = stableOnes.length > 0 ? stableOnes : candidates;
  pool.sort((a, b) => b.score - a.score);
  const best = pool[0];

  // Align outward normal N -> (0, -1, 0)
  const down = new THREE.Vector3(0, -1, 0);
  const quat = new THREE.Quaternion();
  if (best.normal.dot(down) < -0.999999) {
    quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  } else {
    quat.setFromUnitVectors(best.normal, down);
  }

  // Compute exact rotated bounds & CoM
  const tmp = new THREE.Vector3();
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    tmp.copy(pt).applyQuaternion(quat);
    if (tmp.y < minY) minY = tmp.y;
    if (tmp.y > maxY) maxY = tmp.y;
  }

  const comRot = com.clone().applyQuaternion(quat);
  const position = new THREE.Vector3(-comRot.x, -minY, -comRot.z);
  const comPosed = comRot.clone().add(position);

  return {
    mode: 'resting',
    quaternion: quat,
    position,
    maxRadius,
    com: com.clone(),
    comPosed,
    boundsY: { min: 0, max: maxY - minY },
    contactRadius: best.contactRadius,
    supportVerticesCount: best.supportVerticesCount,
    stabilityMargin: best.minMargin,
    attachPointY: maxY - minY,
  };
}

/**
 * Compute hanging ("Suspendu") pose: pick the most salient outermost vertex P
 * and align vector (CoM -> P) straight up (+Y).
 */
function solveHangingPose(analysis) {
  const { com, maxRadius, points } = analysis;

  let maxDistSq = 0;
  for (const pt of points) {
    const dSq = pt.distanceToSquared(com);
    if (dSq > maxDistSq) maxDistSq = dSq;
  }
  const thresholdSq = maxDistSq * 0.99; // within ~0.5% of max distance

  // Among outermost tips, prefer the one already highest (+Y) for a natural deterministic pick
  let bestPt = points[0];
  let bestTieScore = -Infinity;
  for (const pt of points) {
    const dSq = pt.distanceToSquared(com);
    if (dSq >= thresholdSq) {
      const tie = pt.y + Math.sqrt(dSq) * 0.05;
      if (tie > bestTieScore) {
        bestTieScore = tie;
        bestPt = pt;
      }
    }
  }

  const dir = bestPt.clone().sub(com);
  if (dir.lengthSq() < 1e-10) {
    dir.set(0, 1, 0);
  } else {
    dir.normalize();
  }

  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion();
  if (dir.dot(up) < -0.999999) {
    quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  } else {
    quat.setFromUnitVectors(dir, up);
  }

  const comRot = com.clone().applyQuaternion(quat);
  const position = new THREE.Vector3(-comRot.x, -comRot.y, -comRot.z);

  const tmp = new THREE.Vector3();
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    tmp.copy(pt).applyQuaternion(quat).add(position);
    if (tmp.y < minY) minY = tmp.y;
    if (tmp.y > maxY) maxY = tmp.y;
  }

  const attachPosed = bestPt.clone().applyQuaternion(quat).add(position);

  return {
    mode: 'hanging',
    quaternion: quat,
    position,
    maxRadius,
    com: com.clone(),
    comPosed: new THREE.Vector3(0, 0, 0),
    boundsY: { min: minY, max: maxY },
    contactRadius: 0,
    supportVerticesCount: 1,
    stabilityMargin: 0,
    attachPointY: attachPosed.y,
  };
}

/**
 * Compute either 'resting' or 'hanging' pose.
 */
export function computePose(meshData, program, mode) {
  const t0 = performance.now();
  const analysis = analyzeVisibleGeometry(meshData, program);
  const pose = mode === 'hanging' ? solveHangingPose(analysis) : solveRestingPose(analysis);
  pose.computeMs = performance.now() - t0;
  return pose;
}

/**
 * Return the 4x4 transformation matrix (Three.js Y-up space) for a pose + optional vertical lift.
 */
export function getPoseMatrix4(poseData, polyLiftY = 0) {
  const mat = new THREE.Matrix4();
  const pos = poseData.position.clone();
  pos.y += polyLiftY;
  mat.compose(pos, poseData.quaternion, new THREE.Vector3(1, 1, 1));
  return mat;
}

/**
 * Build a watertight beveled circular pedestal ("socle") centered at X=0, Z=0,
 * resting flush on Y=0 with top at Y=height. Outward CCW winding for Manifold-3D.
 */
function buildSocleSolid(topRadius, height, segments = 48, color = '#334155', material = 'pose_socle') {
  const bevel = Math.min(height * 0.25, topRadius * 0.05);
  const rBottom = topRadius * 1.08;
  const rMid = topRadius * 1.03;
  const rTop = topRadius;

  const rings = [
    { r: rBottom, y: 0 },
    { r: rMid, y: height - bevel },
    { r: rTop, y: height },
  ];

  const vertices = [];
  const faces = [];

  for (const ring of rings) {
    for (let i = 0; i < segments; i++) {
      const theta = (2 * Math.PI * i) / segments;
      vertices.push([ring.r * Math.cos(theta), ring.y, ring.r * Math.sin(theta)]);
    }
  }

  const centerBottomIdx = vertices.length;
  vertices.push([0, 0, 0]);
  const centerTopIdx = vertices.length;
  vertices.push([0, height, 0]);

  const mat = material || 'pose_socle';

  // Side walls between consecutive rings (outward CCW)
  for (let r = 0; r < rings.length - 1; r++) {
    const baseA = r * segments;
    const baseB = (r + 1) * segments;
    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      const a0 = baseA + i;
      const a1 = baseA + next;
      const b0 = baseB + i;
      const b1 = baseB + next;
      faces.push({ indices: [a0, b0, b1], material: mat, color });
      faces.push({ indices: [a0, b1, a1], material: mat, color });
    }
  }

  // Bottom cap (normal -Y)
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    faces.push({ indices: [centerBottomIdx, i, next], material: mat, color });
  }

  // Top cap (normal +Y)
  const topBase = (rings.length - 1) * segments;
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    faces.push({ indices: [centerTopIdx, topBase + next, topBase + i], material: mat, color });
  }

  return { vertices, faces, smoothHint: false };
}

/**
 * Build a watertight vertical torus ring ("anneau") in the XY plane centered at (0, cy, 0).
 * Outward CCW winding for Manifold-3D.
 */
function buildRingSolid(centerY, majorR, minorR, majorSegs = 32, minorSegs = 16) {
  const vertices = [];
  const faces = [];

  for (let i = 0; i < majorSegs; i++) {
    const u = (2 * Math.PI * i) / majorSegs;
    const cosU = Math.cos(u);
    const sinU = Math.sin(u);
    for (let j = 0; j < minorSegs; j++) {
      const v = (2 * Math.PI * j) / minorSegs;
      const cosV = Math.cos(v);
      const sinV = Math.sin(v);
      const r = majorR + minorR * cosV;
      vertices.push([r * cosU, centerY + r * sinU, minorR * sinV]);
    }
  }

  const mat = 'pose_ring';
  const color = '#d4af37';

  for (let i = 0; i < majorSegs; i++) {
    const iNext = (i + 1) % majorSegs;
    for (let j = 0; j < minorSegs; j++) {
      const jNext = (j + 1) % minorSegs;
      const p00 = i * minorSegs + j;
      const p10 = iNext * minorSegs + j;
      const p11 = iNext * minorSegs + jNext;
      const p01 = i * minorSegs + jNext;
      faces.push({ indices: [p00, p10, p11], material: mat, color });
      faces.push({ indices: [p00, p11, p01], material: mat, color });
    }
  }

  return { vertices, faces, smoothHint: true };
}

/**
 * Build the optional pose accessory (socle or ring) and compute any vertical lift
 * needed for the polyhedron so the assembly sits flush at Y=0.
 */
export function buildPoseAccessory(poseData, { withSocle = false, withRing = false, socle = null } = {}) {
  if (!poseData) return { solid: null, polyLiftY: 0, ringTopY: 0 };

  const R = poseData.maxRadius || 1;

  if (poseData.mode === 'resting' && withSocle) {
    const topRadius =
      typeof socle?.diameter === 'number' && socle.diameter > 0
        ? (socle.diameter / 2) * R
        : Math.max(poseData.contactRadius + 0.16 * R, 0.45 * R);
    const height =
      typeof socle?.thickness === 'number' && socle.thickness > 0
        ? socle.thickness * R
        : 0.11 * R;
    const color = socle?.color || '#334155';
    const material = socle?.material || 'pose_socle';
    // Slight embed (~2.5% of radius, capped at 45% of socle thickness) so even sharp tips bond solidly
    const embed = Math.min(0.025 * R, height * 0.45);
    const solid = buildSocleSolid(topRadius, height, 48, color, material);
    return {
      solid,
      polyLiftY: height - embed,
      ringTopY: 0,
    };
  }

  if (poseData.mode === 'hanging' && withRing) {
    const majorR = 0.105 * R;
    const minorR = 0.028 * R;
    // Embed bottom of the ring cleanly into the attachment tip for watertight union
    const embed = minorR * 1.45;
    const centerY = poseData.attachPointY + majorR - embed;
    const solid = buildRingSolid(centerY, majorR, minorR, 32, 16);
    return {
      solid,
      polyLiftY: 0,
      ringTopY: centerY + majorR + minorR,
    };
  }

  return {
    solid: null,
    polyLiftY: 0,
    ringTopY: poseData.attachPointY || R,
  };
}
