/**
 * Completes the local mirror (public/dmccooey/polyhedra/, gitignored) with the
 * variant pages ("version 2", "canonical form"…) of the polyhedra already in the
 * catalog, plus the dual of those variants. Fetches politely: one request at a
 * time, with a pause, from the public site (used with David McCooey's permission).
 *
 *   node scripts/fetch-variants.mjs [--dry]
 *
 * Then re-run `node scripts/build-catalog.mjs`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { variantLinks, dualLink } from './mccooey-links.mjs';

const rootDir = path.resolve(import.meta.dirname, '..');
const polyDir = path.join(rootDir, 'public/dmccooey/polyhedra');
const catalog = JSON.parse(fs.readFileSync(path.join(rootDir, 'public/polyhedra-data/catalog.json'), 'utf8'));
const dry = process.argv.includes('--dry');
const PAUSE_MS = 1000;
const BASE = 'https://dmccooey.com/polyhedra/';

const file = (id) => path.join(polyDir, `${id}.html`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const seeds = new Set(Object.keys(catalog.entries));
const queue = [...seeds].map((id) => ({ id, variant: false }));
const visited = new Set(seeds);
const fetched = [];
const failed = [];

while (queue.length) {
  const { id, variant } = queue.shift();
  if (!fs.existsSync(file(id))) {
    if (dry) {
      fetched.push(id);
      continue;
    }
    await sleep(PAUSE_MS);
    const res = await fetch(`${BASE}${id}.html`, { headers: { 'User-Agent': 'polyhedra-studio-mirror' } });
    if (!res.ok) {
      failed.push(`${id} (${res.status})`);
      continue;
    }
    fs.writeFileSync(file(id), await res.text(), 'utf8');
    fetched.push(id);
    console.log(`fetched ${id}`);
  }
  if (!fs.existsSync(file(id))) continue; // dry run: nothing to follow
  const html = fs.readFileSync(file(id), 'utf8');
  const next = variantLinks(html).map((v) => v.id);
  if (variant) {
    const dual = dualLink(html);
    if (dual) next.push(dual);
  }
  for (const n of next) {
    if (visited.has(n)) continue;
    visited.add(n);
    queue.push({ id: n, variant: true });
  }
}

console.log(`${dry ? 'Would fetch' : 'Fetched'} ${fetched.length} pages${failed.length ? `, ${failed.length} failed: ${failed.join(', ')}` : ''}.`);
