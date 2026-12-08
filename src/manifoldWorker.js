/**
 * Dedicated Web Worker for Manifold-3D (WASM) watertight CSG & printability analysis.
 * Keeps the main UI / Three.js WebGL thread at 60 fps during heavy boolean unions & STL exports.
 */

import * as THREE from 'three';
import { analyzePrintability, buildWatertightManifold } from './manifoldBuilder.js';

function hydratePoseData(raw) {
  if (!raw) return null;
  const pos = Array.isArray(raw.position)
    ? new THREE.Vector3(raw.position[0], raw.position[1], raw.position[2])
    : new THREE.Vector3(raw.position?.x || 0, raw.position?.y || 0, raw.position?.z || 0);
  const quat = Array.isArray(raw.quaternion)
    ? new THREE.Quaternion(raw.quaternion[0], raw.quaternion[1], raw.quaternion[2], raw.quaternion[3])
    : new THREE.Quaternion(
        raw.quaternion?.x || 0,
        raw.quaternion?.y || 0,
        raw.quaternion?.z || 0,
        raw.quaternion?.w ?? 1
      );
  return {
    ...raw,
    position: pos,
    quaternion: quat,
  };
}

self.addEventListener('message', async (event) => {
  const { id, type, meshData, program, options } = event.data || {};
  try {
    const hydratedOpts = {
      ...(options || {}),
      poseData: hydratePoseData(options?.poseData),
    };

    if (type === 'analyze') {
      const result = await analyzePrintability(meshData, program, hydratedOpts);
      self.postMessage({ id, ok: true, result });
      return;
    }

    if (type === 'build') {
      const result = await buildWatertightManifold(meshData, program, hydratedOpts);
      const transfers = [];
      if (result.vertProperties?.buffer) transfers.push(result.vertProperties.buffer);
      if (result.triVerts?.buffer) transfers.push(result.triVerts.buffer);
      self.postMessage({ id, ok: true, result }, transfers);
      return;
    }

    throw new Error(`Type de tâche worker inconnu : ${type}`);
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err?.message || String(err),
    });
  }
});
