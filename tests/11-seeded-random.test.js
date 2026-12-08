import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { buildWatertightManifold } from '../src/manifoldBuilder.js';
import { seededUnitFloat, resolveOpParams } from '../src/rng.js';
import { ROOT_DIR, loadPoly, assertMeshDataValid } from './helpers.js';

test('11.1 Parse & round-trip: POLYHEDRA::seed, PALETTE::*, rand/rand_all, +- jitter, pick/pick_all', () => {
  const src = `
    POLYHEDRA::base = Rhombicuboctahedron
    POLYHEDRA::seed = 42
    PALETTE::noel = #1e3a5f, #fbbf24, #f43f5e, #0f766e

    face(3) {
      color(pick(noel))
      pyramid(height: rand(0.1, 0.35), color: pick_all(noel))
    }

    face(4) {
      color(pick(#1e3a5f, #312e81))
      engrave(motif: star, mode: relief, depth: 0.05 +- 0.02, scale: rand(0.7, 0.95), rotate: rand_all(0, 90), color: pick(noel))
    }

    edges {
      tube(radius: rand(0.015, 0.03), segments: 8, color: pick(noel))
    }

    vertices {
      sphere(radius: rand(0.03, 0.06), segments: 10, color: pick(noel))
    }
  `;
  const ast1 = parseDSL(src);
  assert.equal(ast1.seed, 42);
  assert.deepEqual(ast1.palettes.noel, ['#1e3a5f', '#fbbf24', '#f43f5e', '#0f766e']);
  assert.deepEqual(ast1.faceRules[0].ops[0].value, { expr: 'pick', palette: 'noel', scope: 'element' });
  assert.deepEqual(ast1.faceRules[0].ops[1].height, { expr: 'rand', min: 0.1, max: 0.35, scope: 'element' });
  assert.deepEqual(ast1.faceRules[0].ops[1].color, { expr: 'pick', palette: 'noel', scope: 'global' });
  assert.deepEqual(ast1.faceRules[1].ops[1].depth, { expr: 'jitter', base: 0.05, delta: 0.02, scope: 'element' });
  assert.deepEqual(ast1.faceRules[1].ops[1].rotate, { expr: 'rand', min: 0, max: 90, scope: 'global' });

  const serialized = serializeProgramToDSL(ast1);
  const ast2 = parseDSL(serialized);
  assert.deepEqual(ast2, ast1);
});

test('11.2 String seeds work & PRNG streams are deterministic and parameter-independent', () => {
  const a1 = seededUnitFloat({ seed: 'noel2026', scope: 'element', kind: 'face', elemIdx: 3, opIdx: 1, key: 'rotate' });
  const a2 = seededUnitFloat({ seed: 'noel2026', scope: 'element', kind: 'face', elemIdx: 3, opIdx: 1, key: 'rotate' });
  const b = seededUnitFloat({ seed: 'noel2027', scope: 'element', kind: 'face', elemIdx: 3, opIdx: 1, key: 'rotate' });
  assert.equal(a1, a2, 'Same seed & key must yield identical float');
  assert.notEqual(a1, b, 'Different seeds must yield different floats');

  // Modifying depth does not alter resolved rotate for the same face
  const opA = { type: 'engrave', depth: 0.04, rotate: { expr: 'rand', min: 0, max: 90, scope: 'element' } };
  const opB = { type: 'engrave', depth: 0.09, rotate: { expr: 'rand', min: 0, max: 90, scope: 'element' } };
  const rA = resolveOpParams(opA, { seed: 42, kind: 'face', elemIdx: 5, opIdx: 1 });
  const rB = resolveOpParams(opB, { seed: 42, kind: 'face', elemIdx: 5, opIdx: 1 });
  assert.equal(rA.rotate, rB.rotate, 'Changing depth must not shift rotate random stream');
});

