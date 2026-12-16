import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { computeGeometrySignature } from '../src/poseSolver.js';
import { supportPose } from '../src/support.js';
import {
  resolveMaterialProps,
  createThreeMaterial,
  encodeInlineMaterial,
  parseInlineMaterialKey,
  MATERIAL_PRESETS,
} from '../src/materials.js';
import { PolyViewer } from '../src/viewer.js';
import { buildStudioScene, DEFAULT_KEY_POSITION, ENV_INTENSITY_BASE, envIntensityFor } from '../src/studioEnvironment.js';
import { loadPoly } from './helpers.js';

test('12.1 Built-in PBR presets & aliases resolve cleanly to expected metalness/roughness/transmission', () => {
  const matte = resolveMaterialProps('matte');
  assert.equal(matte.metalness, 0);
  assert.ok(matte.roughness >= 0.8);

  const plastic = resolveMaterialProps('plastic');
  assert.deepEqual(plastic, matte);

  const metal = resolveMaterialProps('metal');
  assert.ok(metal.metalness >= 0.95);
  assert.ok(metal.roughness <= 0.15);

  const glass = resolveMaterialProps('glass');
  assert.ok(glass.transmission >= 0.9);
  assert.ok(glass.ior >= 1.5);

  const ceramic = resolveMaterialProps('ceramic');
  assert.equal(ceramic.clearcoat, 1.0);

  assert.ok(Object.keys(MATERIAL_PRESETS).length >= 13);

  for (const [name, alias] of [
    ['yellow_gold', 'or_jaune'],
    ['white_gold', 'or_blanc'],
    ['rose_gold', 'or_rose'],
    ['rhodium', 'rhodium'],
  ]) {
    const p = resolveMaterialProps(name);
    const pa = resolveMaterialProps(alias);
    assert.equal(p.metalness, 1.0, `${name} must be 100% metallic`);
    assert.ok(p.roughness <= 0.06, `${name} must have mirror jewelry polish`);
    assert.ok(p.clearcoat > 0, `${name} must have specular clearcoat shine`);
    assert.equal(p.color, pa.color, `Alias ${alias} must match ${name}`);
    const threeMat = createThreeMaterial('#000000', name);
    assert.equal(`#${threeMat.color.getHexString()}`, p.color);
  }
});

test('12.2 MATERIAL::<name> & material(pick(...)) parse and round-trip', () => {
  const src = `
    POLYHEDRA::base = DualGeodesicIcosahedron3
    POLYHEDRA::seed = 42
    PALETTE::pastel = #fbcfe8, #ddd6fe, #bae6fd
    MATERIAL::or_satine = metalness: 0.94, roughness: 0.22, clearcoat: 0.3

    face(6) {
      material(matte)
      color(pick(pastel))
    }

    face(*) {
      material(or_satine)
      color(#fbbf24)
    }
  `;
  const ast1 = parseDSL(src);
  assert.deepEqual(ast1.materials.or_satine, { metalness: 0.94, roughness: 0.22, clearcoat: 0.3 });
  assert.equal(ast1.faceRules[0].ops[0].type, 'material');
  assert.equal(ast1.faceRules[0].ops[0].value, 'matte');
  assert.equal(ast1.faceRules[1].ops[0].value, 'or_satine');

  const ast2 = parseDSL(serializeProgramToDSL(ast1));
  assert.deepEqual(ast2, ast1);
});

