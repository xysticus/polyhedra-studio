import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { analyzePrintability, buildWatertightManifold } from '../src/manifoldBuilder.js';
import { computePose } from '../src/poseSolver.js';
import { supportPose } from '../src/support.js';
import * as THREE from 'three';
import {
  exportManifoldToSTL,
  exportGroupToGLB,
  exportGroupToOBJ,
  buildGLBExportScene,
} from '../src/exporters.js';
import { PolyViewer } from '../src/viewer.js';
import { loadPoly, buildThreeGroupFromMeshData, captureDownload } from './helpers.js';

function assertBinarySTLValid(buf, expectedTris) {
  assert.equal(buf.byteLength, 84 + expectedTris * 50, 'STL byte length must match 84 + 50 * numTris');
  const view = new DataView(buf);
  const numTris = view.getUint32(80, true);
  assert.equal(numTris, expectedTris, 'STL header triangle count mismatch');
  // Spot-check first and last triangle for finite floats
  for (const idx of [0, Math.max(0, numTris - 1)]) {
    const off = 84 + idx * 50;
    for (let f = 0; f < 12; f++) {
      const v = view.getFloat32(off + f * 4, true);
      assert.ok(Number.isFinite(v), `STL tri ${idx} float ${f} is not finite`);
    }
  }
}

test('4.1 STL export (Manifold-3D): Cube watertightness & STL::size cubic volume scaling', async () => {
  const prog50 = parseDSL(`
    POLYHEDRA::base = Cube
    STL::size = 50
    face(4) { color(#38bdf8) }
  `);
  const poly = loadPoly('Cube');
  const mesh = buildPolyhedronMesh(poly, prog50);
  const m50 = await buildWatertightManifold(mesh, prog50, { diameterMM: 50 });
  const m100 = await buildWatertightManifold(mesh, prog50, { diameterMM: 100 });

  assert.equal(m50.isManifold, true);
  assert.equal(m100.isManifold, true);
  assert.ok(m50.volumeMM3 > 0);
  const ratio = m100.volumeMM3 / m50.volumeMM3;
  assert.ok(Math.abs(ratio - 8.0) < 0.05, `Doubling diameter must scale volume by ~8x, got ${ratio}`);

  const downloads = await captureDownload(() => {
    exportManifoldToSTL(m50, 'Cube_manifold.stl');
  });
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].filename, 'Cube_manifold.stl');
  const buf = await downloads[0].blob.arrayBuffer();
  assertBinarySTLValid(buf, m50.numTri);
});

test('4.2 STL export (Manifold-3D): Pierced frames + edges + vertices boolean union', async () => {
  const prog = parseDSL(`
    POLYHEDRA::base = Cube
    STL::size = 80
    face(4) {
      color(#1e3a5f)
      frame(thickness: 0.12, ratio: 0.3, outset: 0.02)
      engrave(motif: star, mode: relief, depth: 0.04, scale: 0.72, color: #fbbf24)
    }
    edges {
      tube(radius: 0.03, segments: 10, color: #38bdf8)
    }
    vertices {
      extrude(sides: 4, radius: 0.08, height: 0.11, scale: 1.0, outset: -0.04, color: #f43f5e)
    }
  `);
  const mesh = buildPolyhedronMesh(loadPoly('Cube'), prog);
  const res = await buildWatertightManifold(mesh, prog, { diameterMM: 80 });
  assert.equal(res.isManifold, true, 'Complex sculpted Cube must be watertight manifold');
  assert.ok(res.numTri > 500);
  assert.ok(res.volumeMM3 > 1000);
});

test('4.3 STL export (Manifold-3D): Engrave carve (boolean subtraction) stays watertight', async () => {
  const progRelief = parseDSL(`
    POLYHEDRA::base = Cube
    STL::size = 80
    face(4) {
      color(#1e3a5f)
      engrave(motif: star, mode: relief, depth: 0.05, scale: 0.72)
    }
  `);
  const progCarve = parseDSL(`
    POLYHEDRA::base = Cube
    STL::size = 80
    face(4) {
      color(#1e3a5f)
      engrave(motif: star, mode: carve, depth: 0.05, scale: 0.72)
    }
  `);
  const poly = loadPoly('Cube');
  const resRelief = await buildWatertightManifold(buildPolyhedronMesh(poly, progRelief), progRelief, { diameterMM: 80 });
  const resCarve = await buildWatertightManifold(buildPolyhedronMesh(poly, progCarve), progCarve, { diameterMM: 80 });

  assert.equal(resRelief.isManifold, true);
  assert.equal(resCarve.isManifold, true);
  assert.ok(
    resCarve.volumeMM3 < resRelief.volumeMM3,
    `Carved volume (${resCarve.volumeMM3}) must be strictly smaller than relief volume (${resRelief.volumeMM3})`
  );
});

