import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from '@xmldom/xmldom';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability, resolveCuts } from '../src/manifoldBuilder.js';
import { buildEngraveSolidsOnFace, getMotifShapes2D, parseSVGToNormalizedShapes, registerCustomSvgMotif } from '../src/engraveMotifs.js';
import { WALLPAPER_GROUPS, wallpaperGroup } from '../src/wallpaper.js';
import { loadPoly } from './helpers.js';

globalThis.DOMParser ??= DOMParser;
const SQUARE = [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]];
const solids = (op, face = SQUARE) => buildEngraveSolidsOnFace(face, face.map((_, i) => i), { type: 'engrave', mode: 'relief', depth: 0.1, ...op }, '#fff', 'm');
/** Area covered on the face, without overlaps: the volume over the height. */
function area(list) {
  let v = 0;
  for (const { vertices: p, faces } of list) for (const { indices: [i, j, k] } of faces) {
    const [a, b, c] = [p[i], p[j], p[k]];
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v / 0.106;
}
const near = (a, b, tol) => assert.ok(Math.abs(a - b) < tol, `${a} ≠ ${b}`);

test('35.1 tile is read, with its length unit, and written back; the scale is then 1 unless said otherwise', () => {
  const p = parseDSL('POLYHEDRA::base = Cube\nface(4) { engrave(motif: heart, tile: 0.2e) engrave(motif: star, tile: 0.3, scale: 0.72) engrave(motif: star) }');
  const [a, b, c] = p.faceRules[0].ops;
  assert.equal(a.scale, 1);
  assert.equal(a.tile.unit, 'e');
  assert.equal(b.scale, 0.72);
  assert.equal(c.scale, 0.72);
  const again = parseDSL(serializeProgramToDSL(p));
  assert.deepEqual(again.faceRules[0].ops, p.faceRules[0].ops);
});

test('35.2 the page of an SVG is what repeats: a drawing that fills a third of it covers a third of the face, even if it is not square', () => {
  registerCustomSvgMotif('t35', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 0 40 20"><path d="M10 0H50V10H23.3333V0H10Z M10 0"/></svg>');
  const [s] = getMotifShapes2D('svg:t35', 4);
  near(s.cell[2] / s.cell[3], 2, 1e-6);
  const drawn = 10 * (50 - 23.3333) / 800;
  near(area(solids({ motif: 'svg:t35', tile: 0.25, scale: 1 })) / 4, drawn, 0.01);
  // without a page: no cell
  assert.equal(parseSVGToNormalizedShapes('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0H1V1Z"/></svg>')[0].cell, undefined);
});

test('35.3 copies stay inside the face, and x, y, rotate move them without opening a gap', () => {
  registerCustomSvgMotif('t35full', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0H10V10H0Z"/></svg>');
  for (const o of [{}, { x: 0.07, y: -0.2 }, { rotate: 30 }]) {
    const list = solids({ motif: 'svg:t35full', tile: 0.3, scale: 1, ...o });
    near(area(list), 4, 0.03);
    for (const { vertices } of list) for (const v of vertices) assert.ok(Math.abs(v[0]) < 1.001 && Math.abs(v[1]) < 1.001);
  }
});

test('35.4 a tiny tile does not make a huge model', () => {
  const points = solids({ motif: 'heart', tile: 0.0001, scale: 1 }).reduce((n, s) => n + s.vertices.length, 0);
  assert.ok(points < 60000, `${points}`);
});

test('35.5 tiled models can be printed, in relief, carved and pierced', async () => {
  for (const [mode, shape] of [['relief', 'extrude(height: 0.1e)'], ['carve', 'extrude(height: 0.1e)'], ['through', 'extrude(outset: -0.2e, height: 0.3e)']]) {
    const program = parseDSL(`POLYHEDRA::base = Cube\nface(4) {\n${shape}\nengrave(motif: heart, mode: ${mode}, tile: 0.4e, scale: 0.7, depth: 0.03)\n}`);
    const mesh = await resolveCuts(buildPolyhedronMesh(loadPoly('Cube'), program));
    assert.notEqual(mesh.cutFailed, true, mode);
    assert.equal((await analyzePrintability(mesh, program)).printable, true, mode);
  }
});

test('35.6 symmetry is read, checked and written back', () => {
  const p = parseDSL('POLYHEDRA::base = Cube\nface(4) { engrave(motif: heart, tile: 0.2e, symmetry: P4M) engrave(motif: star, tile: 0.3, symmetry: p1) }');
  const [a, b] = p.faceRules[0].ops;
  assert.equal(a.symmetry, 'p4m');
  assert.equal(b.symmetry, undefined);
  assert.match(serializeProgramToDSL(p), /symmetry: p4m/);
  assert.deepEqual(parseDSL(serializeProgramToDSL(p)).faceRules[0].ops, p.faceRules[0].ops);
  assert.throws(() => parseDSL('POLYHEDRA::base = Cube\nface(4) { engrave(motif: heart, tile: 0.2, symmetry: p5) }'), /symmetry inconnue "p5"/);
});

test('35.7 the 17 wallpaper groups: as many copies per cell as they should, none on a mirror or a centre of turn', () => {
  const counts = { p1: 1, p2: 2, pm: 2, pg: 2, cm: 4, pmm: 4, pmg: 4, pgg: 4, cmm: 8, p4: 4, p4m: 8, p4g: 8, p3: 3, p3m1: 6, p31m: 6, p6: 6, p6m: 12 };
  assert.deepEqual(WALLPAPER_GROUPS, Object.keys(counts));
  for (const [name, n] of Object.entries(counts)) {
    const g = wallpaperGroup(name);
    assert.equal(g.ops.length, n, name);
    assert.ok(g.gap > 0.15, `${name}: ${g.gap}`);
  }
});

test('35.8 at scale 1, the copies of every group do not overlap, and each has the room of a plain tiling', () => {
  for (const name of WALLPAPER_GROUPS.slice(1)) {
    const list = solids({ motif: 'circle', tile: 0.3, scale: 1, symmetry: name });
    const discs = list.map(({ vertices }) => {
      const top = vertices.filter((v) => v[2] > 0.05);
      const c = [0, 1].map((k) => top.reduce((s, v) => s + v[k], 0) / top.length);
      return { c, r: Math.max(...top.map((v) => Math.hypot(v[0] - c[0], v[1] - c[1]))) };
    }).filter(({ c }) => Math.hypot(...c) < 0.6);
    assert.ok(discs.length > 3, name);
    for (let i = 0; i < discs.length; i++) for (let j = i + 1; j < discs.length; j++) {
      const [a, b] = [discs[i], discs[j]];
      assert.ok(Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) > a.r + b.r - 1e-3, name);
    }
    // as many copies as with no symmetry, give or take the border
    const plain = solids({ motif: 'circle', tile: 0.3, scale: 0.5 }).length;
    assert.ok(list.length > plain * 0.6 && list.length < plain * 1.6, `${name}: ${list.length} / ${plain}`);
  }
});
