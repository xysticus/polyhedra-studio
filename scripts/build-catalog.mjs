/**
 * Builds the hierarchical McCooey catalog (respecting the exact category hierarchy
 * and ordering of https://dmccooey.com/polyhedra/index.html) and precomputes
 * lightweight 64x64 SVG thumbnails for every polyhedron in public/dmccooey/thumbs/.
 */

import fs from 'node:fs';
import path from 'node:path';
import { parseMcCooeyHTML } from '../src/mccooey.js';

const rootDir = path.resolve(import.meta.dirname, '..');
const polyDir = path.join(rootDir, 'public/dmccooey/polyhedra');
const thumbsDir = path.join(rootDir, 'public/dmccooey/thumbs');
const outFile = path.join(rootDir, 'public/dmccooey/catalog.json');

fs.mkdirSync(thumbsDir, { recursive: true });

function decodeEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

// Subtle palette by face polygon side count
const SIDE_BASE_RGB = {
  3: [232, 118, 92],
  4: [242, 178, 76],
  5: [96, 165, 250],
  6: [74, 212, 158],
  8: [167, 139, 250],
  10: [244, 114, 182],
};

function faceBaseRGB(sides) {
  return SIDE_BASE_RGB[sides] || [148, 163, 184];
}

/**
 * Render a fast, crisp 64x64 orthographic SVG thumbnail of a parsed polyhedron.
 */