test('4.4 STL export (Manifold-3D): Resting (+socle) & Hanging (+ring) poses fused cleanly', async () => {
  const prog = parseDSL(`
    POLYHEDRA::base = Dodecahedron
    STL::size = 80
    face(5) { color(#38bdf8) }
    socle { extrude(height: 0.1a, bevel: 0.04a) }
    table {}
  `);
  const mesh = buildPolyhedronMesh(loadPoly('Dodecahedron'), prog);

  const restPose = await supportPose(mesh, prog);
  const resRest = await buildWatertightManifold(mesh, prog, {
    diameterMM: 80,
    poseData: restPose,
  });
  assert.equal(resRest.isManifold, true, 'Resting pose + socle must be watertight');
  assert.equal(resRest.componentCount, 1);
  // Ø 80 mm is the polyhedron's; the table, far wider, is not printed
  const xs = [];
  for (let i = 0; i < resRest.vertProperties.length; i += resRest.numProp) xs.push(resRest.vertProperties[i]);
  assert.ok(Math.max(...xs) < 60);

  const hangPose = computePose(mesh, prog, 'hanging');
  const resHang = await buildWatertightManifold(mesh, prog, {
    diameterMM: 80,
    poseData: hangPose,
    poseOptions: { withRing: true },
  });
  assert.equal(resHang.isManifold, true, 'Hanging pose + ring must be watertight');
});

test('4.5 GLB export: valid glTF 2.0 binary header, multi-material & smooth normals', async () => {
  const prog = parseDSL(`
    POLYHEDRA::base = TruncatedIcosahedron
    STL::size = 80
    BLENDER::smooth = true
    face(5) { color(#f59e0b) }
    face(6) { color(#38bdf8) }
    edges { tube(radius: 0.015, segments: 8, color: #e2e8f0) }
  `);
  const mesh = buildPolyhedronMesh(loadPoly('TruncatedIcosahedron'), prog);
  const group = buildThreeGroupFromMeshData(mesh, { smooth: true });

  const downloads = await captureDownload(async () => {
    await exportGroupToGLB(group, 'TruncatedIcosahedron.glb', { diameterMM: 80 });
  });
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].filename, 'TruncatedIcosahedron.glb');
  assert.equal(downloads[0].blob.type, 'model/gltf-binary');

  const buf = await downloads[0].blob.arrayBuffer();
  assert.ok(buf.byteLength > 100, 'GLB must be non-empty');
  const view = new DataView(buf);
  const magic = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3)
  );
  assert.equal(magic, 'glTF', 'GLB magic bytes must be "glTF"');
  assert.equal(view.getUint32(4, true), 2, 'GLB version must be 2');
});

test('4.6 OBJ export: valid Wavefront OBJ with sRGB per-vertex colors, normals, and mm scale', async () => {
  const prog = parseDSL(`
    POLYHEDRA::base = Cube
    STL::size = 100
    face(4) { color(#f43f5e) }
  `);
  const mesh = buildPolyhedronMesh(loadPoly('Cube'), prog);
  const group = buildThreeGroupFromMeshData(mesh, { smooth: false });

  const downloads = await captureDownload(() => {
    exportGroupToOBJ(group, 'Cube.obj', { diameterMM: 100 });
  });
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].filename, 'Cube.obj');
  const text = await downloads[0].blob.text();

  assert.match(text, /^# Polyhedra Studio/, 'OBJ header missing');
  assert.match(text, /^o body_0$/m, 'OBJ object group missing');
  assert.match(text, /^v [-\d.]+ [-\d.]+ [-\d.]+ \d\.\d{4} \d\.\d{4} \d\.\d{4}$/m, 'OBJ vertex + sRGB color line missing');
  assert.match(text, /^vn [-\d.]+ [-\d.]+ [-\d.]+$/m, 'OBJ normal line missing');
  assert.match(text, /^f \d+\/\/\d+ \d+\/\/\d+ \d+\/\/\d+$/m, 'OBJ face line missing');
  assert.doesNotMatch(text, /^usemtl\b/m, 'OBJ must not contain orphan usemtl references');

  // Verify scaling: bounding radius should equal diameterMM / 2 = 50 mm
  const vLines = text.split('\n').filter((l) => l.startsWith('v '));
  let maxR = 0;
  for (const l of vLines) {
    const [, x, y, z] = l.split(' ');
    maxR = Math.max(maxR, Math.hypot(Number(x), Number(y), Number(z)));
  }
  assert.ok(Math.abs(maxR - 50) < 0.05, `Expected OBJ bounding radius ~50 mm, got ${maxR}`);
});

