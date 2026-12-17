/**
 * Construction game prototype (Step 2 of docs/etude-jeu-de-construction.md):
 * - A Rhombicuboctahedron carved out of an egg, orbitable in 3D with three.js.
 * - Click a piece to highlight compatible seats; click a compatible seat to swap both pieces.
 * - Turn the selected piece by one notch (lifts out, rotates, lowers back in).
 * - Shuffle, undo, redo, reset.
 * - Plug eyes into holes, move/swap them between holes, remove them (no 2-eye limit).
 * - Every eye tracks the same 3D point (cursor or camera).
 */

import './style.css';
import { getLang, tr } from '../i18n.js';
import { loadCatalog, loadLocalPolyhedron } from '../mccooey.js';
import { initMcpBridge } from '../mcpBridge.js';
import { PolyPicker } from '../polyPicker.js';
import { checkShell, fitShellToPoly, makeShell } from './shell.js';
import { makeSeats } from './seats.js';
import { checkArrangement, clearAccessories, firstArrangement, moveEye, pieceOn, rotateAccessory, scaleAccessory, setAccessory, setAllPieceColors, setEye, setPieceColor, shuffle, swapSeats, turnSeat } from './arrangement.js';
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory } from './history.js';
import { applyGameProgram, DEFAULT_BASE, DEFAULT_SHELL, parseGameDSL, serializeGameProgram } from './dsl.js';
import { deleteSavedGame, listSavedGames, loadCustomPalette, loadGameDraft, saveCustomPalette, saveGame, saveGameDraft } from './storage.js';
import { buildAssemblyPlan, evaluateAssembly } from './assembly.js';
import { decodeShareState, encodeShareState, SHARE_HASH_PREFIX } from './share.js';
import { GAME_PRESETS } from './presets.js';
import { GameScene } from './scene.js';

const IRIS_COLORS = ['#0284c7', '#16a34a', '#d97706', '#db2777', '#1e293b'];
const PAINT_COLORS = ['#facc15', '#1e9bd7', '#f59e0b', '#ef4444', '#10b981', '#84cc16', '#8b5cf6', '#ec4899', '#f97316', '#f8fafc', '#1e293b', '#14b8a6'];

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

document.documentElement.lang = getLang();
document.title = tr('Jeu de construction');

const app = document.getElementById('jeu');
const viewport = document.getElementById('jeu-viewport');

// Top bar
const btnModePieces = el('button', {
  type: 'button',
  id: 'btn-mode-pieces',
  className: 'jeu-btn is-active',
  textContent: tr('Pièces'),
  title: tr('Déplacer et tourner les pièces'),
});
const btnModeEyes = el('button', {
  type: 'button',
  id: 'btn-mode-eyes',
  className: 'jeu-btn',
  textContent: tr('Yeux'),
  title: tr('Enficher, déplacer ou retirer des yeux'),
});
const btnModePaint = el('button', {
  type: 'button',
  id: 'btn-mode-paint',
  className: 'jeu-btn',
  textContent: tr('Peindre'),
  title: tr('Peindre les pièces'),
});
const btnModeAcc = el('button', {
  type: 'button',
  id: 'btn-mode-accessories',
  className: 'jeu-btn',
  textContent: tr('Accessoires'),
  title: tr('Enficher, tourner ou retirer des accessoires'),
});
const btnTurn = el('button', {
  type: 'button',
  id: 'btn-turn',
  className: 'jeu-btn',
  textContent: `↻ ${tr('Tourner')}`,
  title: tr('Tourner la pièce choisie d’un cran (R ou clic droit)'),
  disabled: true,
});
const btnShuffle = el('button', {
  type: 'button',
  id: 'btn-shuffle',
  className: 'jeu-btn',
  textContent: tr('Mélanger'),
  title: tr('Mélanger les pièces au hasard'),
});
const btnUndo = el('button', {
  type: 'button',
  id: 'btn-undo',
  className: 'jeu-btn',
  textContent: `↶ ${tr('Annuler')}`,
  title: tr('Annuler le dernier geste (Ctrl+Z)'),
  disabled: true,
});
const btnRedo = el('button', {
  type: 'button',
  id: 'btn-redo',
  className: 'jeu-btn',
  textContent: `↷ ${tr('Rétablir')}`,
  title: tr('Rétablir le geste annulé (Ctrl+Y)'),
  disabled: true,
});
const btnReset = el('button', {
  type: 'button',
  id: 'btn-reset',
  className: 'jeu-btn',
  textContent: tr('Œuf neuf'),
  title: tr('Remettre toutes les pièces en place'),
  disabled: true,
});

const savedSelect = el('select', {
  id: 'jeu-saved-select',
  className: 'jeu-select',
  title: tr('Charger un modèle sauvegardé'),
});
const presetSelect = el('select', {
  id: 'jeu-preset-select',
  className: 'jeu-select',
  title: tr('Charger un exemple prédéfini'),
});
presetSelect.append(el('option', { value: '', textContent: tr('— Exemples —') }));
for (const p of GAME_PRESETS) {
  presetSelect.append(el('option', { value: p.id, textContent: tr(p.name) }));
}
const btnSave = el('button', {
  type: 'button',
  id: 'btn-save',
  className: 'jeu-btn',
  textContent: tr('Sauver'),
  title: tr('Sauvegarder le modèle dans le navigateur'),
});
const btnDeleteSave = el('button', {
  type: 'button',
  id: 'btn-delete-save',
  className: 'jeu-btn is-danger',
  textContent: '🗑',
  title: tr('Supprimer la sauvegarde sélectionnée'),
  disabled: true,
});
const btnShare = el('button', {
  type: 'button',
  id: 'btn-share',
  className: 'jeu-btn',
  textContent: `🔗 ${tr('Partager')}`,
  title: tr('Copier un lien contenant le modèle, le décor, la caméra et le cadre'),
});
const btnCode = el('button', {
  type: 'button',
  id: 'btn-code',
  className: 'jeu-btn',
  textContent: tr('Code'),
  title: tr('Afficher ou masquer le code du modèle'),
});
const btnFrame = el('button', {
  type: 'button',
  id: 'btn-frame',
  className: 'jeu-btn',
  textContent: `⬚ ${tr('Cadre')}`,
  title: tr('Afficher le cadre carré photo / film'),
});
const btnPhoto = el('button', {
  type: 'button',
  id: 'btn-photo',
  className: 'jeu-btn',
  textContent: `📷 ${tr('Photo')}`,
  title: tr('Photo (lancer de rayon, format carré)'),
});
const btnFilm = el('button', {
  type: 'button',
  id: 'btn-film',
  className: 'jeu-btn',
  textContent: `🎬 ${tr('Film')}`,
  title: tr('Lire ou enregistrer le film de l’assemblage'),
});
const btnCore = el('button', {
  type: 'button',
  id: 'btn-core',
  className: 'jeu-btn',
  textContent: tr('Cœur'),
  title: tr('Choisir le polyèdre cœur'),
});
const btnShell = el('button', {
  type: 'button',
  id: 'btn-shell',
  className: 'jeu-btn',
  textContent: tr('Forme'),
  title: tr('Choisir la forme, les proportions et l’inclinaison de la coque'),
});
const btnDecor = el('button', {
  type: 'button',
  id: 'btn-decor',
  className: 'jeu-btn',
  textContent: `🏠 ${tr('Décor')}`,
  title: tr('Choisir le tapis de sol et le fond'),
});

const topBar = el(
  'header',
  { className: 'jeu-bar' },
  el(
    'div',
    { className: 'jeu-group' },
    el('span', { className: 'jeu-title', textContent: tr('Jeu de construction') }),
    el('span', { className: 'jeu-sep' }),
    savedSelect,
    presetSelect,
    btnSave,
    btnDeleteSave,
    btnShare,
    el('span', { className: 'jeu-sep' }),
    btnCore,
    btnShell,
    btnDecor
  ),
  el(
    'div',
    { className: 'jeu-group' },
    btnModePieces,
    btnModeEyes,
    btnModeAcc,
    btnModePaint,
    el('span', { className: 'jeu-sep' }),
    btnTurn,
    btnShuffle,
    el('span', { className: 'jeu-sep' }),
    btnUndo,
    btnRedo,
    btnReset,
    el('span', { className: 'jeu-sep' }),
    btnFrame,
    btnPhoto,
    btnFilm,
    btnCode
  )
);

