/**
 * Builds the clean, pure-data polyhedra dataset in public/polyhedra-data/:
 * - catalog.json: exact hierarchy & ordering of https://dmccooey.com/polyhedra/
 * - geom/<id>.json: pure mathematical coordinates { name, vertices, faces, references }
 * - thumbs/<id>.svg: precomputed lightweight 64x64 SVG thumbnails
 *
 * Uses the local mirror in public/dmccooey/polyhedra/ (kept gitignored) and
 * extracts all References/attributions per David McCooey's explicit permission.
 */

import fs from 'node:fs';
import path from 'node:path';
import { parseMcCooeyHTML } from '../src/mccooey.js';
import { variantLinks, dualLink } from './mccooey-links.mjs';

const rootDir = path.resolve(import.meta.dirname, '..');
const polyDir = path.join(rootDir, 'public/dmccooey/polyhedra');
const outRoot = path.join(rootDir, 'public/polyhedra-data');
const geomDir = path.join(outRoot, 'geom');
const thumbsDir = path.join(outRoot, 'thumbs');
const outCatalog = path.join(outRoot, 'catalog.json');

fs.mkdirSync(geomDir, { recursive: true });
fs.mkdirSync(thumbsDir, { recursive: true });

function decodeEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&Uuml;/g, 'Ü')
    .replace(/&uuml;/g, 'ü')
    .replace(/&ouml;/g, 'ö')
    .replace(/&auml;/g, 'ä')
    .replace(/&eacute;/g, 'é')
    .replace(/&scaron;/g, 'š')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractReferences(html) {
  const refs = [];
  const refSection = html.match(/References:\s*<\/TD>([\s\S]*?)<\/TABLE>/i);
  if (!refSection) return refs;
  const rows = refSection[1].matchAll(/<TD[^>]*>\[\d+\]<\/TD>\s*<TD[^>]*>([\s\S]*?)<\/TD>/gi);
  for (const m of rows) {
    const clean = decodeEntities(m[1]);
    if (clean) refs.push(clean);
  }
  return refs;
}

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

function renderPolySVG(poly) {
  const yaw = (28 * Math.PI) / 180;
  const pitch = (22 * Math.PI) / 180;
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch), sinP = Math.sin(pitch);

  const projVerts = poly.vertices.map(([x, y, z]) => {
    const x1 = x * cosY + z * sinY;
    const z1 = -x * sinY + z * cosY;
    const y2 = y * cosP - z1 * sinP;
    const z2 = y * sinP + z1 * cosP;
    return [x1, y2, z2];
  });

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
    if (nz < -0.15) continue;

    let zAvg = 0;
    for (const idx of face) zAvg += projVerts[idx][2];
    zAvg /= face.length;

    const ndotl = Math.max(0.28, Math.min(1.05, 0.35 + Math.abs(nx * lx + ny * ly + nz * lz) * 0.72));
    const [r0, g0, b0] = faceBaseRGB(face.length);
    const r = Math.min(255, Math.round(r0 * ndotl));
    const g = Math.min(255, Math.round(g0 * ndotl));
    const b = Math.min(255, Math.round(b0 * ndotl));
    const hex = `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;

    const pts = face
      .map((idx) => {
        const [vx, vy] = projVerts[idx];
        const sx = Math.round((32 + (vx - cx) * scale) * 10) / 10;
        const sy = Math.round((32 - (vy - cy) * scale) * 10) / 10;
        return `${sx},${sy}`;
      })
      .join(' ');

    drawFaces.push({ zAvg, pts, hex });
  }

  drawFaces.sort((a, b) => a.zAvg - b.zAvg);

  const polysSvg = drawFaces
    .map((f) => `<polygon points="${f.pts}" fill="${f.hex}"/>`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" stroke="#0f172a" stroke-width=".55" stroke-linejoin="round">${polysSvg}</svg>`;
}

// 1. Read the category list (and its order) from the main index page.
const readHtml = (name) => fs.readFileSync(path.join(polyDir, `${name}.html`), 'utf8');

