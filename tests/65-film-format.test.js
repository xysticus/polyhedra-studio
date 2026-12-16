import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { filmSize, fovForAspect, writeFilmLine } from '../src/filmFormat.js';

const CUBE = 'POLYHEDRA::base = Cube\n';

test('65.1 FILM::format and FILM::size are read, written back, and refused when they make no sense', () => {
  const program = parseDSL(`${CUBE}FILM::format = wide\nFILM::size = 1080\nface(4) { color(#e63946) }`);
  assert.deepEqual(program.film, { format: 'wide', size: 1080 });
  assert.equal(program.faceRules.length, 1);
  const code = serializeProgramToDSL(program);
  assert.match(code, /^FILM::format = wide$/m);
  assert.match(code, /^FILM::size = 1080$/m);
  assert.doesNotMatch(serializeProgramToDSL(parseDSL(CUBE)), /FILM/);
  assert.throws(() => parseDSL(`${CUBE}FILM::format = toString`), /FILM::format/);
  assert.throws(() => parseDSL(`${CUBE}FILM::size = 20`), /FILM::size/);
  assert.throws(() => parseDSL(`${CUBE}FILM::size = big`), /FILM::size/);
});

test('65.2 The size is that of the smaller side, in even numbers', () => {
  assert.deepEqual(filmSize({}), [720, 720]);
  assert.deepEqual(filmSize({ format: 'wide' }), [1280, 720]);
  assert.deepEqual(filmSize({ format: 'tall', size: 1080 }), [1080, 1920]);
  for (const n of filmSize({ format: 'wide', size: 501 })) assert.equal(n % 2, 0);
});

test('65.3 A tall picture opens wider, to show as much from side to side as a square one', () => {
  assert.equal(fovForAspect(42, 1), 42);
  assert.equal(fovForAspect(42, 16 / 9), 42);
  const tan = (deg) => Math.tan((deg * Math.PI) / 360);
  assert.ok(Math.abs(tan(fovForAspect(42, 9 / 16)) * (9 / 16) - tan(42)) < 1e-12);
});

test('65.4 A FILM:: line is added, changed and taken away, the rest of the code untouched', () => {
  const code = `# my cube\n${CUBE}\nface(4) { # red\n  color(#e63946)\n}`;
  const wide = writeFilmLine(code, 'format', 'wide');
  assert.equal(wide, code.replace('Cube\n', 'Cube\nFILM::format = wide\n'));
  assert.equal(writeFilmLine(`${wide} # end`, 'format', 'tall'), `${wide} # end`.replace('= wide', '= tall'));
  assert.equal(writeFilmLine(wide, 'format', undefined), code);
  assert.equal(writeFilmLine(code, 'size', undefined), code);
});
