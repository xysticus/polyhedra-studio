/**
 * Exporters for Blender (.obj, .glb) and 3D printing (.stl).
 */

import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { paintColor } from './surfaceTextures.js';

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Export Manifold mesh (vertProperties, triVerts) to binary STL.
 */
export function exportManifoldToSTL(manifoldResult, filename = 'polyhedron.stl') {
  const { vertProperties, triVerts, numProp } = manifoldResult;
  const numTris = triVerts.length / 3;
  const buffer = new ArrayBuffer(84 + numTris * 50);
  const view = new DataView(buffer);

  // 80-byte header
  const header = 'Polyhedra Studio - Manifold-3D STL';
  for (let i = 0; i < header.length && i < 80; i++) {
    view.setUint8(i, header.charCodeAt(i));
  }
  view.setUint32(80, numTris, true);

  let offset = 84;
  for (let i = 0; i < numTris; i++) {
    const ia = triVerts[i * 3] * numProp;
    const ib = triVerts[i * 3 + 1] * numProp;
    const ic = triVerts[i * 3 + 2] * numProp;

    const ax = vertProperties[ia], ay = vertProperties[ia + 1], az = vertProperties[ia + 2];
    const bx = vertProperties[ib], by = vertProperties[ib + 1], bz = vertProperties[ib + 2];
    const cx = vertProperties[ic], cy = vertProperties[ic + 1], cz = vertProperties[ic + 2];

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen; ny /= nLen; nz /= nLen;

    view.setFloat32(offset, nx, true); offset += 4;
    view.setFloat32(offset, ny, true); offset += 4;
    view.setFloat32(offset, nz, true); offset += 4;

    view.setFloat32(offset, ax, true); offset += 4;
    view.setFloat32(offset, ay, true); offset += 4;
    view.setFloat32(offset, az, true); offset += 4;

    view.setFloat32(offset, bx, true); offset += 4;
    view.setFloat32(offset, by, true); offset += 4;
    view.setFloat32(offset, bz, true); offset += 4;

    view.setFloat32(offset, cx, true); offset += 4;
    view.setFloat32(offset, cy, true); offset += 4;
    view.setFloat32(offset, cz, true); offset += 4;

    view.setUint16(offset, 0, true); offset += 2;
  }

  downloadBlob(new Blob([buffer], { type: 'model/stl' }), filename);
}

function computeGroupMaxRadius(group) {
  group.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let maxR = 0;
  group.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const pos = child.geometry.getAttribute('position');
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld);
      const r = v.length();
      if (r > maxR) maxR = r;
    }
  });
  return maxR;
}

function sphericalToPos(azDeg, elDeg, dist) {
  const az = (azDeg * Math.PI) / 180;
  const el = (elDeg * Math.PI) / 180;
  const cosEl = Math.cos(el);
  return [dist * cosEl * Math.sin(az), dist * Math.sin(el), dist * cosEl * Math.cos(az)];
}

/**
 * Build a glTF-ready scene containing the scaled model, a matching perspective camera,
 * and 2 studio directional lights (exported via KHR_lights_punctual for Blender).
 */
export function buildGLBExportScene(
  group,
  { diameterMM = 80, referenceMaxRadius = null, cameraState = null, lights = null, stage = null } = {}
) {
  const maxR = referenceMaxRadius || computeGroupMaxRadius(group);
  const targetRadiusMeters = (diameterMM / 2) / 1000;
  const scaleFactor = maxR > 1e-6 ? targetRadiusMeters / maxR : targetRadiusMeters;
  group.position.multiplyScalar(scaleFactor);
  group.scale.multiplyScalar(scaleFactor);
  group.updateMatrixWorld(true);

  const exportScene = new THREE.Scene();
  exportScene.name = 'PolyhedraStudioScene';
  // a GLB holds no place: its name goes along, for the Blender render (scripts/export_blend.py)
  if (stage?.background) exportScene.userData.hedraStage = stage;
  exportScene.add(group);

  // Camera matching the active Three.js viewport (or default 3/4 view)
  const camPos = cameraState?.position || [2.4, 1.9, 2.8];
  const camTarget = cameraState?.target || [0, 0, 0];
  const camFov = cameraState?.fov || 42;
  const camAspect = cameraState?.aspect || 16 / 9;

  const cam = new THREE.PerspectiveCamera(
    camFov,
    camAspect,
    Math.max(0.001, targetRadiusMeters * 0.05),
    Math.max(10, targetRadiusMeters * 200)
  );
  cam.name = 'StudioCamera';
  cam.position.set(camPos[0] * scaleFactor, camPos[1] * scaleFactor, camPos[2] * scaleFactor);
  // the view's vertical: tilted after a free rotation, so that Blender frames the model as the view does
  if (Array.isArray(cameraState?.up)) cam.up.set(cameraState.up[0], cameraState.up[1], cameraState.up[2]);
  cam.lookAt(camTarget[0] * scaleFactor, camTarget[1] * scaleFactor, camTarget[2] * scaleFactor);
  cam.updateMatrixWorld(true);
  exportScene.add(cam);

  // 2 Studio lights (Key warm-white + Fill cool-blue, customizable via LIGHT::* directives)
  // For GLTFExporter KHR_lights_punctual, light.target must be a child at (0, 0, -1)
  const lg = lights || {};
  const keyPos =
    lg.keyAzimuth !== undefined || lg.keyElevation !== undefined
      ? sphericalToPos(lg.keyAzimuth ?? 38, lg.keyElevation ?? 43, 8.8)
      : [4, 6, 5];
  const fillPos =
    lg.fillAzimuth !== undefined || lg.fillElevation !== undefined
      ? sphericalToPos(lg.fillAzimuth ?? -121, lg.fillElevation ?? 20, 6.2)
      : [-5, 2, -3];

  const addDirLight = (name, color, intensity, pos) => {
    const light = new THREE.DirectionalLight(color, intensity);
    light.name = name;
    light.position.set(pos[0] * scaleFactor, pos[1] * scaleFactor, pos[2] * scaleFactor);
    light.target.position.set(0, 0, -1);
    light.add(light.target);
    light.lookAt(0, 0, 0);
    light.updateMatrixWorld(true);
    exportScene.add(light);
  };

  addDirLight('KeyLight', lg.keyColor || '#fff8ee', lg.keyIntensity ?? 2.4, keyPos);
  addDirLight('FillLight', lg.fillColor || '#93c5fd', lg.fillIntensity ?? 1.1, fillPos);

  exportScene.updateMatrixWorld(true);
  return { exportScene, scaleFactor, targetRadiusMeters };
}

