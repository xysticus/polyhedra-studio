import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPoly } from './helpers.js';
import { checkShell, clearance, makeShell, placedRadius } from '../src/jeu/shell.js';
import { makeSeats } from '../src/jeu/seats.js';
import { buildPiece } from '../src/jeu/pieces.js';
import { checkArrangement, firstArrangement, moveEye, pieceOn, rotationOfPiece, setEye, shuffle, swapSeats, turnSeat } from '../src/jeu/arrangement.js';
import { add, cross, dot, length, middle, rotate, scale, sub, unit } from '../src/jeu/vectors.js';

const { entries } = JSON.parse(fs.readFileSync('public/polyhedra-data/catalog.json', 'utf8'));
const EGG = makeShell({ shape: 'egg', size: [1.35, 1.8, 1.25], tilt: [10, 0, 20] });

/** The same numbers at each run. */
const dice = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const cornersOf = ({ vertices, faces }, i) => faces[i].map((v) => vertices[v]);
/** The inward normals of the sides of the cone of a seat. */
const wallsOf = (poly, i) => cornersOf(poly, i).map((p, k, all) => unit(cross(p, all[(k + 1) % all.length])));
const volumeOf = ({ vertices, faces }) => faces.reduce((s, { indices: [a, b, c] }) => s + dot(vertices[a], cross(vertices[b], vertices[c])) / 6, 0);

/** Every side of every triangle is met once, the other way round, and the piece is not inside out. */
function assertSolid(piece, where) {
  const sides = new Set(piece.faces.flatMap(({ indices: f }) => f.map((a, i) => `${a}_${f[(i + 1) % 3]}`)));
  assert.equal(sides.size, piece.faces.length * 3, `${where}: a side is used twice`);
  for (const s of sides) assert.ok(sides.has(s.split('_').reverse().join('_')), `${where}: open`);
  assert.ok(piece.vertices.flat().every(Number.isFinite), `${where}: not a number`);
  assert.ok(volumeOf(piece) > 0, `${where}: inside out`);
}

test('68.1 The types of pieces, and the ways to put them, of well-known polyhedra', () => {
  const known = {
    Cube: ['6x4/4'],
    Dodecahedron: ['12x5/5'],
    RhombicDodecahedron: ['12x4/2'],
    Cuboctahedron: ['6x4/4', '8x3/3'],
    DeltoidalIcositetrahedron: ['24x4/1'],
    Rhombicuboctahedron: ['18x4/4', '8x3/3'],
    TruncatedIcosahedron: ['12x5/5', '20x6/6'],
    ElongatedPentagonalPyramid: ['1x5/5', '5x3/1', '5x4/1'],
  };
  for (const [id, types] of Object.entries(known)) {
    const found = makeSeats(loadPoly(id)).types.map((t) => `${t.seats.length}x${t.sides}/${t.turns}`);
    assert.deepEqual(found.sort(), types, id);
  }
});

test('68.2 A rotation brings the face of a piece onto the other seat, and is no mirror', () => {
  for (const id of ['Cuboctahedron', 'LsnubCube', 'DeltoidalIcositetrahedron']) {
    const poly = loadPoly(id);
    const seats = makeSeats(poly);
    poly.faces.forEach((f, from) => poly.faces.forEach((g, to) => {
      const seen = new Set();
      for (let turn = 0; turn < seats.ways(from, to); turn++) {
        const r = seats.rotation(from, to, turn);
        assert.ok(Math.abs(dot(r[0], cross(r[1], r[2])) - 1) < 1e-6);
        const hits = f.map((v) => g.findIndex((w) => length(sub(rotate(r, poly.vertices[v]), poly.vertices[w])) < 1e-5));
        assert.ok(hits.every((k) => k >= 0), `${id}: ${from} on ${to}, ${turn}`);
        seen.add(hits[0]);
      }
      assert.equal(seen.size, seats.ways(from, to), 'each way is another one');
    }));
    const home = seats.rotation(3, 3, 0);
    assert.ok(home.every((row, i) => row.every((x, j) => Math.abs(x - (i === j ? 1 : 0)) < 1e-9)), 'the way 0 is home');
  }
  assert.throws(() => makeSeats(loadPoly('Cuboctahedron')).rotation(0, 6), /ne va pas sur la face/);
});

