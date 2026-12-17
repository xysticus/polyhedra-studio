import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { translateUI } from '../src/i18n-ui.js';

const sources = (dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => path.join(dir, f));
const read = (f) => fs.readFileSync(f, 'utf8');
const importsOf = (f) => [...read(f).matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.[^'"]+)['"]/g)].map((m) => path.join(path.dirname(f), m[1]));
const GAME = path.join('src', 'jeu');
const game = sources(GAME);

test('67.1 The game may use the common modules, never the other way round', () => {
  const inGame = (f) => f.startsWith(GAME + path.sep);
  for (const f of sources('src').filter((x) => !inGame(x))) {
    for (const i of importsOf(f)) assert.ok(!inGame(i), `${f} imports ${i}`);
  }
  const studioOnly = ['polyEngine.js', 'dsl.js', 'visualEditor.js', 'visualSchema.js', 'main.js'].map((f) => path.join('src', f));
  for (const f of game) for (const i of importsOf(f)) assert.ok(!studioOnly.includes(i), `${f} imports ${i}`);
});

test('67.2 Every text of the game is translated, and it keeps its own storage', () => {
  for (const f of game) {
    const code = read(f);
    for (const [, , raw] of code.matchAll(/\b(?:tr|new Error)\((['"`])((?:\\.|(?!\1).)+)\1\)/g)) {
      const sample = raw.replace(/\$\{[^}]*\}/g, '7').replaceAll("\\'", "'");
      assert.notEqual(translateUI(sample, 'zh'), sample, `${f}: ${sample}`);
    }
    assert.doesNotMatch(code, /['"`]polyhedra_studio_/, `${f}: a key of the studio`);
  }
});

test('67.3 No tracked file holds a personal path or a mail address', (t) => {
  let files;
  try {
    files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0');
  } catch {
    t.skip('no Git here');
    return;
  }
  const text = /\.(js|mjs|json|html|css|md|txt|hedra|py|sh|yml)$/;
  // a folder of a Windows, Linux or macOS account, but not the address of a web page; placeholders such as <name> are fine
  const home = /\b[a-z]:[\\/]+users[\\/]+[\w.-]+|(?<![\w.~-])\/(?:home|users)\/[\w.-]+/i;
  const mail = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.(?:com|fr|net|org|eu|io)\b/gi;
  for (const f of files.filter((x) => text.test(x) && x !== 'package-lock.json' && fs.existsSync(x))) {
    const content = read(f);
    assert.equal(content.match(home)?.[0], undefined, f);
    const mails = (content.match(mail) ?? []).filter((m) => !/@(?:users\.noreply\.github|example)\./i.test(m) && !/^noreply@/i.test(m));
    assert.deepEqual(mails, [], f);
  }
});
