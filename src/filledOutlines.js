/**
 * Outlines of a crossed face (a pentagram, a bow tie…), to make solids of it: the outline of all that its sides turn
 * around, the middle of a star included.
 */

const near = (p, q, eps) => Math.hypot(p[0] - q[0], p[1] - q[1]) < eps;

/** Where, along side i (0 to 1), the others cross it. */
function crossings(pts, i) {
  const n = pts.length;
  const a = pts[i];
  const b = pts[(i + 1) % n];
  const at = [];
  for (let j = 0; j < n; j++) {
    if (j === i) continue;
    const c = pts[j];
    const d = pts[(j + 1) % n];
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1];
    const det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-9 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) continue;
    const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / det;
    const s = ((c[0] - a[0]) * uy - (c[1] - a[1]) * ux) / det;
    if (t > 1e-5 && t < 1 - 1e-5 && s > -1e-5 && s < 1 + 1e-5) at.push(t);
  }
  return at.sort((p, q) => p - q);
}

/** How many times the outline turns around (x, y). */
function turns(pts, x, y) {
  let count = 0;
  pts.forEach(([x0, y0], i) => {
    const [x1, y1] = pts[(i + 1) % pts.length];
    const side = (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0);
    if (y0 <= y && y < y1 && side > 0) count++;
    else if (y1 <= y && y < y0 && side < 0) count--;
  });
  return count;
}

/** Simple counterclockwise outlines, [[x, y]…], of what a crossed outline encloses; null if it does not cross itself. */
export function filledOutlines(pts) {
  const cuts = pts.map((_, i) => crossings(pts, i));
  if (!cuts.some((c) => c.length)) return null;
  const size = Math.max(...pts.map((p) => Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1])));
  const eps = 1e-4 * size;

  // the pieces of the sides between inside and outside, the inside on their left
  const pieces = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const point = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const stops = [0, ...cuts[i], 1].map(point);
    for (let k = 0; k + 1 < stops.length; k++) {
      const [p, q] = [stops[k], stops[k + 1]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < eps) continue;
      const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const [nx, ny] = [((p[1] - q[1]) / len) * eps * 0.1, ((q[0] - p[0]) / len) * eps * 0.1];
      const left = turns(pts, mx + nx, my + ny) !== 0;
      const right = turns(pts, mx - nx, my - ny) !== 0;
      if (left && !right) pieces.push([p, q]);
      else if (right && !left) pieces.push([q, p]);
    }
  });

  const outlines = [];
  const left = new Set(pieces);
  while (left.size) {
    const [first] = left;
    const loop = [];
    for (let piece = first; piece && left.delete(piece); ) {
      loop.push(piece[0]);
      // where several pieces start, the sharpest turn to the left stays around the same part of the face
      const [p, q] = piece;
      const turn = ([r, s]) => Math.atan2(
        (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]),
        (q[0] - p[0]) * (s[0] - r[0]) + (q[1] - p[1]) * (s[1] - r[1])
      );
      if (near(q, loop[0], eps)) break;
      piece = [...left].filter(([r]) => near(r, q, eps)).sort((x, y) => turn(y) - turn(x))[0];
    }
    // without the points in the middle of a straight side
    const n = loop.length;
    const outline = loop.filter((p, k) => {
      const a = loop[(k + n - 1) % n];
      const b = loop[(k + 1) % n];
      return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > eps * Math.hypot(b[0] - a[0], b[1] - a[1]);
    });
    if (outline.length >= 3) outlines.push(outline);
  }
  return outlines.length ? outlines : null;
}
