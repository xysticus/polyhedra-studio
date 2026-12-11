/**
 * Parser & local loader for David McCooey's Visual Polyhedra (.html and .txt)
 * Uses the local mirror in /dmccooey/polyhedra/
 */

import { isCoherent, orientCoherently } from './faceOrientation.js';
import { renderPolyThumb } from './polyThumb.js';

export const FEATURED_IDS = [
  'TruncatedIcosahedron',
  'Rhombicosidodecahedron',
  'TruncatedCuboctahedron',
  'Dodecahedron',
  'Icosahedron',
  'Cuboctahedron',
  'TruncatedOctahedron',
  'LsnubDodecahedron',
  'RhombicTriacontahedron',
  'DisdyakisTriacontahedron',
];

export function parseMcCooey(text, opts = {}) {
  if (/class\s*=\s*["']?Vertices["']?/i.test(text) || /<HTML/i.test(text)) {
    return parseMcCooeyHTML(text, opts);
  }
  return parseMcCooeyTXT(text, opts);
}

export function parseMcCooeyHTML(html, { normalizeRadius = 1.0 } = {}) {
  const titleMatch = html.match(/<TITLE>([^<]+)<\/TITLE>/i);
  const name = titleMatch ? titleMatch[1].trim() : 'Custom Polyhedron';

  const constants = new Map();
  const constMatch = html.match(/<INPUT[^>]*class\s*=\s*["']?Constants["']?[^>]*value\s*=\s*"([^"]*)"/i);
  if (constMatch) {
    const vals = constMatch[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    vals.forEach((v, i) => {
      const num = parseFloat(v);
      if (!Number.isNaN(num)) constants.set(`C${i}`, num);
    });
  }

  const vertsMatch = html.match(/<INPUT[^>]*class\s*=\s*["']?Vertices["']?[^>]*value\s*=\s*"([^"]*)"/i);
  if (!vertsMatch) throw new Error('Balise Vertices introuvable dans le fichier HTML McCooey');

  const vertices = vertsMatch[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((tuple) => {
      const parts = tuple.split(/\s+/).filter(Boolean);
      if (parts.length < 3) throw new Error(`Sommet invalide : "${tuple}"`);
      return [
        evalToken(parts[0], constants),
        evalToken(parts[1], constants),
        evalToken(parts[2], constants),
      ];
    });

  const facesMatch = html.match(/<INPUT[^>]*class\s*=\s*["']?Faces["']?[^>]*value\s*=\s*"([^"]*)"/i);
  if (!facesMatch) throw new Error('Balise Faces introuvable dans le fichier HTML McCooey');

  const faces = facesMatch[1]
    .split(',')
    .map((chunk) =>
      chunk
        .trim()
        .split(/\s+/)
        .filter((tok) => /^\d+$/.test(tok))
        .map((tok) => parseInt(tok, 10))
    )
    .filter((f) => f.length >= 3);

  return finalizePolyhedron(name, vertices, faces, normalizeRadius);
}

export function parseMcCooeyTXT(text, { normalizeRadius = 1.0 } = {}) {
  const lines = text.split(/\r?\n/);
  const constants = new Map();
  const verticesMap = new Map();
  const faces = [];
  let name = 'Custom Polyhedron';
  let inFaces = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (
      name === 'Custom Polyhedron' &&
      !inFaces &&
      constants.size === 0 &&
      verticesMap.size === 0 &&
      !/^C\d+\s*=/.test(line) &&
      !/^V\d+\s*=/.test(line) &&
      !/^Faces\s*:/i.test(line)
    ) {
      name = line;
      continue;
    }

    if (/^Faces\s*:/i.test(line)) {
      inFaces = true;
      continue;
    }

    if (!inFaces) {
      const cMatch = line.match(/^(C\d+)\s*=\s*([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)/);
      if (cMatch) {
        constants.set(cMatch[1], parseFloat(cMatch[2]));
        continue;
      }

      const vMatch = line.match(/^V(\d+)\s*=\s*\(\s*([^,]+),\s*([^,]+),\s*([^)]+)\)/);
      if (vMatch) {
        const idx = parseInt(vMatch[1], 10);
        const coords = [vMatch[2], vMatch[3], vMatch[4]].map((tok) => evalToken(tok.trim(), constants));
        verticesMap.set(idx, coords);
        continue;
      }
    } else {
      const fMatch = line.match(/\{\s*([^}]+)\s*\}/);
      if (fMatch) {
        const indices = fMatch[1]
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !Number.isNaN(n));
        if (indices.length >= 3) {
          faces.push(indices);
        }
      }
    }
  }

  if (verticesMap.size < 4 || faces.length < 4) throw new Error('Ni sommets ni faces dans ce fichier : ce n’est pas un polyèdre McCooey.');
  const maxIdx = Math.max(...verticesMap.keys());
  const vertices = [];
  for (let i = 0; i <= maxIdx; i++) {
    const v = verticesMap.get(i);
    if (!v) throw new Error(`Sommet V${i} manquant dans le fichier McCooey`);
    vertices.push(v);
  }

  return finalizePolyhedron(name, vertices, faces, normalizeRadius);
}

function finalizePolyhedron(name, vertices, faces, normalizeRadius) {
  let cx = 0, cy = 0, cz = 0;
  for (const v of vertices) {
    cx += v[0]; cy += v[1]; cz += v[2];
  }
  cx /= vertices.length; cy /= vertices.length; cz /= vertices.length;

  let maxR = 0;
  for (const v of vertices) {
    v[0] -= cx; v[1] -= cy; v[2] -= cz;
    const r = Math.hypot(v[0], v[1], v[2]);
    if (r > maxR) maxR = r;
  }

  if (normalizeRadius > 0 && maxR > 0) {
    const scale = normalizeRadius / maxR;
    for (const v of vertices) {
      v[0] *= scale; v[1] *= scale; v[2] *= scale;
    }
  }

  // Away from the centre: right for most polyhedra, and all there is to do when the surface has no inside
  const outwards = faces.map((f) => {
    const normal = computePolygonNormal(vertices, f);
    const centroid = computePolygonCentroid(vertices, f);
    const dot = normal[0] * centroid[0] + normal[1] * centroid[1] + normal[2] * centroid[2];
    return dot < 0 ? [...f].reverse() : f;
  });
  const oriented = isCoherent(outwards) ? outwards : orientCoherently(vertices, faces) || outwards;

  return { name, vertices, faces: oriented };
}

function evalToken(tok, constants) {
  let sign = 1;
  let clean = tok;
  if (clean.startsWith('-')) {
    sign = -1;
    clean = clean.slice(1).trim();
  } else if (clean.startsWith('+')) {
    clean = clean.slice(1).trim();
  }
  if (constants.has(clean)) {
    return sign * constants.get(clean);
  }
  const num = parseFloat(clean);
  if (Number.isNaN(num)) {
    throw new Error(`Coordonnée inconnue "${tok}"`);
  }
  return sign * num;
}

export function computePolygonCentroid(vertices, indices) {
  let x = 0, y = 0, z = 0;
  for (const idx of indices) {
    const v = vertices[idx];
    x += v[0]; y += v[1]; z += v[2];
  }
  const n = indices.length;
  return [x / n, y / n, z / n];
}

export function computePolygonNormal(vertices, indices) {
  let nx = 0, ny = 0, nz = 0;
  const n = indices.length;
  for (let i = 0; i < n; i++) {
    const a = vertices[indices[i]];
    const b = vertices[indices[(i + 1) % n]];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

import { getBuiltinCatalog, getBuiltinPolyhedra } from './builtinPolyhedra.js';

let catalogPromise = null;
const polyCache = new Map();

function getBaseUrl() {
  try {
    return import.meta.env?.BASE_URL || './';
  } catch {
    return './';
  }
}

/** Thumbnail of a built-in or user-imported polyhedron, as a data URL ('' outside a browser). */
export function renderPolyThumbDataURL(poly) {
  if (!poly?.vertices?.length || !poly?.faces?.length || typeof document === 'undefined') return '';
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d').putImageData(new ImageData(renderPolyThumb(poly, size), size), 0, 0);
  return canvas.toDataURL('image/png');
}

/** References of a polyhedron, then those given for its whole category: [{ text, url? }] */
export function referencesOf(catalog, id) {
  const fromCategories = (catalog?.categories || []).filter((c) => c.items.includes(id)).flatMap((c) => c.references || []);
  const all = [...(catalog?.entries?.[id]?.references || []), ...fromCategories];
  return all.filter((r, i) => all.findIndex((o) => o.text === r.text) === i);
}

function normalizeCatalogPayload(data, isLocalMirror) {
  const baseUrl = getBaseUrl();
  if (data && data.version === 2 && Array.isArray(data.categories) && data.entries) {
    const entries = {};
    for (const [id, entry] of Object.entries(data.entries)) {
      const thumb = entry.thumb
        ? entry.thumb.replace(/^\.\//, baseUrl)
        : null;
      entries[id] = { ...entry, thumb };
    }
    return {
      categories: data.categories,
      entries,
      totalCount: Object.keys(entries).length,
      isLocalMirror,
    };
  }

  // Fallback for flat array (builtin catalog)
  const arr = Array.isArray(data) ? data : [];
  const builtins = getBuiltinPolyhedra();
  const byCat = new Map();
  const entries = {};
  for (const item of arr) {
    const thumb = builtins[item.id]?.poly ? renderPolyThumbDataURL(builtins[item.id].poly) : null;
    entries[item.id] = { ...item, label: item.name, thumb };
    if (!byCat.has(item.category)) byCat.set(item.category, []);
    byCat.get(item.category).push(item.id);
  }
  const categories = [...byCat.entries()].map(([title, items]) => ({
    id: title.replace(/\s+/g, '_'),
    title,
    items,
  }));
  return {
    categories,
    entries,
    totalCount: arr.length,
    isLocalMirror: false,
  };
}

export async function loadCatalog() {
  if (!catalogPromise) {
    const baseUrl = getBaseUrl();
    catalogPromise = fetch(`${baseUrl}polyhedra-data/catalog.json`)
      .then((res) => {
        if (!res.ok) throw new Error('polyhedra-data catalog not found');
        return res.json();
      })
      .then((data) => normalizeCatalogPayload(data, true))
      .catch(() =>
        fetch(`${baseUrl}dmccooey/catalog.json`)
          .then((res) => {
            if (!res.ok) throw new Error('local catalog not found');
            return res.json();
          })
          .then((data) => normalizeCatalogPayload(data, true))
          .catch(() => normalizeCatalogPayload(getBuiltinCatalog(), false))
      );
  }
  return catalogPromise;
}

export async function loadLocalPolyhedron(id) {
  if (polyCache.has(id)) return polyCache.get(id);
  const baseUrl = getBaseUrl();
  // 1. Prefer pure-JSON dataset (available on GitHub Pages & all clones)
  try {
    const res = await fetch(`${baseUrl}polyhedra-data/geom/${id}.json`);
    if (res.ok) {
      const data = await res.json();
      const parsed = finalizePolyhedron(data.name || id, data.vertices, data.faces, 1.0);
      if (data.references) parsed.references = data.references;
      polyCache.set(id, parsed);
      return parsed;
    }
  } catch {
    /* fallback to local HTML mirror */
  }
  // 2. Fallback to local McCooey HTML mirror
  try {
    const res = await fetch(`${baseUrl}dmccooey/polyhedra/${id}.html`);
    if (res.ok) {
      const html = await res.text();
      const parsed = parseMcCooeyHTML(html);
      polyCache.set(id, parsed);
      return parsed;
    }
  } catch {
    /* fallback to built-in */
  }
  const builtins = getBuiltinPolyhedra();
  if (builtins[id]) {
    polyCache.set(id, builtins[id].poly);
    return builtins[id].poly;
  }
  throw new Error(`Polyèdre "${id}" introuvable (importe son .txt / .html depuis dmccooey.com)`);
}