test('12.3 PolyViewer applies distinct matte vs glossy metallic MeshStandard/PhysicalMaterial per face rule', () => {
  const prog = parseDSL(`
    POLYHEDRA::base = DualGeodesicIcosahedron3
    POLYHEDRA::seed = 42
    PALETTE::pastel = #fbcfe8, #bae6fd
    PALETTE::or = #fbbf24

    face(6) {
      material(matte)
      color(pick(pastel))
    }

    face(*) {
      material(metal)
      color(pick(or))
    }
  `);
  const meshData = buildPolyhedronMesh(loadPoly('DualGeodesicIcosahedron3'), prog);

  const mockViewer = {
    modelGroup: new THREE.Group(),
    smoothOverride: null,
    faceMode: 'flat',
    focusRuleKey: null,
    _addMeshes: PolyViewer.prototype._addMeshes,
    _disposeGroupChildren: PolyViewer.prototype._disposeGroupChildren,
    _addMeshOverlays() {},
    _applyFocusVisuals() {},
    _applyEnvironment() {},
  };
  PolyViewer.prototype.setModel.call(mockViewer, meshData, prog);

  const meshes = mockViewer.modelGroup.children.filter((c) => c.isMesh);
  const matteMesh = meshes.find((m) => m.material.name.startsWith('matte_'));
  const metalMesh = meshes.find((m) => m.material.name.startsWith('metal_'));
  assert.ok(matteMesh, 'Matte pastel mesh must exist');
  assert.ok(metalMesh, 'Glossy metal gold mesh must exist');
  assert.equal(matteMesh.material.metalness, 0);
  assert.ok(matteMesh.material.roughness >= 0.8);
  assert.ok(metalMesh.material.metalness >= 0.95);
  assert.ok(metalMesh.material.roughness <= 0.15);

  // Physical extensions (glass, ceramic) produce MeshPhysicalMaterial
  const glassMat = createThreeMaterial('#bae6fd', 'glass');
  assert.ok(glassMat instanceof THREE.MeshPhysicalMaterial);
  assert.ok(glassMat.transmission >= 0.9);
});

test('12.4 Material-only edits preserve pose geometry signature, and the socle and the table take their material', async () => {
  const p1 = parseDSL('POLYHEDRA::base = Cube\nface(4) { material(matte)\ncolor(#38bdf8) }');
  const p2 = parseDSL('POLYHEDRA::base = Cube\nsocle { material(ceramic) }\ntable { material(brushed) color(hsb(0, 1, 1)) }\nface(4) { material(metal)\ncolor(#fbbf24) }');
  assert.equal(computeGeometrySignature(p1), computeGeometrySignature(p2));

  const { socle, table } = await supportPose(buildPolyhedronMesh(loadPoly('Cube'), p2), p2);
  assert.ok(socle.faces.every((f) => f.material.startsWith('ceramic')));
  assert.ok(table.material.startsWith('brushed'));
  assert.equal(table.color, '#ff0000');
});

test('12.5 Inline PBR encoding, structural suffix stripping & stacking over custom MATERIAL::*', () => {
  assert.equal(encodeInlineMaterial('matte', {}), 'matte');
  const key = encodeInlineMaterial('or_satine', { roughness: 0.256, emissive: 1.444 });
  assert.equal(key, 'or_satine~r=0.26~e=1.44');

  const parsed = parseInlineMaterialKey(`${key}_side`);
  assert.equal(parsed.baseName, 'or_satine');
  assert.deepEqual(parsed.overrides, { roughness: 0.26, emissive: 1.44 });

  const customMats = { or_satine: { metalness: 0.94, roughness: 0.22, clearcoat: 0.3 } };
  const resolved = resolveMaterialProps(`${key}_side`, customMats);
  assert.equal(resolved.metalness, 0.94);
  assert.equal(resolved.clearcoat, 0.3);
  assert.equal(resolved.roughness, 0.26);
  assert.equal(resolved.emissive, 1.44);
});

