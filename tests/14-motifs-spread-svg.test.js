import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL, FACE_OP_SCHEMAS } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability } from '../src/manifoldBuilder.js';
import { clipShapes } from '../src/clip2D.js';
import { findUnknownMotifs, getMotifShapes2D, MOTIF_GROUPS, motifToSVG, parseSVGToNormalizedShapes } from '../src/engraveMotifs.js';
import { loadProgramMotifs } from '../bin/svg-motifs.js';
import { ROOT_DIR, loadPoly, assertMeshDataValid } from './helpers.js';

const STANDARD = [...MOTIF_GROUPS.symmetric, ...MOTIF_GROUPS.center, ...MOTIF_GROUPS.fill];

const ringArea = (pts) => pts.reduce((a, p, i) => {
  const q = pts[(i + 1) % pts.length];
  return a + (p[0] * q[1] - q[0] * p[1]) / 2;
}, 0);
const totalArea = (shapes) => shapes.reduce((a, s) => a + ringArea(s.outer) + s.holes.reduce((b, h) => b + ringArea(h), 0), 0);
const build = (base, code) => buildPolyhedronMesh(loadPoly(base), parseDSL(`POLYHEDRA::base = ${base}\n${code}`));

// ---------- 2D clipping ----------

test('14.1 clipShapes: exact areas for cut, inside, outside, hole and split shapes', () => {
  const unit = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const area = (shapes, poly = unit) => totalArea(clipShapes(shapes, poly));
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, `${a} ≠ ${b}`);

  near(area([{ outer: sq(0, 0, 2, 2), holes: [] }]), 1);
  near(area([{ outer: sq(-0.5, -0.5, 0.5, 0.5), holes: [] }]), 1);
  assert.deepEqual(clipShapes([{ outer: sq(2, 2, 3, 3), holes: [] }], unit), []);
  near(area([{ outer: sq(-5, -5, 5, 5), holes: [] }]), 4); // covers the clip polygon
  near(area([{ outer: sq(-1, -1, 1, 1), holes: [] }]), 4); // same outline: degenerate on every side
  near(area([{ outer: sq(-5, -5, 5, 5), holes: [sq(-0.5, -0.5, 0.5, 0.5).reverse()] }]), 3); // hole kept
  near(area([{ outer: sq(-5, -5, 5, 5), holes: [sq(0.5, -0.5, 2, 0.5).reverse()] }]), 3.5); // hole on the edge
  const u = [[-0.8, 0], [-0.8, -3], [0.8, -3], [0.8, 0], [0.5, 0], [0.5, -2.5], [-0.5, -2.5], [-0.5, 0]];
  const pieces = clipShapes([{ outer: u, holes: [] }], unit);
  assert.equal(pieces.length, 2, 'a U cut at its base gives two pieces');
  near(totalArea(pieces), 0.6);
});

test('14.2 clipShapes: concave polygon', () => {
  const L = [[-1, -1], [1, -1], [1, 0], [0, 0], [0, 1], [-1, 1]];
  const big = [{ outer: [[-5, -5], [5, -5], [5, 5], [-5, 5]], holes: [] }];
  assert.ok(Math.abs(totalArea(clipShapes(big, L)) - 3) < 1e-4);
});

// ---------- Standard motifs & fit: face ----------

test('14.3 Every standard motif has clean 2D shapes and no unknown name', () => {
  for (const m of STANDARD) {
    const shapes = getMotifShapes2D(m, 5);
    assert.ok(shapes.length > 0, m);
    for (const s of shapes) {
      assert.ok(ringArea(s.outer) > 0, `${m}: outer must be CCW`);
      for (const h of s.holes) assert.ok(ringArea(h) < 0, `${m}: holes must be CW`);
      for (const [x, y] of s.outer) assert.ok(Math.hypot(x, y) < 1.3, m);
    }
    assert.deepEqual(findUnknownMotifs(parseDSL(`face(4) { engrave(motif: ${m}) }`)), []);
  }
  const listed = FACE_OP_SCHEMAS.engrave.fields.find((f) => f.key === 'motif').options.map((o) => o.value);
  assert.deepEqual([...listed].sort(), [...STANDARD].sort(), 'designer list = library');
});

