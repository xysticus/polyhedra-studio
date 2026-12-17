/** Plain vectors [x, y, z], and rotations as the three rows of their matrix. */
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const sub = (a, b) => add(a, b, -1);
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => scale(a, 1 / (length(a) || 1));
export const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const middle = (points) => scale(points.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / points.length);

export const rotate = (r, v) => [dot(r[0], v), dot(r[1], v), dot(r[2], v)];
export const transpose = (r) => [0, 1, 2].map((i) => [r[0][i], r[1][i], r[2][i]]);

/** The rotation `b`, then `a`. */
export const compose = (a, b) => {
  const columns = transpose(b);
  return a.map((row) => columns.map((c) => dot(row, c)));
};

/** Turns about x, then y, then z, in degrees. */
export function rotationOf([x, y, z]) {
  const [[cx, sx], [cy, sy], [cz, sz]] = [x, y, z].map((a) => [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]);
  const aboutX = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]];
  const aboutY = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]];
  const aboutZ = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]];
  return compose(aboutZ, compose(aboutY, aboutX));
}

/** Two unit vectors that make a right-handed frame with the unit vector `n`: [u, v], u × v = n. */
export function planeOf(n) {
  const u = unit(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n));
  return [u, cross(n, u)];
}