// Pages that carry descriptions and charts without which their polyhedra lose
// their meaning (tables of symmetry types): left out, as suggested by D. McCooey.
const EXCLUDED_CATEGORIES = new Set([
  'Simplest',
  'SymmetricCanonicals',
  'SymmetricSelfDuals',
  'ImproperSelfDuals',
]);
// Category pages that are only an index to sub-pages listing the polyhedra.
const SUBPAGES = { Johnson: [1, 2, 3, 4, 5].map((n) => `JohnsonPage${n}`) };

const indexHtml = readHtml('index');
let depth = 0;
const categoryDefs = [];
for (const m of indexHtml.matchAll(/<\/?TABLE\b[^>]*>|<A\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/A>/gi)) {
  if (/^<TABLE/i.test(m[0])) depth++;
  else if (/^<\/TABLE/i.test(m[0])) depth--;
  else if (depth === 1) {
    const id = m[1].replace(/\.html$/i, '');
    if (!EXCLUDED_CATEGORIES.has(id)) categoryDefs.push({ id, title: decodeEntities(m[2]) });
  }
}

// "(Page 2)" categories only exist because of the pagination of McCooey's site:
// merge them into their first page.
for (const def of [...categoryDefs]) {
  const base = def.id.replace(/Page2$/, '');
  if (base !== def.id && categoryDefs.some((c) => c.id === base)) {
    SUBPAGES[base] = [...(SUBPAGES[base] || [base]), def.id];
    categoryDefs.splice(categoryDefs.indexOf(def), 1);
  }
}

// Pages that are not polyhedra: categories, their sub-pages and the excluded ones.
const nonPolyhedronPages = new Set([
  'index',
  ...EXCLUDED_CATEGORIES,
  ...categoryDefs.map((c) => c.id),
  ...Object.values(SUBPAGES).flat(),
]);

// 2. Membership: a polyhedron belongs to the category page whose table shows it.
// Table entries are the links placed right under a 3D viewer; any other link in
// the page text (cross-references, navigation) is ignored.
const TABLE_LINK = /<BR>\s*<CENTER>\s*<A\s+href="([^"]+)\.html"[^>]*>([\s\S]*?)<\/A>/gi;
const owner = new Map(); // polyhedron id -> { category, label }
const categories = [];
const duplicates = [];
for (const def of categoryDefs) {
  const cat = { ...def, items: [] };
  for (const page of SUBPAGES[def.id] || [def.id]) {
    for (const m of readHtml(page).matchAll(TABLE_LINK)) {
      const id = m[1];
      if (nonPolyhedronPages.has(id) || !fs.existsSync(path.join(polyDir, `${id}.html`))) continue;
      if (owner.has(id)) {
        duplicates.push(`${id}: ${owner.get(id).category.id} / ${def.id}`);
        continue;
      }
      owner.set(id, { category: cat, label: decodeEntities(m[2]) });
      cat.items.push(id);
    }
  }
  categories.push(cat);
}

// 2b. Variants ("version 3", "canonical form"…, and the dual of a variant) are
// reached through buttons of a listed page: they join the category of their
// origin, right after it.
const sharedVariants = [];
const variantOf = new Map(); // variant id -> id of the listed polyhedron it comes from
const pageExists = (id) => fs.existsSync(path.join(polyDir, `${id}.html`));
for (const cat of categories) {
  const withVariants = [];
  for (const rootId of cat.items) {
    withVariants.push(rootId);
    const queue = [{ id: rootId, isVariant: false }];
    while (queue.length) {
      const { id, isVariant } = queue.shift();
      const html = readHtml(id);
      const next = variantLinks(html).map((v) => v.id);
      const dual = isVariant ? dualLink(html) : null;
      if (dual) next.push(dual);
      for (const vid of next) {
        if (nonPolyhedronPages.has(vid) || !pageExists(vid)) continue;
        if (owner.has(vid)) {
          // A variant reachable from polyhedra of two categories is compatible with
          // both: it is listed in each (its entry keeps the first category).
          if (variantOf.has(vid) && owner.get(vid).category !== cat && !withVariants.includes(vid)) {
            withVariants.push(vid);
            sharedVariants.push(`${vid}: ${owner.get(vid).category.id} / ${cat.id}`);
          }
          continue;
        }
        owner.set(vid, { category: cat, label: null });
        variantOf.set(vid, rootId);
        withVariants.push(vid);
        queue.push({ id: vid, isVariant: true });
      }
    }
  }
  cat.items = withVariants;
}

