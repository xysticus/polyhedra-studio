import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustColor } from '../src/colorAdjust.js';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { animate } from '../src/standardFilm.js';
import { loadPoly } from './helpers.js';

/** The colours of the faces of a model, at time t. */
function colors(code, t = 0) {
  const program = parseDSL(code);
  const mesh = buildPolyhedronMesh(loadPoly(program.base), { ...program, time: t });
  const out = new Set();
  for (const list of [mesh, ...mesh.solids, ...mesh.edgeSolids, ...mesh.vertexSolids]) {
    for (const f of list.faces || []) out.add(f.color);
  }
  return out;
}

test('52.1 In a colour parameter: color(bright: …) adjusts the current colour of the rule, color(#hex, …) its own', () => {
  const got = colors('POLYHEDRA::base = Cube\nface(4) {\n  color(#e63946)\n  extrude(height: 0.1, sideColor: color(bright: -0.5))\n  frame(thickness: 0.1, ratio: 0.3, innerColor: color(#0369a1, hue: 120))\n}');
  assert.ok(got.has(adjustColor('#e63946', { bright: -0.5 })), 'the sides: the current colour, darker');
  assert.ok(got.has(adjustColor('#0369a1', { hue: 120 })), 'the bottom of the frame: its own colour, turned');
});

test('52.2 On edges and vertices too, and in a pick', () => {
  const got = colors('POLYHEDRA::base = Cube\nedges(*) {\n  color(#38bdf8)\n  tube(radius: 0.03, color: color(sat: -1))\n}\nvertices(*) {\n  sphere(radius: 0.05, color: pick(color(#ff0000, hue: 120)))\n}');
  assert.ok(got.has(adjustColor('#38bdf8', { sat: -1 })));
  assert.ok(got.has('#00ff00'));
});

test('52.3 The settings of a parameter animate with t', () => {
  const code = 'POLYHEDRA::base = Cube\nface(4) {\n  color(#e63946)\n  extrude(height: 0.1, sideColor: color(#0369a1, hue: 90 * t))\n}';
  assert.ok(colors(code, 0).has('#0369a1'));
  assert.ok(colors(code, 1).has(adjustColor('#0369a1', { hue: 90 })));
});

test('52.4 A palette with settings: every colour adjusted, animated, written back', () => {
  const code = 'POLYHEDRA::base = Cube\nPALETTE::chaud = #e63946, #f4a261, hue: ease_in_out(-180, 0)\nface(*) {\n  color(spread(chaud))\n}';
  const program = parseDSL(code);
  assert.deepEqual(program.palettes.chaud, ['#e63946', '#f4a261']);
  assert.equal(program.paletteAdjust.chaud.hue.src, 'ease_in_out(-180, 0)');
  assert.deepEqual([...colors(code, 1)].sort(), ['#e63946', '#f4a261']);
  assert.deepEqual([...colors(code, 0)].sort(), [adjustColor('#e63946', { hue: -180 }), adjustColor('#f4a261', { hue: -180 })].sort());
  assert.match(serializeProgramToDSL(program), /PALETTE::chaud = #e63946, #f4a261, hue: ease_in_out\(-180, 0\)/);
});

test('52.5 Written back as written; a palette of motifs keeps its svg:name entries', () => {
  const code = 'POLYHEDRA::base = Cube\nface(4) {\n  frame(thickness: 0.1, ratio: 0.3, innerColor: color(bright: -0.5))\n}';
  assert.match(serializeProgramToDSL(parseDSL(code)), /innerColor: color\(bright: -0\.5\)/);
  const motifs = parseDSL('PALETTE::m = star, svg:x1\nface(4) { engrave(motif: pick(m)) }');
  assert.deepEqual(motifs.palettes.m, ['star', 'svg:x1']);
  assert.deepEqual(motifs.paletteAdjust, {});
});

test('52.6 An unknown setting is refused', () => {
  assert.throws(() => parseDSL('POLYHEDRA::base = Cube\nface(4) { extrude(height: 0.1, color: color(#ff0000, teinte: 30)) }'), /réglage inconnu « teinte »/);
});

test('52.7 The standard film turns the colour of a parameter too', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nface(4) {\n  extrude(height: 0.1, color: color(#0369a1, bright: -0.2))\n}');
  const start = animate(program).at(0).faceRules[0].ops[0].color;
  assert.equal(start.value, adjustColor('#0369a1', { hue: -180 }));
  assert.equal(start.bright, -0.2);
});

test('52.8 An extrusion resting on the face: its color goes on its cap too, sideColor on its sides only', () => {
  const count = (code) => {
    const mesh = buildPolyhedronMesh(loadPoly('Cube'), parseDSL(`POLYHEDRA::base = Cube\nface(4) {\n  color(#e63946)\n  ${code}\n}`));
    const n = {};
    for (const f of mesh.faces) n[f.color] = (n[f.color] || 0) + 1;
    return n;
  };
  assert.deepEqual(count('extrude(height: 0.1, sideColor: #00ff00, color: #0000ff)'), { '#00ff00': 24, '#0000ff': 6 });
  assert.deepEqual(count('extrude(height: 0.1, color: #0000ff)'), { '#0000ff': 30 });
  assert.deepEqual(count('extrude(height: 0.1, color: #0000ff) color(#ffff00)'), { '#0000ff': 24, '#ffff00': 6 }, 'a colour after takes the cap');
  assert.deepEqual(count('extrude(height: 0.1)'), { '#e63946': 30 });
});

test('52.9 In the lists of stepColor and cornerColor: colours adjusted, from the current colour of the rule', () => {
  const steps = colors('POLYHEDRA::base = Cube\nface(*) {\n  color(#e63946)\n  extrude(height: 0.3, steps: 4, stepColor: cycle(color(bright: -0.5), color(#0369a1, sat: -0.5)))\n}');
  assert.ok(steps.has(adjustColor('#e63946', { bright: -0.5 })), 'the current colour, darker');
  assert.ok(steps.has(adjustColor('#0369a1', { sat: -0.5 })), 'a colour of its own, greyer');
  const corners = colors('POLYHEDRA::base = Cube\nface(*) {\n  color(#e63946)\n  frame(thickness: 0.1, cornerColor: spread(color(hue: 60), color(hue: 180)))\n}');
  assert.ok(corners.has(adjustColor('#e63946', { hue: 60 })) && corners.has(adjustColor('#e63946', { hue: 180 })));
  const edges = colors('POLYHEDRA::base = Cube\nedges(*) {\n  color(#38bdf8)\n  prism(radius: 0.03, steps: 4, stepColor: gradient(color(bright: -0.6), #ffffff))\n}');
  assert.ok(edges.has(adjustColor('#38bdf8', { bright: -0.6 })), 'on edges too');
  const alone = colors('POLYHEDRA::base = Cube\nface(*) {\n  color(#e63946)\n  extrude(height: 0.3, steps: 4, stepColor: color(bright: -0.5))\n}');
  assert.ok(alone.has(adjustColor('#e63946', { bright: -0.5 })), 'one colour adjusted, alone');
  assert.ok([...steps, ...corners, ...edges, ...alone].every((c) => /^#[0-9a-f]{6}$/i.test(c)), 'no colour left unmade');
});
