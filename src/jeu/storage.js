/**
 * LocalStorage persistence for saved construction-game models and working draft.
 * Uses a dedicated `jeu_construction_` prefix, separate from the studio's keys.
 */

const SAVES_KEY = 'jeu_construction_saves_v1';
const DRAFT_KEY = 'jeu_construction_draft_v1';
const PALETTE_KEY = 'jeu_construction_palette_v1';

const getStore = (storage) => storage ?? globalThis.localStorage;

export function listSavedGames(storage) {
  try {
    const raw = getStore(storage).getItem(SAVES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

export function saveGame({ id, name, code, decor = null, camera = null, frame = false }, storage) {
  const store = getStore(storage);
  const saves = listSavedGames(store);
  const now = Date.now();
  const cleanName = (name || 'Modèle sans nom').trim() || 'Modèle sans nom';

  let existing = id
    ? saves.find((s) => s.id === id)
    : saves.find((s) => s.name.toLowerCase() === cleanName.toLowerCase());

  if (existing) {
    existing.name = cleanName;
    existing.code = code;
    existing.decor = decor;
    existing.camera = camera;
    existing.frame = Boolean(frame);
    existing.updatedAt = now;
  } else {
    existing = {
      id: `g_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      code,
      decor,
      camera,
      frame: Boolean(frame),
      updatedAt: now,
    };
    saves.unshift(existing);
  }

  store.setItem(SAVES_KEY, JSON.stringify(saves));
  return existing;
}

export function deleteSavedGame(id, storage) {
  const store = getStore(storage);
  const saves = listSavedGames(store).filter((s) => s.id !== id);
  store.setItem(SAVES_KEY, JSON.stringify(saves));
  return saves;
}

export function saveGameDraft(code, storage) {
  try {
    getStore(storage).setItem(DRAFT_KEY, code);
  } catch {
    /* ignore quota errors */
  }
}

export function loadGameDraft(storage) {
  try {
    return getStore(storage).getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

export function loadCustomPalette(storage) {
  try {
    const raw = getStore(storage).getItem(PALETTE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)) : [];
  } catch {
    return [];
  }
}

export function saveCustomPalette(colors, storage) {
  try {
    getStore(storage).setItem(PALETTE_KEY, JSON.stringify(colors));
  } catch {
    /* ignore quota errors */
  }
}
