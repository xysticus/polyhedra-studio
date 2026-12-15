import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PhysicalPathTracingMaterial } from 'three-gpu-pathtracer';
import { keepBackgroundInGlass, panelOfLamp, photoSize, tintGlassAsBlender } from '../src/photoRender.js';
import { DEFAULT_KEY_POSITION, studioPanorama } from '../src/studioEnvironment.js';

/** The colour of a panorama in a direction, read as the path tracer reads it. */
function look({ data, width, height }, [x, y, z]) {
  const d = new THREE.Vector3(x, y, z).normalize();
  const i = Math.min(width - 1, Math.floor((Math.atan2(d.z, d.x) / (2 * Math.PI) + 0.5) * width));
  const j = Math.min(height - 1, Math.floor((Math.asin(d.y) / Math.PI + 0.5) * height));
  return [...data.slice((j * width + i) * 4, (j * width + i) * 4 + 3)];
}
const near = (got, expected, eps = 1e-5) => got.forEach((v, k) => assert.ok(Math.abs(v - expected[k]) < eps, `${got} / ${expected}`));

test('55.1 The studio as a panorama: the softboxes where the lamps are, the dark floor, dimmed and with its ambient light', () => {
  const studio = studioPanorama({ width: 512 });
  assert.equal(studio.data.length, 512 * 256 * 4);
  near(look(studio, DEFAULT_KEY_POSITION), [6, 5.82, 5.52]);
  near(look(studio, [0, 7, 0.5]), [2.55, 2.76, 3]);
  near(look(studio, [-1, -2, 1]), [0.085, 0.102, 0.136]);
  // the softbox of the key light follows it
  near(look(studioPanorama({ width: 512, keyPosition: [-6, 3, -2] }), [-6, 3, -2]), [6, 5.82, 5.52]);
  const night = studioPanorama({ width: 512, intensity: 0.5, ambient: { sky: [1, 0, 0], ground: [0, 0, 1] } });
  near(look(night, DEFAULT_KEY_POSITION), [4, 2.91, 2.76]);
  near(look(night, [-1, -2, 1]), [0.0425, 0.051, 1.068]);
});

test('55.2 A lamp as a panel: it faces the model and lights it as much, whatever the size of the model', () => {
  const lamp = new THREE.DirectionalLight('#ff8800', 1.6);
  lamp.position.set(4, 6, 5);
  for (const radius of [1, 2.5]) {
    const centre = new THREE.Vector3(0, 1, 0);
    const panel = panelOfLamp(lamp, centre, radius, 2.8);
    const to = panel.position.clone().sub(centre);
    const shines = new THREE.Vector3(0, 0, -1).applyQuaternion(panel.quaternion);
    assert.ok(to.clone().normalize().distanceTo(lamp.position.clone().normalize()) < 1e-6);
    assert.ok(shines.distanceTo(to.clone().normalize().negate()) < 1e-6);
    assert.ok(Math.abs((panel.intensity * panel.width * panel.height) / to.lengthSq() - 1.6) < 1e-6);
    assert.ok(panel.color.equals(lamp.color));
  }
});

test('55.3 The photo has the proportions of the view, in even pixels', () => {
  assert.deepEqual(photoSize(1), [1280, 1280]);
  assert.deepEqual(photoSize(2), [1280, 640]);
  assert.deepEqual(photoSize(0.545), [698, 1280]);
});

test('55.4 Glass: tinted as Blender does, and the shader of the installed path tracer still takes our two changes', () => {
  const glass = tintGlassAsBlender(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.25, 0.04, 1), transmission: 0.9 }));
  near(glass.color.toArray(), [0.5, 0.2, 1]);
  const paint = tintGlassAsBlender(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.25, 0.04, 1) }));
  near(paint.color.toArray(), [0.25, 0.04, 1]);
  const code = keepBackgroundInGlass(new PhysicalPathTracingMaterial().fragmentShader);
  assert.match(code, /isBelowSurface && surf\.frontFace/);
  assert.match(code, /state\.firstRay \? backgroundAlpha : 1\.0/);
  assert.throws(() => keepBackgroundInGlass('void main() {}'), /unknown shader/);
});
