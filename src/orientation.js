/**
 * Vertical orientation: up / down / side selectors, `direction: up|down`, and POLYHEDRA::stand.
 * The vertical is always +Y.
 */
import { computePolygonCentroid, computePolygonNormal } from './mccooey.js';
import { seededUnitFloat } from './rng.js';

export const ZONES = ['up', 'down', 'side'];
export const STANDS = ['face', 'edge', 'vertex'];
export const UP = [0, 1, 0];
/** up / down: normal within 80° of the vertical; side: within 10° of the horizontal. */
export const ZONE_ANGLES = { up: 80, down: 80, side: 10 };
/** An oriented rule always wins over a rule without orientation. */
export const ZONE_SPECIFICITY = 10;
/** A rule for numbered faces always wins over the others. */
export const FACE_NUMBER_SPECIFICITY = 100;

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
  const only = Boolean(zone || rule.faces?.length) && rule.sides === '*';
  const parts = [...(only ? [] : [rule.sides]), ...(zone ? [zone] : []), ...formatFaceNumbers(rule), ...formatWeight(rule)];
  return `face(${parts.join(', ')})`;
}

/**
 * `n: 3, 7, 11` in a face selector: the faces it targets, numbered from 1. Taken out of the raw text, since its
 * commas would otherwise split it: { rest, faces } (faces: sorted numbers, or undefined).
 */
export function takeFaceNumbers(raw) {
  const parts = raw.split(',');
  const start = parts.findIndex((p) => /^\s*n\s*[:=]/.test(p));
  if (start < 0) return { rest: raw, faces: undefined };
  const items = [parts[start].replace(/^\s*n\s*[:=]/, '').trim()];
  let end = start + 1;
  while (end < parts.length && /^\s*\d+\s*$/.test(parts[end])) items.push(parts[end++].trim());
  if (!items.every((x) => /^\d+$/.test(x) && Number(x) >= 1)) {
    throw new Error(`Sélecteur : numéro de face "${items.join(', ')}" invalide (des entiers à partir de 1)`);
  }
  const faces = [...new Set(items.map(Number))].sort((x, y) => x - y);
  return { rest: [...parts.slice(0, start), ...parts.slice(end)].join(','), faces };
}

export function formatFaceNumbers(rule) {
  return rule.faces?.length ? [`n: ${rule.faces.join(', ')}`] : [];
}

/** Weight of a rule among those with the same selector, taken out of the parsed arguments: { weight } or {}. */
export function takeWeight(named) {
  if (named.weight === undefined) return {};
  const weight = Number(named.weight);
  if (!(weight >= 0 && weight < Infinity)) throw new Error(`Sélecteur : poids "${String(named.weight)}" invalide (un nombre positif ou nul)`);
  return weight === 1 ? {} : { weight };
}

export function formatWeight(rule) {
  return rule.weight === undefined ? [] : [`weight: ${Math.round(rule.weight * 1e4) / 1e4}`];
}

/** Two rules with the same selector are variants: each element gets one of them. The weight does not count. */
export function sameSelector(a, b) {
  const key = (r) => JSON.stringify([r.name, r.sides, r.scope, r.faceSides, r.degree, r.lengthClass, r.zone, r.zoneAngle, r.faces?.join()].map((v) => v ?? null));
  return key(a) === key(b);
}

/** The variants of a rule, itself included, in the order of the program. */
export function variantsOf(rule, rules) {
  return rules.filter((r) => sameSelector(r, rule));
}

/** Chance of each variant, between 0 and 1. All equal if every weight is 0. */
export function chancesOf(variants) {
  const weights = variants.map((r) => r.weight ?? 1);
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => (sum > 0 ? w / sum : 1 / weights.length));
}

/** Keeps one rule per selector, drawn with the seed. `idx`: number of the face, edge or vertex. */
export function drawVariants(rules, { seed, kind, idx }) {
  if (rules.length < 2) return rules;
  const out = [];
  const done = new Set();
  for (const rule of rules) {
    if (done.has(rule)) continue;
    const variants = variantsOf(rule, rules);
    variants.forEach((r) => done.add(r));
    let u = variants.length > 1 ? seededUnitFloat({ seed, kind: `rule:${kind}`, elemIdx: idx }) : 0;
    const chances = chancesOf(variants);
    let pick = chances.findLastIndex((c) => c > 0);
    for (let k = 0; k < chances.length; k++) {
      if (chances[k] > 0 && u < chances[k]) { pick = k; break; }
      u -= chances[k];
    }
    out.push(variants[pick]);
  }
  return out;
}

/** Unique key of each face rule: that of its selector, then face:4#2, face:4#3… for its variants. */
export function faceRuleKeys(rules) {
  const count = new Map();
  return rules.map((r) => {
    const key = faceRuleKey(r);
    const n = (count.get(key) || 0) + 1;
    count.set(key, n);
    return n > 1 ? `${key}#${n}` : key;
  });
}

export function findFaceRule(key, rules = []) {
  return rules[faceRuleKeys(rules).indexOf(key)] || null;
}

/** Identifies the selector of a face rule: face:6, face:*, face:6:up, face:*:down@45 */
export function faceRuleKey(rule) {
  const numbers = rule.faces?.length ? `:n${rule.faces.join(',')}` : '';
  if (!rule.zone) return `face:${rule.sides}${numbers}`;
  return `face:${rule.sides}:${rule.zone}${rule.zoneAngle === undefined ? '' : `@${rule.zoneAngle}`}${numbers}`;
}

/**
 * What `face(…)` calls a face: its number of corners, or "n/d" for a star {n/d} that turns d times
 * around its centre (8/3: the octagram). A bow tie does not turn one way: it keeps its number.
 */
export function faceKind(vertices, face) {
  const n = face.length;
  if (n < 5) return n;
  const c = computePolygonCentroid(vertices, face);
  const normal = computePolygonNormal(vertices, face);
  let turn = 0;
  let way = 0;
  for (let i = 0; i < n; i++) {
    const a = sub(vertices[face[i]], c);
    const b = sub(vertices[face[(i + 1) % n]], c);
    const angle = Math.atan2(dot(cross(a, b), normal), dot(a, b));
    if (way * angle < 0) return n;
    way ||= Math.sign(angle);
    turn += angle;
  }
  const d = Math.round(Math.abs(turn) / (2 * Math.PI));
  return d >= 2 && 2 * d < n ? `${n}/${d}` : n;
}

/**
 * `kind`: see faceKind(); `idx`: index of the face (its number, minus 1). face(8/3) wins over face(8), which wins
 * over face(*); an oriented rule wins over those, and a numbered rule over all.
 */
export function selectMatchingFaceRules(kind, normal, rules, idx) {
  let best = [];
  let bestSpec = -1;
  for (const r of rules) {
    if ((r.sides !== '*' && r.sides !== kind && r.sides !== parseInt(kind, 10)) || !zoneMatches(normal, r)) continue;
    if (r.faces?.length && !r.faces.includes(idx + 1)) continue;
    const spec = (r.sides === '*' ? 0 : r.sides === kind ? 2 : 1) + (r.zone ? ZONE_SPECIFICITY : 0)
      + (r.faces?.length ? FACE_NUMBER_SPECIFICITY : 0);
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

/**
 * Rotate a polyhedron by the smallest angle that makes it stand on a face, an edge or a vertex. `as`: the polyhedron whose
 * foot is looked for, for a shape on its way to another one: it keeps the turn of its start, without a jump.
 */
export function standPolyhedron(poly, stand, as = poly) {
  if (!STANDS.includes(stand)) return poly;
  const n = footDirection(as, stand);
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