// Eye palette pill (visible only in Yeux mode)
let activeIrisColor = IRIS_COLORS[0];
const swatchButtons = IRIS_COLORS.map((hex, idx) => {
  const b = el('button', {
    type: 'button',
    className: `jeu-swatch${idx === 0 ? ' is-active' : ''}`,
    title: tr('Couleur de l’iris'),
    ariaLabel: hex,
  });
  b.style.background = hex;
  b.addEventListener('click', () => {
    activeIrisColor = hex;
    swatchButtons.forEach((btn) => btn.classList.toggle('is-active', btn === b));
  });
  return b;
});
const btnRemoveEye = el('button', {
  type: 'button',
  id: 'btn-remove-eye',
  className: 'jeu-btn is-danger',
  textContent: tr('Retirer l’œil'),
  title: tr('Retirer l’œil sélectionné (Suppr)'),
  disabled: true,
});
const eyeCountEl = el('span', { className: 'jeu-eye-count', id: 'jeu-eye-count', textContent: '0' });

const irisColorPicker = el('input', {
  type: 'color',
  id: 'jeu-iris-picker',
  className: 'jeu-color-picker',
  value: activeIrisColor,
  title: tr('Choisir une autre couleur'),
});
irisColorPicker.addEventListener('input', () => {
  activeIrisColor = irisColorPicker.value.toLowerCase();
  swatchButtons.forEach((btn) => btn.classList.remove('is-active'));
});
const eyePanel = el(
  'div',
  { className: 'jeu-eye-panel hidden', id: 'jeu-eye-panel' },
  el('span', { className: 'jeu-swatch-label', textContent: tr('Couleur de l’iris') }),
  ...swatchButtons,
  irisColorPicker,
  el('span', { className: 'jeu-sep' }),
  btnRemoveEye,
  eyeCountEl
);

// Paint palette pill (visible only in Peindre mode)
let activePaintColor = PAINT_COLORS[0];
let customPalette = loadCustomPalette();
const paintSwatchesHost = el('div', { className: 'jeu-swatch-row' });
const paintColorPicker = el('input', {
  type: 'color',
  id: 'jeu-paint-picker',
  className: 'jeu-color-picker',
  value: activePaintColor,
  title: tr('Choisir une autre couleur'),
});
const btnAddCustomColor = el('button', {
  type: 'button',
  id: 'btn-add-color',
  className: 'jeu-btn',
  textContent: '+',
  title: tr('Ajouter cette couleur à ma palette'),
});
function renderPaintSwatches() {
  const frag = document.createDocumentFragment();
  const makeSwatch = (hex, isCustom) => {
    const b = el('button', {
      type: 'button',
      className: `jeu-swatch${hex.toLowerCase() === activePaintColor ? ' is-active' : ''}`,
      title: isCustom ? tr('Clic : choisir ; clic droit : retirer') : tr('Couleur de peinture'),
      ariaLabel: hex,
    });
    b.style.background = hex;
    b.addEventListener('click', () => {
      activePaintColor = hex.toLowerCase();
      paintColorPicker.value = activePaintColor;
      renderPaintSwatches();
    });
    if (isCustom) {
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        customPalette = customPalette.filter((c) => c.toLowerCase() !== hex.toLowerCase());
        saveCustomPalette(customPalette);
        renderPaintSwatches();
      });
    }
    return b;
  };
  for (const hex of PAINT_COLORS) frag.append(makeSwatch(hex, false));
  for (const hex of customPalette) frag.append(makeSwatch(hex, true));
  paintSwatchesHost.replaceChildren(frag);
}
renderPaintSwatches();
paintColorPicker.addEventListener('input', () => {
  activePaintColor = paintColorPicker.value.toLowerCase();
  renderPaintSwatches();
});
btnAddCustomColor.addEventListener('click', () => {
  const hex = paintColorPicker.value.toLowerCase();
  if (!PAINT_COLORS.includes(hex) && !customPalette.includes(hex)) {
    customPalette = [...customPalette, hex];
    saveCustomPalette(customPalette);
  }
  activePaintColor = hex;
  renderPaintSwatches();
});
const btnPaintAll = el('button', {
  type: 'button',
  id: 'btn-paint-all',
  className: 'jeu-btn',
  textContent: tr('Tout peindre'),
  title: tr('Peindre toutes les pièces avec cette couleur'),
});
const btnPaintReset = el('button', {
  type: 'button',
  id: 'btn-paint-reset',
  className: 'jeu-btn is-danger',
  textContent: tr('Réinitialiser'),
  title: tr('Rétablir les couleurs d’origine'),
  disabled: true,
});
const paintPanel = el(
  'div',
  { className: 'jeu-eye-panel hidden', id: 'jeu-paint-panel' },
  el('span', { className: 'jeu-swatch-label', textContent: tr('Couleur') }),
  paintSwatchesHost,
  paintColorPicker,
  btnAddCustomColor,
  el('span', { className: 'jeu-sep' }),
  btnPaintAll,
  btnPaintReset
);

// Accessories palette pill (visible only in Accessoires mode)
const ACC_OPTIONS = [
  { id: 'fin', label: tr('Nageoire') },
  { id: 'arm', label: tr('Bras') },
  { id: 'foot', label: tr('Pied') },
  { id: 'webbed', label: tr('Pied palmé') },
  { id: 'tuft', label: tr('Houpette') },
  { id: 'beak', label: tr('Bec') },
  { id: 'carrot', label: tr('Carotte') },
  { id: 'hat', label: tr('Chapeau') },
  { id: 'petal', label: tr('Pétale') },
  { id: 'leaf', label: tr('Feuille') },
  { id: 'twig', label: tr('Branche') },
  { id: 'bowtie', label: tr('Nœud papillon') },
];
let activeAccType = 'fin';
let activeAccColor = '#f59e0b';
const accTypeButtons = ACC_OPTIONS.map((opt) => {
  const b = el('button', {
    type: 'button',
    className: `jeu-btn${opt.id === activeAccType ? ' is-active' : ''}`,
    textContent: opt.label,
  });
  b.addEventListener('click', () => {
    activeAccType = opt.id;
    accTypeButtons.forEach((btn) => btn.classList.toggle('is-active', btn === b));
  });
  return b;
});
const accColorPicker = el('input', {
  type: 'color',
  id: 'jeu-acc-picker',
  className: 'jeu-color-picker',
  value: activeAccColor,
  title: tr('Choisir une autre couleur'),
});
accColorPicker.addEventListener('input', () => {
  activeAccColor = accColorPicker.value.toLowerCase();
});
const btnAccClear = el('button', {
  type: 'button',
  id: 'btn-acc-clear',
  className: 'jeu-btn is-danger',
  textContent: tr('Réinitialiser'),
  title: tr('Retirer tous les accessoires'),
  disabled: true,
});
const accPanel = el(
  'div',
  { className: 'jeu-eye-panel hidden', id: 'jeu-acc-panel' },
  ...accTypeButtons,
  el('span', { className: 'jeu-sep' }),
  accColorPicker,
  btnAccClear
);

// Footer hint & McCooey credit
const hintEl = el('p', { className: 'jeu-hint', id: 'jeu-hint', textContent: tr('Chargement…') });
const creditEl = el(
  'p',
  { className: 'jeu-credit' },
  tr('Coordonnées des polyèdres : David I. McCooey, avec son aimable autorisation.'),
  ' ',
  el('a', { href: 'https://dmccooey.com/polyhedra/', target: '_blank', rel: 'noreferrer', textContent: 'Visual Polyhedra' })
);
const footer = el('footer', { className: 'jeu-footer' }, hintEl, creditEl);

