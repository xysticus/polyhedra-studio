import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, parseDSL } from '../src/dsl.js';

const html = fs.readFileSync('public/tutorial.html', 'utf8');
const codes = [...html.matchAll(/<pre>([^]*?)<\/pre>/g)].map(([, code]) => code.replace(/<\/?b>/g, ''));

test('25.1 The codes of the tutorial are valid, and the last three give the Spring presets', () => {
  assert.equal(codes.length, 8);
  for (const code of codes) parseDSL(code);
  ['spring_flowers_smooth', 'spring_flowers_raised', 'spring_flowers'].forEach((id, i) => {
    const ours = parseDSL(codes[5 + i]);
    const preset = parseDSL(PRESETS.find((p) => p.id === id).code);
    preset.faceRules = preset.faceRules.slice(0, 2); // face(*), for the other polyhedra, is not in the tutorial
    assert.deepEqual(ours, preset, id);
  });
});

test('25.2 Every picture of the tutorial exists', () => {
  const langs = ['fr', 'en', 'es', 'ca', 'pt', 'it', 'ru', 'uk', 'zh', 'ja'];
  for (const [, src] of html.matchAll(/src="(\.\/tutorial\/[^"]+)"/g)) {
    for (const file of src.includes('{lang}') ? langs.map((l) => src.replace('{lang}', l)) : [src]) {
      assert.ok(fs.existsSync(`public/${file}`), file);
    }
  }
});
