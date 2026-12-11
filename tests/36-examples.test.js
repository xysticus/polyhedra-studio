import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { PRESETS } from '../src/dsl.js';

const DIR = new URL('../public/examples/', import.meta.url);

test('36.1 every example has its thumbnail, and no thumbnail is left without an example', () => {
  const missing = PRESETS.filter((p) => !existsSync(new URL(`${p.id}.webp`, DIR))).map((p) => p.id);
  assert.deepEqual(missing, [], 'run: node scripts/render-example-thumbs.mjs <url> --missing');
  const ids = new Set(PRESETS.map((p) => `${p.id}.webp`));
  const orphans = readdirSync(DIR).filter((f) => !ids.has(f));
  assert.deepEqual(orphans, []);
  for (const p of PRESETS) {
    const size = statSync(new URL(`${p.id}.webp`, DIR)).size;
    assert.ok(size > 1000 && size < 60000, `${p.id}.webp: ${size} bytes`);
  }
});

test('36.2 examples have distinct ids, usable as file names', () => {
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  for (const p of PRESETS) assert.match(p.id, /^[a-z0-9_]+$/i, p.id);
});
