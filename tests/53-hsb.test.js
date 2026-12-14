import test from 'node:test';
import assert from 'node:assert/strict';
import { hsbHex, hsbTextToHex, mixHsb } from '../src/colorAdjust.js';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { programUsesTime } from '../src/timeExpr.js';
import { loadPoly } from './helpers.js';

/** The colours of the faces of a model at time t, with their counts. */
function colors(code, t = 0) {
  const program = parseDSL(`POLYHEDRA::base = Cube\n${code}`);
  const mesh = buildPolyhedronMesh(loadPoly(program.base), { ...program, time: t });
  const n = {};
  for (const list of [mesh, ...mesh.solids]) for (const f of list.faces || []) n[f.color] = (n[f.color] || 0) + 1;
  return n;
}

test('53.1 hsb(h, s, b): hue in degrees, saturation and brightness from 0 to 1, as in CFDG', () => {
  assert.equal(hsbHex(0, 1, 1), '#ff0000');
  assert.equal(hsbHex(120, 1, 1), '#00ff00');
  assert.equal(hsbHex(240, 1, 0.5), '#000080');
  assert.equal(hsbHex(-120, 1, 1), '#0000ff', 'the hue turns round');
  assert.equal(hsbHex(0, 0, 1), '#ffffff');
  assert.equal(hsbHex(0, 2, 1.5), '#ff0000', 'held at the edge');
  assert.equal(hsbTextToHex('hsb(60, 1, 1)'), '#ffff00');
  assert.equal(hsbTextToHex('#ff0000'), null);
});

test('53.2 hsb(…) wherever a colour goes: the operation, a parameter, a pick, a palette', () => {
  assert.deepEqual(colors('face(*) { color(hsb(120, 1, 1)) }'), { '#00ff00': 6 });
  assert.deepEqual(colors('face(*) { color(hsb(0, 1, 1), hue: 240) }'), { '#0000ff': 6 }, 'then adjusted');
  assert.deepEqual(colors('face(*) { color(#ff0000) extrude(height: 0.1, sideColor: hsb(240, 1, 1), color: color(hsb(120, 1, 1), bright: -1)) }'), { '#0000ff': 24, '#000000': 6 });
  assert.deepEqual(colors('face(*) { color(pick(hsb(60, 1, 1))) }'), { '#ffff00': 6 });
  assert.deepEqual(colors('PALETTE::p = hsb(60, 1, 1), bright: -0.5\nface(*) { color(pick(p)) }'), { '#808000': 6 }, 'in a palette, then its settings');
});

test('53.3 hsb(…) changes with t', () => {
  const code = 'face(*) { color(hsb(120 * t, 1, 1)) }';
  assert.ok(programUsesTime(parseDSL(`POLYHEDRA::base = Cube\n${code}`)));
  assert.deepEqual(colors(code, 0), { '#ff0000': 6 });
  assert.deepEqual(colors(code, 1), { '#00ff00': 6 });
});

test('53.4 gradient(…, space: hsb): the hue turns by the shortest way, or by path: up or down', () => {
  assert.equal(mixHsb('#ff0000', '#0000ff', 0.5), '#ff00ff', 'red to blue: by magenta');
  assert.equal(mixHsb('#ff0000', '#0000ff', 0.5, 'up'), '#00ff00', 'up: by green');
  assert.equal(mixHsb('#0000ff', '#ff0000', 0.5, 'down'), '#00ff00', 'down: by green');
  assert.equal(mixHsb('#808080', '#ff0000', 0.5), '#c06060', 'a grey takes the hue of the other end');
  const steps = (opts) => colors(`face(*) { extrude(height: 0.3, steps: 3, stepColor: gradient(#ff0000, #0000ff${opts})) }`);
  assert.ok(steps(', space: hsb')['#ff00ff']);
  assert.ok(steps(', space: hsb, path: up')['#00ff00']);
  assert.ok(steps('')['#800080'], 'without space: in RGB, as before');
});

test('53.5 Written back as written', () => {
  const code = 'POLYHEDRA::base = Cube\nPALETTE::p = hsb(60, 1, 1), #000\n\nface(*) {\n  color(hsb(10, 0.5, 0.5 * t))\n  extrude(height: 0.3, scale: 1, color: color(hsb(0, 1, 1), sat: -0.5), stepColor: gradient(p, space: hsb, path: down))\n}\n';
  const out = serializeProgramToDSL(parseDSL(code));
  for (const part of ['PALETTE::p = hsb(60, 1, 1), #000', 'color(hsb(10, 0.5, 0.5 * t))', 'color: color(hsb(0, 1, 1), sat: -0.5)', 'gradient(p, space: hsb, path: down)']) {
    assert.ok(out.includes(part), part);
  }
});

test('53.6 Mistakes are named', () => {
  for (const [bad, said] of [
    ['face(*) { color(hsb(1, 2)) }', /trois nombres/],
    ['face(*) { extrude(stepColor: cycle(#f00, #00f, space: hsb)) }', /ne vaut que pour gradient/],
    ['face(*) { extrude(stepColor: gradient(#f00, #00f, space: lab)) }', /space inconnu/],
    ['face(*) { extrude(stepColor: gradient(#f00, #00f, path: up)) }', /path ne vaut qu’avec space: hsb/],
    ['PALETTE::p = hsb(a, 1, 1)', /PALETTE::p : hsb/],
  ]) assert.throws(() => parseDSL(`POLYHEDRA::base = Cube\n${bad}`), said, bad);
});

test('53.7 The standard film turns hsb colours too, in a rule and in a palette', async () => {
  const { animate } = await import('../src/standardFilm.js');
  const program = parseDSL('POLYHEDRA::base = Cube\nPALETTE::p = hsb(0, 1, 1)\nface(*) {\n  color(hsb(120, 1, 1))\n}');
  const start = animate(program).at(0);
  assert.deepEqual(start.faceRules[0].ops[0].value.hsb, [-60, 1, 1]);
  assert.equal(start.palettes.p[0], '#00ffff');
});
