import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/dsl.js';
import { MATERIAL_OPTIONS, PBR_PROP_DEFS } from '../src/materials.js';
import { EDGE_OP_SCHEMAS, FACE_OP_SCHEMAS, VERTEX_OP_SCHEMAS } from '../src/visualSchema.js';
import { UI_LANGS, UI_TEXTS, translateUI } from '../src/i18n-ui.js';
import { translatedTip } from '../src/i18n-tips.js';
import { SUPPORTED_LANGS, tFieldLabel, tFieldTip, tOpTip, setLang, getLang } from '../src/i18n.js';

const SCHEMAS = [FACE_OP_SCHEMAS, EDGE_OP_SCHEMAS, VERTEX_OP_SCHEMAS];
const OTHERS = UI_LANGS.filter((l) => l !== 'fr');
const known = (text) => translateUI(text, 'zh') !== text;

test('16.1 Every interface text exists in the ten languages, with the same placeholders', () => {
  assert.deepEqual([...UI_LANGS].sort(), SUPPORTED_LANGS.map((l) => l.code).sort());
  const placeholders = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const [fr, row] of UI_TEXTS) {
    for (const lang of UI_LANGS) {
      assert.ok(row[lang], `${fr}: ${lang}`);
      assert.equal(placeholders(row[lang]), placeholders(fr), `${fr}: ${lang}`);
    }
  }
});

test('16.2 Presets, materials and menu options are translated', () => {
  for (const p of PRESETS) assert.ok(UI_TEXTS.has(p.group || p.label), p.group || p.label); // in a group, names of polyhedra
  for (const m of [...MATERIAL_OPTIONS, ...PBR_PROP_DEFS]) assert.ok(UI_TEXTS.has(m.label), m.label);
  for (const schemas of SCHEMAS) for (const schema of Object.values(schemas)) for (const f of schema.fields) {
    for (const o of f.options || []) assert.ok(known(typeof o === 'object' ? o.label : o), o.label ?? o);
  }
});

test('16.3 Parameter names and tooltips are translated', () => {
  const before = getLang();
  try {
    for (const { code: lang } of SUPPORTED_LANGS) {
      setLang(lang);
      for (const schemas of SCHEMAS) for (const [op, schema] of Object.entries(schemas)) {
        if (!['fr', 'en'].includes(lang)) assert.ok(translatedTip('op', op, lang), `${lang} op ${op}`);
        for (const f of schema.fields) {
          if (!['fr', 'en'].includes(lang) && f.type !== 'color') assert.ok(translatedTip('field', f.key, lang), `${lang} ${f.key}`);
          if (lang === 'zh' || lang === 'ru') assert.match(tFieldLabel(f.key, f.label), /[^\u0000-ɏ°’…×−]/, `${lang} ${f.key}: ${tFieldLabel(f.key, f.label)}`);
        }
      }
    }
  } finally {
    setLang(before);
  }
});

test('16.4 Finished sentences and error messages are recognized', () => {
  assert.equal(translateUI('Modèle « Étoile » chargé', 'en'), 'Model “Étoile” loaded');
  assert.equal(translateUI('Erreur import .hedra : Instruction inconnue : "foo"', 'en'), '.hedra import error: Unknown instruction: "foo"');
  assert.equal(translateUI('Supprimer la sauvegarde « Étoile » ?', 'es'), '¿Eliminar el modelo guardado «Étoile»?');
  assert.equal(translateUI("Prêt pour l'impression 3D (12.5 cm³ · 300 triangles · 1 bloc connexe).", 'en'), 'Ready for 3D printing (12.5 cm³ · 300 triangles · 1 connected piece).');
  assert.equal(translateUI('Cube — 12 faces · 3 ms', 'en'), 'Cube — 12 faces · 3 ms');
  assert.equal(translateUI('Supprimer la sauvegarde « Étoile » ?', 'fr'), 'Supprimer la sauvegarde « Étoile » ?');
});