test('4.7 .hedra script export: serialize -> re-parse -> identical rebuilt geometry', () => {
  const src = `
    POLYHEDRA::base = Dodecahedron
    STL::size = 90
    face(5) {
      color(#1e3a8a)
      engrave(motif: rosette, mode: relief, depth: 0.032, scale: 0.78, color: #f59e0b)
    }
    edges { tube(radius: 0.02, segments: 10, color: #fbbf24) }
    vertices { sphere(radius: 0.04, segments: 12, color: #fde047) }
  `;
  const p1 = parseDSL(src);
  const exportedText = serializeProgramToDSL(p1);
  const p2 = parseDSL(exportedText);
  const poly = loadPoly('Dodecahedron');
  const m1 = buildPolyhedronMesh(poly, p1);
  const m2 = buildPolyhedronMesh(poly, p2);
  assert.equal(m2.faces.length, m1.faces.length);
  assert.equal(m2.solids.length, m1.solids.length);
  assert.equal(m2.edgeSolids.length, m1.edgeSolids.length);
  assert.equal(m2.vertexSolids.length, m1.vertexSolids.length);
});

test('4.8 PNG export: PolyViewer.capturePNG() & capturePNGBlob() produce valid PNG signature', async () => {
  // Minimal 1x1 valid PNG bytes
  const TINY_PNG_B64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const pngBytes = Buffer.from(TINY_PNG_B64, 'base64');

  let rendered = 0;
  let updated = 0;
  let settled = 0;
  const mockViewer = {
    settleEnvironment() { settled++; },
    controls: { update() { updated++; } },
    scene: {},
    camera: {},
    renderer: {
      render() {
        rendered++;
        assert.equal(settled, rendered); // the studio it reflects is baked before each picture
      },
      domElement: {
        width: 800,
        height: 600,
        toDataURL(mime) {
          assert.equal(mime, 'image/png');
          return `data:image/png;base64,${TINY_PNG_B64}`;
        },
        toBlob(cb, mime) {
          assert.equal(mime, 'image/png');
          cb(new Blob([pngBytes], { type: 'image/png' }));
        },
      },
    },
  };

  const shot = PolyViewer.prototype.capturePNG.call(mockViewer);
  assert.equal(shot.width, 800);
  assert.equal(shot.height, 600);
  assert.equal(shot.base64, TINY_PNG_B64);

  const { blob, width, height } = await PolyViewer.prototype.capturePNGBlob.call(mockViewer);
  assert.equal(width, 800);
  assert.equal(height, 600);
  assert.equal(blob.type, 'image/png');
  const raw = new Uint8Array(await blob.arrayBuffer());
  // PNG magic header: 89 50 4E 47 0D 0A 1A 0A
  assert.deepEqual([...raw.slice(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(rendered, 2);
  assert.equal(updated, 2);
});

test('4.9 Regression: GLB StudioCamera frames entire posed model + socle inside frustum without cropping', () => {
  const prog = parseDSL(`
    POLYHEDRA::base = Rhombicuboctahedron
    STL::size = 80
    face(4) {
      color(#1e3a5f)
      engrave(motif: star, mode: relief, depth: 0.085, scale: 0.95, rotate: 45, color: #fbbf24)
    }
  `);
  const mesh = buildPolyhedronMesh(loadPoly('Rhombicuboctahedron'), prog);
  const pose = computePose(mesh, prog, 'resting');
  const group = buildThreeGroupFromMeshData(mesh, { smooth: false });
  // Simulate resting lift above Y=0
  group.quaternion.copy(pose.quaternion);
  group.position.copy(pose.position);
  group.position.y += 0.16 * pose.maxRadius;

  const targetY = group.position.y;
  const { exportScene } = buildGLBExportScene(group, {
    diameterMM: 80,
    cameraState: {
      position: [2.4, targetY + 1.9, 2.8],
      target: [0, targetY, 0],
      fov: 42,
      aspect: 1,
    },
    lights: prog.lights,
  });

  const cam = exportScene.getObjectByName('StudioCamera');
  assert.ok(cam && cam.isPerspectiveCamera, 'StudioCamera must be present in GLB export scene');
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  // Verify every mesh vertex projects cleanly inside the camera frustum [-1, 1] x [-1, 1]
  const v = new THREE.Vector3();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  exportScene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const pos = obj.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld).project(cam);
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
    }
  });
  assert.ok(minX > -0.95 && maxX < 0.95, `Horizontal crop detected: [${minX.toFixed(2)}, ${maxX.toFixed(2)}]`);
  assert.ok(minY > -0.95 && maxY < 0.95, `Vertical crop detected: [${minY.toFixed(2)}, ${maxY.toFixed(2)}]`);
});

