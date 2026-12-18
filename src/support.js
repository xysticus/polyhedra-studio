/**
 * What the model stands on: the socle (`socle(round, size: 1.2) { … }`) and the table (`table { … }`) of the code.
 * As soon as there is one of them the model rests, on POLYHEDRA::stand when it is written, else on its most stable face.
 *
 * The socle is a thin plate whose top face is given the operations of the block, so that every operation of the faces
 * works on it. It is built in the space of the posed model: its bottom on y = 0, the vertical through the centre of mass.
 */
import * as THREE from 'three';
import { buildPolyhedronMesh, triangulateFaces } from './polyEngine.js';
import { resolveCuts, resolveCutsNow } from './manifoldBuilder.js';
import { collectVisibleSolids, computePose } from './poseSolver.js';
import { hasPlace, PLACE_TABLES, STRAIGHT_REACH } from './backgrounds.js';
import { cameraAtTime, USUAL_AZIMUTH } from './cameraFraming.js';
import { modelUsesTime, programAtTime, socleUsesTime } from './timeExpr.js';
import { hasSocle, hasSupport, hasTable } from './hasSupport.js';

const ROUND_SIDES = 64;
const SIDES = { round: ROUND_SIDES, square: 4, hexagon: 6, octagon: 8 };
const SOCLE_LOOK = [{ type: 'color', value: '#334155' }, { type: 'material', value: 'matte' }];
const TABLE_LOOK = [{ type: 'color', value: '#d6d3d1' }, { type: 'material', value: 'matte' }];
const TABLE_RADIUS = 14; // in radii of the model
const DEFAULT_HEIGHT = 0.08; // of the plate, in distances from its centre to its sides

export { hasSocle, hasSupport, hasTable };

const meshOf = async (poly, program) => {
  const uncut = buildPolyhedronMesh(poly, program);
  return resolveCutsNow(uncut) ?? resolveCuts(uncut);
};

/** A right prism on y = 0; `points` [x, z] turn anticlockwise seen from above. */
function plate(points, height) {
  const n = points.length;
  const ring = [...points.keys()];
  return {
    name: 'Socle',
    vertices: [0, height].flatMap((y) => points.map(([x, z]) => [x, y, z])),
    faces: [[...ring].reverse(), ring.map((i) => i + n), ...ring.map((i) => [i, (i + 1) % n, n + ((i + 1) % n), n + i])],
  };
}

/**
 * The outline of the socle, [x, z] anticlockwise seen from above, and the distance from its centre to its sides: wide
 * enough for what touches it (`contact`, a convex polygon, a segment or a point) with a margin, never narrower than a
 * fair part of the model, then `size` times that. A polygon is turned so that it fits what it carries most closely.
 */
function outlineOf({ outline, size = 1 }, contact, R) {
  const margin = 0.16 * R;
  const least = 0.45 * R;
  if (outline === 'face' && contact.length >= 3) {
    const c = [0, 1].map((k) => contact.reduce((s, p) => s + p[k], 0) / contact.length);
    const near = Math.min(...contact.map((p, i) => {
      const q = contact[(i + 1) % contact.length];
      const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
      return Math.abs(dx * (c[1] - p[1]) - dz * (c[0] - p[0])) / (Math.hypot(dx, dz) || 1);
    }));
    const apothem = Math.max(near + margin, least) * size;
    const k = apothem / near;
    return { points: contact.map((p) => p.map((x, i) => c[i] + (x - c[i]) * k)), apothem };
  }
  const n = typeof outline === 'number' ? outline : SIDES[outline] ?? ROUND_SIDES;
  const step = (2 * Math.PI) / n;
  // angles of the side's normal: towards the viewer, or along a side of what it carries
  const turns = [Math.PI / 2, ...(n < ROUND_SIDES ? contact.map((p, i) => {
    const q = contact[(i + 1) % contact.length];
    return Math.atan2(q[0] - p[0], p[1] - q[1]);
  }) : [])];
  let best = null;
  for (const turn of turns) {
    let reach = 0;
    for (let i = 0; i < n; i++) {
      const [cx, cz] = [Math.cos(turn + i * step), Math.sin(turn + i * step)];
      for (const [x, z] of contact) reach = Math.max(reach, x * cx + z * cz);
    }
    if (!best || reach < best.reach - 1e-6 * R) best = { turn, reach };
  }
  const apothem = Math.max(best.reach + margin, least) * size;
  const r = apothem / Math.cos(Math.PI / n);
  return {
    points: Array.from({ length: n }, (_, i) => {
      const a = best.turn + step / 2 - i * step;
      return [r * Math.cos(a), r * Math.sin(a)];
    }),
    apothem,
  };
}