// Code panel (hidden by default)
const codeEditor = el('textarea', {
  id: 'jeu-code-editor',
  className: 'jeu-code-editor',
  spellcheck: false,
});
const codeErrorEl = el('div', { id: 'jeu-code-error', className: 'jeu-code-error hidden' });
const btnApplyCode = el('button', {
  type: 'button',
  id: 'btn-apply-code',
  className: 'jeu-btn is-active',
  textContent: tr('Appliquer'),
  title: tr('Appliquer les modifications du code'),
});
const btnCloseCode = el('button', {
  type: 'button',
  id: 'btn-close-code',
  className: 'jeu-btn',
  textContent: '✕',
  title: tr('Fermer'),
});
const codePanel = el(
  'aside',
  { id: 'jeu-code-panel', className: 'jeu-code-panel hidden' },
  el(
    'div',
    { className: 'jeu-code-header' },
    el('span', { textContent: tr('Code') }),
    el('div', { className: 'jeu-code-actions' }, btnApplyCode, btnCloseCode)
  ),
  codeEditor,
  codeErrorEl
);

// Reuse the parent project's hierarchical family picker (filtered to convex polyhedra via .pick())
const polyPicker = new PolyPicker(document.createElement('div'), {
  onSelect: (id) => selectCorePolyhedron(id),
});
let catalogLoaded = false;

async function selectCorePolyhedron(polyId) {
  if (!polyId || polyId === currentBase) return;
  try {
    hintEl.textContent = tr('Chargement…');
    const poly = await loadLocalPolyhedron(polyId);
    const fittedShell = fitShellToPoly(poly, currentShellOpts);
    const nextDSL = serializeGameProgram({ base: polyId, shell: fittedShell, arrangement: null });
    activeSaveId = null;
    refreshSavedSelect(null);
    await loadFromDSL(nextDSL, { preserveCamera: true });
    polyPicker.setSelected(currentBase);
  } catch (err) {
    showCodeError(err.message);
    syncUI();
  }
}

// Shell shape & proportions panel (hidden by default)
const SHAPE_OPTIONS = [
  { id: 'egg', label: tr('Œuf') },
  { id: 'sphere', label: tr('Sphère') },
  { id: 'ellipsoid', label: tr('Ellipsoïde') },
  { id: 'pear', label: tr('Poire') },
  { id: 'cushion', label: tr('Coussin') },
  { id: 'peanut', label: tr('Cacahuète') },
  { id: 'drop', label: tr('Goutte') },
];
const shellShapeButtons = SHAPE_OPTIONS.map((opt) => {
  const b = el('button', {
    type: 'button',
    className: 'jeu-btn',
    textContent: opt.label,
  });
  b.dataset.shape = opt.id;
  b.addEventListener('click', () => {
    const avg = Number(((currentShellOpts.size[0] + currentShellOpts.size[1] + currentShellOpts.size[2]) / 3).toFixed(2));
    scheduleShellUpdate({
      shape: opt.id,
      size: opt.id === 'sphere' ? [avg, avg, avg] : [...currentShellOpts.size],
      tilt: [...currentShellOpts.tilt],
      offset: [...(currentShellOpts.offset || [0, 0, 0])],
    }, 0);
  });
  return b;
});

function makeSliderRow(axisLabel, min, max, step, unit, onInput) {
  const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
  const valEl = el('span', { className: 'jeu-slider-val' });
  const set = (v) => {
    input.value = String(v);
    valEl.textContent = unit === '°' ? `${Math.round(v)}°` : Number(v).toFixed(2);
  };
  input.addEventListener('input', () => {
    const v = Number(input.value);
    valEl.textContent = unit === '°' ? `${Math.round(v)}°` : v.toFixed(2);
    onInput(v);
  });
  const row = el('label', { className: 'jeu-slider-row' }, el('span', { textContent: axisLabel }), input, valEl);
  return { row, input, set };
}

const sizeSliders = ['X', 'Y', 'Z'].map((axis) =>
  makeSliderRow(axis, 1.05, 3.2, 0.05, '', () => {
    scheduleShellUpdate({
      shape: currentShellOpts.shape,
      size: sizeSliders.map((s) => Number(s.input.value)),
      tilt: [...currentShellOpts.tilt],
      offset: [...(currentShellOpts.offset || [0, 0, 0])],
    });
  })
);
const offsetSliders = ['X', 'Y', 'Z'].map((axis) =>
  makeSliderRow(axis, -1.2, 1.2, 0.05, '', () => {
    scheduleShellUpdate({
      shape: currentShellOpts.shape,
      size: [...currentShellOpts.size],
      tilt: [...currentShellOpts.tilt],
      offset: offsetSliders.map((s) => Number(s.input.value)),
    });
  })
);
const tiltSliders = ['X', 'Y', 'Z'].map((axis) =>
  makeSliderRow(axis, -180, 180, 5, '°', () => {
    scheduleShellUpdate({
      shape: currentShellOpts.shape,
      size: [...currentShellOpts.size],
      tilt: tiltSliders.map((s) => Number(s.input.value)),
      offset: [...(currentShellOpts.offset || [0, 0, 0])],
    });
  })
);
const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const btnShellFlip = el('button', {
  type: 'button',
  id: 'btn-shell-flip',
  className: 'jeu-btn',
  textContent: `⇅ ${tr('Renverser')}`,
  title: tr('Renverser la forme haut / bas'),
});
btnShellFlip.addEventListener('click', () => {
  const [tx, ty, tz] = currentShellOpts.tilt;
  const [ox, oy, oz] = currentShellOpts.offset || [0, 0, 0];
  scheduleShellUpdate(
    {
      shape: currentShellOpts.shape,
      size: [...currentShellOpts.size],
      tilt: [wrapDeg(tx + 180), ty, tz],
      offset: [ox, -oy, oz],
    },
    0
  );
});
const btnShellReset = el('button', {
  type: 'button',
  id: 'btn-shell-reset',
  className: 'jeu-btn',
  textContent: tr('Réinitialiser la forme'),
});
btnShellReset.addEventListener('click', () => {
  scheduleShellUpdate(
    { shape: DEFAULT_SHELL.shape, size: [...DEFAULT_SHELL.size], tilt: [...DEFAULT_SHELL.tilt], offset: [0, 0, 0] },
    0
  );
});
const btnCloseShell = el('button', {
  type: 'button',
  id: 'btn-close-shell',
  className: 'jeu-btn',
  textContent: '✕',
  title: tr('Fermer'),
});
const shellPanel = el(
  'aside',
  { id: 'jeu-shell-panel', className: 'jeu-code-panel jeu-shell-panel hidden' },
  el(
    'div',
    { className: 'jeu-code-header' },
    el('span', { textContent: tr('Forme') }),
    btnCloseShell
  ),
  el('div', { className: 'jeu-shell-grid' }, ...shellShapeButtons),
  el(
    'div',
    { className: 'jeu-shell-section' },
    el('span', { className: 'jeu-shell-section-title', textContent: tr('Proportions') }),
    ...sizeSliders.map((s) => s.row)
  ),
  el(
    'div',
    { className: 'jeu-shell-section' },
    el('span', { className: 'jeu-shell-section-title', textContent: tr('Décentrage') }),
    ...offsetSliders.map((s) => s.row)
  ),
  el(
    'div',
    { className: 'jeu-shell-section' },
    el('span', { className: 'jeu-shell-section-title', textContent: tr('Inclinaison') }),
    ...tiltSliders.map((s) => s.row)
  ),
  btnShellFlip,
  btnShellReset
);

function syncShellPanel() {
  shellShapeButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.shape === currentShellOpts.shape));
  currentShellOpts.size.forEach((v, i) => sizeSliders[i].set(v));
  (currentShellOpts.offset || [0, 0, 0]).forEach((v, i) => offsetSliders[i].set(v));
  currentShellOpts.tilt.forEach((v, i) => tiltSliders[i].set(v));
}

