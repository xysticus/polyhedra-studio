/**
 * Manifold-3D (WASM) watertight CSG builder for 3D printing.
 * Unions the closed polyhedron mesh + edge tubes + vertex spheres into a single
 * guaranteed-manifold solid ready for STL export and slicing.
 */

import Module from 'manifold-3d';
import { triangulateFaces } from './polyEngine.js';

let wasmPromise = null;

export async function getManifoldModule() {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const wasm = await Module();
      wasm.setup();
      return wasm;
    })();
  }
  return wasmPromise;
}

/**
 * Build a guaranteed-watertight Manifold solid from the polyhedron mesh,
 * edge tubes, and vertex spheres.
 */
export async function buildWatertightManifold(meshData, program, { scaleMM = 40 } = {}) {
  const wasm = await getManifoldModule();
  const { Manifold, Mesh } = wasm;
  const parts = [];

  try {
    // 1. Main polyhedron body (only if closed and not hidden)
    if (!program.hideBody && !meshData.isOpen && meshData.faces.length > 0) {
      const tris = triangulateFaces(meshData.vertices, meshData.faces);
      const vertProperties = new Float32Array(meshData.vertices.length * 3);
      for (let i = 0; i < meshData.vertices.length; i++) {
        vertProperties[i * 3] = meshData.vertices[i][0];
        vertProperties[i * 3 + 1] = meshData.vertices[i][1];
        vertProperties[i * 3 + 2] = meshData.vertices[i][2];
      }
      const triVerts = new Uint32Array(tris.length * 3);
      for (let i = 0; i < tris.length; i++) {
        triVerts[i * 3] = tris[i].a;
        triVerts[i * 3 + 1] = tris[i].b;
        triVerts[i * 3 + 2] = tris[i].c;
      }

      const mMesh = new Mesh({ numProp: 3, vertProperties, triVerts });
      mMesh.merge();
      const bodyManifold = new Manifold(mMesh);
      const st = bodyManifold.status();
      if ((st === 'NoError' || st === 0) && bodyManifold.numTri() > 0) {
        parts.push(bodyManifold);
      } else {
        bodyManifold.delete();
        throw new Error(`Le corps du polyèdre n'est pas fermé/manifold (${st}).`);
      }
    }

    // 1b. Independent closed solid components (e.g. frame() thick pierced faces)
    if (!program.hideBody && meshData.solids && meshData.solids.length > 0) {
      for (const solid of meshData.solids) {
        const tris = triangulateFaces(solid.vertices, solid.faces);
        const vertProperties = new Float32Array(solid.vertices.length * 3);
        for (let i = 0; i < solid.vertices.length; i++) {
          vertProperties[i * 3] = solid.vertices[i][0];
          vertProperties[i * 3 + 1] = solid.vertices[i][1];
          vertProperties[i * 3 + 2] = solid.vertices[i][2];
        }
        const triVerts = new Uint32Array(tris.length * 3);
        for (let i = 0; i < tris.length; i++) {
          triVerts[i * 3] = tris[i].a;
          triVerts[i * 3 + 1] = tris[i].b;
          triVerts[i * 3 + 2] = tris[i].c;
        }
        const mMesh = new Mesh({ numProp: 3, vertProperties, triVerts });
        mMesh.merge();
        const solidManifold = new Manifold(mMesh);
        const st = solidManifold.status();
        if ((st === 'NoError' || st === 0) && solidManifold.numTri() > 0) {
          parts.push(solidManifold);
        } else {
          solidManifold.delete();
        }
      }
    }

    // 2. Edge tubes
    if (program.edgeRule) {
      const { scope, radius, segments } = program.edgeRule;
      const verts = scope === 'all' ? meshData.vertices : meshData.baseVertices;
      const edges = scope === 'all' ? meshData.allEdges : meshData.baseEdges;

      for (const [ia, ib] of edges) {
        const a = verts[ia];
        const b = verts[ib];
        const cyl = createCylinderBetween(Manifold, a, b, radius, segments);
        if (cyl) parts.push(cyl);
      }
    }

    // 3. Vertex spheres
    if (program.vertexRule) {
      const { scope, radius, segments } = program.vertexRule;
      const verts = scope === 'all' ? meshData.vertices : meshData.baseVertices;
      const unitSphere = Manifold.sphere(radius, segments);
      for (const v of verts) {
        parts.push(unitSphere.translate([v[0], v[1], v[2]]));
      }
      unitSphere.delete();
    }

    if (parts.length === 0) {
      throw new Error('Aucun solide fermé à fusionner (ajoute des tubes/sphères ou ferme les faces).');
    }

    // Batch boolean union (super fast in Manifold!)
    let combined = parts.length === 1 ? parts[0] : Manifold.union(parts);
    if (parts.length > 1) {
      for (const p of parts) p.delete();
    }

    // Scale to millimeters for 3D printing
    const scaled = combined.scale([scaleMM, scaleMM, scaleMM]);
    combined.delete();

    const outMesh = scaled.getMesh();
    const volumeMM3 = scaled.volume();
    const numTri = scaled.numTri();
    const scaledStatus = scaled.status();
    const isManifold = scaledStatus === 'NoError' || scaledStatus === 0;
    scaled.delete();

    return {
      vertProperties: outMesh.vertProperties,
      triVerts: outMesh.triVerts,
      numProp: outMesh.numProp,
      volumeMM3,
      numTri,
      isManifold,
    };
  } catch (err) {
    for (const p of parts) {
      try { p.delete(); } catch { /* ignore */ }
    }
    throw err;
  }
}

function createCylinderBetween(Manifold, a, b, radius, segments) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;

  // Build cylinder along +Z from 0 to len, then transform via 4x3 affine matrix
  const ux = dx / len, uy = dy / len, uz = dz / len;
  // Choose orthonormal basis (e1, e2, u)
  let rx = 1, ry = 0, rz = 0;
  if (Math.abs(ux) > 0.9) {
    rx = 0; ry = 1; rz = 0;
  }
  // e1 = normalize(u x r)
  let e1x = uy * rz - uz * ry;
  let e1y = uz * rx - ux * rz;
  let e1z = ux * ry - uy * rx;
  const e1Len = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= e1Len; e1y /= e1Len; e1z /= e1Len;

  // e2 = u x e1
  const e2x = uy * e1z - uz * e1y;
  const e2y = uz * e1x - ux * e1z;
  const e2z = ux * e1y - uy * e1x;

  // Column-major 4x4 matrix (16 numbers) for Manifold.transform
  const mat = [
    e1x, e1y, e1z, 0,
    e2x, e2y, e2z, 0,
    ux,  uy,  uz,  0,
    a[0], a[1], a[2], 1,
  ];

  const baseCyl = Manifold.cylinder(len, radius, radius, segments, false);
  const transformed = baseCyl.transform(mat);
  baseCyl.delete();
  return transformed;
}