/**
 * The rules of the block alone, on a program of their own which keeps the definitions: shapes, palettes, materials.
 * `apart`: the operations add to the plate, without taking the place of its top.
 */
function blockProgram(program, ops, look, { apart = false } = {}) {
  const all = [...look, ...ops];
  const built = all.findIndex((op) => op.type !== 'color' && op.type !== 'material');
  if (apart && built >= 0) all.splice(built, 0, { type: 'begin', mode: 'union' });
  const rule = (rest) => ({ ops: rest, hidden: false, specificity: 0 });
  return {
    ...program,
    base: 'Socle', dual: false, morph: null, unfold: null, stand: null, scale: null,
    hideBody: false, hideEdges: false, hideVertices: false,
    socle: null, table: null, edgeRules: [], vertexRules: [],
    faceRules: [
      { ...rule(built < 0 ? all : all.slice(0, built)), sides: '*' },
      { ...rule(all), sides: '*', zone: 'up', zoneAngle: 5, specificity: 1 },
    ],
  };
}

async function buildSocle(program, pose) {
  const { socle } = program;
  const { points, apothem } = outlineOf(socle, pose.contact, pose.maxRadius);
  const poly = plate(points, (socle.height ?? DEFAULT_HEIGHT) * apothem);
  let mesh = await meshOf(poly, blockProgram(program, socle.ops, SOCLE_LOOK));
  if (mesh.isOpen) {
    // operations that take the place of the face (frame, corners…) are put on the plate, which stays whole
    const kept = await meshOf(poly, blockProgram(program, socle.ops, SOCLE_LOOK, { apart: true }));
    if (!kept.isOpen) mesh = kept;
  }
  const mark = (part) => ({ ...part, ruleKey: 'socle', faces: (part.faces || []).map((f) => ({ ...f, ruleKey: 'socle' })) });
  return {
    ...mark(mesh),
    // the sides of a round plate are shaded as one surface
    softEdges: points.length >= 24,
    solids: (mesh.solids || []).map(mark),
  };
}

async function buildTable(program, pose) {
  // the colour and the material as a face would have them, draws included
  const mesh = await meshOf(plate([[1, 1], [1, -1], [-1, -1], [-1, 1]], 0.1), blockProgram(program, program.table.ops, TABLE_LOOK));
  const { color, material } = mesh.faces.find((f) => f.indices.every((i) => mesh.vertices[i][1] > 0.05));
  const R = pose.maxRadius;
  const y = -0.001 * R;
  if (!hasPlace(program)) return { color, material, radius: TABLE_RADIUS * R, thickness: 0, foot: 0, y };
  const { shape = 'round', edge = PLACE_TABLES[shape].radius, turn = 0 } = program.table;
  const { thickness, foot } = PLACE_TABLES[shape];
  // `reach`: as far as the shadow of the model is drawn on it
  const reach = Math.min(shape === 'straight' ? STRAIGHT_REACH : edge, PLACE_TABLES.wide.radius) * R;
  const out = { color, material, radius: edge * R, thickness: thickness * R, foot: foot * R, y, reach };
  if (shape !== 'straight') return out;
  // across the first image of the camera of the code, else of the usual view
  const azimuth = cameraAtTime(program.camera, 0).azimuth ?? USUAL_AZIMUTH;
  return { ...out, radius: STRAIGHT_REACH * R, far: edge * R, turn: azimuth + turn };
}

// ---------------------------------------------------------------- how high the model sits

function heightAt([a, b, c], x, z) {
  const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  if (Math.abs(d) < 1e-12) return null; // upright
  const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
  const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
  if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) return null;
  return u * a[1] + v * b[1] + (1 - u - v) * c[1];
}

const trianglesOf = ({ vertices, faces }) => triangulateFaces(vertices, faces).map((t) => [vertices[t.a], vertices[t.b], vertices[t.c]]);

/**
 * How far the model, resting on y = 0, must rise to touch the socle from above: its whole height on a flat top, less
 * when a tip goes down into a hollow.
 */
