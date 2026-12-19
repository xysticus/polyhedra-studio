import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { atTime, frameTime, modelUsesTime, parseTimeExpr, programAtTime, programUsesTime, turnAt } from '../src/timeExpr.js';
import { studioAtTime, studioUsesTime } from '../src/studio.js';
import { ROOT_DIR, loadPoly } from './helpers.js';

const at = (src, t) => atTime(parseTimeExpr(src), t);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('49.1 t, arithmetic and functions: the value at each time', () => {
  close(at('t', 0.3), 0.3);
  close(at('0.1 + 0.2 * t', 0.5), 0.2);
  close(at('-t ^ 2', 0.5), -0.25);
  close(at('(1 - t) / 2', 0), 0.5);
  close(at('sin(2 * pi * t)', 0.25), 1);
  close(at('max(t, 0.5)', 0.2), 0.5);
  close(at('linear(10, 20)', 0.25), 12.5);
  close(at('linear(10, 20, 0.5, 1)', 0.25), 10); // still before its window
  close(at('linear(10, 20, 0.5, 1)', 0.75), 15);
  close(at('ease_in_out(0, 1)', 0.5), 0.5);
  close(at('ease_in_out(0, 1)', 0.1), 0.028);
  close(at('pingpong(0, 10)', 0.5), 10);
  close(at('pingpong(0, 10)', 1), 0);
  close(at('wave(0, 10, 2)', 0.25), 10);
  close(at('wave(0, 10, 2)', 0.5), 0);
});

test('49.2 Colours and relative lengths', () => {
  assert.equal(at('linear(#000000, #ffffff)', 0.5), '#808080');
  assert.equal(at('linear(#f00, #00f)', 1), '#0000ff');
  assert.deepEqual(at('0.1e + 0.2e * t', 0.5), { expr: 'length', value: 0.2, unit: 'e' });
  assert.deepEqual(at('linear(0.2a, 0.4a)', 1), { expr: 'length', value: 0.4, unit: 'a' });
});

test('49.3 What is not about time stays as it was; a wrong expression is pointed out', () => {
  for (const raw of ['0.2', '0.2e', 'rand(0.1, 0.2)', 'pick(t)', 'gold', 'svg:t']) assert.equal(parseTimeExpr(raw), null, raw);
  assert.throws(() => parseTimeExpr('linear(#fff, 2)'), /Expression de temps invalide/);
  assert.throws(() => parseTimeExpr('t +'), /Expression de temps invalide/);
  assert.throws(() => parseTimeExpr('linear(1)'), /Expression de temps invalide/);
  assert.throws(() => parseTimeExpr('0.1e + 0.1a * t'), /même unité/);
  assert.throws(() => parseDSL('face(*) { extrude(height: linear(0.1e, #fff)) }'), /Expression de temps invalide/);
});

test('49.4 ANIM:: directives, read and written back with the time expressions', () => {
  const src = `POLYHEDRA::base = Cube
ANIM::frames = 48
ANIM::fps = 12
ANIM::turn = 360
ANIM::loop = true

face(*) {
  extrude(height: 0.1e + 0.3e * t, twist: linear(0, 90), color: wave(#ff0000, #0000ff, 2))
}`;
  const program = parseDSL(src);
  assert.deepEqual(program.anim, { frames: 48, fps: 12, turn: 360, loop: true });
  const text = serializeProgramToDSL(program);
  for (const line of ['ANIM::frames = 48', 'ANIM::fps = 12', 'ANIM::turn = 360', 'ANIM::loop = true', 'height: 0.1e + 0.3e * t', 'twist: linear(0, 90)', 'color: wave(#ff0000, #0000ff, 2)']) {
    assert.ok(text.includes(line), line);
  }
  assert.deepEqual(parseDSL(text).anim, program.anim);
  assert.throws(() => parseDSL('ANIM::fps = vite'), /ANIM::fps invalide/);
  assert.throws(() => parseDSL('ANIM::turn = vite'), /ANIM::turn invalide/);
  assert.throws(() => parseDSL('ANIM::speed = 2'), /Directive inconnue : ANIM::speed/);
});

test('49.4b ANIM::turn: a number of degrees from 0, or an expression of t that may end on the studio view', () => {
  assert.equal(turnAt(360, 0.25), 90);
  assert.equal(turnAt(undefined, 0.5), 0);
  const turn = parseDSL('ANIM::turn = ease_in_out(-90, 0)').anim.turn;
  assert.equal(turnAt(turn, 0), -90);
  assert.equal(turnAt(turn, 1), 0);
  assert.ok(serializeProgramToDSL(parseDSL('POLYHEDRA::base = Cube\nANIM::turn = ease_in_out(-90, 0)')).includes('ANIM::turn = ease_in_out(-90, 0)'));
});

