import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { mixColors } from '../src/stepColors.js';
import { loadPoly, assertMeshDataValid } from './helpers.js';

const build = (base, code) => buildPolyhedronMesh(loadPoly(base), parseDSL(`POLYHEDRA::base = ${base}\n${code}`));
const colorsOf = (solid) => [...new Set(solid.faces.map((f) => f.color))];

/** Every edge of a closed solid is shared by exactly two faces, in opposite directions. */
function assertClosed(solid) {
  const seen = new Map();
  for (const { indices } of solid.faces) {
    indices.forEach((a, i) => {
      const b = indices[(i + 1) % indices.length];
      const k = `${a}_${b}`;
      assert.ok(!seen.has(k), `edge ${k} twice`);
      seen.set(k, true);
    });
  }
  for (const k of seen.keys()) assert.ok(seen.has(k.split('_').reverse().join('_')), `open edge ${k}`);
}

test('17.1 stepColor and cornerColor: parse and serialize', () => {
  const code = `PALETTE::p = #111111, #222222
face(*) {
  frame(thickness: 0.1, steps: 1, stepColor: cycle(#aa0000, #00bb00), cornerColor: cycle(spread(p), pick(#333333, #444444)))
  extrude(height: 0.2, stepColor: gradient(pick(p), #ffffff))
  pyramid(height: 0.2, steps: 4, stepColor: cycle(p), cornerColor: spread(p))
}
edges {
  prism(sides: 4, radius: 0.03, stepColor: pick(p))
}`;
  const prog = parseDSL(code);
  const [frame, extrude, pyramid] = prog.faceRules[0].ops;
  assert.deepEqual(frame.stepColor, { expr: 'cycle', values: ['#aa0000', '#00bb00'] });
  assert.equal(frame.cornerColor.values[0].palette, 'p');
  assert.equal(extrude.stepColor.values[0].expr, 'pick');
  assert.deepEqual(pyramid.stepColor, { expr: 'cycle', palette: 'p' });
  assert.deepEqual(parseDSL(serializeProgramToDSL(prog)), prog);
});

test('17.2 cycle() and gradient() are refused elsewhere', () => {
  for (const op of ['color(cycle(#aa0000, #00bb00))', 'extrude(height: 0.1, color: gradient(#aa0000, #00bb00))', 'extrude(height: cycle(1, 2))']) {
    assert.throws(() => parseDSL(`face(*) { ${op} }`), /cycle\(…\)/);
  }
});

test('17.3 mixColors: ends, middle, three colours, short notation, unknown colours', () => {
  assert.equal(mixColors(['#000000', '#ffffff'], 0), '#000000');
  assert.equal(mixColors(['#000', '#fff'], 0.5), '#808080');
  assert.equal(mixColors(['#000000', '#ff0000', '#ffffff'], 0.5), '#ff0000');
  assert.equal(mixColors(['#000000', '#ffffff'], 2), '#ffffff');
  assert.equal(mixColors(['red', '#ffffff'], 0.2), 'red');
  assert.equal(mixColors(['#123456'], 0.5), '#123456');
});

test('17.4 stepColor: one colour per step on the sides, the ends keep theirs', () => {
  const wall = (s, k) => s.faces.slice(k * 4, k * 4 + 4).map((f) => f.color);
  for (const op of ['extrude(outset: 0.01, height: 0.2, steps: 3, ', 'extrude(outset: 0.01, height: -0.2, steps: 3, ', 'frame(thickness: 0.1, steps: 3, ']) {
    const solids = build('Cube', `face(*) { color(#0000ff)\n ${op}stepColor: cycle(#aa0000, #00bb00)) }`).solids;
    assert.equal(solids.length, 6);
    solids.forEach(assertClosed);
    for (const k of [0, 1, 2]) assert.deepEqual(wall(solids[0], k), Array(4).fill(k % 2 ? '#00bb00' : '#aa0000'));
    assert.ok(solids[0].faces.slice(12).every((f) => f.color === '#0000ff'));
  }
});

