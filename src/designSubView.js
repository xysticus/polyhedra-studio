/**
 * Floating "Design Sub-View" (Picture-in-Picture) with isolated representative element
 * (1 face, 1 edge, or 1 vertex + faint ghost neighbors) and direct 3D gizmo handles
 * for interactive parameter manipulation (with Shift snap & double-click reset).
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { findShape } from './shapes.js';
import { buildRepresentativeSample, triangulateFaces } from './polyEngine.js';
import { lengthToNumber, numberToLength } from './lengths.js';
import { getManifoldModule, resolveCutsNow } from './manifoldBuilder.js';
import { findFaceRule } from './orientation.js';
import { EDGE_OP_SCHEMAS, FACE_OP_SCHEMAS, VERTEX_OP_SCHEMAS } from './visualSchema.js';
import { tr, t, tFieldLabel, tFieldTip } from './i18n.js';
import { sliderControl } from './sliderControl.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/** Copy of an operation where relative lengths (0.2e) are replaced by numbers, for the handles and sliders. */
function plainOp(kind, op, lengths) {
  if (!op || !lengths) return op;
  const out = { ...op };
  for (const [k, v] of Object.entries(op)) {
    if (v?.expr === 'length') out[k] = lengthToNumber(out, k, v.value, v.unit, lengths, kind);
  }
  return out;
}

/** Sets a parameter to a number, written in the unit it had. */
function setParam(kind, op, key, number, lengths) {
  const old = op[key];
  op[key] = old?.expr === 'length' && lengths
    ? { ...old, value: Number(numberToLength(plainOp(kind, op, lengths), key, number, old.unit, lengths, kind).toFixed(4)) }
    : number;
}

function roundTo(v, step) {
  return Math.round(v / step) * step;
}

/**
 * Define the 3-5 primary interactive gizmos for a given operation.
 */
