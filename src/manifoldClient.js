/**
 * Async client for the Manifold-3D Web Worker.
 * - Offloads heavy WASM CSG unions (STL export & live printability badge) off the main thread.
 * - Coalesces overlapping printability checks ("latest wins") so rapid edits never pile up.
 * - Transparently falls back to direct in-thread execution in Node.js (tests / CLI).
 */

import {
  analyzePrintability as analyzeDirect,
  buildWatertightManifold as buildDirect,
} from './manifoldBuilder.js';

let workerInstance = null;
let workerFailed = false;
let nextReqId = 1;
const pending = new Map();

// Coalesced queue for background printability analysis (at most 1 running + 1 queued latest)
let analyzeInFlight = false;
let queuedAnalyze = null;

function canUseWorker() {
  return !workerFailed && typeof Worker !== 'undefined' && typeof window !== 'undefined';
}

function getWorker() {
  if (!canUseWorker()) return null;
  if (workerInstance) return workerInstance;
  try {
    const w = new Worker(new URL('./manifoldWorker.js', import.meta.url), { type: 'module' });
    w.addEventListener('message', (e) => {
      const { id, ok, result, error } = e.data || {};
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (ok) entry.resolve(result);
      else entry.reject(new Error(error || 'Erreur Manifold Worker'));
    });
    w.addEventListener('error', (err) => {
      workerFailed = true;
      workerInstance = null;
      for (const [, entry] of pending) {
        entry.reject(new Error(err?.message || 'Manifold Worker indisponible'));
      }
      pending.clear();
    });
    workerInstance = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

function packMeshForWorker(meshData) {
  if (!meshData) return null;
  return {
    vertices: meshData.vertices,
    faces: meshData.faces,
    isOpen: Boolean(meshData.isOpen),
    solids: meshData.solids,
    edgeSolids: meshData.edgeSolids,
    vertexSolids: meshData.vertexSolids,
  };
}

function packProgramForWorker(program) {
  if (!program) return null;
  return {
    hideBody: Boolean(program.hideBody),
    hideEdges: Boolean(program.hideEdges),
    hideVertices: Boolean(program.hideVertices),
  };
}

function packOptionsForWorker(options) {
  if (!options) return {};
  const pose = options.poseData;
  return {
    diameterMM: options.diameterMM ?? 80,
    poseOptions: options.poseOptions || null,
    poseData: pose
      ? {
          mode: pose.mode,
          maxRadius: pose.maxRadius,
          contactRadius: pose.contactRadius,
          attachPointY: pose.attachPointY,
          position: [pose.position.x, pose.position.y, pose.position.z],
          quaternion: [pose.quaternion.x, pose.quaternion.y, pose.quaternion.z, pose.quaternion.w],
        }
      : null,
  };
}

function rpcWorker(type, meshData, program, options) {
  const w = getWorker();
  if (!w) return null;
  const id = nextReqId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({
      id,
      type,
      meshData: packMeshForWorker(meshData),
      program: packProgramForWorker(program),
      options: packOptionsForWorker(options),
    });
  });
}

/**
 * Off-thread watertight Manifold-3D STL builder (zero-copy buffer transfer).
 */
export async function buildWatertightManifoldAsync(meshData, program, options = {}) {
  const p = rpcWorker('build', meshData, program, options);
  if (!p) return buildDirect(meshData, program, options);
  return p;
}

/**
 * Off-thread printability analysis with latest-wins coalescing so rapid slider/code edits
 * never queue up stale WASM jobs. Returns `null` if superseded by a newer request.
 */
export function analyzePrintabilityAsync(meshData, program, options = {}) {
  if (!canUseWorker()) {
    return analyzeDirect(meshData, program, options);
  }

  return new Promise((resolve) => {
    if (queuedAnalyze) {
      // Supersede older queued request cleanly
      queuedAnalyze.resolve(null);
    }
    queuedAnalyze = { meshData, program, options, resolve };
    drainAnalyzeQueue();
  });
}

async function drainAnalyzeQueue() {
  if (analyzeInFlight || !queuedAnalyze) return;
  const job = queuedAnalyze;
  queuedAnalyze = null;
  analyzeInFlight = true;

  try {
    const p = rpcWorker('analyze', job.meshData, job.program, job.options);
    const res = p ? await p : await analyzeDirect(job.meshData, job.program, job.options);
    job.resolve(res);
  } catch (err) {
    job.resolve({
      watertight: false,
      connected: false,
      printable: false,
      componentCount: 0,
      volumeMM3: 0,
      numTri: 0,
      reason: err?.message || 'Erreur analyse Manifold-3D.',
    });
  } finally {
    analyzeInFlight = false;
    if (queuedAnalyze) drainAnalyzeQueue();
  }
}
