/**
 * Pure mathematical fallback polyhedra (Platonic & Archimedean solids)
 * used when the local dmccooey/ mirror is not present (e.g., on GitHub Pages).
 */

import { computeDual } from './polyEngine.js';

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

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

function normalizePoly(name, vertices, faces) {
  let maxR = 0;
  for (const v of vertices) {
    const r = Math.hypot(v[0], v[1], v[2]);
    if (r > maxR) maxR = r;
  }
  const verts = vertices.map((v) => [v[0] / maxR, v[1] / maxR, v[2] / maxR]);
  const orientedFaces = faces.map((f) => {
    let cx = 0, cy = 0, cz = 0;
    for (const i of f) {
      cx += verts[i][0]; cy += verts[i][1]; cz += verts[i][2];
    }
    const a = verts[f[0]], b = verts[f[1]], c = verts[f[2]];
    const n = cross(
      [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    );
    return dot(n, [cx, cy, cz]) < 0 ? [...f].reverse() : [...f];
  });
  return { name, vertices: verts, faces: orientedFaces };
}

/**
 * Truncate every vertex of a convex polyhedron at fraction t (1/3 = truncated, 1/2 = rectified).
 */
function truncatePoly(poly, t, name) {
  const { vertices, faces } = poly;
  const newVerts = [];
  const halfEdgeMap = new Map();

  function getHalfEdgeVert(u, v) {
    const key = `${u}->${v}`;
    if (halfEdgeMap.has(key)) return halfEdgeMap.get(key);
    const a = vertices[u], b = vertices[v];
    const p = [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
    // Merge vertices if t === 0.5
    if (Math.abs(t - 0.5) < 1e-6) {
      const revKey = `${v}->${u}`;
      if (halfEdgeMap.has(revKey)) {
        const idx = halfEdgeMap.get(revKey);
        halfEdgeMap.set(key, idx);
        return idx;
      }
    }
    const idx = newVerts.length;
    newVerts.push(p);
    halfEdgeMap.set(key, idx);
    return idx;
  }

  const newFaces = [];
  const incidentAround = Array.from({ length: vertices.length }, () => []);

  for (const f of faces) {
    const n = f.length;
    const faceRing = [];
    for (let i = 0; i < n; i++) {
      const u = f[i];
      const v = f[(i + 1) % n];
      const p1 = getHalfEdgeVert(u, v);
      const p2 = getHalfEdgeVert(v, u);
      if (faceRing[faceRing.length - 1] !== p1) faceRing.push(p1);
      if (p2 !== p1) faceRing.push(p2);
      incidentAround[u].push(p1);
    }
    if (faceRing.length >= 3) newFaces.push(faceRing);
  }

  // Vertex cap faces (order incident vertices cyclically around original vertex normal)
  for (let u = 0; u < vertices.length; u++) {
    const unique = [...new Set(incidentAround[u])];
    if (unique.length < 3) continue;
    const n = norm(vertices[u]);
    const ref = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const ux = norm(cross(n, ref));
    const uy = cross(n, ux);
    unique.sort((ia, ib) => {
      const da = newVerts[ia];
      const db = newVerts[ib];
      const aa = Math.atan2(dot(da, uy), dot(da, ux));
      const ab = Math.atan2(dot(db, uy), dot(db, ux));
      return aa - ab;
    });
    newFaces.push(unique);
  }

  return normalizePoly(name, newVerts, newFaces);
}

/**
 * Expand (cantellate) a convex polyhedron: move each face outward along its normal,
 * creating quads on every original edge and polygons on every original vertex.
 */
function expandPoly(poly, dist, name) {
  const { vertices, faces } = poly;
  const newVerts = [];
  const faceCorner = new Map(); // `${fi}_${vi}` -> newVertIdx
  const edgeToFaces = new Map(); // `${min}_${max}` -> [{ fi, a, b }]
  const vertToNewVerts = Array.from({ length: vertices.length }, () => []);
  const newFaces = [];

  faces.forEach((f, fi) => {
    // Face outward normal
    let cx = 0, cy = 0, cz = 0;
    for (const vi of f) {
      cx += vertices[vi][0]; cy += vertices[vi][1]; cz += vertices[vi][2];
    }
    const n = norm([cx, cy, cz]);
    const ring = [];
    for (const vi of f) {
      const v = vertices[vi];
      const idx = newVerts.length;
      newVerts.push([v[0] + n[0] * dist, v[1] + n[1] * dist, v[2] + n[2] * dist]);
      faceCorner.set(`${fi}_${vi}`, idx);
      vertToNewVerts[vi].push(idx);
      ring.push(idx);
    }
    newFaces.push(ring);

    for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (!edgeToFaces.has(key)) edgeToFaces.set(key, []);
      edgeToFaces.get(key).push({ fi, a, b });
    }
  });

  // Edge quads
  for (const list of edgeToFaces.values()) {
    if (list.length !== 2) continue;
    const [e1, e2] = list;
    const c1a = faceCorner.get(`${e1.fi}_${e1.a}`);
    const c1b = faceCorner.get(`${e1.fi}_${e1.b}`);
    const c2b = faceCorner.get(`${e2.fi}_${e1.b}`);
    const c2a = faceCorner.get(`${e2.fi}_${e1.a}`);
    newFaces.push([c1b, c1a, c2a, c2b]);
  }

  // Vertex polygons
  for (let vi = 0; vi < vertices.length; vi++) {
    const pts = vertToNewVerts[vi];
    if (pts.length < 3) continue;
    const n = norm(vertices[vi]);
    const ref = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const ux = norm(cross(n, ref));
    const uy = cross(n, ux);
    pts.sort((ia, ib) => {
      const aa = Math.atan2(dot(newVerts[ia], uy), dot(newVerts[ia], ux));
      const ab = Math.atan2(dot(newVerts[ib], uy), dot(newVerts[ib], ux));
      return aa - ab;
    });
    newFaces.push(pts);
  }

  return normalizePoly(name, newVerts, newFaces);
}

function buildBuiltinMap() {
  const phi = (1 + Math.sqrt(5)) / 2;

  const cube = normalizePoly(
    'Cube',
    [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1],  [1, -1, 1],  [1, 1, 1],  [-1, 1, 1],
    ],
    [
      [0, 3, 2, 1], [4, 5, 6, 7],
      [0, 1, 5, 4], [2, 3, 7, 6],
      [1, 2, 6, 5], [3, 0, 4, 7],
    ]
  );

  const octahedron = normalizePoly(
    'Octahedron',
    [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
    [
      [0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4],
      [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5],
    ]
  );

  const icosahedron = normalizePoly(
    'Icosahedron',
    [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
    ],
    [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ]
  );

  const dodecahedron = normalizePoly('Dodecahedron', ...(() => {
    const d = computeDual(icosahedron);
    return [d.vertices, d.faces];
  })());

  const cuboctahedron = truncatePoly(cube, 0.5, 'Cuboctahedron');
  const truncatedOctahedron = truncatePoly(octahedron, 1 / 3, 'Truncated Octahedron');
  const truncatedIcosahedron = truncatePoly(icosahedron, 1 / 3, 'Truncated Icosahedron');
  const icosidodecahedron = truncatePoly(icosahedron, 0.5, 'Icosidodecahedron');
  const rhombicTriacontahedron = normalizePoly('Rhombic Triacontahedron', ...(() => {
    const d = computeDual(icosidodecahedron);
    return [d.vertices, d.faces];
  })());
  const rhombicosidodecahedron = expandPoly(icosahedron, 0.94, 'Rhombicosidodecahedron');

  return {
    TruncatedIcosahedron: { poly: truncatedIcosahedron, category: 'Archimedean Solids' },
    Rhombicosidodecahedron: { poly: rhombicosidodecahedron, category: 'Archimedean Solids' },
    Dodecahedron: { poly: dodecahedron, category: 'Platonic Solids' },
    Icosahedron: { poly: icosahedron, category: 'Platonic Solids' },
    Cuboctahedron: { poly: cuboctahedron, category: 'Archimedean Solids' },
    TruncatedOctahedron: { poly: truncatedOctahedron, category: 'Archimedean Solids' },
    Icosidodecahedron: { poly: icosidodecahedron, category: 'Archimedean Solids' },
    RhombicTriacontahedron: { poly: rhombicTriacontahedron, category: 'Catalan Solids' },
    Octahedron: { poly: octahedron, category: 'Platonic Solids' },
    Cube: { poly: cube, category: 'Platonic Solids' },
  };
}

let builtInCache = null;

export function getBuiltinPolyhedra() {
  if (!builtInCache) builtInCache = buildBuiltinMap();
  return builtInCache;
}

export function getBuiltinCatalog() {
  const map = getBuiltinPolyhedra();
  return Object.entries(map).map(([id, { poly, category }]) => {
    const sides = [...new Set(poly.faces.map((f) => f.length))].sort((a, b) => a - b);
    return {
      id,
      name: poly.name,
      category,
      vertexCount: poly.vertices.length,
      faceCount: poly.faces.length,
      sides,
    };
  });
}
