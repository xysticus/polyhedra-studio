/**
 * Exporters for Blender (.obj, .glb) and 3D printing (.stl).
 */

import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';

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
  const header = 'Polyhedra Studio - Manifold-3D Watertight STL';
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

/**
 * Export Three.js group to GLB (preserves materials & colors for Blender).
 */
export function exportGroupToGLB(group, filename = 'polyhedron.glb') {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        const blob = new Blob([result], { type: 'model/gltf-binary' });
        downloadBlob(blob, filename);
        resolve();
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}

/**
 * Export Three.js group to OBJ (for Blender).
 */
export function exportGroupToOBJ(group, filename = 'polyhedron.obj') {
  const exporter = new OBJExporter();
  const objText = exporter.parse(group);
  downloadBlob(new Blob([objText], { type: 'text/plain;charset=utf-8' }), filename);
}