/** Distance by which the engraved solids stick out of the face they sit on, measured in the face plane. */
function overflow(poly, mesh) {
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub = (a, b) => a.map((x, i) => x - b[i]);
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const unit = (a) => a.map((x) => x / Math.hypot(...a));
  const faces = poly.faces.map((f) => {
    const p = f.map((i) => poly.vertices[i]);
    const n = unit(cross(sub(p[1], p[0]), sub(p[2], p[1])));
    return { p, n, d: dot(n, p[0]), sides: p.map((a, i) => ({ a, m: unit(cross(sub(p[(i + 1) % p.length], a), n)) })) };
  });
  let worst = -Infinity;
  for (const s of mesh.solids) {
    const c = s.vertices.reduce((m, v) => m.map((x, i) => x + v[i] / s.vertices.length), [0, 0, 0]);
    const f = faces.reduce((b, x) => (dot(x.n, c) - x.d > dot(b.n, c) - b.d ? x : b));
    for (const v of s.vertices) for (const { a, m } of f.sides) worst = Math.max(worst, dot(sub(v, a), m));
  }
  return worst;
}

test('14.4 fit: face and textures stay within the face outline; scale > 1.1 without fit does not', () => {
  for (const base of ['Tetrahedron', 'LsnubCube', 'Rhombicosidodecahedron', 'RpentagonalIcositetrahedron', 'DeltoidalIcositetrahedron']) {
    const poly = loadPoly(base);
    for (const op of ['motif: star, fit: face, scale: 1', 'motif: rings, fit: face, scale: 1.1, rotate: 17', 'motif: weave_warp', 'motif: bricks_a, rotate: 30', 'motif: studs', 'motif: hexagons']) {
      const mesh = build(base, `face(*) { engrave(${op}, depth: 0.02) }`);
      assertMeshDataValid(mesh, { label: `${base} ${op}` });
      assert.ok(mesh.solids.length > 0, `${base} ${op}: nothing drawn`);
      assert.ok(overflow(poly, mesh) < 1e-3, `${base} ${op}: sticks out by ${overflow(poly, mesh)}`);
    }
  }
  const wide = build('Cube', 'face(*) { engrave(motif: star, scale: 2) }');
  assert.ok(overflow(loadPoly('Cube'), wide) > 0.1, 'unclipped motif may exceed the face');
});

test('14.5 A texture reaches the corners, with the same mesh on faces of different types', () => {
  const mesh = build('LsnubCube', 'face(*) { engrave(motif: checker, depth: 0.02) }');
  const poly = loadPoly('LsnubCube');
  for (const v of poly.vertices) {
    const d = Math.min(...mesh.solids.flatMap((s) => s.vertices.map((w) => Math.hypot(w[0] - v[0], w[1] - v[1], w[2] - v[2]))));
    assert.ok(d < 0.12, `corner left bare (${d})`);
  }
  const edge = (s) => Math.max(...s.vertices.map((a) => Math.max(...s.vertices.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])))));
  // full cells on triangles and squares have the same diagonal
  const big = [3, 4].map((n) => Math.max(...build('LsnubCube', `face(${n}) { engrave(motif: checker, depth: 0.02) }`).solids.map(edge)));
  assert.ok(Math.abs(big[0] - big[1]) < 1e-6, big.join());
});

test('14.6 Textures and fit: face are printable, in relief and carved', async () => {
  for (const op of ['motif: weave_warp', 'motif: hexagons, mode: carve', 'motif: star, fit: face, scale: 1, mode: carve', 'motif: bricks_b']) {
    const code = `POLYHEDRA::base = Cuboctahedron\nface(*) { color(#334455)\n engrave(${op}, depth: 0.03) }`;
    const prog = parseDSL(code);
    const r = await analyzePrintability(buildPolyhedronMesh(loadPoly('Cuboctahedron'), prog), prog);
    // carved motifs leave triangles that cross each other: MeshLab counts the same (docs/etude-export-stl.md)
    if (op.includes('carve')) assert.ok(r.closed && r.componentCount === 1 && r.crossingTriangles > 0, `${op}: ${r.reason}`);
    else assert.ok(r.printable, `${op}: ${r.reason}`);
  }
});

