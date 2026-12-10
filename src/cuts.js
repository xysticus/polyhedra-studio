/**
 * begin(subtract): removes shapes from those that precede them on the same face.
 * The engine only records the cutting shapes (`solid.cuts`, `meshData.bodyCuts`); Manifold-3D computes the result here,
 * as plain triangles that keep their colours and materials, for the screen as well as for the exports.
 */

import { triangulateFaces } from './polyEngine.js';

export function hasCuts(meshData) {
  return Boolean(meshData?.bodyCuts?.length || meshData?.solids?.some((s) => s.cuts?.length));
}

/**
 * Same mesh with its cuts made. `cutFailed` tells that a shape could not be cut (open or not watertight): it is left as is.
 */
export function applyCuts(meshData, { Manifold, Mesh }) {
  if (!hasCuts(meshData)) return meshData;

  // One identifier per look (material, colour, rule): Manifold reports it for every resulting triangle
  const looks = [];
  const lookIndex = new Map();
  const lookOf = (t) => {
    const key = JSON.stringify([t.material, t.color, t.ruleKey]);
    if (!lookIndex.has(key)) {
      lookIndex.set(key, looks.length);
      looks.push({ material: t.material, color: t.color, ruleKey: t.ruleKey });
    }
    return lookIndex.get(key);
  };
  const firstId = Manifold.reserveIDs(4096);

  const toManifold = ({ vertices, faces, ruleKey }) => {
    const byLook = new Map();
    for (const t of triangulateFaces(vertices, faces)) {
      const look = lookOf({ ...t, ruleKey: t.ruleKey || ruleKey });
      if (!byLook.has(look)) byLook.set(look, []);
      byLook.get(look).push(t.a, t.b, t.c);
    }
    const triVerts = [];
    const runIndex = [0];
    const runOriginalID = [];
    for (const [look, list] of byLook) {
      for (const i of list) triVerts.push(i);
      runIndex.push(triVerts.length);
      runOriginalID.push(firstId + look);
    }
    const mesh = new Mesh({
      numProp: 3,
      vertProperties: new Float32Array(vertices.flat()),
      triVerts: new Uint32Array(triVerts),
      runIndex: new Uint32Array(runIndex),
      runOriginalID: new Uint32Array(runOriginalID),
    });
    mesh.merge();
    const m = new Manifold(mesh);
    const status = m.status();
    if ((status === 'NoError' || status === 0) && m.numTri() > 0 && m.volume() > 0) return m;
    m.delete();
    return null;
  };

  /** { vertices, faces } of `solid` minus `cuts`, or null if it cannot be computed. */
  const cut = (solid, cuts) => {
    const trash = [];
    const keep = (m) => {
      if (m) trash.push(m);
      return m;
    };
    try {
      const from = keep(toManifold(solid));
      const tools = cuts.map((c) => keep(toManifold(c)));
      if (!from || tools.some((t) => !t)) return null;
      const tool = tools.length > 1 ? keep(Manifold.union(tools)) : tools[0];
      const mesh = keep(from.subtract(tool)).getMesh();
      const vertices = [];
      for (let i = 0; i < mesh.vertProperties.length; i += mesh.numProp) {
        vertices.push([mesh.vertProperties[i], mesh.vertProperties[i + 1], mesh.vertProperties[i + 2]]);
      }
      const faces = [];
      for (let r = 0; r < mesh.runOriginalID.length; r++) {
        const look = looks[mesh.runOriginalID[r] - firstId];
        for (let i = mesh.runIndex[r]; i < mesh.runIndex[r + 1]; i += 3) {
          faces.push({ indices: [mesh.triVerts[i], mesh.triVerts[i + 1], mesh.triVerts[i + 2]], ...look });
        }
      }
      return { vertices, faces };
    } catch {
      return null;
    } finally {
      for (const m of trash) m.delete();
    }
  };

  let cutFailed = false;
  const result = { ...meshData, bodyCuts: [] };
  result.solids = meshData.solids
    .map((solid) => {
      if (!solid.cuts?.length) return solid;
      const { cuts, ...plain } = solid;
      const done = cut(plain, cuts);
      if (!done) cutFailed = true;
      return done ? { ...plain, ...done } : plain;
    })
    .filter((s) => s.faces.length > 0);

  if (meshData.bodyCuts?.length) {
    const done = meshData.isOpen ? null : cut(meshData, meshData.bodyCuts);
    if (done) Object.assign(result, done);
    else cutFailed = true;
  }
  return { ...result, cutFailed };
}
