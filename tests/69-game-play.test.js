import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPoly } from './helpers.js';
import { checkShell, makeShell } from '../src/jeu/shell.js';
import { makeSeats } from '../src/jeu/seats.js';
import { buildPiece } from '../src/jeu/pieces.js';
import { firstArrangement, shuffle, swapSeats, turnSeat } from '../src/jeu/arrangement.js';
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory } from '../src/jeu/history.js';
import {
  MAX_GAZE_RAD,
  buildMovePlan,
  clampedLocalGaze,
  mat3ToThreeElements,
  pieceMaxRadius,
  pieceMinHeight,
  swapProfile,
  turnProfile,
} from '../src/jeu/motion.js';
import { computePolygonNormal } from '../src/mccooey.js';
import { length } from '../src/jeu/vectors.js';

test('69.1 History: push, undo, redo, branch clearing and no-op stability', () => {
  const s0 = { id: 0 };
  const s1 = { id: 1 };
  const s2 = { id: 2 };
  const s3 = { id: 3 };

  let h = createHistory(s0);
  assert.equal(canUndo(h), false);
  assert.equal(canRedo(h), false);
  assert.equal(pushHistory(h, s0), h, 'pushing identical reference is a no-op');

  h = pushHistory(pushHistory(h, s1), s2);
  assert.equal(h.present, s2);
  assert.equal(canUndo(h), true);
  assert.equal(canRedo(h), false);

  h = undoHistory(h);
  assert.equal(h.present, s1);
  assert.equal(canRedo(h), true);

  h = redoHistory(h);
  assert.equal(h.present, s2);
  assert.equal(canRedo(h), false);

  // Branching from s1 discards s2
  h = pushHistory(undoHistory(h), s3);
  assert.equal(h.present, s3);
  assert.equal(canRedo(h), false);
  assert.equal(undoHistory(h).present, s1);
});

test('69.2 Turn profile: a piece NEVER rotates inside its socket (lifts out, turns, lowers back)', () => {
  const lift = 1.4;
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    const p = turnProfile(t, lift);
    if (p.blend > 0 && p.blend < 1) {
      assert.equal(p.lift, lift, `at t=${t.toFixed(2)}, piece rotated while lift=${p.lift} < ${lift}`);
    }
    if (t <= 0.29) assert.equal(p.blend, 0, 'no rotation while lifting out');
    if (t >= 0.71) assert.equal(p.blend, 1, 'rotation finished before lowering back');
  }
  assert.deepEqual(turnProfile(0, lift), { lift: 0, blend: 0 });
  assert.deepEqual(turnProfile(1, lift), { lift: 0, blend: 1 });
});

test('69.3 Swap profile & move plan: lifts both pieces before rotating, on distinct cruise lanes', () => {
  const lift = 1.4;
  assert.equal(swapProfile(0.1, lift).blend, 0, 'lifting straight out first');
  assert.ok(swapProfile(0.5, lift).lift > lift, 'arcs strictly above clearLift at mid-flight');
  assert.equal(swapProfile(0.9, lift).blend, 1, 'lowering straight in at end');

  const seats = makeSeats(loadPoly('Rhombicuboctahedron'));
  const a0 = firstArrangement(seats);
  const squares = seats.types.find((t) => t.sides === 4).seats;
  const a1 = swapSeats(seats, a0, squares[0], squares[1]);
  const plan = buildMovePlan(a0, a1, lift);
  assert.equal(plan.length, 2);
  assert.notEqual(plan[0].lift, plan[1].lift, 'swapping pieces cruise at distinct heights');
  assert.ok(plan.every((m) => m.kind === 'swap' && m.lift >= lift));

  const aTurn = turnSeat(seats, a0, squares[0], 1);
  const turnPlan = buildMovePlan(a0, aTurn, lift);
  assert.equal(turnPlan.length, 1);
  assert.equal(turnPlan[0].kind, 'turn');

  // Shuffle moves keep eyes intact and only schedule moved pieces
  let seed = 11;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const mixed = shuffle(seats, a0, rng);
  const mixPlan = buildMovePlan(a0, mixed, lift);
  assert.ok(mixPlan.length > 0 && mixPlan.length <= 26);
});

test('69.4 Clamped eye gaze: tracks target within cone and clamps eyes facing away', () => {
  const ahead = clampedLocalGaze([0, 0, 5]);
  assert.ok(Math.abs(ahead[0]) < 1e-9 && Math.abs(ahead[1]) < 1e-9 && Math.abs(ahead[2] - 1) < 1e-9);

  const side = clampedLocalGaze([10, 0, 0]);
  assert.ok(Math.abs(length(side) - 1) < 1e-9);
  assert.ok(Math.abs(Math.acos(side[2]) - MAX_GAZE_RAD) < 1e-6);

  const behind = clampedLocalGaze([0, 0, -5]);
  assert.ok(Math.abs(length(behind) - 1) < 1e-9);
  assert.ok(behind[2] >= Math.cos(MAX_GAZE_RAD) - 1e-6, 'rear eye stays clamped to the rim');
});

test('69.5 Default Rhombicuboctahedron egg shell clears the core and mat3ToThreeElements is column-major', () => {
  const poly = loadPoly('Rhombicuboctahedron');
  const shell = makeShell({ shape: 'egg', size: [1.3, 1.8, 1.2], tilt: [0, 0, 0] });
  checkShell(poly, shell);

  const seats = makeSeats(poly);
  assert.equal(poly.faces.length, 26);
  assert.equal(seats.types.find((t) => t.sides === 4).seats.length, 18);
  assert.equal(seats.types.find((t) => t.sides === 3).seats.length, 8);

  const p0 = buildPiece(poly, shell, 0, { segments: 4, rings: 4 });
  const n0 = computePolygonNormal(poly.vertices, poly.faces[0]);
  assert.ok(pieceMaxRadius(p0) > pieceMinHeight(p0, n0));

  const m = [
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
  ];
  assert.deepEqual(mat3ToThreeElements(m), [
    1, 4, 7, 0,
    2, 5, 8, 0,
    3, 6, 9, 0,
    0, 0, 0, 1,
  ]);
});