test('16.5 No French text left out: every tr(…) literal and every thrown error is in the table', () => {
  const files = ['main', 'visualEditor', 'designSubView', 'polyPicker'].map((f) => fs.readFileSync(`src/${f}.js`, 'utf8')).join('\n');
  for (const [, , text] of files.matchAll(/\btr\((['"])((?:\\.|(?!\1).)+)\1\)/g)) assert.ok(UI_TEXTS.has(text.replaceAll("\\'", "'")), text);
  const errors = ['dsl', 'mccooey', 'engraveMotifs', 'manifoldBuilder', 'poseSolver', 'orientation', 'shapes'].map((f) => fs.readFileSync(`src/${f}.js`, 'utf8')).join('\n');
  for (const [, , raw] of errors.matchAll(/new Error\((["'`])((?:\\.|(?!\1).)+)\1\)/g)) {
    if (/not found/.test(raw)) continue; // internal, already in English
    const sample = raw.replace(/\$\{(?:[^{}]|\{[^}]*\})+\}/g, 'x').replaceAll("\\'", "'");
    assert.ok(known(sample), sample);
  }
});

test('16.6 The manual and the Hedra reference are translated in every language', async () => {
  const { LANGS, codesOf, parseTexts, renderText } = await import('../public/docs-i18n.js');
  assert.deepEqual(LANGS.map(([code]) => code), SUPPORTED_LANGS.map((l) => l.code));
  const html = ['user-manual', 'hedra-reference', 'credits', 'tutorial'].map((f) => fs.readFileSync(`public/${f}.html`, 'utf8')).join('\n');
  const french = new Map();
  for (const [, , id, inner] of html.matchAll(/<(\w+)[^>]* data-t="(\w+)"[^>]*>([^]*?)<\/\1>/g)) french.set(id, inner);

  for (const { code: lang } of SUPPORTED_LANGS) {
    if (lang === 'fr') continue;
    const texts = parseTexts(fs.readFileSync(`public/docs-i18n/${lang}.txt`, 'utf8'));
    assert.deepEqual([...texts.keys()].sort(), [...french.keys()].sort(), lang);
    for (const [id, text] of texts) {
      const codes = codesOf(french.get(id)).length;
      for (const [, n] of text.matchAll(/\{(\d+)\}/g)) assert.ok(n >= 1 && n <= codes, `${lang} ${id}: {${n}}`);
      const links = (s) => (s.match(/href="[^"]+"/g) || []).join();
      const result = renderText(text, french.get(id));
      assert.equal(links(result), links(french.get(id)), `${lang} ${id}: links`);
      assert.doesNotMatch(result.replace(/<code>[^]*?<\/code>/g, ''), /\*|`|\[|undefined/, `${lang} ${id}`);
    }
  }
});

test('16.7 No text of the documentation is left without translation', () => {
  for (const f of ['user-manual', 'hedra-reference', 'credits', 'tutorial']) {
    const body = fs.readFileSync(`public/${f}.html`, 'utf8').split('<body>')[1];
    const rest = body
      .replace(/<(\w+)[^>]* data-t="\w+"[^>]*>[^]*?<\/\1>/g, '')
      .replace(/<pre>[^]*?<\/pre>/g, '')
      .replace(/<code>[^]*?<\/code>/g, '')
      .replace(/<[^>]+>/g, '');
    assert.doesNotMatch(rest, /[A-Za-zÀ-ÿ]{2}/, f);
  }
});

test('16.8 Every operation and parameter has a tooltip, and is in the Hedra reference', () => {
  const codes = fs.readFileSync('public/hedra-reference.html', 'utf8').match(/<(code|pre)>[^]*?<\/\1>/g).join('\n');
  const before = getLang();
  const missing = [];
  try {
    for (const lang of ['fr', 'en']) {
      setLang(lang);
      for (const schemas of SCHEMAS) for (const [op, schema] of Object.entries(schemas)) {
        if (!tOpTip(op)) missing.push(`${lang} tooltip: ${op}`);
        if (!new RegExp(`\\b${op}\\(`).test(codes)) missing.push(`reference: ${op}()`);
        for (const f of schema.fields) {
          if (f.type === 'color' || f.key === 'value') continue; // value: the unnamed first argument of material()
          if (!tFieldTip(f.key)) missing.push(`${lang} tooltip: ${op}.${f.key}`);
          if (!new RegExp(`\\b${f.key}\\b`).test(codes)) missing.push(`reference: ${op}.${f.key}`);
        }
      }
    }
  } finally {
    setLang(before);
  }
  assert.deepEqual([...new Set(missing)], []);
});
