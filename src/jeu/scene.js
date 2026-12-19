/**
 * Three.js 3D viewport for the construction game.
 * - Builds ONE mesh per piece (and ONE core mesh) up front, then only mutates position & quaternion.
 * - Each piece owns an eye socket group positioned at piece.hole.position along piece.hole.axis,
 *   so eyes move and rotate with their piece automatically.
 * - Every plugged eye tracks the exact same world-space 3D point (cursor or camera), with clamped gaze.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createStudioEnvironment } from '../studioEnvironment.js';
import { studioAtTime, viewLamps } from '../studio.js';
import { gameStudio } from './gameStudio.js';
import { computePolygonNormal } from '../mccooey.js';
import { computePose } from '../poseSolver.js';
import { buildPiece } from './pieces.js';
import { pieceOn } from './arrangement.js';
import { createAccessoryGroup, disposeAccessoryGroup } from './accessories.js';
import { createPlaymat, createPlayroomPanorama } from './decor.js';
import {
  buildMovePlan,
  clampedLocalGaze,
  mat3ToThreeElements,
  pieceMaxRadius,
  pieceMinHeight,
  swapProfile,
  turnProfile,
} from './motion.js';

const PART_ORDER = ['top', 'bevel', 'side', 'bottom', 'hole'];

const TYPE_COLORS = [
  0x1e9bd7, // squares: bright playful cyan-blue
  0xf59e0b, // triangles: warm amber
  0x10b981, // extra fallback
  0xec4899,
];

const SELECT_EMISSIVE = new THREE.Color(0xfef08a);
const COMPAT_EMISSIVE = new THREE.Color(0x4ade80);
const EYE_SEL_EMISSIVE = new THREE.Color(0xfbbf24);
const ZERO_EMISSIVE = new THREE.Color(0x000000);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

function buildCoreGeometry(poly) {
  const positions = [];
  for (const face of poly.faces) {
    const a = poly.vertices[face[0]];
    for (let i = 1; i < face.length - 1; i++) {
      const b = poly.vertices[face[i]];
      const c = poly.vertices[face[i + 1]];
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  // Slightly shrink core so it sits cleanly behind piece bottoms with no z-fighting
  geom.scale(0.992, 0.992, 0.992);
  return geom;
}

/**
 * Build a single non-indexed BufferGeometry for one piece with 5 material groups:
 * 0: top (smooth shell normals from piece.normals)
 * 1: bevel (flat face normals)
 * 2: side (flat face normals)
 * 3: bottom (flat face normals)
 * 4: hole (flat face normals)
 */
function buildPieceGeometry(piece) {
  const buckets = new Map(PART_ORDER.map((p) => [p, []]));
  for (const f of piece.faces) {
    const b = buckets.get(f.part) || buckets.get('side');
    b.push(f.indices);
  }

  const positions = [];
  const normals = [];
  const geom = new THREE.BufferGeometry();
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const fn = new THREE.Vector3();

  let cursor = 0;
  PART_ORDER.forEach((part, matIdx) => {
    const tris = buckets.get(part);
    const start = cursor;
    for (const [ia, ib, ic] of tris) {
      const pa = piece.vertices[ia];
      const pb = piece.vertices[ib];
      const pc = piece.vertices[ic];
      positions.push(pa[0], pa[1], pa[2], pb[0], pb[1], pb[2], pc[0], pc[1], pc[2]);

      if (part === 'top' && piece.normals[ia] && piece.normals[ib] && piece.normals[ic]) {
        const na = piece.normals[ia];
        const nb = piece.normals[ib];
        const nc = piece.normals[ic];
        normals.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
      } else {
        va.set(pa[0], pa[1], pa[2]);
        vb.set(pb[0], pb[1], pb[2]);
        vc.set(pc[0], pc[1], pc[2]);
        ab.subVectors(vb, va);
        ac.subVectors(vc, va);
        fn.crossVectors(ab, ac).normalize();
        normals.push(fn.x, fn.y, fn.z, fn.x, fn.y, fn.z, fn.x, fn.y, fn.z);
      }
      cursor += 3;
    }
    geom.addGroup(start, cursor - start, matIdx);
  });

  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.computeBoundingSphere();
  return geom;
}

const WHITE_COLOR = new THREE.Color(0xffffff);

const STEEL_BALL_MAT = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  metalness: 0.85,
  roughness: 0.06,
  envMapIntensity: 2.6,
  emissive: 0x1e293b,
  emissiveIntensity: 0.2,
  clearcoat: 1.0,
  clearcoatRoughness: 0.02,
});

function applyPieceColor(mats, hex) {
  const base = new THREE.Color(hex);
  mats[0].color.copy(base);
  mats[1].color.copy(base).lerp(WHITE_COLOR, 0.12);
  mats[2].color.copy(base).multiplyScalar(0.88);
  mats[3].color.copy(base).multiplyScalar(0.82);
  mats[4].color.copy(base).multiplyScalar(0.76);
  if (mats[5]) mats[5].color.copy(base).multiplyScalar(0.28);
}

function makePieceMaterials(hex) {
  const mats = [
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0.02, clearcoat: 0.9, clearcoatRoughness: 0.06 }),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0.02, clearcoat: 0.65 }),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0.02, clearcoat: 0.35 }),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.02, clearcoat: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 }),
  ];
  applyPieceColor(mats, hex);
  return mats;
}

