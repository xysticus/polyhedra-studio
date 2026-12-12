import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { buildWatertightManifold, resolveCuts } from '../src/manifoldBuilder.js';
import { loadPoly } from './helpers.js';

const build = async (code, options = {}) => {
  const program = parseDSL(code);
  return buildWatertightManifold(await resolveCuts(buildPolyhedronMesh(loadPoly(program.base), program)), program, options);
};
const radius = ({ vertProperties: vp, numProp }) => {
  let r = 0;
  for (let i = 0; i < vp.length; i += numProp) r = Math.max(r, Math.hypot(vp[i], vp[i + 1], vp[i + 2]));
  return r;
};

test('38.1 A closed model is exported fused, with nothing left loose', async () => {
  const r = await build('POLYHEDRA::base = Cube\nface(4) { color(#ff0000) }\nedges { tube(radius: 0.05) }');
  assert.equal(r.isManifold, true);
  assert.equal(r.looseTriangles, 0);
  assert.equal(r.componentCount, 1);
});

test('38.2 What cannot be fused is exported as it is, at the same scale, instead of being lost', async () => {
  // the body of a star polyhedron in plain faces does not close
  const star = await build('POLYHEDRA::base = CubitruncatedCuboctahedron\nface(*) { color(#ff0000) }', { diameterMM: 80 });
  assert.equal(star.isManifold, false);
  assert.equal(star.loose.body, 1);
  assert.ok(star.looseTriangles > 0);
  assert.equal(star.triVerts.length / 3, star.numTri);
  assert.ok(Math.abs(radius(star) - 40) < 0.01);

  // with tubes on its edges: the tubes are fused, the body is added as it is
  const mixed = await build('POLYHEDRA::base = CubitruncatedCuboctahedron\nface(*) { color(#ff0000) }\nedges { tube(radius: 0.02) }');
  assert.equal(mixed.loose.body, 1);
  assert.equal(mixed.loose.edges, 0);
  assert.ok(mixed.numTri > mixed.looseTriangles);
});

test('38.3 An open body is exported too', async () => {
  const r = await build('POLYHEDRA::base = Cube\nface(4, up) { open() }\nface(4) { color(#ff0000) }');
  assert.equal(r.loose.body, 1);
  assert.equal(r.looseTriangles, 10);
});