let shellTimer = null;
function scheduleShellUpdate(nextOpts, delay = 110) {
  if (shellTimer !== null) clearTimeout(shellTimer);
  shellTimer = setTimeout(async () => {
    shellTimer = null;
    if (!history) return;
    try {
      const poly = await loadLocalPolyhedron(currentBase);
      const fitted = fitShellToPoly(poly, nextOpts);
      const nextDSL = serializeGameProgram({
        base: currentBase,
        shell: fitted,
        arrangement: history.present,
      });
      await loadFromDSL(nextDSL, { preserveCamera: true });
    } catch (err) {
      showCodeError(err.message);
    }
  }, delay);
}

// Assembly film player bar (hidden by default)
const btnFilmPlay = el('button', {
  type: 'button',
  id: 'btn-film-play',
  className: 'jeu-btn is-active',
  textContent: '▶',
  title: tr('Lecture / Pause'),
});
const filmSlider = el('input', {
  type: 'range',
  id: 'jeu-film-slider',
  className: 'jeu-film-slider',
  min: '0',
  max: '1',
  step: '0.001',
  value: '0',
});
const filmTimeEl = el('span', { id: 'jeu-film-time', className: 'jeu-film-time', textContent: '0.0s / 0.0s' });
const btnFilmRecord = el('button', {
  type: 'button',
  id: 'btn-film-record',
  className: 'jeu-btn',
  textContent: '⬇ MP4',
  title: tr('Enregistrer la vidéo MP4 (format carré)'),
});
const btnFilmClose = el('button', {
  type: 'button',
  id: 'btn-film-close',
  className: 'jeu-btn',
  textContent: '✕',
  title: tr('Fermer'),
});
const filmBar = el(
  'div',
  { id: 'jeu-film-bar', className: 'jeu-film-bar hidden' },
  btnFilmPlay,
  filmSlider,
  filmTimeEl,
  btnFilmRecord,
  btnFilmClose
);

let squareFrameUserOn = false;
let filmPlan = null;
let filmT = 0;
let filmPlaying = false;
let filmRecording = false;
let filmRaf = null;
let filmLastNow = 0;
let filmRecordCtx = null;
let filmRecordSize = 720;

const fileSlug = () =>
  (activeSaveName || currentBase || 'polyhedra')
    .trim()
    .replace(/[^\w-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'polyhedra';

function downloadUrl(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
}

function renderFilmAt(t) {
  if (!filmPlan || !scene) return;
  filmT = Math.max(0, Math.min(1, t));
  filmSlider.value = String(filmT);
  const frame = evaluateAssembly(filmPlan, filmT);
  filmTimeEl.textContent = `${frame.sec.toFixed(1)}s / ${filmPlan.duration.toFixed(1)}s`;
  scene.applyAssemblyFrame(frame);
  if (filmRecording && filmRecordCtx) {
    scene.blitSquareTo(filmRecordCtx, filmRecordSize);
  }
}

function stopFilmLoop() {
  filmPlaying = false;
  btnFilmPlay.textContent = '▶';
  if (filmRaf !== null) {
    cancelAnimationFrame(filmRaf);
    filmRaf = null;
  }
}

function startFilmLoop(onDone = null) {
  if (!filmPlan) return;
  if (filmT >= 1) filmT = 0;
  filmPlaying = true;
  btnFilmPlay.textContent = '⏸';
  filmLastNow = performance.now();
  const step = (now) => {
    if (!filmPlaying || !filmPlan) return;
    const dt = Math.min(0.1, (now - filmLastNow) / 1000);
    filmLastNow = now;
    const nextT = filmT + dt / filmPlan.duration;
    if (nextT >= 1) {
      renderFilmAt(1);
      stopFilmLoop();
      onDone?.();
      return;
    }
    renderFilmAt(nextT);
    filmRaf = requestAnimationFrame(step);
  };
  filmRaf = requestAnimationFrame(step);
}

function openFilm() {
  if (!history || !scene) return;
  stopFilmLoop();
  selectedSeat = null;
  selectedEyePiece = null;
  scene.setHighlights({ mode: 'pieces', selectedSeat: null, selectedEyePiece: null });
  scene.setSquareFrame(true);
  scene.renderPaused = true;
  filmPlan = buildAssemblyPlan(history.present, scene.clearLift);
  filmBar.classList.remove('hidden');
  btnFilm.classList.add('is-active');
  renderFilmAt(0);
  startFilmLoop();
}

function closeFilm() {
  stopFilmLoop();
  filmPlan = null;
  filmRecording = false;
  filmRecordCtx = null;
  btnFilmRecord.disabled = false;
  btnFilmRecord.textContent = '⬇ MP4';
  filmBar.classList.add('hidden');
  btnFilm.classList.remove('is-active');
  if (scene) {
    scene.setSquareFrame(squareFrameUserOn);
    scene.clearAssemblyFrame();
  }
  syncUI();
}

async function recordFilmVideo() {
  if (!filmPlan || !scene || filmRecording) return;
  stopFilmLoop();
  filmRecording = true;
  btnFilmRecord.disabled = true;
  btnFilmRecord.textContent = tr('Enregistrement…');

  const size = 1080; // crisp Instagram-ready square MP4
  const fps = 30;
  const offscreen = document.createElement('canvas');
  offscreen.width = size;
  offscreen.height = size;
  const ctx = offscreen.getContext('2d');

  try {
    const { filmEncoder } = await import('../film.js');
    const encoder = await filmEncoder(size, size, fps);
    const totalFrames = Math.max(2, Math.round(filmPlan.duration * fps));
    try {
      for (let i = 0; i < totalFrames; i++) {
        if (!filmRecording || !filmPlan) break;
        const t = i / (totalFrames - 1);
        renderFilmAt(t);
        scene.blitSquareTo(ctx, size);
        await encoder.add(offscreen);
        if (i % 4 === 0) {
          btnFilmRecord.textContent = `${Math.round(((i + 1) / totalFrames) * 100)}%`;
          await new Promise((ok) => setTimeout(ok, 0));
        }
      }
      if (filmRecording && filmPlan) {
        await encoder.end();
        const blob = encoder.finish({ holdMs: 1000, title: fileSlug() });
        const url = URL.createObjectURL(blob);
        downloadUrl(url, `${fileSlug()}.mp4`);
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } else {
        encoder.close();
      }
    } catch (err) {
      encoder.close();
      throw err;
    }
  } catch (err) {
    window.alert(err?.message || tr('Ce navigateur ne peut pas enregistrer de vidéo.'));
  } finally {
    filmRecording = false;
    btnFilmRecord.disabled = false;
    btnFilmRecord.textContent = '⬇ MP4';
  }
}

// Decor panel (floor playmat & background HDRI)
let currentDecor = { floor: 'none', background: 'studio', rest: true, freeTilt: [0, 0, 0] };
const FLOOR_OPTIONS = [
  { id: 'none', label: tr('Aucun') },
  { id: 'puzzle', label: tr('Tapis puzzle') },
  { id: 'road', label: tr('Tapis circuit') },
];
const BG_OPTIONS = [
  { id: 'studio', label: tr('Studio') },
  { id: 'playroom', label: tr('Chambre d’enfant') },
];
const POSE_OPTIONS = [
  { id: true, label: tr('Équilibre'), title: tr('Pose le modèle automatiquement sur sa face la plus stable') },
  { id: false, label: tr('Libre'), title: tr('Orienter le modèle soi-même tout en le posant sur le tapis') },
];
const floorButtons = FLOOR_OPTIONS.map((opt) => {
  const b = el('button', { type: 'button', className: 'jeu-btn', textContent: opt.label });
  b.dataset.val = opt.id;
  b.addEventListener('click', () => applyDecor({ ...currentDecor, floor: opt.id }));
  return b;
});
const poseButtons = POSE_OPTIONS.map((opt) => {
  const b = el('button', { type: 'button', className: 'jeu-btn', textContent: opt.label, title: opt.title });
  b.dataset.val = String(opt.id);
  b.addEventListener('click', () => applyDecor({ ...currentDecor, rest: opt.id }));
  return b;
});
const freeTiltSliders = ['X', 'Y', 'Z'].map((axis) =>
  makeSliderRow(axis, -180, 180, 5, '°', () => {
    applyDecor({ ...currentDecor, freeTilt: freeTiltSliders.map((s) => Number(s.input.value)) });
  })
);
const freeTiltBox = el('div', { className: 'jeu-shell-section hidden' }, ...freeTiltSliders.map((s) => s.row));
const bgButtons = BG_OPTIONS.map((opt) => {
  const b = el('button', { type: 'button', className: 'jeu-btn', textContent: opt.label });
  b.dataset.val = opt.id;
  b.addEventListener('click', () => applyDecor({ ...currentDecor, background: opt.id }));
  return b;
});
const btnCloseDecor = el('button', {
  type: 'button',
  id: 'btn-close-decor',
  className: 'jeu-btn',
  textContent: '✕',
  title: tr('Fermer'),
});
const decorPanel = el(
  'aside',
  { id: 'jeu-decor-panel', className: 'jeu-code-panel jeu-shell-panel hidden' },
  el('div', { className: 'jeu-code-header' }, el('span', { textContent: tr('Décor') }), btnCloseDecor),
  el(
    'div',
    { className: 'jeu-shell-section' },
    el('span', { className: 'jeu-shell-section-title', textContent: tr('Sol') }),
    el('div', { className: 'jeu-shell-grid' }, ...floorButtons)
  ),
  el(
    'div',
    { className: 'jeu-shell-section' },
    el('span', { className: 'jeu-shell-section-title', textContent: tr('Pose') }),
    el('div', { className: 'jeu-shell-grid' }, ...poseButtons),
    freeTiltBox
  ),
  el(
    'div',
    { className: 'jeu-shell-section' },
    el('span', { className: 'jeu-shell-section-title', textContent: tr('Fond') }),
    el('div', { className: 'jeu-shell-grid' }, ...bgButtons)
  )
);
function syncDecorPanel() {
  floorButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.val === currentDecor.floor));
  poseButtons.forEach((b) => {
    b.classList.toggle('is-active', b.dataset.val === String(currentDecor.rest));
    b.disabled = currentDecor.floor === 'none';
  });
  freeTiltBox.classList.toggle('hidden', currentDecor.floor === 'none' || currentDecor.rest);
  (currentDecor.freeTilt || [0, 0, 0]).forEach((v, i) => freeTiltSliders[i].set(v));
  bgButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.val === currentDecor.background));
}
function applyDecor(next) {
  currentDecor = next;
  syncDecorPanel();
  if (scene) scene.setDecor(currentDecor);
  persistDraft();
}
syncDecorPanel();

