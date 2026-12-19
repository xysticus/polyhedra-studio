import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL, PRESETS } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';

test('1.1 CFDG3 namespaced directives (POLYHEDRA, VIEW, STL, BLENDER)', () => {
  const prog = parseDSL(`
    POLYHEDRA::base = Dodecahedron
    POLYHEDRA::dual = true
    VIEW::hide_body = true
    VIEW::hide_edges = 1
    VIEW::hide_vertices = true
    STL::size = 95.5
    BLENDER::smooth = true
  `);
  assert.equal(prog.base, 'Dodecahedron');
  assert.equal(prog.dual, true);
  assert.equal(prog.hideBody, true);
  assert.equal(prog.hideEdges, true);
  assert.equal(prog.hideVertices, true);
  assert.equal(prog.stl.size, 95.5);
  assert.equal(prog.blender.smooth, true);
  assert.equal(prog.smooth, true);
});

test('1.2 CFDG3 directive aliases (hide_faces, diameter, false/0)', () => {
  const prog = parseDSL(`
    POLYHEDRA::base = Cube
    POLYHEDRA::dual = false
    VIEW::hide_faces = true
    STL::diameter = 60
    BLENDER::smooth = 0
  `);
  assert.equal(prog.base, 'Cube');
  assert.equal(prog.dual, false);
  assert.equal(prog.hideBody, true);
  assert.equal(prog.stl.size, 60);
  assert.equal(prog.blender.smooth, false);
});

test('1.3 Legacy directives (base:, dual, hide_*, smooth, stl {}, blender {})', () => {
  const prog = parseDSL(`
    base: Icosahedron
    dual()
    hide_body
    hide_edges()
    hide_vertices
    smooth
    stl { size: 120 }
    blender { smooth: false }
  `);
  assert.equal(prog.base, 'Icosahedron');
  assert.equal(prog.dual, true);
  assert.equal(prog.hideBody, true);
  assert.equal(prog.hideEdges, true);
  assert.equal(prog.hideVertices, true);
  assert.equal(prog.stl.size, 120);
  assert.equal(prog.blender.smooth, false);
});

test('1.4 Comments (# and //) are stripped while hex colors (#rgb, #rrggbb) are preserved', () => {
  const prog = parseDSL(`
    # Full line comment
    POLYHEDRA::base = Cube // inline C++ comment
    face(4) {
      color(#1e3a5f) # inline hash comment after hex color
      engrave(motif: star, color: #fbbf24) // another comment
    }
  `);
  assert.equal(prog.base, 'Cube');
  assert.equal(prog.faceRules.length, 1);
  assert.equal(prog.faceRules[0].ops[0].value, '#1e3a5f');
  assert.equal(prog.faceRules[0].ops[1].color, '#fbbf24');
});

test('1.5 Face selectors: specific N, wildcard *, hide(), and hidden ops', () => {
  const prog = parseDSL(`
    POLYHEDRA::base = TruncatedIcosahedron
    face(5) {
      hide()
      color(#f59e0b)
      inset(0.2, hidden: 1)
    }
    face(*) {
      color(#38bdf8, hidden: true)
      open()
    }
  `);
  assert.equal(prog.faceRules.length, 2);
  assert.equal(prog.faceRules[0].sides, 5);
  assert.equal(prog.faceRules[0].hidden, true);
  assert.equal(prog.faceRules[0].ops.length, 2);
  assert.equal(prog.faceRules[0].ops[1].hidden, true);
  assert.equal(prog.faceRules[1].sides, '*');
  assert.equal(prog.faceRules[1].hidden, false);
  assert.equal(prog.faceRules[1].ops[0].hidden, true);
  assert.equal(prog.faceRules[1].ops[1].type, 'open');
});

test('1.6 Edge selectors & specificity ordering (base, all, pairs, wildcard, len)', () => {
  const prog = parseDSL(`
    POLYHEDRA::base = TruncatedIcosahedron
    edges { tube(0.02) }
    edges(all) { tube(0.01) }
    edges(5, *) { tube(0.025) }
    edges(6, 5) { tube(0.03) }
    edges(len: 1) { tube(0.035) }
    edges(4, 4, len: 2) { tube(0.04) }
  `);
  assert.equal(prog.edgeRules.length, 6);
  assert.deepEqual(
    { scope: prog.edgeRules[0].scope, faceSides: prog.edgeRules[0].faceSides, specificity: prog.edgeRules[0].specificity },
    { scope: 'base', faceSides: null, specificity: 0 }
  );
  assert.equal(prog.edgeRules[1].scope, 'all');
  assert.deepEqual(prog.edgeRules[2].faceSides, [5, '*']);
  assert.equal(prog.edgeRules[2].specificity, 1);
  // Canonical sorted order [5, 6] even when written (6, 5)
  assert.deepEqual(prog.edgeRules[3].faceSides, [5, 6]);
  assert.equal(prog.edgeRules[3].specificity, 2);
  assert.equal(prog.edgeRules[4].lengthClass, 1);
  assert.equal(prog.edgeRules[4].specificity, 3);
  assert.deepEqual(prog.edgeRules[5].faceSides, [4, 4]);
  assert.equal(prog.edgeRules[5].lengthClass, 2);
  assert.equal(prog.edgeRules[5].specificity, 5);
});