// 3. Parse each placed polyhedron -> pure JSON geometry + SVG thumbs
const entriesMap = new Map();
let geomCount = 0;
let refCount = 0;
const keep = new Set();

for (const [id, { category, label }] of owner) {
  const html = readHtml(id);
  const titleMatch = html.match(/<TITLE>([^<]+)<\/TITLE>/i);
  const name = titleMatch ? decodeEntities(titleMatch[1]) : id;
  const references = extractReferences(html);

  let parsed;
  try {
    parsed = parseMcCooeyHTML(html);
  } catch (err) {
    console.warn(`Skipped ${id}: ${err.message}`);
    category.items.splice(category.items.indexOf(id), 1);
    continue;
  }
  if (references.length > 0) refCount++;

  const sides = [...new Set(parsed.faces.map((f) => f.length))].sort((a, b) => a - b);

  // Round coordinates to 7 decimals for compact exact JSON
  const compactVerts = parsed.vertices.map((v) => [
    Math.round(v[0] * 1e7) / 1e7,
    Math.round(v[1] * 1e7) / 1e7,
    Math.round(v[2] * 1e7) / 1e7,
  ]);

  const geomPayload = { name, vertices: compactVerts, faces: parsed.faces };
  if (references.length > 0) geomPayload.references = references;
  fs.writeFileSync(path.join(geomDir, `${id}.json`), JSON.stringify(geomPayload), 'utf8');
  fs.writeFileSync(path.join(thumbsDir, `${id}.svg`), renderPolySVG(parsed), 'utf8');
  keep.add(id);
  geomCount++;

  const entry = {
    id,
    name,
    label: label || name,
    ...(variantOf.has(id) ? { variantOf: variantOf.get(id) } : {}),
    category: category.title,
    vertexCount: parsed.vertices.length,
    faceCount: parsed.faces.length,
    sides,
    thumb: `./polyhedra-data/thumbs/${id}.svg`,
  };
  if (references.length > 0) entry.references = references;
  entriesMap.set(id, entry);
}

// 4. Remove stale geometry / thumbnails of polyhedra that are no longer listed.
let removed = 0;
for (const [dir, ext] of [[geomDir, '.json'], [thumbsDir, '.svg']]) {
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith(ext) && !keep.has(f.slice(0, -ext.length))) {
      fs.unlinkSync(path.join(dir, f));
      removed++;
    }
  }
}

const nonEmptyCategories = categories
  .filter((c) => c.items.length > 0)
  .map(({ id, title, items }) => ({ id, title, items }));

const catalog = {
  version: 2,
  attribution: 'Geometric coordinates courtesy of David I. McCooey (https://dmccooey.com/polyhedra/)',
  categories: nonEmptyCategories,
  entries: Object.fromEntries(entriesMap.entries()),
};

fs.writeFileSync(outCatalog, JSON.stringify(catalog), 'utf8');
console.log(
  `Exported ${geomCount} pure-JSON polyhedra (${refCount} with references) + SVG thumbs across ${nonEmptyCategories.length} categories -> ${outRoot}`
);
if (removed) console.log(`Removed ${removed} stale files.`);
if (duplicates.length) console.warn(`Polyhedra listed in several category tables (first kept):\n  ${duplicates.join('\n  ')}`);
if (sharedVariants.length) console.log(`Variants listed in two categories:\n  ${sharedVariants.join('\n  ')}`);