/**
 * Export Three.js group to GLB (preserves materials, colors, camera & 2 studio lights for Blender).
 * Scales to meters (glTF 2.0 standard) so the bounding sphere diameter equals diameterMM.
 */
export async function exportGroupToGLB(group, filename = 'polyhedron.glb', options = {}) {
  const buffer = await encodeGroupToGLB(group, options);
  downloadBlob(new Blob([buffer], { type: 'model/gltf-binary' }), filename);
}

/** The bytes of that GLB, for the MCP server to write to disk. */
export function encodeGroupToGLB(
  group,
  { diameterMM = 80, referenceMaxRadius = null, cameraState = null, lights = null, stage = null } = {}
) {
  const { exportScene } = buildGLBExportScene(group, { diameterMM, referenceMaxRadius, cameraState, lights, stage });
  return new Promise((resolve, reject) => {
    new GLTFExporter().parse(exportScene, resolve, reject, { binary: true });
  });
}

/**
 * Export Three.js group to OBJ with sRGB per-vertex colors (`v x y z r g b`)
 * and no orphan `usemtl` references, so MeshLab and Blender open it cleanly with colors.
 * Scales to millimeters so the bounding sphere diameter equals diameterMM.
 */
export function exportGroupToOBJ(group, filename = 'polyhedron.obj', { diameterMM = 80, referenceMaxRadius = null } = {}) {
  const maxR = referenceMaxRadius || computeGroupMaxRadius(group);
  const targetRadiusMM = diameterMM / 2;
  const scaleFactor = maxR > 1e-6 ? targetRadiusMM / maxR : targetRadiusMM;
  group.scale.multiplyScalar(scaleFactor);
  group.updateMatrixWorld(true);

  const lines = [
    '# Polyhedra Studio — Wavefront OBJ with per-vertex sRGB colors',
  ];

  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const defaultColor = new THREE.Color('#cbd5e1');

  let vertexOffset = 1;
  let normalOffset = 1;
  let meshIdx = 0;

  group.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const geom = child.geometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr || posAttr.count === 0) return;

    const normAttr = geom.getAttribute('normal');
    const idxAttr = geom.getIndex();

    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    const col = (mat?.color ? paintColor(mat).clone() : defaultColor.clone()).convertLinearToSRGB();
    const cr = col.r.toFixed(4);
    const cg = col.g.toFixed(4);
    const cb = col.b.toFixed(4);

    const safeName = (child.name || `mesh_${meshIdx}`).replace(/\s+/g, '_');
    meshIdx++;
    lines.push(`o ${safeName}`);

    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(child.matrixWorld);
      lines.push(`v ${v.x.toFixed(6)} ${v.y.toFixed(6)} ${v.z.toFixed(6)} ${cr} ${cg} ${cb}`);
    }

    const hasNormals = Boolean(normAttr && normAttr.count === posAttr.count);
    if (hasNormals) {
      normalMatrix.getNormalMatrix(child.matrixWorld);
      for (let i = 0; i < normAttr.count; i++) {
        n.fromBufferAttribute(normAttr, i).applyMatrix3(normalMatrix).normalize();
        lines.push(`vn ${n.x.toFixed(6)} ${n.y.toFixed(6)} ${n.z.toFixed(6)}`);
      }
    }

    const emitTri = (a, b, c) => {
      const ia = a + vertexOffset;
      const ib = b + vertexOffset;
      const ic = c + vertexOffset;
      if (hasNormals) {
        const na = a + normalOffset;
        const nb = b + normalOffset;
        const nc = c + normalOffset;
        lines.push(`f ${ia}//${na} ${ib}//${nb} ${ic}//${nc}`);
      } else {
        lines.push(`f ${ia} ${ib} ${ic}`);
      }
    };

    if (idxAttr) {
      for (let i = 0; i + 2 < idxAttr.count; i += 3) {
        emitTri(idxAttr.getX(i), idxAttr.getX(i + 1), idxAttr.getX(i + 2));
      }
    } else {
      for (let i = 0; i + 2 < posAttr.count; i += 3) {
        emitTri(i, i + 1, i + 2);
      }
    }

    vertexOffset += posAttr.count;
    if (hasNormals) normalOffset += normAttr.count;
  });

  const objText = lines.join('\n') + '\n';
  downloadBlob(new Blob([objText], { type: 'text/plain;charset=utf-8' }), filename);
}