test('11.3 Per-element vs global scope on faces & named palette reuse across face(3) and face(4)', () => {
  const poly = loadPoly('Rhombicuboctahedron');

  // Per-element pick(noel) yields multiple distinct colors across faces
  const progElem = parseDSL(`
    POLYHEDRA::base = Rhombicuboctahedron
    POLYHEDRA::seed = 42
    PALETTE::noel = #1e3a5f, #fbbf24, #f43f5e, #0f766e
    face(3) { color(pick(noel)) }
    face(4) { color(pick(noel)) }
  `);
  const m1 = buildPolyhedronMesh(poly, progElem);
  const m2 = buildPolyhedronMesh(poly, progElem);
  assertMeshDataValid(m1, { label: 'elem-palette' });
  assert.deepEqual(m1.faces.map((f) => f.color), m2.faces.map((f) => f.color), 'Same seed -> identical face colors');
  const uniqElemColors = new Set(m1.faces.map((f) => f.color));
  assert.ok(uniqElemColors.size >= 3, `Expected >= 3 distinct palette colors, got ${uniqElemColors.size}`);

  // Global pick_all(noel) picks a single color for all face(4)
  const progGlobal = parseDSL(`
    POLYHEDRA::base = Rhombicuboctahedron
    POLYHEDRA::seed = 42
    PALETTE::noel = #1e3a5f, #fbbf24, #f43f5e, #0f766e
    face(4) { color(pick_all(noel)) }
  `);
  const mg = buildPolyhedronMesh(poly, progGlobal);
  const uniqGlobal = new Set(mg.faces.map((f) => f.color));
  assert.equal(uniqGlobal.size, 1, 'pick_all must assign the same single color to all faces of the rule');
});

test('11.4 Seeded random star rotations & depths stay Manifold-3D watertight and vary with seed', async () => {
  const poly = loadPoly('Cube');
  const makeCode = (seed) => `
    POLYHEDRA::base = Cube
    POLYHEDRA::seed = ${seed}
    STL::size = 80
    PALETTE::warm = #fbbf24, #f43f5e, #38bdf8
    face(4) {
      color(#1e3a5f)
      engrave(motif: star, mode: relief, depth: rand(0.03, 0.08), scale: rand(0.7, 0.92), rotate: rand(0, 90), color: pick(warm))
    }
  `;
  const p1 = parseDSL(makeCode(101));
  const p2 = parseDSL(makeCode(202));
  const m1 = buildPolyhedronMesh(poly, p1);
  const m2 = buildPolyhedronMesh(poly, p2);
  assertMeshDataValid(m1, { label: 'rand-cube-101' });
  assertMeshDataValid(m2, { label: 'rand-cube-202' });

  const mf1 = await buildWatertightManifold(m1, p1, { diameterMM: 80 });
  const mf2 = await buildWatertightManifold(m2, p2, { diameterMM: 80 });
  assert.equal(mf1.isManifold, true);
  assert.equal(mf2.isManifold, true);
  assert.notEqual(mf1.volumeMM3, mf2.volumeMM3, 'Different seeds must produce different sculpted volumes');
});

test('11.5 CLI hedra check --seed overrides POLYHEDRA::seed cleanly', () => {
  const cli = path.join(ROOT_DIR, 'bin', 'hedra.js');
  const src = `
    POLYHEDRA::base = Cube
    POLYHEDRA::seed = 1
    face(4) {
      color(#1e3a5f)
      engrave(motif: star, mode: relief, depth: rand(0.03, 0.09), rotate: rand(0, 90))
    }
  `;
  const r1 = spawnSync(process.execPath, [cli, 'check', '-', '--seed', '10', '--json'], {
    cwd: ROOT_DIR,
    input: src,
    encoding: 'utf8',
  });
  const r2 = spawnSync(process.execPath, [cli, 'check', '-', '--seed', '99', '--json'], {
    cwd: ROOT_DIR,
    input: src,
    encoding: 'utf8',
  });
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(r2.status, 0, r2.stderr);
  const j1 = JSON.parse(r1.stdout);
  const j2 = JSON.parse(r2.stdout);
  assert.equal(j1.isManifold, true);
  assert.equal(j2.isManifold, true);
  assert.notEqual(j1.volumeMM3, j2.volumeMM3, 'CLI --seed override must change randomized geometry');
});
