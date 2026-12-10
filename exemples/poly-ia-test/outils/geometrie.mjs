// Mesures des polyèdres du catalogue, en unités du studio (rayon circonscrit = 1).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export const sub = (a, b) => a.map((x, i) => x - b[i]);
export const add = (a, b) => a.map((x, i) => x + b[i]);
export const mul = (a, k) => a.map((x) => x * k);
export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const len = (a) => Math.sqrt(dot(a, a));
export const norm = (a) => mul(a, 1 / len(a));
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const moyenne = (pts) => mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length);

export function charger(nom) {
  const p = JSON.parse(fs.readFileSync(path.join(RACINE, 'public/polyhedra-data/geom', `${nom}.json`), 'utf8'));
  return { nom, vertices: p.vertices, faces: p.faces };
}

export function aretes(p) {
  const m = new Map();
  p.faces.forEach((f, fi) => f.forEach((a, i) => {
    const b = f[(i + 1) % f.length];
    const k = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (!m.has(k)) m.set(k, { a, b, faces: [] });
    m.get(k).faces.push(fi);
  }));
  return [...m.values()];
}

/** Unité de poly-ia-test (arête moyenne = 2) exprimée dans le studio. */
export function unite(p) {
  const e = aretes(p);
  return e.reduce((s, { a, b }) => s + len(sub(p.vertices[a], p.vertices[b])), 0) / e.length / 2;
}

/** Repère d'une face, le même que celui d'engrave() : U vers le premier sommet, N sortante. */
export function repere(p, f) {
  const coins = f.map((i) => p.vertices[i]);
  const c = moyenne(coins);
  let n = [0, 0, 0];
  coins.forEach((a, i) => { n = add(n, cross(sub(a, c), sub(coins[(i + 1) % coins.length], c))); });
  n = norm(n);
  let u = sub(coins[0], c);
  u = norm(sub(u, mul(n, dot(u, n))));
  const w = cross(n, u);
  const plan = coins.map((q) => [dot(sub(q, c), u), dot(sub(q, c), w)]);
  const cote = (i) => [plan[i], plan[(i + 1) % plan.length]];
  const milieux = plan.map((_, i) => { const [a, b] = cote(i); return Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); });
  const inscrits = plan.map((_, i) => {
    const [a, b] = cote(i);
    return Math.abs(a[0] * b[1] - a[1] * b[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
  return {
    c, n, u, w, plan, cotes: plan.length,
    rayonMotif: Math.min(...milieux), // ce que engrave() appelle inRadius
    inscrit: Math.min(...inscrits),
    apotheme: milieux.reduce((s, x) => s + x, 0) / milieux.length,
    premier: milieux[0], // apothème au sens de poly-ia-test : le premier côté
    circonscrit: Math.max(...plan.map((q) => Math.hypot(...q))),
    arete: plan.reduce((s, _, i) => { const [a, b] = cote(i); return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0) / plan.length,
  };
}

/** Une face représentative par nombre de côtés. */
export function typesDeFaces(p) {
  const t = new Map();
  for (const f of p.faces) if (!t.has(f.length)) t.set(f.length, { face: f, ...repere(p, f) });
  return [...t.values()].sort((a, b) => a.cotes - b.cotes);
}

/** Plus petit et plus grand angle entre normales de faces voisines (degrés), au bord des faces à n côtés (ou partout). */
export function plis(p, n = null) {
  const normales = p.faces.map((f) => repere(p, f).n);
  const a = aretes(p)
    .filter((e) => n === null || e.faces.some((f) => p.faces[f].length === n))
    .map((e) => (Math.acos(Math.max(-1, Math.min(1, dot(normales[e.faces[0]], normales[e.faces[1]])))) * 180) / Math.PI);
  return { min: Math.min(...a), max: Math.max(...a) };
}

/** Rotation 3x3 qui pose le polyèdre sur sa face la plus stable (même règle que poly-ia-test). */
export function rotationPose(p) {
  const scores = p.faces.map((f) => {
    const r = repere(p, f);
    const pied = mul(r.n, dot(r.n, p.vertices[f[0]]));
    const d = f.map((i, k) => {
      const a = p.vertices[i], b = p.vertices[f[(k + 1) % f.length]];
      return dot(cross(sub(b, a), sub(pied, a)), r.n) / len(sub(b, a));
    });
    return { s: Math.min(...d), n: r.n };
  });
  const best = Math.max(...scores.map((x) => x.s));
  const n = scores.filter((x) => x.s > best - 1e-6).reduce((m, x) => (x.n[2] < m[2] - 1e-9 ? x.n : m), [0, 0, 9]);
  const bas = [0, 0, -1];
  let axe = cross(n, bas);
  const tourner = (v) => {
    if (len(axe) < 1e-9) return n[2] < 0 ? v : [v[0], -v[1], -v[2]];
    const k = norm(axe), c = dot(n, bas), s = Math.sqrt(Math.max(0, 1 - c * c));
    return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
  };
  const col = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(tourner);
  return { matrice: [0, 1, 2].map((i) => col.map((cc) => cc[i])), tourner };
}
