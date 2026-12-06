/**
 * LocalStorage persistence for user-edited polyhedron DSL models & working draft.
 */

const SAVES_KEY = 'polyhedra_studio_saves_v1';
const DRAFT_KEY = 'polyhedra_studio_draft_v1';

export function listSavedModels() {
  try {
    const raw = localStorage.getItem(SAVES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

export function saveModel({ id, name, code }) {
  const saves = listSavedModels();
  const now = Date.now();
  const cleanName = (name || 'Modèle sans nom').trim();

  // Update existing by id or exact name match
  let existing = id ? saves.find((s) => s.id === id) : saves.find((s) => s.name.toLowerCase() === cleanName.toLowerCase());
  if (existing) {
    existing.name = cleanName;
    existing.code = code;
    existing.updatedAt = now;
  } else {
    existing = {
      id: `m_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      code,
      updatedAt: now,
    };
    saves.unshift(existing);
  }

  localStorage.setItem(SAVES_KEY, JSON.stringify(saves));
  return existing;
}

export function deleteSavedModel(id) {
  const saves = listSavedModels().filter((s) => s.id !== id);
  localStorage.setItem(SAVES_KEY, JSON.stringify(saves));
  return saves;
}

export function saveDraft(code) {
  try {
    localStorage.setItem(DRAFT_KEY, code);
  } catch {
    /* ignore quota errors */
  }
}

export function loadDraft() {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}