app.append(topBar, eyePanel, accPanel, paintPanel, shellPanel, decorPanel, codePanel, filmBar, footer);

// Keep floating panels positioned cleanly below the top bar even when it wraps onto 2 rows
const updateTopbarOffset = () => {
  const h = Math.ceil(topBar.getBoundingClientRect().height);
  if (h > 0) app.style.setProperty('--topbar-h', `${h + 22}px`);
};
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(updateTopbarOffset).observe(topBar);
}
window.addEventListener('resize', updateTopbarOffset);
requestAnimationFrame(updateTopbarOffset);

// Game state
let currentBase = DEFAULT_BASE;
let currentShellOpts = {
  shape: DEFAULT_SHELL.shape,
  size: [...DEFAULT_SHELL.size],
  tilt: [...DEFAULT_SHELL.tilt],
  offset: [...DEFAULT_SHELL.offset],
};
let activeSaveId = null;
let activeSaveName = null;
let seats = null;
let scene = null;
let history = null;
let mode = 'pieces'; // 'pieces' | 'eyes'
let selectedSeat = null;
let selectedEyePiece = null;

function currentDSL() {
  if (!history) return '';
  return serializeGameProgram({
    base: currentBase,
    shell: currentShellOpts,
    arrangement: history.present,
  });
}

function captureSceneMeta() {
  return {
    decor: {
      floor: currentDecor.floor || 'none',
      background: currentDecor.background || 'studio',
      rest: currentDecor.rest !== false,
      freeTilt: Array.isArray(currentDecor.freeTilt) ? [...currentDecor.freeTilt] : [0, 0, 0],
    },
    camera: scene ? scene.getCameraState() : null,
    frame: Boolean(squareFrameUserOn),
  };
}

function persistDraft() {
  if (!history) return;
  saveGameDraft(JSON.stringify({ code: currentDSL(), ...captureSceneMeta() }));
}

function refreshSavedSelect(selectedId = activeSaveId) {
  const saves = listSavedGames();
  savedSelect.replaceChildren(el('option', { value: '', textContent: tr('— Mes modèles —') }));
  for (const item of saves) {
    savedSelect.append(el('option', { value: item.id, textContent: item.name }));
  }
  savedSelect.value = selectedId && saves.some((s) => s.id === selectedId) ? selectedId : '';
  btnDeleteSave.disabled = !savedSelect.value;
}

function showCodeError(msg) {
  if (!msg) {
    codeErrorEl.textContent = '';
    codeErrorEl.classList.add('hidden');
  } else {
    codeErrorEl.textContent = tr(msg);
    codeErrorEl.classList.remove('hidden');
  }
}

function syncUI() {
  if (!history || !scene) return;
  const arr = history.present;
  const eyeCount = Object.keys(arr.eyes).length;
  const colorCount = Object.keys(arr.colors || {}).length;
  const accCount = Object.keys(arr.accessories || {}).length;

  btnModePieces.classList.toggle('is-active', mode === 'pieces');
  btnModeEyes.classList.toggle('is-active', mode === 'eyes');
  btnModeAcc.classList.toggle('is-active', mode === 'accessories');
  btnModePaint.classList.toggle('is-active', mode === 'paint');
  eyePanel.classList.toggle('hidden', mode !== 'eyes');
  accPanel.classList.toggle('hidden', mode !== 'accessories');
  paintPanel.classList.toggle('hidden', mode !== 'paint');

  const canTurn = mode === 'pieces' && selectedSeat !== null && seats.ways(selectedSeat, selectedSeat) > 1;
  btnTurn.disabled = !canTurn;
  btnUndo.disabled = !canUndo(history);
  btnRedo.disabled = !canRedo(history);

  const isFresh =
    eyeCount === 0 && colorCount === 0 && accCount === 0 && arr.places.every((p, i) => p.seat === i && p.turn === 0);
  btnReset.disabled = isFresh;
  btnPaintReset.disabled = colorCount === 0;
  btnAccClear.disabled = accCount === 0;

  if (selectedEyePiece !== null && !arr.eyes[selectedEyePiece]) {
    selectedEyePiece = null;
  }
  btnRemoveEye.disabled = !(mode === 'eyes' && selectedEyePiece !== null);
  eyeCountEl.textContent = `👁 ${eyeCount}`;

  if (mode === 'pieces') {
    hintEl.textContent =
      selectedSeat === null
        ? tr('Clique sur une pièce pour l’échanger ; clic droit pour la tourner sur place.')
        : tr('Clique sur une place allumée pour échanger, ou clic droit pour tourner.');
  } else if (mode === 'paint') {
    hintEl.textContent = tr('Clique sur une pièce pour la peindre ; clic droit pour rétablir sa couleur d’origine.');
  } else if (mode === 'accessories') {
    hintEl.textContent = tr('Clique sur un trou pour enficher ou retirer ; clic droit : tourner ; molette : taille.');
  } else {
    hintEl.textContent =
      selectedEyePiece === null
        ? tr('Clique sur un trou allumé pour enficher un œil, ou sur un œil pour le déplacer.')
        : tr('Clique sur un autre trou pour déplacer cet œil, ou sur Retirer l’œil.');
  }

  scene.setHighlights({ mode, selectedSeat, selectedEyePiece });

  const code = currentDSL();
  if (document.activeElement !== codeEditor) {
    codeEditor.value = code;
    showCodeError(null);
  }
  persistDraft();
  btnDeleteSave.disabled = !activeSaveId;
}

function commit(nextArr, { animate = true } = {}) {
  if (nextArr === history.present) return;
  history = pushHistory(history, nextArr);
  scene.setArrangement(history.present, { animate });
  syncUI();
}

