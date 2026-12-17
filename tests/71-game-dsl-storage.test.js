import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSeats } from '../src/jeu/seats.js';
import { clearance, fitShellToPoly, makeShell } from '../src/jeu/shell.js';
import { clearAccessories, firstArrangement, rotateAccessory, setAccessory, setAllPieceColors, setEye, setPieceColor, swapSeats, turnSeat } from '../src/jeu/arrangement.js';
import { applyGameProgram, DEFAULT_BASE, DEFAULT_SHELL, parseGameDSL, serializeGameProgram } from '../src/jeu/dsl.js';
import { deleteSavedGame, listSavedGames, loadGameDraft, saveGame, saveGameDraft } from '../src/jeu/storage.js';

const rhombicuboctahedron = () => {
  const data = JSON.parse(fs.readFileSync('public/polyhedra-data/geom/Rhombicuboctahedron.json', 'utf8'));
  return { vertices: data.vertices, faces: data.faces };
};

const makeMemoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
};

test('71.1 parseGameDSL parses base, shell, place, eye and comments while preserving hex colors', () => {
  const src = `
    # Mon personnage
    POLYHEDRA::base = Cuboctahedron
    SHELL::shape = ellipsoid
    SHELL::size = 1.25, 1.75, 1.1 // proportions
    SHELL::tilt = 0, 15, -10

    place(3, on: 5, turn: 1) # rotation
    place(5, on: 3)
    eye(7, color: #16A34A)
  `;
  const prog = parseGameDSL(src);
  assert.equal(prog.base, 'Cuboctahedron');
  assert.equal(prog.shell.shape, 'ellipsoid');
  assert.deepEqual(prog.shell.size, [1.25, 1.75, 1.1]);
  assert.deepEqual(prog.shell.tilt, [0, 15, -10]);
  assert.deepEqual(prog.places.get(2), { seat: 4, turn: 1 });
  assert.deepEqual(prog.places.get(4), { seat: 2, turn: 0 });
  assert.deepEqual(prog.eyes.get(6), { color: '#16a34a' });
});

test('71.2 applyGameProgram + serializeGameProgram round-trip identically', () => {
  const poly = rhombicuboctahedron();
  const seats = makeSeats(poly);
  const [sqA, sqB] = seats.types.find((t) => t.sides === 4).seats;

  let arr = firstArrangement(seats);
  arr = swapSeats(seats, arr, sqA, sqB);
  arr = turnSeat(seats, arr, sqB, 1);
  arr = setEye(arr, sqA, { color: '#db2777' });

  const shell = { shape: 'egg', size: [1.4, 1.9, 1.25], tilt: [5, -10, 0] };
  const text = serializeGameProgram({ base: 'Rhombicuboctahedron', shell, arrangement: arr });

  const prog1 = parseGameDSL(text);
  const arr1 = applyGameProgram(seats, prog1);
  assert.deepEqual(arr1, arr);

  const text2 = serializeGameProgram({ base: prog1.base, shell: prog1.shell, arrangement: arr1 });
  assert.equal(text2, text);
});

test('71.3 parseGameDSL & applyGameProgram reject invalid directives, duplicates and incompatible seats', () => {
  assert.throws(() => parseGameDSL('SHELL::shape = cone'), /Forme de coque inconnue/);
  assert.throws(() => parseGameDSL('SHELL::size = 1, -2, 1'), /trois tailles positives/);
  assert.throws(() => parseGameDSL('place(1, on: 2)\nplace(1, on: 3)'), /placée deux fois/);
  assert.throws(() => parseGameDSL('eye(2, color: #0284c7)\neye(2, color: #16a34a)'), /déjà un œil/);
  assert.throws(() => parseGameDSL('eye(2, color: rouge)'), /Couleur invalide/);
  assert.throws(() => parseGameDSL('UNKNOWN::foo = 1'), /Directive inconnue/);
  assert.throws(() => parseGameDSL('foo(1)'), /Instruction inconnue/);

  const poly = rhombicuboctahedron();
  const seats = makeSeats(poly);
  const sq = seats.types.find((t) => t.sides === 4).seats[0];
  const tri = seats.types.find((t) => t.sides === 3).seats[0];
  const badSwap = parseGameDSL(`place(${sq + 1}, on: ${tri + 1})\nplace(${tri + 1}, on: ${sq + 1})`);
  assert.throws(() => applyGameProgram(seats, badSwap), /ne va pas sur la face/);
});

test('71.4 defaults when script is empty', () => {
  const prog = parseGameDSL('');
  assert.equal(prog.base, DEFAULT_BASE);
  assert.deepEqual(prog.shell, DEFAULT_SHELL);
  assert.equal(prog.places.size, 0);
  assert.equal(prog.eyes.size, 0);
});

