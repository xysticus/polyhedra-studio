/**
 * 2D Vector Motif Generator & SVG Importer for face engraving (`engrave(...)`).
 * Produces normalized 2D shapes (outer CCW contours + optional CW holes) adapted to
 * the face polygon order N, and extrudes watertight 3D solids in any face's (U, W, N) frame.
 */

import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

const SVG_STORAGE_KEY = 'polyhedra_studio_svg_motifs_v1';

// In-memory + localStorage registry of user-imported SVG motifs: name -> [{ outer, holes }]
const customSvgMotifs = new Map();

function loadStoredSvgMotifs() {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(SVG_STORAGE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    for (const [k, v] of Object.entries(obj || {})) {
      if (Array.isArray(v) && v.length > 0) customSvgMotifs.set(k, v);
    }
  } catch { /* ignore */ }
}

function saveStoredSvgMotifs() {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SVG_STORAGE_KEY, JSON.stringify(Object.fromEntries(customSvgMotifs.entries())));
  } catch { /* ignore */ }
}

loadStoredSvgMotifs();

export function listCustomSvgMotifs() {
  return [...customSvgMotifs.keys()].sort();
}

export function registerCustomSvgMotif(name, svgText) {
  const safeName = String(name || 'custom')
    .replace(/\.svg$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'svg_motif';
  const shapes = parseSVGToNormalizedShapes(svgText);
  if (!shapes.length) {
    throw new Error('Aucun contour vectoriel exploitable trouvé dans ce fichier SVG.');
  }
  customSvgMotifs.set(safeName, shapes);
  saveStoredSvgMotifs();
  return safeName;
}

function signedArea2D(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

function ensureWinding(pts, ccw = true) {
  const area = signedArea2D(pts);
  if ((ccw && area < 0) || (!ccw && area > 0)) {
    return pts.slice().reverse();
  }
  return pts;
}

function dedupRing(pts, eps = 1e-5) {
  const out = [];
  for (const p of pts) {
    if (out.length === 0) {
      out.push(p);
    } else {
      const prev = out[out.length - 1];
      if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) > eps) {
        out.push(p);
      }
    }
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= eps) {
      out.pop();
    }
  }
  return out;
}

/**
 * Parse an SVG string via Three.js SVGLoader into normalized 2D shapes [{ outer, holes }]
 * centered at (0,0) with max radius ~0.92.
 */
export function parseSVGToNormalizedShapes(svgText) {
  const loader = new SVGLoader();
  const data = loader.parse(svgText);
  const rawShapes = [];

  for (const path of data.paths || []) {
    const threeShapes = SVGLoader.createShapes(path);
    for (const sh of threeShapes) {
      const outerPts = dedupRing(sh.getPoints(14).map((v) => [v.x, -v.y]));
      if (outerPts.length < 3 || Math.abs(signedArea2D(outerPts)) < 1e-6) continue;
      const holes = [];
      for (const h of sh.holes || []) {
        const hPts = dedupRing(h.getPoints(12).map((v) => [v.x, -v.y]));
        if (hPts.length >= 3 && Math.abs(signedArea2D(hPts)) > 1e-6) {
          holes.push(ensureWinding(hPts, false));
        }
      }
      rawShapes.push({ outer: ensureWinding(outerPts, true), holes });
    }
  }

  if (rawShapes.length === 0) return [];

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of rawShapes) {
    for (const [x, y] of s.outer) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  let maxR = 1e-5;
  for (const s of rawShapes) {
    for (const [x, y] of s.outer) {
      const r = Math.hypot(x - cx, y - cy);
      if (r > maxR) maxR = r;
    }
  }
  const scale = 0.92 / maxR;
  const normPt = ([x, y]) => [
    Math.round((x - cx) * scale * 1e5) / 1e5,
    Math.round((y - cy) * scale * 1e5) / 1e5,
  ];

  return rawShapes.map((s) => ({
    outer: ensureWinding(s.outer.map(normPt), true),
    holes: s.holes.map((h) => ensureWinding(h.map(normPt), false)),
  }));
}

