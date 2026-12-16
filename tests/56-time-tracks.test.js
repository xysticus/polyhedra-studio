import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, parseDSL } from '../src/dsl.js';
import { programRules } from '../src/inspector.js';
import { filmProgram } from '../src/standardFilm.js';
import { atTime, parseTimeExpr, programAtTime } from '../src/timeExpr.js';
import {
  animateSetting, animateValue, fixedValue, fixSetting, getPath, hasWindow, moveTrack, readTrack, sampleAt, sampleCurve, setValue, settingGroups,
  softEnds, toggleReturn, toggleSoft, trackValue, writeTrack,
} from '../src/timeTrack.js';
import { EDGE_OP_SCHEMAS, FACE_OP_SCHEMAS, VERTEX_OP_SCHEMAS, serializeProgramToDSL } from '../src/visualSchema.js';

const track = (src) => readTrack(parseTimeExpr(src));
const TIMES = [0, 0.1, 0.25, 0.37, 0.5, 0.8, 1];
const sameValues = (a, b) => TIMES.forEach((t) => {
  const [x, y] = [sampleAt(a, t), sampleAt(b, t)];
  assert.ok(typeof x === 'string' ? x === y : Math.abs(x - y) < 1e-6, `${a.src} / ${b.src} at ${t}: ${x} ≠ ${y}`);
});
const allRows = (program) => [null, ...programRules(program).map((e) => ({ key: e.key }))].flatMap((sel) => settingGroups(program, sel).flatMap((g) => g.rows));
const rowOf = (program, sel, end) => settingGroups(program, sel).flatMap((g) => g.rows).find((r) => r.id.endsWith(end));

test('56.1 An expression read as a track, its ends as they are written', () => {
  assert.deepEqual(track('ease_in_out(0.1e, 0.5e, 0.2, 0.6)'), { form: 'ease_in_out', factor: null, from: '0.1e', to: '0.5e', start: 0.2, end: 0.6 });
  assert.deepEqual(track('rand(1.2e, 2.8e) * ease_in_out(0.02, 1, 0, 0.4)'), { form: 'ease_in_out', factor: 'rand(1.2e, 2.8e)', from: '0.02', to: '1', start: 0, end: 0.4 });
  assert.equal(track('ease_in_out(0, 1) * 0.5e').factor, '0.5e');
  assert.equal(track('0.5e / 2 * ease_in_out(0, 1)').factor, '0.5e / 2');
  assert.deepEqual(track('linear(#f00, #00ff00)'), { form: 'linear', factor: null, from: '#f00', to: '#00ff00', start: 0, end: 1 });
  assert.deepEqual(track('wave(0.8, 1.2, 3)'), { form: 'wave', factor: null, from: '0.8', to: '1.2', turns: 3 });
  assert.equal(hasWindow(track('pingpong(0, 1)')), false);
  // straight lines: t in a sum, the number of ANIM::turn
  assert.deepEqual(track('0.1e + 0.4e * t'), { form: 'linear', factor: null, from: '0.1e', to: '0.5e', start: 0, end: 1 });
  assert.deepEqual(track('1 - t'), { form: 'linear', factor: null, from: '1', to: '0', start: 0, end: 1 });
  assert.deepEqual(readTrack(360), { form: 'linear', factor: null, from: '0', to: '360', start: 0, end: 1 });
});

test('56.2 What does not fit in a track keeps its text: two movements, a sine, a movement inside another', () => {
  for (const src of ['ease_in_out(0, 1, 0, 0.3) + ease_in_out(0, 1, 0.5, 0.8)', 'sin(6 * t)', 't ^ 2', 'ease_in_out(0, linear(1, 2))', 't * ease_in_out(0, 1)', 'ease_in_out(0, 1) / 2',
    'ease_in_out(0, 1) * ease_in_out(0, 2)', '-ease_in_out(0, 1)', 'ease_in_out(0, 1, 0, 1 / 2)', 'rand(1, 2) * t']) {
    assert.equal(track(src).form, 'other', src);
    assert.equal(writeTrack(track(src)), src);
  }
});