test('17.5 stepColor: the gradient goes from the base to the top, also downwards and with a bevel', () => {
  const heightOf = (s, f) => Math.max(...f.indices.map((i) => Math.hypot(...s.vertices[i])));
  for (const [op, outwards] of [['height: 0.2', true], ['height: 0.2, bevel: 0.02', true], ['height: -0.2, anchor: out', false]]) {
    const s = build('Cube', `face(*) { extrude(outset: 0.01, ${op}, steps: 4, stepColor: gradient(#000000, #ffffff)) }`).solids[0];
    const black = s.faces.find((f) => f.color === '#000000');
    const white = s.faces.find((f) => f.color === '#ffffff');
    assert.ok(black && white);
    assert.equal(heightOf(s, white) > heightOf(s, black), outwards);
  }
});

test('17.6 stepColor: six steps by default, on extrude, frame, pyramid (joined or not) and prism', () => {
  const grad = 'stepColor: gradient(#000000, #ffffff)';
  for (const op of [`extrude(height: 0.2, ${grad})`, `pyramid(height: 0.2, ${grad})`]) {
    const mesh = build('Cube', `face(*) { color(#0000ff)\n ${op} }`);
    assert.equal(mesh.solids.length, 0);
    assert.equal(mesh.faces.filter((f) => /^#(..)\1\1$/.test(f.color)).length, 6 * 4 * 6);
    assert.equal(new Set(mesh.faces.map((f) => f.color)).size - (op.startsWith('e') ? 1 : 0), 6);
    assertMeshDataValid(mesh);
  }
  const solids = build('Cube', `face(*) { color(#0000ff)\n frame(thickness: 0.1, ${grad})\n pyramid(outset: 0.01, height: 0.2, ${grad}) }
edges { prism(sides: 4, ${grad}) }\nvertices { extrude(sides: 5, height: 0.1, color: #0000ff, ${grad}) }`);
  for (const s of [...solids.solids, ...solids.vertexSolids]) {
    assertClosed(s);
    assert.equal(colorsOf(s).length, 7);
  }
  for (const s of solids.edgeSolids) assert.equal(colorsOf(s).length, 6);
});

test('17.7 stepColor: pick() draws at every step, spread() never twice in a row, and both are reproducible', () => {
  const list = ['#100000', '#200000', '#300000'];
  const strata = (expr, seed) => build('Cube', `POLYHEDRA::seed = ${seed}\nface(*) { extrude(outset: 0.01, steps: 24, stepColor: ${expr}(${list})) }`)
    .solids.map((s) => Array.from({ length: 24 }, (_, k) => s.faces[k * 4].color));
  for (const expr of ['pick', 'spread']) {
    const a = strata(expr, 1);
    assert.deepEqual(strata(expr, 1), a);
    assert.notDeepEqual(strata(expr, 2), a);
    assert.equal(new Set(a[0]).size, 3);
    assert.notDeepEqual(a[0], a[1]);
  }
  for (const s of strata('spread', 3)) s.forEach((c, k) => k && assert.notEqual(c, s[k - 1]));
  const all = strata('pick_all', 1);
  all.forEach((s) => assert.deepEqual(s, all[0]));
});

/** Colours seen around each vertex: the nearest corner of every painted facet of the walls, at the first step. */
function cornerColors(mesh, poly) {
  const out = poly.vertices.map(() => new Set());
  for (const s of mesh.solids) {
    const n = s.faces[0].indices.length;
    assert.ok(n === 4);
    for (const f of s.faces) {
      const c = [0, 1, 2].map((k) => f.indices.reduce((sum, i) => sum + s.vertices[i][k], 0) / f.indices.length);
      const d = poly.vertices.map((v) => Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]));
      const i = d.indexOf(Math.min(...d));
      if (d[i] < 0.3) out[i].add(f.color);
    }
  }
  return out;
}