test('71.5 storage.js saves, updates, lists, deletes and handles drafts', () => {
  const store = makeMemoryStorage();
  assert.deepEqual(listSavedGames(store), []);

  const a = saveGame({ name: 'Pingouin', code: 'POLYHEDRA::base = Rhombicuboctahedron\n' }, store);
  assert.equal(listSavedGames(store).length, 1);

  const a2 = saveGame({ name: 'pingouin', code: 'POLYHEDRA::base = Cuboctahedron\n' }, store);
  assert.equal(a2.id, a.id);
  assert.equal(listSavedGames(store).length, 1);
  assert.match(listSavedGames(store)[0].code, /Cuboctahedron/);

  const b = saveGame({ id: null, name: 'Hibou', code: 'SHELL::shape = ellipsoid\n' }, store);
  assert.notEqual(b.id, a.id);
  assert.equal(listSavedGames(store).length, 2);

  deleteSavedGame(b.id, store);
  deleteSavedGame(a.id, store);
  assert.deepEqual(listSavedGames(store), []);

  saveGameDraft('SHELL::shape = ellipsoid\n', store);
  assert.equal(loadGameDraft(store), 'SHELL::shape = ellipsoid\n');

  store.setItem('jeu_construction_saves_v1', '{bad json');
  assert.deepEqual(listSavedGames(store), []);
});

test('71.6 color(piece, #hex) and color(*, #hex) parse, apply, and round-trip', () => {
  const poly = rhombicuboctahedron();
  const seats = makeSeats(poly);
  let arr = firstArrangement(seats);
  arr = setPieceColor(arr, 0, '#EF4444');
  arr = setPieceColor(arr, 5, '#10b981');
  assert.equal(arr.colors[0], '#ef4444');

  const text = serializeGameProgram({ base: 'Rhombicuboctahedron', shell: DEFAULT_SHELL, arrangement: arr });
  assert.match(text, /color\(1, #ef4444\)/);
  assert.match(text, /color\(6, #10b981\)/);
  const arrBack = applyGameProgram(seats, parseGameDSL(text));
  assert.deepEqual(arrBack, arr);

  const all = setAllPieceColors(arr, '#8b5cf6');
  const allText = serializeGameProgram({ base: 'Rhombicuboctahedron', shell: DEFAULT_SHELL, arrangement: all });
  assert.match(allText, /color\(\*, #8b5cf6\)/);
  const allBack = applyGameProgram(seats, parseGameDSL(allText));
  assert.deepEqual(allBack, all);

  const override = applyGameProgram(seats, parseGameDSL('color(*, #111111)\ncolor(2, #ffffff)\n'));
  assert.equal(override.colors[0], '#111111');
  assert.equal(override.colors[1], '#ffffff');
  assert.equal(override.colors[25], '#111111');
});

test('71.7 accessories plug in, rotate, exclude eyes on same hole, and round-trip in DSL', () => {
  const poly = rhombicuboctahedron();
  const seats = makeSeats(poly);
  let arr = firstArrangement(seats);
  arr = setEye(arr, 2, { color: '#0284c7' });
  arr = setAccessory(arr, 2, { type: 'fin', color: '#F97316', angle: 90 });
  assert.equal(arr.eyes[2], undefined, 'plugging an accessory removes existing eye in the same hole');
  arr = rotateAccessory(arr, 2, 45);
  assert.equal(arr.accessories[2].angle, 135);
  arr = setAccessory(arr, 10, { type: 'tuft', color: '#ec4899', angle: 0 });

  const text = serializeGameProgram({ base: 'Rhombicuboctahedron', shell: DEFAULT_SHELL, arrangement: arr });
  assert.match(text, /accessory\(3, type: fin, color: #f97316, angle: 135\)/);
  assert.match(text, /accessory\(11, type: tuft, color: #ec4899\)/);
  const back = applyGameProgram(seats, parseGameDSL(text));
  assert.deepEqual(back, arr);

  assert.throws(() => parseGameDSL('accessory(1, type: hat)'), /Accessoire inconnu/);
  assert.throws(() => applyGameProgram(seats, parseGameDSL('eye(1)\naccessory(1, type: fin)')), /déjà un œil/);

  const cleared = clearAccessories(arr);
  assert.deepEqual(cleared.accessories, {});
});

test('71.8 fitShellToPoly leaves spacious shell unchanged and scales up a too-small shell', () => {
  const poly = rhombicuboctahedron();
  const spacious = { shape: 'egg', size: [1.3, 1.8, 1.2], tilt: [0, 0, 0] };
  assert.deepEqual(fitShellToPoly(poly, spacious), spacious);

  const tiny = { shape: 'ellipsoid', size: [0.5, 0.7, 0.5], tilt: [10, 0, 0] };
  const fitted = fitShellToPoly(poly, tiny, 0.06);
  assert.ok(clearance(poly, makeShell(fitted)) >= 0.055);
  assert.deepEqual(fitted.tilt, [10, 0, 0]);
});
