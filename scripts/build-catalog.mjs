/**
 * Builds the clean, pure-data polyhedra dataset in public/polyhedra-data/:
 * - catalog.json: exact hierarchy & ordering of https://dmccooey.com/polyhedra/
 * - geom/<id>.json: pure mathematical coordinates { name, vertices, faces, references }
 * - thumbs/<id>.png: precomputed thumbnails
 *
 * Uses the local mirror in public/dmccooey/polyhedra/ (kept gitignored) and
 * extracts all References/attributions per David McCooey's explicit permission.
 */

import fs from 'node:fs';
import path from 'node:path';
import { parseMcCooeyHTML } from '../src/mccooey.js';
import { isConvex } from '../src/morph.js';
import { renderPolyThumb } from '../src/polyThumb.js';
import { encodePNG } from './png.mjs';
import { variantLinks, dualLink } from './mccooey-links.mjs';

const rootDir = path.resolve(import.meta.dirname, '..');
const polyDir = path.join(rootDir, 'public/dmccooey/polyhedra');
const outRoot = path.join(rootDir, 'public/polyhedra-data');
const geomDir = path.join(outRoot, 'geom');
const thumbsDir = path.join(outRoot, 'thumbs');
const outCatalog = path.join(outRoot, 'catalog.json');

fs.mkdirSync(geomDir, { recursive: true });
fs.mkdirSync(thumbsDir, { recursive: true });

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', oslash: 'ø', Oslash: 'Ø', szlig: 'ß', aelig: 'æ', ccedil: 'ç', scaron: 'š', ndash: '–', mdash: '—' };
const ACCENTS = { uml: '\u0308', acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', cedil: '\u0327', caron: '\u030c' };

function decodeEntities(str) {
  return str
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z])(uml|acute|grave|circ|tilde|cedil|caron);/gi, (_, c, a) => (c + ACCENTS[a]).normalize('NFC'))
    .replace(/&(\w+);/g, (m, n) => NAMED[n] ?? m)
    .replace(/\s+/g, ' ')
    .replace(/ ([.,;:)\]])/g, '$1')
    .replace(/([([]) /g, '$1')
    .trim();
}

/** References of a page: [{ text, url? }] */
function extractReferences(html) {
  const refSection = html.match(/References:\s*<\/TD>([\s\S]*?)<\/TABLE>/i);
  if (!refSection) return [];
  return [...refSection[1].matchAll(/<TD[^>]*>\[\d+\]<\/TD>\s*<TD[^>]*>([\s\S]*?)<\/TD>/gi)].map(([, cell]) => {
    const href = cell.match(/<A\s[^>]*?href\s*=\s*"?([^"\s>]+)/i)?.[1];
    return { text: decodeEntities(cell), ...(href ? { url: new URL(href, 'https://dmccooey.com/polyhedra/').href } : {}) };
  }).filter((r) => r.text);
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

// 3. Parse each placed polyhedron -> pure JSON geometry + thumbnails
const THUMB_SIZE = 128;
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
  fs.writeFileSync(path.join(thumbsDir, `${id}.png`), encodePNG(renderPolyThumb(parsed, THUMB_SIZE), THUMB_SIZE));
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
    thumb: `./polyhedra-data/thumbs/${id}.png`,
  };
  if (isConvex(geomPayload)) entry.convex = true; // what POLYHEDRA::morph takes
  if (references.length > 0) entry.references = references;
  entriesMap.set(id, entry);
}

// 4. Remove stale geometry / thumbnails of polyhedra that are no longer listed.
let removed = 0;
for (const [dir, ext] of [[geomDir, '.json'], [thumbsDir, '.png']]) {
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(ext) || !keep.has(f.slice(0, -ext.length))) {
      fs.unlinkSync(path.join(dir, f));
      removed++;
    }
  }
}

const nonEmptyCategories = categories
  .filter((c) => c.items.length > 0)
  .map(({ id, title, items }) => {
    // References given on the category page for all its polyhedra: those that it repeats from some of them are not
    const pages = [...new Set([id, ...(SUBPAGES[id] || [])])];
    const given = new Set(items.flatMap((i) => (entriesMap.get(i)?.references || []).map((r) => r.text)));
    const references = pages.flatMap((p) => extractReferences(readHtml(p)))
      .filter((r, i, all) => !given.has(r.text) && all.findIndex((o) => o.text === r.text) === i);
    return { id, title, items, ...(references.length ? { references } : {}) };
  });

const catalog = {
  version: 2,
  attribution: 'Geometric coordinates courtesy of David I. McCooey (https://dmccooey.com/polyhedra/)',
  categories: nonEmptyCategories,
  entries: Object.fromEntries(entriesMap.entries()),
};

fs.writeFileSync(outCatalog, JSON.stringify(catalog), 'utf8');
console.log(
  `Exported ${geomCount} pure-JSON polyhedra (${refCount} with references) + thumbnails across ${nonEmptyCategories.length} categories -> ${outRoot}`
);
if (removed) console.log(`Removed ${removed} stale files.`);
if (duplicates.length) console.warn(`Polyhedra listed in several category tables (first kept):\n  ${duplicates.join('\n  ')}`);
if (sharedVariants.length) console.log(`Variants listed in two categories:\n  ${sharedVariants.join('\n  ')}`);
