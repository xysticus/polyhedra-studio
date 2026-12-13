import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL, PRESETS } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability, resolveCuts } from '../src/manifoldBuilder.js';
import { computeFaceOpFlow } from '../src/visualEditor.js';
import { loadPoly, ROOT_DIR } from './helpers.js';

const build = (code, id = 'Cube') => buildPolyhedronMesh(loadPoly(id), parseDSL(code));
const check = (input, ...args) => spawnSync(process.execPath, [path.join(ROOT_DIR, 'bin/hedra.js'), 'check', '-', '--json', ...args], { input, encoding: 'utf8', cwd: ROOT_DIR });

test('22.1 hedra check says what the studio says', async () => {
  const cases = {
    'face(4) { }': [true, 0],
    'face(4) { }\nedges { tube(0.03) }': [true, 0],
    'face(4, up) { hide() }\nface(*) { }': [false, 1],
    'face(4) { open() }': [false, 1],
    'face(4) { }\nvertices { sphere(radius: 0.05, outset: 0.4) }': [false, 1],
  };
  for (const [code, [ok, status]] of Object.entries(cases)) {
    const src = `POLYHEDRA::base = Cube\n${code}`;
    const r = check(src);
    const report = JSON.parse(r.stdout);
    assert.equal(report.ok, ok, code);
    assert.equal(r.status, status, code);
    assert.equal(report.ok, (await analyzePrintability(build(src), parseDSL(src))).printable, code);
    assert.ok(report.reason, code);
  }
});

test('22.2 One closed slab per step, from baseScale to scale', () => {
  const m = build('POLYHEDRA::base = Cube\nface(4) { extrude(height: 0.3, baseScale: 0.9, scale: 0.3, steps: 4, stepped: true) }');
  assert.equal(m.solids.length, 24);
  const width = (s) => Math.hypot(...[0, 1, 2].map((i) => s.vertices[0][i] - s.vertices[1][i]));
  const edge = 2 / Math.sqrt(3);
  [0.9, 0.7, 0.5, 0.3].forEach((k, i) => assert.ok(Math.abs(width(m.solids[i]) - k * edge) < 1e-6, `${i}`));
});

test('22.3 A plain staircase rests on its face: one piece, exact volume', async () => {
  // cube of side 1.1547, plus two slabs (scales 1 and 0.5) of 0.1 on each face; same outer radius for both
  const code = 'face(4) { extrude(height: 0.2, scale: 0.5, steps: 2, stepped: true) }';
  const r = await analyzePrintability(build(code), parseDSL(code));
  assert.ok(r.printable, r.reason);
  const a = 2 / Math.sqrt(3);
  const far = Math.hypot(a / 2, a / 2, a / 2 + 0.1);
  const expected = (a ** 3 + 6 * a * a * 0.1 * (1 + 0.25)) * (40 / far) ** 3;
  assert.ok(Math.abs(r.volumeMM3 / expected - 1) < 0.01, `${r.volumeMM3} ${expected}`);
  assert.equal(build('face(4) { extrude(height: -0.2, scale: 0.5, steps: 3, stepped: true) }').solids.length, 18);
});

test('22.4 Colours, default number of steps, vertices, flow', () => {
  const m = build('face(4) { extrude(height: 0.3, scale: 0.4, steps: 3, stepped: true, stepColor: cycle(#ff0000, #00ff00)) }');
  assert.deepEqual(m.solids.slice(0, 3).map((s) => s.faces[0].color), ['#ff0000', '#00ff00', '#ff0000']);
  assert.equal(build('face(4) { extrude(height: 0.3, scale: 0.4, stepped: true) }').solids.length, 36);
  assert.equal(build('vertices { extrude(radius: 0.1, height: 0.1, scale: 0.5, steps: 3, stepped: true) }').vertexSolids.length, 24);
  assert.equal(build('face(4) { extrude(height: 0.3, steps: 3, stepped: false) }').solids.length, 0);
  assert.deepEqual(computeFaceOpFlow(parseDSL('face(4) { extrude(height: 0.2, stepped: true)\npyramid(0.2) }').faceRules[0].ops).map((f) => f.flow), ['solid', 'solid']);
});

test('22.5 Lossless round-trip, value of the studio menu included', () => {
  const ast = parseDSL('face(4) { extrude(height: 0.3, scale: 0.4, steps: 3, stepped: true)\ntwist(angle: 20, stepped: 1)\nextrude(0.2, stepped: false) }');
  assert.deepEqual(parseDSL(serializeProgramToDSL(ast)).faceRules, ast.faceRules);
  ast.faceRules[0].ops[2].stepped = 'true';
  assert.equal(parseDSL(serializeProgramToDSL(ast)).faceRules[0].ops[2].stepped, true);
  ast.faceRules[0].ops[2].stepped = 'false';
  assert.equal(parseDSL(serializeProgramToDSL(ast)).faceRules[0].ops[2].stepped, undefined);
});

test('22.6 Printable, with a twist and holes', async () => {
  const codes = ['face(*) { extrude(height: 0.5e, scale: 0.3, twist: 40, steps: 5, stepped: true) }', PRESETS.find((p) => p.id === 'spring_flowers').code];
  for (const code of codes) {
    const p = parseDSL(code);
    const r = await analyzePrintability(await resolveCuts(buildPolyhedronMesh(loadPoly('LsnubCube'), p)), p);
    assert.ok(r.printable, r.reason);
  }
});
