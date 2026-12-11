#!/usr/bin/env node
/**
 * Renders the thumbnail of every example into public/examples/<id>.webp,
 * for the examples window.
 *
 *   npm run dev                                   # in another terminal
 *   node scripts/render-example-thumbs.mjs [url] [--only id1,id2] [--missing]
 *
 * url defaults to http://localhost:5173/. --missing renders only the examples
 * that have no thumbnail yet. Needs ImageMagick (magick) for the WebP.
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESETS } from '../src/dsl.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'examples');
const args = process.argv.slice(2);
const url = args.find((a) => /^https?:/.test(a)) || 'http://localhost:5173/';
const onlyArg = args[args.indexOf('--only') + 1];
const only = args.includes('--only') ? new Set(onlyArg.split(',')) : null;
const missing = args.includes('--missing');
const SIZE = 200;

mkdirSync(outDir, { recursive: true });
const todo = PRESETS.filter(
  (p) => (!only || only.has(p.id)) && (!missing || !existsSync(join(outDir, `${p.id}.webp`))),
);
if (todo.length === 0) {
  console.log('Nothing to render.');
  process.exit(0);
}

const tmp = mkdtempSync(join(tmpdir(), 'thumbs-'));
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1300, height: 900 }, colorScheme: 'dark' });
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.addInitScript(() => {
  localStorage.setItem('polyhedra_studio_lang_v1', 'fr');
  localStorage.setItem('polyhedra_studio_preset_keep_v1', '0');
});
await page.goto(url);
await page.waitForFunction(() => /\d/.test(document.querySelector('#catalog-count')?.textContent || ''));
// only the 3D model in the picture: the overlays of the viewport go away
await page.addStyleTag({
  content: '#viewport * { visibility: hidden !important } #viewport canvas { visibility: visible !important }',
});

for (const p of todo) {
  await page.evaluate((id) => {
    const status = document.getElementById('status-bar');
    status.textContent = '';
    const select = document.getElementById('preset-select');
    select.value = id;
    select.dispatchEvent(new Event('change'));
  }, p.id);
  await page.waitForFunction(() => document.getElementById('status-bar').textContent !== '', null, {
    timeout: 60000,
  });
  await page.waitForTimeout(1200); // textures and the environment map
  const png = join(tmp, `${p.id}.png`);
  await page.locator('#viewport canvas').first().screenshot({ path: png });
  const out = join(outDir, `${p.id}.webp`);
  // a centred square, slightly zoomed in, then reduced
  execFileSync('magick', [
    png,
    '-gravity', 'center',
    '-crop', '%[fx:min(w,h)*0.86]x%[fx:min(w,h)*0.86]+0+0', '+repage',
    '-resize', `${SIZE}x${SIZE}`,
    '-quality', '82',
    out,
  ]);
  console.log('✓', p.id);
}

await browser.close();
rmSync(tmp, { recursive: true, force: true });
