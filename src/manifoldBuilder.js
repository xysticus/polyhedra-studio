/**
 * Manifold-3D (WASM) watertight CSG builder for 3D printing.
 * Unions the closed polyhedron mesh + edge tubes + vertex spheres into a single
 * guaranteed-manifold solid ready for STL export and slicing.
 */

import Module from 'manifold-3d';
import { triangulateFaces } from './polyEngine.js';
import { applyCuts, hasCuts } from './cuts.js';
import { buildPoseAccessory, getPoseMatrix4 } from './poseSolver.js';

let wasmPromise = null;
let wasmLoaded = null;

export async function getManifoldModule() {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const wasm = await Module();
      wasm.setup();
      wasmLoaded = wasm;
      return wasm;
    })();
  }
  return wasmPromise;
}

/** Make the cuts of begin(subtract), if any (see cuts.js). */
export async function resolveCuts(meshData) {
  return hasCuts(meshData) ? applyCuts(meshData, await getManifoldModule()) : meshData;
}

/** The same at once, or null while Manifold is still loading. */
export function resolveCutsNow(meshData) {
  if (!hasCuts(meshData)) return meshData;
  return wasmLoaded ? applyCuts(meshData, wasmLoaded) : null;
}

/**
 * Build a guaranteed-watertight Manifold solid from the polyhedron mesh,
 * edge tubes, and vertex spheres.
 */