test('4.10 analyzePrintability: detects watertight+connected, disconnected, open shell, and self-intersecting star', async () => {
  // 1. Printable closed Cube
  const pCube = parseDSL('POLYHEDRA::base = Cube\nface(4) { color(#38bdf8) }');
  const mCube = buildPolyhedronMesh(loadPoly('Cube'), pCube);
  const rCube = await analyzePrintability(mCube, pCube, { diameterMM: 60 });
  assert.equal(rCube.watertight, true);
  assert.equal(rCube.connected, true);
  assert.equal(rCube.printable, true);
  assert.equal(rCube.componentCount, 1);

  // 2. Watertight but disconnected (8 floating vertex spheres, body hidden)
  const pFloat = parseDSL('POLYHEDRA::base = Cube\nVIEW::hide_body = true\nvertices { sphere(radius: 0.08, segments: 8) }');
  const mFloat = buildPolyhedronMesh(loadPoly('Cube'), pFloat);
  const rFloat = await analyzePrintability(mFloat, pFloat, { diameterMM: 60 });
  assert.equal(rFloat.watertight, true);
  assert.equal(rFloat.connected, false);
  assert.equal(rFloat.printable, false);
  assert.equal(rFloat.componentCount, 8);

  // 3. Open zero-thickness shell (open())
  const pOpen = parseDSL('POLYHEDRA::base = Cube\nface(4) { inset(0.2)\n open() }');
  const mOpen = buildPolyhedronMesh(loadPoly('Cube'), pOpen);
  const rOpen = await analyzePrintability(mOpen, pOpen, { diameterMM: 60 });
  assert.equal(rOpen.watertight, false);
  assert.equal(rOpen.printable, false);

  // 4. Empty scene (body hidden, no edges/vertices)
  const pEmpty = parseDSL('POLYHEDRA::base = Cube\nVIEW::hide_body = true');
  const mEmpty = buildPolyhedronMesh(loadPoly('Cube'), pEmpty);
  const rEmpty = await analyzePrintability(mEmpty, pEmpty, { diameterMM: 80 });
  assert.equal(rEmpty.watertight, false);
  assert.equal(rEmpty.connected, false);
  assert.equal(rEmpty.printable, false);
});

test('4.11 GLB StudioCamera keeps the tilt of a free rotation (camera up), so that Blender frames as the view does', () => {
  const prog = parseDSL('POLYHEDRA::base = Cube\nface(4) { color(#38bdf8) }');
  const mesh = buildPolyhedronMesh(loadPoly('Cube'), prog);
  const camUpOf = (up) => {
    const group = buildThreeGroupFromMeshData(mesh, { smooth: false });
    const { exportScene } = buildGLBExportScene(group, {
      diameterMM: 80,
      cameraState: { position: [0, 0, 4], target: [0, 0, 0], up, fov: 42, aspect: 1 },
    });
    const cam = exportScene.getObjectByName('StudioCamera');
    cam.updateMatrixWorld(true);
    // the camera's own vertical, in world space
    return new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
  };
  const upright = camUpOf(undefined);
  assert.ok(upright.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-6, 'without up, the camera stays upright');
  const rolled = camUpOf([1, 0, 0]);
  assert.ok(rolled.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6, `rolled camera must keep its up: ${rolled.toArray()}`);
});
