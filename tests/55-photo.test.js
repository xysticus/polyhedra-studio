import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { panelOfLamp, photoScene, photoSize, requireGraphicsCard } from '../src/photoRender.js';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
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

test('55.4 The photo works on copies of the geometries, and keeps the colour of glass', () => {
  const geometry = new THREE.BoxGeometry();
  const glass = new THREE.MeshPhysicalMaterial({ color: '#38bdf8', transmission: 0.9 });
  const scene = photoScene({
    getExportGroup: () => new THREE.Group().add(new THREE.Mesh(geometry, glass)),
    modelExtent: () => ({ centre: [0, 0, 0], radius: 1 }),
    keyLight: new THREE.DirectionalLight('#ffffff', 1.6),
    fillLight: new THREE.DirectionalLight('#ffffff', 0),
    hemiLight: new THREE.HemisphereLight('#e0f2fe', '#1e293b', 0.85),
    scene: { environmentIntensity: 0.42 },
    theme: 'dark',
  });
  let mesh = null;
  let lamps = 0;
  scene.traverse((obj) => {
    if (obj.isMesh) mesh = obj;
    if (obj.isRectAreaLight) lamps++;
  });
  assert.notEqual(mesh.geometry, geometry);
  assert.equal(mesh.geometry.getAttribute('position').count, geometry.getAttribute('position').count);
  assert.equal(mesh.material.color.getHexString(), '38bdf8');
  assert.equal(lamps, 1); // the lamp that is off is left out
  assert.equal(scene.background, null);
});

test('55.5 Without WebGPU, without a card or on the processor, the photo says why', async () => {
  const gpu = (info) => ({ requestAdapter: async () => info && { info } });
  await assert.rejects(requireGraphicsCard(null), /WebGPU/);
  await assert.rejects(requireGraphicsCard(gpu(null)), /WebGPU/);
  await assert.rejects(requireGraphicsCard(gpu({ vendor: 'google', architecture: 'swiftshader' })));
  await assert.rejects(requireGraphicsCard(gpu({ vendor: 'amd', isFallbackAdapter: true })));
  await requireGraphicsCard(gpu({ vendor: 'amd', architecture: 'rdna-4' }));
});

test('55.6 PHOTO::samples is read, written back, and refused when it makes no sense', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nPHOTO::samples = 200');
  assert.equal(program.photo.samples, 200);
  assert.match(serializeProgramToDSL(program), /^PHOTO::samples = 200$/m);
  assert.doesNotMatch(serializeProgramToDSL(parseDSL('POLYHEDRA::base = Cube')), /PHOTO/);
  assert.throws(() => parseDSL('POLYHEDRA::base = Cube\nPHOTO::samples = 0'), /PHOTO::samples/);
  assert.throws(() => parseDSL('POLYHEDRA::base = Cube\nPHOTO::samples = lots'), /PHOTO::samples/);
  assert.throws(() => parseDSL('POLYHEDRA::base = Cube\nPHOTO::size = 3'), /PHOTO::size/);
});

test('55.7 FILM::samples, for the film in photo quality, is apart from PHOTO::samples', () => {
  const program = parseDSL('POLYHEDRA::base = Cube\nFILM::samples = 48');
  assert.equal(program.film.samples, 48);
  assert.equal(program.photo.samples, undefined);
  assert.match(serializeProgramToDSL(program), /^FILM::samples = 48$/m);
  assert.throws(() => parseDSL('POLYHEDRA::base = Cube\nFILM::samples = 0'), /FILM::samples/);
  assert.throws(() => parseDSL('POLYHEDRA::base = Cube\nFILM::color = 720'), /FILM::color/);
});
