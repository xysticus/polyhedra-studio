/**
 * The shadow of the model under the main lamp, in the view: only for a model that rests on a socle or a table. Glass
 * lets half of the light through. The photo and the Blender render trace their own shadows.
 */
import * as THREE from 'three';

const MAP_SIZE = 2048;
const BLUR = 3.5; // in pixels of the map, over about 900 for the width of the model

/** What glass writes in the shadow map: one point out of two. */
const glassDepth = new THREE.MeshDepthMaterial();
glassDepth.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', `void main() {
    if (mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) > 0.5) discard;`);
};

const isGlass = (mat) => mat.transmission > 0 || mat.transparent;

/** The meshes of a group throw a shadow and take one; the overlays (wires, points) do neither. */
export function castShadows(group) {
  group.traverse((obj) => {
    if (!obj.isMesh || obj.userData.isWireOverlay || obj.userData.isVertexOverlay) return;
    const glass = isGlass(obj.material);
    obj.castShadow = true;
    obj.receiveShadow = !glass;
    if (glass) obj.customDepthMaterial = glassDepth;
  });
}

/**
 * Fits the shadow of a directional lamp around the model, without moving the lamp. `extent`: { centre, radius } of what
 * throws a shadow, whichever way it is turned around the vertical axis; `floorY`: how far down the shadow falls.
 * No extent, or a lamp from below: no shadow.
 */
export function fitShadow(lamp, extent, floorY, blur = BLUR) {
  const ray = lamp.position.clone().normalize();
  lamp.castShadow = Boolean(extent) && ray.y > 0.02;
  if (!lamp.castShadow) return;
  const [x, y, z] = extent.centre;
  const centre = new THREE.Vector3(0, y, 0);
  const r = (extent.radius + Math.hypot(x, z)) * 1.03;
  const { shadow } = lamp;
  if (shadow.mapSize.x !== MAP_SIZE) shadow.mapSize.set(MAP_SIZE, MAP_SIZE);
  shadow.radius = blur;
  shadow.normalBias = (2 * r * 2.5) / MAP_SIZE;
  shadow.bias = -0.0004;
  // the axes of the shadow camera, which looks from the lamp at the origin
  const { camera } = shadow;
  camera.position.copy(lamp.position);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const c = centre.applyMatrix4(camera.matrixWorldInverse);
  const fall = (y + r - Math.min(floorY, y - r)) / ray.y; // along the ray, down to the floor
  const bounds = { left: c.x - r, right: c.x + r, bottom: c.y - r, top: c.y + r, near: -c.z - r, far: -c.z + r + Math.min(fall, 12 * r) };
  if (Object.entries(bounds).every(([k, v]) => Math.abs(camera[k] - v) < 1e-6)) return;
  Object.assign(camera, bounds);
  camera.updateProjectionMatrix();
}
