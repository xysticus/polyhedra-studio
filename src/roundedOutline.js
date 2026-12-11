/**
 * Outline of a plate moved inwards by a constant distance, its corners rounded by true arcs of a circle.
 * Works on offsets from the centre of the face, [x, y, z], counterclockwise around `normal`.
 */

const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const along = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
const unit = (p) => {
  const l = Math.hypot(...p) || 1;
  return [p[0] / l, p[1] / l, p[2] / l];
};

/** Fineness of the arcs: the angle, in radians, of one of their segments. */
const STEP = [Math.PI / 12, Math.PI / 6, Math.PI / 9, Math.PI / 15];

/**
 * corners: the outline. fillet: radius of the arcs, or `share`, the part of the sides that they take (0 to 1).
 * Inward corners (those of a star) stay sharp.
 * Returns { at(scale, inset) → points, ends, maxInset }: the rings all have the same number of points, and ends[i] is
 * the index of the last one of corner i.
 */
export function roundedOutline(corners, normal, { fillet = 0, share = 0, fineness = 0 } = {}) {
  const n = corners.length;
  const next = (i) => (i + 1) % n;
  const up = unit(normal);
  const length = corners.map((p, i) => Math.hypot(...along(corners[next(i)], p, -1)));
  const dir = corners.map((p, i) => unit(along(corners[next(i)], p, -1)));

  const shape = corners.map((_, i) => {
    const a = dir[(i + n - 1) % n];
    const b = dir[i];
    const turn = Math.atan2(dot(cross(a, b), up), dot(a, b));
    return { a, b, turn, tan: Math.tan(turn / 2) };
  });

  // how far from each outward corner its arc begins: two arcs never overlap on a side
  const setback = shape.map(({ turn, tan }, i) => {
    if (turn < 1e-3 || turn > Math.PI - 1e-3) return 0;
    return fillet > 0 ? fillet * tan : share * 0.49 * Math.min(length[(i + n - 1) % n], length[i]);
  });
  const fit = length.map((l, i) => Math.min(1, (0.98 * l) / (setback[i] + setback[next(i)] || 1e-9)));
  const radius = shape.map(({ tan }, i) => (setback[i] ? (setback[i] * Math.min(fit[i], fit[(i + n - 1) % n])) / tan : 0));
  const count = shape.map(({ turn }, i) => (radius[i] ? Math.max(2, Math.ceil(turn / (STEP[fineness] ?? STEP[0]))) : 0));

  // beyond that, a side would turn over
  const shortening = length.map((_, i) => shape[i].tan + shape[next(i)].tan);
  const maxInset = 0.9 * Math.min(...length.map((l, i) => (shortening[i] > 1e-6 ? l / shortening[i] : Infinity)));

  const ends = [];
  count.reduce((sum, c, i) => (ends[i] = sum + c) + 1, 0);

  const at = (scale, inset) => corners.flatMap((p, i) => {
    const { a, b, turn, tan } = shape[i];
    // the corner, at the crossing of the two moved sides
    const inward = cross(up, a);
    const corner = along(along(p.map((x) => x * scale), inward, inset), a, -inset * tan);
    if (!count[i]) return [corner];
    const r = Math.max(radius[i] * scale - inset, radius[i] * scale * 0.02);
    const center = along(along(corner, a, -r * tan), inward, r);
    return Array.from({ length: count[i] + 1 }, (_, k) => {
      const t = (turn * k) / count[i];
      return along(along(center, inward, -r * Math.cos(t)), a, r * Math.sin(t));
    });
  });
  return { at, ends, maxInset };
}