test('56.3 A track written back gives the same values', () => {
  for (const src of ['ease_in_out(0.1e, 0.5e, 0.2, 0.6)', 'ease_in_out(0, 2, 0.3)', 'rand(1.2e, 2.8e) * ease_in_out(0.02, 1, 0, 0.4)', 'ease_in_out(0, 1) * 0.5e', 'linear(-90, 0)', '2 * t - 1',
    '(0.1e + 0.4e * t) / 2', 'wave(0.8, 1.2, 3)', 'wave(0, 1)', 'pingpong(#ff0000, #0000ff)', 'ease_in_out(rand(0.8, 1), 1.2, 0.1, 0.5)']) {
    const node = parseTimeExpr(src);
    sameValues(trackValue(readTrack(node)), node);
  }
  assert.equal(writeTrack(track('0.1e + 0.4e * t')), 'linear(0.1e, 0.5e)');
  assert.equal(writeTrack(readTrack(360)), 'linear(0, 360)');
  assert.throws(() => trackValue({ ...track('ease_in_out(0, 1)'), to: 'abc' }), /invalide/);
  assert.throws(() => trackValue({ ...track('ease_in_out(0, 1)'), to: '#ff0000' }), /invalide/);
});

test('56.4 Every animated value of the film of the examples is a track, with the same values once written', () => {
  let n = 0;
  for (const code of Object.values(PRESETS).map((p) => p.code ?? p)) {
    if (typeof code !== 'string') continue;
    const film = filmProgram(parseDSL(code)).program;
    for (const row of allRows(film).filter((r) => r.animated)) {
      const tr = readTrack(row.value);
      assert.notEqual(tr.form, 'other', row.value.src);
      sameValues(row.value, trackValue(tr));
      n++;
    }
  }
  assert.ok(n > 500, `${n} tracks`);
});

test('56.5 Moving an end or the whole track: on the images of the film, in order, within the animation', () => {
  const tr = track('ease_in_out(0, 1, 0.2, 0.6)');
  assert.deepEqual([moveTrack(tr, 'start', 0.11, 10).start, moveTrack(tr, 'start', 0.9, 10).start, moveTrack(tr, 'start', -0.9, 10).start], [0.3, 0.5, 0]);
  assert.ok(Math.abs(moveTrack(tr, 'end', -0.9, 10).end - 0.3) < 1e-9);
  assert.equal(moveTrack(tr, 'end', 0.9, 10).end, 1);
  const moved = moveTrack(tr, 'both', 0.9, 10);
  assert.equal(writeTrack(moved), 'ease_in_out(0, 1, 0.6, 1)');
  assert.equal(writeTrack(moveTrack(tr, 'both', -0.9, 10)), 'ease_in_out(0, 1, 0, 0.4)');
});

const MODEL = `POLYHEDRA::base = Cuboctahedron
POLYHEDRA::scale = 1, linear(1, 2), 1
ANIM::turn = 360
PALETTE::chaud = #e63946, #f4a261, hue: ease_in_out(-90, 0)
MATERIAL::or = metalness: 1, roughness: ease_in_out(0.8, 0.2)

shape tige {
  material(or)
  extrude(height: ease_in_out(0.1e, 0.5e))
}

face(4) {
  color(#e63946)
  extrude(height: ease_in_out(0.1, 0.4, 0, 0.5), scale: 0.8, twist: ease_in_out(0, 60))
  tige()
}

face(3) {
  tige()
}

edges {
  tube(radius: 0.03)
}
`;

