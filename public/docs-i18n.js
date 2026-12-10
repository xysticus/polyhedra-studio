/**
 * Translation of the manual and of the Hedra reference.
 * The pages are written in French; each translatable element has a data-t="…" id, and docs-i18n/<lang>.txt holds one
 * "id text" line per id. In these texts, {1}, {2}… stand for the code samples of the French text (neighbouring samples
 * separated by , / | → or = count as one), `x` is a code, **x** bold, *x* italic and [x](url) a link.
 * The language is the one chosen in the studio.
 */
export const LANGS = [
  ['fr', 'FR · Français'],
  ['en', 'EN · English'],
  ['es', 'ES · Español'],
  ['ca', 'CA · Català'],
  ['pt', 'PT · Português'],
  ['it', 'IT · Italiano'],
  ['ru', 'RU · Русский'],
  ['uk', 'UK · Українська'],
  ['zh', 'ZH · 中文'],
  ['ja', 'JA · 日本語'],
];
const STORAGE_KEY = 'polyhedra_studio_lang_v1';

const CODE = '<code>(?:(?!</code>)[^])*</code>';
const CODES = new RegExp(`${CODE}(?:\\s*[,/|→=]\\s*${CODE})*`, 'g');

// French words inside code samples
const CODE_WORDS = [
  ['&lt;nom&gt;', '&lt;name&gt;'],
  ['&lt;dossier&gt;', '&lt;folder&gt;'],
  ['material(nom,', 'material(name,'],
  ['nomPalette', 'palette'],
  ['clé = valeur', 'key = value'],
  ['base +- écart', 'base +- delta'],
];

export const localizeCode = (html) => CODE_WORDS.reduce((s, [fr, en]) => s.replaceAll(fr, en), html);

export const codesOf = (html) => html.match(CODES) || [];

export function parseTexts(file) {
  return new Map(file.split('\n').filter(Boolean).map((line) => {
    const i = line.indexOf(' ');
    return [line.slice(0, i), line.slice(i + 1)];
  }));
}

export function renderText(text, frenchHtml) {
  const codes = codesOf(frenchHtml);
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\{(\d+)\}/g, (_, n) => localizeCode(codes[n - 1]));
}

function readLang() {
  let saved = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch { /* ignore */ }
  const codes = LANGS.map(([code]) => code);
  const wanted = [saved, ...(navigator.languages || [])].filter(Boolean).map((l) => l.toLowerCase().split(/[-_]/)[0]);
  return wanted.find((l) => codes.includes(l)) || 'en';
}

function addMenu(lang) {
  const menu = document.createElement('select');
  menu.setAttribute('aria-label', 'Language');
  menu.style.cssText = 'margin-left:14px;padding:3px 6px;font:inherit;font-size:0.85rem;color:var(--text);background:var(--code-bg);border:1px solid var(--border);border-radius:6px';
  for (const [code, label] of LANGS) menu.add(new Option(label, code, false, code === lang));
  menu.addEventListener('change', () => {
    try {
      localStorage.setItem(STORAGE_KEY, menu.value);
    } catch { /* ignore */ }
    location.reload();
  });
  document.querySelector('header nav').append(menu);
}

async function translatePage(lang) {
  const response = await fetch(`./docs-i18n/${lang}.txt`);
  if (!response.ok) return;
  const texts = parseTexts(await response.text());
  for (const el of document.querySelectorAll('[data-t]')) {
    const text = texts.get(el.dataset.t);
    if (text) el.innerHTML = renderText(text, el.innerHTML);
  }
  for (const el of document.querySelectorAll('code')) el.innerHTML = localizeCode(el.innerHTML);
  const title = document.querySelector('h1').textContent;
  document.title = title.includes('Polyhedra Studio') ? title : `${title} — Polyhedra Studio`;
  document.documentElement.lang = lang;
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
}

if (typeof document !== 'undefined') {
  const lang = readLang();
  addMenu(lang);
  if (lang !== 'fr') translatePage(lang);
}