test('68.3 The shell: its distance, its normal and its tilt; one that is too small is refused', () => {
  const size = [1.3, 1.7, 1.1];
  const shell = makeShell({ shape: 'ellipsoid', size });
  const random = dice();
  for (let i = 0; i < 50; i++) {
    const d = unit([random() - 0.5, random() - 0.5, random() - 0.5]);
    const p = scale(d, shell.radius(d));
    assert.ok(Math.abs(p.reduce((s, x, k) => s + (x / size[k]) ** 2, 0) - 1) < 1e-9);
    assert.ok(dot(shell.normal(d), unit(p.map((x, k) => x / size[k] ** 2))) > 1 - 1e-7);
  }
  assert.ok(Math.abs(makeShell({ shape: 'ellipsoid', size, tilt: [0, 0, 90] }).radius([1, 0, 0]) - 1.7) < 1e-9);
  const cube = loadPoly('Cube');
  assert.ok(clearance(cube, shell) > 0);
  checkShell(cube, shell);
  assert.throws(() => checkShell(cube, makeShell({ size: [0.7, 0.7, 0.7] })), /trop petite/);
  assert.throws(() => makeShell({ shape: 'potato' }), /inconnue/);
  assert.throws(() => makeShell({ size: [1, 0, 1] }), /positives/);
});

test('68.4 Without gap nor hole, the pieces fill exactly what is between the polyhedron and the shell', () => {
  const size = [1.3, 1.7, 1.2];
  const shell = makeShell({ shape: 'ellipsoid', size });
  for (const id of ['Cube', 'Cuboctahedron', 'TruncatedIcosahedron']) {
    const poly = loadPoly(id);
    const look = { gap: 0, bevel: 0, hole: 0, segments: 16, rings: 16 };
    const total = poly.faces.reduce((s, _, i) => s + volumeOf(buildPiece(poly, shell, i, look)), 0);
    const fans = poly.faces.flatMap((f) => f.slice(1, -1).map((b, i) => ({ indices: [f[0], b, f[i + 2]] })));
    const expected = (4 / 3) * Math.PI * size[0] * size[1] * size[2] - volumeOf({ vertices: poly.vertices, faces: fans });
    assert.ok(Math.abs(total / expected - 1) < 0.01, `${id}: ${total} for ${expected}`);
  }
});

test('68.5 Every convex polyhedron up to 62 faces gives closed pieces that stay in their cone, above their face', () => {
  for (const e of Object.values(entries).filter((x) => x.convex && x.faceCount <= 62)) {
    const poly = loadPoly(e.id);
    poly.faces.forEach((f, i) => {
      const where = `${e.id}, piece ${i}`;
      const piece = buildPiece(poly, EGG, i, { segments: 3, rings: 3 });
      assertSolid(piece, where);
      const walls = wallsOf(poly, i);
      const [a, b, c] = cornersOf(poly, i);
      const n = unit(cross(sub(b, a), sub(c, b)));
      for (const p of piece.vertices) {
        assert.ok(walls.every((w) => dot(w, p) > -1e-6), `${where}: out of its cone`);
        assert.ok(dot(n, p) > dot(n, a) - 1e-5, `${where}: into the polyhedron`);
      }
      assert.ok(piece.hole.radius > 0 && piece.hole.depth > 0, `${where}: no hole`);
    });
  }
});

