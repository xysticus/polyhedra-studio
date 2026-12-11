import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as THREE from 'three';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { createThreeMaterial, encodeInlineMaterial } from '../src/materials.js';
import { paintColor, withSurfaceUVs } from '../src/surfaceTextures.js';

const make = (props) => createThreeMaterial('#9e2b25', encodeInlineMaterial('matte', props));

test('33.1 grain, chips, rust and textureScale are read, clamped and written back', () => {
  const p = parseDSL('POLYHEDRA::base = Cube\nMATERIAL::m = chips: 3, rust: 0.6\nface(*) { material(m, grain: 0.5, textureScale: 0.01) }');
  assert.deepEqual(p.materials.m, { chips: 1, rust: 0.6 });
  const op = p.faceRules[0].ops[0];
  assert.equal(op.grain, 0.5);
  assert.equal(op.textureScale, 0.2);
  const again = parseDSL(serializeProgramToDSL(p));
  assert.deepEqual(again.materials, p.materials);
  assert.equal(again.faceRules[0].ops[0].grain, 0.5);
});

test('33.2 a material has no texture unless asked', () => {
  const mat = make({});
  assert.equal(mat.map, null);
  const geom = new THREE.BoxGeometry();
  assert.equal(withSurfaceUVs(geom, mat), geom);
});

test('33.3 the grain keeps the colour of the material; chips put it in the image', () => {
  const grain = make({ grain: 0.5 });
  assert.equal(grain.color.getHexString(), '9e2b25');
  assert.ok(grain.normalMap && grain.map && !grain.roughnessMap);
  const chips = make({ chips: 0.2, rust: 0 });
  assert.equal(chips.color.getHexString(), 'ffffff');
  assert.equal(paintColor(chips).getHexString(), '9e2b25');
  // a fifth of the surface is bare metal
  const { data } = chips.roughnessMap.image;
  let metal = 0;
  for (let i = 2; i < data.length; i += 4) metal += data[i] / 255;
  assert.ok(Math.abs(metal / (data.length / 4) - 0.2) < 0.02);
  assert.equal(make({ chips: 0.2, rust: 0 }).map, chips.map); // same image
});

test('33.4 the images repeat seamlessly', () => {
  const { data, width: n } = make({ chips: 0.3, grain: 0.5 }).normalMap.image;
  const jump = (x1, x2) => {
    let s = 0;
    for (let y = 0; y < n; y++) s += Math.abs(data[(y * n + x1) * 4] - data[(y * n + x2) * 4]);
    return s / n;
  };
  const inside = Array.from({ length: 50 }, (_, k) => jump(20 * k, 20 * k + 1)).sort((a, b) => a - b);
  assert.ok(jump(n - 1, 0) <= inside.at(-1) * 1.1, `${jump(n - 1, 0)} > ${inside.at(-1)}`);
});

test('33.5 the image is neither mirrored nor crushed on any triangle', () => {
  const mat = make({ grain: 0.5 });
  const geom = withSurfaceUVs(new THREE.SphereGeometry(1, 24, 16), mat);
  const uv = geom.getAttribute('uv'), pos = geom.getAttribute('position');
  const p = [0, 1, 2].map(() => new THREE.Vector3());
  for (let i = 0; i < pos.count; i += 3) {
    p.forEach((v, k) => v.fromBufferAttribute(pos, i + k));
    const area = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).length();
    if (area < 1e-6) continue;
    const flat = (uv.getX(i + 1) - uv.getX(i)) * (uv.getY(i + 2) - uv.getY(i)) - (uv.getY(i + 1) - uv.getY(i)) * (uv.getX(i + 2) - uv.getX(i));
    assert.ok(-flat > 0.8 * area && -flat <= 1.001 * area, `${flat} / ${area}`); // v goes down the image
  }
});

test('33.6 the .glb carries the images, and where they go', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-tex-'));
  const src = path.join(dir, 'a.hedra'), out = path.join(dir, 'a.glb');
  fs.writeFileSync(src, 'POLYHEDRA::base = Cube\nMATERIAL::m = chips: 0.2\nface(*) { color(#9e2b25) material(m) }');
  execFileSync(process.execPath, [path.resolve('bin/hedra.js'), 'build', src, '-o', out]);
  const glb = fs.readFileSync(out);
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
  const bin = glb.subarray(28 + glb.readUInt32LE(12));
  assert.equal(json.images.length, 3);
  for (const im of json.images) {
    const at = json.bufferViews[im.bufferView].byteOffset || 0;
    assert.equal(bin.subarray(at + 1, at + 4).toString(), 'PNG');
  }
  const [m] = json.materials;
  assert.ok(m.normalTexture && m.pbrMetallicRoughness.baseColorTexture && m.pbrMetallicRoughness.metallicRoughnessTexture);
  for (const mesh of json.meshes) assert.ok('TEXCOORD_0' in mesh.primitives[0].attributes);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('33.7 wood darkens the colour, and aged wood has holes; aged does nothing without wood', () => {
  const darkest = (props) => make(props).map.image.data.filter((_, i) => i % 4 === 0).reduce((a, b) => Math.min(a, b));
  assert.equal(make({ wood: 0.7 }).color.getHexString(), '9e2b25');
  assert.ok(darkest({ wood: 0.7 }) > 100);
  assert.ok(darkest({ wood: 0.7, aged: 0.5 }) < 60);
  assert.equal(make({ aged: 1 }).map, null);
});

test('33.8 textureAngle turns the image', () => {
  const uvs = (a) => withSurfaceUVs(new THREE.PlaneGeometry(1, 1), make({ wood: 1, textureAngle: a })).getAttribute('uv');
  const step = (uv) => [uv.getX(1) - uv.getX(0), uv.getY(1) - uv.getY(0)];
  const [a, b] = [step(uvs(0)), step(uvs(90))];
  assert.ok(Math.abs(a[0] * b[0] + a[1] * b[1]) < 1e-6);
});