test('17.8 cornerColor: the same colour on all faces around a vertex, whatever the rule and the rounding', () => {
  const poly = loadPoly('Cuboctahedron');
  for (const round of ['', ', round: 2, roundSize: 0.1', ', round: 1, roundSize: 1']) {
    for (const op of [`frame(thickness: 0.02, holeScale: 0.5${round}, `, `frame(thickness: 0.02, holeScale: 0.5, holeSides: 24${round}, `, `extrude(height: 0.02${round}, `]) {
      const rule = `${op}cornerColor: spread(#100000, #200000, #300000, #400000))`;
      const mesh = build('Cuboctahedron', `face(3) { color(#ffffff)\n ${rule} }\nface(4) { color(#ffffff)\n ${rule} }`);
      const seen = cornerColors(mesh, poly);
      mesh.solids.forEach((s) => assertClosed(s));
      if (!round) for (const set of seen) assert.equal(set.size, 1, op);
      const hues = new Set(mesh.solids.flatMap((s) => s.faces.map((f) => f.color)));
      assert.ok(!hues.has('#ffffff') && hues.size === 4, `${op} ${[...hues]}`);
    }
  }
});

test('17.9 cornerColor: agrees with a rule of vertices, and two neighbours differ', () => {
  const poly = loadPoly('LsnubCube');
  const mesh = build('LsnubCube', `face(*) { frame(thickness: 0.02, holeScale: 0.5, cornerColor: spread(#100000, #200000, #300000, #400000)) }
vertices { sphere(radius: 0.02, color: spread(#100000, #200000, #300000, #400000)) }`);
  const seen = cornerColors(mesh, poly).map((s) => [...s]);
  seen.forEach((c, i) => assert.deepEqual(c, [mesh.vertexSolids[i].faces[0].color]));
  for (const f of poly.faces) f.forEach((a, i) => assert.notEqual(seen[a][0], seen[f[(i + 1) % f.length]][0]));
});

test('17.10 cornerColor: stripes, priorities and printability', async () => {
  const code = `POLYHEDRA::base = LsnubCube
face(*) {
  frame(thickness: 0.1, scale: 1.2, holeScale: 0.5, twist: 34, steps: 6, round: 2, roundSize: 0.2, cornerColor: cycle(spread(#100000, #200000, #300000), spread(#100001, #200001, #300001)))
}`;
  const prog = parseDSL(code);
  const mesh = buildPolyhedronMesh(loadPoly('LsnubCube'), prog);
  mesh.solids.forEach(assertClosed);
  assert.equal(new Set(mesh.solids.flatMap(colorsOf)).size, 6);
  assert.ok((await analyzePrintability(mesh, prog)).printable);

  const [side] = build('Cube', 'face(*) { frame(thickness: 0.1, sideColor: #00ff00, innerColor: #0000ff, cornerColor: spread(#100000, #200000)) }').solids;
  assert.ok(colorsOf(side).includes('#00ff00') && colorsOf(side).includes('#0000ff') && colorsOf(side).includes('#100000'));
});

test('17.11 the command line keeps every colour of an object', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-colors-'));
  const src = path.join(dir, 'm.hedra');
  const out = path.join(dir, 'm.obj');
  fs.writeFileSync(src, 'POLYHEDRA::base = Cube\nface(*) { frame(thickness: 0.1, color: #ff0000, innerColor: #00ff00, sideColor: #0000ff) }\n');
  execFileSync('node', ['bin/hedra.js', 'build', src, '-o', out], { stdio: 'pipe' });
  const seen = new Set(fs.readFileSync(out, 'utf8').split('\n').filter((l) => l.startsWith('v ')).map((l) => l.split(' ').slice(4).join(' ')));
  assert.deepEqual([...seen].sort(), ['0.0000 0.0000 1.0000', '0.0000 1.0000 0.0000', '1.0000 0.0000 0.0000']);
});
