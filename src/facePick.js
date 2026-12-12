/**
 * Which face of the polyhedron a point of the model belongs to: what a click in the 3D view selects.
 * The pieces a face rule draws stand on their face, or near it: the face is the one under the point, along its normal.
 */
import { computePolygonCentroid, computePolygonNormal } from './mccooey.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Turns of the polygon around the point, both in 2D: not 0 inside (the centre of a star included). */
function winding(poly, p) {
  let w = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const side = (b[0] - a[0]) * (p[1] - a[1]) - (p[0] - a[0]) * (b[1] - a[1]);
    if (a[1] <= p[1]) {
      if (b[1] > p[1] && side > 0) w++;
    } else if (b[1] <= p[1] && side < 0) w--;
  }
  return w;
}

function distToSegment(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1]];
  const len2 = ab[0] * ab[0] + ab[1] * ab[1] || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / len2));
  return Math.hypot(p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1]);
}

/**
 * Number (from 1) of the face under `point`, among those drawn by the rule `ruleKey` when it draws any;
 * null if the model has no faces. `meshData`: what buildPolyhedronMesh() returns.
 */
export function faceAtPoint(meshData, point, ruleKey = null) {
  const verts = meshData?.baseVertices;
  const faces = meshData?.baseFaces;
  if (!verts || !faces?.length || !point) return null;
  const keys = meshData.baseFaceRuleKeys || [];
  let candidates = faces.map((_, i) => i).filter((i) => ruleKey && keys[i] === ruleKey);
  if (!candidates.length) candidates = faces.map((_, i) => i);

  let best = null;
  for (const i of candidates) {
    const face = faces[i];
    const c = computePolygonCentroid(verts, face);
    const n = computePolygonNormal(verts, face);
    const height = dot(sub(point, c), n);
    // a basis of the plane of the face, to work in 2D
    const u0 = sub(verts[face[0]], c);
    const ul = Math.hypot(...u0) || 1;
    const u = u0.map((x) => x / ul);
    const v = cross(n, u);
    const flat = (p) => [dot(sub(p, c), u), dot(sub(p, c), v)];
    const q = flat(point);
    const poly = face.map((vi) => flat(verts[vi]));
    const outside = winding(poly, q) !== 0
      ? 0
      : Math.min(...poly.map((a, k) => distToSegment(q, a, poly[(k + 1) % poly.length])));
    // under the point first, then the nearest
    const score = outside * 4 + Math.abs(height);
    if (!best || score < best.score - 1e-9) best = { i, score };
  }
  return best ? best.i + 1 : null;
}
