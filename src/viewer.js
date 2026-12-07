/**
 * Three.js interactive studio viewer for polyhedron constructions.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { triangulateFaces } from './polyEngine.js';

export class PolyViewer {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f172a');

    this.camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.05, 100);
    this.camera.position.set(2.4, 1.9, 2.8);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 1.2;

    // Studio 3-point lighting
    const hemi = new THREE.HemisphereLight('#e0f2fe', '#1e293b', 0.85);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#ffffff', 1.6);
    key.position.set(4, 6, 5);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight('#93c5fd', 0.65);
    fill.position.set(-5, 2, -3);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight('#fde68a', 0.55);
    rim.position.set(0, -5, -4);
    this.scene.add(rim);

    this.modelGroup = new THREE.Group();
    this.modelGroup.name = 'PolyhedronModel';
    this.scene.add(this.modelGroup);

    this.wireframeOverlay = false;
    this.smoothOverride = null; // null = follow program.smooth, boolean = user override

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    this._animate();
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  setAutoRotate(enabled) {
    this.controls.autoRotate = enabled;
  }

  setWireframe(enabled) {
    this.wireframeOverlay = enabled;
    this.modelGroup.traverse((obj) => {
      if (obj.isMesh && obj.userData.isWireOverlay) {
        obj.visible = enabled;
      }
    });
  }

  setSmooth(enabled) {
    this.smoothOverride = enabled;
  }

  setModel(meshData, program) {
    // Dispose old meshes
    while (this.modelGroup.children.length > 0) {
      const child = this.modelGroup.children[0];
      this.modelGroup.remove(child);
      child.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }

    // 1. Main body + independent thick frame solids grouped by material/color
    if (!program.hideBody) {
      const byMat = new Map();
      const addMeshFaces = (verts, faces) => {
        if (!faces || faces.length === 0) return;
        const tris = triangulateFaces(verts, faces);
        for (const t of tris) {
          const key = `${t.material}__${t.color}`;
          if (!byMat.has(key)) byMat.set(key, { material: t.material, color: t.color, positions: [] });
          const arr = byMat.get(key).positions;
          const va = verts[t.a];
          const vb = verts[t.b];
          const vc = verts[t.c];
          arr.push(va[0], va[1], va[2], vb[0], vb[1], vb[2], vc[0], vc[1], vc[2]);
        }
      };

      addMeshFaces(meshData.vertices, meshData.faces);
      if (meshData.solids) {
        for (const solid of meshData.solids) {
          addMeshFaces(solid.vertices, solid.faces);
        }
      }

      const useSmooth = this.smoothOverride !== null ? this.smoothOverride : Boolean(program.smooth);

      for (const group of byMat.values()) {
        const positions = new Float32Array(group.positions);
        let geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        if (useSmooth) {
          geom = mergeVertices(geom, 1e-4);
        }
        geom.computeVertexNormals();

        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(group.color),
          roughness: useSmooth ? 0.48 : 0.38,
          metalness: useSmooth ? 0.06 : 0.12,
          flatShading: !useSmooth,
          side: meshData.isOpen && (!meshData.solids || meshData.solids.length === 0) ? THREE.DoubleSide : THREE.FrontSide,
        });
        mat.name = group.material;

        const mesh = new THREE.Mesh(geom, mat);
        mesh.name = group.material;
        this.modelGroup.add(mesh);

        // Optional wireframe overlay
        const wireMat = new THREE.MeshBasicMaterial({
          color: '#0f172a',
          wireframe: true,
          transparent: true,
          opacity: 0.3,
        });
        const wireMesh = new THREE.Mesh(geom, wireMat);
        wireMesh.userData.isWireOverlay = true;
        wireMesh.visible = this.wireframeOverlay;
        this.modelGroup.add(wireMesh);
      }
    }

    // 2. Sculpted edge solids (prism, tube, beads, rings) batched by material/color/shading
    if (!program.hideEdges && meshData.edgeSolids && meshData.edgeSolids.length > 0) {
      const useSmoothGlobal = this.smoothOverride !== null ? this.smoothOverride : Boolean(program.smooth);
      const edgeByMat = new Map();

      for (const solid of meshData.edgeSolids) {
        const smooth = useSmoothGlobal || Boolean(solid.smoothHint);
        const tris = triangulateFaces(solid.vertices, solid.faces);
        for (const t of tris) {
          const key = `${t.material}__${t.color}__${smooth ? 1 : 0}`;
          if (!edgeByMat.has(key)) {
            edgeByMat.set(key, { material: t.material, color: t.color, smooth, positions: [] });
          }
          const arr = edgeByMat.get(key).positions;
          const va = solid.vertices[t.a];
          const vb = solid.vertices[t.b];
          const vc = solid.vertices[t.c];
          arr.push(va[0], va[1], va[2], vb[0], vb[1], vb[2], vc[0], vc[1], vc[2]);
        }
      }

      const edgeGroup = new THREE.Group();
      edgeGroup.name = 'EdgeSolids';

      for (const group of edgeByMat.values()) {
        const positions = new Float32Array(group.positions);
        let geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        if (group.smooth) {
          geom = mergeVertices(geom, 1e-4);
        }
        geom.computeVertexNormals();

        const edgeMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(group.color),
          roughness: group.smooth ? 0.3 : 0.34,
          metalness: 0.32,
          flatShading: !group.smooth,
        });
        edgeMat.name = group.material;

        const mesh = new THREE.Mesh(geom, edgeMat);
        mesh.name = group.material;
        edgeGroup.add(mesh);

        const wireMat = new THREE.MeshBasicMaterial({
          color: '#0f172a',
          wireframe: true,
          transparent: true,
          opacity: 0.25,
        });
        const wireMesh = new THREE.Mesh(geom, wireMat);
        wireMesh.userData.isWireOverlay = true;
        wireMesh.visible = this.wireframeOverlay;
        edgeGroup.add(wireMesh);
      }

      this.modelGroup.add(edgeGroup);
    }

    // 3. Sculpted vertex solids (sphere, tangent frame/extrude/pyramid) batched by material/color/shading
    if (!program.hideVertices && meshData.vertexSolids && meshData.vertexSolids.length > 0) {
      const useSmoothGlobal = this.smoothOverride !== null ? this.smoothOverride : Boolean(program.smooth);
      const vertByMat = new Map();

      for (const solid of meshData.vertexSolids) {
        const smooth = useSmoothGlobal || Boolean(solid.smoothHint);
        const tris = triangulateFaces(solid.vertices, solid.faces);
        for (const t of tris) {
          const key = `${t.material}__${t.color}__${smooth ? 1 : 0}`;
          if (!vertByMat.has(key)) {
            vertByMat.set(key, { material: t.material, color: t.color, smooth, positions: [] });
          }
          const arr = vertByMat.get(key).positions;
          const va = solid.vertices[t.a];
          const vb = solid.vertices[t.b];
          const vc = solid.vertices[t.c];
          arr.push(va[0], va[1], va[2], vb[0], vb[1], vb[2], vc[0], vc[1], vc[2]);
        }
      }

      const vertGroup = new THREE.Group();
      vertGroup.name = 'VertexSolids';

      for (const group of vertByMat.values()) {
        const positions = new Float32Array(group.positions);
        let geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        if (group.smooth) {
          geom = mergeVertices(geom, 1e-4);
        }
        geom.computeVertexNormals();

        const vertMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(group.color),
          roughness: group.smooth ? 0.28 : 0.34,
          metalness: 0.38,
          flatShading: !group.smooth,
        });
        vertMat.name = group.material;

        const mesh = new THREE.Mesh(geom, vertMat);
        mesh.name = group.material;
        vertGroup.add(mesh);

        const wireMat = new THREE.MeshBasicMaterial({
          color: '#0f172a',
          wireframe: true,
          transparent: true,
          opacity: 0.25,
        });
        const wireMesh = new THREE.Mesh(geom, wireMat);
        wireMesh.userData.isWireOverlay = true;
        wireMesh.visible = this.wireframeOverlay;
        vertGroup.add(wireMesh);
      }

      this.modelGroup.add(vertGroup);
    }
  }

  getExportGroup() {
    // Clone without wireframe overlay helper meshes
    const exportGroup = new THREE.Group();
    exportGroup.name = 'PolyhedronExport';
    for (const child of this.modelGroup.children) {
      if (child.userData?.isWireOverlay) continue;
      const cloned = child.clone(true);
      const toRemove = [];
      cloned.traverse((obj) => {
        if (obj.userData?.isWireOverlay) toRemove.push(obj);
      });
      for (const obj of toRemove) obj.parent?.remove(obj);
      exportGroup.add(cloned);
    }
    return exportGroup;
  }
}