function liftOnto(socle, meshData, program, pose) {
  const top = [socle, ...socle.solids].filter((s) => s.booleanOp !== 'subtract' && s.faces.length).flatMap(trianglesOf);
  const H = Math.max(0, ...top.flatMap((t) => t.map((v) => v[1])));
  const eps = 1e-5 * pose.maxRadius;
  const topAt = (x, z) => top.reduce((h, t) => Math.max(h, heightAt(t, x, z) ?? -Infinity), -Infinity);
  if (pose.contact.some(([x, z]) => topAt(x, z) > H - eps)) return H;

  const v = new THREE.Vector3();
  const low = [];
  for (const s of collectVisibleSolids(meshData, program)) {
    const posed = { faces: s.faces, vertices: s.vertices.map((p) => v.fromArray(p).applyQuaternion(pose.quaternion).add(pose.position).toArray()) };
    for (const t of trianglesOf(posed)) if (Math.min(t[0][1], t[1][1], t[2][1]) < H) low.push(t);
  }
  const unique = (tris) => [...new Map(tris.flat().map((p) => [p.map((x) => Math.round(x / eps)).join(), p])).values()];
  let lift = 0;
  for (const [x, y, z] of unique(low)) if (y < H - lift) lift = Math.max(lift, topAt(x, z) - y);
  for (const [x, y, z] of unique(top)) {
    if (y <= lift) continue;
    for (const t of low) {
      const h = heightAt(t, x, z);
      if (h !== null) lift = Math.max(lift, y - h);
    }
  }
  return Math.min(H, lift);
}

// ---------------------------------------------------------------- the pose

/**
 * The resting pose of a program at its last moment; null when nothing of it is visible. `steadyY`: how high its centre
 * then is, the socle included; `socle`, the socle then, which every moment keeps unless its own code follows t. The camera is measured from there at every moment, so that it stays still while the
 * model grows or unfolds. A model that unfolds is placed as when it is closed, and opens round its lowest face, which
 * does not slide on what it lies on.
 */
export async function restAtEnd(basePoly, end) {
  const mesh = await meshOf(basePoly, end);
  if (!collectVisibleSolids(mesh, end).length) return null;
  let pose = computePose(mesh, end, 'resting');
  if (end.unfold) {
    const closed = { ...end, unfold: { ...end.unfold, amount: 0 } };
    const { quaternion, position } = computePose(await meshOf(basePoly, closed), closed, 'resting');
    pose = computePose(mesh, end, 'resting', { quaternion, position });
  }
  const rest = await supportPose(mesh, end, pose);
  pose.steadyY = rest?.position.y ?? pose.position.y;
  pose.socle = rest?.socle ?? null;
  return pose;
}

/**
 * The pose of a model that changes over time, taken at t = 1 and kept at every moment: the model neither tips over nor
 * changes socle while its pieces grow. null for a model that does not change, or that rests on nothing.
 */
export async function supportHold(basePoly, program) {
  if (!hasSupport(program) || !modelUsesTime(program)) return null;
  return restAtEnd(basePoly, { ...program, time: 1 });
}

/**
 * The model on its socle or its table, as a pose: { mode: 'resting', quaternion, position (the height of the socle
 * included), …, socle: mesh | null, table: { color, material, radius, thickness, foot (its height), y } | null }. null when it rests on nothing,
 * or when nothing of it is visible.
 * `program.time` is the moment; `hold`, what supportHold() gave.
 */
export async function supportPose(meshData, program, hold = null) {
  if (!hasSupport(program) || !collectVisibleSolids(meshData, program).length) return null;
  // the socle of the last moment, unless the code of the socle itself follows t: neither the film nor ANIM::hue changes it
  const kept = !socleUsesTime(program) && hold?.socle;
  program = programAtTime(program, program.time ?? 0);
  const pose = computePose(meshData, program, 'resting', hold);
  const socle = hasSocle(program) ? (kept || (await buildSocle(program, hold ?? pose))) : null;
  if (socle) {
    const lift = liftOnto(socle, meshData, program, pose);
    // slightly sunk in, so that even a tip holds to it once printed; less for a thin model, such as a flat net
    const tall = pose.boundsY.max - pose.boundsY.min;
    pose.position.y += Math.max(0, lift - Math.min(0.025 * pose.maxRadius, 0.45 * lift, 0.25 * tall));
  }
  return { ...pose, steadyY: hold?.steadyY ?? pose.position.y, socle, table: hasTable(program) ? await buildTable(program, hold ?? pose) : null };
}