function buildGizmoSpecs(kind, op, sample) {
  if (!op) return [];
  const R = sample.faceRadius || sample.extent || 0.5;
  const L = sample.edgeLength || sample.extent * 1.8 || 1.0;

  if (kind === 'face') {
    if (op.type === 'extrude') {
      const h = op.height ?? 0.25;
      const sc = op.scale ?? 0.7;
      const out = op.outset ?? 0;
      const tw = op.twist ?? 0;
      return [
        {
          key: 'height', label: 'Hauteur', mode: 'linear', color: '#38bdf8',
          pos: [0, out + h, 0], anchor: [0, out, 0], axis: [0, 1, 0],
          min: 0.01, max: 1.5, step: 0.01, snap: 0.05, def: 0.25, value: h, scaleFactor: 1,
        },
        {
          key: 'scale', label: 'Échelle', mode: 'linear', color: '#fbbf24',
          pos: [R * sc, out + h, 0], anchor: [0, out + h, 0], axis: [1, 0, 0],
          min: 0.1, max: 1.5, step: 0.01, snap: 0.05, def: 0.7, value: sc, scaleFactor: 1 / Math.max(R, 0.15),
        },
        {
          key: 'twist', label: 'Vrille', mode: 'rotate', color: '#c084fc',
          center: [0, out + h + 0.06 * R, 0], axis: [0, 1, 0], arcRadius: Math.max(R * sc * 0.65, R * 0.32),
          min: -180, max: 180, step: 1, snap: 15, def: 0, value: tw, unit: '°',
        },
        {
          key: 'outset', label: 'Débord', mode: 'linear', color: '#4ade80',
          pos: [0, out - 0.16 * R, 0], anchor: [0, out, 0], axis: [0, 1, 0],
          min: -0.4, max: 0.6, step: 0.01, snap: 0.05, def: 0, value: out, scaleFactor: 1,
        },
      ];
    }

    if (op.type === 'pyramid') {
      const h = op.height ?? 0.25;
      const bs = op.baseScale ?? 1.0;
      const out = op.outset ?? 0;
      const tw = op.twist ?? 0;
      return [
        {
          key: 'height', label: 'Hauteur', mode: 'linear', color: '#38bdf8',
          pos: [0, out + h, 0], anchor: [0, out, 0], axis: [0, 1, 0],
          min: 0.02, max: 1.5, step: 0.01, snap: 0.05, def: 0.25, value: h, scaleFactor: 1,
        },
        {
          key: 'baseScale', label: 'Base', mode: 'linear', color: '#fbbf24',
          pos: [R * bs, out, 0], anchor: [0, out, 0], axis: [1, 0, 0],
          min: 0.2, max: 1.4, step: 0.01, snap: 0.05, def: 1.0, value: bs, scaleFactor: 1 / Math.max(R, 0.15),
        },
        {
          key: 'twist', label: 'Vrille', mode: 'rotate', color: '#c084fc',
          center: [0, out + h * 0.55, 0], axis: [0, 1, 0], arcRadius: R * 0.45,
          min: -180, max: 180, step: 1, snap: 15, def: 0, value: tw, unit: '°',
        },
        {
          key: 'outset', label: 'Débord', mode: 'linear', color: '#4ade80',
          pos: [0, out - 0.16 * R, 0], anchor: [0, out, 0], axis: [0, 1, 0],
          min: -0.4, max: 0.6, step: 0.01, snap: 0.05, def: 0, value: out, scaleFactor: 1,
        },
      ];
    }

    if (op.type === 'frame') {
      const th = op.thickness ?? 0.12;
      const out = op.outset ?? th * 0.25;
      const ratio = op.ratio ?? 0.32;
      const tw = op.twist ?? 0;
      return [
        {
          key: 'thickness', label: 'Épaisseur', mode: 'linear', color: '#38bdf8',
          pos: [0, out + th, 0], anchor: [0, out, 0], axis: [0, 1, 0],
          min: 0.01, max: 0.6, step: 0.005, snap: 0.02, def: 0.12, value: th, scaleFactor: 1,
        },
        {
          key: 'ratio', label: 'Largeur cadre', mode: 'linear', color: '#fbbf24',
          pos: [R * (1 - ratio), out + th, 0], anchor: [R, out + th, 0], axis: [-1, 0, 0],
          min: 0.06, max: 0.85, step: 0.01, snap: 0.05, def: 0.32, value: ratio, scaleFactor: 1 / Math.max(R, 0.15),
        },
        {
          key: 'twist', label: 'Vrille', mode: 'rotate', color: '#c084fc',
          center: [0, out + th + 0.05 * R, 0], axis: [0, 1, 0], arcRadius: R * 0.55,
          min: -180, max: 180, step: 1, snap: 15, def: 0, value: tw, unit: '°',
        },
        {
          key: 'outset', label: 'Débord', mode: 'linear', color: '#4ade80',
          pos: [0, out - 0.16 * R, 0], anchor: [0, out, 0], axis: [0, 1, 0],
          min: -0.3, max: 0.5, step: 0.01, snap: 0.05, def: 0.03, value: out, scaleFactor: 1,
        },
      ];
    }

    if (op.type === 'hollow') {
      const ratio = op.ratio ?? 0.22;
      const depth = op.depth ?? 0.15;
      const sc = op.scale ?? 0.92;
      return [
        {
          key: 'depth', label: 'Profondeur', mode: 'linear', color: '#38bdf8',
          pos: [0, -depth, 0], anchor: [0, 0, 0], axis: [0, -1, 0],
          min: 0.01, max: 0.8, step: 0.01, snap: 0.05, def: 0.15, value: depth, scaleFactor: 1,
        },
        {
          key: 'ratio', label: 'Bordure', mode: 'linear', color: '#fbbf24',
          pos: [R * (1 - ratio), 0.02, 0], anchor: [R, 0.02, 0], axis: [-1, 0, 0],
          min: 0.05, max: 0.85, step: 0.01, snap: 0.05, def: 0.22, value: ratio, scaleFactor: 1 / Math.max(R, 0.15),
        },
        {
          key: 'scale', label: 'Fond', mode: 'linear', color: '#4ade80',
          pos: [R * (1 - ratio) * sc, -depth, 0], anchor: [0, -depth, 0], axis: [1, 0, 0],
          min: 0.2, max: 1.2, step: 0.01, snap: 0.05, def: 0.92, value: sc, scaleFactor: 1 / Math.max(R * (1 - ratio), 0.1),
        },
      ];
    }

    if (op.type === 'inset') {
      const ratio = op.ratio ?? 0.2;
      return [
        {
          key: 'ratio', label: 'Retrait', mode: 'linear', color: '#fbbf24',
          pos: [R * (1 - ratio), 0.02, 0], anchor: [R, 0.02, 0], axis: [-1, 0, 0],
          min: 0.02, max: 0.85, step: 0.01, snap: 0.05, def: 0.2, value: ratio, scaleFactor: 1 / Math.max(R, 0.15),
        },
      ];
    }
  }

  if (kind === 'edge') {
    if (op.type === 'tube' || op.type === 'prism') {
      const rad = op.radius ?? (op.type === 'prism' ? 0.03 : 0.025);
      const arc = op.arc ?? 0;
      const ext = op.extend ?? 0;
      const list = [
        {
          key: 'radius', label: 'Rayon', mode: 'linear', color: '#fbbf24',
          pos: [0, arc, rad + 0.04], anchor: [0, arc, 0], axis: [0, 0, 1],
          min: 0.005, max: 0.18, step: 0.002, snap: 0.01, def: 0.03, value: rad, scaleFactor: 1,
        },
        {
          key: 'arc', label: 'Arche', mode: 'linear', color: '#38bdf8',
          pos: [0, arc + rad + 0.05, 0], anchor: [0, 0, 0], axis: [0, 1, 0],
          min: -0.35, max: 0.35, step: 0.005, snap: 0.02, def: 0, value: arc, scaleFactor: 1,
        },
        {
          key: 'extend', label: 'Dépassement', mode: 'linear', color: '#4ade80',
          pos: [L * 0.5 + ext + 0.04, 0, 0], anchor: [L * 0.5, 0, 0], axis: [1, 0, 0],
          min: -0.25, max: 0.35, step: 0.005, snap: 0.02, def: 0, value: ext, scaleFactor: 1,
        },
      ];
      if (op.type === 'prism') {
        list.push({
          key: 'twist', label: 'Vrille', mode: 'rotate', color: '#c084fc',
          center: [0, arc, 0], axis: [1, 0, 0], arcRadius: Math.max(rad * 2.5, 0.09),
          min: -360, max: 360, step: 5, snap: 30, def: 0, value: op.twist ?? 0, unit: '°',
        });
      }
      return list;
    }
    if (op.type === 'beads' || op.type === 'rings' || op.type === 'chain') {
      const isBead = op.type === 'beads';
      const rk = isBead ? 'radius' : 'major';
      const rad = op[rk] ?? 0.03;
      const arc = op.arc ?? 0;
      return [
        {
          key: rk, label: isBead ? 'Rayon' : 'Rayon anneau', mode: 'linear', color: '#fbbf24',
          pos: [0, arc, rad + 0.04], anchor: [0, arc, 0], axis: [0, 0, 1],
          min: 0.006, max: 0.15, step: 0.002, snap: 0.01, def: 0.03, value: rad, scaleFactor: 1,
        },
        {
          key: 'arc', label: 'Arche', mode: 'linear', color: '#38bdf8',
          pos: [0, arc + rad + 0.05, 0], anchor: [0, 0, 0], axis: [0, 1, 0],
          min: -0.35, max: 0.35, step: 0.005, snap: 0.02, def: 0, value: arc, scaleFactor: 1,
        },
      ];
    }
  }

  if (kind === 'vertex') {
    const rad = op.radius ?? 0.08;
    const out = op.outset ?? 0;
    const list = [
      {
        key: 'radius', label: 'Rayon', mode: 'linear', color: '#fbbf24',
        pos: [rad + 0.03, out, 0], anchor: [0, out, 0], axis: [1, 0, 0],
        min: 0.01, max: 0.35, step: 0.005, snap: 0.02, def: 0.08, value: rad, scaleFactor: 1,
      },
      {
        key: 'outset', label: 'Débord', mode: 'linear', color: '#4ade80',
        pos: [0, out - 0.08, 0], anchor: [0, out, 0], axis: [0, 1, 0],
        min: -0.15, max: 0.25, step: 0.005, snap: 0.02, def: 0, value: out, scaleFactor: 1,
      },
    ];
    if (op.type === 'extrude' || op.type === 'pyramid') {
      const h = op.height ?? 0.1;
      list.push({
        key: 'height', label: 'Hauteur', mode: 'linear', color: '#38bdf8',
        pos: [0, out + h, 0], anchor: [0, out, 0], axis: [0, 1, 0],
        min: 0.01, max: 0.5, step: 0.005, snap: 0.02, def: 0.1, value: h, scaleFactor: 1,
      });
    } else if (op.type === 'frame') {
      const th = op.thickness ?? 0.06;
      list.push({
        key: 'thickness', label: 'Épaisseur', mode: 'linear', color: '#38bdf8',
        pos: [0, out + th, 0], anchor: [0, out, 0], axis: [0, 1, 0],
        min: 0.01, max: 0.3, step: 0.005, snap: 0.02, def: 0.06, value: th, scaleFactor: 1,
      });
    }
    return list;
  }

  return [];
}

