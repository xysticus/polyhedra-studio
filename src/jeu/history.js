/**
 * Undo / redo history for immutable game arrangements.
 * Pure data module (no DOM, no three.js) tested directly with node --test.
 */

const MAX_PAST = 200;

export const createHistory = (initial) => ({ past: [], present: initial, future: [] });

export const canUndo = ({ past }) => past.length > 0;
export const canRedo = ({ future }) => future.length > 0;

export function pushHistory(history, next) {
  if (next === history.present) return history;
  const past = history.past.length >= MAX_PAST
    ? [...history.past.slice(history.past.length - MAX_PAST + 1), history.present]
    : [...history.past, history.present];
  return { past, present: next, future: [] };
}

export function undoHistory(history) {
  if (!canUndo(history)) return history;
  const present = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present,
    future: [history.present, ...history.future],
  };
}

export function redoHistory(history) {
  if (!canRedo(history)) return history;
  const [present, ...future] = history.future;
  return {
    past: [...history.past, history.present],
    present,
    future,
  };
}