test('1.7 Vertex selectors & specificity (base, all, degree, deg:, face configuration)', () => {
  const prog = parseDSL(`
    POLYHEDRA::base = Rhombicosidodecahedron
    vertices { sphere(0.03) }
    vertices(all) { sphere(0.02) }
    vertices(5) { sphere(0.04) }
    vertices(deg: 3) { sphere(0.05) }
    vertices(5, 4, 3, 4) { sphere(0.06) }
  `);
  assert.equal(prog.vertexRules.length, 5);
  assert.equal(prog.vertexRules[0].scope, 'base');
  assert.equal(prog.vertexRules[0].specificity, 0);
  assert.equal(prog.vertexRules[1].scope, 'all');
  assert.equal(prog.vertexRules[2].degree, 5);
  assert.equal(prog.vertexRules[2].specificity, 1);
  assert.equal(prog.vertexRules[3].degree, 3);
  assert.equal(prog.vertexRules[3].specificity, 1);
  // Sorted face configuration
  assert.deepEqual(prog.vertexRules[4].faceSides, [3, 4, 4, 5]);
  assert.equal(prog.vertexRules[4].specificity, 2);
});

test('1.8 All operation aliases & positional vs named args (= and :)', () => {
  const prog = parseDSL(`
    POLYHEDRA::base = Cube
    face(4) {
      material("gold")
      pierce(0.15, 0.3, 0.02)
      stellate(0.25)
      motif(star, 0.04, mode = creux, rotate = 15)
      nodes(0.04, 16)
      delete()
    }
    edges {
      chain(6, 0.03, 0.01)
      none()
    }
  `);
  const fops = prog.faceRules[0].ops;
  assert.equal(fops[0].type, 'material');
  assert.equal(fops[0].value, 'gold');
  assert.equal(fops[1].type, 'frame');
  assert.equal(fops[1].thickness, 0.15);
  assert.equal(fops[1].ratio, 0.3);
  assert.equal(fops[1].outset, 0.02);
  assert.equal(fops[2].type, 'pyramid');
  assert.equal(fops[2].height, 0.25);
  assert.equal(fops[3].type, 'engrave');
  assert.equal(fops[3].motif, 'star');
  assert.equal(fops[3].mode, 'carve');
  assert.equal(fops[3].depth, 0.04);
  assert.equal(fops[3].rotate, 15);
  assert.equal(fops[4].type, 'corners');
  assert.equal(fops[4].radius, 0.04);
  assert.equal(fops[4].segments, 16);
  assert.equal(fops[5].type, 'open');

  const eops = prog.edgeRules[0].ops;
  assert.equal(eops[0].type, 'rings');
  assert.equal(eops[0].align, 'chain');
  assert.equal(eops[0].altRoll, 90);
  assert.equal(eops[0].count, 6);
  assert.equal(eops[1].type, 'open');
});

test('1.9 Parameter clamping & scientific notation', () => {
  const prog = parseDSL(`
    POLYHEDRA::base = Cube
    face(4) {
      extrude(height: 2.5e-1, steps: 999, round: 99, bevel: -5)
      engrave(motif: rosette, depth: 10, scale: 0.001)
    }
    edges {
      prism(sides: 1, aspect: 99, midScale: 0.001)
      beads(count: 100, margin: 0.99)
    }
  `);
  const ext = prog.faceRules[0].ops[0];
  assert.equal(ext.height, 0.25);
  assert.equal(ext.steps, 64);
  assert.equal(ext.round, 3);
  assert.equal(ext.bevel, 0);

  const eng = prog.faceRules[0].ops[1];
  assert.equal(eng.depth, 0.25);
  assert.equal(eng.scale, 0.1);

  const pr = prog.edgeRules[0].ops[0];
  assert.equal(pr.sides, 3);
  assert.equal(pr.aspect, 5.0);
  assert.equal(pr.midScale, 0.1);

  const bd = prog.edgeRules[0].ops[1];
  assert.equal(bd.count, 40);
  assert.equal(bd.margin, 0.45);
});