test('68.6 Wherever they are put, pieces do not run into each other, even when one is pulled out', () => {
  const random = dice(7);
  for (const id of ['Rhombicuboctahedron', 'LsnubCube', 'RhombicTriacontahedron']) {
    const poly = loadPoly(id);
    const seats = makeSeats(poly);
    const mixed = shuffle(seats, firstArrangement(seats), random);
    checkArrangement(seats, mixed);
    poly.faces.forEach((_, i) => {
      const piece = buildPiece(poly, EGG, i, { segments: 4, rings: 4 });
      const r = rotationOfPiece(seats, mixed, i);
      const walls = wallsOf(poly, mixed.places[i].seat);
      const out = unit(middle(cornersOf(poly, mixed.places[i].seat)));
      for (const p of piece.vertices) for (const lift of [0, 0.5, 3]) {
        const q = add(rotate(r, p), out, lift);
        assert.ok(walls.every((w) => dot(w, q) > -1e-5), `${id}: the piece ${i} meets a neighbour`);
      }
      // its height is known without its mesh
      const d = unit(rotate(r, piece.hole.position));
      assert.ok(Math.abs(placedRadius(EGG, r, d) - length(piece.hole.position)) < 1e-6);
    });
  }
});

test('68.7 On an egg a swap changes the outline; on a ball nothing is seen', () => {
  const poly = loadPoly('Rhombicuboctahedron');
  const seats = makeSeats(poly);
  const squares = seats.types.find((t) => t.sides === 4).seats;
  const change = (shell) => Math.max(...squares.map((to) => {
    const d = unit(middle(cornersOf(poly, to)));
    return Math.abs(placedRadius(shell, seats.rotation(squares[0], to), d) - shell.radius(d));
  }));
  assert.ok(change(EGG) > 0.2);
  assert.ok(change(makeShell({ shape: 'ellipsoid', size: [1.3, 1.3, 1.3] })) < 1e-6);
});

test('68.8 Swapping and turning come back to the start; what does not fit is refused', () => {
  const seats = makeSeats(loadPoly('Cuboctahedron')); // faces 0 to 5 are squares, 6 to 13 triangles
  const first = firstArrangement(seats);
  const swapped = swapSeats(seats, first, 0, 3);
  assert.equal(pieceOn(swapped, 3), 0);
  assert.equal(pieceOn(swapped, 0), 3);
  assert.deepEqual(first, firstArrangement(seats), 'the first arrangement is left as it was');
  assert.deepEqual(swapSeats(seats, swapped, 0, 3), first);
  let turned = swapped;
  for (let i = 0; i < 4; i++) turned = turnSeat(seats, turned, 3);
  assert.deepEqual(turned, swapped, 'a square comes back after four notches');
  assert.equal(turnSeat(seats, first, 0, -1).places[0].turn, 3);

  assert.throws(() => swapSeats(seats, first, 0, 7), /ne peuvent pas s’échanger/);
  const withPlace = (i, place) => ({ ...first, places: first.places.map((p, k) => (k === i ? place : p)) });
  assert.throws(() => checkArrangement(seats, withPlace(0, { seat: 1, turn: 0 })), /sur la même face/);
  assert.throws(() => checkArrangement(seats, withPlace(0, { seat: 7, turn: 0 })), /ne va pas sur la face/);
  assert.throws(() => checkArrangement(seats, withPlace(0, { seat: 0, turn: 4 })), /tournée/);
  assert.throws(() => checkArrangement(seats, { ...first, places: [] }), /Il faut 14 pièces/);
  assert.throws(() => checkArrangement(seats, setEye(first, 99, { size: 1 })), /Aucune pièce/);
});

test('68.9 Eyes: as many as there are pieces; they follow their piece and change holes', () => {
  const seats = makeSeats(loadPoly('Cuboctahedron'));
  let spider = firstArrangement(seats);
  for (let i = 0; i < 8; i++) spider = setEye(spider, i, { color: `c${i}` });
  checkArrangement(seats, spider);
  assert.equal(Object.keys(spider.eyes).length, 8);
  assert.deepEqual(swapSeats(seats, spider, 0, 3).eyes, spider.eyes, 'named after their piece, they go with it');
  const changed = moveEye(spider, 1, 12).eyes;
  assert.deepEqual([changed[1], changed[12]], [undefined, { color: 'c1' }]);
  const exchanged = moveEye(spider, 1, 2).eyes;
  assert.deepEqual([exchanged[1], exchanged[2]], [{ color: 'c2' }, { color: 'c1' }]);
  assert.equal(Object.keys(setEye(spider, 0).eyes).length, 7);
});
