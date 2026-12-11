import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEngraveSolidsOnFace } from '../src/engraveMotifs.js';

const regular = (n, edge) => {
  const r = edge / (2 * Math.sin(Math.PI / n));
  return Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), 0]);
};
const studsOn = (n, perEdge) => {
  const verts = regular(n, 1);
  return buildEngraveSolidsOnFace(verts, verts.map((_, i) => i), { motif: 'studs', scale: 5 / perEdge, depth: 0.05 }, '#fff', 'abs');
};

test('26.1 The grid of studs is placed so as to hold as many as possible, away from the sides', () => {
  assert.equal(studsOn(3, 4).length, 4);
  assert.equal(studsOn(4, 4).length, 9);
  assert.equal(studsOn(5, 4).length, 21);
  assert.equal(studsOn(3, 6).length, 8);
});

test('26.2 A face too small for the margin keeps the studs that fit', () => {
  assert.equal(studsOn(4, 1).length, 1);
});
