import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { parseDSL } from '../src/dsl.js';
import { buildPolyhedronMesh, computeDual, summarizePolyhedron } from '../src/polyEngine.js';
import { computePose, computeGeometrySignature, buildPoseAccessory, getPoseMatrix4 } from '../src/poseSolver.js';
import { buildWatertightManifold, analyzePrintability } from '../src/manifoldBuilder.js';
import { parseMcCooey } from '../src/mccooey.js';
import { registerCustomSvgMotif, listCustomSvgMotifs } from '../src/engraveMotifs.js';
import { loadPoly, assertMeshDataValid } from './helpers.js';

test('5.1 Pose solver: resting & hanging modes across Cube, Dodecahedron, and stellated Cube', () => {
  const cases = [
    { id: 'Cube', code: 'POLYHEDRA::base = Cube\nface(4) { color(#38bdf8) }' },
    { id: 'Dodecahedron', code: 'POLYHEDRA::base = Dodecahedron\nface(5) { color(#38bdf8) }' },
    { id: 'StellatedCube', code: 'POLYHEDRA::base = Cube\nface(4) { pyramid(0.6) }' },
  ];

  for (const c of cases) {
    const prog = parseDSL(c.code);
    const mesh = buildPolyhedronMesh(loadPoly(prog.base), prog);

    const rest = computePose(mesh, prog, 'resting');
    assert.equal(rest.mode, 'resting', `${c.id}: resting mode`);
    assert.ok(rest.quaternion && Number.isFinite(rest.quaternion.x), `${c.id}: resting quaternion`);
    assert.ok(rest.supportVerticesCount >= 3, `${c.id}: resting must have >= 3 support points`);
    assert.ok(rest.stabilityMargin > 0, `${c.id}: resting stabilityMargin must be > 0`);

    const hang = computePose(mesh, prog, 'hanging');
    assert.equal(hang.mode, 'hanging', `${c.id}: hanging mode`);
    assert.ok(hang.quaternion && Number.isFinite(hang.quaternion.x), `${c.id}: hanging quaternion`);
    assert.equal(hang.supportVerticesCount, 1, `${c.id}: hanging has 1 attachment vertex`);
  }
});

test('5.2 computeGeometrySignature: ignores color-only changes, detects geometric changes', () => {
  const p1 = parseDSL(`
    POLYHEDRA::base = Cube
    face(4) {
      color(#1e3a5f)
      extrude(height: 0.2, scale: 0.7, color: #38bdf8)
    }
  `);
  const p2SameGeom = parseDSL(`
    POLYHEDRA::base = Cube
    BLENDER::smooth = true
    STL::size = 120
    face(4) {
      color(#f43f5e)
      extrude(height: 0.2, scale: 0.7, color: #fbbf24)
    }
  `);
  const p3DiffGeom = parseDSL(`
    POLYHEDRA::base = Cube
    face(4) {
      color(#1e3a5f)
      extrude(height: 0.35, scale: 0.7, color: #38bdf8)
    }
  `);

  assert.equal(computeGeometrySignature(p1), computeGeometrySignature(p2SameGeom));
  assert.notEqual(computeGeometrySignature(p1), computeGeometrySignature(p3DiffGeom));
});

test('5.3 Topological Dual: Cube <-> Octahedron, Dodecahedron <-> Icosahedron, Tetrahedron self-dual', () => {
  const cubeDual = summarizePolyhedron(computeDual(loadPoly('Cube')));
  assert.equal(cubeDual.vertexCount, 6);
  assert.equal(cubeDual.faceCount, 8);

  const dodecaDual = summarizePolyhedron(computeDual(loadPoly('Dodecahedron')));
  assert.equal(dodecaDual.vertexCount, 12);
  assert.equal(dodecaDual.faceCount, 20);

  const tetraDual = summarizePolyhedron(computeDual(loadPoly('Tetrahedron')));
  assert.equal(tetraDual.vertexCount, 4);
  assert.equal(tetraDual.faceCount, 4);
});

test('5.4 McCooey parser: .txt and .html formats with constants & error handling', () => {
  const tetraTXT = `
Tetrahedron
C0 = 0.5
V0 = ( C0,  C0,  C0)
V1 = ( C0, -C0, -C0)
V2 = (-C0,  C0, -C0)
V3 = (-C0, -C0,  C0)
Faces:
{ 0, 1, 2 }
{ 0, 3, 1 }
{ 0, 2, 3 }
{ 1, 3, 2 }
`;
  const polyTxt = parseMcCooey(tetraTXT);
  assert.equal(polyTxt.name, 'Tetrahedron');
  assert.equal(polyTxt.vertices.length, 4);
  assert.equal(polyTxt.faces.length, 4);
  // Normalized unit radius
  const r0 = Math.hypot(...polyTxt.vertices[0]);
  assert.ok(Math.abs(r0 - 1.0) < 1e-5, `Expected unit radius ~1, got ${r0}`);

  const tetraHTML = `
<HTML><HEAD><TITLE>MiniTetra</TITLE></HEAD><BODY>
<INPUT class="Constants" value="0.5">
<INPUT class="Vertices" value="C0 C0 C0, C0 -C0 -C0, -C0 C0 -C0, -C0 -C0 C0">
<INPUT class="Faces" value="0 1 2, 0 3 1, 0 2 3, 1 3 2">
</BODY></HTML>
`;
  const polyHtml = parseMcCooey(tetraHTML);
  assert.equal(polyHtml.name, 'MiniTetra');
  assert.equal(polyHtml.vertices.length, 4);
  assert.equal(polyHtml.faces.length, 4);

  assert.throws(() => parseMcCooey('<HTML><BODY>empty</BODY></HTML>'), /Vertices introuvable/);
  // a file that is not a polyhedron is refused, instead of giving an empty one
  assert.throws(() => parseMcCooey('rien'), /Ni sommets ni faces/);
});