test('12.6 Inline PBR overrides with rand()/jitter() parse, round-trip & vary continuously per face (lantern)', () => {
  const src = `
    POLYHEDRA::base = Dodecahedron
    POLYHEDRA::seed = 77
    MATERIAL::or_satine = metalness: 0.94, roughness: 0.22

    face(5) {
      color(#fbbf24)
      material(emissive, emissive: rand(0.4, 3.5), roughness: 0.2)
    }

    edges {
      color(#f59e0b)
      material(or_satine, roughness: jitter(0.25, 0.1))
      tube(radius: 0.03)
    }
  `;
  const ast1 = parseDSL(src);
  const fMat = ast1.faceRules[0].ops[1];
  assert.equal(fMat.type, 'material');
  assert.equal(fMat.value, 'emissive');
  assert.deepEqual(fMat.emissive, { expr: 'rand', min: 0.4, max: 3.5, scope: 'element' });
  assert.equal(fMat.roughness, 0.2);

  const ast2 = parseDSL(serializeProgramToDSL(ast1));
  assert.deepEqual(ast2, ast1);

  const meshData = buildPolyhedronMesh(loadPoly('Dodecahedron'), ast1);
  const faceMats = new Set(meshData.faces.map((f) => f.material));
  assert.ok(faceMats.size >= 4, `Expected multiple distinct emissive panels, got ${faceMats.size}`);

  for (const mKey of faceMats) {
    const props = resolveMaterialProps(mKey, ast1.materials);
    assert.ok(props.emissive >= 0.4 && props.emissive <= 3.5, `emissive ${props.emissive} out of [0.4, 3.5]`);
    assert.equal(props.roughness, 0.2);
  }

  // Verify PolyViewer builds distinct emissiveIntensity materials per panel (also exported to GLB)
  const mockViewer = {
    modelGroup: new THREE.Group(),
    smoothOverride: null,
    faceMode: 'flat',
    focusRuleKey: null,
    _addMeshes: PolyViewer.prototype._addMeshes,
    _disposeGroupChildren: PolyViewer.prototype._disposeGroupChildren,
    _addMeshOverlays() {},
    _applyFocusVisuals() {},
    _applyEnvironment() {},
  };
  PolyViewer.prototype.setModel.call(mockViewer, meshData, ast1);
  const emissiveIntensities = new Set(
    mockViewer.modelGroup.children
      .filter((c) => c.isMesh && c.material.emissiveIntensity > 0)
      .map((c) => c.material.emissiveIntensity)
  );
  assert.ok(emissiveIntensities.size >= 4, 'PolyViewer must emit distinct emissive intensities per panel');
});

test('12.7 A neon still shines after another element was highlighted, and in the exports', () => {
  const program = parseDSL('POLYHEDRA::base = Cuboctahedron\nface(3) { material(emissive) color(#ff3366) }\nface(4) { material(matte) color(#336699) }');
  const viewer = Object.assign(Object.create(PolyViewer.prototype), {
    modelGroup: new THREE.Group(), accessoryGroup: new THREE.Group(), poseRoot: new THREE.Group(),
    smoothOverride: null, faceMode: 'flat', focusRuleKey: null, wireframeOverlay: false, verticesOverlay: false, _addMeshes: PolyViewer.prototype._addMeshes,
 _disposeGroupChildren: PolyViewer.prototype._disposeGroupChildren,
 _addMeshOverlays() {},
  });
  viewer.poseRoot.add(viewer.modelGroup);
  viewer.setModel(buildPolyhedronMesh(loadPoly('Cuboctahedron'), program), program);
  const meshes = (group) => {
    const found = [];
    group.traverse((o) => o.isMesh && found.push(o));
    return ['emissive', 'matte'].map((n) => found.find((m) => m.material.name.startsWith(n)).material);
  };
  const check = (group) => {
    const [neon, matte] = meshes(group);
    assert.equal(neon.emissive.getHexString(), 'ff3366');
    assert.equal(neon.emissiveIntensity, MATERIAL_PRESETS.emissive.emissive);
    assert.equal(matte.emissive.getHex(), 0);
  };
  check(viewer.modelGroup);
  const [, matteMesh] = ['emissive', 'matte'].map((n) => viewer.modelGroup.children.find((m) => m.material.name.startsWith(n)));
  viewer.focusRuleKey = matteMesh.userData.ruleKey;
  viewer._syncRenderOverlays();
  assert.notEqual(matteMesh.material.emissive.getHex(), 0);
  check(viewer.getExportGroup());
  viewer.focusRuleKey = null;
  viewer._syncRenderOverlays();
  check(viewer.modelGroup);
});