function handlePieceClick(piece) {
  if (!history || filmPlan) return;
  const arr = history.present;

  if (piece === null) {
    selectedSeat = null;
    selectedEyePiece = null;
    syncUI();
    return;
  }

  if (mode === 'pieces') {
    const clickedSeat = arr.places[piece].seat;
    if (selectedSeat === null) {
      selectedSeat = clickedSeat;
      syncUI();
      return;
    }
    if (clickedSeat === selectedSeat) {
      selectedSeat = null;
      syncUI();
      return;
    }
    if (seats.ways(selectedSeat, clickedSeat) > 0) {
      const from = selectedSeat;
      selectedSeat = null;
      commit(swapSeats(seats, arr, from, clickedSeat));
      return;
    }
    selectedSeat = clickedSeat;
    syncUI();
    return;
  }

  if (mode === 'paint') {
    commit(setPieceColor(arr, piece, activePaintColor), { animate: false });
    return;
  }

  if (mode === 'accessories') {
    const existing = arr.accessories?.[piece];
    if (existing && existing.type === activeAccType && existing.color === activeAccColor) {
      commit(setAccessory(arr, piece, null), { animate: false });
    } else {
      commit(
        setAccessory(arr, piece, {
          type: activeAccType,
          color: activeAccColor,
          angle: existing?.angle || 0,
          scale: existing?.scale || 1,
        }),
        { animate: false }
      );
    }
    return;
  }

  // Yeux mode: plug into empty hole, select existing eye, or move/swap selected eye
  const hasEye = Boolean(arr.eyes[piece]);
  if (selectedEyePiece === null) {
    if (hasEye) {
      selectedEyePiece = piece;
      syncUI();
    } else {
      commit(setEye(arr, piece, { color: activeIrisColor }), { animate: false });
    }
    return;
  }

  if (selectedEyePiece === piece) {
    selectedEyePiece = null;
    syncUI();
    return;
  }

  const from = selectedEyePiece;
  selectedEyePiece = null;
  commit(moveEye(arr, from, piece), { animate: false });
}

function handlePieceRightClick(piece, shiftKey = false) {
  if (!history || filmPlan || piece === null) return;
  if (mode === 'paint') {
    if (history.present.colors?.[piece]) {
      commit(setPieceColor(history.present, piece, null), { animate: false });
    }
    return;
  }
  if (mode === 'accessories') {
    if (history.present.accessories?.[piece]) {
      commit(rotateAccessory(history.present, piece, shiftKey ? -45 : 45), { animate: false });
    }
    return;
  }
  if (mode !== 'pieces') return;
  const seat = history.present.places[piece].seat;
  if (seats.ways(seat, seat) <= 1) return;
  commit(turnSeat(seats, history.present, seat, shiftKey ? -1 : 1));
}

function setMode(nextMode) {
  mode = nextMode;
  selectedSeat = null;
  selectedEyePiece = null;
  syncUI();
}

function turnSelected(by = 1) {
  if (!history || mode !== 'pieces' || selectedSeat === null) return;
  if (seats.ways(selectedSeat, selectedSeat) <= 1) return;
  commit(turnSeat(seats, history.present, selectedSeat, by));
}

function removeSelectedEye() {
  if (!history || mode !== 'eyes' || selectedEyePiece === null) return;
  const target = selectedEyePiece;
  selectedEyePiece = null;
  commit(setEye(history.present, target, null), { animate: false });
}

btnModePieces.addEventListener('click', () => setMode('pieces'));
btnModeEyes.addEventListener('click', () => setMode('eyes'));
btnModeAcc.addEventListener('click', () => setMode('accessories'));
btnModePaint.addEventListener('click', () => setMode('paint'));
btnAccClear.addEventListener('click', () => {
  if (!history) return;
  commit(clearAccessories(history.present), { animate: false });
});
btnPaintAll.addEventListener('click', () => {
  if (!history) return;
  commit(setAllPieceColors(history.present, activePaintColor), { animate: false });
});
btnPaintReset.addEventListener('click', () => {
  if (!history) return;
  commit(setAllPieceColors(history.present, null), { animate: false });
});
btnTurn.addEventListener('click', () => turnSelected(1));
btnShuffle.addEventListener('click', () => {
  if (!history) return;
  selectedSeat = null;
  selectedEyePiece = null;
  commit(shuffle(seats, history.present));
});
btnUndo.addEventListener('click', () => {
  if (!history || !canUndo(history)) return;
  selectedSeat = null;
  selectedEyePiece = null;
  history = undoHistory(history);
  scene.setArrangement(history.present, { animate: true });
  syncUI();
});
btnRedo.addEventListener('click', () => {
  if (!history || !canRedo(history)) return;
  selectedSeat = null;
  selectedEyePiece = null;
  history = redoHistory(history);
  scene.setArrangement(history.present, { animate: true });
  syncUI();
});
btnReset.addEventListener('click', () => {
  if (!history) return;
  selectedSeat = null;
  selectedEyePiece = null;
  commit(firstArrangement(seats));
});
btnRemoveEye.addEventListener('click', removeSelectedEye);

btnCore.addEventListener('click', () => {
  if (!catalogLoaded) return;
  polyPicker.pick({
    id: currentBase,
    title: tr('Choisir le polyèdre cœur'),
    onPick: (id) => selectCorePolyhedron(id),
  });
});

btnShell.addEventListener('click', () => {
  decorPanel.classList.add('hidden');
  btnDecor.classList.remove('is-active');
  const closed = shellPanel.classList.toggle('hidden');
  btnShell.classList.toggle('is-active', !closed);
  if (!closed) syncShellPanel();
});

btnCloseShell.addEventListener('click', () => {
  shellPanel.classList.add('hidden');
  btnShell.classList.remove('is-active');
});

btnDecor.addEventListener('click', () => {
  shellPanel.classList.add('hidden');
  btnShell.classList.remove('is-active');
  const closed = decorPanel.classList.toggle('hidden');
  btnDecor.classList.toggle('is-active', !closed);
});

btnCloseDecor.addEventListener('click', () => {
  decorPanel.classList.add('hidden');
  btnDecor.classList.remove('is-active');
});

btnFrame.addEventListener('click', () => {
  squareFrameUserOn = !squareFrameUserOn;
  btnFrame.classList.toggle('is-active', squareFrameUserOn);
  if (scene && !filmPlan) scene.setSquareFrame(squareFrameUserOn);
  persistDraft();
});

btnPhoto.addEventListener('click', async () => {
  if (!scene) return;
  const prevSeat = selectedSeat;
  const prevEye = selectedEyePiece;
  scene.setHighlights({ mode: 'pieces', selectedSeat: null, selectedEyePiece: null });
  scene.setSquareFrame(true);
  const restore = () => {
    if (!scene) return;
    scene.setSquareFrame(Boolean(filmPlan) || squareFrameUserOn);
    scene.setHighlights({ mode, selectedSeat: prevSeat, selectedEyePiece: prevEye });
  };
  try {
    const { openPhoto } = await import('../photoRender.js');
    await openPhoto({
      viewer: scene.toPhotoViewer(),
      picture: scene.getSquarePicture(),
      title: fileSlug(),
      onDownload: (blob) => {
        const url = URL.createObjectURL(blob);
        downloadUrl(url, `${fileSlug()}.png`);
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      },
      onError: () => {
        downloadUrl(scene.captureSquarePNG(1024), `${fileSlug()}.png`);
        restore();
      },
      onClose: restore,
    });
  } catch {
    downloadUrl(scene.captureSquarePNG(1024), `${fileSlug()}.png`);
    restore();
  }
});

btnFilm.addEventListener('click', () => {
  if (filmPlan) closeFilm();
  else openFilm();
});
btnFilmPlay.addEventListener('click', () => {
  if (!filmPlan) return;
  if (filmPlaying) stopFilmLoop();
  else startFilmLoop();
});
filmSlider.addEventListener('input', () => {
  stopFilmLoop();
  renderFilmAt(Number(filmSlider.value));
});
btnFilmRecord.addEventListener('click', recordFilmVideo);
btnFilmClose.addEventListener('click', closeFilm);