export async function buildWatertightManifold(
  meshData,
  program,
  { diameterMM = 80, poseData = null, poseOptions = null, skipMesh = false } = {}
) {
  const wasm = await getManifoldModule();
  const { Manifold, Mesh } = wasm;
  meshData = applyCuts(meshData, wasm);
  const parts = [];
  const subtractParts = [];

  try {
    // 1. Main polyhedron body (only if closed and not hidden)
    if (!program.hideBody && !meshData.isOpen) {
      if (meshData.packedBody) {
        const bodyManifold = solidToManifold(Manifold, Mesh, meshData.packedBody);
        if (bodyManifold) {
          parts.push(bodyManifold);
        } else {
          throw new Error("Le corps du polyèdre n'est pas fermé/manifold.");
        }
      } else if (meshData.faces && meshData.faces.length > 0) {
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
    }

    // 1b. Independent closed solid components (e.g. frame() thick pierced faces, engrave() relief/carve)
    if (!program.hideBody && meshData.solids && meshData.solids.length > 0) {
      for (const solid of meshData.solids) {
        const solidManifold = solidToManifold(Manifold, Mesh, solid);
        if (solidManifold) {
          if (solid.booleanOp === 'subtract') {
            subtractParts.push(solidManifold);
          } else {
            parts.push(solidManifold);
          }
        }
      }
    }

    // 2. Sculpted edge solids (prism, tube, beads, rings)
    if (!program.hideEdges && meshData.edgeSolids && meshData.edgeSolids.length > 0) {
      for (const solid of meshData.edgeSolids) {
        const solidManifold = solidToManifold(Manifold, Mesh, solid);
        if (solidManifold) parts.push(solidManifold);
      }
    }

    // 3. Sculpted vertex solids (sphere, tangent frame/extrude/pyramid)
    if (!program.hideVertices && meshData.vertexSolids && meshData.vertexSolids.length > 0) {
      for (const solid of meshData.vertexSolids) {
        const solidManifold = solidToManifold(Manifold, Mesh, solid);
        if (solidManifold) parts.push(solidManifold);
      }
    }

    if (parts.length === 0) {
      throw new Error('Aucun solide fermé à fusionner (ajoute des tubes/sphères ou ferme les faces).');
    }

    // Batch boolean union (super fast in Manifold!)
    let combined = parts.length === 1 ? parts[0] : Manifold.union(parts);
    if (parts.length > 1) {
      for (const p of parts) p.delete();
    }
    parts.length = 0;

    // Apply subtractive engraving cutters (mode: carve) via boolean difference
    if (subtractParts.length > 0) {
      const cutter = subtractParts.length === 1 ? subtractParts[0] : Manifold.union(subtractParts);
      if (subtractParts.length > 1) {
        for (const sp of subtractParts) sp.delete();
      }
      subtractParts.length = 0;
      const carved = Manifold.difference(combined, cutter);
      combined.delete();
      cutter.delete();
      combined = carved;
    }

    // Measure polyhedron bounding sphere radius BEFORE pose/accessory so Ø mm stays exact
    let maxR = poseData?.maxRadius || 0;
    if (!(maxR > 1e-6)) {
      const rawMesh = combined.getMesh();
      const vp = rawMesh.vertProperties;
      const np = rawMesh.numProp;
      for (let i = 0; i < vp.length; i += np) {
        const r = Math.hypot(vp[i], vp[i + 1], vp[i + 2]);
        if (r > maxR) maxR = r;
      }
    }

    // Apply calculated pose (Posé / Suspendu) + optional watertight socle / ring
    if (poseData) {
      const { solid: accessorySolid, polyLiftY } = buildPoseAccessory(poseData, poseOptions || {});
      const poseMat = getPoseMatrix4(poseData, polyLiftY);
      const posed = combined.transform(Array.from(poseMat.elements));
      combined.delete();
      combined = posed;

      if (accessorySolid) {
        const accManifold = solidToManifold(Manifold, Mesh, accessorySolid);
        if (accManifold) {
          const merged = Manifold.union([combined, accManifold]);
          combined.delete();
          accManifold.delete();
          combined = merged;
        }
      }

      // Convert Three.js Y-up to 3D-printing Z-up (+90° around X: +Y -> +Z, bed at Z = 0)
      const zUp = combined.rotate([90, 0, 0]);
      combined.delete();
      combined = zUp;
    }

    const targetRadius = diameterMM / 2;
    const scaleFactor = maxR > 1e-6 ? targetRadius / maxR : targetRadius;
    const scaled = combined.scale([scaleFactor, scaleFactor, scaleFactor]);
    combined.delete();

    const outMesh = skipMesh ? null : scaled.getMesh();
    const volumeMM3 = scaled.volume();
    const numTri = scaled.numTri();
    const scaledStatus = scaled.status();
    const isManifold = scaledStatus === 'NoError' || scaledStatus === 0;
    let componentCount = 0;
    if (isManifold && numTri > 0) {
      const comps = scaled.decompose();
      // Manifold.decompose() splits by topological boundary shell:
      // positive-volume shells are solid bodies; negative-volume shells are internal cavities
      // inside a hollow solid. Also ignore microscopic boolean slivers (< 0.01 mm³ / 1e-5 of total).
      const minBodyVol = Math.max(1e-2, Math.abs(volumeMM3) * 1e-5);
      let positiveBodies = 0;
      for (const c of comps) {
        if (c.volume() > minBodyVol) positiveBodies++;
        c.delete();
      }
      componentCount = positiveBodies;
    }
    scaled.delete();

    return {
      vertProperties: outMesh ? outMesh.vertProperties : null,
      triVerts: outMesh ? outMesh.triVerts : null,
      numProp: outMesh ? outMesh.numProp : 3,
      volumeMM3,
      numTri,
      isManifold,
      componentCount,
    };
  } catch (err) {
    for (const p of parts) {
      try { p.delete(); } catch { /* ignore */ }
    }
    for (const sp of subtractParts) {
      try { sp.delete(); } catch { /* ignore */ }
    }
    throw err;
  }
}

/**
 * Evaluate whether the current scene, if exported to STL, is:
 *  - watertight (closed 2-manifold with no omitted open zero-thickness shells)
 *  - connected (single connected 3D component)
 *  - printable (watertight && connected && positive volume)
 */
export async function analyzePrintability(
  meshData,
  program,
  { diameterMM = 80, poseData = null, poseOptions = null } = {}
) {
  const hasOpenShell = Boolean(
    !program?.hideBody &&
      meshData?.isOpen &&
      ((meshData?.faces?.length > 0) || Boolean(meshData?.packedBody))
  );
  if (hasOpenShell) {
    return {
      watertight: false,
      connected: false,
      printable: false,
      componentCount: 0,
      volumeMM3: 0,
      numTri: 0,
      reason: 'Faces ouvertes sans épaisseur (open()) — non étanche.',
    };
  }

  try {
    const res = await buildWatertightManifold(meshData, program, {
      diameterMM,
      poseData,
      poseOptions,
      skipMesh: true,
    });
    const watertight = Boolean(res.isManifold && res.numTri > 0 && res.volumeMM3 > 0);
    const componentCount = res.componentCount || 0;
    const connected = watertight && componentCount === 1;
    const printable = watertight && connected;
    let reason = '';
    if (!watertight) {
      reason = 'Maillage non étanche ou volume nul.';
    } else if (!connected) {
      reason = `Étanche mais non connexe (${componentCount} morceaux séparés).`;
    } else {
      const volCm3 = (res.volumeMM3 / 1000).toFixed(1);
      reason = `Prêt pour l'impression 3D (${volCm3} cm³ · ${res.numTri} triangles · 1 bloc connexe).`;
    }
    return {
      watertight,
      connected,
      printable,
      componentCount,
      volumeMM3: res.volumeMM3,
      numTri: res.numTri,
      reason,
    };
  } catch (err) {
    return {
      watertight: false,
      connected: false,
      printable: false,
      componentCount: 0,
      volumeMM3: 0,
      numTri: 0,
      reason: err?.message || 'Géométrie non manifold / non étanche.',
    };
  }
}

function solidToManifold(Manifold, Mesh, solid) {
  if (!solid) return null;
  let vertProperties;
  let triVerts;
  if (solid.vertProperties && solid.triVerts) {
    if (solid.triVerts.length === 0) return null;
    vertProperties = solid.vertProperties;
    triVerts = solid.triVerts;
  } else {
    if (!solid.faces || solid.faces.length === 0) return null;
    const tris = triangulateFaces(solid.vertices, solid.faces);
    vertProperties = new Float32Array(solid.vertices.length * 3);
    for (let i = 0; i < solid.vertices.length; i++) {
      vertProperties[i * 3] = solid.vertices[i][0];
      vertProperties[i * 3 + 1] = solid.vertices[i][1];
      vertProperties[i * 3 + 2] = solid.vertices[i][2];
    }
    triVerts = new Uint32Array(tris.length * 3);
    for (let i = 0; i < tris.length; i++) {
      triVerts[i * 3] = tris[i].a;
      triVerts[i * 3 + 1] = tris[i].b;
      triVerts[i * 3 + 2] = tris[i].c;
    }
  }
  const mMesh = new Mesh({ numProp: 3, vertProperties, triVerts });
  mMesh.merge();
  const solidManifold = new Manifold(mMesh);
  const st = solidManifold.status();
  if ((st === 'NoError' || st === 0) && solidManifold.numTri() > 0) {
    return solidManifold;
  }
  solidManifold.delete();
  return null;
}
