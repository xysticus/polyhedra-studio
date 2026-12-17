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
import { computePolygonNormal } from '../mccooey.js';
import { buildPiece } from './pieces.js';
import { pieceOn } from './arrangement.js';
import { createAccessoryGroup, disposeAccessoryGroup } from './accessories.js';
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

function applyPieceColor(mats, hex) {
  const base = new THREE.Color(hex);
  mats[0].color.copy(base);
  mats[1].color.copy(base).lerp(WHITE_COLOR, 0.14);
  mats[2].color.copy(base).multiplyScalar(0.84);
}

function makePieceMaterials(hex) {
  const mats = [
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.04, clearcoat: 0.65, clearcoatRoughness: 0.14 }),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.04, clearcoat: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.05 }),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.15 }),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.1 }),
  ];
  applyPieceColor(mats, hex);
  return mats;
}

function createEyeRig(radius) {
  const socket = new THREE.Group();
  socket.name = 'EyeRig';

  // Small dark peg recessed into the hole
  const peg = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, radius * 0.9, 14),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.2 })
  );
  peg.rotation.x = Math.PI / 2;
  peg.position.z = -radius * 0.35;
  socket.add(peg);

  const sclera = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 24, 18),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.04 })
  );
  sclera.position.z = radius * 0.48;
  socket.add(sclera);

  // Pivot centered at sclera center so iris + pupil slide smoothly over the globe
  const gazePivot = new THREE.Group();
  gazePivot.position.z = radius * 0.48;
  socket.add(gazePivot);

  const irisMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25, metalness: 0.05 });
  const iris = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.012, 22, 14, 0, Math.PI * 2, 0, 0.54),
    irisMat
  );
  iris.rotation.x = Math.PI / 2;
  gazePivot.add(iris);

  const pupil = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.022, 18, 12, 0, Math.PI * 2, 0, 0.3),
    new THREE.MeshBasicMaterial({ color: 0x090d16 })
  );
  pupil.rotation.x = Math.PI / 2;
  gazePivot.add(pupil);

  // Fixed white catchlight tucked right on the sclera surface (does NOT rotate with the pupil)
  const glintDir = new THREE.Vector3(0.22, 0.24, 0.94).normalize();
  const glint = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.11, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  glint.position.set(
    glintDir.x * radius * 0.96,
    glintDir.y * radius * 0.96,
    radius * 0.48 + glintDir.z * radius * 0.96
  );
  socket.add(glint);

  // Selection ring (shown only when this eye is selected to be moved or removed)
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide });
  const selectRing = new THREE.Mesh(new THREE.RingGeometry(radius * 1.12, radius * 1.38, 28), ringMat);
  selectRing.position.z = radius * 0.08;
  selectRing.visible = false;
  socket.add(selectRing);

  socket.visible = false;
  return { socket, sclera, gazePivot, irisMat, selectRing };
}

export class GameScene {
  constructor(container, { poly, shell, seats, onPieceClick, onPieceRightClick = null }) {
    this.container = container;
    this.poly = poly;
    this.seats = seats;
    this.onPieceClick = onPieceClick;
    this.onPieceRightClick = onPieceRightClick;

    const isDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    this.theme = isDark ? 'dark' : 'light';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(isDark ? 0x0f172a : 0xeef2f7);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.05, 80);
    this.camera.position.set(4.0, 2.8, 5.2);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    // Reuse shared studio IBL for crisp plastic/toy reflections
    try {
      this._env = createStudioEnvironment(this.renderer, { theme: this.theme });
      if (this._env?.texture) this.scene.environment = this._env.texture;
    } catch {
      // Fallback safely if PMREM is unavailable
    }

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x334155, isDark ? 0.55 : 0.85);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff7ed, 2.1);
    key.position.set(5, 7, 6);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xbae6fd, 0.85);
    fill.position.set(-5, 3, -4);
    this.scene.add(fill);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 14;
    this.controls.target.set(0, 0.15, 0);
    this.controls.update();

    this.root = new THREE.Group();
    this.scene.add(this.root);

    // Magnetic inner core (visible while pieces lift out during swaps/turns)
    const coreMesh = new THREE.Mesh(
      buildCoreGeometry(poly),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.65 })
    );
    coreMesh.name = 'Core';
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

    for (let i = 0; i < poly.faces.length; i++) {
      const data = buildPiece(poly, shell, i);
      this.piecesData.push(data);

      const nArr = computePolygonNormal(poly.vertices, poly.faces[i]);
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

      const mesh = new THREE.Mesh(buildPieceGeometry(data), mats);
      mesh.userData.pieceIndex = i;
      group.add(mesh);
      this.pickTargets.push(mesh);

      if (data.hole) {
        const { position, axis, radius } = data.hole;
        const axisVec = new THREE.Vector3(axis[0], axis[1], axis[2]).normalize();
        const socketQuat = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, axisVec);

        // Eye rig mounted on the piece's own hole so it moves/rotates automatically with the piece
        const eyeRadius = Math.max(0.11, Math.min(radius * 2.15, 0.165));
        const rig = createEyeRig(eyeRadius);
        rig.socket.position.set(position[0], position[1], position[2]);
        rig.socket.quaternion.copy(socketQuat);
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
        this.accSlots.push({ socket: accSocket, radius, type: null, group: null, mat: null });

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
    };
    window.addEventListener('resize', this._onResize);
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
      slot.socket.visible = true;
    }

    if (!animate || !prevArr) {
      this.activeMoves = [];
      for (let i = 0; i < nextArr.places.length; i++) {
        const { seat, turn } = nextArr.places[i];
        this.pieceGroups[i].position.set(0, 0, 0);
        this.pieceGroups[i].quaternion.copy(this._quatFor(i, seat, turn));
      }
      return;
    }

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
      const [gx, gy, gz] = clampedLocalGaze([this._tmpVec.x, this._tmpVec.y, this._tmpVec.z]);
      this._tmpVec.set(gx, gy, gz);
      this._tmpQuat.setFromUnitVectors(Z_AXIS, this._tmpVec);
      rig.gazePivot.quaternion.copy(this._tmpQuat);
    }
  }

  _tick(now) {
    this._raf = requestAnimationFrame((t) => this._tick(t));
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
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    for (const slot of this.accSlots || []) {
      if (slot?.group) disposeAccessoryGroup(slot.group);
    }
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