test('56.6 The tracks of a selection: the rule, then the shapes and the materials it uses; nothing selected, the model', () => {
  const p = parseDSL(MODEL);
  const tracks = (sel) => settingGroups(p, sel).map((g) => [g.label, g.shared, g.rows.filter((r) => r.animated).map((r) => r.id)]);
  const face = programRules(p).find((e) => e.kind === 'face').key;
  assert.deepEqual(tracks({ key: face }), [
    ['face(4)', undefined, ['faceRules.0.ops.1.height', 'faceRules.0.ops.1.twist']],
    ['🧩 tige', 2, ['shapes.0.ops.1.height']],
    ['✨ or', 2, ['materials.or.roughness']],
  ]);
  // one operation: its own; a call to a shape: the shape
  assert.deepEqual(tracks({ key: face, op: 1 }).map((g) => g[2]), [['faceRules.0.ops.1.height', 'faceRules.0.ops.1.twist']]);
  assert.deepEqual(tracks({ key: face, op: 2 }).map((g) => g[0]), ['face(4)', '🧩 tige', '✨ or']);
  assert.deepEqual(tracks({ key: 'material:or' }), [['✨ or', undefined, ['materials.or.roughness']]]);
  assert.deepEqual(tracks({ key: 'edge:0' })[0][2], []);
  assert.deepEqual(tracks(null), [['', undefined, ['anim.turn', 'scale.1', 'paletteAdjust.chaud.hue']]]);
});

