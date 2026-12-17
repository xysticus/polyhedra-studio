/**
 * Pure, stateless assembly-film timeline (no DOM, no three.js).
 * Computes the complete pose of every piece, eye, and accessory strictly from `t` in [0, 1],
 * starting from the fresh neutral shape (every piece at home, no eyes, no accessories).
 */

import { clamp01, smoothstep, swapProfile, turnProfile } from './motion.js';

/**
 * Decompose the permutation `places` (piece -> { seat, turn }) into:
 * - `cycles`: arrays of piece indices of length >= 2 that exchange seats together;
 * - `turns`: piece indices staying on their own seat with `turn !== 0`.
 */
export function decomposeCycles(places) {
  const n = places.length;
  const visited = new Uint8Array(n);
  const cycles = [];
  const turns = [];

  for (let start = 0; start < n; start++) {
    if (visited[start]) continue;
    const p = places[start];
    if (p.seat === start) {
      visited[start] = 1;
      if (p.turn !== 0) turns.push(start);
      continue;
    }
    const cycle = [];
    let cur = start;
    while (!visited[cur]) {
      visited[cur] = 1;
      cycle.push(cur);
      cur = places[cur].seat;
    }
    if (cycle.length >= 2) cycles.push(cycle);
  }
  return { cycles, turns };
}

/**
 * Build a deterministic timeline plan for assembling `arrangement` from the neutral state.
 */
export function buildAssemblyPlan(arrangement, baseLift = 1.0) {
  const count = arrangement.places.length;
  const { cycles, turns } = decomposeCycles(arrangement.places);

  let cursor = 0.45; // brief pause on the fresh neutral shell
  const pieceEvents = [];

  for (const cycle of cycles) {
    const duration = cycle.length <= 2 ? 0.78 : cycle.length <= 4 ? 0.92 : 1.05;
    const laneStep = cycle.length === 2 ? 0.36 : 0.24;
    cycle.forEach((piece, idx) => {
      const target = arrangement.places[piece];
      pieceEvents.push({
        piece,
        kind: 'swap',
        fromSeat: piece,
        toSeat: target.seat,
        fromTurn: 0,
        toTurn: target.turn,
        lift: baseLift + (idx % 5) * laneStep,
        start: cursor,
        end: cursor + duration,
      });
    });
    cursor += duration + 0.12;
  }

  if (turns.length > 0) {
    const duration = 0.52;
    for (const piece of turns) {
      const target = arrangement.places[piece];
      pieceEvents.push({
        piece,
        kind: 'turn',
        fromSeat: piece,
        toSeat: piece,
        fromTurn: 0,
        toTurn: target.turn,
        lift: baseLift,
        start: cursor,
        end: cursor + duration,
      });
    }
    cursor += duration + 0.12;
  }

  const accEvents = [];
  const accPieces = Object.keys(arrangement.accessories || {})
    .map(Number)
    .sort((a, b) => a - b);
  if (accPieces.length > 0) {
    const dur = 0.36;
    const stagger = Math.min(0.16, 1.4 / accPieces.length);
    accPieces.forEach((piece, idx) => {
      accEvents.push({ piece, start: cursor + idx * stagger, end: cursor + idx * stagger + dur });
    });
    cursor += (accPieces.length - 1) * stagger + dur + 0.14;
  }

  const eyeEvents = [];
  const eyePieces = Object.keys(arrangement.eyes || {})
    .map(Number)
    .sort((a, b) => a - b);
  if (eyePieces.length > 0) {
    const dur = 0.34;
    const stagger = Math.min(0.16, 1.2 / eyePieces.length);
    eyePieces.forEach((piece, idx) => {
      eyeEvents.push({ piece, start: cursor + idx * stagger, end: cursor + idx * stagger + dur });
    });
    cursor += (eyePieces.length - 1) * stagger + dur + 0.12;
  }

  const gazeStart = cursor;
  const gazeDuration = eyePieces.length > 0 ? 1.05 : 0.45;
  const duration = Math.max(1.2, cursor + gazeDuration);

  return { count, duration, pieceEvents, accEvents, eyeEvents, gazeStart, gazeDuration, hasEyes: eyePieces.length > 0 };
}

/**
 * Evaluate the exact assembly state at normalized time `t` in [0, 1].
 */
export function evaluateAssembly(plan, t) {
  const sec = clamp01(t) * plan.duration;

  const pieces = new Array(plan.count);
  for (let i = 0; i < plan.count; i++) {
    pieces[i] = { fromSeat: i, toSeat: i, fromTurn: 0, toTurn: 0, lift: 0, blend: 0 };
  }
  for (const ev of plan.pieceEvents) {
    if (sec < ev.start) continue;
    if (sec >= ev.end) {
      pieces[ev.piece] = {
        fromSeat: ev.toSeat,
        toSeat: ev.toSeat,
        fromTurn: ev.toTurn,
        toTurn: ev.toTurn,
        lift: 0,
        blend: 0,
      };
      continue;
    }
    const u = (sec - ev.start) / (ev.end - ev.start);
    const { lift, blend } = ev.kind === 'turn' ? turnProfile(u, ev.lift) : swapProfile(u, ev.lift);
    pieces[ev.piece] = {
      fromSeat: ev.fromSeat,
      toSeat: ev.toSeat,
      fromTurn: ev.fromTurn,
      toTurn: ev.toTurn,
      lift,
      blend,
    };
  }

  const accessories = {};
  for (const ev of plan.accEvents) {
    if (sec < ev.start) {
      accessories[ev.piece] = { visible: false, offsetZ: 0.9 };
    } else if (sec >= ev.end) {
      accessories[ev.piece] = { visible: true, offsetZ: 0 };
    } else {
      const u = smoothstep((sec - ev.start) / (ev.end - ev.start));
      accessories[ev.piece] = { visible: true, offsetZ: 0.9 * (1 - u) };
    }
  }

  const eyes = {};
  for (const ev of plan.eyeEvents) {
    if (sec < ev.start) {
      eyes[ev.piece] = { visible: false, offsetZ: 0.8 };
    } else if (sec >= ev.end) {
      eyes[ev.piece] = { visible: true, offsetZ: 0 };
    } else {
      const u = smoothstep((sec - ev.start) / (ev.end - ev.start));
      eyes[ev.piece] = { visible: true, offsetZ: 0.8 * (1 - u) };
    }
  }

  let gazeYaw = null;
  if (plan.hasEyes && sec >= plan.gazeStart) {
    const u = clamp01((sec - plan.gazeStart) / plan.gazeDuration);
    // Glance smoothly left -> right -> center at the camera
    gazeYaw = Math.sin(u * Math.PI * 2) * (1 - u) * 0.48;
  }

  return { sec, pieces, accessories, eyes, gazeYaw };
}
