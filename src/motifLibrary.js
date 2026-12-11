/**
 * Standard motif library for `engrave(...)`: no import needed, available in the studio, the CLI and MCP.
 *  - 'center' motifs: one normalized shape set (radius ~0.92) centered on the face;
 *  - 'fill' motifs: a texture that always covers the whole face, cut at its outline. `scale` sets the mesh size,
 *    relative to the mean edge length, so neighbouring faces of different types share the same mesh.
 */

const TAU = 2 * Math.PI;

function polar(r, a) {
  return [r * Math.cos(a), r * Math.sin(a)];
}

function disc(r, segs = 24, cx = 0, cy = 0) {
  return Array.from({ length: segs }, (_, i) => {
    const [x, y] = polar(r, (TAU * i) / segs);
    return [cx + x, cy + y];
  });
}

const shape = (outer, holes = []) => ({ outer, holes });

// ---------- Centered motifs ----------

/** Six-fold snowflake as a single simple outline. `branches`: [distance along the arm, branch length][]. */
function snowflake(branches, width = 0.075) {
  const h = width / 2;
  const b = width * 0.42;
  const dx = 0.5;
  const dy = Math.sqrt(3) / 2;
  const upper = [[0.24, h]];
  for (const [t, len] of branches) {
    const s = (sign) => (h - sign * 0.5 * b) / dy;
    const base = (sign) => [t - sign * dy * b + dx * s(sign), h];
    const tip = (sign) => [t - sign * dy * b + dx * len, sign * 0.5 * b + dy * len];
    upper.push(base(1), tip(1), tip(-1), base(-1));
  }
  upper.push([0.92, h]);
  const lower = upper.map(([x, y]) => [x, -y]);
  const outer = [];
  for (let k = 0; k < 6; k++) {
    const a = (TAU * k) / 6;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const arm = [polar(0.17, -TAU / 12), ...lower, ...upper.slice().reverse()];
    for (const [x, y] of arm) outer.push([x * c - y * s, x * s + y * c]);
  }
  return [shape(outer)];
}

const SNOWFLAKES = [
  [[0.4, 0.3], [0.62, 0.22]],
  [[0.34, 0.2], [0.52, 0.3], [0.7, 0.16]],
  [[0.6, 0.3]],
  [[0.36, 0.14], [0.5, 0.2], [0.64, 0.26], [0.78, 0.14]],
  [[0.45, 0.36], [0.74, 0.16]],
  [[0.38, 0.32], [0.56, 0.2], [0.74, 0.3]],
];

function heart() {
  const pts = Array.from({ length: 48 }, (_, i) => {
    const t = (TAU * i) / 48;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [((y + 2) / 17) * 0.88, (x / 17) * 0.88];
  });
  return [shape(pts)];
}

function gear(teeth = 12) {
  const pts = [];
  for (let k = 0; k < teeth; k++) {
    for (const [r, f] of [[0.72, 0.0], [0.72, 0.22], [0.92, 0.32], [0.92, 0.68], [0.72, 0.78]]) {
      pts.push(polar(r, (TAU * (k + f)) / teeth));
    }
  }
  return [shape(pts, [disc(0.34).reverse()])];
}

function moon() {
  const outer = [];
  const a0 = 0.75;
  for (let i = 0; i <= 30; i++) outer.push(polar(0.9, a0 + ((TAU - 2 * a0) * i) / 30));
  const tip = polar(0.9, a0);
  const cx = 0.38;
  const r = Math.hypot(tip[0] - cx, tip[1]);
  const b0 = Math.atan2(tip[1], tip[0] - cx);
  for (let i = 29; i >= 1; i--) {
    const [x, y] = polar(r, b0 + ((TAU - 2 * b0) * i) / 30);
    outer.push([x + cx, y]);
  }
  return [shape(outer)];
}

function clover() {
  return [shape(Array.from({ length: 96 }, (_, i) => {
    const a = (TAU * i) / 96;
    return polar(0.42 + 0.5 * Math.abs(Math.cos(2 * a)) ** 0.8, a);
  }))];
}

// ---------- Fill motifs: (cell, reach) -> shapes covering the disc of radius `reach` ----------

function rect(x0, y0, x1, y1) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

function grid(reach, step, fn) {
  const n = Math.ceil(reach / step) + 1;
  const out = [];
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const s = fn(i, j);
    if (s) out.push(s);
  }
  return out;
}