export class DesignSubView {
  constructor(parentEl, { onParamChange, onClose = null, onFocusWindow = null, offsetIndex = 0, theme = 'dark' }) {
    this.parentEl = parentEl;
    this.onParamChange = onParamChange;
    this.onClose = onClose;
    this.onFocusWindow = onFocusWindow;
    this.offsetIndex = offsetIndex;
    this.theme = theme;

    this.isOpen = false;
    this.isExpanded = false;
    this.basePoly = null;
    this.program = null;
    this.target = null; // { kind, ruleKey, sides?, ruleIdx?, opIdx, opType, label }
    this.lastFrameKey = null;
    this.lastFallbackKey = null;
    this.currentSample = null;

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.controls = null;
    this.sampleGroup = null;
    this.ghostGroup = null;
    this.gizmoGroup = null;
    this.rafId = null;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.gizmoHitMeshes = [];
    this.hoveredHandle = null;
    this.dragState = null;
    this.isEditingFallback = false;

    this._buildDOM();
  }

  _buildDOM() {
    this.root = document.createElement('div');
    this.root.className = 'subview-panel hidden';
    this.root.__designSubView = this;
    const cascade = (this.offsetIndex % 5) * 28;
    this.root.style.right = `${12 + cascade}px`;
    this.root.style.bottom = `${44 + cascade}px`;

    this.root.innerHTML = `
      <div class="subview-header" title="${tr('Glisser pour déplacer la fenêtre')}">
        <span class="subview-title">Sous-vue</span>
        <span class="subview-actions">
          <button type="button" class="ve-icon-btn subview-expand" title="${t('subviewExpandTitle')}">⤢</button>
          <button type="button" class="ve-icon-btn subview-close" title="${t('subviewCloseTitle')}">✕</button>
        </span>
      </div>
      <div class="subview-op-tabs hidden"></div>
      <div class="subview-canvas-wrap">
        <div class="subview-tooltip hidden"></div>
        <div class="subview-hint">${t('subviewHintGizmos')}</div>
      </div>
      <div class="subview-fallback hidden"></div>
    `;
    this.parentEl.appendChild(this.root);

    this.headerEl = this.root.querySelector('.subview-header');
    this.titleEl = this.root.querySelector('.subview-title');
    this.opTabsEl = this.root.querySelector('.subview-op-tabs');
    this.canvasWrap = this.root.querySelector('.subview-canvas-wrap');
    this.tooltipEl = this.root.querySelector('.subview-tooltip');
    this.hintEl = this.root.querySelector('.subview-hint');
    this.fallbackEl = this.root.querySelector('.subview-fallback');
    this.expandBtn = this.root.querySelector('.subview-expand');
    this.closeBtn = this.root.querySelector('.subview-close');

    this.root.addEventListener('pointerdown', () => this.onFocusWindow?.(this));

    // Keep fallback sliders untouched in DOM while the user is dragging/typing in them
    this.fallbackEl.addEventListener('pointerdown', () => {
      this.isEditingFallback = true;
      const clearEditing = () => {
        this.isEditingFallback = false;
        window.removeEventListener('pointerup', clearEditing);
        window.removeEventListener('pointercancel', clearEditing);
      };
      window.addEventListener('pointerup', clearEditing);
      window.addEventListener('pointercancel', clearEditing);
    });

    // Draggable header bar
    this.headerEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      const parentRect = this.parentEl.getBoundingClientRect();
      const panelRect = this.root.getBoundingClientRect();
      const startLeft = panelRect.left - parentRect.left;
      const startTop = panelRect.top - parentRect.top;
      const startX = e.clientX;
      const startY = e.clientY;
      this.root.style.right = 'auto';
      this.root.style.bottom = 'auto';
      this.root.style.left = `${startLeft}px`;
      this.root.style.top = `${startTop}px`;

      const onMove = (ev) => {
        const maxLeft = Math.max(0, parentRect.width - panelRect.width);
        const maxTop = Math.max(0, parentRect.height - panelRect.height);
        const nx = clamp(startLeft + (ev.clientX - startX), 0, maxLeft);
        const ny = clamp(startTop + (ev.clientY - startY), 0, maxTop);
        this.root.style.left = `${nx}px`;
        this.root.style.top = `${ny}px`;
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    this.closeBtn.addEventListener('click', () => this.close());
    this.expandBtn.addEventListener('click', () => {
      this.isExpanded = !this.isExpanded;
      this.root.classList.toggle('is-expanded', this.isExpanded);
      this._resizeRenderer();
    });

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => {
        this._resizeRenderer();
      });
      this._resizeObserver.observe(this.canvasWrap);
    }
  }

  setTheme(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    if (this.scene) {
      this.scene.background = new THREE.Color(this.theme === 'light' ? '#e6edf6' : '#0c1425');
    }
  }

  refreshI18n() {
    this.expandBtn.title = t('subviewExpandTitle');
    this.closeBtn.title = t('subviewCloseTitle');
    this.lastFallbackKey = null;
    if (this.isOpen) this._rebuildScene();
  }

  _ensureRenderer() {
    if (this.renderer) return;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theme === 'light' ? '#e6edf6' : '#0c1425');

    const w = this.canvasWrap.clientWidth || 300;
    const h = this.canvasWrap.clientHeight || 230;
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.01, 50);
    this.camera.position.set(1.1, 0.85, 1.2);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.canvasWrap.insertBefore(this.renderer.domElement, this.tooltipEl);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;

    const hemi = new THREE.HemisphereLight('#e0f2fe', '#1e293b', 0.9);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight('#ffffff', 1.5);
    key.position.set(3, 5, 4);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight('#93c5fd', 0.65);
    fill.position.set(-4, 2, -3);
    this.scene.add(fill);

    this.ghostGroup = new THREE.Group();
    this.sampleGroup = new THREE.Group();
    this.gizmoGroup = new THREE.Group();
    this.scene.add(this.ghostGroup, this.sampleGroup, this.gizmoGroup);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', (e) => this._onPointerMove(e));
    dom.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    dom.addEventListener('pointerup', (e) => this._onPointerUp(e));
    dom.addEventListener('pointercancel', (e) => this._onPointerUp(e));
    dom.addEventListener('dblclick', (e) => this._onDoubleClick(e));
  }

  _resizeRenderer() {
    if (!this.renderer || !this.isOpen) return;
    const w = this.canvasWrap.clientWidth || 300;
    const h = this.canvasWrap.clientHeight || 230;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _startLoop() {
    if (this.rafId !== null) return;
    const tick = () => {
      if (!this.isOpen) {
        this.rafId = null;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  open(basePoly, program, target) {
    this.basePoly = basePoly;
    this.program = structuredClone(program);
    this.target = { ...target };

    if (!this.isOpen) {
      this.isOpen = true;
      this.root.classList.remove('hidden');
      this._ensureRenderer();
      this._resizeRenderer();
      this._startLoop();
    }
    this._rebuildScene();
  }

  updateData(basePoly, program) {
    this.basePoly = basePoly;
    this.program = structuredClone(program);
    if (!this.isOpen || !this.target) return;
    this._rebuildScene();
  }

  close() {
    this.isOpen = false;
    this.root.classList.add('hidden');
    this.dragState = null;
    this.hoveredHandle = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this._resizeObserver?.disconnect();
    if (this.renderer) {
      this._disposeChildren(this.ghostGroup);
      this._disposeChildren(this.sampleGroup);
      this._disposeChildren(this.gizmoGroup);
      this.renderer.dispose();
      try { this.renderer.forceContextLoss(); } catch { /* ignore */ }
      this.renderer = null;
    }
    this.root.remove();
    this.onClose?.(this);
  }

  _getActiveRule() {
    if (!this.program || !this.target) return null;
    if (this.target.shape) return findShape(this.target.ruleKey, this.program.shapes);
    if (this.target.kind === 'face') {
      return findFaceRule(this.target.ruleKey, this.program.faceRules);
    }
    if (this.target.kind === 'edge') {
      return (this.program.edgeRules || [])[this.target.ruleIdx] || null;
    }
    if (this.target.kind === 'vertex') {
      return (this.program.vertexRules || [])[this.target.ruleIdx] || null;
    }
    return null;
  }

  _getEditableOps(rule) {
    if (!rule || !rule.ops?.length) return [];
    const list = [];
    rule.ops.forEach((op, idx) => {
      if (!op.hidden && op.type !== 'color' && op.type !== 'material' && op.type !== 'open' && op.type !== 'shape') {
        list.push({ op, idx });
      }
    });
    return list;
  }

  _getActiveOp() {
    const rule = this._getActiveRule();
    const editable = this._getEditableOps(rule);
    if (editable.length === 0) return null;

    const direct = editable.find((e) => e.idx === this.target.opIdx);
    if (direct) return direct.op;

    this.target.opIdx = editable[0].idx;
    return editable[0].op;
  }

  _renderOpTabs() {
    const rule = this._getActiveRule();
    const editable = this._getEditableOps(rule);
    if (editable.length <= 1) {
      this.opTabsEl.classList.add('hidden');
      this.opTabsEl.innerHTML = '';
      return;
    }

    this.opTabsEl.classList.remove('hidden');
    this.opTabsEl.innerHTML = '';
    const activeIdx = this.target.opIdx;

    editable.forEach(({ op, idx }, order) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `subview-op-tab${idx === activeIdx ? ' is-active' : ''}`;
      btn.textContent = `${order + 1}. ${op.type}`;
      btn.title = tr(`Afficher les gizmos et réglages de ${op.type}`);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.target.opIdx === idx) return;
        this.target.opIdx = idx;
        this.lastFallbackKey = null;
        this._rebuildScene();
      });
      this.opTabsEl.appendChild(btn);
    });
  }

  _disposeChildren(group) {
    while (group.children.length > 0) {
      const c = group.children[0];
      group.remove(c);
      c.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
  }

  _rebuildScene() {
    if (!this.renderer || !this.basePoly || !this.program || !this.target) return;
    const sample = buildRepresentativeSample(this.basePoly, this.program, this.target);
    this.currentSample = sample;

    this._disposeChildren(this.ghostGroup);
    this._disposeChildren(this.sampleGroup);
    this._disposeChildren(this.gizmoGroup);
    this.gizmoHitMeshes = [];

    const activeOp = this._getActiveOp();
    this._renderOpTabs();
    const opSuffix = activeOp ? ` · ${activeOp.type}` : '';
    this.titleEl.textContent = `${this.target.label || this.target.ruleKey}${opSuffix}`;

    if (!sample) return;

    // 1. Render faint ghost neighbor polygons
    for (const poly of sample.ghostPolygons || []) {
      if (poly.length < 3) continue;
      const linePts = poly.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      linePts.push(linePts[0].clone());
      const lineGeom = new THREE.BufferGeometry().setFromPoints(linePts);
      const lineMat = new THREE.LineBasicMaterial({ color: '#64748b', transparent: true, opacity: 0.35 });
      this.ghostGroup.add(new THREE.Line(lineGeom, lineMat));

      const triPos = [];
      for (let i = 1; i < poly.length - 1; i++) {
        triPos.push(...poly[0], ...poly[i], ...poly[i + 1]);
      }
      const fGeom = new THREE.BufferGeometry();
      fGeom.setAttribute('position', new THREE.Float32BufferAttribute(triPos, 3));
      fGeom.computeVertexNormals();
      const fMat = new THREE.MeshBasicMaterial({
        color: '#475569',
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.ghostGroup.add(new THREE.Mesh(fGeom, fMat));
    }

    // 2. Render isolated sample geometry
    const { program } = sample;
    const cut = resolveCutsNow(sample.meshData);
    if (!cut) getManifoldModule().then(() => this._rebuildScene());
    const meshData = cut || sample.meshData;
    const addSolids = (verts, faces, smoothHint = false) => {
      if (!faces?.length) return;
      const tris = triangulateFaces(verts, faces);
      const byCol = new Map();
      for (const t of tris) {
        const key = t.color || '#cbd5e1';
        if (!byCol.has(key)) byCol.set(key, []);
        const arr = byCol.get(key);
        arr.push(...verts[t.a], ...verts[t.b], ...verts[t.c]);
      }
      for (const [col, pos] of byCol.entries()) {
        let geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        if (smoothHint || program.smooth) geom = mergeVertices(geom, 1e-4);
        geom.computeVertexNormals();
        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(col),
          roughness: 0.38,
          metalness: 0.16,
          flatShading: !(smoothHint || program.smooth),
          side: THREE.DoubleSide,
        });
        this.sampleGroup.add(new THREE.Mesh(geom, mat));

        const wireMat = new THREE.MeshBasicMaterial({
          color: '#0f172a',
          wireframe: true,
          transparent: true,
          opacity: 0.25,
        });
        this.sampleGroup.add(new THREE.Mesh(geom, wireMat));
      }
    };

    if (meshData.faces?.length) addSolids(meshData.vertices, meshData.faces, false);
    for (const s of meshData.solids || []) addSolids(s.vertices, s.faces, Boolean(s.smoothHint));
    for (const s of meshData.edgeSolids || []) addSolids(s.vertices, s.faces, Boolean(s.smoothHint));
    for (const s of meshData.vertexSolids || []) addSolids(s.vertices, s.faces, Boolean(s.smoothHint));

    // The shapes removed by begin(subtract), as ghosts
    const { bodyCuts = [], wideCutters = [], solids = [], edgeSolids = [], vertexSolids = [] } = sample.meshData;
    const cutters = new Set([...bodyCuts, ...wideCutters, ...[...solids, ...edgeSolids, ...vertexSolids].flatMap((s) => s.cuts || [])]);
    for (const c of cutters) {
      const pos = triangulateFaces(c.vertices, c.faces).flatMap((t) => [...c.vertices[t.a], ...c.vertices[t.b], ...c.vertices[t.c]]);
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const mat = new THREE.MeshBasicMaterial({ color: '#f43f5e', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
      this.sampleGroup.add(new THREE.Mesh(geom, mat));
    }

    // 3. Build interactive 3D gizmos for activeOp
    const specs = buildGizmoSpecs(sample.kind, plainOp(sample.kind, activeOp, sample.lengths), sample);
    const handleSize = Math.max(0.032, (sample.extent || 0.5) * 0.085);

    for (const spec of specs) {
      const col = new THREE.Color(spec.color);

      if (spec.mode === 'linear') {
        // Stem line from anchor to handle
        const stemGeom = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(...spec.anchor),
          new THREE.Vector3(...spec.pos),
        ]);
        const stemMat = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.75 });
        this.gizmoGroup.add(new THREE.Line(stemGeom, stemMat));

        // Visible handle cube
        const boxGeom = new THREE.BoxGeometry(handleSize, handleSize, handleSize);
        const boxMat = new THREE.MeshBasicMaterial({ color: col });
        const box = new THREE.Mesh(boxGeom, boxMat);
        box.position.set(...spec.pos);
        box.renderOrder = 10;
        box.userData.gizmoSpec = spec;
        box.userData.visualMesh = box;
        this.gizmoGroup.add(box);

        // Larger invisible hit sphere for effortless grabbing
        const hitGeom = new THREE.SphereGeometry(handleSize * 1.15, 8, 8);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hit = new THREE.Mesh(hitGeom, hitMat);
        hit.position.set(...spec.pos);
        hit.userData.gizmoSpec = spec;
        hit.userData.visualMesh = box;
        this.gizmoGroup.add(hit);
        this.gizmoHitMeshes.push(hit);
      } else if (spec.mode === 'rotate') {
        const arcR = spec.arcRadius;
        const arcGeom = new THREE.TorusGeometry(arcR, handleSize * 0.22, 8, 28, Math.PI * 0.7);
        const arcMat = new THREE.MeshBasicMaterial({ color: col });
        const arcMesh = new THREE.Mesh(arcGeom, arcMat);
        arcMesh.position.set(...spec.center);

        // Orient torus (default normal +Z) so its axis aligns with spec.axis
        const q = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 0, 1),
          new THREE.Vector3(...spec.axis).normalize()
        );
        arcMesh.quaternion.copy(q);
        arcMesh.renderOrder = 10;
        this.gizmoGroup.add(arcMesh);

        // Arrowhead cone at the tip of the arc
        const tipAngle = Math.PI * 0.7;
        const tipLocal = new THREE.Vector3(Math.cos(tipAngle) * arcR, Math.sin(tipAngle) * arcR, 0);
        const tangentLocal = new THREE.Vector3(-Math.sin(tipAngle), Math.cos(tipAngle), 0);
        const coneGeom = new THREE.ConeGeometry(handleSize * 0.55, handleSize * 1.15, 10);
        const coneMat = new THREE.MeshBasicMaterial({ color: col });
        const cone = new THREE.Mesh(coneGeom, coneMat);
        cone.position.copy(tipLocal);
        cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangentLocal);
        arcMesh.add(cone);

        // Invisible torus hit target
        const hitGeom = new THREE.TorusGeometry(arcR, handleSize * 0.9, 6, 18, Math.PI * 0.75);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hit = new THREE.Mesh(hitGeom, hitMat);
        hit.position.copy(arcMesh.position);
        hit.quaternion.copy(q);
        hit.userData.gizmoSpec = spec;
        hit.userData.visualMesh = arcMesh;
        this.gizmoGroup.add(hit);
        this.gizmoHitMeshes.push(hit);
      }
    }

    this.hintEl.textContent =
      specs.length > 0 ? t('subviewHintGizmos') : t('subviewHintReadonly');

    this._renderFallbackSliders(sample.kind, activeOp, specs);

    // Auto-frame camera cleanly on the exact bounding box center of the isolated element
    const frameKey = `${this.target.kind}:${this.target.ruleKey}`;
    if (this.lastFrameKey !== frameKey) {
      this.lastFrameKey = frameKey;
      this._frameSample();
    }
  }

  _renderFallbackSliders(kind, op, specs) {
    if (!op) {
      this.fallbackEl.classList.add('hidden');
      this.fallbackEl.innerHTML = '';
      return;
    }
    const schemas = kind === 'face' ? FACE_OP_SCHEMAS : kind === 'edge' ? EDGE_OP_SCHEMAS : VERTEX_OP_SCHEMAS;
    const schema = schemas[op.type];
    if (!schema || !schema.fields?.length) {
      this.fallbackEl.classList.add('hidden');
      this.fallbackEl.innerHTML = '';
      return;
    }

    const gizmoKeys = new Set(specs.map((s) => s.key));
    const fallbackFields = schema.fields.filter((f) => !gizmoKeys.has(f.key) && f.type !== 'multicolor');
    if (fallbackFields.length === 0) {
      this.fallbackEl.classList.add('hidden');
      this.fallbackEl.innerHTML = '';
      return;
    }

    const fbKey = `${kind}:${this.target.ruleKey}:${op.type}:${fallbackFields.map((f) => f.key).join(',')}`;
    if (this.lastFallbackKey === fbKey && (this.isEditingFallback || this.fallbackEl.contains(document.activeElement))) {
      return;
    }
    this.lastFallbackKey = fbKey;
    this.fallbackEl.classList.remove('hidden');
    this.fallbackEl.innerHTML = '';

    const grid = document.createElement('div');
    grid.className = 'subview-fallback-grid';

    for (const field of fallbackFields) {
      const row = document.createElement('label');
      row.className = 'subview-fb-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'subview-fb-label';
      nameEl.textContent = tFieldLabel(field.key, field.label || field.key);
      const fbTip = tFieldTip(field.tip || field.key);
      if (fbTip) nameEl.title = fbTip;
      row.appendChild(nameEl);

      if (field.type === 'color') {
        const colIn = document.createElement('input');
        colIn.type = 'color';
        colIn.className = 'subview-fb-color';
        colIn.value = op[field.key] || field.default || '#cbd5e1';
        colIn.addEventListener('input', () => {
          const liveOp = this._getActiveOp();
          if (!liveOp) return;
          liveOp[field.key] = colIn.value;
          this._rebuildScene();
          this.onParamChange(structuredClone(this.program), { commit: false });
        });
        colIn.addEventListener('change', () => {
          this.onParamChange(structuredClone(this.program), { commit: true });
        });
        row.appendChild(colIn);
      } else if (field.type === 'select' && Array.isArray(field.options)) {
        const sel = document.createElement('select');
        sel.className = 'subview-fb-select';
        const cur = op[field.key] ?? field.default ?? '';
        for (const optDef of field.options) {
          const opt = document.createElement('option');
          opt.value = typeof optDef === 'object' ? optDef.value : optDef;
          opt.textContent = typeof optDef === 'object' ? tr(optDef.label) : String(optDef);
          if (String(opt.value) === String(cur)) opt.selected = true;
          sel.appendChild(opt);
        }
        sel.addEventListener('change', () => {
          const liveOp = this._getActiveOp();
          if (!liveOp) return;
          const raw = sel.value;
          liveOp[field.key] = raw === '' ? undefined : (Number.isNaN(Number(raw)) ? raw : Number(raw));
          this._rebuildScene();
          this.onParamChange(structuredClone(this.program), { commit: true });
        });
        row.appendChild(sel);
      } else {
        const curVal = plainOp(kind, op, this.currentSample?.lengths)[field.key] ?? field.default ?? 0;
        const minVal = field.min ?? 0;
        const maxVal = field.max ?? 1;
        const stepVal = field.step ?? 0.01;

        const range = document.createElement('input');
        range.type = 'range';
        range.className = 'subview-fb-range';
        range.min = String(minVal);
        range.max = String(maxVal);
        range.step = String(stepVal);
        range.value = String(curVal);

        const fmt = (v) => (stepVal >= 1 ? String(Math.round(v)) : Number(v).toFixed(3).replace(/0+$/, '').replace(/\.$/, ''));
        const numIn = document.createElement('input');
        numIn.type = 'number';
        numIn.className = 'subview-fb-num';
        numIn.min = String(minVal);
        numIn.max = String(maxVal);
        numIn.step = String(stepVal);
        numIn.value = fmt(curVal);

        const applyValue = (rawVal, commit) => {
          const liveOp = this._getActiveOp();
          if (!liveOp) return;
          const parsed = Number(rawVal);
          if (Number.isNaN(parsed)) return;
          const clamped = clamp(parsed, minVal, maxVal);
          setParam(kind, liveOp, field.key, clamped, this.currentSample?.lengths);
          range.value = String(clamped);
          rangeBox.sync();
          if (document.activeElement !== numIn) {
            numIn.value = fmt(clamped);
          }
          this._rebuildScene();
          this.onParamChange(structuredClone(this.program), { commit });
        };

        range.addEventListener('input', () => {
          numIn.value = fmt(Number(range.value));
          applyValue(range.value, false);
        });
        range.addEventListener('change', () => {
          this.onParamChange(structuredClone(this.program), { commit: true });
        });
        numIn.addEventListener('input', () => {
          applyValue(numIn.value, false);
        });
        numIn.addEventListener('change', () => {
          const v = clamp(Number(numIn.value) || 0, minVal, maxVal);
          numIn.value = fmt(v);
          applyValue(v, true);
        });
        const rangeBox = sliderControl(range);
        row.append(rangeBox.el, numIn);
      }

      grid.appendChild(row);
    }

    this.fallbackEl.appendChild(grid);
  }

  _frameSample() {
    if (!this.camera || !this.controls) return;
    const box = new THREE.Box3();
    if (this.sampleGroup.children.length > 0) {
      box.setFromObject(this.sampleGroup);
    }
    if (this.gizmoGroup.children.length > 0) {
      box.expandByObject(this.gizmoGroup);
    }
    if (box.isEmpty()) {
      const d = Math.max(0.65, (this.currentSample?.extent || 0.5) * 2.4);
      this.controls.target.set(0, 0, 0);
      this.camera.position.set(d * 0.85, d * 0.65, d * 0.95);
      this.controls.update();
      return;
    }

    const center = box.getCenter(new THREE.Vector3());
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius, 0.12);
    const fovRad = (this.camera.fov * Math.PI) / 180;
    const dist = (radius / Math.sin(fovRad / 2)) * 1.18;

    const dir = new THREE.Vector3(0.75, 0.62, 0.88).normalize();
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.controls.update();
  }

  _updatePointer(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    return rect;
  }

  _raycastGizmos() {
    if (!this.gizmoHitMeshes.length) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.gizmoHitMeshes, false);
    return hits.length > 0 ? hits[0] : null;
  }

  _showTooltip(spec, val) {
    const unit = spec.unit || '';
    const txt = spec.step >= 1 ? `${Math.round(val)}${unit}` : `${val.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}${unit}`;
    this.tooltipEl.textContent = `${tFieldLabel(spec.key, spec.label)} (${spec.key}) : ${txt}`;
    this.tooltipEl.classList.remove('hidden');
  }

  _hideTooltip() {
    this.tooltipEl.classList.add('hidden');
  }

  _onPointerMove(e) {
    const rect = this._updatePointer(e);

    if (this.dragState) {
      const { spec, startClientX, startClientY, startValue, screenAxisX, screenAxisY, pixelsPerUnit } = this.dragState;
      const dx = e.clientX - startClientX;
      const dy = e.clientY - startClientY;

      let nextVal;
      if (spec.mode === 'linear') {
        const projPx = dx * screenAxisX + dy * screenAxisY;
        const deltaWorld = projPx / Math.max(pixelsPerUnit, 12);
        nextVal = startValue + deltaWorld * (spec.scaleFactor ?? 1);
      } else {
        // Rotational drag: horizontal + vertical sweep mapped to degrees
        const deltaDeg = dx * 0.9;
        nextVal = startValue + deltaDeg;
      }

      const step = e.shiftKey ? (spec.snap || spec.step) : spec.step;
      nextVal = clamp(roundTo(nextVal, step), spec.min, spec.max);
      nextVal = Number(nextVal.toFixed(4));

      const op = this._getActiveOp();
      if (op && op[spec.key] !== nextVal) {
        setParam(this.target.kind, op, spec.key, nextVal, this.currentSample?.lengths);
        if (op.type === 'frame' && spec.key === 'ratio' && op.holeScale !== undefined) {
          op.holeScale = undefined;
        }
        this._showTooltip(spec, nextVal);
        this._rebuildScene();
        this.onParamChange(structuredClone(this.program), { commit: false });
      }
      return;
    }

    const hit = this._raycastGizmos();
    if (this.hoveredHandle?.visualMesh) {
      this.hoveredHandle.visualMesh.scale.setScalar(1);
    }

    if (hit) {
      const spec = hit.object.userData.gizmoSpec;
      const vis = hit.object.userData.visualMesh;
      if (vis) vis.scale.setScalar(1.22);
      this.hoveredHandle = { spec, visualMesh: vis };
      this.renderer.domElement.style.cursor = 'grab';
      this._showTooltip(spec, spec.value);
    } else {
      this.hoveredHandle = null;
      this.renderer.domElement.style.cursor = '';
      this._hideTooltip();
    }
    void rect;
  }

  _onPointerDown(e) {
    if (e.button !== 0) return;
    const rect = this._updatePointer(e);
    const hit = this._raycastGizmos();
    if (!hit) return;

    e.stopPropagation();
    const spec = hit.object.userData.gizmoSpec;
    const op = this._getActiveOp();
    if (!op) return;

    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.renderer.domElement.style.cursor = 'grabbing';

    // Project 3D handle axis into 2D screen pixels for intuitive linear dragging
    let screenAxisX = 1;
    let screenAxisY = 0;
    let pixelsPerUnit = 160;

    if (spec.mode === 'linear') {
      const p0 = new THREE.Vector3(...spec.pos);
      const axis = new THREE.Vector3(...spec.axis).normalize();
      const p1 = p0.clone().addScaledVector(axis, 0.25);

      const ndc0 = p0.project(this.camera);
      const ndc1 = p1.project(this.camera);
      const sx0 = (ndc0.x * 0.5 + 0.5) * rect.width;
      const sy0 = (-ndc0.y * 0.5 + 0.5) * rect.height;
      const sx1 = (ndc1.x * 0.5 + 0.5) * rect.width;
      const sy1 = (-ndc1.y * 0.5 + 0.5) * rect.height;

      const vx = sx1 - sx0;
      const vy = sy1 - sy0;
      const lenPx = Math.hypot(vx, vy);
      if (lenPx > 2) {
        screenAxisX = vx / lenPx;
        screenAxisY = vy / lenPx;
        pixelsPerUnit = lenPx / 0.25;
      }
    }

    this.dragState = {
      pointerId: e.pointerId,
      spec,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startValue: plainOp(this.target.kind, op, this.currentSample?.lengths)[spec.key] ?? spec.def,
      screenAxisX,
      screenAxisY,
      pixelsPerUnit,
    };
    this._showTooltip(spec, this.dragState.startValue);
  }

  _onPointerUp(e) {
    if (!this.dragState) return;
    try {
      this.renderer.domElement.releasePointerCapture(this.dragState.pointerId);
    } catch { /* ignore */ }
    this.dragState = null;
    this.controls.enabled = true;
    this.renderer.domElement.style.cursor = '';
    this.onParamChange(structuredClone(this.program), { commit: true });
    void e;
  }

  _onDoubleClick(e) {
    this._updatePointer(e);
    const hit = this._raycastGizmos();
    if (!hit) return;
    const spec = hit.object.userData.gizmoSpec;
    const op = this._getActiveOp();
    if (!op) return;
    setParam(this.target.kind, op, spec.key, spec.def, this.currentSample?.lengths);
    this._showTooltip(spec, spec.def);
    this._rebuildScene();
    this.onParamChange(structuredClone(this.program), { commit: true });
  }

  /**
   * Project all active 3D gizmo hit targets to viewport pixel coordinates
   * (useful for automated E2E pointer-drag verification).
   */
  getGizmoScreenTargets() {
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const toScreen = (v) => {
      const p = v.clone().project(this.camera);
      return {
        clientX: rect.left + (p.x * 0.5 + 0.5) * rect.width,
        clientY: rect.top + (-p.y * 0.5 + 0.5) * rect.height,
      };
    };

    const targets = [];
    for (const hit of this.gizmoHitMeshes) {
      const spec = hit.userData?.gizmoSpec;
      if (!spec) continue;
      if (spec.mode === 'linear') {
        const p0 = new THREE.Vector3(...spec.pos);
        const axis = new THREE.Vector3(...spec.axis).normalize();
        const p1 = p0.clone().addScaledVector(axis, 0.25);
        const s0 = toScreen(p0);
        const s1 = toScreen(p1);
        const dx = s1.clientX - s0.clientX;
        const dy = s1.clientY - s0.clientY;
        const len = Math.hypot(dx, dy) || 1;
        targets.push({
          key: spec.key,
          mode: spec.mode,
          value: spec.value,
          def: spec.def,
          clientX: s0.clientX,
          clientY: s0.clientY,
          dragDX: (dx / len) * 55,
          dragDY: (dy / len) * 55,
        });
      } else if (spec.mode === 'rotate') {
        const midAngle = Math.PI * 0.35;
        const pt = new THREE.Vector3(
          Math.cos(midAngle) * spec.arcRadius,
          Math.sin(midAngle) * spec.arcRadius,
          0
        ).applyMatrix4(hit.matrixWorld);
        const s0 = toScreen(pt);
        targets.push({
          key: spec.key,
          mode: spec.mode,
          value: spec.value,
          def: spec.def,
          clientX: s0.clientX,
          clientY: s0.clientY,
          dragDX: 60,
          dragDY: 0,
        });
      }
    }
    return targets;
  }
}