btnCode.addEventListener('click', () => {
  const open = codePanel.classList.toggle('hidden');
  btnCode.classList.toggle('is-active', !open);
  if (!open && history) {
    codeEditor.value = currentDSL();
    showCodeError(null);
  }
});

btnCloseCode.addEventListener('click', () => {
  codePanel.classList.add('hidden');
  btnCode.classList.remove('is-active');
});

btnApplyCode.addEventListener('click', async () => {
  try {
    showCodeError(null);
    await loadFromDSL(codeEditor.value, { preserveCamera: true });
    codeEditor.blur();
    syncUI();
  } catch (err) {
    showCodeError(err.message);
  }
});

let shareResetTimer = null;
btnShare.addEventListener('click', async () => {
  if (!history || !scene) return;
  try {
    const token = await encodeShareState({
      dsl: currentDSL(),
      decor: currentDecor,
      camera: scene.getCameraState(),
      frame: squareFrameUserOn,
      name: activeSaveName,
    });
    const hash = `${SHARE_HASH_PREFIX}${token}`;
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
    window.history.replaceState(null, '', hash);
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (copied) {
      btnShare.textContent = `✓ ${tr('Lien copié')}`;
      if (shareResetTimer) clearTimeout(shareResetTimer);
      shareResetTimer = setTimeout(() => {
        btnShare.textContent = `🔗 ${tr('Partager')}`;
      }, 2200);
    } else {
      window.prompt(tr('Lien à copier :'), url);
    }
  } catch (err) {
    showCodeError(err.message);
  }
});

btnSave.addEventListener('click', () => {
  if (!history) return;
  const name = window.prompt(tr('Nom du modèle :'), activeSaveName || tr('Mon personnage'));
  if (!name || !name.trim()) return;
  const cleanName = name.trim();
  const updateSame = activeSaveId && activeSaveName && cleanName.toLowerCase() === activeSaveName.toLowerCase();
  const saved = saveGame({
    id: updateSame ? activeSaveId : null,
    name: cleanName,
    code: currentDSL(),
    ...captureSceneMeta(),
  });
  activeSaveId = saved.id;
  activeSaveName = saved.name;
  refreshSavedSelect(saved.id);
  syncUI();
});

presetSelect.addEventListener('change', async () => {
  const id = presetSelect.value;
  if (!id) return;
  const preset = GAME_PRESETS.find((p) => p.id === id);
  presetSelect.value = '';
  if (!preset) return;
  try {
    if (preset.decor) {
      currentDecor = {
        floor: preset.decor.floor || 'none',
        background: preset.decor.background || 'studio',
        rest: preset.decor.rest !== false,
        freeTilt: [...(preset.decor.freeTilt || [0, 0, 0])],
      };
      syncDecorPanel();
    }
    activeSaveId = null;
    activeSaveName = preset.name;
    refreshSavedSelect(null);
    await loadFromDSL(preset.code);
    if (preset.camera && scene) {
      scene.setCameraView({ position: preset.camera.position, target: preset.camera.target });
    }
    syncUI();
  } catch (err) {
    showCodeError(err.message);
  }
});

savedSelect.addEventListener('change', async () => {
  const id = savedSelect.value;
  if (!id) {
    activeSaveId = null;
    activeSaveName = null;
    syncUI();
    return;
  }
  const item = listSavedGames().find((s) => s.id === id);
  if (!item) return;
  try {
    if (item.decor) {
      currentDecor = {
        floor: item.decor.floor === 'puzzle' || item.decor.floor === 'road' ? item.decor.floor : 'none',
        background: item.decor.background === 'playroom' ? 'playroom' : 'studio',
        rest: item.decor.rest !== false,
        freeTilt: Array.isArray(item.decor.freeTilt) && item.decor.freeTilt.length === 3 ? [...item.decor.freeTilt] : [0, 0, 0],
      };
      syncDecorPanel();
    }
    if (typeof item.frame === 'boolean') {
      squareFrameUserOn = item.frame;
      btnFrame.classList.toggle('is-active', squareFrameUserOn);
    }
    await loadFromDSL(item.code);
    if (item.camera?.position && item.camera?.target && scene) {
      scene.setCameraView({ position: item.camera.position, target: item.camera.target });
    }
    activeSaveId = item.id;
    activeSaveName = item.name;
    refreshSavedSelect(item.id);
    syncUI();
  } catch (err) {
    showCodeError(err.message);
  }
});

btnDeleteSave.addEventListener('click', () => {
  if (!activeSaveId) return;
  if (!window.confirm(tr('Supprimer la sauvegarde « {x} » ?').replace('{x}', activeSaveName || ''))) return;
  deleteSavedGame(activeSaveId);
  activeSaveId = null;
  activeSaveName = null;
  refreshSavedSelect(null);
  syncUI();
});

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === 'z' && !e.shiftKey) {
    e.preventDefault();
    btnUndo.click();
  } else if ((e.ctrlKey || e.metaKey) && (key === 'y' || (key === 'z' && e.shiftKey))) {
    e.preventDefault();
    btnRedo.click();
  } else if (key === 'r' && !e.ctrlKey && !e.metaKey) {
    turnSelected(e.shiftKey ? -1 : 1);
  } else if (key === 'escape') {
    selectedSeat = null;
    selectedEyePiece = null;
    syncUI();
  } else if ((key === 'delete' || key === 'backspace') && mode === 'eyes' && selectedEyePiece !== null) {
    e.preventDefault();
    removeSelectedEye();
  }
});

async function loadFromDSL(source, { preserveCamera = false } = {}) {
  if (filmPlan) closeFilm();
  const program = parseGameDSL(source);
  const poly = await loadLocalPolyhedron(program.base);
  const shell = makeShell(program.shell);
  checkShell(poly, shell);
  const nextSeats = makeSeats(poly);
  const nextArr = applyGameProgram(nextSeats, program);

  const camState = preserveCamera && scene ? scene.getCameraState() : null;
  if (scene) scene.dispose();

  currentBase = program.base;
  polyPicker.setSelected(currentBase);
  currentShellOpts = {
    shape: program.shell.shape,
    size: [...program.shell.size],
    tilt: [...program.shell.tilt],
    offset: [...(program.shell.offset || [0, 0, 0])],
  };
  syncShellPanel();
  seats = nextSeats;
  selectedSeat = null;
  selectedEyePiece = null;
  history = createHistory(nextArr);
  scene = new GameScene(viewport, {
    poly,
    shell,
    seats,
    onPieceClick: handlePieceClick,
    onPieceRightClick: handlePieceRightClick,
    onPieceWheel: (piece, deltaY) => {
      if (!history || filmPlan || mode !== 'accessories') return false;
      if (!history.present.accessories?.[piece]) return false;
      const factor = deltaY < 0 ? 1.1 : 1 / 1.1;
      commit(scaleAccessory(history.present, piece, factor), { animate: false });
      return true;
    },
  });
  scene.setDecor(currentDecor);
  scene.setSquareFrame(squareFrameUserOn);
  scene.controls.addEventListener('end', persistDraft);
  if (camState) scene.setCameraView(camState);
  scene.setArrangement(history.present, { animate: false });
  syncUI();
}

// Boot: restore draft if valid, else load default Rhombicuboctahedron in an egg
refreshSavedSelect(null);
loadCatalog()
  .then((catalog) => {
    polyPicker.setCatalog(catalog);
    polyPicker.setSelected(currentBase);
    catalogLoaded = true;
  })
  .catch(() => {
    /* keep default core playable if catalog fails to load */
  });
const initialHash = window.location.hash;
const initialDraft = loadGameDraft();
const defaultDSL = serializeGameProgram({
  base: DEFAULT_BASE,
  shell: DEFAULT_SHELL,
  arrangement: null,
});