test('12.8 Metals reflect the whole studio, plastics only part of it, even when a texture moves metalness into a map', () => {
  const program = parseDSL('POLYHEDRA::base = Cuboctahedron\nface(3) { material(metal, rust: 0.5) color(#aaaaaa) }\nface(4) { material(matte) color(#336699) }');
  const envTexture = new THREE.Texture();
  const viewer = Object.assign(Object.create(PolyViewer.prototype), {
    modelGroup: new THREE.Group(), accessoryGroup: new THREE.Group(), poseRoot: new THREE.Group(), envTexture,
    smoothOverride: null, faceMode: 'flat', focusRuleKey: null, wireframeOverlay: false, verticesOverlay: false, _addMeshes: PolyViewer.prototype._addMeshes,
 _disposeGroupChildren: PolyViewer.prototype._disposeGroupChildren,
 _addMeshOverlays() {},
  });
  viewer.setModel(buildPolyhedronMesh(loadPoly('Cuboctahedron'), program), program);
  const byName = (n) => viewer.modelGroup.children.find((m) => m.material.name.startsWith(n)).material;
  const metal = byName('metal');
  const matte = byName('matte');
  assert.equal(metal.envMap, envTexture);
  assert.equal(matte.envMap, envTexture);
  assert.equal(metal.envMapIntensity, envIntensityFor(MATERIAL_PRESETS.metal.metalness));
  assert.equal(matte.envMapIntensity, ENV_INTENSITY_BASE);
  assert.ok(metal.envMapIntensity > matte.envMapIntensity);
});

test('12.9 The studio reflected in the 3D view is the one of the Blender render: gradient and three softboxes', () => {
  const scene = buildStudioScene();
  const meshes = scene.children.filter((o) => o.isMesh);
  assert.equal(meshes.length, 4);
  const [sky, key] = meshes;
  assert.deepEqual(key.position.toArray(), DEFAULT_KEY_POSITION);
  // dark below the horizon, a bright band above it
  const pos = sky.geometry.attributes.position;
  const col = sky.geometry.attributes.color;
  const at = (h) => {
    let best = 0;
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) / 50 - h) < Math.abs(pos.getY(best) / 50 - h)) best = i;
    return col.getX(best);
  };
  assert.ok(at(-0.5) < 0.1 && at(0.52) > 0.7);
  const moved = buildStudioScene({ keyPosition: [-4, 6, 5] });
  assert.equal(moved.children[1].position.x, -4);
});

test('12.10 Smooth glass is smoothed by angle: its plates keep flat tops, other plates stay fully smoothed', () => {
  const program = parseDSL(`POLYHEDRA::base = Cuboctahedron
BLENDER::smooth = true
face(3) { material(glass) color(#f59e0b) extrude(height: 0.12, scale: 1) }
face(4) { material(matte) color(#336699) extrude(height: 0.12, scale: 1) }`);
  const viewer = Object.assign(Object.create(PolyViewer.prototype), {
    modelGroup: new THREE.Group(), accessoryGroup: new THREE.Group(), poseRoot: new THREE.Group(),
    smoothOverride: null, faceMode: 'flat', focusRuleKey: null, wireframeOverlay: false, verticesOverlay: false, _addMeshes: PolyViewer.prototype._addMeshes,
 _disposeGroupChildren: PolyViewer.prototype._disposeGroupChildren,
 _addMeshOverlays() {},
  });
  viewer.setModel(buildPolyhedronMesh(loadPoly('Cuboctahedron'), program), program);
  const mesh = (n) => viewer.modelGroup.children.find((m) => m.isMesh && m.material.name.startsWith(n));
  const glass = mesh('glass');
  const matte = mesh('matte');
  assert.equal(matte.geometry.index !== null, true, 'opaque plates: shared, averaged normals');
  assert.equal(glass.geometry.index, null, 'glass plates: normals by angle');
  // the top of a plate stays flat: every normal of a triangle lying in the top plane points the same way
  const pos = glass.geometry.attributes.position;
  const nor = glass.geometry.attributes.normal;
  const v = (a, i) => new THREE.Vector3().fromBufferAttribute(a, i);
  let checked = 0;
  for (let t = 0; t < pos.count; t += 3) {
    const face = new THREE.Triangle(v(pos, t), v(pos, t + 1), v(pos, t + 2)).getNormal(new THREE.Vector3());
    const angles = [0, 1, 2].map((k) => v(nor, t + k).angleTo(face));
    if (angles.every((a) => a < 0.6)) {
      for (const a of angles) assert.ok(a < 1e-3, `a plate top keeps its face normal (${a})`);
      checked++;
    }
  }
  assert.ok(checked > 0);
});
