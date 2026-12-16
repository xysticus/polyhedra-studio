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
import { triangulateFaces } from './polyEngine.js';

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
      console.warn('[ManifoldWorker] error:', err?.message || err);
      workerFailed = true;
      workerInstance = null;
      for (const [, entry] of pending) {
        entry.reject(new Error(err?.message || 'Manifold Worker indisponible'));
      }
      pending.clear();
    });
    workerInstance = w;
    return w;
  } catch (err) {
    console.warn('[ManifoldWorker] init failed:', err?.message || err);
    workerFailed = true;
    return null;
  }
}

function packSolid(vertices, faces, booleanOp, transfers) {
  if (!vertices || !faces || faces.length === 0) return null;
  const tris = triangulateFaces(vertices, faces);
  if (tris.length === 0) return null;
  const vertProperties = new Float32Array(vertices.length * 3);
  for (let i = 0; i < vertices.length; i++) {
    const v = vertices[i];
    vertProperties[i * 3] = v[0];
    vertProperties[i * 3 + 1] = v[1];
    vertProperties[i * 3 + 2] = v[2];
  }
  const triVerts = new Uint32Array(tris.length * 3);
  for (let i = 0; i < tris.length; i++) {
    triVerts[i * 3] = tris[i].a;
    triVerts[i * 3 + 1] = tris[i].b;
    triVerts[i * 3 + 2] = tris[i].c;
  }
  transfers.push(vertProperties.buffer, triVerts.buffer);
  return booleanOp ? { vertProperties, triVerts, booleanOp } : { vertProperties, triVerts };
}

function yieldToMain() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function packMeshForWorkerAsync(meshData, program, transfers, isStale) {
  if (!meshData) return null;
  const BUDGET_MS = 4;
  let sliceStart = performance.now();
  const maybeYield = async () => {
    if (performance.now() - sliceStart >= BUDGET_MS) {
      await yieldToMain();
      sliceStart = performance.now();
    }
  };

  const packedBody =
    !program?.hideBody && meshData.faces?.length > 0
      ? packSolid(meshData.vertices, meshData.faces, null, transfers)
      : null;
  if (isStale?.()) return null;
  await maybeYield();

  const packList = async (list, hidden) => {
    if (hidden || !list || list.length === 0) return [];
    const out = [];
    for (let i = 0; i < list.length; i++) {
      if (isStale?.()) return null;
      const s = list[i];
      const p = packSolid(s.vertices, s.faces, s.booleanOp || null, transfers);
      if (p) out.push(p);
      if ((i & 3) === 3) await maybeYield();
    }
    return out;
  };

  const solids = await packList(meshData.solids, program?.hideBody);
  if (solids === null) return null;
  const edgeSolids = await packList(meshData.edgeSolids, program?.hideEdges);
  if (edgeSolids === null) return null;
  const vertexSolids = await packList(meshData.vertexSolids, program?.hideVertices);
  if (vertexSolids === null) return null;

  return {
    vertices: [],
    faces: [],
    packedBody,
    isOpen: Boolean(meshData.isOpen),
    solids,
    edgeSolids,
    vertexSolids,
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

function packOptionsForWorker(options, socle = null) {
  if (!options) return {};
  const pose = options.poseData;
  return {
    diameterMM: options.diameterMM ?? 80,
    poseOptions: options.poseOptions || null,
    poseData: pose
      ? {
          socle,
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

async function rpcWorker(type, meshData, program, options, isStale = null) {
  const w = getWorker();
  if (!w) return null;
  const transfers = [];
  const packedMesh = await packMeshForWorkerAsync(meshData, program, transfers, isStale);
  if (!packedMesh || isStale?.()) return null;
  const socle = options?.poseData?.socle ? await packMeshForWorkerAsync(options.poseData.socle, {}, transfers, isStale) : null;
  if (isStale?.()) return null;
  const id = nextReqId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage(
      {
        id,
        type,
        meshData: packedMesh,
        program: packProgramForWorker(program),
        options: packOptionsForWorker(options, socle),
      },
      transfers
    );
  });
}

/**
 * Off-thread watertight Manifold-3D STL builder (zero-copy buffer transfer).
 */
export async function buildWatertightManifoldAsync(meshData, program, options = {}) {
  const res = await rpcWorker('build', meshData, program, options);
  if (res === null) return buildDirect(meshData, program, options);
  return res;
}

/**
 * Off-thread printability analysis with latest-wins coalescing so rapid slider/code edits
 * never queue up stale WASM jobs. Returns `null` if superseded by a newer request.
 */
export function analyzePrintabilityAsync(meshData, program, options = {}) {
  // Never block the browser main thread with synchronous WASM CSG if the Worker failed
  if (typeof window !== 'undefined' && !canUseWorker()) {
    return Promise.resolve({
      watertight: false,
      connected: false,
      printable: false,
      componentCount: 0,
      volumeMM3: 0,
      numTri: 0,
      reason: 'Manifold Worker indisponible (calcul hors thread désactivé).',
    });
  }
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
    const isStale = () => Boolean(queuedAnalyze);
    const res = await rpcWorker('analyze', job.meshData, job.program, job.options, isStale);
    if (res === null) {
      if (isStale()) {
        job.resolve(null);
      } else if (typeof window !== 'undefined') {
        job.resolve({
          watertight: false,
          connected: false,
          printable: false,
          componentCount: 0,
          volumeMM3: 0,
          numTri: 0,
          reason: 'Manifold Worker indisponible.',
        });
      } else {
        job.resolve(await analyzeDirect(job.meshData, job.program, job.options));
      }
    } else {
      job.resolve(res);
    }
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
