/**
 * Manifold-3D (WASM) watertight CSG builder for 3D printing.
 * Unions the closed polyhedron mesh + edge tubes + vertex spheres into a single
 * guaranteed-manifold solid ready for STL export and slicing.
 */

import Module from 'manifold-3d';
import * as THREE from 'three';
import { triangulateFaces } from './polyEngine.js';
import { applyCuts, hasCuts } from './cuts.js';
import { countCrossingTriangles } from './selfCrossing.js';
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

/** Triangles of a solid (or of the body), as they are: [x, y, z] corners, three by three. */
function rawTriangles(solid) {
  const out = [];
  if (solid.vertProperties && solid.triVerts) {
    const vp = solid.vertProperties;
    for (const i of solid.triVerts) out.push([vp[i * 3], vp[i * 3 + 1], vp[i * 3 + 2]]);
  } else if (solid.faces?.length) {
    for (const { a, b, c } of triangulateFaces(solid.vertices, solid.faces)) out.push(solid.vertices[a], solid.vertices[b], solid.vertices[c]);
  }
  return out;
}

/**
 * Build the STL solid: the union (Manifold-3D) of the body, the face pieces, the edge and the vertex pieces.
 *
 * What cannot be fused, because it is not a closed volume (an open body, a piece that does not close), is not
 * lost: its triangles are added as they are, and `loose` tells which kind of element they come from. The STL then
 * has everything the 3D view shows, but is not one closed volume; its user and their slicer decide what to do.
 */
