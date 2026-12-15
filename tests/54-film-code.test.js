import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { adjustColor } from '../src/colorAdjust.js';
import { programAtTime, programUsesTime } from '../src/timeExpr.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { animate, filmCode } from '../src/standardFilm.js';
import { loadPoly } from './helpers.js';

const preset = (id) => parseDSL(PRESETS.find((p) => p.id === id).code);

/** What a mesh looks like: its points and its colours, in one string. */
function look(mesh) {
  let sum = 0;
  let count = 0;
  const colors = new Set();
  for (const part of [mesh, ...(mesh.solids || []), ...(mesh.edgeSolids || []), ...(mesh.vertexSolids || [])]) {
    for (const v of part.vertices || []) { sum += v[0] * 1.3 + v[1] * 2.7 + v[2] * 0.7; count++; }
    for (const f of part.faces || []) colors.add(f.color);
  }
  return `${count}:${sum.toFixed(6)}:${[...colors].sort().join(',')}`;
}
const build = (program, t) => look(buildPolyhedronMesh(loadPoly(program.base), { ...program, time: t }));

test('54.1 A draw in a time expression: drawn as it would be alone, the same draw twice the same number', () => {
  const B = 'POLYHEDRA::base = Cube\nPOLYHEDRA::seed = 7\n';
  const alone = build(parseDSL(`${B}face(*) { extrude(height: rand(0.2e, 1e), scale: rand(0.5, 0.9)) }`), 0);
  const timed = parseDSL(`${B}face(*) { extrude(height: rand(0.2e, 1e) * ease_in_out(0.02, 1), scale: ease_in_out(1, rand(0.5, 0.9))) }`);
  assert.equal(build(timed, 1), alone, 'at t = 1, the model itself');
  assert.notEqual(build(timed, 0), alone);
  const twice = parseDSL(`${B}face(*) { extrude(height: rand(0.2, 1) + 0 * t - rand(0.2, 1) + 0.3) }`);
  assert.equal(build(twice, 0.5), build(parseDSL(`${B}face(*) { extrude(height: 0.3) }`), 0), 'the same draw cancels out');
  assert.throws(() => parseDSL(`${B}face(*) { extrude(height: rand(0, t) * ease_in_out(0, 1)) }`), /Expression de temps invalide/);
});

test('54.2 ANIM::hue turns every colour, a number over the animation like ANIM::turn, and only once', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nPALETTE::p = #ff0000\nANIM::hue = 120\nface(4) { color(#ff0000) }\nface(*) { color(pick(p)) }');
  assert.equal(program.anim.hue, 120);
  const half = programAtTime(program, 0.5);
  assert.equal(half.faceRules[0].ops[0].value, adjustColor('#ff0000', { hue: 60 }));
  assert.equal(half.palettes.p[0], adjustColor('#ff0000', { hue: 60 }));
  assert.equal(programAtTime(half, 0.5), half, 'resolved once');
  assert.match(serializeProgramToDSL(parseDSL('POLYHEDRA::base = Cube\nANIM::hue = ease_in_out(-180, 0)\nface(*) { color(#ff0000) }')), /ANIM::hue = ease_in_out\(-180, 0\)/);
});

test('54.3 Material settings change with t', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nMATERIAL::bois = wood: ease_in_out(0, 1), roughness: linear(0.8, 0.2)\nface(*) { material(bois) }');
  assert.ok(programUsesTime(program));
  assert.deepEqual(programAtTime(program, 1).materials.bois, { wood: 1, roughness: 0.2 });
  assert.equal(programAtTime(program, 0).materials.bois.wood, 0);
});

test('54.4 The film code: read back, it ends on the model and is the film of the Film button', () => {
  for (const program of [preset('scene_city_planet'), preset('stone_pink_marble'), preset('scene_coral')]) {
    const code = filmCode(program, '# head');
    assert.match(code, /^# head\n/);
    assert.match(code, /ANIM::turn = ease_in_out\(-90, 0, 0, 0\.85\)/);
    assert.match(code, /ANIM::hue = ease_in_out\(-180, 0, 0, 0\.85\)/);
    const film = parseDSL(code);
    assert.equal(build(film, 1), build(program, 0), `${program.base}: the end is the model`);
    assert.equal(build(film, 0.3), look(buildPolyhedronMesh(loadPoly(program.base), animate(program).at(0.3))), `${program.base} at 0.3`);
  }
  assert.match(filmCode(preset('scene_city_planet')), /height: rand\(1\.2e, 2\.8e\) \* ease_in_out\(0\.02, 1, 0, 0\.4\)/);
});

test('54.5 An extrusion grown down to nothing leaves the face as it is', () => {
  const plain = parseDSL('POLYHEDRA::base = Cube\nface(*) { color(#ff0000) inset(0.2) }');
  const closed = parseDSL('POLYHEDRA::base = Cube\nface(*) { color(#ff0000) extrude(height: ease_in_out(0.15, 0, 0, 0.6), outset: ease_in_out(0.12, 0, 0, 0.6), bevel: ease_in_out(0.02, 0, 0, 0.6), bevelSteps: 3) inset(0.2) }');
  assert.equal(build(closed, 0.6), build(plain, 0));
});

test('54.6 A pyramid keeps its steps written back, even without a twist', () => {
  assert.match(serializeProgramToDSL(parseDSL('POLYHEDRA::base = Cube\nface(*) { pyramid(height: 0.3, steps: 8, round: 1) }')), /steps: 8/);
});

test('54.7 A scale written as a length (+0.01e) is an overhang: the film grows it from 0, not from 1', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nface(*) { extrude(height: 0.05e, scale: +0.01e, baseScale: +0.01e) }');
  const code = filmCode(program);
  assert.match(code, /scale: ease_in_out\(0, 0\.01e, 0, 0\.4\)/);
  assert.match(code, /baseScale: ease_in_out\(0, 0\.01e, 0, 0\.4\)/);
  const radius = (t) => {
    const mesh = buildPolyhedronMesh(loadPoly('Cube'), animate(program).at(t));
    let r = 0;
    for (const part of [mesh, ...mesh.solids]) for (const v of part.vertices || []) r = Math.max(r, Math.hypot(...v));
    return r;
  };
  assert.ok(radius(0) <= radius(1) + 1e-9, `the film starts no bigger than the model: ${radius(0)} > ${radius(1)}`);
});
