import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { parseDSL } from '../src/dsl.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { computeGeometrySignature, computePose, buildPoseAccessory } from '../src/poseSolver.js';
import { resolveMaterialProps, createThreeMaterial, MATERIAL_PRESETS } from '../src/materials.js';
import { PolyViewer } from '../src/viewer.js';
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

  assert.ok(Object.keys(MATERIAL_PRESETS).length >= 9);
});

test('12.2 MATERIAL::<name>, SOCLE::material & material(pick(...)) parse and round-trip', () => {
  const src = `
    POLYHEDRA::base = DualGeodesicIcosahedron3
    POLYHEDRA::seed = 42
    PALETTE::pastel = #fbcfe8, #ddd6fe, #bae6fd
    MATERIAL::or_satine = metalness: 0.94, roughness: 0.22, clearcoat: 0.3
    SOCLE::color = #78350f
    SOCLE::material = matte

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
  assert.equal(ast1.socle.material, 'matte');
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
    _addMeshOverlays() {},
    _applyFocusVisuals() {},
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

test('12.4 Material-only edits preserve pose geometry signature & SOCLE::material applies to pedestal', () => {
  const p1 = parseDSL('POLYHEDRA::base = Cube\nface(4) { material(matte)\ncolor(#38bdf8) }');
  const p2 = parseDSL('POLYHEDRA::base = Cube\nSOCLE::material = ceramic\nface(4) { material(metal)\ncolor(#fbbf24) }');
  assert.equal(computeGeometrySignature(p1), computeGeometrySignature(p2));

  const mesh = buildPolyhedronMesh(loadPoly('Cube'), p2);
  const pose = computePose(mesh, p2, 'resting');
  const acc = buildPoseAccessory(pose, { withSocle: true, socle: p2.socle });
  assert.equal(acc.solid.faces[0].material, 'ceramic');
});
