import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { triangulateFaces } from '../src/polyEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'public', 'polyhedra-data');

const polyCache = new Map();

export function loadPoly(id) {
  if (!polyCache.has(id)) {
    const file = path.join(DATA_DIR, 'geom', `${id}.json`);
    if (!fs.existsSync(file)) {
      throw new Error(`Polyhedron "${id}" not found at ${file}`);
    }
    polyCache.set(id, JSON.parse(fs.readFileSync(file, 'utf8')));
  }
  return polyCache.get(id);
}

/**
 * Verify that every vertex coordinate is finite and every face index is in range.
 */
export function assertSolidValid(solid, label = 'solid') {
  assert.ok(solid && Array.isArray(solid.vertices) && Array.isArray(solid.faces), `${label}: missing vertices/faces`);
  const nVerts = solid.vertices.length;
  for (let i = 0; i < nVerts; i++) {
    const v = solid.vertices[i];
    assert.equal(v.length, 3, `${label}: vertex ${i} must have 3 coords`);
    assert.ok(
      Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]),
      `${label}: vertex ${i} has non-finite coord [${v}]`
    );
  }
  for (let i = 0; i < solid.faces.length; i++) {
    const f = solid.faces[i];
    const indices = Array.isArray(f) ? f : f?.indices;
    assert.ok(Array.isArray(indices) && indices.length >= 3, `${label}: face ${i} has < 3 vertices`);
    for (const idx of indices) {
      assert.ok(
        Number.isInteger(idx) && idx >= 0 && idx < nVerts,
        `${label}: face ${i} index ${idx} out of bounds [0, ${nVerts})`
      );
    }
  }
}

/**
 * Verify full meshData produced by buildPolyhedronMesh.
 */
export function assertMeshDataValid(meshData, { requireNonEmpty = true, label = 'mesh' } = {}) {
  assert.ok(meshData && typeof meshData === 'object', `${label}: meshData must be an object`);
  let totalFaces = 0;

  if (meshData.faces && meshData.faces.length > 0) {
    assertSolidValid({ vertices: meshData.vertices, faces: meshData.faces }, `${label}.body`);
    totalFaces += meshData.faces.length;
  }

  for (const [k, list] of [
    ['solids', meshData.solids],
    ['edgeSolids', meshData.edgeSolids],
    ['vertexSolids', meshData.vertexSolids],
  ]) {
    if (!Array.isArray(list)) continue;
    for (let i = 0; i < list.length; i++) {
      assertSolidValid(list[i], `${label}.${k}[${i}]`);
      totalFaces += list[i].faces.length;
    }
  }

  if (requireNonEmpty) {
    assert.ok(totalFaces > 0, `${label}: expected non-empty geometry, got 0 faces`);
  }
  return totalFaces;
}

/**
 * Build a Three.js Group from meshData suitable for exportGroupToGLB / exportGroupToOBJ.
 */
export function buildThreeGroupFromMeshData(meshData, { smooth = false } = {}) {
  const group = new THREE.Group();

  const addPart = (vertices, faces, colorHex, name) => {
    if (!vertices?.length || !faces?.length) return;
    const normFaces = faces.map((f) => (Array.isArray(f) ? { indices: f, color: colorHex } : f));
    const tris = triangulateFaces(vertices, normFaces);
    if (!tris.length) return;
    const geom = new THREE.BufferGeometry();
    if (smooth) {
      const pos = new Float32Array(vertices.length * 3);
      for (let i = 0; i < vertices.length; i++) {
        pos[i * 3] = vertices[i][0];
        pos[i * 3 + 1] = vertices[i][1];
        pos[i * 3 + 2] = vertices[i][2];
      }
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const idxArr = [];
      for (const t of tris) idxArr.push(t.a, t.b, t.c);
      geom.setIndex(idxArr);
    } else {
      const pos = new Float32Array(tris.length * 9);
      for (let i = 0; i < tris.length; i++) {
        const t = tris[i];
        const va = vertices[t.a];
        const vb = vertices[t.b];
        const vc = vertices[t.c];
        pos[i * 9] = va[0]; pos[i * 9 + 1] = va[1]; pos[i * 9 + 2] = va[2];
        pos[i * 9 + 3] = vb[0]; pos[i * 9 + 4] = vb[1]; pos[i * 9 + 5] = vb[2];
        pos[i * 9 + 6] = vc[0]; pos[i * 9 + 7] = vc[1]; pos[i * 9 + 8] = vc[2];
      }
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    }
    geom.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(colorHex || '#cbd5e1') });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = name;
    group.add(mesh);
  };

  if (meshData.faces?.length) {
    const byColor = new Map();
    for (let i = 0; i < meshData.faces.length; i++) {
      const f = meshData.faces[i];
      const c = f?.color || '#cbd5e1';
      if (!byColor.has(c)) byColor.set(c, []);
      byColor.get(c).push(f);
    }
    let idx = 0;
    for (const [col, flist] of byColor.entries()) {
      addPart(meshData.vertices, flist, col, `body_${idx++}`);
    }
  }

  for (const [prefix, list] of [
    ['solid', meshData.solids],
    ['edge', meshData.edgeSolids],
    ['vertex', meshData.vertexSolids],
  ]) {
    if (!Array.isArray(list)) continue;
    list.forEach((s, i) => {
      if (s.booleanOp === 'subtract') return;
      addPart(s.vertices, s.faces, s.faceColors?.[0] || s.color || '#cbd5e1', `${prefix}_${i}`);
    });
  }

  return group;
}

/**
 * Minimal browser download shim so exporters.js (downloadBlob) can be tested in Node.js
 * and we can inspect the exact Blob and filename produced.
 */
export async function captureDownload(fn) {
  const captured = [];
  const origDoc = globalThis.document;
  const origCreateObj = URL.createObjectURL;
  const origRevokeObj = URL.revokeObjectURL;
  const origFileReader = globalThis.FileReader;

  // GLTFExporter uses FileReader in some environments; provide a minimal one if missing
  if (typeof globalThis.FileReader === 'undefined') {
    globalThis.FileReader = class MockFileReader {
      readAsArrayBuffer(blob) {
        blob.arrayBuffer().then((buf) => {
          this.result = buf;
          if (this.onloadend) this.onloadend({ target: this });
        });
      }
      readAsDataURL(blob) {
        blob.arrayBuffer().then((buf) => {
          const b64 = Buffer.from(buf).toString('base64');
          this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
          if (this.onloadend) this.onloadend({ target: this });
        });
      }
    };
  }

  const blobMap = new Map();
  let seq = 0;
  URL.createObjectURL = (blob) => {
    const id = `blob:mock-${++seq}`;
    blobMap.set(id, blob);
    return id;
  };
  URL.revokeObjectURL = () => {};

  globalThis.document = {
    createElement: (tag) => {
      const el = {
        tagName: tag.toUpperCase(),
        href: '',
        download: '',
        click() {
          captured.push({ filename: this.download, blob: blobMap.get(this.href) });
        },
        remove() {},
      };
      return el;
    },
    body: {
      appendChild() {},
    },
  };

  try {
    await fn();
  } finally {
    globalThis.document = origDoc;
    URL.createObjectURL = origCreateObj;
    URL.revokeObjectURL = origRevokeObj;
    globalThis.FileReader = origFileReader;
  }

  return captured;
}
