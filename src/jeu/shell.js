/**
 * The shell that the pieces are cut out of: a surface round the centre, known by how far it is in each direction.
 * A new shape is a new function in SHAPES, and nothing else changes.
 */
import { add, cross, dot, length, planeOf, rotate, rotationOf, scale, sub, transpose, unit } from './vectors.js';

const ellipsoid = (d, [a, b, c]) => 1 / Math.hypot(d[0] / a, d[1] / b, d[2] / c);

/** Each shape: (unit direction, half sizes along x, y and z) → distance from the centre to the surface. */
export const SHAPES = {
  sphere: (d, [a, b, c]) => (a + b + c) / 3,
  ellipsoid,
  // two halves of ellipsoids that meet at the widest place: the top longer, the bottom flatter
  egg: (d, [a, b, c]) => ellipsoid(d, [a, b * (d[1] > 0 ? 1.15 : 0.85), c]),
  // wider rounded belly below, narrower tapered top
  pear: (d, [a, b, c]) => {
    const w = d[1] > 0 ? 1 - 0.34 * d[1] : 1 + 0.16 * -d[1];
    return ellipsoid(d, [a * w, b * (d[1] > 0 ? 1.18 : 0.88), c * w]);
  },
  // soft chunky superellipsoid
  cushion: (d, [a, b, c]) =>
    (Math.abs(d[0] / a) ** 3.2 + Math.abs(d[1] / b) ** 3.2 + Math.abs(d[2] / c) ** 3.2) ** (-1 / 3.2),
  // pinched waist with two rounded lobes (snowman / peanut)
  peanut: (d, [a, b, c]) => {
    const waist = 0.68 + 0.42 * d[1] * d[1];
    return ellipsoid(d, [a * waist, b, c * waist]);
  },
  // plump bottom, smooth teardrop top
  drop: (d, [a, b, c]) => {
    const t = Math.max(0, d[1]);
    const w = 1 - 0.48 * t * t;
    return ellipsoid(d, [a * w, b * (d[1] > 0 ? 1.32 : 0.82), c * w]);
  },
};

/**
 * { radius(d), normal(d) } for a unit direction d from the core centre.
 * `size`: half sizes; `tilt`: turns about x, y and z (degrees); `offset`: shell centre relative to the core.
 */
export function makeShell({ shape = 'egg', size = [1.3, 1.8, 1.2], tilt = [0, 0, 0], offset = [0, 0, 0] } = {}) {
  if (!Object.hasOwn(SHAPES, shape)) throw new Error(`Forme de coque inconnue : "${shape}"`);
  if (size.length !== 3 || !size.every((x) => x > 0 && x < Infinity)) throw new Error('La coque demande trois tailles positives');
  const back = transpose(rotationOf(tilt));
  const off = Array.isArray(offset) && offset.length === 3 ? offset : [0, 0, 0];
  const hasOffset = off[0] !== 0 || off[1] !== 0 || off[2] !== 0;
  const offsetRot = hasOffset ? rotate(back, off) : [0, 0, 0];
  const maxSize = Math.max(size[0], size[1], size[2]);
  const offLen = hasOffset ? length(off) : 0;

  const radius = (d) => {
    const dirRot = rotate(back, d);
    if (!hasOffset) return SHAPES[shape](dirRot, size);
    const evalF = (t) => {
      const qx = dirRot[0] * t - offsetRot[0];
      const qy = dirRot[1] * t - offsetRot[1];
      const qz = dirRot[2] * t - offsetRot[2];
      const ql = Math.hypot(qx, qy, qz);
      if (ql < 1e-12) return -maxSize;
      return ql - SHAPES[shape]([qx / ql, qy / ql, qz / ql], size);
    };
    if (evalF(0) >= 0) return 0;
    let lo = 0;
    let hi = offLen + maxSize * 1.5;
    while (evalF(hi) < 0 && hi < 1e4) hi *= 2;
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) * 0.5;
      if (evalF(mid) < 0) lo = mid;
      else hi = mid;
    }
    return (lo + hi) * 0.5;
  };
  /** The outward normal of the surface, from its slope along two directions. */
  const normal = (d) => {
    const at = (u, k) => { const e = unit(add(d, u, k)); return scale(e, radius(e)); };
    const [p, q] = planeOf(d).map((u) => sub(at(u, 1e-4), at(u, -1e-4)));
    const n = unit(cross(p, q));
    return dot(n, d) < 0 ? scale(n, -1) : n;
  };
  return { radius, normal };
}

/** The point of the shell above `p`, seen from the centre. */
export const onShell = (shell, p) => {
  const d = unit(p);
  return scale(d, shell.radius(d));
};

/**
 * How high the surface of a piece is in the direction `d` once the piece is turned by `rotation`. The mesh is not needed:
 * the piece keeps the shape that it had at its first place.
 */
export const placedRadius = (shell, rotation, d) => shell.radius(rotate(transpose(rotation), d));

/** The least thickness between the polyhedron and the shell, as a share of the distance to the centre; negative when they cross. */
export function clearance({ vertices, faces }, shell, steps = 6) {
  let least = Infinity;
  for (const f of faces) {
    for (let i = 1; i < f.length - 1; i++) {
      const [a, b, c] = [vertices[f[0]], vertices[f[i]], vertices[f[i + 1]]];
      for (let u = 0; u <= steps; u++) for (let v = 0; u + v <= steps; v++) {
        const p = add(add(scale(a, (steps - u - v) / steps), b, u / steps), c, v / steps);
        least = Math.min(least, shell.radius(unit(p)) / length(p) - 1);
      }
    }
  }
  return least;
}

/** Refuses a shell that the polyhedron touches or comes out of. */
export function checkShell(poly, shell, least = 0.03) {
  if (clearance(poly, shell) < least) throw new Error('La coque est trop petite : le polyèdre la touche. Agrandis-la.');
}

/** Scales `shellOpts.size` up minimally if needed so it clears `poly` by at least `margin`. */
export function fitShellToPoly(poly, shellOpts, margin = 0.06) {
  let opts = {
    ...shellOpts,
    size: [...shellOpts.size],
    tilt: [...(shellOpts.tilt || [0, 0, 0])],
    offset: [...(shellOpts.offset || [0, 0, 0])],
  };
  for (let iter = 0; iter < 8; iter++) {
    const c = clearance(poly, makeShell(opts));
    if (c >= margin) return opts;
    const factor = c <= -0.95 ? 1.5 : (1 + margin) / (1 + c);
    opts = { ...opts, size: opts.size.map((s) => Number((s * factor).toFixed(3))) };
  }
  return opts;
}
