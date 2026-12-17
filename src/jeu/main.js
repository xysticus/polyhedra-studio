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
import { checkArrangement, clearAccessories, firstArrangement, moveEye, pieceOn, rotateAccessory, setAccessory, setAllPieceColors, setEye, setPieceColor, shuffle, swapSeats, turnSeat } from './arrangement.js';
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory } from './history.js';
import { applyGameProgram, DEFAULT_BASE, DEFAULT_SHELL, parseGameDSL, serializeGameProgram } from './dsl.js';
import { deleteSavedGame, listSavedGames, loadGameDraft, saveGame, saveGameDraft } from './storage.js';
import { GameScene } from './scene.js';

const IRIS_COLORS = ['#0284c7', '#16a34a', '#d97706', '#db2777', '#1e293b'];
const PAINT_COLORS = ['#1e9bd7', '#f59e0b', '#ef4444', '#10b981', '#8b5cf6', '#ec4899', '#f97316', '#f8fafc', '#1e293b', '#14b8a6'];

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
const btnCode = el('button', {
  type: 'button',
  id: 'btn-code',
  className: 'jeu-btn',
  textContent: tr('Code'),
  title: tr('Afficher ou masquer le code du modèle'),
});
const btnCore = el('button', {
  type: 'button',
  id: 'btn-core',
  className: 'jeu-btn',
  textContent: tr('Cœur'),
  title: tr('Choisir le polyèdre cœur'),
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
    btnSave,
    btnDeleteSave,
    el('span', { className: 'jeu-sep' }),
    btnCore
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

const eyePanel = el(
  'div',
  { className: 'jeu-eye-panel hidden', id: 'jeu-eye-panel' },
  el('span', { className: 'jeu-swatch-label', textContent: tr('Couleur de l’iris') }),
  ...swatchButtons,
  el('span', { className: 'jeu-sep' }),
  btnRemoveEye,
  eyeCountEl
);

// Paint palette pill (visible only in Peindre mode)
let activePaintColor = PAINT_COLORS[0];
const paintColorPicker = el('input', {
  type: 'color',
  id: 'jeu-paint-picker',
  className: 'jeu-color-picker',
  value: activePaintColor,
  title: tr('Choisir une autre couleur'),
});
const paintSwatchButtons = PAINT_COLORS.map((hex, idx) => {
  const b = el('button', {
    type: 'button',
    className: `jeu-swatch${idx === 0 ? ' is-active' : ''}`,
    title: tr('Couleur de peinture'),
    ariaLabel: hex,
  });
  b.style.background = hex;
  b.addEventListener('click', () => {
    activePaintColor = hex;
    paintColorPicker.value = hex;
    paintSwatchButtons.forEach((btn) => btn.classList.toggle('is-active', btn === b));
  });
  return b;
});
paintColorPicker.addEventListener('input', () => {
  activePaintColor = paintColorPicker.value.toLowerCase();
  paintSwatchButtons.forEach((btn) => btn.classList.remove('is-active'));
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
  ...paintSwatchButtons,
  paintColorPicker,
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

app.append(topBar, eyePanel, accPanel, paintPanel, codePanel, footer);

// Game state
let currentBase = DEFAULT_BASE;
let currentShellOpts = { shape: DEFAULT_SHELL.shape, size: [...DEFAULT_SHELL.size], tilt: [...DEFAULT_SHELL.tilt] };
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
    hintEl.textContent = tr('Clique sur un trou pour enficher ou retirer l’accessoire ; clic droit pour le tourner.');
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
  saveGameDraft(code);
  btnDeleteSave.disabled = !activeSaveId;
}

function commit(nextArr, { animate = true } = {}) {
  if (nextArr === history.present) return;
  history = pushHistory(history, nextArr);
  scene.setArrangement(history.present, { animate });
  syncUI();
}

function handlePieceClick(piece) {
  if (!history) return;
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
      commit(setAccessory(arr, piece, { type: activeAccType, color: activeAccColor, angle: existing?.angle || 0 }), { animate: false });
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
  if (!history || piece === null) return;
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

btnSave.addEventListener('click', () => {
  if (!history) return;
  const name = window.prompt(tr('Nom du modèle :'), activeSaveName || tr('Mon personnage'));
  if (!name || !name.trim()) return;
  const cleanName = name.trim();
  const updateSame = activeSaveId && activeSaveName && cleanName.toLowerCase() === activeSaveName.toLowerCase();
  const saved = saveGame({ id: updateSame ? activeSaveId : null, name: cleanName, code: currentDSL() });
  activeSaveId = saved.id;
  activeSaveName = saved.name;
  refreshSavedSelect(saved.id);
  syncUI();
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
    await loadFromDSL(item.code);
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
  };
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
  });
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
const initialDraft = loadGameDraft();
const defaultDSL = serializeGameProgram({
  base: DEFAULT_BASE,
  shell: DEFAULT_SHELL,
  arrangement: null,
});

(initialDraft ? loadFromDSL(initialDraft).catch(() => loadFromDSL(defaultDSL)) : loadFromDSL(defaultDSL))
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
        screenshot: () => ({ dataUrl: scene.capturePNG(), camera: scene.getCameraState() }),
      },
      { url: 'ws://127.0.0.1:5181' }
    );
    syncUI();
  })
  .catch(() => {
    hintEl.textContent = tr('Impossible de charger le polyèdre.');
  });