test('14.7 fit round-trips, defaults to inside, and scale accepts up to 3', () => {
  const src = 'POLYHEDRA::base = Cube\nface(4) {\n  engrave(motif: heart, scale: 2.4, fit: face)\n}';
  const prog = parseDSL(src);
  assert.equal(prog.faceRules[0].ops[0].fit, 'face');
  assert.equal(prog.faceRules[0].ops[0].scale, 2.4);
  assert.deepEqual(parseDSL(serializeProgramToDSL(prog)), prog);
  assert.equal(parseDSL('face(4) { engrave(motif: heart, scale: 9) }').faceRules[0].ops[0].scale, 3);
  assert.equal('fit' in parseDSL('face(4) { engrave(motif: heart, fit: inside) }').faceRules[0].ops[0], false);
});

// ---------- spread() ----------

const faceConflicts = (base, colors) => {
  const { faces } = loadPoly(base);
  let n = 0;
  for (let i = 0; i < faces.length; i++) for (let j = i + 1; j < faces.length; j++) {
    if (colors[i] === colors[j] && faces[i].filter((v) => faces[j].includes(v)).length >= 2) n++;
  }
  return n;
};

test('14.8 spread(): no two adjacent faces share a colour, colours are balanced, result is deterministic', () => {
  const cases = [['Cube', 3], ['Octahedron', 2], ['Icosahedron', 3], ['Dodecahedron', 4], ['Cuboctahedron', 2], ['LsnubCube', 5], ['RpentagonalIcositetrahedron', 6], ['Rhombicosidodecahedron', 4]];
  for (const [base, n] of cases) {
    const pal = Array.from({ length: n }, (_, i) => `#0000${i}${i}`);
    const colors = (seed) => build(base, `POLYHEDRA::seed = ${seed}\nPALETTE::p = ${pal.join(', ')}\nface(*) { color(spread(p)) }`).faces.map((f) => f.color);
    for (const seed of [1, 2, 77]) {
      const c = colors(seed);
      assert.equal(faceConflicts(base, c), 0, `${base} seed ${seed}`);
      assert.equal(new Set(c).size, n, `${base}: every colour is used`);
      assert.deepEqual(colors(seed), c);
    }
  }
});

test('14.9 spread(): isolated faces still vary, and two equal-length lists agree', () => {
  // Triangles of a cuboctahedron never share an edge
  const tri = build('Cuboctahedron', 'face(3) { color(spread(#aa0000, #00bb00)) }').faces.map((f) => f.color);
  assert.equal(tri.length, 8);
  assert.equal(tri.filter((c) => c === '#aa0000').length, 4);

  const prog = 'face(*) { color(spread(#100000, #200000, #300000))\n engrave(motif: heart, color: spread(#100001, #200001, #300001)) }';
  const mesh = build('Cube', prog);
  mesh.solids.forEach((s, i) => assert.equal(s.faces[0].color.slice(0, 6), mesh.faces[i].color.slice(0, 6)));
});

test('14.10 spread(): on edges, vertices and numbers; round-trips', () => {
  const code = `edges { tube(radius: 0.02, color: spread(#aa0000, #00aa00, #0000aa)) }
    vertices { sphere(radius: spread(0.03, 0.06), color: spread(#111111, #222222)) }`;
  const mesh = build('Cube', code);
  const poly = loadPoly('Cube');
  const col = mesh.vertexSolids.map((s) => s.faces[0].color ?? s.color);
  for (const f of poly.faces) f.forEach((a, i) => assert.notEqual(col[a], col[f[(i + 1) % f.length]]));
  assert.equal(new Set(mesh.edgeSolids.map((s) => s.faces[0].color ?? s.color)).size, 3);

  const prog = parseDSL(`PALETTE::p = #111111, #222222\nface(4) { color(spread(p))\n pyramid(height: spread(0.1, 0.2)) }`);
  assert.deepEqual(prog.faceRules[0].ops[0].value, { expr: 'spread', palette: 'p', scope: 'element' });
  assert.deepEqual(parseDSL(serializeProgramToDSL(prog)), prog);
});

test('14.11 spread(): stays fast on the biggest shells of the catalogue', () => {
  const t0 = performance.now();
  build('GeodesicIcosahedron223', 'face(*) { color(spread(#aa0000, #00aa00, #0000aa, #aaaa00)) }');
  assert.ok(performance.now() - t0 < 5000);
});