export async function buildWatertightManifold(
  meshData,
  program,
  { diameterMM = 80, poseData = null, poseOptions = null, skipMesh = false } = {}
) {
  const wasm = await getManifoldModule();
  const { Manifold } = wasm;
  meshData = applyCuts(meshData, wasm);
  let parts = [];
  let subtractParts = [];
  const looseTris = []; // corners of the triangles that could not be fused
  const loose = { body: 0, faces: 0, edges: 0, vertices: 0 };
  const keepLoose = (solid, kind) => {
    const tris = rawTriangles(solid);
    if (!tris.length) return;
    looseTris.push(...tris);
    loose[kind]++;
  };
  let crossingTriangles = 0; // in the pieces that are fused: Manifold does not see them
  const add = (solid, kind, list = parts) => {
    const m = solidToManifold(wasm, solid);
    if (!m) return keepLoose(solid, kind);
    list.push(m);
    crossingTriangles += countCrossingTriangles(rawTriangles(solid));
  };

  // Fuses what addParts() gives, then carves it (engrave with mode: carve); null when nothing closes
  const fuse = () => {
    if (!parts.length) {
      for (const sp of subtractParts) sp.delete();
      subtractParts = [];
      return null;
    }
    // Batch boolean union (super fast in Manifold!)
    let solid = parts.length === 1 ? parts[0] : Manifold.union(parts);
    if (parts.length > 1) for (const p of parts) p.delete();
    parts = [];
    if (subtractParts.length > 0) {
      const cutter = subtractParts.length === 1 ? subtractParts[0] : Manifold.union(subtractParts);
      if (subtractParts.length > 1) for (const sp of subtractParts) sp.delete();
      subtractParts = [];
      const carved = Manifold.difference(solid, cutter);
      solid.delete();
      cutter.delete();
      solid = carved;
    }
    return solid;
  };
  const addParts = (meshData, program) => {
    // 1. Main polyhedron body
    if (!program.hideBody) {
      const body = meshData.packedBody || (meshData.faces?.length ? meshData : null);
      if (body && meshData.isOpen) keepLoose(body, 'body');
      else if (body) add(body, 'body');
    }

    // 1b. Pieces made on the faces (frame(), detached extrusions, engrave() relief / carve)
    if (!program.hideBody) {
      for (const solid of meshData.solids || []) {
        if (solid.booleanOp === 'subtract') {
          const m = solidToManifold(wasm, solid);
          if (m) subtractParts.push(m); // a cutter that does not close cannot cut anything
        } else add(solid, 'faces');
      }
    }

    // 2. Edge pieces (prism, tube, beads, rings)
    if (!program.hideEdges) for (const solid of meshData.edgeSolids || []) add(solid, 'edges');

    // 3. Vertex pieces (sphere, frame / extrude / pyramid on the vertex)
    if (!program.hideVertices) for (const solid of meshData.vertexSolids || []) add(solid, 'vertices');
  };

  try {
    addParts(meshData, program);
    if (parts.length === 0 && looseTris.length === 0) {
      throw new Error('Rien à exporter : le modèle est vide.');
    }

    let combined = fuse();

    // Measure polyhedron bounding sphere radius BEFORE pose/accessory so Ø mm stays exact
    let maxR = poseData?.maxRadius || 0;
    if (!(maxR > 1e-6)) {
      if (combined) {
        const rawMesh = combined.getMesh();
        const vp = rawMesh.vertProperties;
        const np = rawMesh.numProp;
        for (let i = 0; i < vp.length; i += np) maxR = Math.max(maxR, Math.hypot(vp[i], vp[i + 1], vp[i + 2]));
      }
      for (const v of looseTris) maxR = Math.max(maxR, Math.hypot(...v));
    }
    const targetRadius = diameterMM / 2;
    const scaleFactor = maxR > 1e-6 ? targetRadius / maxR : targetRadius;

    // Same placing for the loose triangles: pose, then Z up, then scale
    const place = new THREE.Matrix4();
    let accessory = null;

    // Apply the pose, on its socle or under its ring; the table is never printed
    if (poseData) {
      const poseMat = getPoseMatrix4(poseData);
      place.premultiply(poseMat).premultiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      if (combined) {
        const posed = combined.transform(Array.from(poseMat.elements));
        combined.delete();
        combined = posed;
      }
      const { solid: ring } = buildPoseAccessory(poseData, poseOptions || {});
      if (ring) accessory = solidToManifold(wasm, ring);
      else if (poseData.socle) {
        // the socle is already in place: its loose triangles are brought back among those of the model
        const first = looseTris.length;
        addParts(poseData.socle, {});
        const back = poseMat.clone().invert();
        for (let i = first; i < looseTris.length; i++) looseTris[i] = new THREE.Vector3(...looseTris[i]).applyMatrix4(back).toArray();
        accessory = fuse();
      }
      if (accessory) {
        if (combined) {
          const merged = Manifold.union([combined, accessory]);
          combined.delete();
          accessory.delete();
          combined = merged;
        } else combined = accessory;
      }

      // Convert Three.js Y-up to 3D-printing Z-up (+90° around X: +Y -> +Z, bed at Z = 0)
      if (combined) {
        const zUp = combined.rotate([90, 0, 0]);
        combined.delete();
        combined = zUp;
      }
    }
    place.premultiply(new THREE.Matrix4().makeScale(scaleFactor, scaleFactor, scaleFactor));

    let outMesh = null;
    let volumeMM3 = 0;
    let numTri = 0;
    let isManifold = looseTris.length === 0;
    let componentCount = 0;
    let cavityCount = 0; // closed voids inside the solid
    if (combined) {
      const scaled = combined.scale([scaleFactor, scaleFactor, scaleFactor]);
      combined.delete();
      outMesh = skipMesh ? null : scaled.getMesh();
      volumeMM3 = scaled.volume();
      numTri = scaled.numTri();
      const scaledStatus = scaled.status();
      isManifold &&= scaledStatus === 'NoError' || scaledStatus === 0;
      if ((scaledStatus === 'NoError' || scaledStatus === 0) && numTri > 0) {
        const comps = scaled.decompose();
        // Manifold.decompose() splits by topological boundary shell:
        // positive-volume shells are solid bodies; negative-volume shells are internal cavities
        // inside a hollow solid. Also ignore microscopic boolean slivers (< 0.01 mm³ / 1e-5 of total).
        const minBodyVol = Math.max(1e-2, Math.abs(volumeMM3) * 1e-5);
        for (const c of comps) {
          if (c.volume() > minBodyVol) componentCount++;
          else if (c.volume() < -minBodyVol) cavityCount++;
          c.delete();
        }
      }
      scaled.delete();
    }

    let vertProperties = outMesh ? outMesh.vertProperties : null;
    let triVerts = outMesh ? outMesh.triVerts : null;
    const numProp = outMesh ? outMesh.numProp : 3;
    if (!skipMesh && looseTris.length) {
      // the loose triangles follow those of the solid, each with corners of its own
      const first = vertProperties ? vertProperties.length / numProp : 0;
      const vp = new Float32Array(first * 3 + looseTris.length * 3);
      for (let i = 0; i < first; i++) for (let k = 0; k < 3; k++) vp[i * 3 + k] = vertProperties[i * numProp + k];
      const v = new THREE.Vector3();
      looseTris.forEach((c, i) => {
        v.set(c[0], c[1], c[2]).applyMatrix4(place);
        vp.set([v.x, v.y, v.z], (first + i) * 3);
      });
      const tv = new Uint32Array((triVerts?.length || 0) + looseTris.length);
      if (triVerts) tv.set(triVerts);
      for (let i = 0; i < looseTris.length; i++) tv[(triVerts?.length || 0) + i] = first + i;
      vertProperties = vp;
      triVerts = tv;
    }

    return {
      vertProperties,
      triVerts,
      numProp: looseTris.length && !skipMesh ? 3 : numProp,
      volumeMM3,
      numTri: numTri + looseTris.length / 3,
      isManifold,
      componentCount,
      loose,
      looseTriangles: looseTris.length / 3,
      cavityCount,
      crossingTriangles,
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
 * Facts about the STL the model would give, each one that MeshLab or a slicer can check (see docs/etude-export-stl.md):
 *  - closed: everything is fused into closed volumes; otherwise `looseTriangles` are written as they are
 *  - componentCount: separate solid pieces; cavityCount: closed voids inside them
 *  - crossingTriangles: triangles of a fused piece that pass through the same piece (Manifold does not see them)
 *
 * `watertight`, `connected` and `printable` are kept for the command line, the MCP server and the tests:
 * printable = closed, without crossing triangles, in one piece. It is not a promise that the model prints well:
 * walls, overhangs and material are for the user and their slicer to judge.
 */
export async function analyzePrintability(
  meshData,
  program,
  { diameterMM = 80, poseData = null, poseOptions = null } = {}
) {
  try {
    const res = await buildWatertightManifold(meshData, program, {
      diameterMM,
      poseData,
      poseOptions,
      skipMesh: true,
    });
    const closed = Boolean(res.isManifold && res.numTri > 0 && res.volumeMM3 > 0);
    const watertight = closed && !res.crossingTriangles;
    const componentCount = closed ? res.componentCount || 0 : 0;
    const connected = watertight && componentCount === 1;
    const facts = [
      closed ? 'volume fermé' : `${res.looseTriangles} triangles hors volume`,
      ...(closed ? [`${componentCount} pièce${componentCount > 1 ? 's' : ''}`] : []),
      ...(res.cavityCount ? [`${res.cavityCount} cavité${res.cavityCount > 1 ? 's' : ''}`] : []),
      ...(res.crossingTriangles ? [`${res.crossingTriangles} triangles qui se croisent`] : []),
      ...(closed ? [`${(res.volumeMM3 / 1000).toFixed(1)} cm³`] : []),
      `${res.numTri} triangles`,
    ];
    return {
      closed,
      looseTriangles: res.looseTriangles,
      cavityCount: res.cavityCount,
      crossingTriangles: res.crossingTriangles,
      watertight,
      connected,
      printable: connected,
      componentCount,
      volumeMM3: res.volumeMM3,
      numTri: res.numTri,
      reason: `${facts.join(' · ')}.`,
    };
  } catch (err) {
    return {
      closed: false,
      looseTriangles: 0,
      cavityCount: 0,
      crossingTriangles: 0,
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

function solidToManifold({ Manifold, Mesh }, solid) {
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
  let solidManifold;
  try {
    solidManifold = new Manifold(mMesh);
  } catch {
    return null; // not a closed volume: see buildWatertightManifold()
  }
  const st = solidManifold.status();
  if ((st === 'NoError' || st === 0) && solidManifold.numTri() > 0) {
    return solidManifold;
  }
  solidManifold.delete();
  return null;
}
