/**
 * Pure kinematics for the construction game (no three.js, no DOM):
 * - A piece NEVER rotates inside its socket: it lifts straight out, rotates, then lowers straight back in.
 * - A swap lifts both pieces completely clear of the model before moving them to each other's seats
 *   (with distinct cruise heights so they never cross through each other).
 * - Clamped eye gaze direction so all eyes track the same 3D point without flipping inside the piece.
 */

import { add, dot, length, unit } from './vectors.js';

export const MAX_GAZE_RAD = (42 * Math.PI) / 180;

export const clamp01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t);
export const smoothstep = (t) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

/**
 * Compute [lift, turnBlend] for a single-piece turn gesture (t in [0, 1]).
 * - [0, 0.30]: lift straight out from 0 to clearLift, turnBlend stays 0.
 * - [0.30, 0.70]: stay at clearLift, turnBlend goes smoothly from 0 to 1.
 * - [0.70, 1.00]: lower straight back from clearLift to 0, turnBlend stays 1.
 */
export function turnProfile(t, clearLift) {
  const u = clamp01(t);
  if (u < 0.3) return { lift: clearLift * smoothstep(u / 0.3), blend: 0 };
  if (u <= 0.7) return { lift: clearLift, blend: smoothstep((u - 0.3) / 0.4) };
  return { lift: clearLift * (1 - smoothstep((u - 0.7) / 0.3)), blend: 1 };
}

/**
 * Compute { lift, blend } for a piece moving from seat A to seat B (t in [0, 1]).
 * Apply as: q = slerp(fromQuat, toQuat, blend); pos = rotate(q, homeNormal) * lift.
 * Because pos follows the piece's own rotated seat normal:
 * - [0, 0.28]: lifts straight out along fromSeat's outward normal (blend = 0);
 * - [0.28, 0.72]: travels smoothly along the quaternion arc while staying above clearLift;
 * - [0.72, 1.00]: lowers straight in along toSeat's outward normal (blend = 1).
 */
export function swapProfile(t, clearLift) {
  const u = clamp01(t);
  if (u < 0.28) return { lift: clearLift * smoothstep(u / 0.28), blend: 0 };
  if (u <= 0.72) {
    const b = smoothstep((u - 0.28) / 0.44);
    return { lift: clearLift + Math.sin(b * Math.PI) * 0.22, blend: b };
  }
  return { lift: clearLift * (1 - smoothstep((u - 0.72) / 0.28)), blend: 1 };
}

/**
 * Given a target point expressed in an eye socket's local frame (where +Z is the outward normal `hole.axis`),
 * return a unit gaze direction whose angle from +Z is clamped to `maxAngle` (default 42°).
 */
export function clampedLocalGaze(localTarget, maxAngle = MAX_GAZE_RAD) {
  const d = length(localTarget) > 1e-6 ? unit(localTarget) : [0, 0, 1];
  const cosMax = Math.cos(maxAngle);
  if (d[2] >= cosMax) return d;
  const sinMax = Math.sin(maxAngle);
  const xyLen = Math.hypot(d[0], d[1]);
  if (xyLen < 1e-6) return [sinMax, 0, cosMax];
  const k = sinMax / xyLen;
  return [d[0] * k, d[1] * k, cosMax];
}

/**
 * Build a 3D transition plan comparing `fromArr` and `toArr`.
 * Returns an array of { piece, kind: 'turn'|'swap', fromSeat, toSeat, lift, duration }.
 */
export function buildMovePlan(fromArr, toArr, baseLift) {
  const moves = [];
  for (let piece = 0; piece < fromArr.places.length; piece++) {
    const a = fromArr.places[piece];
    const b = toArr.places[piece];
    if (a.seat === b.seat && a.turn === b.turn) continue;
    moves.push({
      piece,
      kind: a.seat === b.seat ? 'turn' : 'swap',
      fromSeat: a.seat,
      toSeat: b.seat,
      fromTurn: a.turn,
      toTurn: b.turn,
    });
  }
  const swaps = moves.filter((m) => m.kind === 'swap');
  const laneStep = swaps.length === 2 ? 0.36 : 0.22;
  let swapIdx = 0;
  for (const m of moves) {
    if (m.kind === 'turn') {
      m.lift = baseLift;
      m.duration = 0.42;
    } else {
      m.lift = baseLift + (swapIdx % 4) * laneStep;
      m.duration = swaps.length <= 2 ? 0.52 : 0.62;
      swapIdx++;
    }
  }
  return moves;
}

/**
 * Maximum outward radius of a built piece in its home frame (used to compute a collision-free clear lift).
 */
export function pieceMaxRadius(piece) {
  let maxR = 0;
  for (const v of piece.vertices) {
    const r = length(v);
    if (r > maxR) maxR = r;
  }
  return maxR;
}

/**
 * Minimum radial distance of a piece's bottom foot from the origin along its seat normal.
 */
export function pieceMinHeight(piece, seatNormal) {
  let minH = Infinity;
  for (const v of piece.vertices) {
    const h = dot(v, seatNormal);
    if (h < minH) minH = h;
  }
  return minH;
}

/**
 * Convert a 3x3 row-major rotation matrix (from seats.js / vectors.js) to a column-major 4x4 array for Three.js Matrix4.
 */
export const mat3ToThreeElements = (r) => [
  r[0][0], r[1][0], r[2][0], 0,
  r[0][1], r[1][1], r[2][1], 0,
  r[0][2], r[1][2], r[2][2], 0,
  0, 0, 0, 1,
];

/** Convenience re-export for computing world-space gaze from a list of vectors. */
export const offsetPoint = (p, dir, dist) => add(p, dir, dist);