function renderPolySVG(poly) {
  const yaw = (28 * Math.PI) / 180;
  const pitch = (22 * Math.PI) / 180;
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch), sinP = Math.sin(pitch);

  const projVerts = poly.vertices.map(([x, y, z]) => {
    // Rotate around Y (yaw), then X (pitch)
    const x1 = x * cosY + z * sinY;
    const z1 = -x * sinY + z * cosY;
    const y2 = y * cosP - z1 * sinP;
    const z2 = y * sinP + z1 * cosP;
    return [x1, y2, z2];
  });

  // Fit tightly into 64x64 with 4px padding
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of projVerts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(maxX - minX, maxY - minY, 1e-4);
  const scale = 54 / span;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;

  // Directional studio light
  const lx = 0.42, ly = 0.62, lz = 0.66;

  const drawFaces = [];
  for (const face of poly.faces) {
    if (face.length < 3) continue;
    const v0 = projVerts[face[0]];
    const v1 = projVerts[face[1]];
    const v2 = projVerts[face[2]];
    const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
    const bx = v2[0] - v0[0], by = v2[1] - v0[1], bz = v2[2] - v0[2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen; ny /= nLen; nz /= nLen;

    // Back-face cull strongly backward faces (keeps star/non-convex readable)
    if (nz < -0.15) continue;

    let zAvg = 0;
    for (const idx of face) zAvg += projVerts[idx][2];
    zAvg /= face.length;

    const ndotl = Math.max(0.28, Math.min(1.05, 0.35 + Math.abs(nx * lx + ny * ly + nz * lz) * 0.72));
    const [r0, g0, b0] = faceBaseRGB(face.length);
    const r = Math.min(255, Math.round(r0 * ndotl));
    const g = Math.min(255, Math.round(g0 * ndotl));
    const b = Math.min(255, Math.round(b0 * ndotl));

    const pts = face
      .map((idx) => {
        const [vx, vy] = projVerts[idx];
        const sx = (32 + (vx - cx) * scale).toFixed(1);
        const sy = (32 - (vy - cy) * scale).toFixed(1);
        return `${sx},${sy}`;
      })
      .join(' ');

    drawFaces.push({ zAvg, pts, fill: `rgb(${r},${g},${b})` });
  }

  // Painter's algorithm: back to front
  drawFaces.sort((a, b) => a.zAvg - b.zAvg);

  const polysSvg = drawFaces
    .map((f) => `<polygon points="${f.pts}" fill="${f.fill}" stroke="#0f172a" stroke-width="0.55" stroke-linejoin="round"/>`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${polysSvg}</svg>`;
}

// 1. Index all valid polyhedron HTML files and precompute their SVG thumbnails
const allFiles = fs.readdirSync(polyDir).filter((f) => f.endsWith('.html')).sort();
const entriesMap = new Map();
let thumbCount = 0;

for (const file of allFiles) {
  const html = fs.readFileSync(path.join(polyDir, file), 'utf8');
  const vertsMatch = html.match(/<INPUT[^>]*class\s*=\s*["']?Vertices["']?[^>]*value\s*=\s*"([^"]*)"/i);
  const facesMatch = html.match(/<INPUT[^>]*class\s*=\s*["']?Faces["']?[^>]*value\s*=\s*"([^"]*)"/i);
  if (!vertsMatch || !facesMatch) continue;

  const id = file.replace(/\.html$/i, '');
  const titleMatch = html.match(/<TITLE>([^<]+)<\/TITLE>/i);
  const name = titleMatch ? decodeEntities(titleMatch[1]) : id;

  const catMatch = html.match(/<TD[^>]*align=center[^>]*><A[^>]*><B>([^<]+)<\/B><\/A><\/TD>/i);
  const category = catMatch ? decodeEntities(catMatch[1]) : 'Other';

  const countsMatch = html.match(/<INPUT[^>]*class\s*=\s*["']?Counts["']?[^>]*value\s*=\s*"([^"]*)"/i);
  let vertexCount = 0;
  let faceCount = 0;
  if (countsMatch) {
    const parts = countsMatch[1].trim().split(/\s+/).map(Number);
    if (parts.length >= 3) {
      vertexCount = parts[1];
      faceCount = parts[2];
    }
  }

  const sidesSet = new Set();
  for (const chunk of facesMatch[1].split(',')) {
    const tokens = chunk.trim().split(/\s+/).filter((t) => /^\d+$/.test(t));
    if (tokens.length >= 3) sidesSet.add(tokens.length);
  }
  const sides = [...sidesSet].sort((a, b) => a - b);

  // Precompute SVG thumbnail
  let thumb = null;
  try {
    const parsed = parseMcCooeyHTML(html);
    const svg = renderPolySVG(parsed);
    fs.writeFileSync(path.join(thumbsDir, `${id}.svg`), svg, 'utf8');
    thumb = `./dmccooey/thumbs/${id}.svg`;
    thumbCount++;
  } catch {
    // Skip thumbnail if parsing fails on exotic file
  }

  entriesMap.set(id, { id, name, label: name, category, vertexCount, faceCount, sides, thumb });
}

// 2. Parse exact McCooey hierarchy & ordering from index.html (+ category pages)
const indexHtml = fs.readFileSync(path.join(polyDir, 'index.html'), 'utf8');
let depth = 0;
const tokens = indexHtml.match(/<\/?TABLE\b[^>]*>|<A\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/A>/gi) || [];

const categories = [];
let currentCat = null;
const placedIds = new Set();

for (const tok of tokens) {
  if (/^<TABLE/i.test(tok)) {
    depth++;
  } else if (/^<\/TABLE/i.test(tok)) {
    depth--;
  } else {
    const m = tok.match(/href="([^"]+)"[^>]*>([\s\S]*?)<\/A>/i);
    if (!m) continue;
    const href = m[1];
    const label = decodeEntities(m[2]);
    const id = href.replace(/\.html$/i, '');

    if (depth === 1) {
      currentCat = { id, title: label, href, items: [] };
      categories.push(currentCat);
    } else if (depth >= 2 && currentCat && entriesMap.has(id)) {
      if (!currentCat.items.includes(id)) {
        currentCat.items.push(id);
        placedIds.add(id);
        // Preserve McCooey display label (e.g. "U25: Truncated Icosahedron")
        const entry = entriesMap.get(id);
        if (entry && label) {
          entry.label = label;
          entry.category = currentCat.title;
        }
      }
    }
  }
}

// For categories whose polyhedra are listed on their dedicated Category.html page
for (const cat of categories) {
  const catPath = path.join(polyDir, cat.href);
  if (!fs.existsSync(catPath)) continue;
  const catHtml = fs.readFileSync(catPath, 'utf8');
  const linkMatches = catHtml.matchAll(/<A\s+href="([^"]+\.html)"[^>]*>([\s\S]*?)<\/A>/gi);
  for (const m of linkMatches) {
    const id = m[1].replace(/\.html$/i, '');
    if (!entriesMap.has(id)) continue;
    if (!cat.items.includes(id)) {
      cat.items.push(id);
      placedIds.add(id);
      const entry = entriesMap.get(id);
      const lbl = decodeEntities(m[2]);
      if (entry && lbl && entry.label === entry.name) {
        entry.label = lbl;
      }
      if (entry && entry.category === 'Other') {
        entry.category = cat.title;
      }
    }
  }
}

// Catch any remaining polyhedra not referenced by index.html or category pages
const unplaced = [];
for (const id of entriesMap.keys()) {
  if (!placedIds.has(id)) unplaced.push(id);
}
if (unplaced.length > 0) {
  categories.push({ id: 'More', title: 'Autres polyèdres', items: unplaced });
}

// Remove empty categories (pure info pages without polyhedra)
const nonEmptyCategories = categories
  .filter((c) => c.items.length > 0)
  .map(({ id, title, items }) => ({ id, title, items }));

const entriesObj = Object.fromEntries(entriesMap.entries());
const catalog = {
  version: 2,
  categories: nonEmptyCategories,
  entries: entriesObj,
};

fs.writeFileSync(outFile, JSON.stringify(catalog), 'utf8');
console.log(
  `Indexed ${entriesMap.size} polyhedra across ${nonEmptyCategories.length} McCooey categories (${thumbCount} SVG thumbs) -> ${outFile}`
);
