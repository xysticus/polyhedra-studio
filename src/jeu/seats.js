/**
 * The seats: the faces of the polyhedron, each carrying one piece. A piece goes to another seat by a rotation about the
 * centre that brings the corners of its face onto those of the other: as many sides is not enough, they must have the same
 * lengths and the same place about the centre. Mirror images are no match: a real piece is not turned inside out.
 *
 * Everything is numbered from 0 here; the language of the game and its messages count from 1.
 */
import { cross, dot, length, sub, unit } from './vectors.js';

const SAME = 2e-5; // the coordinates of the catalogue are rounded to 1e-7

/** The face seen from the centre: for each corner, its distance, the length of its side and its place to the next but one. */
function outlook(vertices, face) {
  const at = (i) => vertices[face[i % face.length]];
  return face.map((_, i) => [length(at(i)), length(sub(at(i + 1), at(i))), dot(at(i), at(i + 2))]);
}

/** The shifts k for which the corner i of `a` is like the corner i + k of `b`. */
function shiftsBetween(a, b) {
  if (a.length !== b.length) return [];
  return a.map((_, k) => k).filter((k) => a.every((x, i) => x.every((y, j) => Math.abs(y - b[(i + k) % b.length][j]) < SAME)));
}

/** An orthonormal frame on two corners, as rows. */
function frameOn(p, q) {
  const x = unit(p);
  const z = unit(cross(p, q));
  return [x, cross(z, x), z];
}

/**
 * The seats of a convex polyhedron:
 * - `types`: [{ seats, sides, turns }], the seats that can exchange their pieces, and the ways to put a piece on each;
 * - `typeOf[seat]`;
 * - `ways(from, to)`: how many ways a piece of the seat `from` fits on the seat `to`, 0 when it does not;
 * - `rotation(from, to, turn)`: the rotation that puts it there, the `turn`-th way, from 0. At home, the way 0 does not move it.
 */
export function makeSeats({ vertices, faces }) {
  const looks = faces.map((f) => outlook(vertices, f));
  const types = [];
  const typeOf = looks.map((look, seat) => {
    let t = types.findIndex(({ seats: [first] }) => shiftsBetween(looks[first], look).length);
    if (t < 0) t = types.push({ seats: [], sides: look.length, turns: shiftsBetween(look, look).length }) - 1;
    types[t].seats.push(seat);
    return t;
  });
  const ways = (from, to) => (typeOf[from] === typeOf[to] ? types[typeOf[from]].turns : 0);
  return {
    types,
    typeOf,
    ways,
    rotation(from, to, turn = 0) {
      if (!ways(from, to)) throw new Error(`La pièce ${from + 1} ne va pas sur la face ${to + 1}`);
      const shifts = shiftsBetween(looks[from], looks[to]);
      const k = shifts[turn % shifts.length];
      const [f, g] = [faces[from], faces[to]];
      const a = frameOn(vertices[f[0]], vertices[f[1]]);
      const b = frameOn(vertices[g[k]], vertices[g[(k + 1) % g.length]]);
      return [0, 1, 2].map((i) => [0, 1, 2].map((j) => b[0][i] * a[0][j] + b[1][i] * a[1][j] + b[2][i] * a[2][j]));
    },
  };
}
