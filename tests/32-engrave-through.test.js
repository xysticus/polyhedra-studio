import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability, resolveCuts } from '../src/manifoldBuilder.js';
import { listProgramMotifs } from '../src/engraveMotifs.js';
import { computeFaceOpFlow } from '../src/visualEditor.js';
import { loadPoly } from './helpers.js';

const parse = (code, base = 'Cube') => parseDSL(`POLYHEDRA::base = ${base}\n${code}`);
const raw = (code, base = 'Cube') => buildPolyhedronMesh(loadPoly(base), parse(code, base));
const build = async (code, base) => {
  const m = await resolveCuts(raw(code, base));
  assert.notEqual(m.cutFailed, true, code);
  return m;
};
function volume({ vertices, faces }) {
  let v = 0;
  for (const { indices: f } of faces) for (let i = 1; i < f.length - 1; i++) {
    const [a, b, c] = [vertices[f[0]], vertices[f[i]], vertices[f[i + 1]]];
    v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return v / 6;
}
const near = (a, b, tol = 0.004) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${a} ≠ ${b}`);
const plain = raw('face(*) { color(#ffffff) }');
const L = Math.cbrt(volume(plain)); // edge of the cube
const disc = (r, n = 32) => (n / 2) * Math.sin((2 * Math.PI) / n) * r * r;
const HOLE = 'engrave(motif: circle, mode: through';
const up = 'face(up) { color(#ff0000)\n';

test('32.1 engrave: new parameters, parsed and serialized', () => {
  const prog = parse(`face(*) { ${HOLE}, radius: 0.1e, place: sides, count: 2, x: -0.1e, y: 0.02) }
edges { prism(sides: 4, radius: 0.1)
 ${HOLE}, radius: 0.02, count: 3, margin: 0.25, around: 90, outset: 0.01, direction: up) }
vertices { sphere(0.1)
 engrave(motif: star, mode: carve, depth: 0.02, radius: 0.02, hidden: 1) }
shape pierced { engrave(motif: circle, mode: pierce, radius: rand(0.01, 0.02)) }`);
  const text = serializeProgramToDSL(prog);
  assert.match(text, /mode: through, depth: 0.03, radius: 0.1e, place: sides, count: 2, x: -0.1e, y: 0.02\)/);
  assert.match(text, /radius: 0.02, count: 3, margin: 0.25, around: 90, outset: 0.01, direction: up\)/);
  assert.deepEqual(parseDSL(text), prog);
  assert.deepEqual(listProgramMotifs(prog).sort(), ['circle', 'star']);
  assert.throws(() => parse('face(*) { engrave(motif: circle, place: top) }'), /place inconnu "top"/);
});

test('32.2 faces: right through the body, wherever one wants', async () => {
  const cut = async (args) => volume(plain) - volume(await build(`face(*) { color(#ffffff) }\n${up} engrave(motif: circle, ${args}) }`));
  near(await cut('mode: through, radius: 0.2'), disc(0.2) * L);
  near(await cut('mode: through, scale: 0.5'), disc(L / 4) * L);
  near(await cut('mode: through, radius: 0.1, x: 0.2, y: -0.1'), disc(0.1) * L);
  near(await cut('mode: through, radius: 0.05, place: corners, x: -0.3'), 4 * disc(0.05) * L);
  near(await cut('mode: through, radius: 0.05, place: sides, count: 2, x: -0.2'), 8 * disc(0.05) * L);
  // carved elsewhere than at the centre: a real cut too
  near(await cut('mode: carve, depth: 0.1, radius: 0.05, place: corners, x: -0.3'), 4 * disc(0.05) * 0.1);
});

test('32.3 faces: a separate plate is pierced, the shapes that follow are not', async () => {
  const m = await build(`face(*) { color(#ff0000)\n extrude(outset: 0.01, height: 0.1)\n ${HOLE}, radius: 0.1, color: #00ff00)\n extrude(outset: 0.2, height: 0.1) }`);
  assert.equal(m.solids.length, 12);
  const pierced = m.solids.filter((s) => s.faces.some((f) => f.color === '#00ff00'));
  assert.equal(pierced.length, 6);
  for (const s of m.solids) near(volume(s), pierced.includes(s) ? (L * L - disc(0.1)) * 0.1 : L * L * 0.1);
});

test('32.4 edges: through the bar, outwards or sideways, or carved', async () => {
  const bar = 'prism(sides: 4, radius: 0.1)'; // a square section, 0.1 * sqrt(2) wide
  const full = L * 0.02;
  for (const [args, gone] of [
    ['mode: through, count: 3', 3 * disc(0.03) * 0.1 * Math.SQRT2],
    ['mode: through, count: 3, around: 90', 3 * disc(0.03) * 0.1 * Math.SQRT2],
    ['mode: through, x: 0.1, y: 0.02', disc(0.03) * 0.1 * Math.SQRT2],
    ['mode: carve, depth: 0.02, count: 2', 2 * disc(0.03) * 0.02],
  ]) {
    const m = await build(`edges { ${bar}\n engrave(motif: circle, radius: 0.03, ${args}) }`);
    assert.equal(m.edgeSolids.length, 12);
    for (const s of m.edgeSolids) near(volume(s), full - gone, 0.001);
  }
  const relief = await build(`edges { ${bar}\n engrave(motif: star, radius: 0.03, mode: relief, count: 2) }`);
  assert.equal(relief.edgeSolids.length, 36);
  // they follow a bar that was moved or bent
  for (const args of ['outset: 0.2', 'arc: 0.2']) {
    const code = `edges { prism(sides: 4, radius: 0.1, ${args})`;
    const [whole, cut] = [await build(`${code} }`), await build(`${code}\n ${HOLE}, radius: 0.03, count: 3) }`)];
    near(volume(whole.edgeSolids[0]) - volume(cut.edgeSolids[0]), 3 * disc(0.03) * 0.1 * Math.SQRT2, 0.06);
  }
});

test('32.5 vertices, and after begin(subtract, from: all)', async () => {
  const full = await build('vertices { sphere(radius: 0.1) }');
  const beads = await build(`vertices { sphere(radius: 0.1)\n ${HOLE}, radius: 0.03) }`);
  assert.ok(volume(beads.vertexSolids[0]) < volume(full.vertexSolids[0]) - disc(0.03) * 0.18);
  const carved = await build('vertices { sphere(radius: 0.1)\n engrave(motif: circle, mode: carve, depth: 0.05, radius: 0.03) }');
  const gone = volume(full.vertexSolids[0]) - volume(carved.vertexSolids[0]);
  assert.ok(gone > disc(0.03) * 0.04 && gone < disc(0.03) * 0.05);
  const wide = await build(`face(*) { color(#ffffff) }\nvertices { begin(subtract, from: all)\n ${HOLE}, radius: 0.1) }`);
  assert.equal(wide.vertexSolids.length, 0);
  assert.ok(volume(wide) < volume(plain));
});

test('32.6 the editor shows it as removed, and the result can be printed', async () => {
  assert.equal(computeFaceOpFlow(parse(`face(*) { ${HOLE}) }`).faceRules[0].ops)[0].subKind, 'subtract');
  const program = parse(`face(*) { color(#ff0000)\n engrave(motif: heart, mode: through, scale: 0.4) }`);
  const r = await analyzePrintability(buildPolyhedronMesh(loadPoly('Cube'), program), program);
  assert.ok(r.printable, r.reason);
});
