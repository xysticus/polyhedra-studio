/**
 * Thumbnail of a polyhedron, drawn with a depth buffer: self-intersecting, hollow or inconsistently oriented faces come
 * out right, which sorting the faces by distance cannot do. No dependency: used by the browser and by build-catalog.mjs.
 */

const FACE_RGB = {
  3: [232, 118, 92],
  4: [242, 178, 76],
  5: [96, 165, 250],
  6: [74, 212, 158],
  8: [167, 139, 250],
  10: [244, 114, 182],
};
const OTHER_RGB = [148, 163, 184];
const LINE_RGB = [15, 23, 42];
const SAMPLES = 4; // per pixel, in each direction
const MARGIN = 0.07;

/** RGBA pixels (Uint8ClampedArray) of a square picture, on a transparent background. */
export function renderPolyThumb(poly, size = 128) {
  const W = size * SAMPLES;
  const points = project(poly.vertices, W);
  const depth = new Float32Array(W * W).fill(-Infinity); // larger = nearer
  const owner = new Int32Array(W * W).fill(-1);
  const colors = [];

  poly.faces.forEach((face, f) => {
    const plane = face.length >= 3 && planeOf(face.map((i) => points[i]));
    colors.push(plane && shade(face.length, plane.normal));
    if (plane) fillFace(face.map((i) => points[i]), plane, f, { W, depth, owner });
  });

  const dark = new Uint8Array(W * W);
  drawLines(poly.faces, points, { W, depth, owner, dark });
  return reduce(size, owner, colors, dark);
}

function project(vertices, W) {
  const yaw = (28 * Math.PI) / 180;
  const pitch = (22 * Math.PI) / 180;
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const turned = vertices.map(([x, y, z]) => {
    const z1 = -x * sy + z * cy;
    return [x * cy + z * sy, y * cp - z1 * sp, y * sp + z1 * cp];
  });
  const bound = (k, pick) => turned.reduce((m, v) => pick(m, v[k]), turned[0][k]);
  const [x0, x1, y0, y1] = [bound(0, Math.min), bound(0, Math.max), bound(1, Math.min), bound(1, Math.max)];
  const scale = (W * (1 - 2 * MARGIN)) / Math.max(x1 - x0, y1 - y0, 1e-6);
  return turned.map(([x, y, z]) => [W / 2 + (x - (x0 + x1) / 2) * scale, W / 2 - (y - (y0 + y1) / 2) * scale, z * scale]);
}

/** Plane of a face turned towards the viewer, or null if it is seen edge-on. */
function planeOf(pts) {
  const n = [0, 0, 0];
  const c = [0, 0, 0];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    for (let k = 0; k < 3; k++) c[k] += a[k] / pts.length;
  });
  let len = Math.hypot(...n);
  if (len < 1e-6 * pts.length) { // a crossed face may have no area of its own: take any of its corners
    for (let i = 2; i < pts.length && len < 1e-6; i++) {
      const [u, v] = [pts[1], pts[i]].map((p) => p.map((x, k) => x - pts[0][k]));
      n[0] = u[1] * v[2] - u[2] * v[1];
      n[1] = u[2] * v[0] - u[0] * v[2];
      n[2] = u[0] * v[1] - u[1] * v[0];
      len = Math.hypot(...n);
    }
  }
  if (len < 1e-6) return null;
  const sign = n[2] < 0 ? -1 : 1;
  const normal = n.map((x) => (sign * x) / len);
  return normal[2] < 2e-3 ? null : { normal, center: c };
}

function shade(sides, [nx, ny, nz]) {
  // y goes down on the picture
  const light = 0.42 + 0.64 * Math.max(0, nx * 0.42 - ny * 0.62 + nz * 0.66);
  return (FACE_RGB[sides] || OTHER_RGB).map((c) => Math.min(255, c * light));
}