test('49.4c Lights that change: expressions of t in studio { light(…) }, read, written back and given their values', () => {
  const lines = [
    'studio {',
    '  light(key, azimuth: 360 * t, elevation: linear(10, 50), intensity: ease_in_out(0, 3), color: linear(#000000, #ffffff))',
    '  light(fill, azimuth: -120, elevation: 200 * t, intensity: 1 - 2 * t, color: #93c5fd)',
    '}',
  ];
  const program = parseDSL(`POLYHEDRA::base = Cube\n${lines.join('\n')}`);
  const code = serializeProgramToDSL(program).split('\n');
  assert.deepEqual(code.slice(code.indexOf('studio {'), code.indexOf('studio {') + 4), lines);
  const { key, fill } = studioAtTime(program, 0.5).lights;
  assert.deepEqual([key.color, key.intensity, fill.color, fill.intensity], ['#808080', 1.5, '#93c5fd', 0]);
  assert.ok(Math.abs(key.position[0]) < 1e-9 && key.position[2] < 0, 'the key light turned half round');
  assert.ok(Math.abs(fill.position[1] - 6.2 * Math.sin((89 * Math.PI) / 180)) < 1e-9, 'an elevation stays within ±89°');
  assert.equal(studioAtTime(program, 1).lights.fill.intensity, 0, 'a lamp never takes light away');
  assert.deepEqual([programUsesTime(program), studioUsesTime(program), modelUsesTime(program)], [true, true, false]);
  assert.equal(studioUsesTime(parseDSL('studio { light(key, color: #fff8ee, azimuth: 45) }')), false);
  assert.throws(() => parseDSL('studio { light(key, color: 2 * t) }'), /light\(…\) : color invalide : .*une couleur/);
  assert.throws(() => parseDSL('studio { light(fill, intensity: linear(#000000, #ffffff)) }'), /light\(…\) : intensity invalide : .*un nombre/);
});

test('49.4d The old LIGHT:: lines: still read, in the unit of studio(…), written as studio { light(…) }', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nLIGHT::key_intensity = 4.8\nLIGHT::key_color = #ff0000\nLIGHT::fill_intensity = 1.1 + t\nLIGHT::fill_elevation = 30');
  assert.deepEqual(program.lights.key, { intensity: 2, color: '#ff0000' });
  assert.ok(Math.abs(studioAtTime(program, 1).lights.fill.intensity - 2.1 / 1.1) < 1e-6);
  assert.ok(serializeProgramToDSL(program).includes('studio {\n  light(key, intensity: 2, color: #ff0000)\n  light(fill, elevation: 30, intensity: (1.1 + t) / 1.1)\n}'));
  assert.throws(() => parseDSL('LIGHT::key_intensity = 3\nstudio(bright)'), /garder studio\(…\) seul/);
  assert.throws(() => parseDSL('studio(bright)\nBACKGROUND::place = snow'), /garder studio\(…\) seul/);
});

test('49.5 The program at a time: only the time expressions change', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nface(*) { extrude(height: linear(0.1e, 0.5e), scale: 0.8, color: linear(#000000, #ffffff)) }');
  assert.ok(programUsesTime(program));
  assert.ok(!programUsesTime(parseDSL('POLYHEDRA::base = Cube\nface(*) { extrude(height: 0.2e) }')));
  const op = programAtTime(program, 0.5).faceRules[0].ops[0];
  assert.deepEqual(op.height, { expr: 'length', value: 0.3, unit: 'e' });
  assert.equal(op.scale, 0.8);
  assert.equal(op.color, '#808080');
  assert.equal(program.faceRules[0].ops[0].height.expr, 'time'); // the program itself is untouched
});

test('49.6 The engine builds the model at program.time (0 by default)', () => {
  const poly = loadPoly('Cube');
  const program = parseDSL('POLYHEDRA::base = Cube\nface(*) { extrude(height: linear(0.1e, 0.5e)) }');
  const top = (time) => Math.max(...buildPolyhedronMesh(poly, { ...program, time }).vertices.map((v) => v[1]));
  const [low, high] = [top(0), top(1)];
  close(top(undefined), low);
  assert.ok(high > low);
  close(top(0.5) - low, (high - low) / 2); // linear: halfway at t = 0.5
});

test('49.7 The time of each image; a loop stops one step before the first image again', () => {
  assert.deepEqual([0, 1, 2, 3].map((i) => frameTime(i, 4)), [0, 1 / 3, 2 / 3, 1]);
  assert.deepEqual([0, 1, 2, 3].map((i) => frameTime(i, 4, true)), [0, 0.25, 0.5, 0.75]);
  assert.equal(frameTime(0, 1), 0);
});

const CLI = path.join(ROOT_DIR, 'bin', 'hedra.js');
const hedra = (args, input) => spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT_DIR, input, encoding: 'utf8', timeout: 120_000 });
const GROWING = 'POLYHEDRA::base = Cube\nface(*) { extrude(height: linear(0.1e, 0.5e), color: linear(#e63946, #457b9d)) }\n';

test('49.8 hedra check --time builds the model at that time', () => {
  const volume = (time) => JSON.parse(hedra(['check', '-', '--json', '--time', time], GROWING).stdout).volumeCM3;
  assert.ok(volume('1') > volume('0'));
  const bad = hedra(['check', '-', '--time', '2'], GROWING);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /--time invalide/);
});

test('49.9 hedra build --render x.mp4: one image per frame, in one Blender', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-anim-'));
  try {
    const out = path.join(dir, 'anim.mp4');
    const res = hedra(['build', '-', '--render', out, '--frames', '3', '--width', '64', '--height', '64', '--samples', '1', '--json'], `ANIM::turn = 90\n${GROWING}`);
    if (/introuvable/.test(res.stderr)) {
      t.skip('Blender or ffmpeg is not installed');
      return;
    }
    assert.equal(res.status, 0, res.stderr);
    const report = JSON.parse(res.stdout);
    assert.equal(report.written[0].format, 'mp4');
    assert.equal(report.written[0].frames, 3);
    assert.ok(fs.statSync(out).size > 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('49.10 ANIM::hue turns the colours of the model, not those of its socle and its table', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nANIM::hue = 180\nface(4) { color(#ff0000) }\nsocle(square) { color(#333399) }\ntable { color(#996633) }');
  const half = programAtTime(program, 1);
  const colour = (rule) => rule.ops.find((op) => op.type === 'color').value;
  assert.notEqual(colour(half.faceRules[0]).toLowerCase(), '#ff0000');
  assert.equal(colour(half.socle), '#333399');
  assert.equal(colour(half.table), '#996633');
});