test('5.5 Engrave motifs: all 6 built-in motifs (relief & carve) on 3/4/5/6-gons', () => {
  const motifs = ['rosette', 'star', 'sun', 'rings', 'spiral', 'flower'];
  const poly = loadPoly('Rhombicosidodecahedron'); // has 3, 4, and 5-gons

  for (const motif of motifs) {
    for (const mode of ['relief', 'carve']) {
      const prog = parseDSL(`
        POLYHEDRA::base = Rhombicosidodecahedron
        face(*) {
          color(#1e293b)
          engrave(motif: ${motif}, mode: ${mode}, depth: 0.03, scale: 0.72, color: #f59e0b)
        }
      `);
      const mesh = buildPolyhedronMesh(poly, prog);
      assertMeshDataValid(mesh, { label: `motif:${motif}:${mode}` });
    }
  }
});

test('5.6 Engrave transforms (rotate, scale, outset, depth) & custom SVG registry API', () => {
  assert.ok(Array.isArray(listCustomSvgMotifs()), 'listCustomSvgMotifs returns an array');
  const prog = parseDSL(`
    POLYHEDRA::base = Cube
    face(4) {
      color(#1e293b)
      engrave(motif: star, mode: relief, depth: 0.06, scale: 0.85, rotate: 45, outset: 0.02, color: #fbbf24)
    }
  `);
  const mesh = buildPolyhedronMesh(loadPoly('Cube'), prog);
  assertMeshDataValid(mesh, { label: 'engrave-transforms' });
  assert.ok(mesh.solids.length >= 6, 'Engraving on Cube must produce at least 6 relief solids');
});

test('5.7 Custom SOCLE::color, diameter, and thickness apply to pedestal, stay watertight, and keep pose signature', async () => {
  const baseCode = `
    POLYHEDRA::base = Cube
    STL::size = 80
    face(4) { color(#1e3a5f) }
  `;
  const customSocleCode = `
    POLYHEDRA::base = Cube
    STL::size = 80
    SOCLE::color = #7c2d12
    SOCLE::diameter = 1.8
    SOCLE::thickness = 0.25
    face(4) { color(#1e3a5f) }
  `;

  const pBase = parseDSL(baseCode);
  const pSocle = parseDSL(customSocleCode);

  // SOCLE::* changes must not invalidate calculated resting pose
  assert.equal(computeGeometrySignature(pBase), computeGeometrySignature(pSocle));

  const mesh = buildPolyhedronMesh(loadPoly('Cube'), pSocle);
  const pose = computePose(mesh, pSocle, 'resting');

  const accDefault = buildPoseAccessory(pose, { withSocle: true });
  const accCustom = buildPoseAccessory(pose, { withSocle: true, socle: pSocle.socle });

  assert.equal(accCustom.solid.faces[0].color, '#7c2d12');
  const maxYCustom = Math.max(...accCustom.solid.vertices.map((v) => v[1]));
  const maxYDefault = Math.max(...accDefault.solid.vertices.map((v) => v[1]));
  assert.ok(Math.abs(maxYCustom - 0.25 * pose.maxRadius) < 1e-4, 'Custom socle thickness mismatch');
  assert.ok(maxYCustom > maxYDefault, 'Custom socle should be thicker than default');

  const maxRCustom = Math.max(...accCustom.solid.vertices.map((v) => Math.hypot(v[0], v[2])));
  assert.ok(
    Math.abs(maxRCustom - (1.8 / 2) * pose.maxRadius * 1.08) < 1e-3,
    'Custom socle bottom radius mismatch'
  );

  const manifold = await buildWatertightManifold(mesh, pSocle, {
    diameterMM: 80,
    poseData: pose,
    poseOptions: { withSocle: true, socle: pSocle.socle },
  });
  assert.equal(manifold.isManifold, true, 'Custom socle must fuse watertight in Manifold-3D');
});