function createEyeRig(radius) {
  const socket = new THREE.Group();
  socket.name = 'EyeRig';

  const blackMat = new THREE.MeshPhysicalMaterial({
    color: 0x111827,
    roughness: 0.22,
    metalness: 0.04,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
  });

  // Short cross peg recessed into the hole
  const peg = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.32, radius * 0.32, radius * 0.5, 12), blackMat);
  peg.rotation.x = Math.PI / 2;
  peg.position.z = -radius * 0.2;
  socket.add(peg);

  // Flat black backing disc + raised black bezel rim
  const backDisc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.04, radius * 1.06, radius * 0.16, 32), blackMat);
  backDisc.rotation.x = Math.PI / 2;
  backDisc.position.z = radius * 0.06;
  socket.add(backDisc);

  const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.0, radius * 0.085, 12, 32), blackMat);
  bezel.position.z = radius * 0.14;
  socket.add(bezel);

  // Flat warm-white painted floor visible through the clear dome
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.94, 32),
    new THREE.MeshStandardMaterial({ color: 0xf4f3ed, roughness: 0.45, metalness: 0.0 })
  );
  floor.position.z = radius * 0.148;
  socket.add(floor);

  // Painted iris ring + pupil sliding on the flat floor (clamped inside the bezel)
  const gazeZ = radius * 0.162;
  const gazePivot = new THREE.Group();
  gazePivot.position.set(0, 0, gazeZ);
  socket.add(gazePivot);

  const irisMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4, metalness: 0.0 });
  const iris = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.56, 28), irisMat);
  gazePivot.add(iris);

  const pupil = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.39, 28),
    new THREE.MeshBasicMaterial({ color: 0x0b0f19 })
  );
  pupil.position.z = 0.003;
  gazePivot.add(pupil);

  // Crisp painted white catchlight dot
  const glint = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.095, 12),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  glint.position.set(radius * 0.22, radius * 0.17, 0.006);
  gazePivot.add(glint);

  // True low spherical cap (unscaled) whose rim meets the black bezel flush at zBase
  const zBase = radius * 0.14;
  const capBaseR = radius * 0.96;
  const capH = radius * 0.34;
  const sphereR = (capBaseR * capBaseR + capH * capH) / (2 * capH);
  const thetaMax = Math.asin(capBaseR / sphereR);
  const domeMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.2,
    roughness: 0.03,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.5,
    reflectivity: 1.0,
    depthWrite: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(sphereR, 36, 20, 0, Math.PI * 2, 0, thetaMax), domeMat);
  dome.rotation.x = Math.PI / 2;
  dome.position.z = zBase - (sphereR - capH);
  dome.userData.isEyeDome = true;
  socket.add(dome);

  // Selection ring (shown only when this eye is selected to be moved or removed)
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide });
  const selectRing = new THREE.Mesh(new THREE.RingGeometry(radius * 1.14, radius * 1.38, 32), ringMat);
  selectRing.position.z = radius * 0.08;
  selectRing.visible = false;
  socket.add(selectRing);

  socket.visible = false;
  return { socket, sclera: dome, gazePivot, gazeZ, maxSlide: radius * 0.34, irisMat, selectRing };
}

export class GameScene {
  constructor(container, { poly, shell, seats, onPieceClick, onPieceRightClick = null, onPieceWheel = null }) {
    this.container = container;
    this.poly = poly;
    this.seats = seats;
    this.onPieceClick = onPieceClick;
    this.onPieceRightClick = onPieceRightClick;
    this.onPieceWheel = onPieceWheel;

    // the studio of the game, read as the studio reads a model's (src/studio.js)
    const isDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    this.theme = isDark ? 'dark' : 'light';
    const stage = studioAtTime(gameStudio(isDark));
    const lamps = viewLamps(stage);
    this.envGradient = stage.gradient;
    this._reflections = stage.reflections;

    this.scene = new THREE.Scene();
    this._studioBackground = new THREE.Color(stage.background);
    this.scene.background = this._studioBackground;
    this._playmat = null;
    this._playroom = null;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.05, 80);
    this.camera.position.set(4.0, 2.8, 5.2);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = stage.exposure;
    container.appendChild(this.renderer.domElement);

    // the studio that plastics and metals reflect, if the studio of the game has reflections
    this._env = null;
    if (stage.reflections > 0) {
      try {
        this._env = createStudioEnvironment(this.renderer, { theme: stage.gradient, keyPosition: lamps.key.position });
        this.scene.environment = this._env;
        this.scene.environmentIntensity = stage.reflections;
      } catch {
        // Fallback safely if PMREM is unavailable
      }
    }

    const hemi = new THREE.HemisphereLight(lamps.hemi.sky, lamps.hemi.ground, lamps.hemi.intensity);
    this.scene.add(hemi);
    this.hemiLight = hemi;
    const lamp = (role) => {
      const light = new THREE.DirectionalLight(lamps[role].color, lamps[role].intensity);
      light.position.set(...lamps[role].position);
      this.scene.add(light);
      return light;
    };
    this.keyLight = lamp('key');
    this.fillLight = lamp('fill');
    this.rimLight = lamp('rim');

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 14;
    this.controls.target.set(0, 0.15, 0);
    this.controls.update();

    this.showAxes = true;
    this._axesDir = new THREE.Vector3();
    this._axesViewport = new THREE.Vector2();
    this._initAxesGizmo();

    this.root = new THREE.Group();
    this.scene.add(this.root);

