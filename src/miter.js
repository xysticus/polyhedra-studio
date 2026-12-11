/**
 * `joint: miter`: the bars that meet at a vertex stop where they run into one another, on the planes halfway between
 * them, like the sides of a picture frame.
 *
 * Seen from the vertex, a bar along the unit vector d keeps the points nearer to d than to any other bar e:
 * p·(d - e) >= 0. With p = s + t d, s in the plane of the section, this is t >= s·e / (1 - d·e): a linear function of s,
 * zero at the centre. The end of the bar is the highest of these functions, and each one prevails in a sector of the
 * section, seen from its centre: cutting the section along the sectors makes the facets of the end exact.
 */

const TOO_CLOSE = 1 - Math.cos((4 * Math.PI) / 180); // two bars on top of each other have no halfway
const MAX_REACH = 0.48; // of the length of the bar: its two ends never cross

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const at = (slope, [x, y]) => slope[0] * x + slope[1] * y;
const highest = (slopes, p) => slopes.reduce((m, s) => Math.max(m, at(s, p)), -Infinity);

/**
 * Slopes of the end of a bar, in the plane of its section (axes u, w), one for each bar of the same vertex.
 * d: direction of the bar from the vertex; others: those of the other bars.
 */
export function miterSlopes(d, others, u, w) {
  return others
    .map((e) => ({ e, k: 1 - dot3(d, e) }))
    .filter(({ k }) => k > TOO_CLOSE)
    .map(({ e, k }) => [dot3(e, u) / k, dot3(e, w) / k]);
}

const turned = ([x, y], angle) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];

/** Directions in which two facets of the end meet. */
function ridges(slopes) {
  const found = [];
  for (let i = 0; i < slopes.length; i++) {
    for (let j = i + 1; j < slopes.length; j++) {
      const [x, y] = [slopes[i][0] - slopes[j][0], slopes[i][1] - slopes[j][1]];
      const len = Math.hypot(x, y);
      if (len < 1e-9) continue;
      for (const dir of [[-y / len, x / len], [y / len, -x / len]]) {
        if (highest(slopes, dir) - at(slopes[i], dir) < 1e-7) found.push(dir);
      }
    }
  }
  return found;
}

/** The section, with a corner wherever one of the rays leaves it. */
function withRays(section, rays) {
  const crossed = (a, b) => a[0] * b[1] - a[1] * b[0];
  return section.flatMap((p, i) => {
    const q = section[(i + 1) % section.length];
    const on = [];
    for (const r of rays) {
      const before = crossed(p, r);
      const after = crossed(r, q);
      if (before <= 0 || after <= 0 || at(p, r) + at(q, r) <= 0) continue;
      const t = before / (before + after);
      if (t > 1e-4 && t < 1 - 1e-4) on.push(t);
    }
    on.sort((a, b) => a - b);
    return [p, ...on.filter((t, k) => !k || t - on[k - 1] > 1e-4).map((t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])];
  });
}

/**
 * The section of a bar, and how far each of its corners stops beyond each vertex (below zero) or before it.
 * start, end: slopes at both ends; turnStart, turnEnd: how much the section is turned there.
 */
export function miterSection(section, { start, end, turnStart = 0, turnEnd = 0, length }) {
  const local = (slopes, angle) => slopes.map((s) => turned(s, -angle));
  const [a, b] = [local(start, turnStart), local(end, turnEnd)];
  const points = withRays(section, [...ridges(a), ...ridges(b)]);
  const size = Math.max(...section.map((p) => Math.hypot(...p)));
  const overlap = size * 1e-3; // so that the bars are welded, and not just side by side
  const reach = (slopes) => (slopes.length
    ? { points: points.map((p) => Math.min(highest(slopes, p), MAX_REACH * length) - overlap), centre: -overlap }
    : { points: points.map(() => 0), centre: 0 });
  return { section: points, start: reach(a), end: reach(b) };
}