test('56.7 An animation inside a colour or a list is a track too, and changes in its place', () => {
  const p = parseDSL('POLYHEDRA::base = Cube\nface(4) {\n  color(#e63946, hue: ease_in_out(-90, 0))\n  frame(thickness: 0.1, ratio: 0.3, innerColor: color(#457b9d, bright: linear(-1, 0)))\n  extrude(height: 0.1, color: hsb(360 * t, 0.7, 0.8))\n}');
  const key = programRules(p)[0].key;
  const rows = settingGroups(p, { key })[0].rows.filter((r) => r.animated);
  assert.deepEqual(rows.map((r) => [r.field.key, r.sub]), [['hue', undefined], ['bright', 'bright'], ['hue', 'hue']]);
  let q = p;
  for (const r of rows) q = setValue(q, r.path, trackValue({ ...readTrack(r.value), start: 0.25 }));
  const code = serializeProgramToDSL(q);
  assert.match(code, /color\(#e63946, hue: ease_in_out\(-90, 0, 0\.25, 1\)\)/);
  assert.match(code, /innerColor: color\(#457b9d, bright: linear\(-1, 0, 0\.25, 1\)\)/);
  assert.match(code, /color: hsb\(linear\(0, 360, 0\.25, 1\), 0\.7, 0\.8\)/);
  assert.equal(serializeProgramToDSL(parseDSL(code)), code);
  assert.doesNotMatch(serializeProgramToDSL(p), /0\.25/); // the program itself is untouched
});

test('56.8 Animating a fixed value: the animation ends on it; taking the animation away gives it back', () => {
  const src = (v, f) => animateValue(v, f)?.src;
  assert.equal(src({ expr: 'length', value: 0.5, unit: 'e' }, { key: 'height' }), 'ease_in_out(0.01e, 0.5e)');
  assert.equal(src(0.4, { key: 'height', min: 0, max: 2 }), 'ease_in_out(0.008, 0.4)');
  assert.equal(src({ expr: 'rand', min: 1, max: 2, unit: 'e', scope: 'element' }, { key: 'height' }), 'rand(1e, 2e) * ease_in_out(0.02, 1)');
  assert.equal(src(0.8, { key: 'scale', min: 0, max: 3 }), 'ease_in_out(1, 0.8)');
  assert.equal(src(0, { key: 'twist', min: -180, max: 180, step: 1 }), 'ease_in_out(90, 0)'); // a fixed 0 still moves
  assert.equal(src(6, { key: 'steps', min: 1, max: 12, step: 1 }), 'ease_in_out(1, 6)');
  assert.equal(src('#ff0000', { type: 'color' }), 'ease_in_out(#00ffff, #ff0000)');
  assert.equal(src('#222222', { type: 'color' }), 'ease_in_out(#ffffff, #222222)');
  assert.equal(src({ expr: 'pick', palette: 'chaud', scope: 'element' }, { type: 'color' }), 'color(pick(chaud), hue: ease_in_out(-180, 0))');
  assert.equal(animateValue('rosette', { type: 'select' }), null);
  // and back
  const back = (expr) => fixedValue(parseTimeExpr(expr));
  assert.deepEqual(back('ease_in_out(0.01e, 0.5e)'), { expr: 'length', value: 0.5, unit: 'e' });
  assert.deepEqual(back('rand_all(1e, 2e) * ease_in_out(0.02, 1)'), { expr: 'rand', min: 1, max: 2, scope: 'global', unit: 'e' });
  assert.deepEqual(back('pick(1, 2, 4) * ease_in_out(0, 0.5)'), { expr: 'pick', values: [0.5, 1, 2], scope: 'element' });
  assert.equal(back('ease_in_out(#00ffff, #ff0000)'), '#ff0000');
  assert.equal(back('sin(pi / 2 * t)'), 1);
});

test('56.9 Any setting of any operation, animated then fixed again, survives the code', () => {
  for (const [sel, root, schemas] of [['face(4)', 'faceRules', FACE_OP_SCHEMAS], ['edges', 'edgeRules', EDGE_OP_SCHEMAS], ['vertices', 'vertexRules', VERTEX_OP_SCHEMAS]]) {
    for (const [type, schema] of Object.entries(schemas)) {
      const p = parseDSL(`POLYHEDRA::base = Cube\n${sel} {\n  color(#ffffff)\n}`);
      p[root][0].ops = [{ ...schema.defaults(), bevel: schema.fields.some((f) => f.key === 'bevel') ? 0.05 : undefined }];
      if (serializeProgramToDSL(p).split('\n').filter((l) => l.startsWith('  ')).length === 0) continue; // not for this kind of rule
      const key = programRules(p)[0].key;
      for (const row of settingGroups(p, { key })[0].rows) {
        const animated = animateSetting(p, row);
        if (!animated) continue;
        const read = parseDSL(serializeProgramToDSL(animated));
        const path = getPath(read, row.path)?.expr === 'time' || getPath(read, row.path)?.expr === 'color' ? row.path : [...row.path.slice(0, -1), 'hue'];
        const again = settingGroups(read, { key })[0].rows.find((r) => r.animated);
        assert.ok(again, `${sel} ${type}.${row.field.key}: ${serializeProgramToDSL(animated)}`);
        assert.ok(getPath(read, path), `${type}.${row.field.key}`);
        if (row.field.type === 'range') assert.deepEqual(getPath(fixSetting(animated, rowOf(animated, { key }, row.id)), row.path), row.value, `${type}.${row.field.key}`);
        // the end is the model as it was
        if (row.field.type === 'range') assert.deepEqual(programAtTime(animated, 1)[root][0].ops[0][row.field.key], row.value);
      }
    }
  }
});

test('56.9b A setting left at its usual value, not written in the code, can be animated too', () => {
  const p = parseDSL('POLYHEDRA::base = Cube\nface(4) { extrude(height: 0.4) }');
  delete p.faceRules[0].ops[0].steps;
  const code = serializeProgramToDSL(animateSetting(p, rowOf(p, { key: programRules(p)[0].key }, 'steps')));
  assert.match(code, /steps: ease_in_out\(\d+, 1\)/);
});

test('56.10 The model itself: the turn, the hue and the stretch are animated and fixed again', () => {
  let p = parseDSL('POLYHEDRA::base = Cube\nface(4) { color(#e63946) }');
  for (const id of ['anim.turn', 'anim.hue', 'scale.1', 'lights.keyIntensity']) p = animateSetting(p, rowOf(p, null, id));
  const code = serializeProgramToDSL(p);
  for (const line of ['ANIM::turn = linear(0, 360)', 'ANIM::hue = ease_in_out(-180, 0)', 'POLYHEDRA::scale = 1, ease_in_out(2, 1), 1', 'LIGHT::key_intensity = ease_in_out(0, 2.4)']) assert.ok(code.includes(line), `${line}\n${code}`);
  for (const id of ['anim.turn', 'anim.hue', 'scale.1']) p = fixSetting(p, rowOf(p, null, id));
  assert.deepEqual([p.anim, p.scale], [{}, null]);
});

test('56.11 The curve of a track: draws at their middle, whole numbers rounded as in the model', () => {
  assert.deepEqual(sampleCurve(parseTimeExpr('rand(1, 3) * linear(0, 1)'), { n: 2 }), [0, 1, 2]);
  assert.deepEqual(sampleCurve(parseTimeExpr('linear(1, 4)'), { n: 4, whole: true }), [1, 2, 3, 3, 4]);
  assert.deepEqual(sampleCurve(360, { n: 2 }), [0, 180, 360]);
  assert.equal(atTime(parseTimeExpr('linear(1, 4)'), 0.5), 2.5);
});

test('56.12 An animated number of steps of a frame is written in the code', () => {
  const p = parseDSL('POLYHEDRA::base = Cube\nface(4) { frame(thickness: 0.1, ratio: 0.5, steps: linear(1, 6)) }');
  assert.match(serializeProgramToDSL(p), /steps: linear\(1, 6\)/);
});

test('56.13 Each end of a movement is sharp or soft: four names, as in Blender and CSS', () => {
  const at = (src) => [0, 0.25, 0.5, 0.75, 1].map((t) => sampleAt(parseTimeExpr(src), t));
  assert.deepEqual(at('linear(0, 1)'), [0, 0.25, 0.5, 0.75, 1]);
  assert.deepEqual(at('ease_in(0, 1)'), [0, 0.0625, 0.25, 0.5625, 1]);
  assert.deepEqual(at('ease_out(0, 1)'), [0, 0.4375, 0.75, 0.9375, 1]);
  assert.deepEqual(at('ease_in_out(0, 1)'), [0, 0.15625, 0.5, 0.84375, 1]);
  // with a window, still before and after; colours too
  assert.equal(sampleAt(parseTimeExpr('ease_in(0, 4, 0.5, 1)'), 0.75), 1);
  assert.equal(sampleAt(parseTimeExpr('ease_out(#000000, #ffffff)'), 0.5), '#bfbfbf');
  assert.deepEqual(softEnds(track('ease_out(0, 1)')), { start: false, end: true });
  assert.equal(softEnds(track('wave(0, 1)')), null);
  const change = (src, part) => writeTrack(toggleSoft(track(src), part));
  assert.equal(change('linear(0, 1, 0.2, 0.6)', 'start'), 'ease_in(0, 1, 0.2, 0.6)');
  assert.equal(change('ease_in(0, 1)', 'end'), 'ease_in_out(0, 1)');
  assert.equal(change('0.5e * ease_in_out(0, 1)', 'start'), '0.5e * ease_out(0, 1)');
  assert.equal(change('ease_out(0, 1)', 'end'), 'linear(0, 1)');
});

test('56.14 The names of before and a setting that does not exist are errors that say so', () => {
  const read = (v) => parseDSL(`POLYHEDRA::base = Cube\nface(4) { extrude(height: ${v}) }`);
  assert.throws(() => read('ramp(0.1, 0.3)'), /« ramp\(…\) » s’appelle maintenant « linear\(…\) »/);
  assert.throws(() => read('0.3e * ease(0.02, 1)'), /« ease\(…\) » s’appelle maintenant « ease_in_out\(…\) »/);
  assert.throws(() => parseDSL('ANIM::turn = ease(-90, 0)'), /ease_in_out/);
  assert.throws(() => read('ease_in_out(0.1, 0.3, 0.2, 0.6, out: 2)'), /invalide/);
});

test('A track there and back, then one way again', () => {
  const back = (src) => writeTrack(toggleReturn(readTrack(parseTimeExpr(src))));
  assert.equal(back('ease_in_out(0, 1, 0.2, 0.6)'), 'wave(0, 1)');
  assert.equal(back('wave(0, 1, 3)'), 'ease_in_out(0, 1)');
  assert.equal(back('linear(1, 0)'), 'pingpong(1, 0)');
  assert.equal(back('pingpong(1, 0)'), 'linear(1, 0)');
  assert.equal(back('rand(1e, 2e) * ease_in(0.1, 1)'), 'rand(1e, 2e) * wave(0.1, 1)');
});