test('5.8 Regression: high-poly spiked RhombicTriacontahedron rests on multiple ground contacts (not 1 tip)', () => {
  const prog = parseDSL(`# Triacontaèdre rhombique (Catalan) : 2 types de sommets (degré 3 et degré 5)
# Sommets de degré 5 = rosaces percées + pointes | Degré 3 = boutons chanfreinés
POLYHEDRA::base = RhombicTriacontahedron
BLENDER::smooth = true

face(4) {
  color(#1e293b)
  frame(thickness: 0.08, outset: -0.07, ratio: 0.28, bevel: 0.015, innerColor: #0f172a)
}

edges {
  tube(radius: 0.016, segments: 10, color: #64748b)
}

vertices(5) {
  frame(radius: 0.16, thickness: 0.06, outset: -0.02, ratio: 0.38, round: 2, roundSize: 0.4, bevel: 0.012, color: #f59e0b)
  pyramid(radius: 0.08, height: 0.16, outset: 0.03, twist: 36, steps: 6, bevel: 0.02, color: #fde047)
}

vertices(3) {
  extrude(radius: 0.10, height: 0.07, scale: 0.85, outset: 0.01, round: 2, roundSize: 0.35, bevel: 0.014, color: #38bdf8)
}`);
  const mesh = buildPolyhedronMesh(loadPoly(prog.base), prog);
  const pose = computePose(mesh, prog, 'resting');

  const mat = getPoseMatrix4(pose, 0);
  const touching = [];
  const collect = (verts) => {
    for (const v of verts) {
      const p = new THREE.Vector3(v[0], v[1], v[2]).applyMatrix4(mat);
      if (p.y < 0.005) touching.push(p);
    }
  };
  for (const s of mesh.solids || []) collect(s.vertices);
  for (const s of mesh.edgeSolids || []) collect(s.vertices);
  for (const s of mesh.vertexSolids || []) collect(s.vertices);

  assert.ok(touching.length >= 3, `Expected >= 3 ground contact vertices, got ${touching.length}`);
  let maxSpread = 0;
  for (let i = 0; i < touching.length; i++) {
    for (let j = i + 1; j < touching.length; j++) {
      const d = Math.hypot(touching[i].x - touching[j].x, touching[i].z - touching[j].z);
      if (d > maxSpread) maxSpread = d;
    }
  }
  assert.ok(maxSpread > pose.maxRadius * 0.5, `Ground footprint too narrow (${maxSpread.toFixed(3)}) — balancing on 1 tip`);
});

test('5.9 Regression: mixing outset!=0 extrude with outset=0 extrudes auto-closes solids and stays watertight & connected', async () => {
  const prog = parseDSL(`
    POLYHEDRA::base = TruncatedCuboctahedron
    VIEW::hide_edges = true

    face(4) {
      color(#80b649)
      extrude(height: 0.22, scale: 1, outset: -0.13)
    }

    face(6) {
      color(#38bdf8)
      extrude(height: 0.07, scale: 1)
    }

    face(8) {
      color(#f472b6)
      extrude(height: 0.07, scale: 1)
    }

    vertices {
      sphere(radius: 0.062, segments: 16, color: #fbbf24)
    }
  `);
  const mesh = buildPolyhedronMesh(loadPoly('TruncatedCuboctahedron'), prog);
  assert.equal(mesh.faces.length, 0, 'No open shell faces should remain when all extrudes become closed solids');
  assert.equal(mesh.solids.length, 26, 'All 26 faces (12+8+6) must emit closed extrude solids');

  const check = await analyzePrintability(mesh, prog, { diameterMM: 80 });
  assert.equal(check.watertight, true, `Expected watertight, got: ${check.reason}`);
  assert.equal(check.connected, true, `Expected 1 connected component, got ${check.componentCount}`);
  assert.equal(check.printable, true, `Expected printable, got: ${check.reason}`);
  assert.equal(check.componentCount, 1);
});

test('5.10 Chained extrude -> hollow on open shell auto-closes base into watertight printable solid', async () => {
  const prog = parseDSL(`
    POLYHEDRA::base = SmallDodecicosidodecahedron
    face(5) {
      color(#38bdf8)
      frame(thickness: 0.12, ratio: 0.32)
    }
    face(3) {
      color(#f59e0b)
      extrude(height: 0.12, scale: 1)
      hollow(ratio: 0.29, depth: 0.04, scale: 0.85)
    }
    face(10) { hide() }
    edges { tube(radius: 0.016, segments: 10, color: #64748b) }
  `);
  const mesh = buildPolyhedronMesh(loadPoly('SmallDodecicosidodecahedron'), prog);
  assert.equal(mesh.faces.length, 0, 'Chained extrude->hollow on open shell should promote to closed solids');
  assert.equal(mesh.solids.length, 32, '12 frames + 20 extruded-hollowed triangles');

  const check = await analyzePrintability(mesh, prog, { diameterMM: 80 });
  assert.equal(check.watertight, true, `Expected watertight, got: ${check.reason}`);
  assert.equal(check.connected, true, `Expected 1 connected component, got ${check.componentCount}`);
  assert.equal(check.printable, true, `Expected printable, got: ${check.reason}`);
});
