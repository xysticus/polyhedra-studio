import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPPORTED_LANGS,
  getLang,
  setLang,
  onLangChange,
  t,
  tFaceLabel,
  tOpLabel,
  tFieldLabel,
  tOpTip,
  tFieldTip,
} from '../src/i18n.js';
import {
  listSavedModels,
  saveModel,
  deleteSavedModel,
  saveDraft,
  loadDraft,
} from '../src/storage.js';
import { FACE_OP_SCHEMAS, EDGE_OP_SCHEMAS, VERTEX_OP_SCHEMAS } from '../src/visualSchema.js';

function createMockLocalStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

test('8.1 i18n: all 10 supported languages translate core keys & interpolate placeholders', () => {
  assert.equal(SUPPORTED_LANGS.length, 10);
  const origLS = globalThis.localStorage;
  globalThis.localStorage = createMockLocalStorage();
  const prevLang = getLang();

  const keysWithVars = [
    ['myModelsCount', { n: 3 }],
    ['catalogMeta', { n: 792, c: 43 }],
    ['searchResults', { q: 'cube', n: 5 }],
    ['ruleCount', { n: 2 }],
    ['statusPoseResting', { n: 4, ms: 12 }],
    ['statusPoseHanging', { ms: 8 }],
  ];
  const plainKeys = [
    'draft', 'save', 'presets', 'exportLabel', 'polyhedron',
    'vertices', 'wireframe', 'faces', 'smoothFaces', 'poseFree', 'poseResting', 'poseHanging',
  ];

  try {
    for (const { code } of SUPPORTED_LANGS) {
      setLang(code);
      assert.equal(getLang(), code);

      for (const k of plainKeys) {
        const val = t(k);
        assert.ok(typeof val === 'string' && val.length > 0 && val !== k, `[${code}] missing translation for "${k}"`);
      }

      for (const [k, vars] of keysWithVars) {
        const val = t(k, vars);
        assert.ok(!/\{[a-z]+\}/.test(val), `[${code}] unresolved placeholder in "${k}": ${val}`);
      }

      assert.ok(tFaceLabel(5, 12).includes('12'), `[${code}] tFaceLabel must include count`);
    }
  } finally {
    setLang(prevLang);
    globalThis.localStorage = origLS;
  }
});

test('8.2 i18n: op tooltips & field tooltips exist in FR and EN for every schema op/field', () => {
  const origLS = globalThis.localStorage;
  globalThis.localStorage = createMockLocalStorage();
  const prevLang = getLang();

  try {
    for (const lang of ['fr', 'en']) {
      setLang(lang);
      for (const schemaMap of [FACE_OP_SCHEMAS, EDGE_OP_SCHEMAS, VERTEX_OP_SCHEMAS]) {
        for (const [opName, schema] of Object.entries(schemaMap)) {
          const tip = tOpTip(opName);
          assert.ok(tip.length > 0, `[${lang}] missing op tip for "${opName}"`);
          const lbl = tOpLabel(opName, schema.label);
          assert.ok(lbl.length > 0, `[${lang}] missing op label for "${opName}"`);
          for (const f of schema.fields || []) {
            if (f.type === 'color') continue;
            const ftip = tFieldTip(f.key);
            assert.ok(ftip.length > 0, `[${lang}] missing field tip for "${opName}.${f.key}"`);
            const flbl = tFieldLabel(f.key, f.label);
            assert.ok(flbl.length > 0, `[${lang}] missing field label for "${opName}.${f.key}"`);
          }
        }
      }
    }
  } finally {
    setLang(prevLang);
    globalThis.localStorage = origLS;
  }
});

test('8.3 i18n: onLangChange notifies subscribers', () => {
  const origLS = globalThis.localStorage;
  globalThis.localStorage = createMockLocalStorage();
  const prevLang = getLang();
  setLang('fr'); // a known start: on a machine in English, setLang('en') changes nothing
  const events = [];
  onLangChange((lang) => events.push(lang));

  try {
    setLang('en');
    setLang('ja');
    assert.deepEqual(events.slice(-2), ['en', 'ja']);
  } finally {
    setLang(prevLang);
    globalThis.localStorage = origLS;
  }
});

test('8.4 storage.js: draft save/load, model CRUD, name upsert, and corrupted JSON resilience', () => {
  const origLS = globalThis.localStorage;
  globalThis.localStorage = createMockLocalStorage();

  try {
    assert.equal(loadDraft(), null);
    saveDraft('POLYHEDRA::base = Cube');
    assert.equal(loadDraft(), 'POLYHEDRA::base = Cube');

    assert.deepEqual(listSavedModels(), []);
    const m1 = saveModel({ name: 'Mon Cube', code: 'POLYHEDRA::base = Cube' });
    assert.ok(m1.id.startsWith('m_'));
    assert.equal(listSavedModels().length, 1);

    // Upsert by same name (case-insensitive)
    const m1Updated = saveModel({ name: 'mon cube', code: 'POLYHEDRA::base = Cube\nSTL::size = 90' });
    assert.equal(m1Updated.id, m1.id);
    assert.equal(listSavedModels().length, 1);
    assert.match(listSavedModels()[0].code, /STL::size = 90/);

    const m2 = saveModel({ name: 'Dodéca', code: 'POLYHEDRA::base = Dodecahedron' });
    assert.equal(listSavedModels().length, 2);

    deleteSavedModel(m1.id);
    assert.equal(listSavedModels().length, 1);
    assert.equal(listSavedModels()[0].id, m2.id);

    // Corrupted JSON must not crash listSavedModels()
    globalThis.localStorage.setItem('polyhedra_studio_saves_v1', '{not valid json');
    assert.deepEqual(listSavedModels(), []);
  } finally {
    globalThis.localStorage = origLS;
  }
});