test('1.10 Syntax errors throw descriptive errors', () => {
  assert.throws(() => parseDSL('unknown_keyword 123'), /Instruction inconnue/);
  assert.throws(() => parseDSL('face(4) { bogusOp(1, 2) }'), /Opération inconnue/);
  assert.throws(() => parseDSL('face(4) { color(#fff)'), /non fermée/);
  assert.throws(() => parseDSL('face(4) color(#fff)'), /Attendu '\{'/);
  assert.throws(() => parseDSL('edges(foo) { tube(0.02) }'), /Sélecteur edges\(\) invalide/);
  assert.throws(() => parseDSL('vertices(bar) { sphere(0.03) }'), /Sélecteur vertices\(\) invalide/);
});

test('1.11 All 14 built-in PRESETS parse & survive lossless DSL round-trip', () => {
  assert.ok(PRESETS.length >= 14, `Expected at least 14 presets, got ${PRESETS.length}`);
  for (const preset of PRESETS) {
    const ast1 = parseDSL(preset.code);
    const serialized = serializeProgramToDSL(ast1);
    const ast2 = parseDSL(serialized);
    assert.equal(ast2.base, ast1.base, `Preset ${preset.id}: base mismatch`);
    assert.equal(ast2.dual, ast1.dual, `Preset ${preset.id}: dual mismatch`);
    assert.equal(ast2.faceRules.length, ast1.faceRules.length, `Preset ${preset.id}: faceRules length mismatch`);
    assert.equal(ast2.edgeRules.length, ast1.edgeRules.length, `Preset ${preset.id}: edgeRules length mismatch`);
    assert.equal(ast2.vertexRules.length, ast1.vertexRules.length, `Preset ${preset.id}: vertexRules length mismatch`);
  }
});

test('1.12 Full-feature serialization round-trip (every directive & op type)', () => {
  const script = `
POLYHEDRA::base = Rhombicosidodecahedron
POLYHEDRA::dual = true
VIEW::hide_body = true
VIEW::hide_edges = true
VIEW::hide_vertices = true
STL::size = 75
BLENDER::smooth = true

face(3) {
  color(#ef4444)
  inset(ratio: 0.2, outset: 0.01, roll: 15, color: #f87171)
  extrude(height: 0.2, scale: 0.7, baseScale: 1.1, outset: 0.02, roll: 10, twist: 25, steps: 6, round: 2, roundSize: 0.3, bevel: 0.01, bevelSteps: 5, color: #fb923c)
  pyramid(height: 0.18, baseScale: 0.9, twist: 20, steps: 5, round: 1, color: #fde047)
}

face(4) {
  hide()
  frame(thickness: 0.1, outset: 0.02, holeScale: 0.6, holeSides: 8, holeTwist: 22, scale: 1.1, backScale: 0.95, twist: 15, steps: 4, round: 2, roundSize: 0.25, bevel: 0.012, bevelSteps: 8, color: #38bdf8, innerColor: #0369a1)
  engrave(motif: spiral, mode: carve, depth: 0.04, scale: 0.8, rotate: 45, outset: 0.01, color: #f59e0b)
  corners(radius: 0.03, segments: 10, outset: 0.01, stretch: 1.2, color: #a78bfa)
}

face(*) {
  hollow(ratio: 0.25, depth: 0.12, scale: 0.8, outset: 0.01, roll: 5, twist: 10, steps: 3, bevel: 0.01, color: #14b8a6, innerColor: #0f766e)
  open()
}

edges(4, 5) {
  tube(radius: 0.02, segments: 12, arc: 0.03, extend: 0.01, color: #cbd5e1)
  prism(sides: 6, radius: 0.03, aspect: 1.2, star: 0.6, round: 1, roll: 15, twist: 180, steps: 12, midScale: 0.8, arc: 0.04, extend: 0.01, color: #f59e0b)
}

edges(len: 1) {
  beads(spacing: 0.05, radius: 0.02, midScale: 1.3, stretch: 1.1, margin: 0.12, arc: 0.02, segments: 10, color: #fbbf24)
  rings(count: 6, major: 0.03, minor: 0.01, align: chain, roll: 10, altRoll: 90, twist: 30, margin: 0.1, arc: 0.02, segments: 12, tubeSegments: 8, color: #38bdf8)
}

vertices(3, 4, 4, 5) {
  sphere(radius: 0.04, segments: 14, stretch: 1.2, outset: 0.01, color: #fbbf24)
  extrude(radius: 0.08, sides: 4, height: 0.1, scale: 0.9, color: #f43f5e)
}
`;
  const ast1 = parseDSL(script);
  const text = serializeProgramToDSL(ast1);
  const ast2 = parseDSL(text);
  assert.deepEqual(ast2, ast1);
});

