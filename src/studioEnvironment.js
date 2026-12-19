/**
 * The studio that metals and glass reflect in the 3D view. It copies the reflection world of the Blender render
 * (scripts/export_blend.py): a dark floor, a bright cream horizon band and a bluish sky, plus three softboxes, bright
 * panels that only show in reflections. A change here belongs there too, so that metals match; glass need not look the same.
 */

import * as THREE from 'three';
import { BOX_DEFAULTS, buildBoxGeometry } from './studioBox.js';
import { VIEW_LAMPS } from './studio.js';

/** Blender's colour ramp over the height of the view direction (0 = horizon and below, 1 = straight up). */
const RAMP = [
  [0.0, [0.10, 0.12, 0.16]],
  [0.52, [0.95, 0.92, 0.86]],
  [0.85, [0.52, 0.62, 0.78]],
];

/** Strength of that gradient, by theme, as in Blender. */
const GRADIENT_STRENGTH = { dark: 0.85, light: 1.1 };

/** Where the key light stands when the code says nothing (three.js axes, in model radii). */
export const DEFAULT_KEY_POSITION = VIEW_LAMPS.key.position;

function rampColor(t) {
  if (t <= RAMP[0][0]) return RAMP[0][1];
  for (let i = 1; i < RAMP.length; i++) {
    const [p1, c1] = RAMP[i];
    if (t <= p1) {
      const [p0, c0] = RAMP[i - 1];
      const f = (t - p0) / (p1 - p0);
      return c0.map((v, k) => v + (c1[k] - v) * f);
    }
  }
  return RAMP[RAMP.length - 1][1];
}

function sphericalToThree(azDeg, elDeg, dist) {
  const az = (azDeg * Math.PI) / 180;
  const el = (elDeg * Math.PI) / 180;
  return [dist * Math.cos(el) * Math.sin(az), dist * Math.sin(el), dist * Math.cos(el) * Math.cos(az)];
}

function softbox(position, width, height, strength, color = [1, 1, 1]) {
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color[0] * strength, color[1] * strength, color[2] * strength),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  panel.position.set(...position);
  panel.lookAt(0, 0, 0);
  return panel;
}

/** The scene to bake: a gradient sphere around the origin and the three softboxes of the Blender render. */
export function buildStudioScene({ theme = 'dark', keyPosition = DEFAULT_KEY_POSITION, box = null } = {}) {
  const scene = new THREE.Scene();
  const strength = GRADIENT_STRENGTH[theme] ?? GRADIENT_STRENGTH.dark;

  const sky = new THREE.SphereGeometry(50, 64, 32);
  const pos = sky.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = rampColor(pos.getY(i) / 50);
    colors.set(c.map((v) => v * strength), i * 3);
  }
  sky.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false })));

  scene.add(softbox(keyPosition, 5.0, 3.5, 6.0, [1.0, 0.97, 0.92]));
  scene.add(softbox(sphericalToThree(150, 25, 6), 1.2, 6.0, 9.0));
  scene.add(softbox([0, 7, 0.5], 6.0, 6.0, 3.0, [0.85, 0.92, 1.0]));
  if (box) scene.add(bakedBox(box));
  return scene;
}

/**
 * The box of the studio, as metals see it ({ …box(…), floorY, rise, turn }, in radii of the model, the model at the
 * centre): its colour, dimmed as a lit matte surface looks, without its fade.
 */
function bakedBox(box) {
  const geometry = buildBoxGeometry({ ...BOX_DEFAULTS, ...box });
  const colour = new THREE.Color(box.color ?? '#808080').multiplyScalar(0.5);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide, toneMapped: false }));
  mesh.position.y = box.floorY ?? -1.25;
  mesh.rotation.y = ((box.turn ?? 0) * Math.PI) / 180;
  return mesh;
}

// one generator per renderer: a new one would compile its shaders again for each bake
const generators = new WeakMap();

/** Bakes the studio for PBR materials (scene.environment, material.envMap). */
export function createStudioEnvironment(renderer, options = {}) {
  if (!generators.has(renderer)) generators.set(renderer, new THREE.PMREMGenerator(renderer));
  const pmrem = generators.get(renderer);
  const scene = buildStudioScene(options);
  const target = pmrem.fromScene(scene, 0.02);
  const { texture } = target;
  // the memory belongs to the render target: a lamp that moves bakes the studio again for each image
  texture.addEventListener('dispose', () => target.dispose());
  scene.traverse((obj) => {
    if (obj.isMesh) {
      obj.geometry.dispose();
      obj.material.dispose();
    }
  });
  return texture;
}

/**
 * The same studio as a panorama (equirectangular, linear colours), for the photo render (photoRender.js), which traces
 * rays to it: RGBA floats, row 0 at the bottom. `intensity` dims it as scene.environmentIntensity does; `ambient`
 * ({ sky, ground }, linear [r, g, b]) adds the light of the hemisphere lamp, which a path tracer has no lamp for.
 */
export function studioPanorama({ theme = 'dark', keyPosition = DEFAULT_KEY_POSITION, intensity = 1, ambient = null, width = 1024 } = {}) {
  const height = width / 2;
  const strength = GRADIENT_STRENGTH[theme] ?? GRADIENT_STRENGTH.dark;
  const scene = buildStudioScene({ theme, keyPosition });
  const panels = [];
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.geometry.type === 'PlaneGeometry') {
      obj.updateMatrixWorld(true);
      const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      obj.matrixWorld.extractBasis(x, y, z);
      const { width: w, height: h } = obj.geometry.parameters;
      panels.push({ x, y, z, depth: obj.position.dot(z), distance: obj.position.length(), w: w / 2, h: h / 2, color: obj.material.color });
    }
    obj.geometry.dispose();
    obj.material.dispose();
  });
  panels.sort((a, b) => b.distance - a.distance); // the nearest last, over the others

  const data = new Float32Array(width * height * 4);
  const d = new THREE.Vector3();
  for (let j = 0; j < height; j++) {
    const lat = ((j + 0.5) / height - 0.5) * Math.PI;
    const up = Math.sin(lat);
    const base = rampColor(up).map((v) => v * strength);
    const extra = ambient ? (up > 0 ? ambient.sky : ambient.ground) : [0, 0, 0];
    for (let i = 0; i < width; i++) {
      const lon = ((i + 0.5) / width - 0.5) * 2 * Math.PI;
      d.set(Math.cos(lat) * Math.cos(lon), up, Math.cos(lat) * Math.sin(lon));
      let c = base;
      for (const p of panels) {
        // the panel faces the origin: the ray from the origin meets its plane at k > 0
        const k = p.depth / d.dot(p.z);
        if (k > 0 && Math.abs(k * d.dot(p.x)) <= p.w && Math.abs(k * d.dot(p.y)) <= p.h) c = p.color.toArray();
      }
      const o = (j * width + i) * 4;
      for (let k = 0; k < 3; k++) data[o + k] = c[k] * intensity + extra[k];
      data[o + 3] = 1;
    }
  }
  return { data, width, height };
}

/**
 * How much of the studio a material reflects. A metal is nothing but its reflection; a plastic mostly shows its own
 * colour, lit by the lamps, and too much studio would wash it out.
 */
export const ENV_INTENSITY_BASE = 0.42;
export const ENV_INTENSITY_METAL = 0.7;

export function envIntensityFor(metalness) {
  const m = Math.max(0, Math.min(1, Number(metalness) || 0));
  return ENV_INTENSITY_BASE + (ENV_INTENSITY_METAL - ENV_INTENSITY_BASE) * m;
}