/** Plain weave; each strand is cut where it dives under the other one. */
function weave(parity) {
  return (cell, reach) => grid(reach, cell, (i, j) => {
    if ((((i + j) % 2) + 2) % 2 !== parity) return null;
    const along = 0.565 * cell;
    const across = 0.425 * cell;
    const [w, h] = parity === 0 ? [along, across] : [across, along];
    const x = (i + 0.5) * cell;
    const y = (j + 0.5) * cell;
    return shape(rect(x - w, y - h, x + w, y + h));
  });
}

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BRICK_LOTS = 4;

/** Brick wall shared between four motifs (a, b, c, d), one colour each. Same wall for all four. */
function bricks(lot) {
  return (cell, reach) => {
    const course = 0.9 * cell;
    const gap = 0.02 * cell;
    const rows = Math.ceil(reach / course) + 1;
    const out = [];
    for (let j = -rows; j <= rows; j++) {
      const h = prng(977 + 131 * (j + 500));
      let last = -1;
      const y = j * course;
      for (let x = -(Math.ceil(reach / cell) + 1) * cell - h() * 2 * cell; x < reach;) {
        const len = [1, 2, 2, 3, 4][Math.floor(h() * 5)] * cell;
        let k = Math.floor(h() * BRICK_LOTS);
        if (k === last) k = (k + 1) % BRICK_LOTS;
        last = k;
        if (k === lot) out.push(shape(rect(x + gap, y + gap, x + len - gap, y + course - gap)));
        x += len;
      }
    }
    return out;
  };
}

const studs = (cell, reach) => grid(reach, cell, (i, j) => shape(disc(0.3 * cell, 18, i * cell, j * cell)));

const checker = (cell, reach) => grid(reach, cell, (i, j) =>
  ((((i + j) % 2) + 2) % 2 === 0 ? shape(rect(i * cell + 0.01 * cell, j * cell + 0.01 * cell, (i + 0.99) * cell, (j + 0.99) * cell)) : null));

const stripes = (cell, reach) => {
  const n = Math.ceil(reach / cell) + 1;
  return Array.from({ length: 2 * n + 1 }, (_, k) => {
    const x = (k - n) * cell;
    return shape(rect(x - 0.27 * cell, -reach * 1.01, x + 0.27 * cell, reach * 1.01));
  });
};

const hexagons = (cell, reach) => {
  const dy = (cell * Math.sqrt(3)) / 2;
  return grid(reach, dy, (i, j) =>
    shape(Array.from({ length: 6 }, (_, k) => {
      const [x, y] = polar(0.52 * cell, TAU / 12 + (TAU * k) / 6);
      return [x + (i + (((j % 2) + 2) % 2) / 2) * cell, y + j * dy];
    })));
};

// ---------- Registry ----------

const CENTER = {
  circle: () => [shape(disc(1, 32))],
  ...Object.fromEntries(SNOWFLAKES.map((b, i) => [`snowflake_${i + 1}`, () => snowflake(b)])),
  heart,
  gear,
  moon,
  clover,
};

const FILL = {
  weave_warp: { make: weave(0) },
  weave_weft: { make: weave(1) },
  bricks_a: { make: bricks(0) },
  bricks_b: { make: bricks(1) },
  bricks_c: { make: bricks(2) },
  bricks_d: { make: bricks(3) },
  studs: { make: studs, whole: true },
  checker: { make: checker },
  stripes: { make: stripes },
  hexagons: { make: hexagons },
};

/** Motifs drawn by engraveMotifs.js itself, whose symmetry follows the number of sides of the face. */
export const SYMMETRIC_MOTIFS = ['rosette', 'star', 'sun', 'rings', 'spiral', 'flower'];
export const CENTER_MOTIFS = Object.keys(CENTER);
export const FILL_MOTIFS = Object.keys(FILL);

export function isFillMotif(name) {
  return Object.hasOwn(FILL, String(name || '').trim().toLowerCase());
}

/** True for a standard motif name (imported `svg:` motifs are not standard). */
export function isStandardMotif(name) {
  const key = String(name || '').trim().toLowerCase();
  return SYMMETRIC_MOTIFS.includes(key) || Object.hasOwn(CENTER, key) || Object.hasOwn(FILL, key);
}

export function getCenterMotif(name) {
  return Object.hasOwn(CENTER, name) ? CENTER[name]() : null;
}

/** Texture covering the disc of radius `reach`, plus `whole`: drop shapes crossing the outline instead of cutting them. */
export function getFillMotif(name, cell, reach) {
  const def = FILL[name];
  // Keeps the triangle count sane when a tiny scale is asked on a big face
  const safeCell = Math.max(cell, reach / 24);
  const whole = Boolean(def.whole);
  return { shapes: def.make(safeCell, whole ? reach + safeCell : reach), whole, cell: safeCell };
}