test('1.13 CAMERA::*, studio { light(…) }, and BLENDER::samples directives parse & round-trip', () => {
  const src = `
    POLYHEDRA::base = Cube
    BLENDER::smooth = true
    BLENDER::samples = 64
    CAMERA::azimuth = 35
    CAMERA::elevation = 28
    CAMERA::distance = 4.2
    CAMERA::fov = 40
    studio(bright) {
      light(key, color: #fff8ee, intensity: 1.1, azimuth: 45, elevation: 50)
      light(fill, color: #93c5fd, intensity: 1.2, azimuth: -120, elevation: 18)
      light(rim, off)
      ambient(sky: #ffffff, intensity: 0.8)
      reflections(0.7)
      background(#eef2f7)
    }
    face(4) { color(#1e3a5f) }
  `;
  const ast1 = parseDSL(src);
  assert.equal(ast1.blender.samples, 64);
  // the old CAMERA:: lines: the field of view is read as a focal length
  assert.deepEqual(ast1.camera, { azimuth: 35, elevation: 28, distance: 4.2, focal: 33 });
  assert.deepEqual(ast1.lights, {
    key: { color: '#fff8ee', intensity: 1.1, azimuth: 45, elevation: 50 },
    fill: { color: '#93c5fd', intensity: 1.2, azimuth: -120, elevation: 18 },
    rim: { off: true },
  });
  assert.deepEqual(ast1.studio, { preset: 'bright', ambient: { sky: '#ffffff', intensity: 0.8 }, reflections: 0.7, background: '#eef2f7' });
  const ast2 = parseDSL(serializeProgramToDSL(ast1));
  assert.deepEqual(ast2, ast1);
});

test('1.14 socle(…) { … } and table { … } parse and round-trip; the SOCLE:: directives say what replaces them', () => {
  const ast1 = parseDSL(`
    POLYHEDRA::base = Cube
    face(4) { color(#38bdf8) }
    socle(hexagon, size: 1.2, height: 0.05) { color(#0f172a) extrude(height: 0.2a, scale: 0.8) }
    table { color(#c8995f) material(matte) }
  `);
  assert.equal(ast1.socle.outline, 'hexagon');
  assert.equal(ast1.socle.size, 1.2);
  assert.equal(ast1.socle.height, 0.05);
  assert.deepEqual(ast1.table.ops.map((o) => o.type), ['color', 'material']);
  assert.deepEqual(parseDSL(serializeProgramToDSL(ast1)), ast1);
  for (const head of ['socle', 'socle(5)', 'socle(face)']) {
    const ast = parseDSL(`${head} { hide() color(#111111) }`);
    assert.equal(ast.socle.hidden, true);
    assert.deepEqual(parseDSL(serializeProgramToDSL(ast)), ast);
  }
  assert.throws(() => parseDSL('SOCLE::color = #0f172a'), /bloc socle/);
  assert.throws(() => parseDSL('socle(star) {}'), /Contour du socle invalide/);
  assert.throws(() => parseDSL('socle(round, width: 2) {}'), /réglage inconnu/);
  assert.throws(() => parseDSL('socle {}\nsocle {}'), /Un seul bloc socle/);
  assert.throws(() => parseDSL('socle { extrude(height: 0.2e) }'), /en a/);
  assert.throws(() => parseDSL('shape pied { extrude(height: 0.2e) }\nsocle { pied() }'), /en a/);
  assert.throws(() => parseDSL('table { extrude(height: 0.1) }'), /La table ne prend que/);
  assert.throws(() => parseDSL('shape socle { color(#111111) }'), /mot du langage/);
});

test('1.15 Unified anchor (out|center|in), baseScale/backScale & height aliases on frame/extrude/pyramid', () => {
  const src = `
    POLYHEDRA::base = Cube
    face(4) {
      frame(height: 0.14, outset: 0.02, anchor: center, backScale: 0.9, scale: 1.1)
      extrude(height: 0.2, scale: 0.8, anchor: in)
      pyramid(height: 0.3, anchor: center)
    }
  `;
  const ast1 = parseDSL(src);
  const [fr, ex, py] = ast1.faceRules[0].ops;
  assert.equal(fr.thickness, 0.14);
  assert.equal(fr.outset, 0.02);
  assert.equal(fr.anchor, 'center');
  assert.equal(fr.baseScale, 0.9);
  assert.equal(ex.anchor, 'in');
  assert.equal(py.anchor, 'center');

  const dsl = serializeProgramToDSL(ast1);
  assert.ok(dsl.includes('baseScale: 0.9'), 'frame should serialize baseScale');
  assert.ok(dsl.includes('anchor: center'), 'frame/pyramid should serialize non-default anchor');
  assert.ok(dsl.includes('anchor: in'), 'extrude should serialize non-default anchor');
  const ast2 = parseDSL(dsl);
  assert.deepEqual(ast2, ast1);
});
