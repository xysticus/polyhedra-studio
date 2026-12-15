import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustColor, hsbToRgb, rgbToHsb } from '../src/colorAdjust.js';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { loadPoly } from './helpers.js';

/** Lightness L* (CIELAB) of a #rrggbb colour, from 0 to 100. chroma keeps the OKLab one: L* follows it to a few points. */
function lightness(hex) {
  const lin = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
}

test('50.1 HSB there and back, without loss', () => {
  for (let i = 0; i < 4096; i++) {
    const rgb = [(i * 37) % 256, (i * 101) % 256, (i * 13) % 256].map((c) => c / 255);
    const back = hsbToRgb(rgbToHsb(rgb));
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(back[k] - rgb[k]) < 1e-9);
  }
});

test('50.2 The rules of CFDG: hue, sat, bright', () => {
  assert.equal(adjustColor('#cccccc', { bright: -0.5 }), '#666666'); // 0.8 → 0.4
  assert.equal(adjustColor('#cccccc', { bright: 0.5 }), '#e6e6e6'); // 0.8 → 0.9
  assert.equal(adjustColor('#ff0000', { hue: 120 }), '#00ff00');
  assert.equal(adjustColor('#ff0000', { hue: -360 }), '#ff0000');
  assert.equal(adjustColor('#2f6bd6', { sat: -1 }), '#d6d6d6'); // HSB grey keeps the brightness: lighter
  assert.equal(adjustColor('#2f6bd6', { bright: -1 }), '#000000');
  assert.equal(adjustColor('#808080', { hue: 90 }), '#808080'); // a grey has no hue
  assert.equal(adjustColor('#2f6bd6', {}), '#2f6bd6');
  assert.equal(adjustColor('red', { hue: 30 }), 'red'); // not a hex colour: given back
});

test('50.3 chroma: the grey of the same lightness, the hue kept on the way', () => {
  for (const hex of ['#2f6bd6', '#d2304f', '#f2a922', '#1e9e63']) {
    const grey = adjustColor(hex, { chroma: -1 });
    // sat: -1 gives a much lighter grey (67 % for this blue, against 16 %): chroma does not
    if (hex === '#2f6bd6') assert.ok(lightness(adjustColor(hex, { sat: -1 })) - lightness(hex) > 30);
    assert.equal(grey.slice(1, 3), grey.slice(3, 5), grey);
    assert.ok(Math.abs(lightness(grey) - lightness(hex)) < 4, `${hex} → ${grey}`);
    const half = adjustColor(hex, { chroma: -0.5 });
    assert.ok(Math.abs(lightness(half) - lightness(hex)) < 4, `${hex} → ${half}`);
  }
});

test('50.4 In the language: color(#hex, hue: …), color(bright: …) on the current colour, written back', () => {
  const src = 'POLYHEDRA::base = Cube\nface(*) {\n  color(#cccccc)\n  color(bright: -0.5)\n  extrude(height: 0.2e)\n}\n';
  const program = parseDSL(src);
  assert.deepEqual(program.faceRules[0].ops[1], { type: 'color', bright: -0.5 });
  assert.ok(serializeProgramToDSL(program).includes('color(bright: -0.5)'));
  const mesh = buildPolyhedronMesh(loadPoly('Cube'), program);
  assert.ok(mesh.faces.some((f) => f.color === '#666666'));
  const turned = parseDSL('POLYHEDRA::base = Cube\nface(*) { color(#ff0000, hue: 120) }');
  assert.ok(buildPolyhedronMesh(loadPoly('Cube'), turned).faces.every((f) => f.color === '#00ff00'));
  assert.equal(parseDSL('face(*) { color(#ff0000, sat: -3) }').faceRules[0].ops[0].sat, -1);
});

test('50.5 With t: the hue comes round the wheel to the colour', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nface(*) { color(#ff0000, hue: linear(-120, 0)) }');
  const colour = (time) => buildPolyhedronMesh(loadPoly('Cube'), { ...program, time }).faces[0].color;
  assert.equal(colour(0), '#0000ff');
  assert.equal(colour(1), '#ff0000');
});
