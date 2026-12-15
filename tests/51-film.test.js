import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { adjustColor } from '../src/colorAdjust.js';
import { turnAt } from '../src/timeExpr.js';
import { animate, isFlatModel } from '../src/standardFilm.js';
import { filmPlan } from '../src/film.js';
import { construitMP4 } from '../src/mp4.js';
import { loadPoly } from './helpers.js';

const preset = (id) => parseDSL(PRESETS.find((p) => p.id === id).code);

const GROWING = `POLYHEDRA::base = Cube
MATERIAL::bois = roughness: 0.5, wood: 0.7
face(4) {
  material(bois)
  color(#e05d44)
  extrude(height: 0.2, scale: 0.7, bevel: 0.02, twist: 30)
}
edges(4, 4) {
  prism(sides: 6, radius: 0.03, color: #38bdf8)
}`;

test('51.1 The standard film ends on the model exactly', () => {
  const program = parseDSL(GROWING);
  assert.equal(animate(program).at(1), program);
});

test('51.2 At the start: the bare polyhedron, colours half a turn away, no texture yet', () => {
  const program = parseDSL(GROWING);
  const start = animate(program).at(0);
  const extrude = start.faceRules[0].ops.find((op) => op.type === 'extrude');
  assert.ok(Math.abs(extrude.height - 0.2 * 0.02) < 1e-12, 'lengths start at 2 %');
  assert.equal(extrude.scale, 1, 'scales start at 1');
  assert.equal(extrude.bevel, 0, 'bevels start at 0');
  assert.equal(extrude.twist, 0, 'twists start at 0');
  const color = start.faceRules[0].ops.find((op) => op.type === 'color');
  assert.equal(color.value, adjustColor('#e05d44', { hue: -180 }));
  assert.equal(start.materials.bois.wood, 0, 'textures start at 0');
  assert.equal(start.materials.bois.roughness, 0.8, 'the polish comes later');
});

test('51.3 Faces first, then edges: at t = 0.3 the faces have grown more than the edges', () => {
  const at = animate(parseDSL(GROWING)).at(0.3);
  const face = at.faceRules[0].ops.find((op) => op.type === 'extrude').height / 0.2;
  const edge = at.edgeRules[0].ops.find((op) => op.type === 'prism').radius / 0.03;
  assert.ok(face > edge, `faces ${face} > edges ${edge}`);
});

test('51.4 A flat model is told from a model with relief', () => {
  assert.equal(isFlatModel(preset('stone_pink_marble')), true, 'a stone: colour and material only');
  assert.equal(isFlatModel(parseDSL(GROWING)), false, 'an extrusion');
  assert.equal(isFlatModel(parseDSL('POLYHEDRA::base = Cube\nface(*) { color(#888888) }\nedges(*) { tube(radius: 0.01) }')), false,
    'thin tubes on the edges are relief');
  assert.equal(isFlatModel(parseDSL('POLYHEDRA::base = Cube\nface(*) { color(#888888) extrude(height: 0.01) }')), true,
    'a barely raised face');
});

test('51.5 A flat model assembles: a detached prism after the colour and material, closed by t = 0.6', () => {
  const film = animate(preset('stone_pink_marble'));
  const ops = film.at(0).faceRules[0].ops;
  const prism = ops.findIndex((op) => op.type === 'extrude');
  assert.ok(prism > 0, 'a prism');
  assert.deepEqual(ops.slice(0, prism).map((op) => op.type).sort(), ['color', 'material'], 'it carries the colour and the material');
  assert.ok(ops[prism].height > 0.1 && ops[prism].outset > 0.1, 'detached and thick');
  const mid = film.at(0.3).faceRules[0].ops.find((op) => op.type === 'extrude');
  assert.ok(mid.height < ops[prism].height && mid.height > 0, 'closing in');
  assert.equal(film.at(0.6).faceRules[0].ops.find((op) => op.type === 'extrude').height, 0, 'closed: grown down to nothing');
  const hidden = animate(parseDSL('POLYHEDRA::base = Cube\nface(*) { color(#888888) hide() }')).at(0);
  assert.equal(hidden.faceRules[0].ops.some((op) => op.type === 'extrude'), false, 'a hidden face stays hidden');
});

test('51.6 Every image of a standard film builds', () => {
  for (const program of [parseDSL(GROWING), preset('stone_pink_marble'), preset('scene_scorpionfish')]) {
    const base = loadPoly(program.base);
    const film = animate(program);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const mesh = buildPolyhedronMesh(base, film.at(t));
      assert.ok(mesh.faces.length + mesh.solids.length > 0, `${program.base} at t = ${t}`);
    }
  }
});

test('51.7 The plan: the model\'s own animation, else the standard film with its quarter turn', () => {
  const own = filmPlan(parseDSL('POLYHEDRA::base = Cube\nANIM::frames = 48\nANIM::fps = 12\nface(4) { extrude(height: ease_in_out(0, 0.2)) }'));
  assert.equal(own.own, true);
  assert.equal(own.frames, 48);
  assert.equal(own.fps, 12);
  assert.equal(own.at(0.5).time, 0.5, 'the program is built at its time');
  const standard = filmPlan(parseDSL(GROWING));
  assert.equal(standard.own, false);
  assert.equal(standard.frames, 96);
  assert.equal(standard.fps, 24);
  assert.equal(turnAt(standard.turn, 0), -90);
  assert.equal(turnAt(standard.turn, 1), 0);
});

/** The boxes of an MP4: [{ type, start, size }] from offset `from` to `to`. */
function boxes(bytes, from = 0, to = bytes.length) {
  const out = [];
  for (let i = from; i < to;) {
    const size = (bytes[i] << 24 | bytes[i + 1] << 16 | bytes[i + 2] << 8 | bytes[i + 3]) >>> 0;
    out.push({ type: String.fromCharCode(...bytes.subarray(i + 4, i + 8)), start: i, size });
    i += size;
  }
  return out;
}

test('51.8 The MP4 wrapper: ftyp, moov before mdat, every sample in mdat, the duration as given', async () => {
  const samples = [
    { octets: Uint8Array.from([0, 0, 0, 2, 0x65, 1]), cle: true, duree: 42 },
    { octets: Uint8Array.from([0, 0, 0, 3, 0x41, 2, 3]), cle: false, duree: 41 },
    { octets: Uint8Array.from([0, 0, 0, 1, 0x41]), cle: false, duree: 1042 },
  ];
  const avcC = Uint8Array.from([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 0, 1, 0, 0]);
  const blob = construitMP4({ largeur: 720, hauteur: 720, niveau: 0, codec: 'h264', avcC, echantillons: samples,
    mentions: { titre: 'Cube' } });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const top = boxes(bytes);
  assert.deepEqual(top.map((b) => b.type), ['ftyp', 'moov', 'mdat']);
  assert.equal(top.at(-1).start + top.at(-1).size, bytes.length);
  assert.equal(top[2].size - 8, samples.reduce((s, x) => s + x.octets.length, 0));
  const mvhd = boxes(bytes, top[1].start + 8, top[1].start + top[1].size).find((b) => b.type === 'mvhd');
  const at = mvhd.start + 8 + 4 + 8; // version and flags, creation and modification times
  const scale = (bytes[at] << 24 | bytes[at + 1] << 16 | bytes[at + 2] << 8 | bytes[at + 3]) >>> 0;
  const duration = (bytes[at + 4] << 24 | bytes[at + 5] << 16 | bytes[at + 6] << 8 | bytes[at + 7]) >>> 0;
  assert.equal(duration / scale, 1.125, 'the last image held a second');
});
