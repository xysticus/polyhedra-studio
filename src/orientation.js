/**
 * Vertical orientation: up / down / side selectors, `direction: up|down`, and POLYHEDRA::stand.
 * The vertical is always +Y.
 */
import { computePolygonCentroid, computePolygonNormal } from './mccooey.js';

export const ZONES = ['up', 'down', 'side'];
export const STANDS = ['face', 'edge', 'vertex'];
export const UP = [0, 1, 0];
/** up / down: normal within 80° of the vertical; side: within 10° of the horizontal. */
export const ZONE_ANGLES = { up: 80, down: 80, side: 10 };
/** An oriented rule always wins over a rule without orientation. */
export const ZONE_SPECIFICITY = 10;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Orientation part of a selector, taken out of its parsed arguments: { zone, zoneAngle? } or {}. */
export function takeZone(positional, named) {
  let zone = null;
  let angle;
  const set = (z, a) => {
    if (zone) throw new Error(`Sélecteur : une seule orientation à la fois (${zone}, ${z})`);
    zone = z;
    angle = a;
  };
  for (let i = positional.length - 1; i >= 0; i--) {
    const s = String(positional[i]).trim().toLowerCase();
    if (ZONES.includes(s)) {
      positional.splice(i, 1);
      set(s);
    }
  }
  for (const z of ZONES) {
    if (named[z] === undefined) continue;
    const a = Number(named[z]);
    if (!(a > 0 && a <= 90)) throw new Error(`Sélecteur : angle "${z}: ${named[z]}" invalide (entre 0 et 90)`);
    set(z, a);
  }
  if (!zone) return {};
  return angle === undefined || angle === ZONE_ANGLES[zone] ? { zone } : { zone, zoneAngle: angle };
}

export function zoneMatches(normal, rule) {
  if (!rule.zone || !normal) return true;
  const h = normal[1] / (Math.hypot(...normal) || 1);
  const a = ((rule.zoneAngle ?? ZONE_ANGLES[rule.zone]) * Math.PI) / 180;
  if (rule.zone === 'up') return h >= Math.cos(a) - 1e-9;
  if (rule.zone === 'down') return -h >= Math.cos(a) - 1e-9;
  return Math.abs(h) <= Math.sin(a) + 1e-9;
}

export function formatZone(rule) {
  if (!rule.zone) return '';
  return rule.zoneAngle === undefined ? rule.zone : `${rule.zone}: ${rule.zoneAngle}`;
}

export function formatFaceSelector(rule) {
  const zone = formatZone(rule);
  if (!zone) return `face(${rule.sides})`;
  return rule.sides === '*' ? `face(${zone})` : `face(${rule.sides}, ${zone})`;
}

/** Identifies a face rule: face:6, face:*, face:6:up, face:*:down@45 */
export function faceRuleKey(rule) {
  if (!rule.zone) return `face:${rule.sides}`;
  return `face:${rule.sides}:${rule.zone}${rule.zoneAngle === undefined ? '' : `@${rule.zoneAngle}`}`;
}

export function selectMatchingFaceRules(sides, normal, rules) {
  let best = [];
  let bestSpec = -1;
  for (const r of rules) {
    if ((r.sides !== '*' && r.sides !== sides) || !zoneMatches(normal, r)) continue;
    const spec = (r.sides === '*' ? 0 : 1) + (r.zone ? ZONE_SPECIFICITY : 0);
    if (spec > bestSpec) {
      bestSpec = spec;
      best = [r];
    } else if (spec === bestSpec) best.push(r);
  }
  return best;
}

/** Unit vector of `direction: up|down`, or the element's own outward normal. */
export function directionVector(direction, normal, vertical = UP) {
  if (direction === 'up') return vertical;
  if (direction === 'down') return vertical.map((x) => -x);
  return normal;
}

/** Vector perpendicular to `dir`, as close as possible to `ref`. */
export function perpendicular(dir, ref) {
  for (const r of [ref, [1, 0, 0], [0, 0, 1]]) {
    if (!r) continue;
    const k = dot(r, dir);
    const p = [r[0] - k * dir[0], r[1] - k * dir[1], r[2] - k * dir[2]];
    if (Math.hypot(...p) > 1e-3) return unit(p);
  }
  return unit(cross(dir, [0, 1, 0]));
}

/** Which way the polyhedron must point down to stand on its most stable face, or on its lowest edge or vertex. */
function footDirection({ vertices, faces }, stand) {
  if (stand === 'face') {
    let best = null;
    for (const f of faces) {
      const n = computePolygonNormal(vertices, f);
      const k = dot(n, vertices[f[0]]);
      const foot = [n[0] * k, n[1] * k, n[2] * k];
      let stable = Infinity; // distance from the foot of the centre to the nearest side
      f.forEach((vi, i) => {
        const side = sub(vertices[f[(i + 1) % f.length]], vertices[vi]);
        stable = Math.min(stable, dot(cross(side, sub(foot, vertices[vi])), n) / (Math.hypot(...side) || 1));
      });
      const flat = -n[1]; // among equally stable faces, the one needing the smallest rotation
      if (!best || stable > best.stable + 1e-6 || (stable > best.stable - 1e-6 && flat > best.flat + 1e-9)) {
        best = { n, stable, flat };
      }
    }
    return best?.n;
  }
  const points = [];
  if (stand === 'vertex') points.push(...vertices);
  else for (const f of faces) f.forEach((a, i) => points.push(computePolygonCentroid(vertices, [a, f[(i + 1) % f.length]])));
  let low = null;
  for (const p of points) {
    const d = unit(p);
    if (!low || d[1] < low[1] - 1e-9) low = d;
  }
  return low;
}

/** Rotate a polyhedron by the smallest angle that makes it stand on a face, an edge or a vertex. */
export function standPolyhedron(poly, stand) {
  if (!STANDS.includes(stand)) return poly;
  const n = footDirection(poly, stand);
  if (!n) return poly;
  // rotation bringing n onto -Y
  const axis = [n[2], 0, -n[0]];
  const s = Math.hypot(...axis);
  const c = -n[1];
  let turn;
  if (s < 1e-9) turn = c > 0 ? (v) => [...v] : (v) => [v[0], -v[1], -v[2]];
  else {
    const k = unit(axis);
    turn = (v) => {
      const kv = cross(k, v);
      const d = dot(k, v) * (1 - c);
      return [0, 1, 2].map((i) => v[i] * c + kv[i] * s + k[i] * d);
    };
  }
  return { ...poly, vertices: poly.vertices.map(turn) };
}