/**
 * Manages multiple simultaneous draggable DesignSubView windows (keyed by ruleKey).
 */
export class DesignSubViewManager {
  constructor(parentEl, { onParamChange, onWindowsChange }) {
    this.parentEl = parentEl;
    this.onParamChange = onParamChange;
    this.onWindowsChange = onWindowsChange;
    this.windows = new Map(); // ruleKey -> DesignSubView
    this.zCounter = 25;
    this.spawnCounter = 0;
    this.theme = 'dark';
  }

  _notifyChange() {
    this.onWindowsChange?.(new Set(this.windows.keys()));
  }

  _bringToFront(win) {
    this.zCounter++;
    win.root.style.zIndex = String(this.zCounter);
  }

  toggle(basePoly, program, target) {
    if (!target?.ruleKey) return;
    const existing = this.windows.get(target.ruleKey);
    if (existing) {
      existing.close();
      return;
    }
    this.open(basePoly, program, target);
  }

  open(basePoly, program, target) {
    if (!target?.ruleKey) return;
    let win = this.windows.get(target.ruleKey);
    if (!win) {
      // Cap at 5 simultaneous WebGL sub-view windows to stay safely under browser context limits
      if (this.windows.size >= 5) {
        const oldestKey = this.windows.keys().next().value;
        this.windows.get(oldestKey)?.close();
      }
      win = new DesignSubView(this.parentEl, {
        onParamChange: this.onParamChange,
        offsetIndex: this.spawnCounter++,
        theme: this.theme,
        onFocusWindow: (w) => this._bringToFront(w),
        onClose: () => {
          this.windows.delete(target.ruleKey);
          this._notifyChange();
        },
      });
      this.windows.set(target.ruleKey, win);
    }
    this._bringToFront(win);
    win.open(basePoly, program, target);
    this._notifyChange();
  }

  updateAll(basePoly, program) {
    for (const win of this.windows.values()) {
      if (!win.dragState && !win.isEditingFallback) {
        win.updateData(basePoly, program);
      }
    }
  }

  setTheme(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    for (const win of this.windows.values()) {
      win.setTheme(this.theme);
    }
  }

  refreshI18n() {
    for (const win of this.windows.values()) {
      win.refreshI18n();
    }
  }
}