function makeCircle(r, segs = 28, ccw = true) {
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const a = (2 * Math.PI * i) / segs;
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return ensureWinding(pts, ccw);
}

function makeRegularPoly(n, r, rot = 0, ccw = true) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (2 * Math.PI * i) / n;
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return ensureWinding(pts, ccw);
}

/**
 * Generate normalized 2D shapes [{ outer, holes }] for a procedural motif adapted to faceSides N,
 * or look up a user-imported custom SVG motif (`svg:<name>`).
 */
export function getMotifShapes2D(motifName = 'rosette', faceSides = 5) {
  const n = Math.max(3, Math.min(16, Math.round(faceSides || 5)));
  const raw = String(motifName || 'rosette').trim();

  if (raw.startsWith('svg:')) {
    const customKey = raw.slice(4);
    if (customSvgMotifs.has(customKey)) return customSvgMotifs.get(customKey);
  }
  if (customSvgMotifs.has(raw)) {
    return customSvgMotifs.get(raw);
  }

  const key = raw.toLowerCase();

  if (key === 'star') {
    const pts = [];
    const innerR = 0.42;
    const outerR = 0.95;
    for (let i = 0; i < n * 2; i++) {
      const a = (Math.PI * i) / n;
      const r = i % 2 === 0 ? outerR : innerR;
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return [{ outer: ensureWinding(pts, true), holes: [] }];
  }

  if (key === 'sun') {
    const rays = n * 2;
    const pts = [];
    for (let i = 0; i < rays * 2; i++) {
      const a = (Math.PI * i) / rays;
      const r = i % 2 === 0 ? 0.96 : 0.56;
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return [{ outer: ensureWinding(pts, true), holes: [makeCircle(0.32, 24, false)] }];
  }

  if (key === 'rings') {
    return [
      { outer: makeRegularPoly(n, 0.92, 0, true), holes: [makeRegularPoly(n, 0.72, 0, false)] },
      { outer: makeRegularPoly(n, 0.52, Math.PI / n, true), holes: [makeCircle(0.28, 20, false)] },
    ];
  }

  if (key === 'spiral') {
    const shapes = [];
    const steps = 10;
    const armHalfWidth = Math.min(0.075, 0.28 * Math.sin(Math.PI / n));
    for (let k = 0; k < n; k++) {
      const baseAngle = (2 * Math.PI * k) / n;
      const left = [];
      const right = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const r = 0.25 + t * 0.67;
        const ang = baseAngle + t * 1.1;
        const w = armHalfWidth * (1 - 0.45 * t);
        const cx = r * Math.cos(ang);
        const cy = r * Math.sin(ang);
        const nx = -Math.sin(ang);
        const ny = Math.cos(ang);
        left.push([cx + nx * w, cy + ny * w]);
        right.push([cx - nx * w, cy - ny * w]);
      }
      const poly = dedupRing([...left, ...right.reverse()]);
      if (poly.length >= 3) shapes.push({ outer: ensureWinding(poly, true), holes: [] });
    }
    shapes.push({ outer: makeCircle(0.17, 20, true), holes: [] });
    return shapes;
  }

  if (key === 'flower') {
    const shapes = [];
    const segs = 12;
    const maxPetalW = Math.min(0.2, 0.44 * Math.sin(Math.PI / n));
    for (let k = 0; k < n; k++) {
      const baseAngle = (2 * Math.PI * k) / n;
      const cosA = Math.cos(baseAngle);
      const sinA = Math.sin(baseAngle);
      const pts = [];
      for (let i = 0; i < segs; i++) {
        const t = (2 * Math.PI * i) / segs;
        const lx = 0.57 + 0.34 * Math.cos(t);
        const ly = maxPetalW * Math.sin(t) * Math.sin(t * 0.5 + 0.6);
        pts.push([lx * cosA - ly * sinA, lx * sinA + ly * cosA]);
      }
      shapes.push({ outer: ensureWinding(dedupRing(pts), true), holes: [] });
    }
    shapes.push({ outer: makeCircle(0.16, 18, true), holes: [] });
    return shapes;
  }

  // Default: 'rosette' — smooth n-petal rose curve with central eyelet
  const segs = Math.max(48, n * 12);
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const a = (2 * Math.PI * i) / segs;
    const r = 0.6 + 0.34 * Math.cos(n * a);
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return [{ outer: ensureWinding(pts, true), holes: [makeCircle(0.24, 24, false)] }];
}

/**
 * Extrude 2D vector motif shapes into watertight 3D solids placed on a polyhedron face.
 * Returns an array of solids `{ vertices, faces, smoothHint: false, booleanOp: 'union'|'subtract' }`.
 */
export function buildEngraveSolidsOnFace(faceVerts, ring, op, defaultColor, defaultMaterial) {
  if (!ring || ring.length < 3) return [];

  // Face centroid & normal
  const n = ring.length;
  let cx = 0, cy = 0, cz = 0;
  for (const vi of ring) {
    cx += faceVerts[vi][0];
    cy += faceVerts[vi][1];
    cz += faceVerts[vi][2];
  }
  cx /= n; cy /= n; cz /= n;

  // Newell normal
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < n; i++) {
    const a = faceVerts[ring[i]];
    const b = faceVerts[ring[(i + 1) % n]];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const nLen = Math.hypot(nx, ny, nz) || 1;
  nx /= nLen; ny /= nLen; nz /= nLen;

  // Orthonormal tangent basis (U, W, N) with U pointing toward ring[0]
  const v0 = faceVerts[ring[0]];
  let ux = v0[0] - cx, uy = v0[1] - cy, uz = v0[2] - cz;
  const uDotN = ux * nx + uy * ny + uz * nz;
  ux -= nx * uDotN; uy -= ny * uDotN; uz -= nz * uDotN;
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen; uy /= uLen; uz /= uLen;

  // W = N x U (so U x W = N, right-handed!)
  const wx = ny * uz - nz * uy;
  const wy = nz * ux - nx * uz;
  const wz = nx * uy - ny * ux;

  // Compute face inradius (distance from centroid to closest edge)
  let inRadius = Infinity;
  for (let i = 0; i < n; i++) {
    const a = faceVerts[ring[i]];
    const b = faceVerts[ring[(i + 1) % n]];
    const mx = (a[0] + b[0]) * 0.5 - cx;
    const my = (a[1] + b[1]) * 0.5 - cy;
    const mz = (a[2] + b[2]) * 0.5 - cz;
    const d = Math.hypot(mx, my, mz);
    if (d < inRadius) inRadius = d;
  }
  if (!Number.isFinite(inRadius) || inRadius < 1e-5) inRadius = 0.25;

  const motif = op.motif || 'rosette';
  const mode = op.mode === 'carve' ? 'carve' : 'relief';
  const depth = Math.max(0.004, Math.abs(op.depth ?? 0.03));
  const scale = Math.max(0.1, Math.min(1.1, op.scale ?? 0.72));
  const rotRad = ((op.rotate ?? 0) * Math.PI) / 180;
  const outset = op.outset ?? 0;
  const color = op.color || (mode === 'carve' ? '#1e293b' : defaultColor);
  const material = `${defaultMaterial}_engrave`;

  const shapes2D = getMotifShapes2D(motif, n);
  if (!shapes2D.length) return [];

  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const rScale = inRadius * scale;

  const toWorld = (x2, y2, z) => {
    const rx = (x2 * cosR - y2 * sinR) * rScale;
    const ry = (x2 * sinR + y2 * cosR) * rScale;
    return [
      cx + ux * rx + wx * ry + nx * z,
      cy + uy * rx + wy * ry + ny * z,
      cz + uz * rx + wz * ry + nz * z,
    ];
  };

  // Watertight z-range:
  // - relief: embeds slightly below face (-0.006) up to +depth
  // - carve: cuts from -depth inside the face up to +0.006 proud for clean Manifold difference
  const zBot = mode === 'carve' ? outset - depth : outset - 0.006;
  const zTop = mode === 'carve' ? outset + 0.006 : outset + depth;
  const booleanOp = mode === 'carve' ? 'subtract' : 'union';

  const solids = [];

  for (const sh of shapes2D) {
    const outer = sh.outer;
    const holes = sh.holes || [];
    if (outer.length < 3) continue;

    const contourV2 = outer.map(([x, y]) => new THREE.Vector2(x, y));
    const holesV2 = holes.map((h) => h.map(([x, y]) => new THREE.Vector2(x, y)));
    const tris = THREE.ShapeUtils.triangulateShape(contourV2, holesV2);
    if (!tris.length) continue;

    // Flat vertex list matching ShapeUtils indexing: outer followed by each hole
    const all2D = [...outer];
    const loops = [{ start: 0, len: outer.length }];
    for (const h of holes) {
      loops.push({ start: all2D.length, len: h.length });
      for (const p of h) all2D.push(p);
    }

    const total2D = all2D.length;
    const verts3D = [];
    // Bottom ring [0 .. total2D-1]
    for (const [x, y] of all2D) verts3D.push(toWorld(x, y, zBot));
    // Top ring [total2D .. 2*total2D-1]
    for (const [x, y] of all2D) verts3D.push(toWorld(x, y, zTop));

    const faces3D = [];

    // Top cap (+N, CCW) & Bottom cap (-N, reversed)
    for (const [a, b, c] of tris) {
      faces3D.push({ indices: [total2D + a, total2D + b, total2D + c], material, color });
      faces3D.push({ indices: [a, c, b], material, color });
    }

    // Side walls for outer (CCW) and holes (CW)
    for (const loop of loops) {
      for (let i = 0; i < loop.len; i++) {
        const curr = loop.start + i;
        const next = loop.start + ((i + 1) % loop.len);
        faces3D.push({ indices: [curr, next, total2D + next], material, color });
        faces3D.push({ indices: [curr, total2D + next, total2D + curr], material, color });
      }
    }

    solids.push({
      vertices: verts3D,
      faces: faces3D,
      smoothHint: false,
      booleanOp,
    });
  }

  return solids;
}

function pointInPoly2D(pt, poly) {
  let inside = false;
  const x = pt[0], y = pt[1];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToPolyEdges2D(pt, poly) {
  let minD = Infinity;
  const px = pt[0], py = pt[1];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    let t = l2 > 1e-12 ? ((px - a[0]) * dx + (py - a[1]) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Directly carve a watertight 3D recessed cavity into the active face cap of `vertices` / `outFaces`.
 * Produces real-time 3D cavities in Three.js, GLB/OBJ, and watertight STL without boolean overhead.
 * Returns `true` if successfully carved directly into the face cap, or `false` to fall back
 * to a boolean subtractive cutter solid (e.g. when outset != 0 or motif overflows the face).
 */
export function tryCarveMotifIntoFaceCap(vertices, outFaces, ring, op, faceColor, faceMaterial) {
  if (!ring || ring.length < 3) return false;
  if (Math.abs(op.outset ?? 0) > 1e-5) return false;

  const n = ring.length;
  let cx = 0, cy = 0, cz = 0;
  for (const vi of ring) {
    cx += vertices[vi][0];
    cy += vertices[vi][1];
    cz += vertices[vi][2];
  }
  cx /= n; cy /= n; cz /= n;

  // Newell normal
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < n; i++) {
    const a = vertices[ring[i]];
    const b = vertices[ring[(i + 1) % n]];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const nLen = Math.hypot(nx, ny, nz) || 1;
  nx /= nLen; ny /= nLen; nz /= nLen;

  // Tangent basis (U, W, N)
  const v0 = vertices[ring[0]];
  let ux = v0[0] - cx, uy = v0[1] - cy, uz = v0[2] - cz;
  const uDotN = ux * nx + uy * ny + uz * nz;
  ux -= nx * uDotN; uy -= ny * uDotN; uz -= nz * uDotN;
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen; uy /= uLen; uz /= uLen;
  const wx = ny * uz - nz * uy;
  const wy = nz * ux - nx * uz;
  const wz = nx * uy - ny * ux;

  // Project face ring into 2D (U, W)
  const faceOuter2D = ring.map((vi) => {
    const dx = vertices[vi][0] - cx;
    const dy = vertices[vi][1] - cy;
    const dz = vertices[vi][2] - cz;
    return [dx * ux + dy * uy + dz * uz, dx * wx + dy * wy + dz * wz];
  });
  if (signedArea2D(faceOuter2D) <= 1e-7) return false;

  // Inradius
  let inRadius = Infinity;
  for (let i = 0; i < n; i++) {
    const a = faceOuter2D[i];
    const b = faceOuter2D[(i + 1) % n];
    const d = Math.hypot((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5);
    if (d < inRadius) inRadius = d;
  }
  if (!Number.isFinite(inRadius) || inRadius < 1e-5) return false;

  const motif = op.motif || 'rosette';
  const depth = Math.max(0.004, Math.abs(op.depth ?? 0.03));
  const scale = Math.max(0.1, Math.min(1.1, op.scale ?? 0.72));
  const rotRad = ((op.rotate ?? 0) * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const rScale = inRadius * scale;

  const rawShapes = getMotifShapes2D(motif, n);
  if (!rawShapes.length) return false;

  const xform2D = ([x, y]) => [
    (x * cosR - y * sinR) * rScale,
    (x * sinR + y * cosR) * rScale,
  ];

  // Transform all motif shapes into face 2D coordinates and verify strict containment inside faceOuter2D
  const shapes = rawShapes.map((sh) => ({
    outer: ensureWinding(sh.outer.map(xform2D), true),
    holes: (sh.holes || []).map((h) => ensureWinding(h.map(xform2D), false)),
  }));

  for (const sh of shapes) {
    if (sh.outer.length < 3) return false;
    for (const pt of sh.outer) {
      if (!pointInPoly2D(pt, faceOuter2D) || distToPolyEdges2D(pt, faceOuter2D) < 1e-3) {
        return false;
      }
    }
  }

  const toWorld = (x2, y2, z) => [
    cx + ux * x2 + wx * y2 + nx * z,
    cy + uy * x2 + wy * y2 + ny * z,
    cz + uz * x2 + wz * y2 + nz * z,
  ];

  // Build vertex index pools for each carved shape (shared between cap, walls, and floor!)
  const shapePools = shapes.map((sh) => {
    const outerTop = sh.outer.map(([x, y]) => {
      const idx = vertices.length;
      vertices.push(toWorld(x, y, 0));
      return idx;
    });
    const outerBot = sh.outer.map(([x, y]) => {
      const idx = vertices.length;
      vertices.push(toWorld(x, y, -depth));
      return idx;
    });
    const holesTop = sh.holes.map((h) =>
      h.map(([x, y]) => {
        const idx = vertices.length;
        vertices.push(toWorld(x, y, 0));
        return idx;
      })
    );
    const holesBot = sh.holes.map((h) =>
      h.map(([x, y]) => {
        const idx = vertices.length;
        vertices.push(toWorld(x, y, -depth));
        return idx;
      })
    );
    return { sh, outerTop, outerBot, holesTop, holesBot };
  });

  // Collect all surface regions at z = 0:
  // - Region 0: the main face polygon (CCW, vertex indices = ring)
  // - Regions 1..K: each island inside a motif hole (reversed to CCW!)
  const surfaceRegions = [
    { pts2D: faceOuter2D, vIndices: [...ring], area: Math.abs(signedArea2D(faceOuter2D)) },
  ];
  for (const sp of shapePools) {
    for (let hi = 0; hi < sp.sh.holes.length; hi++) {
      const hPtsCCW = sp.sh.holes[hi].slice().reverse();
      const hIdxCCW = sp.holesTop[hi].slice().reverse();
      surfaceRegions.push({
        pts2D: hPtsCCW,
        vIndices: hIdxCCW,
        area: Math.abs(signedArea2D(hPtsCCW)),
      });
    }
  }

  // Assign each carved shape's outer boundary as a hole of the SMALLEST surface region containing it
  const regionHoles = surfaceRegions.map(() => []);
  for (const sp of shapePools) {
    const probe = sp.sh.outer[0];
    let bestRegIdx = 0;
    let bestArea = Infinity;
    for (let ri = 0; ri < surfaceRegions.length; ri++) {
      const reg = surfaceRegions[ri];
      if (reg.area < bestArea && pointInPoly2D(probe, reg.pts2D)) {
        bestArea = reg.area;
        bestRegIdx = ri;
      }
    }
    // Hole in surface region must be CW (reverse of outer CCW)
    regionHoles[bestRegIdx].push({
      pts2D: sp.sh.outer.slice().reverse(),
      vIndices: sp.outerTop.slice().reverse(),
    });
  }

  const carveColor = op.color || '#1e293b';
  const capMat = `${faceMaterial}_cap`;
  const carveMat = `${faceMaterial}_engrave`;

  // 1. Triangulate and emit all surface regions at z = 0 (faceColor)
  for (let ri = 0; ri < surfaceRegions.length; ri++) {
    const reg = surfaceRegions[ri];
    const holes = regionHoles[ri];
    const contourV2 = reg.pts2D.map(([x, y]) => new THREE.Vector2(x, y));
    const holesV2 = holes.map((h) => h.pts2D.map(([x, y]) => new THREE.Vector2(x, y)));
    const tris = THREE.ShapeUtils.triangulateShape(contourV2, holesV2);
    const flatIdx = [...reg.vIndices];
    for (const h of holes) {
      for (const vi of h.vIndices) flatIdx.push(vi);
    }
    for (const [a, b, c] of tris) {
      outFaces.push({
        indices: [flatIdx[a], flatIdx[b], flatIdx[c]],
        material: capMat,
        color: faceColor,
      });
    }
  }

  // 2. Emit recessed floors (at z = -depth, +N facing) and inner side walls (carveColor)
  for (const sp of shapePools) {
    const contourV2 = sp.sh.outer.map(([x, y]) => new THREE.Vector2(x, y));
    const holesV2 = sp.sh.holes.map((h) => h.map(([x, y]) => new THREE.Vector2(x, y)));
    const floorTris = THREE.ShapeUtils.triangulateShape(contourV2, holesV2);
    const flatBotIdx = [...sp.outerBot];
    for (const hb of sp.holesBot) {
      for (const vi of hb) flatBotIdx.push(vi);
    }
    for (const [a, b, c] of floorTris) {
      outFaces.push({
        indices: [flatBotIdx[a], flatBotIdx[b], flatBotIdx[c]],
        material: carveMat,
        color: carveColor,
      });
    }

    // Side walls along outer (CCW) and holes (CW) — normal points INTO the cavity
    const emitWallLoop = (topLoop, botLoop) => {
      const m = topLoop.length;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        outFaces.push({
          indices: [topLoop[i], botLoop[j], botLoop[i]],
          material: carveMat,
          color: carveColor,
        });
        outFaces.push({
          indices: [topLoop[i], topLoop[j], botLoop[j]],
          material: carveMat,
          color: carveColor,
        });
      }
    };

    emitWallLoop(sp.outerTop, sp.outerBot);
    for (let hi = 0; hi < sp.holesTop.length; hi++) {
      emitWallLoop(sp.holesTop[hi], sp.holesBot[hi]);
    }
  }

  return true;
}