async function bootInitialModel() {
  if (initialHash && initialHash.startsWith(SHARE_HASH_PREFIX)) {
    try {
      const shared = await decodeShareState(initialHash);
      currentDecor = shared.decor;
      syncDecorPanel();
      squareFrameUserOn = shared.frame;
      btnFrame.classList.toggle('is-active', squareFrameUserOn);
      activeSaveId = null;
      activeSaveName = shared.name;
      await loadFromDSL(shared.dsl);
      if (shared.camera && scene) {
        scene.setCameraView({ position: shared.camera.position, target: shared.camera.target });
      }
      return;
    } catch {
      /* fall through to draft/default if share link is malformed */
    }
  }
  if (initialDraft) {
    try {
      const trimmed = initialDraft.trim();
      if (trimmed.startsWith('{')) {
        const parsed = JSON.parse(trimmed);
        if (parsed.decor) {
          currentDecor = {
            floor: parsed.decor.floor === 'puzzle' || parsed.decor.floor === 'road' ? parsed.decor.floor : 'none',
            background: parsed.decor.background === 'playroom' ? 'playroom' : 'studio',
            rest: parsed.decor.rest !== false,
            freeTilt: Array.isArray(parsed.decor.freeTilt) && parsed.decor.freeTilt.length === 3 ? [...parsed.decor.freeTilt] : [0, 0, 0],
          };
          syncDecorPanel();
        }
        if (typeof parsed.frame === 'boolean') {
          squareFrameUserOn = parsed.frame;
          btnFrame.classList.toggle('is-active', squareFrameUserOn);
        }
        await loadFromDSL(parsed.code);
        if (parsed.camera?.position && parsed.camera?.target && scene) {
          scene.setCameraView({ position: parsed.camera.position, target: parsed.camera.target });
        }
        return;
      }
      await loadFromDSL(initialDraft);
      return;
    } catch {
      /* fall through to default */
    }
  }
  await loadFromDSL(defaultDSL);
}

bootInitialModel()
  .then(() => {
    // Expose lightweight debug handle for automated checks (no studio globals)
    window.__jeu = {
      getState: () => ({
        base: currentBase,
        shell: currentShellOpts,
        mode,
        selectedSeat,
        selectedEyePiece,
        arrangement: history.present,
        pieceCount: scene.pieceGroups.length,
        canUndo: canUndo(history),
        canRedo: canRedo(history),
      }),
      clickPiece: (i) => handlePieceClick(i),
      selectedPiece: () => (selectedSeat !== null ? pieceOn(history.present, selectedSeat) : null),
    };

    // Connect local WebSocket bridge for mcp/jeu-server.js (localhost only, port 5181)
    const seededRng = (seed) => {
      let s = Math.abs(Math.trunc(Number(seed) || 1)) % 2147483647 || 1;
      return () => {
        s = (s * 16807) % 2147483647;
        return s / 2147483647;
      };
    };
    const publicState = () => {
      const arr = history.present;
      return {
        polyId: currentBase,
        shell: currentShellOpts,
        mode,
        selectedSeat: selectedSeat !== null ? selectedSeat + 1 : null,
        selectedEyePiece: selectedEyePiece !== null ? selectedEyePiece + 1 : null,
        pieceCount: arr.places.length,
        places: arr.places.map((p, idx) => ({ piece: idx + 1, seat: p.seat + 1, turn: p.turn })),
        eyes: Object.entries(arr.eyes).map(([pieceIdx, eye]) => ({ piece: Number(pieceIdx) + 1, color: eye.color })),
        eyeCount: Object.keys(arr.eyes).length,
        canUndo: canUndo(history),
        canRedo: canRedo(history),
        camera: scene.getCameraState(),
        lookTarget: scene.manualLookTarget
          ? [scene.manualLookTarget.x, scene.manualLookTarget.y, scene.manualLookTarget.z]
          : 'auto',
      };
    };

    initMcpBridge(
      {
        get_state: () => publicState(),
        swap: ({ a, b, animate = true }) => {
          selectedSeat = null;
          commit(swapSeats(seats, history.present, Number(a) - 1, Number(b) - 1), { animate });
          return publicState();
        },
        turn: ({ seat, by = 1, animate = true }) => {
          commit(turnSeat(seats, history.present, Number(seat) - 1, Number(by)), { animate });
          return publicState();
        },
        shuffle: ({ seed, animate = true } = {}) => {
          selectedSeat = null;
          selectedEyePiece = null;
          const rng = seed !== undefined ? seededRng(seed) : Math.random;
          commit(shuffle(seats, history.present, rng), { animate });
          return publicState();
        },
        reset: ({ animate = true } = {}) => {
          selectedSeat = null;
          selectedEyePiece = null;
          commit(firstArrangement(seats), { animate });
          return publicState();
        },
        undo: ({ animate = true } = {}) => {
          if (canUndo(history)) {
            selectedSeat = null;
            selectedEyePiece = null;
            history = undoHistory(history);
            scene.setArrangement(history.present, { animate });
            syncUI();
          }
          return publicState();
        },
        redo: ({ animate = true } = {}) => {
          if (canRedo(history)) {
            selectedSeat = null;
            selectedEyePiece = null;
            history = redoHistory(history);
            scene.setArrangement(history.present, { animate });
            syncUI();
          }
          return publicState();
        },
        set_eye: ({ piece, color = null }) => {
          const p = Number(piece) - 1;
          const eye = color ? { color: String(color) } : null;
          const next = setEye(history.present, p, eye);
          checkArrangement(seats, next);
          commit(next, { animate: false });
          return publicState();
        },
        move_eye: ({ from, to }) => {
          const next = moveEye(history.present, Number(from) - 1, Number(to) - 1);
          commit(next, { animate: false });
          return publicState();
        },
        set_arrangement: ({ reset = false, swaps = [], turns = [], places = null, eyes = null, animate = true } = {}) => {
          let next = reset ? firstArrangement(seats) : history.present;
          if (Array.isArray(places)) {
            const mapped = new Array(seats.typeOf.length);
            for (const entry of places) {
              mapped[Number(entry.piece) - 1] = { seat: Number(entry.seat) - 1, turn: Number(entry.turn || 0) };
            }
            next = { ...next, places: mapped };
          } else {
            for (const pair of swaps) {
              next = swapSeats(seats, next, Number(pair[0]) - 1, Number(pair[1]) - 1);
            }
            for (const item of turns) {
              next = turnSeat(seats, next, Number(item[0]) - 1, Number(item[1] ?? 1));
            }
          }
          if (Array.isArray(eyes)) {
            const eyeMap = {};
            for (const item of eyes) {
              if (item && item.piece !== undefined) {
                eyeMap[Number(item.piece) - 1] = { color: String(item.color || activeIrisColor) };
              }
            }
            next = { ...next, eyes: eyeMap };
          }
          checkArrangement(seats, next);
          selectedSeat = null;
          selectedEyePiece = null;
          commit(next, { animate });
          return publicState();
        },
        set_look: ({ target = null } = {}) => {
          scene.setLookTarget(target === 'auto' || target === 'camera' ? null : target);
          return publicState();
        },
        set_view: (params = {}) => {
          scene.setCameraView(params);
          return publicState();
        },
        get_code: () => ({ code: currentDSL(), decor: currentDecor, frame: squareFrameUserOn }),
        set_code: async ({ code, preserveCamera = true } = {}) => {
          await loadFromDSL(String(code || ''), { preserveCamera });
          return publicState();
        },
        set_decor: (params = {}) => {
          applyDecor({ ...currentDecor, ...params });
          return { decor: currentDecor };
        },
        get_share_link: async () => {
          const token = await encodeShareState({
            dsl: currentDSL(),
            decor: currentDecor,
            camera: scene.getCameraState(),
            frame: squareFrameUserOn,
            name: activeSaveName,
          });
          return {
            url: `${window.location.origin}${window.location.pathname}${window.location.search}${SHARE_HASH_PREFIX}${token}`,
          };
        },
        screenshot: () => ({ dataUrl: scene.capturePNG(), camera: scene.getCameraState() }),
      },
      { url: 'ws://127.0.0.1:5181' }
    );
    syncUI();
  })
  .catch(() => {
    hintEl.textContent = tr('Impossible de charger le polyèdre.');
  });