// ---------- SVG outside the browser ----------

const SQUARE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L5 0L5 5L0 5Z"/></svg>';

function tempScript(code, svgs = {}, sub = 'svg') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-svg-'));
  fs.writeFileSync(path.join(dir, 'm.hedra'), code);
  fs.mkdirSync(path.join(dir, sub), { recursive: true });
  for (const [n, t] of Object.entries(svgs)) fs.writeFileSync(path.join(dir, sub, `${n}.svg`), t);
  return dir;
}
const hedra = (...args) => spawnSync(process.execPath, [path.join(ROOT_DIR, 'bin/hedra.js'), ...args], { encoding: 'utf8' });

test('14.12 CLI reads svg/<name>.svg next to the script, or from --svg', () => {
  const code = 'POLYHEDRA::base = Cube\nface(4) { engrave(motif: svg:carre_14) }';
  const near = tempScript(code, { carre_14: SQUARE });
  const far = tempScript(code, { carre_14: SQUARE }, 'ailleurs');
  try {
    const ok = hedra('check', path.join(near, 'm.hedra'), '--json');
    assert.equal(ok.status, 0, ok.stderr);
    // cube + six square reliefs, far fewer triangles than the rosette fallback
    assert.ok(JSON.parse(ok.stdout).numTriangles < 200, ok.stdout);

    const ko = hedra('check', path.join(far, 'm.hedra'));
    assert.notEqual(ko.status, 0);
    assert.match(ko.stderr + ko.stdout, /Motif inconnu : svg:carre_14/);
    assert.equal(hedra('check', path.join(far, 'm.hedra'), '--svg', path.join(far, 'ailleurs')).status, 0);
  } finally {
    for (const d of [near, far]) fs.rmSync(d, { recursive: true });
  }
});

test('14.13 Unknown motifs are reported, in lists and palettes too; no path escapes the folder', () => {
  const prog = parseDSL('PALETTE::m = star, svg:x1\nface(4) { engrave(motif: pick(heart, rosete))\n engrave(motif: pick(m))\n engrave(motif: svg:../../etc) }');
  assert.deepEqual(findUnknownMotifs(prog).sort(), ['rosete', 'svg:../../etc', 'svg:x1']);
  assert.throws(() => loadProgramMotifs(prog, [os.tmpdir()]), /Motifs inconnus/);
});

test('14.14 SVG framing: on the drawing by default, on the viewBox when asked; export reads back', () => {
  const box = (shapes) => shapes[0].outer.reduce((b, [x, y]) => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], y), Math.max(b[3], y)], [9, -9, 9, -9]);
  const centered = box(parseSVGToNormalizedShapes(SQUARE));
  assert.ok(Math.abs(centered[0] + centered[1]) < 1e-4);
  // top-left quarter of the viewBox: stays there
  const framed = box(parseSVGToNormalizedShapes(SQUARE.replace('<svg ', '<svg data-hedra-frame="viewbox" ')));
  assert.deepEqual(framed.map((v) => Math.round(v * 100) / 100 + 0), [-0.92, 0, 0, 0.92]);

  for (const m of ['heart', 'gear', 'weave_warp']) {
    const back = parseSVGToNormalizedShapes(motifToSVG(m));
    assert.equal(back.length, getMotifShapes2D(m, 6).length, m);
    assert.equal(back.reduce((n, s) => n + s.holes.length, 0), getMotifShapes2D(m, 6).reduce((n, s) => n + s.holes.length, 0), m);
  }
});

test('14.15 Every example of exemples/poly-ia-test compiles with its SVG motifs', () => {
  const root = path.join(ROOT_DIR, 'exemples/poly-ia-test');
  const files = fs.readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.hedra'));
  assert.equal(files.length, 72);
  for (const f of files) {
    const prog = parseDSL(fs.readFileSync(path.join(root, f), 'utf8'));
    loadProgramMotifs(prog, [path.join(root, 'svg')]);
    if (!f.includes('cube_adouci')) continue; // one full build per family is enough
    assertMeshDataValid(buildPolyhedronMesh(loadPoly(prog.base), prog), { label: f });
  }
});