/** Scanlines, non-zero winding: the centre of a star is filled, and concave or crossed faces are right. */
function fillFace(pts, { normal, center }, id, { W, depth, owner }) {
  const ys = pts.map((p) => p[1]);
  const top = Math.max(0, Math.ceil(Math.min(...ys) - 0.5));
  const bottom = Math.min(W - 1, Math.floor(Math.max(...ys) - 0.5));
  for (let row = top; row <= bottom; row++) {
    const y = row + 0.5;
    const hits = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (a[1] <= y === b[1] <= y) continue;
      hits.push({ x: a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), turn: a[1] < b[1] ? 1 : -1 });
    }
    hits.sort((p, q) => p.x - q.x);
    let winding = 0;
    for (let h = 0; h + 1 < hits.length; h++) {
      winding += hits[h].turn;
      if (!winding) continue;
      const last = Math.min(W - 1, Math.ceil(hits[h + 1].x - 0.5) - 1);
      for (let col = Math.max(0, Math.ceil(hits[h].x - 0.5)); col <= last; col++) {
        const z = center[2] - (normal[0] * (col + 0.5 - center[0]) + normal[1] * (y - center[1])) / normal[2];
        const at = row * W + col;
        if (z > depth[at] + 1e-3) {
          depth[at] = z;
          owner[at] = id;
        }
      }
    }
  }
}

/** Visible edges, then the lines where faces cross each other. */
function drawLines(faces, points, { W, depth, owner, dark }) {
  const edges = new Map();
  for (const f of faces) {
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length];
      edges.set(a < b ? `${a}_${b}` : `${b}_${a}`, [points[a], points[b]]);
    });
  }
  const lengths = [...edges.values()].map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])).sort((a, b) => a - b);
  const typical = lengths[lengths.length >> 1] || W;
  // thinner on dense polyhedra, which would turn black
  const radius = Math.min(0.0045 * W, 0.05 * typical);
  const near = 0.004 * W;

  for (const [a, b] of edges.values()) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2));
    for (let s = 0; s <= steps; s++) {
      const [x, y, z] = [0, 1, 2].map((k) => a[k] + ((b[k] - a[k]) * s) / steps);
      if (!seen(x, y, z)) continue;
      for (let row = Math.floor(y - radius); row <= y + radius; row++) {
        for (let col = Math.floor(x - radius); col <= x + radius; col++) {
          if (row < 0 || col < 0 || row >= W || col >= W) continue;
          if (Math.hypot(col + 0.5 - x, row + 0.5 - y) > Math.max(radius, 0.5)) continue;
          if (z > depth[row * W + col] - 6 * near) dark[row * W + col] = 1;
        }
      }
    }
  }

  /** Is this point of an edge at the front? Looks around it too, as it lies at the border of its faces. */
  function seen(x, y, z) {
    const col = Math.floor(x);
    const row = Math.floor(y);
    for (let r = row - 1; r <= row + 1; r++) {
      for (let c = col - 1; c <= col + 1; c++) {
        if (r >= 0 && c >= 0 && r < W && c < W && z > depth[r * W + c] - near) return true;
      }
    }
    return false;
  }

  if (typical < 0.04 * W) return;
  for (let at = 0; at < W * (W - 1); at++) {
    if (owner[at] < 0) continue;
    for (const next of [at + 1, at + W]) {
      if (owner[next] >= 0 && owner[next] !== owner[at] && Math.abs(depth[next] - depth[at]) < 0.02 * W) dark[at] = dark[next] = 1;
    }
  }
}

function reduce(size, owner, colors, dark) {
  const W = size * SAMPLES;
  const out = new Uint8ClampedArray(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const sum = [0, 0, 0];
      let n = 0;
      for (let r = row * SAMPLES; r < (row + 1) * SAMPLES; r++) {
        for (let c = col * SAMPLES; c < (col + 1) * SAMPLES; c++) {
          const at = r * W + c;
          const rgb = dark[at] ? LINE_RGB : colors[owner[at]];
          if (!rgb) continue;
          n++;
          for (let k = 0; k < 3; k++) sum[k] += rgb[k];
        }
      }
      if (!n) continue;
      const to = (row * size + col) * 4;
      for (let k = 0; k < 3; k++) out[to + k] = sum[k] / n;
      out[to + 3] = (255 * n) / SAMPLES ** 2;
    }
  }
  return out;
}
