import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildTableMesh, FADE_START, fadeToTransparent } from '../src/tableMesh.js';
import { castShadows, fitShadow } from '../src/keyShadow.js';

const materials = { oak: { wood: 0.7 }, slab: { marble: 0.6 } };
const table = (material) => buildTableMesh({ color: '#c8995f', material, radius: 10, y: -0.5 }, materials);

/** Area of the mesh, seen from above, positive when its triangles face up. */
function areaFromAbove(mesh) {
  const p = mesh.geometry.getAttribute('position');
  let area = 0;
  for (let i = 0; i < p.count; i += 3) {
    const [ax, az, bx, bz, cx, cz] = [0, 1, 2].flatMap((k) => [p.getX(i + k), p.getZ(i + k)]);
    const a = ((bz - az) * (cx - ax) - (bx - ax) * (cz - az)) / 2;
    assert.ok(a > -1e-5, 'a triangle faces down');
    area += a;
  }
  return area;
}

test('Table: a flat disc facing up, whatever it is made of', () => {
  for (const material of ['matte', 'oak', 'slab']) {
    const mesh = table(material);
    const p = mesh.geometry.getAttribute('position');
    assert.equal(mesh.name, 'Table');
    for (let i = 0; i < p.count; i++) {
      assert.ok(Math.abs(p.getY(i) + 0.5) < 1e-6);
      assert.ok(Math.hypot(p.getX(i), p.getZ(i)) < 10.02);
    }
    assert.ok(Math.abs(areaFromAbove(mesh) / (Math.PI * 100) - 1) < 0.005, material); // no gap, no overlap
  }
});

test('Table: wood is laid in boards, always the same ones, marble in one slab', () => {
  const [oak, again, slab] = [table('oak'), table('oak'), table('slab')].map((m) => m.geometry.getAttribute('uv').array);
  assert.deepEqual(oak, again);
  assert.ok(oak.length > 4 * slab.length);
});

test('Table: transparent at its rim in the photo, from the same distance in Blender', () => {
  const mesh = fadeToTransparent(table('oak'));
  const { data, width } = mesh.material.alphaMap.image;
  const green = (x) => data[4 * ((width / 2) * width + x) + 1];
  assert.equal(green(width / 2), 255);
  assert.equal(green(width - 1), 0);
  assert.equal(mesh.material.alphaMap.channel, 1);
  const script = fs.readFileSync(new URL('../scripts/export_blend.py', import.meta.url), 'utf8');
  assert.equal(Number(script.match(/^TABLE_FADE_START = (.*)$/m)[1]), FADE_START);
});

test('Shadow: the lamp covers the model and its shadow on the table, without moving', () => {
  const lamp = new THREE.DirectionalLight();
  for (const [at, radius] of [[[4, 6, 5], 1], [[4, 6, 5], 12], [[8, 1.2, 0], 1]]) {
    lamp.position.set(...at);
    fitShadow(lamp, { centre: [0.2, radius, 0], radius }, 0);
    assert.equal(lamp.castShadow, true);
    assert.deepEqual(lamp.position.toArray(), at);
    lamp.updateMatrixWorld();
    lamp.shadow.updateMatrices(lamp);
    const ray = lamp.position.clone().normalize();
    for (const corner of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]) {
      const top = new THREE.Vector3(...corner).multiplyScalar(radius).add(new THREE.Vector3(0.2, radius, 0));
      const fallen = top.clone().addScaledVector(ray, -top.y / ray.y);
      for (const point of [top, fallen]) {
        const c = point.clone().applyMatrix4(lamp.shadow.camera.matrixWorldInverse).applyMatrix4(lamp.shadow.camera.projectionMatrix);
        assert.ok(Math.max(Math.abs(c.x), Math.abs(c.y), Math.abs(c.z)) <= 1.0001, `${at} ${radius} ${corner} ${c.toArray()}`);
      }
    }
  }
});

test('Shadow: none without a support, nor from a lamp below', () => {
  const lamp = new THREE.DirectionalLight();
  lamp.position.set(4, 6, 5);
  fitShadow(lamp, null, 0);
  assert.equal(lamp.castShadow, false);
  lamp.position.set(4, -1, 5);
  fitShadow(lamp, { centre: [0, 1, 0], radius: 1 }, 0);
  assert.equal(lamp.castShadow, false);
});

test('Shadow: glass lets light through, the overlays do not count', () => {
  const group = new THREE.Group();
  const add = (material, userData = {}) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    Object.assign(mesh.userData, userData);
    group.add(mesh);
    return mesh;
  };
  const solid = add(new THREE.MeshStandardMaterial());
  const glass = add(new THREE.MeshPhysicalMaterial({ transmission: 1 }));
  const wires = add(new THREE.MeshBasicMaterial(), { isWireOverlay: true });
  castShadows(group);
  assert.deepEqual([solid.castShadow, solid.receiveShadow, Boolean(solid.customDepthMaterial)], [true, true, false]);
  assert.deepEqual([glass.castShadow, glass.receiveShadow, Boolean(glass.customDepthMaterial)], [true, false, true]);
  assert.equal(wires.castShadow, false);
});