    // Pieces extend all the way down from the outer shell to one central shiny steel sphere (no dark polyhedron frame)
    const CORE_SCALE = 0.42;
    const innerPoly = {
      ...poly,
      vertices: poly.vertices.map((v) => [v[0] * CORE_SCALE, v[1] * CORE_SCALE, v[2] * CORE_SCALE]),
    };
    let coreInradius = Infinity;
    for (const face of innerPoly.faces) {
      const nArr = computePolygonNormal(innerPoly.vertices, face);
      const v0 = innerPoly.vertices[face[0]];
      const d = Math.abs(nArr[0] * v0[0] + nArr[1] * v0[1] + nArr[2] * v0[2]);
      if (d < coreInradius) coreInradius = d;
    }
    const coreBallR = Math.max(0.18, coreInradius * 1.008);
    const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(coreBallR, 44, 32), STEEL_BALL_MAT);
    coreMesh.name = 'CoreSteelBall';
    this.root.add(coreMesh);

    // Build ONE mesh + group + eye rig + hole indicator per piece (never rebuilt during play)
    this.piecesData = [];
    this.pieceGroups = [];
    this.pieceMaterials = [];
    this.defaultPieceColors = [];
    this.homeNormals = [];
    this.eyeRigs = [];
    this.accSlots = [];
    this.holeHints = [];
    this.pickTargets = [];

    let globalMaxR = 0;
    let globalMinH = Infinity;

    for (let i = 0; i < innerPoly.faces.length; i++) {
      const data = buildPiece(innerPoly, shell, i, { gap: 0.0045, bevel: 0.005 });
      this.piecesData.push(data);

      const nArr = computePolygonNormal(innerPoly.vertices, innerPoly.faces[i]);
      const homeN = new THREE.Vector3(nArr[0], nArr[1], nArr[2]).normalize();
      this.homeNormals.push(homeN);

      globalMaxR = Math.max(globalMaxR, pieceMaxRadius(data));
      globalMinH = Math.min(globalMinH, pieceMinHeight(data, nArr));

      const group = new THREE.Group();
      group.name = `Piece_${i + 1}`;

      const typeIdx = seats.typeOf[i];
      const defaultHex = TYPE_COLORS[typeIdx % TYPE_COLORS.length];
      this.defaultPieceColors.push(defaultHex);
      const mats = makePieceMaterials(defaultHex);
      this.pieceMaterials.push(mats);

      const mesh = new THREE.Mesh(buildPieceGeometry(data), mats.slice(0, 5));
      mesh.userData.pieceIndex = i;
      group.add(mesh);
      this.pickTargets.push(mesh);

      if (data.hole) {
        const { position, axis, radius, depth } = data.hole;
        const axisVec = new THREE.Vector3(axis[0], axis[1], axis[2]).normalize();
        // Align socket frame with world axes (Y upright, or Z when near poles) so cross sockets and plugs match neutral axes
        const refAxis = Math.abs(axisVec.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
        const tangentY = refAxis.clone().addScaledVector(axisVec, -refAxis.dot(axisVec)).normalize();
        const tangentX = new THREE.Vector3().crossVectors(tangentY, axisVec).normalize();
        const socketQuat = new THREE.Quaternion().setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(tangentX, tangentY, axisVec)
        );

        // Recessed '+' cross socket (croisillon) at the bottom of the shallow circular disc recess
        const crossGroup = new THREE.Group();
        crossGroup.position.set(position[0], position[1], position[2]).addScaledVector(axisVec, -depth + 0.0025);
        crossGroup.quaternion.copy(socketQuat);
        const barLen = radius * 1.08;
        const barW = radius * 0.3;
        const barH = 0.005;
        const bar1 = new THREE.Mesh(new THREE.BoxGeometry(barLen, barW, barH), mats[5]);
        const bar2 = new THREE.Mesh(new THREE.BoxGeometry(barW, barLen, barH), mats[5]);
        crossGroup.add(bar1, bar2);
        group.add(crossGroup);

        // Eye rig mounted on the piece's own hole so it moves/rotates automatically with the piece
        const eyeRadius = Math.max(0.11, Math.min(radius * 2.15, 0.165));
        const rig = createEyeRig(eyeRadius);
        rig.socket.position.set(position[0], position[1], position[2]);
        rig.socket.quaternion.copy(socketQuat);
        rig.basePos = new THREE.Vector3(position[0], position[1], position[2]);
        rig.axisVec = axisVec.clone();
        rig.sclera.userData.pieceIndex = i;
        this.pickTargets.push(rig.sclera);
        group.add(rig.socket);
        this.eyeRigs.push(rig);

        // Accessory socket aligned to the same hole (+Z outward)
        const accSocket = new THREE.Group();
        accSocket.position.set(position[0], position[1], position[2]);
        accSocket.quaternion.copy(socketQuat);
        accSocket.visible = false;
        group.add(accSocket);
        this.accSlots.push({
          socket: accSocket,
          basePos: new THREE.Vector3(position[0], position[1], position[2]),
          axisVec: axisVec.clone(),
          radius,
          type: null,
          group: null,
          mat: null,
        });

        // Subtle glowing ring to highlight empty holes in "Yeux" and "Accessoires" modes
        const hint = new THREE.Mesh(
          new THREE.RingGeometry(radius * 0.9, radius * 1.45, 24),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
        );
        hint.position.set(position[0], position[1], position[2]).addScaledVector(axisVec, 0.008);
        hint.quaternion.copy(socketQuat);
        hint.visible = false;
        group.add(hint);
        this.holeHints.push(hint);
      } else {
        this.eyeRigs.push(null);
        this.accSlots.push(null);
        this.holeHints.push(null);
      }

      this.pieceGroups.push(group);
      this.root.add(group);
    }

    this.globalMaxR = globalMaxR || 1.5;
    // Clearance lift guaranteeing a piece completely clears its neighbors before rotating
    this.clearLift = Math.max(0.95, globalMaxR - globalMinH + 0.18);

    this.arrangement = null;
    this.activeMoves = [];
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerInside = false;
    this.lookTarget = new THREE.Vector3(0, 0, 6);
    this.manualLookTarget = null;
    this._lookPlane = new THREE.Plane();
    this._planeNormal = new THREE.Vector3();
    this._tmpVec = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpMat4 = new THREE.Matrix4();
    this._downPos = null;

    this._bindEvents();
    this._lastTime = performance.now();
    this._raf = requestAnimationFrame((now) => this._tick(now));
  }

  _bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('pointerdown', (e) => {
      if (e.button === 0 || e.button === 2) {
        this._downPos = { x: e.clientX, y: e.clientY, button: e.button };
      }
    });
    dom.addEventListener('pointerup', (e) => {
      const start = this._downPos;
      this._downPos = null;
      if (!start || e.button !== start.button) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 5) return;
      this._updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const targets = [...this.pickTargets];
      for (const slot of this.accSlots) {
        if (slot && slot.socket.visible) targets.push(slot.socket);
      }
      const hits = this.raycaster.intersectObjects(targets, true);
      const hitPiece = hits.length > 0 && hits[0].object.userData.pieceIndex !== undefined ? hits[0].object.userData.pieceIndex : null;
      if (e.button === 2) {
        this.onPieceRightClick?.(hitPiece, e.shiftKey);
      } else {
        this.onPieceClick?.(hitPiece);
      }
    });
    dom.addEventListener('pointermove', (e) => {
      this.pointerInside = true;
      this._updatePointer(e);
    });
    dom.addEventListener('pointerleave', () => {
      this.pointerInside = false;
    });
    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this._placeSquareFrame();
    };
    window.addEventListener('resize', this._onResize);

    // Capture-phase wheel listener so scrolling over an accessory resizes it instead of zooming OrbitControls
    this._onWheel = (e) => {
      if (!this.onPieceWheel || !this.arrangement || this.renderPaused) return;
      this._updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const targets = [];
      for (const slot of this.accSlots) {
        if (slot && slot.socket.visible) targets.push(slot.socket);
      }
      if (targets.length === 0) return;
      const hits = this.raycaster.intersectObjects(targets, true);
      if (hits.length === 0) return;
      const hitPiece = hits[0].object.userData.pieceIndex;
      if (hitPiece !== undefined && this.arrangement.accessories?.[hitPiece]) {
        if (this.onPieceWheel(hitPiece, e.deltaY)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    };
    this.renderer.domElement.addEventListener('wheel', this._onWheel, { capture: true, passive: false });
  }

  setDecor({ floor = 'none', background = 'studio', rest = true, freeTilt = [0, 0, 0] } = {}) {
    const hadFloor = this._floorMode && this._floorMode !== 'none';
    this._floorMode = floor;
    this._restOnFloor = Boolean(rest);
    this._freeTilt = Array.isArray(freeTilt) && freeTilt.length === 3 ? [...freeTilt] : [0, 0, 0];
    if (this._playmat) {
      this.scene.remove(this._playmat.group);
      this._playmat.dispose();
      this._playmat = null;
    }
    if (floor === 'puzzle' || floor === 'road') {
      // Playmat top sits exactly at y = 0; updateFloorPose() rests the model onto y = 0
      this._playmat = createPlaymat(floor, 0);
      this.scene.add(this._playmat.group);
    }
    this.updateFloorPose(hadFloor !== (floor !== 'none'));

    if (background === 'playroom') {
      if (!this._playroom) this._playroom = createPlayroomPanorama(this.renderer);
      this.scene.background = this._playroom.texture;
      this.scene.backgroundBlurriness = 0.04;
      this.scene.backgroundIntensity = 0.85;
      if (this._playroom.envMap) this.scene.environment = this._playroom.envMap;
      this.scene.environmentIntensity = 1;
      this._bgMode = 'playroom';
    } else {
      this.scene.background = this._studioBackground;
      this.scene.backgroundBlurriness = 0;
      this.scene.backgroundIntensity = 1;
      // the studio's own, or none: not the room's any more
      this.scene.environment = this._env;
      this.scene.environmentIntensity = this._reflections;
      this._bgMode = 'studio';
    }
  }

  /** Collect visible pieces (and accessories) in `this.root` local space for poseSolver.computePose. */
  _collectPoseSolids() {
    this.root.updateMatrixWorld(true);
    const invRoot = this.root.matrixWorld.clone().invert();
    const solids = [];
    const arr = this.arrangement;
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    for (let i = 0; i < this.piecesData.length; i++) {
      const data = this.piecesData[i];
      const place = arr?.places?.[i] ?? { seat: i, turn: 0 };
      q.copy(this._quatFor(i, place.seat, place.turn));
      const vertices = data.vertices.map(([x, y, z]) => {
        v.set(x, y, z).applyQuaternion(q);
        return [v.x, v.y, v.z];
      });
      // poseSolver/triangulateFaces expects { indices } objects (data.faces already has them)
      solids.push({ vertices, faces: data.faces });

      // Include plugged accessory mesh so the character can stand on its feet
      const slot = this.accSlots[i];
      if (slot?.socket.visible && slot.group) {
        const pieceGroup = this.pieceGroups[i];
        const prevPos = pieceGroup.position.clone();
        const prevQuat = pieceGroup.quaternion.clone();
        pieceGroup.position.set(0, 0, 0);
        pieceGroup.quaternion.copy(q);
        pieceGroup.updateMatrixWorld(true);
        slot.group.traverse((obj) => {
          if (!obj.isMesh || !obj.geometry) return;
          const pos = obj.geometry.getAttribute('position');
          if (!pos) return;
          const m = invRoot.clone().multiply(obj.matrixWorld);
          const accVerts = [];
          for (let k = 0; k < pos.count; k++) {
            v.fromBufferAttribute(pos, k).applyMatrix4(m);
            accVerts.push([v.x, v.y, v.z]);
          }
          const accFaces = [];
          const idx = obj.geometry.index;
          if (idx) {
            for (let k = 0; k < idx.count; k += 3) accFaces.push({ indices: [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)] });
          } else {
            for (let k = 0; k < pos.count; k += 3) accFaces.push({ indices: [k, k + 1, k + 2] });
          }
          if (accFaces.length > 0) solids.push({ vertices: accVerts, faces: accFaces });
        });
        pieceGroup.position.copy(prevPos);
        pieceGroup.quaternion.copy(prevQuat);
        pieceGroup.updateMatrixWorld(true);
      }
    }
    return solids;
  }

  /** Rest the model onto the playmat at y = 0 using the parent project's exact pose solver. */
  updateFloorPose(recenterCamera = false) {
    if (!this._floorMode || this._floorMode === 'none') {
      this.root.quaternion.identity();
      this.root.position.set(0, 0, 0);
      if (recenterCamera) this.controls.target.set(0, 0.15, 0);
      return;
    }
    const solids = this._collectPoseSolids();
    if (this._restOnFloor) {
      const pose = computePose({ solids }, { hideBody: false }, 'resting');
      this.root.quaternion.copy(pose.quaternion);
      this.root.position.copy(pose.position);
      if (recenterCamera) {
        const midY = (pose.boundsY?.max || this.globalMaxR * 2) * 0.45;
        this.controls.target.set(0, midY, 0);
      }
    } else {
      const [rx, ry, rz] = this._freeTilt || [0, 0, 0];
      const euler = new THREE.Euler(
        THREE.MathUtils.degToRad(rx),
        THREE.MathUtils.degToRad(ry),
        THREE.MathUtils.degToRad(rz),
        'YXZ'
      );
      this.root.quaternion.setFromEuler(euler);
      const tmp = new THREE.Vector3();
      let minY = Infinity;
      let maxY = -Infinity;
      for (const s of solids) {
        for (const pt of s.vertices) {
          tmp.set(pt[0], pt[1], pt[2]).applyQuaternion(this.root.quaternion);
          if (tmp.y < minY) minY = tmp.y;
          if (tmp.y > maxY) maxY = tmp.y;
        }
      }
      this.root.position.set(0, Number.isFinite(minY) ? -minY : 0, 0);
      if (recenterCamera && Number.isFinite(minY) && Number.isFinite(maxY)) {
        this.controls.target.set(0, (maxY - minY) * 0.45, 0);
      }
    }
  }

  /** Show or hide the centered 1:1 square photo/film frame guide (matching viewer.js). */
  setSquareFrame(enabled) {
    const next = Boolean(enabled);
    if (next === Boolean(this._squareFrameOn)) return;
    this._squareFrameOn = next;
    this._squareFrame ??= Object.assign(document.createElement('div'), { className: 'film-frame' });
    this._squareFrame.remove();
    if (next) this.container.append(this._squareFrame);
    this._placeSquareFrame();
  }

  _placeSquareFrame() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    let zoom = 1;
    if (this._squareFrameOn && this._squareFrame && w && h) {
      const side = Math.min(w, h) * 0.94;
      this._squareFrame.style.width = `${side}px`;
      this._squareFrame.style.height = `${side}px`;
      zoom = w >= h ? 0.94 : 0.94 * (w / h);
    }
    if (this.camera.zoom !== zoom) {
      this.camera.zoom = zoom;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Return { aspect: 1, fov, position, up, target } matching the centered square frame. */
  getSquarePicture() {
    return {
      aspect: 1,
      fov: this.camera.fov,
      position: this.camera.position.toArray(),
      up: this.camera.up.toArray(),
      target: this.controls.target.toArray(),
    };
  }

  /** Draw the centered square crop of the current WebGL canvas onto `targetCanvas` (or return a new data URL). */
  blitSquareTo(ctx, outSize) {
    const src = this.renderer.domElement;
    const cw = src.width;
    const ch = src.height;
    const crop = Math.round(Math.min(cw, ch) * (this._squareFrameOn ? 0.94 : 1));
    const sx = Math.round((cw - crop) * 0.5);
    const sy = Math.round((ch - crop) * 0.5);
    ctx.drawImage(src, sx, sy, crop, crop, 0, 0, outSize, outSize);
  }

  captureSquarePNG(outSize = 1024) {
    this.capturePNG();
    const out = document.createElement('canvas');
    out.width = outSize;
    out.height = outSize;
    this.blitSquareTo(out.getContext('2d'), outSize);
    return out.toDataURL('image/png');
  }

  /** Adapter exposing the minimal interface required by src/photoRender.js `openPhoto`. */
  toPhotoViewer() {
    const self = this;
    const cloneSingleMaterial = (mat) => {
      const m = mat.clone();
      // Clone only material; textures are left untouched (photoRender disposes material only)
      return m;
    };
    const appendExportable = (source, targetGroup) => {
      source.updateWorldMatrix(true, true);
      source.traverse((obj) => {
        if (!obj.isMesh || !obj.visible) return;
        // Skip any ancestor that is hidden
        for (let p = obj.parent; p; p = p.parent) if (!p.visible) return;
        if (self.holeHints.includes(obj)) return;
        // Skip contact shadow plane (path tracer casts real soft shadows!), but keep the eye cabochon dome
        if (!obj.userData.isEyeDome && !Array.isArray(obj.material) && obj.material.transparent && obj.material.depthWrite === false) return;

        const g = obj.geometry;
        if (Array.isArray(obj.material) && g.groups.length > 0 && !g.index) {
          const pos = g.getAttribute('position');
          const nrm = g.getAttribute('normal');
          for (const grp of g.groups) {
            if (grp.count <= 0) continue;
            const sub = new THREE.BufferGeometry();
            sub.setAttribute('position', new THREE.Float32BufferAttribute(pos.array.slice(grp.start * 3, (grp.start + grp.count) * 3), 3));
            if (nrm) sub.setAttribute('normal', new THREE.Float32BufferAttribute(nrm.array.slice(grp.start * 3, (grp.start + grp.count) * 3), 3));
            const m = new THREE.Mesh(sub, cloneSingleMaterial(obj.material[grp.materialIndex]));
            m.applyMatrix4(obj.matrixWorld);
            targetGroup.add(m);
          }
        } else if (!Array.isArray(obj.material)) {
          const clonedMat = obj.userData.isEyeDome
            ? new THREE.MeshPhysicalMaterial({
                color: 0xffffff,
                transmission: 0.94,
                opacity: 1,
                transparent: false,
                roughness: 0.03,
                metalness: 0.0,
                ior: 1.5,
                thickness: 0.08,
                clearcoat: 1.0,
                clearcoatRoughness: 0.02,
              })
            : cloneSingleMaterial(obj.material);
          const m = new THREE.Mesh(g.clone(), clonedMat);
          m.applyMatrix4(obj.matrixWorld);
          targetGroup.add(m);
        }
      });
    };

    return {
      camera: this.camera,
      renderer: this.renderer,
      scene: this.scene,
      theme: this.theme,
      envGradient: this.envGradient,
      backgroundColor: this._studioBackground,
      hemiLight: this.hemiLight,
      keyLight: this.keyLight,
      fillLight: this.fillLight,
      rimLight: null,
      activePose: null,
      placeReady: Promise.resolve(),
      place: this._bgMode === 'playroom' ? {} : null,
      placeLight: () => this._playroom.texture,
      modelExtent: () => ({ centre: [0, this.root.position.y, 0], radius: this.globalMaxR }),
      get renderPaused() {
        return self.renderPaused;
      },
      set renderPaused(v) {
        self.renderPaused = Boolean(v);
      },
      getExportGroup() {
        const out = new THREE.Group();
        appendExportable(self.root, out);
        if (self._playmat) appendExportable(self._playmat.group, out);
        return out;
      },
      drawBackdrop(cam, width, height) {
        if (self._bgMode !== 'playroom' || !self._playroom) return null;
        const bgScene = new THREE.Scene();
        bgScene.background = self._playroom.texture;
        bgScene.backgroundBlurriness = self.scene.backgroundBlurriness;
        bgScene.backgroundIntensity = self.scene.backgroundIntensity;
        const prevSize = new THREE.Vector2();
        self.renderer.getSize(prevSize);
        const prevPR = self.renderer.getPixelRatio();
        const prevAuto = self.renderer.autoClear;
        self.renderer.autoClear = true;
        self.renderer.setScissorTest(false);
        self.renderer.setPixelRatio(1);
        self.renderer.setSize(width, height, false);
        self.renderer.render(bgScene, cam);
        const out = document.createElement('canvas');
        out.width = width;
        out.height = height;
        out.getContext('2d').drawImage(self.renderer.domElement, 0, 0, width, height);
        self.renderer.setPixelRatio(prevPR);
        self.renderer.setSize(prevSize.x, prevSize.y, false);
        self.renderer.autoClear = prevAuto;
        return out;
      },
    };
  }

  _updatePointer(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  _quatFor(piece, seat, turn) {
    const r = this.seats.rotation(piece, seat, turn);
    this._tmpMat4.fromArray(mat3ToThreeElements(r));
    return new THREE.Quaternion().setFromRotationMatrix(this._tmpMat4);
  }

  setArrangement(nextArr, { animate = true } = {}) {
    const prevArr = this.arrangement;
    this.arrangement = nextArr;

    // Update eyes visibility and iris colors (reuse existing rigs — never rebuild geometry)
    for (let i = 0; i < this.eyeRigs.length; i++) {
      const rig = this.eyeRigs[i];
      if (!rig) continue;
      const eye = nextArr.eyes[i];
      rig.socket.visible = Boolean(eye);
      if (eye?.color) rig.irisMat.color.set(eye.color);
    }

    // Update piece colors (reuse existing materials — never rebuild geometry)
    const colors = nextArr.colors || {};
    for (let i = 0; i < this.pieceMaterials.length; i++) {
      applyPieceColor(this.pieceMaterials[i], colors[i] ?? this.defaultPieceColors[i]);
    }

    // Update plug-in accessories (create/swap geometry only when type changes)
    const accessories = nextArr.accessories || {};
    for (let i = 0; i < this.accSlots.length; i++) {
      const slot = this.accSlots[i];
      if (!slot) continue;
      const acc = accessories[i];
      if (!acc) {
        slot.socket.visible = false;
        continue;
      }
      if (slot.type !== acc.type) {
        if (slot.group) {
          slot.socket.remove(slot.group);
          disposeAccessoryGroup(slot.group);
        }
        const built = createAccessoryGroup(acc.type, slot.radius, acc.color, i);
        slot.group = built.group;
        slot.mat = built.mat;
        slot.type = acc.type;
        slot.socket.add(built.group);
      } else if (slot.mat) {
        slot.mat.color.set(acc.color);
      }
      slot.group.rotation.z = THREE.MathUtils.degToRad(acc.angle || 0);
      slot.group.scale.setScalar(acc.scale || 1);
      slot.socket.visible = true;
    }

    if (!animate || !prevArr) {
      this.activeMoves = [];
      for (let i = 0; i < nextArr.places.length; i++) {
        const { seat, turn } = nextArr.places[i];
        this.pieceGroups[i].position.set(0, 0, 0);
        this.pieceGroups[i].quaternion.copy(this._quatFor(i, seat, turn));
      }
      if (this._floorMode && this._floorMode !== 'none') this.updateFloorPose();
      return;
    }

    if (this._floorMode && this._floorMode !== 'none') this.updateFloorPose();

    // Snap any previously animating pieces to their logical prevArr poses first
    for (let i = 0; i < prevArr.places.length; i++) {
      const { seat, turn } = prevArr.places[i];
      this.pieceGroups[i].position.set(0, 0, 0);
      this.pieceGroups[i].quaternion.copy(this._quatFor(i, seat, turn));
    }

    const plan = buildMovePlan(prevArr, nextArr, this.clearLift);
    this.activeMoves = plan.map((m) => ({
      ...m,
      elapsed: 0,
      fromQuat: this._quatFor(m.piece, m.fromSeat, m.fromTurn),
      toQuat: this._quatFor(m.piece, m.toSeat, m.toTurn),
    }));
  }

  setHighlights({ mode = 'pieces', selectedSeat = null, selectedEyePiece = null } = {}) {
    if (!this.arrangement) return;
    const selectedPiece = selectedSeat !== null ? pieceOn(this.arrangement, selectedSeat) : null;

    for (let piece = 0; piece < this.pieceMaterials.length; piece++) {
      const seat = this.arrangement.places[piece].seat;
      const [topMat, bevelMat] = this.pieceMaterials[piece];

      if (mode === 'pieces' && piece === selectedPiece) {
        topMat.emissive.copy(SELECT_EMISSIVE);
        topMat.emissiveIntensity = 0.42;
        bevelMat.emissive.copy(SELECT_EMISSIVE);
        bevelMat.emissiveIntensity = 0.55;
      } else if (mode === 'pieces' && selectedSeat !== null && seat !== selectedSeat && this.seats.ways(selectedSeat, seat) > 0) {
        topMat.emissive.copy(COMPAT_EMISSIVE);
        topMat.emissiveIntensity = 0.32;
        bevelMat.emissive.copy(COMPAT_EMISSIVE);
        bevelMat.emissiveIntensity = 0.42;
      } else {
        topMat.emissive.copy(ZERO_EMISSIVE);
        topMat.emissiveIntensity = 0;
        bevelMat.emissive.copy(ZERO_EMISSIVE);
        bevelMat.emissiveIntensity = 0;
      }

      const rig = this.eyeRigs[piece];
      if (rig) {
        const isSelEye = mode === 'eyes' && selectedEyePiece === piece && rig.socket.visible;
        rig.selectRing.visible = isSelEye;
        rig.sclera.material.emissive.copy(isSelEye ? EYE_SEL_EMISSIVE : ZERO_EMISSIVE);
        rig.sclera.material.emissiveIntensity = isSelEye ? 0.2 : 0;
      }

      const hint = this.holeHints[piece];
      if (hint) {
        const hasEye = Boolean(this.arrangement.eyes[piece]);
        const hasAcc = Boolean(this.arrangement.accessories?.[piece]);
        hint.visible = (mode === 'eyes' || mode === 'accessories') && !hasEye && !hasAcc;
      }
    }
  }

  setLookTarget(target) {
    if (Array.isArray(target) && target.length === 3) {
      this.manualLookTarget = new THREE.Vector3(Number(target[0]) || 0, Number(target[1]) || 0, Number(target[2]) || 0);
      this.lookTarget.copy(this.manualLookTarget);
    } else {
      this.manualLookTarget = null;
    }
    this._updateEyesGaze();
  }

  getCameraState() {
    return {
      position: [this.camera.position.x, this.camera.position.y, this.camera.position.z].map((v) => Math.round(v * 1000) / 1000),
      target: [this.controls.target.x, this.controls.target.y, this.controls.target.z].map((v) => Math.round(v * 1000) / 1000),
    };
  }

  setCameraView({ azimuth, elevation, distance, position, target } = {}) {
    if (Array.isArray(target) && target.length === 3) {
      this.controls.target.set(Number(target[0]) || 0, Number(target[1]) || 0, Number(target[2]) || 0);
    }
    if (Array.isArray(position) && position.length === 3) {
      this.camera.position.set(Number(position[0]) || 0, Number(position[1]) || 0, Number(position[2]) || 0);
    } else if (azimuth !== undefined || elevation !== undefined || distance !== undefined) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      const curDist = offset.length() || 7;
      const d = distance !== undefined ? Math.max(2.0, Math.min(18, Number(distance))) : curDist;
      const az = ((azimuth !== undefined ? Number(azimuth) : (Math.atan2(offset.x, offset.z) * 180) / Math.PI) * Math.PI) / 180;
      const el = ((elevation !== undefined ? Number(elevation) : (Math.asin(Math.max(-1, Math.min(1, offset.y / curDist))) * 180) / Math.PI) * Math.PI) / 180;
      const cosEl = Math.cos(el);
      this.camera.position.set(
        this.controls.target.x + d * cosEl * Math.sin(az),
        this.controls.target.y + d * Math.sin(el),
        this.controls.target.z + d * cosEl * Math.cos(az)
      );
    }
    this.controls.update();
    this._updateLookTarget(true);
    this._updateEyesGaze();
    this.renderer.render(this.scene, this.camera);
  }

  capturePNG() {
    if (this.activeMoves.length > 0 && this.arrangement) {
      this.activeMoves = [];
      for (let i = 0; i < this.arrangement.places.length; i++) {
        const { seat, turn } = this.arrangement.places[i];
        this.pieceGroups[i].position.set(0, 0, 0);
        this.pieceGroups[i].quaternion.copy(this._quatFor(i, seat, turn));
      }
    }
    this._updateLookTarget(true);
    this._updateEyesGaze();
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  /** Apply a stateless assembly-film frame (from evaluateAssembly) and render without the XYZ gizmo. */
  applyAssemblyFrame(frame) {
    this.activeMoves = [];
    for (let i = 0; i < this.pieceGroups.length; i++) {
      const p = frame.pieces[i];
      const group = this.pieceGroups[i];
      const fromQ = this._quatFor(i, p.fromSeat, p.fromTurn);
      if (p.blend > 0 && (p.fromSeat !== p.toSeat || p.fromTurn !== p.toTurn)) {
        const toQ = this._quatFor(i, p.toSeat, p.toTurn);
        group.quaternion.copy(fromQ).slerp(toQ, p.blend);
      } else {
        group.quaternion.copy(fromQ);
      }
      group.position.copy(this.homeNormals[i]).applyQuaternion(group.quaternion).multiplyScalar(p.lift);
    }

    for (let i = 0; i < this.eyeRigs.length; i++) {
      const rig = this.eyeRigs[i];
      if (!rig) continue;
      const st = frame.eyes[i];
      if (!st) {
        rig.socket.visible = false;
      } else {
        rig.socket.visible = st.visible;
        rig.socket.position.copy(rig.basePos).addScaledVector(rig.axisVec, st.offsetZ);
      }
    }

    for (let i = 0; i < this.accSlots.length; i++) {
      const slot = this.accSlots[i];
      if (!slot) continue;
      const st = frame.accessories[i];
      if (!st) {
        slot.socket.visible = false;
      } else {
        slot.socket.visible = st.visible;
        slot.socket.position.copy(slot.basePos).addScaledVector(slot.axisVec, st.offsetZ);
      }
    }

    if (frame.gazeYaw !== null && frame.gazeYaw !== undefined) {
      const toCam = this._tmpVec.subVectors(this.camera.position, this.controls.target);
      toCam.applyAxisAngle(this.camera.up, frame.gazeYaw);
      this.lookTarget.copy(this.controls.target).add(toCam);
    } else {
      this.lookTarget.copy(this.camera.position);
    }
    this._updateEyesGaze();
    this.renderer.render(this.scene, this.camera);
  }

  clearAssemblyFrame() {
    for (const rig of this.eyeRigs) {
      if (rig) rig.socket.position.copy(rig.basePos);
    }
    for (const slot of this.accSlots) {
      if (slot) slot.socket.position.copy(slot.basePos);
    }
    this.renderPaused = false;
    if (this.arrangement) this.setArrangement(this.arrangement, { animate: false });
  }

  _updateLookTarget(instant = false) {
    if (this.manualLookTarget) {
      if (instant) this.lookTarget.copy(this.manualLookTarget);
      else this.lookTarget.lerp(this.manualLookTarget, 0.25);
      return;
    }
    if (this.pointerInside) {
      this.camera.getWorldDirection(this._planeNormal).negate();
      // Place gaze plane slightly in front of the model towards the camera
      const dist = Math.max(2.2, this.camera.position.length() * 0.55);
      this._tmpVec.copy(this.controls.target).addScaledVector(this._planeNormal, dist);
      this._lookPlane.setFromNormalAndCoplanarPoint(this._planeNormal, this._tmpVec);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      if (this.raycaster.ray.intersectPlane(this._lookPlane, this._tmpVec)) {
        if (instant) this.lookTarget.copy(this._tmpVec);
        else this.lookTarget.lerp(this._tmpVec, 0.22);
        return;
      }
    }
    if (instant) this.lookTarget.copy(this.camera.position);
    else this.lookTarget.lerp(this.camera.position, 0.12);
  }

  _updateEyesGaze() {
    for (let i = 0; i < this.eyeRigs.length; i++) {
      const rig = this.eyeRigs[i];
      if (!rig || !rig.socket.visible) continue;
      rig.socket.updateWorldMatrix(true, false);
      this._tmpVec.copy(this.lookTarget);
      rig.socket.worldToLocal(this._tmpVec);
      const [gx, gy] = clampedLocalGaze([this._tmpVec.x, this._tmpVec.y, this._tmpVec.z]);
      const len = Math.hypot(gx, gy);
      const slide = len > 1e-6 ? Math.min(1, len / 0.67) * rig.maxSlide : 0;
      rig.gazePivot.position.set(len > 1e-6 ? (gx / len) * slide : 0, len > 1e-6 ? (gy / len) * slide : 0, rig.gazeZ);
    }
  }

  _tick(now) {
    this._raf = requestAnimationFrame((t) => this._tick(t));
    if (this.renderPaused) {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const dt = Math.min(0.05, (now - this._lastTime) / 1000);
    this._lastTime = now;

    if (this.activeMoves.length > 0) {
      const remaining = [];
      for (const m of this.activeMoves) {
        m.elapsed += dt;
        const t = Math.min(1, m.elapsed / m.duration);
        const { lift, blend } = m.kind === 'turn' ? turnProfile(t, m.lift) : swapProfile(t, m.lift);
        const group = this.pieceGroups[m.piece];
        group.quaternion.copy(m.fromQuat).slerp(m.toQuat, blend);
        group.position.copy(this.homeNormals[m.piece]).applyQuaternion(group.quaternion).multiplyScalar(lift);
        if (t < 1) {
          remaining.push(m);
        } else {
          group.quaternion.copy(m.toQuat);
          group.position.set(0, 0, 0);
        }
      }
      this.activeMoves = remaining;
    }

    this.controls.update();
    this._updateLookTarget();
    this._updateEyesGaze();
    this.renderer.getSize(this._axesViewport);
    const vw = this._axesViewport.x;
    const vh = this._axesViewport.y;
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, vw, vh);
    this.renderer.render(this.scene, this.camera);

    if (this.showAxes && this._axesScene && this._axesCamera && vw > 160 && vh > 160) {
      const size = 112;
      const padX = vw - size - 12;
      const padY = 40;
      this._axesDir.subVectors(this.camera.position, this.controls.target).normalize();
      this._axesCamera.position.copy(this._axesDir).multiplyScalar(4.2);
      this._axesCamera.up.copy(this.camera.up);
      this._axesCamera.lookAt(0, 0, 0);

      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.setScissorTest(true);
      this.renderer.setViewport(padX, padY, size, size);
      this.renderer.setScissor(padX, padY, size, size);
      this.renderer.render(this._axesScene, this._axesCamera);
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, vw, vh);
      this.renderer.autoClear = true;
    }
  }

  _initAxesGizmo() {
    this._axesScene = new THREE.Scene();
    this._axesCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 20);
    const makeAxis = (dir, color, label) => {
      const len = 1.05;
      this._axesScene.add(new THREE.ArrowHelper(dir.clone().normalize(), new THREE.Vector3(), len, color, 0.26, 0.14));
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.font = 'bold 42px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(label, 32, 34);
      const tex = new THREE.CanvasTexture(canvas);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
      sprite.position.copy(dir).normalize().multiplyScalar(len + 0.3);
      sprite.scale.set(0.48, 0.48, 1);
      this._axesScene.add(sprite);
    };
    makeAxis(new THREE.Vector3(1, 0, 0), '#ef4444', 'X');
    makeAxis(new THREE.Vector3(0, 1, 0), '#22c55e', 'Y');
    makeAxis(new THREE.Vector3(0, 0, 1), '#3b82f6', 'Z');
    this._axesScene.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), new THREE.MeshBasicMaterial({ color: '#94a3b8' })));
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    for (const slot of this.accSlots || []) {
      if (slot?.group) disposeAccessoryGroup(slot.group);
    }
    if (this._squareFrame) this._squareFrame.remove();
    if (this._playmat) this._playmat.dispose();
    if (this._playroom) this._playroom.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
