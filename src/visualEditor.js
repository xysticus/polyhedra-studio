/**
 * Visual Modifier Stack + Live Sliders editor (Blender-style),
 * data-driven from visualSchema.js and bidirectionally synced with the DSL.
 */

import { MORPH_DUAL } from './morph.js';
import { KeepTyping } from './keepTyping.js';
import { DEFAULT_FACE_COLORS, applyLook } from './newLooks.js';
import {
  EDGE_OP_SCHEMAS,
  FACE_OP_SCHEMAS,
  VERTEX_OP_SCHEMAS,
  formatEdgeSelector,
  formatVertexSelector,
} from './visualSchema.js';
import { analyzeRuleActivity } from './polyEngine.js';
import { chancesOf, faceRuleKey, faceRuleKeys, formatFaceSelector, sameSelector, variantsOf, STANDS, ZONE_ANGLES, ZONE_SPECIFICITY, ZONES } from './orientation.js';
import { getMotifShapes2D, listCustomSvgMotifs, MOTIF_GROUPS, motifToSVG, registerCustomSvgMotif } from './engraveMotifs.js';
import { lengthRole, lengthToNumber, numberToLength } from './lengths.js';
import { formatRandomExpr, isRandomExpr } from './rng.js';
import { callsShape, isReservedName, removeShape, shapeFits, shapeKeys, shapeNames, shapesNamed, shapeUse } from './shapes.js';
import { DEFAULT_STRIPES, isStepped } from './stepColors.js';
import { adjustColor, COLOR_ADJUST_KEYS, hasColorAdjust, hsbHex, hsbNode, hsbOf, hsbTextToHex, isPlainHsb, swatchColor } from './colorAdjust.js';
import { PBR_PROP_DEFS, MATERIAL_PRESETS, resolveMaterialProps } from './materials.js';
import { animateSetting, fixSetting, getPath, settingGroups } from './timeTrack.js';
import { animateMenu } from './timeTracks.js';
import { applyMaterial, definitionUsers } from './definitions.js';
import { formatRuleLabel, programRules } from './inspector.js';
import { DEFAULT_FOCAL, DEFAULT_FRAMING, FOCAL_RANGE, isFramed, keptCamera } from './cameraFraming.js';
import { LAMP_LIMITS, LAMP_PLACE, LAMP_ROLES, STUDIO_PRESETS, studioAtTime, TEMPERATURE_RANGE } from './studio.js';
import { BOX_DEFAULTS, BOX_LIMITS } from './studioBox.js';
import { hasScenery, PLACE_TABLES, PLACES, placeName, placeOf, placePage, polyhavenAsset, TABLE_EDGE } from './backgrounds.js';
import { SOCLES, TABLES, presetBlock, supportCode } from './supportPresets.js';
import { t, tr, tExtra, tFaceLabel, tFieldLabel, tFieldTip, tOpLabel, tOpTip } from './i18n.js';
import { numberControl, sliderControl } from './sliderControl.js';
import { cameraUsesTime, parseTimeExpr } from './timeExpr.js';

const FACE_NAMES = {
  3: 'Triangles',
  4: 'Carrés',
  5: 'Pentagones',
  6: 'Hexagones',
  7: 'Heptagones',
  8: 'Octogones',
  10: 'Décagones',
  12: 'Dodécagones',
};


const EYE_OPEN_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_OFF_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>`;
const LOUPE_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`;

function faceLabel(sides, count) {
  return tFaceLabel(sides, count);
}

function fmtDisplay(v, step) {
  if (typeof v !== 'number' || Number.isNaN(v)) return '—';
  if (step >= 1) return String(Math.round(v));
  const decimals = step < 0.01 ? 3 : 2;
  return v.toFixed(decimals);
}

/** A call to a shape flows as its content does (that of its first variant). */
export function computeFaceOpFlow(ops = [], program = null) {
  const flat = [];
  const owner = [];
  const add = (list, k, seen) => list.forEach((op, i) => {
    const own = k ?? i;
    if (op?.type !== 'shape' || op.hidden) {
      flat.push(op);
      owner.push(own);
    } else if (program && !seen.includes(op.name)) {
      add(shapesNamed(program, op.name)[0]?.ops || [], own, [...seen, op.name]);
    }
  });
  add(ops, null, []);
  const flows = flatOpFlow(flat);
  let closed = false;
  return ops.map((op, i) => {
    const inner = flows.filter((_, k) => owner[k] === i);
    if (inner.length) closed = inner.at(-1).closedAfter;
    if (op?.type !== 'shape') return inner[0];
    const made = inner.filter((f) => f.flow !== 'state' && f.flow !== 'hidden');
    const ignored = made.length > 0 && made.every((f) => f.flow === 'ignored');
    return { flow: op.hidden ? 'hidden' : ignored ? 'ignored' : 'state', closedAfter: closed, reasons: [] };
  });
}

function flatOpFlow(ops) {
  const isNonZero = (v) => (isRandomExpr(v) ? true : Math.abs(Number(v) || 0) > 1e-6);
  const isNotOne = (v) => (isRandomExpr(v) ? true : Math.abs((Number(v) ?? 1) - 1) > 1e-4);

  let closed = false;
  let branch = null;
  let aside = false; // after an extrusion made apart, outside a begin(): on its top, away from the shell
  let ended = false; // after a dome closed in a point, outside a begin(): nothing more goes on

  return ops.map((op) => {
    if (op?.type === 'begin') {
      branch = op;
      aside = false;
      ended = false;
      closed = false;
      return { flow: op.hidden ? 'hidden' : 'base', subKind: op.mode, closedAfter: closed, reasons: [] };
    }
    if (!op || op.hidden || branch?.hidden) {
      return { flow: 'hidden', closedAfter: closed, reasons: [] };
    }

    const t = op.type;
    if (t === 'color' || t === 'material') {
      return { flow: 'state', closedAfter: closed, reasons: [] };
    }

    if (ended) return { flow: 'ignored', closedAfter: closed, reasons: [] };
    if (t === 'dome' && !branch) {
      // a closed solid on the face; what follows goes on on its flat top, or nothing does when it ends in a point
      const h = op.height?.expr === 'length' ? op.height.value : op.height;
      const hollow = !isRandomExpr(h) && Number(h ?? 0.3) < 0;
      const flatTop = isNonZero(op.top);
      aside = true;
      if (flatTop) closed = false;
      else ended = true;
      return { flow: 'solid', subKind: hollow ? 'carve' : null, onTop: flatTop, pointed: !flatTop, closedAfter: closed, reasons: [] };
    }
    if (t === 'engrave' && op.mode === 'through') {
      const wide = branch?.mode === 'subtract' && branch.from === 'all';
      return { flow: 'solid', wide, subKind: 'subtract', closedAfter: closed, reasons: [] };
    }
    if ((branch || aside) && t === 'open') return { flow: 'ignored', closedAfter: closed, reasons: [] };
    if (aside && t !== 'inset' && t !== 'extrude' && t !== 'twist') {
      return { flow: 'solid', subKind: t === 'engrave' && op.mode === 'carve' ? 'carve' : null, closedAfter: closed, reasons: [] };
    }
    if (branch && t !== 'inset') {
      return {
        flow: 'solid',
        wide: branch.from === 'all',
        subKind: branch.mode === 'subtract' ? 'subtract' : t === 'engrave' && op.mode === 'carve' ? 'carve' : null,
        closedAfter: closed,
        reasons: [],
      };
    }

    if (t === 'frame' || t === 'corners' || t === 'scatter') {
      return { flow: 'solid', closedAfter: closed, reasons: [] };
    }

    if (t === 'engrave') {
      return {
        flow: 'solid',
        subKind: op.mode === 'carve' ? 'carve' : 'relief',
        closedAfter: closed,
        reasons: [],
      };
    }

    if (t === 'extrude' || t === 'twist') {
      const reasons = [];
      if (isNonZero(op.bevel)) reasons.push('bevel > 0');
      if (isRandomExpr(op.round) || (op.round ?? 0) > 0) reasons.push('round > 0');
      if (isNonZero(op.fillet)) reasons.push('fillet > 0');
      if (isNonZero(op.outset)) reasons.push('outset ≠ 0');
      if ((op.anchor ?? 'out') !== 'out') reasons.push(`anchor: ${op.anchor}`);
      if (isNotOne(op.baseScale)) reasons.push('baseScale ≠ 1');
      if (isNonZero(op.roll)) reasons.push('roll ≠ 0');
      if (isStepped(op)) reasons.push('stepped');
      if (op.cornerColor) reasons.push('cornerColor');

      if (reasons.length > 0 || aside) {
        // what follows goes on on its top
        aside = true;
        closed = false;
        return { flow: 'solid', onTop: true, closedAfter: closed, reasons };
      }
      if (closed) {
        return { flow: 'ignored', closedAfter: closed, reasons: [] };
      }
      return { flow: 'cap', closedAfter: closed, reasons: [] };
    }

    if (t === 'pyramid' || t === 'stellate') {
      const reasons = [];
      if (isRandomExpr(op.round) || (op.round ?? 0) > 0) reasons.push('round > 0');
      if (isNonZero(op.outset)) reasons.push('outset ≠ 0');
      if ((op.anchor ?? 'out') !== 'out') reasons.push(`anchor: ${op.anchor}`);
      if (isNotOne(op.baseScale)) reasons.push('baseScale ≠ 1');
      if (isNonZero(op.roll)) reasons.push('roll ≠ 0');
      if (isNonZero(op.twist)) reasons.push('twist ≠ 0');
      if (op.cornerColor) reasons.push('cornerColor');

      if (reasons.length > 0) {
        return { flow: 'solid', closedAfter: closed, reasons };
      }
      if (closed) {
        return { flow: 'ignored', closedAfter: closed, reasons: [] };
      }
      closed = true;
      return { flow: 'end', closedAfter: closed, reasons: [] };
    }

    if (t === 'inset' || t === 'hollow') {
      if (closed) {
        return { flow: 'ignored', closedAfter: closed, reasons: [] };
      }
      return { flow: 'cap', closedAfter: closed, reasons: [] };
    }

    if (t === 'open') {
      if (closed) {
        return { flow: 'ignored', closedAfter: closed, reasons: [] };
      }
      closed = true;
      return { flow: 'end', closedAfter: closed, reasons: [] };
    }

    return { flow: 'state', closedAfter: closed, reasons: [] };
  });
}

const OUTLINE_LABELS = { round: 'Rond', square: 'Carré', hexagon: 'Hexagone', octagon: 'Octogone', sides: 'Nombre de côtés…', face: 'Face posée' };
const SOCLE_FIELDS = [
  { key: 'size', label: 'Largeur', tip: 'Largeur du socle : à 1, un peu plus large que l’appui du modèle', min: 0.2, max: 3, dslMax: 5, step: 0.05, usual: 1 },
  { key: 'height', label: 'Épaisseur du plateau', tip: 'Épaisseur du plateau de départ, sur lequel agissent les opérations, en part de la distance du centre du socle à ses côtés', min: 0.01, max: 1, dslMax: 5, step: 0.01, usual: 0.08 },
];
const TABLE_FIELD = { key: 'edge', label: 'Éloignement du bord', tip: 'La distance du modèle au bord de la table, en rayons du modèle', min: 1.2, max: 10, dslMin: TABLE_EDGE[0], dslMax: TABLE_EDGE[1], step: 0.1 };
const TABLE_TURN = { key: 'turn', label: 'Biais du bord', tip: 'Tourne le bord droit, en degrés ; à 0 il est droit devant la caméra du code (camera(azimuth: …))', min: -60, max: 60, dslMin: -180, dslMax: 180, step: 1, usual: 0 };
const PLACE_FIELDS = [
  { key: 'turn', label: 'Orientation', tip: 'Fait tourner le lieu autour du modèle, en degrés : ce qu’on voit derrière lui, et d’où vient la lumière', min: -180, max: 180, dslMin: -360, dslMax: 360, step: 1, usual: 0 },
  { key: 'light', label: 'Lumière', tip: 'La force de la lumière du lieu, 1 étant la sienne', min: 0, max: 3, dslMax: 10, step: 0.05, usual: 1 },
  { key: 'blur', label: 'Flou', tip: 'Rend le lieu flou derrière le modèle, de 0 (net) à 1 ; l’éclairage ne change pas', min: 0, max: 1, dslMax: 1, step: 0.01, usual: 0 },
];

const CAMERA_FIELDS = [
  { key: 'azimuth', label: 'Autour du modèle', tip: 'Fait tourner la caméra autour du modèle, en degrés', min: -180, max: 180, dslMin: -360, dslMax: 360, step: 1, usual: DEFAULT_FRAMING.azimuth, always: true },
  { key: 'elevation', label: 'Hauteur de la caméra', tip: 'L’angle d’où elle regarde, en degrés : 0 à la hauteur du modèle, 85 presque au-dessus, négatif par-dessous', min: -85, max: 85, dslMax: 85, step: 1, usual: DEFAULT_FRAMING.elevation, always: true },
  { key: 'distance', label: 'Éloignement', tip: 'La distance de la caméra au point qu’elle vise', min: 1, max: 20, dslMin: 0.3, dslMax: 100, step: 0.1, usual: DEFAULT_FRAMING.distance, always: true },
  { key: 'focal', label: 'Focale', tip: 'La focale de l’objectif, en millimètres : longue (85), elle rapproche et aplatit comme un téléobjectif ; courte (20), elle élargit ; 50 voit comme l’œil', min: 10, max: 200, dslMin: FOCAL_RANGE[0], dslMax: FOCAL_RANGE[1], step: 1, usual: DEFAULT_FOCAL },
  { key: 'roll', label: 'Inclinaison', tip: 'Penche la caméra, en degrés ; la vue passe alors en rotation libre', min: -45, max: 45, dslMin: -180, dslMax: 180, step: 1, usual: 0 },
];
// the studio (studio(…)): its lamps, what plastics reflect, the light from everywhere
const LAMP_NAMES = { key: 'Lumière principale', fill: 'Lumière d’appoint', rim: 'Contre-jour' };
const LAMP_TIPS = {
  key: 'La lampe qui éclaire le plus, et dont le modèle fait l’ombre',
  fill: 'Une lampe plus douce, de l’autre côté, qui éclaircit les ombres',
  rim: 'Une lampe par-dessous et derrière, qui détache le bord du modèle ; dans la vue seulement',
};
const LAMP_FIELDS = [
  { key: 'intensity', label: 'Intensité', tip: 'La force de la lampe : 1 est celle du studio classique ; à 0, le studio autour éclaire encore un peu', min: 0, max: 4, dslMax: 20, step: 0.05 },
  { key: 'azimuth', label: 'Autour du modèle', tip: 'D’où vient la lampe, en degrés autour du modèle', min: -180, max: 180, dslMin: -360, dslMax: 360, step: 1 },
  { key: 'elevation', label: 'Hauteur', tip: 'La hauteur de la lampe, en degrés : 0 à la hauteur du modèle, 89 au-dessus, négatif par-dessous', min: -89, max: 89, step: 1 },
  { key: 'distance', label: 'Éloignement', tip: 'L’éloignement de la lampe, en rayons du modèle. La lumière reste la même au centre du modèle ; plus près, elle faiblit plus vite d’un bout à l’autre du modèle, et ses ombres sont plus douces. Se voit dans ◉ Photo, le film en qualité photo et Blender', min: LAMP_LIMITS.distance[0], max: 20, dslMax: LAMP_LIMITS.distance[1], step: 0.1 },
  { key: 'size', label: 'Taille du panneau', tip: 'La largeur du panneau de la lampe, en rayons du modèle : plus grand, il donne des ombres plus douces. Se voit dans ◉ Photo, le film en qualité photo et Blender', min: LAMP_LIMITS.size[0], max: 10, dslMax: LAMP_LIMITS.size[1], step: 0.1 },
  { key: 'temperature', label: 'Température', tip: 'La teinte de la lampe, en kelvins : 2700 une ampoule, 6500 un ciel couvert ; elle remplace une couleur écrite dans le code', min: TEMPERATURE_RANGE[0], max: TEMPERATURE_RANGE[1], step: 100 },
];

/** A lamp put by its position, said by its angles and its distance instead, rounded as the sliders show them. */
function lampAngles(lamp) {
  const p = lamp.position;
  delete lamp.position;
  if (!Array.isArray(p) || !p.every((v) => typeof v === 'number')) return;
  const [x, y, z] = p;
  const d = Math.hypot(x, y, z);
  if (d < 1e-9) return;
  const round = (v, k) => Math.round(v * k) / k;
  lamp.azimuth = round((Math.atan2(x, z) * 180) / Math.PI, 1);
  lamp.elevation = round(Math.max(-89, Math.min(89, (Math.asin(y / d) * 180) / Math.PI)), 1);
  lamp.distance = round(Math.max(LAMP_LIMITS.distance[0], Math.min(LAMP_LIMITS.distance[1], d)), 10);
}
const STUDIO_FIELDS = [
  { key: 'reflections', label: 'Reflets', tip: 'Ce que reflètent les plastiques et les métaux : le réglage qui éclaire le plus, car il débouche les ombres, au prix de couleurs plus pâles', min: 0, max: 3, step: 0.01 },
];
const AMBIENT_FIELD = { key: 'intensity', label: 'Lumière d’ambiance', tip: 'La lumière qui vient de partout : 1 est celle du studio classique', min: 0, max: 3, dslMax: 10, step: 0.05, usual: 1 };
// the box of the studio (box(…)), in radii of the model
const BOX_FIELDS = [
  { key: 'size', label: 'Largeur', tip: 'La largeur et la profondeur de la boîte, en rayons du modèle', min: BOX_LIMITS.size[0], max: 20, dslMax: BOX_LIMITS.size[1], step: 0.5, usual: BOX_DEFAULTS.size },
  { key: 'height', label: 'Hauteur du mur', tip: 'La hauteur du mur au-dessus du sol, ou de la table s’il y en a une, en rayons du modèle', min: BOX_LIMITS.height[0], max: 10, dslMax: BOX_LIMITS.height[1], step: 0.1, usual: BOX_DEFAULTS.height },
  { key: 'curve', label: 'Courbe', tip: 'Le rayon de la courbe qui relie le sol au mur, en rayons du modèle : à 0, un angle', min: BOX_LIMITS.curve[0], max: 5, dslMax: BOX_LIMITS.curve[1], step: 0.05, usual: BOX_DEFAULTS.curve },
  { key: 'turn', label: 'Orientation', tip: 'Tourne la boîte autour du modèle, en degrés ; à 0, le mur est face à la caméra du code', min: BOX_LIMITS.turn[0], max: BOX_LIMITS.turn[1], step: 1, usual: BOX_DEFAULTS.turn },
];

const CAMERA_AIM = { key: 1, label: 'Hauteur du point visé', tip: 'Monte ou descend le point que vise la caméra : le modèle descend ou monte dans l’image', min: -2, max: 2, dslMin: -50, dslMax: 50, step: 0.05 };

export class VisualEditor {
  constructor(
    leftContainer,
    rightContainer,
    { onProgramChange, onRuleHover = null, onRuleFocus = null, onOpInteract = null, onBeforeLook = null, onLook = null, onLookHintClose = null, onSelect = null, onAnimate = null, onShowTrack = null, onPickPolyhedron = null, camera = null }
  ) {
    this.leftContainer = leftContainer;
    this.rightContainer = rightContainer;
    this._keepTyping = new KeepTyping([this.leftContainer, this.rightContainer]);
    this.onProgramChange = onProgramChange;
    this.onRuleHover = onRuleHover;
    this.onRuleFocus = onRuleFocus;
    this.onOpInteract = onOpInteract;
    this.onBeforeLook = onBeforeLook;
    this.onLook = onLook;
    this.onLookHintClose = onLookHintClose;
    /** The selection changed; a setting was animated, or fixed again (the new program); show the track of a setting. */
    this.onSelect = onSelect;
    this.onAnimate = onAnimate;
    this.onShowTrack = onShowTrack;
    /** Choose a convex polyhedron in the catalogue: { id, title, onPick }. */
    this.onPickPolyhedron = onPickPolyhedron;
    /**
     * The view: framing() → where its camera is (framingFromCamera), null when it cannot be kept; moved(), whether it
     * left the camera of the code; goBack() to it.
     */
    this.camera = camera;
    /** The polyhedron has no rule for its faces: the Faces section points at its looks. */
    this.lookHint = false;
    this.program = null;
    this.summary = null;
    this.openKeys = new Set();
    this._initializedOpen = false;
    this.lockedFocusKey = null;
    this.openSubViewKeys = new Set();
    this._hoverTimer = null;
    /** What the inspector shows: { key, op } = a rule (or a shape, a material) and maybe one of its operations. */
    this.selection = null;
    this.modelStats = {};
  }

  /** Rules, shapes and materials of the program, with their keys. */
  _entries() {
    return programRules(this.program);
  }

  /** Show the settings of a rule, or of one of its operations, in the right column; null: the model. */
  select(key, op = null, { reveal = false, face = null } = {}) {
    this.selection = key ? { key, op } : null;
    // the face clicked in the 3D view, by its number
    this.pickedFace = face && key?.startsWith('face:') ? face : null;
    this._bindSelection();
    this._renderInspector();
    (this.rightContainer.closest('.sidebar') || this.rightContainer).scrollTop = 0;
    const card = this._markSelection();
    if (reveal && card) {
      const section = card.closest('.ve-section');
      if (section) section.open = true;
      const reserve = card.closest('.ve-reserve');
      if (reserve) reserve.open = true;
      card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    this.onSelect?.(this.selection);
    // on a small screen, the inspector is below
    if (key && window.matchMedia?.('(max-width: 900px)').matches) this.rightContainer.scrollIntoView({ behavior: 'smooth' });
  }

  /** Select something that has just been added to the program, before _emit(true). */
  _selectNew(rule, op = null) {
    this.selection = { key: null, rule, op: op ? rule.ops.indexOf(op) : null, opRef: op };
  }

  /** Find the selection in the program, by its key. */
  _bindSelection() {
    const sel = this.selection;
    if (!sel) return;
    const entry = this._entries().find((e) => e.key === sel.key);
    if (!entry) {
      this.selection = null;
      return;
    }
    sel.rule = entry.rule;
    const op = sel.op === null ? null : entry.rule.ops?.[sel.op];
    // another operation took its place
    if (!op || (sel.opType && sel.opType !== op.type)) sel.op = null;
    sel.opRef = sel.op === null ? null : op;
    sel.opType = sel.opRef?.type;
  }

  /** After a rule or an operation was moved, added or removed: where the selection is now. */
  _trackSelection() {
    const sel = this.selection;
    if (!sel) return;
    const entry = this._entries().find((e) => e.rule === sel.rule);
    if (!entry) {
      this.selection = null;
      return;
    }
    const op = sel.opRef ? entry.rule.ops.indexOf(sel.opRef) : -1;
    this.selection = { ...sel, key: entry.key, op: op < 0 ? null : op, opType: op < 0 ? undefined : sel.opRef.type };
  }

  _markSelection() {
    const sel = this.selection;
    let found = null;
    this.leftContainer.querySelectorAll('[data-rule-key].ve-rule-card, [data-rule-key].ve-material-card').forEach((card) => {
      const here = Boolean(sel && card.dataset.ruleKey === sel.key);
      const ofOp = here && sel.op !== null && sel.op !== undefined;
      // the rule itself is being edited, or one of its operations
      card.classList.toggle('is-selected', here && !ofOp);
      card.classList.toggle('has-selection', ofOp);
      if (here) found = card;
      card.querySelectorAll(':scope > .ve-op-stack > .ve-op-card').forEach((row) => {
        const on = ofOp && Number(row.dataset.op) === sel.op;
        row.classList.toggle('is-selected', on);
        if (on) found = row;
      });
    });
    // a folded section says that what is being edited is inside
    this.leftContainer.querySelectorAll('.ve-section, .ve-reserve').forEach((section) => {
      section.classList.toggle('has-selection', Boolean(found && section.contains(found)));
    });
    return found;
  }

  /** Dimensions and printability, shown when nothing is selected. */
  setModelStats(stats) {
    Object.assign(this.modelStats, stats);
    if (this.program && !this.selection) this._renderInspector();
  }

  _renderInspector() {
    this._settings = null;
    const root = this.rightContainer;
    root.innerHTML = '';
    const el = (tag, cls, text) => {
      const node = document.createElement(tag);
      node.className = cls;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const entry = this.selection && this._entries().find((e) => e.key === this.selection.key);
    root.closest('.sidebar')?.classList.toggle('has-selection', Boolean(entry));
    if (!entry) {
      const stats = el('dl', 've-model-stats');
      const { size, printHtml } = this.modelStats;
      if (size) stats.append(el('dt', '', tr('Dimensions')), el('dd', '', size));
      if (printHtml) {
        const dd = el('dd', '');
        dd.innerHTML = printHtml;
        stats.append(el('dt', '', tr('Maillage STL')), dd);
      }
      root.append(stats, el('p', 've-inspector-hint', tr('Clique sur une opération à gauche, ou sur le modèle, pour la régler ici.')));
      const menu = animateMenu(this.program, null, (program, row) => this.onAnimate?.(program, row.id));
      if (menu) root.append(menu);
      return;
    }

    const panel = el('div', 've-inspector');
    const head = el('div', 've-inspector-head');
    const crumbs = el('span', 've-inspector-title');
    const { rule, kind, rules, key } = entry;
    const { op: opIdx } = this.selection;
    const op = opIdx === null ? null : rule.ops?.[opIdx];
    const label = formatRuleLabel(entry) + (kind === 'material' ? '' : this._variantSuffix(rule, rules));
    if (op) {
      const schema = entry.schemas[op.type];
      const up = el('button', 've-inspector-up', label);
      up.type = 'button';
      up.title = tr('Toute la règle');
      up.addEventListener('click', () => this.select(key));
      crumbs.append(up, el('span', '', ` › ${this._opLabel(op, schema)}`));
    } else {
      crumbs.textContent = label;
    }
    const close = el('button', 've-icon-btn ve-inspector-close', '✕');
    close.type = 'button';
    close.title = tr('Revenir aux informations du modèle');
    close.addEventListener('click', () => this.select(null));
    head.append(crumbs, close);
    panel.append(head);
    root.append(panel);

    if (kind === 'material') {
      panel.append(this._materialIntro(entry.name), this._buildMaterialFields(entry.name));
      return;
    }
    const ruleTarget = entry.target;
    if (op) {
      const schema = entry.schemas[op.type];
      const fields = schema?.fields.length && this._buildOpFields(op, opIdx, rule.ops, schema, `${key}:${opIdx}:${op.type}`);
      const body = el('div', 've-op-card ve-inspector-op');
      body.append(fields || el('p', 've-inspector-hint', tr('Cette opération n’a pas de réglage.')));
      this._notifyInteract(body, op, opIdx, ruleTarget);
      panel.append(body);
      return;
    }
    if (kind === 'shape') {
      const row = el('div', 've-zone-row');
      row.append(...this._variantControls(rule, rules, tr('Ajouter une autre version de cette forme : à chaque emploi, l’une d’elles est tirée au hasard')));
      panel.append(row);
    } else if (kind === 'place') {
      const box = el('div', 've-fields ve-place-fields');
      box.append(...PLACE_FIELDS.map((field) => this._usualSlider(rule, field)));
      const page = el('a', 've-place-page', `${tr('Cette image sur Poly Haven')} ↗`);
      Object.assign(page, { href: placePage(rule.place), target: '_blank', rel: 'noreferrer' });
      box.append(page);
      panel.append(box);
      return;
    } else if (kind === 'camera') {
      panel.append(this._cameraFields());
      return;
    } else if (kind === 'studio') {
      panel.append(this._studioFields());
      return;
    } else if (kind === 'box') {
      panel.append(this._boxFields(rule));
      return;
    } else if (kind === 'socle') {
      panel.append(this._socleFields(rule));
    } else if (kind === 'table') {
      if (hasScenery(this.program)) panel.append(this._tableShape(rule));
    } else {
      if (kind === 'face' && this.pickedFace) panel.append(this._pickedFaceRow(rule, rules));
      panel.append(this._zoneRow(rule, rules));
    }
    const stack = el('div', 've-op-stack');
    rule.ops.forEach((o, i) => stack.append(this._buildOpCard({
      op: o, opIdx: i, opsArray: rule.ops, schemas: entry.schemas, cardKey: `${key}:${i}:${o.type}`, ruleTarget, few: rule.ops.length <= 3,
    })));
    panel.append(stack);
  }

  setOpenSubViews(keysSet) {
    this.openSubViewKeys = keysSet instanceof Set ? new Set(keysSet) : new Set(keysSet || []);
    for (const root of [this.leftContainer, this.rightContainer]) {
      root.querySelectorAll('.ve-subview-btn[data-rule-key]').forEach((btn) => {
        const isOpen = this.openSubViewKeys.has(btn.dataset.ruleKey);
        btn.classList.toggle('is-active', isOpen);
        btn.setAttribute('aria-pressed', String(isOpen));
      });
    }
  }

  setLockedFocus(ruleKey) {
    this.lockedFocusKey = ruleKey || null;
    for (const root of [this.leftContainer, this.rightContainer]) {
      root.querySelectorAll('.ve-focus-btn').forEach((btn) => {
        const isLocked = btn.dataset.ruleKey === this.lockedFocusKey;
        btn.classList.toggle('is-active', isLocked);
        btn.setAttribute('aria-pressed', String(isLocked));
      });
    }
  }

  setHighlightedRule(ruleKey, { scroll = false } = {}) {
    const key = ruleKey || null;
    let matchedCard = null;
    for (const root of [this.leftContainer, this.rightContainer]) {
      root.querySelectorAll('.ve-rule-card[data-rule-key]').forEach((card) => {
        const isMatch = Boolean(key && card.dataset.ruleKey === key);
        card.classList.toggle('is-highlighted', isMatch);
        if (isMatch) matchedCard = card;
      });
    }
    if (scroll && matchedCard) {
      matchedCard.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  _clearHighlightIfMatches(ruleKey) {
    clearTimeout(this._hoverTimer);
    this._hoverTimer = null;
    this.onRuleHover?.(null);
    if (this.lockedFocusKey === ruleKey) {
      this.setLockedFocus(null);
      this.onRuleFocus?.(null);
    }
  }

  _attachRuleHeaderFocus(_header, actions, ruleKey, targetMeta) {
    const isSubOpen = this.openSubViewKeys.has(ruleKey);
    const subBtn = document.createElement('button');
    subBtn.type = 'button';
    subBtn.className = `ve-icon-btn ve-subview-btn${isSubOpen ? ' is-active' : ''}`;
    subBtn.dataset.ruleKey = ruleKey;
    subBtn.setAttribute('aria-pressed', String(isSubOpen));
    subBtn.title = t('subviewBtnTitle');
    subBtn.textContent = '◫';
    subBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onOpInteract?.({ ...targetMeta, opIdx: 0, toggleSubView: true, pin: true });
    });

    if (targetMeta.shape) {
      actions.prepend(subBtn);
      return;
    }

    const isLocked = this.lockedFocusKey === ruleKey;
    const focusBtn = document.createElement('button');
    focusBtn.type = 'button';
    focusBtn.className = `ve-icon-btn ve-focus-btn${isLocked ? ' is-active' : ''}`;
    focusBtn.dataset.ruleKey = ruleKey;
    focusBtn.setAttribute('aria-pressed', String(isLocked));
    focusBtn.title = t('focusRuleTitle');
    focusBtn.innerHTML = LOUPE_SVG;
    focusBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = this.lockedFocusKey === ruleKey ? null : ruleKey;
      this.setLockedFocus(next);
      this.onRuleFocus?.(next);
    });

    actions.prepend(subBtn, focusBtn);
  }

  render(program, summary) {
    this.program = structuredClone(program);
    this.summary = summary;
    this.inactiveKeys = analyzeRuleActivity(this.program, this.summary).inactiveKeys;

    if (!this._initializedOpen) {
      this._initializedOpen = true;
      this.openKeys.add('sec:faces');
      this.openKeys.add('sec:edges');
      this.openKeys.add('sec:vertices');
      if (this.program.shapes?.length) this.openKeys.add('sec:shapes');
    }
    this._faceFlowTargets = [];
    this._colorDots = [];
    this._repaints = [];
    this._bindSelection();

    const leftScrollHost = this.leftContainer.closest('.sidebar') || this.leftContainer;
    const rightScrollHost = this.rightContainer.closest('.sidebar') || this.rightContainer;
    const leftTop = leftScrollHost.scrollTop;
    const rightTop = rightScrollHost.scrollTop;

    const typing = this._keepTyping.save();
    this.leftContainer.innerHTML = '';
    this.rightContainer.innerHTML = '';

    // Left panel: the outline of the model
    this.leftContainer.appendChild(this._buildGlobalsBar());
    this.leftContainer.append(
      this._makeGroup('defs', tr('Définitions'), tr('partagées par les règles'),
        tr('Des palettes, des matières et des formes à réutiliser : elles ne changent le modèle que si une règle les emploie.'),
        [this._buildPalettesSection(), this._buildMaterialsSection(), this._buildShapesSection()]),
      this._makeGroup('rules', tr('Règles'), tr('elles construisent le modèle'),
        tr('Ce qui est posé sur les faces, les arêtes et les sommets du polyèdre.'),
        [this._buildFacesSection(), this._buildEdgesSection(), this._buildVerticesSection()]),
      this._makeGroup('support', tr('Support'), tr('ce sur quoi le modèle est posé'),
        tr('Un socle, une table, les deux ou aucun. Dès qu’il y en a un, le modèle est posé dessus.'),
        [this._buildSupportSection('socle'), this._buildSupportSection('table')]),
      this._makeGroup('scenery', tr('Décor'), tr('ce qui entoure le modèle'),
        tr('Le studio et ses lampes ; une boîte de studio photo, derrière et sous le modèle ; ou un vrai lieu, photographié tout autour, qui éclaire le modèle et s’y reflète.'),
        [this._buildStudioCard(), this._buildBoxCard(), this._buildPlaceSection()]),
      this._makeGroup('camera', tr('Caméra'), tr('d’où l’on regarde'),
        tr('Garder une vue l’écrit dans le code : le film, la photo, Blender et la réouverture du modèle la reprennent. Sans vue gardée, le film cadre tout seul.'),
        [this._buildCameraCard()]),
    );

    // Right panel: the settings of what is selected
    this._renderInspector();
    this._markSelection();
    this._keepTyping.restore(typing);

    leftScrollHost.scrollTop = leftTop;
    rightScrollHost.scrollTop = rightTop;
  }

  /** Point at the looks of the Faces section (true), or stop (false). */
  setLookHint(on) {
    if (this.lookHint === on) return;
    this.lookHint = on;
    if (on) this.openKeys.add('sec:faces');
    if (this.program) this.render(this.program, this.summary);
    if (on) this.leftContainer.querySelector('[data-section="faces"]')?.scrollIntoView({ block: 'nearest' });
  }

  /** Buttons of ready-made looks, in the header of a section: they replace its rules. */
  _addLookButtons(details, sectionKey, looks) {
    const right = details.querySelector('.ve-section-right');
    for (const look of looks) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn small ve-look-btn';
      btn.dataset.look = look;
      btn.textContent = t(`look_${look}`);
      btn.title = t(`look_${look}Title`);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.summary) return;
        this.onBeforeLook?.(look);
        this.lookHint = false;
        this.program = applyLook(this.program, look, this.summary);
        this.openKeys.add(sectionKey);
        this._emit(true);
        this.onLook?.(look);
      });
      right.insertBefore(btn, right.firstChild);
    }
  }

  _emit(structureChanged = false) {
    if (!structureChanged && typeof this._refreshAllFaceFlows === 'function') {
      this._refreshAllFaceFlows();
    }
    if (structureChanged) this._trackSelection();
    else for (const { dot, op } of this._colorDots || []) dot.style.background = swatchColor(op.value);
    if (!structureChanged) for (const paint of this._repaints || []) paint();
    this.onProgramChange(structuredClone(this.program), { structureChanged });
  }

  _refreshAllFaceFlows() {
    if (!this._faceFlowTargets) return;
    for (const { rule, stack } of this._faceFlowTargets) {
      this._applyFaceFlowToStack(rule.ops, stack);
    }
  }

  _applyFaceFlowToStack(ops, stack) {
    const flowInfo = computeFaceOpFlow(ops, this.program);
    const cards = stack.querySelectorAll(':scope > .ve-op-card');
    cards.forEach((card, idx) => {
      const info = flowInfo[idx];
      if (!info) return;
      card.dataset.flow = info.flow;
      card.classList.toggle('is-flow-ignored', info.flow === 'ignored');
      card.classList.toggle('is-flow-closed-after', Boolean(info.closedAfter));

      const pill = card.querySelector(':scope > .ve-op-header .ve-flow-pill');
      if (!pill) return;
      pill.className = `ve-flow-pill is-${info.flow}`;
      if (info.flow === 'cap') {
        pill.textContent = tr('↳ Cap');
        pill.title = tr('Met à jour la face active vers ce nouveau capuchon (l’opération suivante repart d’ici).');
      } else if (info.flow === 'solid') {
        pill.textContent = info.subKind === 'subtract' ? tr('◇ Retranché') : info.subKind === 'carve' ? tr('◆ Gravé') : tr('◆ Solide');
        const reasonTxt = info.reasons?.length ? ` (${info.reasons.join(', ')})` : '';
        pill.title = info.subKind === 'subtract'
          ? info.wide
            ? tr('Retranché à tout le modèle, sauf aux formes qui suivent dans la règle.')
            : tr('Retranché aux formes précédentes de la même face.')
          : info.pointed
            ? tr('Solide fermé indépendant, en pointe — rien ne peut le suivre, et la face reste telle quelle.')
            : info.onTop
            ? tr(`Solide fermé indépendant${reasonTxt} — les opérations suivantes continuent sur son dessus, sans toucher à la face.`)
            : tr(`Solide fermé indépendant${reasonTxt} — ne déplace pas la face active.`);
      } else if (info.flow === 'base') {
        pill.textContent = info.subKind === 'subtract' ? tr('↺ Base (−)') : tr('↺ Base (+)');
        pill.title = tr('Les opérations suivantes repartent de la face de base.');
      } else if (info.flow === 'end') {
        pill.textContent = tr('⏹ Fin');
        pill.title = tr('Termine et ferme/ouvre la face active (aucune opération de surface ne peut suivre).');
      } else if (info.flow === 'ignored') {
        pill.textContent = tr('∅ Ignoré');
        pill.title = tr('Ignoré : la face active a déjà été fermée par une opération précédente.');
      } else {
        pill.textContent = '';
        pill.title = '';
      }
    });
  }

  /** POLYHEDRA::morph — none, towards the dual, or towards a polyhedron of the catalogue; then how far. */
  _buildMorphPill() {
    const { morph } = this.program;
    const wrap = document.createElement('span');
    wrap.className = `ve-pill-toggle ve-pill-morph${morph ? '' : ' is-unset'}`;
    wrap.title = tr('Changer peu à peu le polyèdre en un autre, convexe comme lui (POLYHEDRA::morph)');
    const select = document.createElement('select');
    select.className = 've-morph-select';
    select.setAttribute('aria-label', tr('Morphisme'));
    select.add(new Option(tr('Sans morphisme'), ''));
    select.add(new Option(tr('⇝ son dual'), MORPH_DUAL));
    if (morph && morph.to !== MORPH_DUAL) select.add(new Option(`⇝ ${morph.to}`, morph.to));
    if (this.onPickPolyhedron) select.add(new Option(tr('⇝ un autre polyèdre…'), '?'));
    select.value = morph?.to ?? '';
    const goTo = (to) => {
      if (to && !this.program.morph && this.onAnimate) {
        // a first choice is made to be seen moving: its track opens under the view
        this.onAnimate({ ...structuredClone(this.program), morph: { to, amount: parseTimeExpr('ease_in_out(0, 1)') } }, 'morph.amount');
        return;
      }
      this.program.morph = to ? { amount: 0.5, ...this.program.morph, to } : null;
      this._emit(true);
    };
    select.addEventListener('change', () => {
      if (select.value !== '?') return goTo(select.value);
      select.value = morph?.to ?? '';
      this.onPickPolyhedron({ id: morph?.to ?? null, title: tr('Polyèdre d’arrivée (convexe)'), onPick: goTo });
    });
    wrap.append(select);
    if (!morph) return wrap;

    wrap.append(...this._amountControl(morph, tr('Avancement : 0, le polyèdre de départ ; 1, celui d’arrivée')));
    return wrap;
  }

  /** POLYHEDRA::unfold — closed, or opened flat: how far. */
  _buildUnfoldPill() {
    const { unfold } = this.program;
    const wrap = document.createElement('span');
    wrap.className = `ve-pill-toggle ve-pill-unfold${unfold ? '' : ' is-unset'}`;
    wrap.title = tr('Ouvrir le polyèdre à plat, en patron : chaque face emporte sa décoration (POLYHEDRA::unfold)');
    const label = document.createElement('label');
    const box = document.createElement('input');
    Object.assign(box, { type: 'checkbox', checked: Boolean(unfold) });
    box.addEventListener('change', () => {
      if (box.checked && this.onAnimate) {
        // as for a morph, it is made to be seen moving
        this.onAnimate({ ...structuredClone(this.program), unfold: { amount: parseTimeExpr('ease_in_out(0, 1)') } }, 'unfold.amount');
        return;
      }
      this.program.unfold = box.checked ? { amount: 1 } : null;
      this._emit(true);
    });
    label.append(box, document.createTextNode(tr('Déplier')));
    wrap.append(label);
    if (unfold) wrap.append(...this._amountControl(unfold, tr('Ouverture : 0, fermé ; 1, à plat')));
    return wrap;
  }

  /** The amount, from 0 to 1, of a morph or of an unfolding: a number, or its expression of time. */
  _amountControl(holder, title) {
    if (holder.amount?.expr === 'time') {
      const setting = this._settingOf(holder, 'amount');
      return [this._animatedValue(holder.amount, setting?.id), ...(setting ? [this._fixButton(setting)] : [])];
    }
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', className: 've-scale-input', min: '0', max: '1', step: '0.05', value: String(holder.amount), title });
    input.addEventListener('change', () => {
      holder.amount = Math.max(0, Math.min(1, Number(input.value) || 0));
      input.value = String(holder.amount);
      this._emit(true);
    });
    return [numberControl(input), ...this._animateButton(holder, 'amount')];
  }

  _buildGlobalsBar() {
    const bar = document.createElement('div');
    bar.className = 've-globals';

    const items = [
      {
        label: t('dual'),
        title: t('dualTitle'),
        structure: true,
        get: () => Boolean(this.program.dual),
        set: (v) => { this.program.dual = v; },
      },
      {
        label: t('blenderSmooth'),
        title: t('blenderSmoothTitle'),
        structure: false,
        get: () => Boolean(this.program.blender?.smooth ?? this.program.smooth),
        set: (v) => {
          this.program.blender = { ...(this.program.blender || {}), smooth: v };
          this.program.smooth = v;
        },
      },
    ];

    for (const item of items) {
      const lbl = document.createElement('label');
      lbl.className = 've-pill-toggle';
      lbl.title = item.title;
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = item.get();
      cb.addEventListener('change', () => {
        item.set(cb.checked);
        this._emit(item.structure);
      });
      lbl.append(cb, document.createTextNode(item.label));
      bar.appendChild(lbl);
    }

    // POLYHEDRA::stand — orientation of the polyhedron
    const standWrap = document.createElement('label');
    standWrap.className = `ve-pill-toggle ve-pill-stand${this.program.stand ? '' : ' is-unset'}`;
    standWrap.title = tExtra('standTitle');
    const standSel = document.createElement('select');
    standSel.className = 've-stand-select';
    for (const s of ['none', ...STANDS]) standSel.add(new Option(tExtra(`stand_${s}`), s === 'none' ? '' : s));
    standSel.value = this.program.stand || '';
    standSel.addEventListener('change', () => {
      this.program.stand = standSel.value || null;
      this._emit(true);
    });
    standWrap.append(standSel);
    bar.appendChild(standWrap);

    bar.appendChild(this._buildMorphPill());
    bar.appendChild(this._buildUnfoldPill());

    // POLYHEDRA::scale — stretch along x, y (the vertical), z
    const scale = Array.isArray(this.program.scale) ? this.program.scale : [1, 1, 1];
    const scaleWrap = document.createElement('span');
    scaleWrap.className = `ve-pill-toggle ve-pill-scale${Array.isArray(this.program.scale) ? '' : ' is-unset'}`;
    scaleWrap.title = tr('Étirer le polyèdre selon x, y (la verticale) et z, après l’avoir posé (POLYHEDRA::scale)');
    const scaleInputs = ['x', 'y', 'z'].map((axis, i) => {
      // a stretch that changes over the animation is shown as written, and changed in the code
      if (scale[i]?.expr === 'time') {
        return this._animatedValue(scale[i], `scale.${i}`);
      }
      const input = document.createElement('input');
      input.type = 'number';
      input.className = 've-scale-input';
      input.min = '0.05';
      input.max = '20';
      input.step = '0.1';
      input.value = String(scale[i]);
      input.title = tr(`Étirement selon ${axis}`);
      return input;
    });
    for (const input of scaleInputs) {
      input.addEventListener('change', () => {
        const k = scaleInputs.map((el, i) => {
          if (scale[i]?.expr === 'time') return scale[i];
          const v = Number(el.value);
          return Number.isFinite(v) && v > 0 ? Math.max(0.05, Math.min(20, v)) : 1;
        });
        scaleInputs.forEach((el, i) => { if (typeof k[i] === 'number') el.value = String(k[i]); });
        this.program.scale = k.every((v) => v === 1) ? null : k;
        scaleWrap.classList.toggle('is-unset', !this.program.scale);
        this._emit(true);
      });
    }
    scaleWrap.append(document.createTextNode('↔'), ...scaleInputs.map((el) => (el.tagName === 'INPUT' ? numberControl(el) : el)));
    bar.appendChild(scaleWrap);

    // STL target diameter (mm) — optional directive stl { size: N }
    const hasStlSize = typeof this.program.stl?.size === 'number' && this.program.stl.size > 0;
    const sizeLbl = document.createElement('label');
    sizeLbl.className = `ve-pill-toggle ve-pill-size${hasStlSize ? '' : ' is-unset'}`;
    sizeLbl.title = t('stlSizeTitle');

    const sizeCb = document.createElement('input');
    sizeCb.type = 'checkbox';
    sizeCb.checked = hasStlSize;

    const sizeInput = document.createElement('input');
    sizeInput.type = 'number';
    sizeInput.className = 've-size-input';
    sizeInput.min = '5';
    sizeInput.max = '500';
    sizeInput.step = '5';
    sizeInput.value = String(hasStlSize ? this.program.stl.size : 80);

    sizeCb.addEventListener('change', () => {
      if (sizeCb.checked) {
        const val = Math.max(5, Math.min(500, Number(sizeInput.value) || 80));
        sizeInput.value = String(val);
        this.program.stl = { ...(this.program.stl || {}), size: val };
        sizeLbl.classList.remove('is-unset');
      } else {
        this.program.stl = { ...(this.program.stl || {}), size: null };
        sizeLbl.classList.add('is-unset');
      }
      this._emit(false);
    });

    sizeInput.addEventListener('change', () => {
      const val = Math.max(5, Math.min(500, Number(sizeInput.value) || 80));
      sizeInput.value = String(val);
      sizeCb.checked = true;
      sizeLbl.classList.remove('is-unset');
      this.program.stl = { ...(this.program.stl || {}), size: val };
      this._emit(false);
    });

    sizeLbl.append(sizeCb, document.createTextNode('STL Ø'), numberControl(sizeInput), document.createTextNode('mm'));
    bar.appendChild(sizeLbl);

    // Seeded PRNG directive (POLYHEDRA::seed = N)
    const hasSeed = this.program.seed !== null && this.program.seed !== undefined && this.program.seed !== '';
    const seedWrap = document.createElement('span');
    seedWrap.className = `ve-pill-toggle ve-pill-seed${hasSeed ? '' : ' is-unset'}`;
    seedWrap.title = tr('Graine aléatoire déterministe (POLYHEDRA::seed) — cliquer sur 🎲 pour générer une nouvelle variante');

    const seedInput = document.createElement('input');
    seedInput.type = 'text';
    seedInput.className = 've-seed-input';
    seedInput.placeholder = 'seed';
    seedInput.value = hasSeed ? String(this.program.seed) : '';
    seedInput.addEventListener('change', () => {
      const raw = seedInput.value.trim();
      if (!raw) {
        this.program.seed = null;
        seedWrap.classList.add('is-unset');
      } else {
        this.program.seed = /^-?\d+$/.test(raw) ? parseInt(raw, 10) : raw;
        seedWrap.classList.remove('is-unset');
      }
      this._emit(false);
    });

    const rerollBtn = document.createElement('button');
    rerollBtn.type = 'button';
    rerollBtn.className = 've-seed-btn';
    rerollBtn.textContent = '🎲';
    rerollBtn.title = tr('Tirer une nouvelle graine aléatoire');
    rerollBtn.addEventListener('click', () => {
      const nextSeed = Math.floor(1 + Math.random() * 9999);
      this.program.seed = nextSeed;
      seedInput.value = String(nextSeed);
      seedWrap.classList.remove('is-unset');
      this._emit(false);
    });

    seedWrap.append(rerollBtn, seedInput);
    bar.appendChild(seedWrap);

    return bar;
  }

  _buildPalettesSection() {
    const palettes = this.program.palettes || {};
    const entries = Object.entries(palettes);
    const { details, body } = this._makeSection('sec:palettes', t('secPalettes'), `${entries.length}`, null);

    const PRESET_PALETTES = [
      { name: 'noel', label: 'Noël', colors: ['#1e3a5f', '#fbbf24', '#f43f5e', '#0f766e'] },
      { name: 'ocean', label: 'Océan', colors: ['#0f172a', '#0284c7', '#38bdf8', '#2dd4bf'] },
      { name: 'pastel', label: 'Pastel', colors: ['#f472b6', '#a78bfa', '#60a5fa', '#fcd34d'] },
      { name: 'or_nuit', label: 'Or & Nuit', colors: ['#111827', '#1e293b', '#f59e0b', '#fde047'] },
    ];

    for (const [palName, colors] of entries) {
      const card = document.createElement('div');
      card.className = 've-palette-card';

      const head = document.createElement('div');
      head.className = 've-palette-head';

      const nameEl = document.createElement('span');
      nameEl.className = 've-palette-name';
      nameEl.textContent = palName;

      const actions = document.createElement('span');
      actions.className = 've-op-actions';

      const addColBtn = document.createElement('button');
      addColBtn.type = 'button';
      addColBtn.className = 've-icon-btn';
      addColBtn.textContent = '+';
      addColBtn.title = tr('Ajouter une couleur à cette palette');
      addColBtn.addEventListener('click', () => {
        colors.push('#38bdf8');
        this._emit(true);
      });

      const delPalBtn = document.createElement('button');
      delPalBtn.type = 'button';
      delPalBtn.className = 've-icon-btn danger';
      delPalBtn.textContent = '✕';
      delPalBtn.title = tr(`Supprimer la palette "${palName}"`);
      delPalBtn.addEventListener('click', () => {
        delete this.program.palettes[palName];
        if (this.program.paletteAdjust) delete this.program.paletteAdjust[palName];
        this._emit(true);
      });

      actions.append(addColBtn, delPalBtn);
      head.append(nameEl, actions);
      // its settings (PALETTE::x = #a, #b, hue: 30): shown as written, changed in the code
      const adjust = this.program.paletteAdjust?.[palName];
      if (adjust && Object.keys(adjust).length) {
        const code = document.createElement('code');
        code.className = 've-field-time';
        code.textContent = Object.entries(adjust).map(([k, v]) => `${k}: ${formatRandomExpr(v)}`).join(', ');
        code.title = tr('Réglages de toute la palette (teinte, saturation, luminosité, chroma) : ils se changent dans le code.');
        head.append(code);
      }

      const swatches = document.createElement('div');
      swatches.className = 've-palette-swatches';
      const pickers = [];
      let hsbList = null;
      colors.forEach((col, idx) => {
        const wrap = document.createElement('span');
        wrap.className = 've-swatch-item';

        const inp = document.createElement('input');
        inp.type = 'color';
        inp.className = 've-color-input';
        inp.value = normalizeHexColor(col);
        inp.addEventListener('input', () => {
          colors[idx] = inp.value;
          hsbList?.follow(idx);
          this._emit(false);
        });
        pickers[idx] = inp;
        wrap.appendChild(inp);

        if (colors.length > 1) {
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 've-swatch-rm';
          rm.textContent = '×';
          rm.title = tr('Retirer cette couleur');
          rm.addEventListener('click', () => {
            colors.splice(idx, 1);
            this._emit(true);
          });
          wrap.appendChild(rm);
        }
        swatches.appendChild(wrap);
      });

      // HSB sliders for its colours, written hsb(…) in the palette
      hsbList = this._buildListHsb(colors, pickers, { asText: true });
      card.append(head, swatches, this._usedBy('palette', palName));
      if (hsbList) {
        swatches.appendChild(hsbList.button);
        card.appendChild(hsbList.box);
      }
      body.appendChild(card);
    }

    const footer = document.createElement('div');
    footer.className = 've-palette-footer';

    const addSelect = document.createElement('select');
    addSelect.className = 've-add-select';
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = tr('+ Ajouter une palette…');
    addSelect.appendChild(defOpt);

    const customOpt = document.createElement('option');
    customOpt.value = '__custom__';
    customOpt.textContent = tr('✨ Nouvelle palette personnalisée…');
    addSelect.appendChild(customOpt);

    for (const p of PRESET_PALETTES) {
      const opt = document.createElement('option');
      opt.value = p.name;
      opt.textContent = `🎨 ${tr(`Preset : ${tr(p.label)}`)}`;
      addSelect.appendChild(opt);
    }

    addSelect.addEventListener('change', () => {
      const choice = addSelect.value;
      addSelect.value = '';
      if (!choice) return;
      if (!this.program.palettes) this.program.palettes = {};
      if (choice === '__custom__') {
        const rawName = window.prompt(tr('Nom de la palette (lettres, chiffres, _) :'), `pal${entries.length + 1}`);
        if (!rawName) return;
        const clean = rawName.trim().replace(/[^a-zA-Z0-9_]/g, '_');
        if (!clean) return;
        this.program.palettes[clean] = ['#1e3a5f', '#fbbf24', '#f43f5e'];
      } else {
        const preset = PRESET_PALETTES.find((p) => p.name === choice);
        if (preset) this.program.palettes[preset.name] = [...preset.colors];
      }
      if (this.program.seed === null || this.program.seed === undefined) {
        this.program.seed = 42;
      }
      this.openKeys.add('sec:palettes');
      this._emit(true);
    });

    footer.appendChild(addSelect);
    body.appendChild(footer);
    return details;
  }

  _buildMaterialsSection() {
    const materials = this.program.materials || {};
    const entries = Object.entries(materials);
    const { details, body } = this._makeSection('sec:materials', t('secMaterials'), `${entries.length}`, null);

    const PRESET_CUSTOM_MATS = [
      {
        name: 'or_satine',
        label: 'Or satiné',
        props: { metalness: 0.94, roughness: 0.22, clearcoat: 0.25 },
      },
      {
        name: 'cuivre_brosse',
        label: 'Cuivre brossé',
        props: { metalness: 0.92, roughness: 0.34 },
      },
      {
        name: 'polystyrene',
        label: 'Polystyrène',
        props: { metalness: 0, roughness: 0.85, grain: 0.4 },
      },
      {
        name: 'peinture_ecaillee',
        label: 'Peinture écaillée',
        props: { metalness: 0, roughness: 0.3, chips: 0.1, rust: 0.3 },
      },
      {
        name: 'bois',
        label: 'Bois',
        props: { metalness: 0, roughness: 0.5, wood: 0.7, figure: 0.4 },
      },
      {
        name: 'marbre',
        label: 'Marbre',
        props: { metalness: 0, roughness: 0.15, clearcoat: 0.4, marble: 0.6 },
      },
      {
        name: 'granit',
        label: 'Granit',
        props: { metalness: 0, roughness: 0.3, granite: 0.8 },
      },
      {
        name: 'tissu',
        label: 'Tissu',
        props: { metalness: 0, roughness: 0.9, weave: 0.8, sheen: 0.3 },
      },
      {
        name: 'papier',
        label: 'Papier',
        props: { metalness: 0, roughness: 0.9, paper: 0.6 },
      },
      {
        name: 'verre_lagon',
        label: 'Verre lagon',
        props: { metalness: 0, roughness: 0.08, transmission: 0.88, ior: 1.52 },
      },
      {
        name: 'ceramique_laque',
        label: 'Céramique laquée',
        props: { metalness: 0, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.06 },
      },
      {
        name: 'lanterne_douce',
        label: 'Lanterne douce (émissif)',
        props: { metalness: 0, roughness: 0.35, emissive: 1.8 },
      },
    ];

    for (const [matName, def] of entries) {
      const card = document.createElement('div');
      card.className = 've-material-card';

      const head = document.createElement('div');
      head.className = 've-palette-head';

      const nameEl = document.createElement('span');
      nameEl.className = 've-palette-name';
      nameEl.textContent = matName;

      const actions = document.createElement('span');
      actions.className = 've-op-actions';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 've-icon-btn danger';
      delBtn.textContent = '✕';
      delBtn.title = tr(`Supprimer la matière "${matName}"`);
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        delete this.program.materials[matName];
        this._emit(true);
      });

      actions.appendChild(delBtn);
      head.append(nameEl, actions);

      card.dataset.ruleKey = `material:${matName}`;
      this._selectsOnClick(head, nameEl, card.dataset.ruleKey);
      card.append(head, this._usedBy('material', matName));
      body.appendChild(card);
    }

    const footer = document.createElement('div');
    footer.className = 've-palette-footer';

    const addSelect = document.createElement('select');
    addSelect.className = 've-add-select';
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = tr('+ Ajouter une matière PBR…');
    addSelect.appendChild(defOpt);

    const customOpt = document.createElement('option');
    customOpt.value = '__custom__';
    customOpt.textContent = tr('✨ Nouvelle matière personnalisée…');
    addSelect.appendChild(customOpt);

    for (const p of PRESET_CUSTOM_MATS) {
      const opt = document.createElement('option');
      opt.value = p.name;
      opt.textContent = `✨ ${tr(`Preset : ${tr(p.label)}`)}`;
      addSelect.appendChild(opt);
    }

    addSelect.addEventListener('change', () => {
      const choice = addSelect.value;
      addSelect.value = '';
      if (!choice) return;
      if (!this.program.materials) this.program.materials = {};
      if (choice === '__custom__') {
        const rawName = window.prompt(
          tr('Nom de la matière (lettres, chiffres, _) :'),
          `mat${entries.length + 1}`
        );
        if (!rawName) return;
        let clean = rawName.trim().replace(/[^a-zA-Z0-9_]/g, '_');
        if (!clean || !/^[a-zA-Z_]/.test(clean)) clean = `m_${clean}`;
        this.program.materials[clean] = { metalness: 0.2, roughness: 0.35 };
      } else {
        const preset = PRESET_CUSTOM_MATS.find((p) => p.name === choice);
        if (preset) this.program.materials[preset.name] = { ...preset.props };
      }
      this.openKeys.add('sec:materials');
      this._selectNew(Object.values(this.program.materials).at(-1));
      this._emit(true);
    });

    footer.appendChild(addSelect);
    body.appendChild(footer);
    return details;
  }

  _buildMaterialFields(matName) {
    const def = this.program.materials[matName];
    const fieldsWrap = document.createElement('div');
    fieldsWrap.className = 've-fields ve-material-fields';
    for (const propDef of PBR_PROP_DEFS) {
      const row = document.createElement('div');
      row.className = 've-field-row';

      const lbl = document.createElement('label');
      lbl.className = 've-field-label';
      lbl.textContent = tr(propDef.label);
      row.title = tFieldTip(propDef.key) || '';

      const ctrl = document.createElement('div');
      ctrl.className = 've-field-ctrl';

      if (def[propDef.key]?.expr === 'time') {
        const setting = this._settingOf(def, propDef.key);
        ctrl.append(this._animatedValue(def[propDef.key], setting?.id), ...(setting ? [this._fixButton(setting)] : []));
        row.append(lbl, ctrl);
        fieldsWrap.appendChild(row);
        continue;
      }
      lbl.append(...this._animateButton(def, propDef.key));

      const curNum =
        typeof def[propDef.key] === 'number' && Number.isFinite(def[propDef.key])
          ? def[propDef.key]
          : (MATERIAL_PRESETS.default[propDef.key] ?? propDef.default);

      const range = document.createElement('input');
      range.type = 'range';
      range.className = 've-range-input';
      row.classList.add('has-slider');
      range.min = String(propDef.min);
      range.max = String(propDef.max);
      range.step = String(propDef.step);
      range.value = String(Math.max(propDef.min, Math.min(propDef.max, curNum)));

      const numInput = document.createElement('input');
      numInput.type = 'text';
      numInput.className = 've-val-input';
      numInput.inputMode = 'decimal';
      numInput.value = fmtDisplay(curNum, propDef.step);

      const commitVal = (num) => {
        const hi = propDef.dslMax ?? propDef.max;
        const clamped = Math.max(propDef.min, Math.min(hi, num));
        const rounded = Math.round(clamped * 1000) / 1000;
        def[propDef.key] = rounded;
        range.value = String(Math.min(propDef.max, rounded));
        numInput.value = fmtDisplay(rounded, propDef.step);
        slider.sync();
        this._emit(false);
      };
      const slider = sliderControl(range);

      range.addEventListener('input', () => commitVal(Number(range.value)));
      numInput.addEventListener('focus', () => numInput.select());
      numInput.addEventListener('blur', () => {
        const parsed = Number(numInput.value.trim().replace(',', '.'));
        if (Number.isFinite(parsed)) commitVal(parsed);
        else numInput.value = fmtDisplay(def[propDef.key] ?? curNum, propDef.step);
      });
      numInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          numInput.blur();
        } else if (e.key === 'Escape') {
          numInput.value = fmtDisplay(def[propDef.key] ?? curNum, propDef.step);
          numInput.blur();
        }
      });

      ctrl.append(slider.el, numInput);
      row.append(lbl, ctrl);
      fieldsWrap.appendChild(row);
    }
    return fieldsWrap;
  }

  /** The two parts of the outline: the definitions shared by the rules, and the rules. */
  _makeGroup(name, title, note, tip, sections) {
    const group = document.createElement('div');
    group.className = `ve-group ve-group-${name}`;
    const head = document.createElement('div');
    head.className = 've-group-head';
    head.title = tip;
    const strong = document.createElement('strong');
    strong.textContent = title;
    const small = document.createElement('span');
    small.textContent = note;
    head.append(strong, small);
    group.append(head, ...sections);
    return group;
  }

  /** Who uses this palette, material or shape: a button for each rule, which selects it. */
  _usedBy(kind, name) {
    const line = document.createElement('div');
    line.className = 've-used-by';
    const users = definitionUsers(this.program, kind, name);
    const text = document.createElement('span');
    text.textContent = users.length ? tr('Utilisée par :') : tr('Aucune règle ne l’utilise');
    line.classList.toggle('is-unused-def', !users.length);
    line.append(text);
    for (const entry of users) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 've-link-btn';
      btn.textContent = this._entryLabel(entry);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.select(entry.key, null, { reveal: true });
      });
      line.append(btn);
    }
    return line;
  }

  _entryLabel(entry) {
    return formatRuleLabel(entry) + this._variantSuffix(entry.rule, entry.rules);
  }

  /** In the inspector of a material: what it changes, who uses it, and a menu to give it to a rule. */
  _materialIntro(name) {
    const box = document.createElement('div');
    box.className = 've-material-intro';
    const hint = document.createElement('p');
    hint.className = 've-inspector-hint';
    hint.textContent = tr('Régler cette matière la change partout où elle est utilisée.');
    box.append(hint, this._usedBy('material', name));
    const users = new Set(definitionUsers(this.program, 'material', name).map((e) => e.key));
    const others = this._entries().filter((e) => e.kind !== 'shape' && e.kind !== 'material' && e.kind !== 'place' && e.kind !== 'camera' && !users.has(e.key) && !this.inactiveKeys?.has(e.key));
    if (others.length) {
      const sel = document.createElement('select');
      sel.className = 've-add-select ve-apply-material';
      sel.title = tr('La règle choisie prend cette matière, à la place de la sienne si elle en a une');
      sel.add(new Option(tr('+ Donner cette matière à une règle…'), ''));
      others.forEach((e) => sel.add(new Option(this._entryLabel(e), e.key)));
      sel.addEventListener('change', () => {
        const entry = others.find((e) => e.key === sel.value);
        if (!entry) return;
        applyMaterial(entry.rule, name);
        this._emit(true);
      });
      box.append(sel);
    }
    return box;
  }

  _makeSection(key, title, badgeText, hideProp) {
    const isHidden = Boolean(hideProp && this.program[hideProp]);
    const details = document.createElement('details');
    details.className = `ve-section${isHidden ? ' is-hidden-group' : ''}`;
    details.open = this.openKeys.has(key);
    details.addEventListener('toggle', () => {
      if (details.open) this.openKeys.add(key);
      else this.openKeys.delete(key);
    });

    const summary = document.createElement('summary');
    summary.className = 've-section-header';

    const left = document.createElement('span');
    left.className = 've-section-title';
    left.textContent = title;

    const right = document.createElement('span');
    right.className = 've-section-right';

    const badge = document.createElement('span');
    badge.className = 've-badge';
    badge.textContent = badgeText;
    right.appendChild(badge);

    if (hideProp) {
      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.className = `ve-eye-btn${isHidden ? ' is-off' : ''}`;
      eyeBtn.innerHTML = isHidden ? EYE_OFF_SVG : EYE_OPEN_SVG;
      eyeBtn.title = isHidden
        ? tr(`Afficher ${title.toLowerCase()} (vue & export)`)
        : tr(`Masquer ${title.toLowerCase()} (vue & export)`);
      eyeBtn.setAttribute('aria-pressed', String(!isHidden));
      eyeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.program[hideProp] = !this.program[hideProp];
        this._emit(true);
      });
      right.appendChild(eyeBtn);
    }

    summary.append(left, right);
    details.appendChild(summary);

    const body = document.createElement('div');
    body.className = 've-section-body';
    details.appendChild(body);
    return { details, body };
  }

  /** A <details> that stays open or folded when the panels are built again. */
  _makeFold(foldKey, className) {
    const fold = document.createElement('details');
    fold.className = className;
    fold.open = this.openKeys.has(foldKey);
    fold.addEventListener('toggle', () => {
      if (fold.open) this.openKeys.add(foldKey);
      else this.openKeys.delete(foldKey);
    });
    return fold;
  }

  /** The card of a rule and its header; a rule with no effect on this polyhedron is folded. */
  _makeRuleCard(ruleKey, state, isUnused) {
    const className = ['ve-rule-card', state, isUnused && 'is-unused'].filter(Boolean).join(' ');
    const card = isUnused ? this._makeFold(`unused:${ruleKey}`, className) : document.createElement('div');
    if (!isUnused) card.className = className;
    if (ruleKey) card.dataset.ruleKey = ruleKey;
    const header = document.createElement(isUnused ? 'summary' : 'div');
    header.className = 've-rule-header';
    return { card, header };
  }

  /** At the end of a section, folded: its rules with no effect on this polyhedron, as in the Code pane. */
  _appendReserve(body, sectionKey, rules) {
    if (!rules.length) return;
    const fold = this._makeFold(`reserve:${sectionKey}`, 've-reserve');
    const summary = document.createElement('summary');
    summary.textContent = t('codeReserve', { n: rules.length, rules: rules.map((r) => r.label).join(', ') });
    summary.title = t('codeReserveTitle');
    fold.append(summary, ...rules.map((r) => r.card));
    body.appendChild(fold);
  }

  /** Reusable lists of operations: `shape name { … }`. */
  _buildShapesSection() {
    const shapes = this.program.shapes || [];
    const { details, body } = this._makeSection('sec:shapes', `🧩 ${tr('Formes')}`, `${shapeNames(this.program).length}`, null);
    details.dataset.section = 'shapes';

    if (!shapes.length) {
      const hint = document.createElement('p');
      hint.className = 've-shape-hint';
      hint.textContent = tr('Une forme est une suite d’opérations à réutiliser dans plusieurs règles.');
      body.appendChild(hint);
    }

    const keys = shapeKeys(shapes);
    shapes.forEach((shape, k) => {
      const key = keys[k];
      const { kind, rule: user } = shapeUse(this.program, shape.name);
      const [schemas, addText] = {
        face: [FACE_OP_SCHEMAS, t('addFaceOp')],
        edge: [EDGE_OP_SCHEMAS, t('addEdgeOp')],
        vertex: [VERTEX_OP_SCHEMAS, t('addVertexOp')],
      }[kind];
      const target = { shape: true, kind, ruleKey: key, sides: user?.sides ?? '*', label: `🧩 ${shape.name}` };

      const card = document.createElement('div');
      card.className = 've-rule-card ve-shape-card';
      card.dataset.ruleKey = key;

      const header = document.createElement('div');
      header.className = 've-rule-header';
      const title = document.createElement('span');
      title.className = 've-rule-title';
      title.textContent = shape.name + this._variantSuffix(shape, shapes);
      const actions = document.createElement('span');
      actions.className = 've-op-actions';
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 've-icon-btn danger';
      delBtn.title = tr(`Supprimer la forme ${shape.name}`);
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeShape(this.program, shape);
        this._emit(true);
      });
      actions.append(delBtn);
      this._attachRuleHeaderFocus(header, actions, key, target);
      header.append(title, actions);
      this._selectsOnClick(header, title, key);

      const stack = document.createElement('div');
      stack.className = 've-op-stack';
      shape.ops.forEach((op, opIdx) => {
        stack.appendChild(this._buildOpRow({
          op,
          opIdx,
          opsArray: shape.ops,
          schemas,
          cardKey: `${key}:${opIdx}:${op.type}`,
          hasFlowPill: kind === 'face',
          ruleTarget: target,
        }));
      });
      if (kind === 'face') {
        this._applyFaceFlowToStack(shape.ops, stack);
        this._faceFlowTargets.push({ rule: shape, stack });
      }
      card.append(header, this._usedBy('shape', shape.name), stack, this._buildAddOpRow(shape.ops, schemas, addText, shape.name));
      body.appendChild(card);
    });

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn small ve-add-btn ve-add-shape';
    addBtn.textContent = tr('+ Nouvelle forme…');
    addBtn.addEventListener('click', () => {
      const raw = window.prompt(tr('Nom de la forme (lettres, chiffres, _) :'), `forme${shapeNames(this.program).length + 1}`);
      if (!raw?.trim()) return;
      let name = raw.trim().normalize('NFD').replace(/\p{M}/gu, '').replace(/\W/g, '_');
      if (!/^[a-zA-Z_]/.test(name)) name = `f_${name}`;
      const taken = shapeNames(this.program).map((n) => n.toLowerCase());
      while (isReservedName(name) || taken.includes(name.toLowerCase())) name += '_';
      this.program.shapes = [...shapes, { name, hidden: false, ops: [FACE_OP_SCHEMAS.extrude.defaults()] }];
      this._selectNew(this.program.shapes.at(-1));
      this.openKeys.add('sec:shapes');
      this._emit(true);
    });
    body.appendChild(addBtn);
    return details;
  }

  _buildFacesSection() {
    const faceTypes = this.summary?.faceTypes || [];
    const activeCount = faceRuleKeys(this.program.faceRules).filter((key) => !this.inactiveKeys?.has(key)).length;
    const { details, body } = this._makeSection('sec:faces', t('secFaces'), t('ruleCount', { n: activeCount }), 'hideBody');
    details.dataset.section = 'faces';
    this._addLookButtons(details, 'sec:faces', ['extruded', 'colored']);
    if (this.lookHint) {
      details.classList.add('is-look-hinted');
      details.open = true;
      const hint = document.createElement('div');
      hint.className = 've-look-hint';
      const text = document.createElement('span');
      text.textContent = t('newLookHint');
      const own = document.createElement('button');
      own.type = 'button';
      own.className = 'btn small ve-own-faces';
      own.textContent = t('ownFaces');
      own.title = t('ownFacesTitle');
      own.addEventListener('click', () => {
        this.setLookHint(false);
        this.onLookHintClose?.();
      });
      hint.append(text, own);
      body.appendChild(hint);
    }

    const listedSides = new Set();
    const reserve = [];
    const entries = [];
    const keys = faceRuleKeys(this.program.faceRules);
    const addRules = (accepts, count) => this.program.faceRules.forEach((rule, k) => {
      if (accepts(rule) && !entries.some((e) => e.rule === rule)) entries.push({ sides: rule.sides, count, rule, key: keys[k] });
    });

    for (const ft of faceTypes) {
      listedSides.add(ft.sides);
      const before = entries.length;
      addRules((r) => !r.zone && r.sides === ft.sides, ft.count);
      if (entries.length === before) entries.push({ sides: ft.sides, count: ft.count, rule: null, key: `face:${ft.sides}` });
    }
    for (const fr of this.program.faceRules) {
      if (!fr.zone && !fr.faces) listedSides.add(fr.sides);
      addRules((r) => sameSelector(r, fr), fr.zone ? faceTypes.find((ft) => ft.sides === fr.sides)?.count : undefined);
    }

    entries.forEach((entry, idx) => {
      const { rule, key: ruleKey } = entry;
      const isHidden = Boolean(rule?.hidden);
      const selector = rule ? formatFaceSelector(rule) : `face(${entry.sides})`;
      const isUnused = Boolean(rule && this.inactiveKeys?.has(ruleKey));

      const { card, header } = this._makeRuleCard(rule && ruleKey, !rule ? 'is-off' : isHidden ? 'is-hidden-item' : '', isUnused);

      const titleSpan = document.createElement('span');
      titleSpan.className = 've-rule-title';
      const suffix = this._variantSuffix(rule, this.program.faceRules);
      titleSpan.textContent = (rule?.zone || rule?.faces ? selector : faceLabel(entry.sides, entry.count)) + suffix;

      const actions = document.createElement('span');
      actions.className = 've-op-actions';

      if (!rule) {
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'btn small';
        addBtn.textContent = t('activate');
        addBtn.addEventListener('click', () => {
          const defaultCol = DEFAULT_FACE_COLORS[idx % DEFAULT_FACE_COLORS.length];
          this.program.faceRules.push({
            sides: entry.sides,
            hidden: false,
            ops: [{ type: 'color', value: defaultCol }],
          });
          this._selectNew(this.program.faceRules.at(-1));
          this._emit(true);
        });
        actions.appendChild(addBtn);
      } else {
        const eyeBtn = this._makeEyeButton(isHidden, selector, () => {
          rule.hidden = !rule.hidden;
          if (rule.hidden) this._clearHighlightIfMatches(ruleKey);
          this._emit(true);
        });
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 've-icon-btn danger';
        delBtn.title = tr(`Supprimer la règle ${selector}`);
        delBtn.textContent = '✕';
        delBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this._clearHighlightIfMatches(ruleKey);
          this.program.faceRules = this.program.faceRules.filter((r) => r !== rule);
          this._emit(true);
        });
        actions.append(eyeBtn, delBtn);
        if (!isUnused && !isHidden && !this.program.hideBody) {
          this._attachRuleHeaderFocus(header, actions, ruleKey, {
            kind: 'face',
            ruleKey,
            sides: entry.sides,
            label: selector,
          });
        }
      }

      header.append(titleSpan, actions);
      if (rule) this._selectsOnClick(header, titleSpan, ruleKey);
      card.appendChild(header);

      if (rule) {
        const stack = document.createElement('div');
        stack.className = 've-op-stack';

        rule.ops.forEach((op, opIdx) => {
          stack.appendChild(
            this._buildOpRow({
              op,
              opIdx,
              opsArray: rule.ops,
              schemas: FACE_OP_SCHEMAS,
              cardKey: `${ruleKey}:${opIdx}:${op.type}`,
              hasFlowPill: true,
              ruleTarget: {
                kind: 'face',
                ruleKey,
                sides: entry.sides,
                label: selector,
              },
            })
          );
        });

        this._applyFaceFlowToStack(rule.ops, stack);
        this._faceFlowTargets.push({ rule, stack });

        card.appendChild(stack);
        card.appendChild(this._buildAddOpRow(rule.ops, FACE_OP_SCHEMAS, t('addFaceOp')));
      }

      if (isUnused) reserve.push({ card, label: selector + suffix });
      else body.appendChild(card);
    });

    // Offer wildcard face(*) if not already present
    if (!listedSides.has('*')) {
      const addWild = document.createElement('button');
      addWild.type = 'button';
      addWild.className = 'btn small ve-add-btn';
      addWild.textContent = t('addWildcardFace');
      addWild.addEventListener('click', () => {
        this.program.faceRules.push({
          sides: '*',
          ops: [{ type: 'color', value: '#5b8def' }],
        });
        this._selectNew(this.program.faceRules.at(-1));
        // every type of face may have its own rule already: the new one goes straight to the reserve
        if (analyzeRuleActivity(this.program, this.summary).inactiveKeys.has('face:*')) this.openKeys.add('reserve:sec:faces');
        this._emit(true);
      });
      body.appendChild(addWild);
    }

    const oriented = ['*', ...faceTypes.map((ft) => ft.sides)]
      .flatMap((sides) => ZONES.map((zone) => ({ sides, zone })))
      .filter((rule) => !this.program.faceRules.some((r) => faceRuleKey(r) === faceRuleKey(rule)));
    const addRow = document.createElement('div');
    addRow.className = 've-add-row';
    const sel = document.createElement('select');
    sel.className = 've-add-select ve-add-oriented-face';
    sel.add(new Option(tExtra('addOrientedFace'), ''));
    oriented.forEach((rule, idx) => sel.add(new Option(`${tExtra(`zone_${rule.zone}`)} — ${formatFaceSelector(rule)}`, String(idx))));
    sel.addEventListener('change', () => {
      if (sel.value === '') return;
      const rule = oriented[Number(sel.value)];
      const same = this.program.faceRules.find((r) => r.sides === rule.sides && !r.zone);
      this.program.faceRules.push({
        ...rule,
        hidden: false,
        // the new rule replaces the general one on these faces: start from it
        ops: same ? structuredClone(same.ops) : [{ type: 'color', value: DEFAULT_FACE_COLORS[0] }],
      });
      this._selectNew(this.program.faceRules.at(-1));
      this._emit(true);
    });
    addRow.appendChild(sel);
    body.appendChild(addRow);
    this._appendReserve(body, 'sec:faces', reserve);

    return details;
  }

  /** The socle or the table: a card as that of a rule, and the ready-made ones, which take its place. */
  _buildSupportSection(kind) {
    const block = this.program[kind];
    const entry = this._entries().find((e) => e.key === kind);
    const label = tr({ socle: 'Socle', table: 'Table' }[kind]);
    const { card, header } = this._makeRuleCard(kind, !block ? 'is-off' : block.hidden ? 'is-hidden-item' : '', false);
    card.classList.add('ve-support-card');
    const title = document.createElement('span');
    title.className = 've-rule-title';
    title.textContent = label;
    const actions = document.createElement('span');
    actions.className = 've-op-actions';
    header.append(title, actions);
    card.append(header, this._buildSupportGallery(kind));

    if (block) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 've-icon-btn danger';
      del.title = tr({ socle: 'Enlever le socle', table: 'Enlever la table' }[kind]);
      del.textContent = '✕';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        this._clearHighlightIfMatches(kind);
        this.program[kind] = null;
        this._emit(true);
      });
      actions.append(this._makeEyeButton(block.hidden, label, () => {
        block.hidden = !block.hidden;
        if (block.hidden) this._clearHighlightIfMatches(kind);
        this._emit(true);
      }), del);
      this._selectsOnClick(header, title, kind);
      const stack = document.createElement('div');
      stack.className = 've-op-stack';
      block.ops.forEach((op, opIdx) => stack.append(this._buildOpRow({
        op, opIdx, opsArray: block.ops, schemas: entry.schemas, ruleTarget: entry.target,
      })));
      card.append(stack, this._buildAddOpRow(block.ops, entry.schemas, t('addFaceOp')));
    }
    return card;
  }

  /** The place around the model: a card as that of the socle; its settings are in the inspector. */
  _buildPlaceSection() {
    const { background } = this.program;
    const place = background?.place;
    const { card, header } = this._makeRuleCard('place', place ? '' : 'is-off', false);
    card.classList.add('ve-support-card');
    const title = document.createElement('span');
    title.className = 've-rule-title';
    title.textContent = place ? `${tr('Lieu')} — ${PLACES[place] ? tr(placeName(place)) : placeName(place)}` : tr('Lieu');
    const actions = document.createElement('span');
    actions.className = 've-op-actions';
    header.append(title, actions);
    if (place) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 've-icon-btn danger';
      del.title = tr('Enlever le lieu : le modèle revient dans le studio');
      del.textContent = '✕';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        this.program.background = {};
        // a studio that held nothing but the place goes with it
        const { studio, lights } = this.program;
        if (studio && Object.keys(studio).every((k) => k === 'preset') && (studio.preset ?? 'classic') === 'classic' && !Object.keys(lights || {}).length) this.program.studio = null;
        this._emit(true);
      });
      actions.append(del);
      this._selectsOnClick(header, title, 'place');
    }
    const thumbs = Object.entries(PLACES).map(([id, { name, title: photo, author }]) => this._supportThumb({
      id,
      picture: `backgrounds/thumbs/${id}.webp`,
      name,
      tip: `${photo} — ${author}, Poly Haven`,
      active: id === place,
      onPick: () => this._goToPlace(id),
    }));
    const fold = this._pictureFold('place', place ? tr('Changer de lieu…') : tr('Choisir un lieu…'), thumbs);
    fold.append(this._placeAddress(place));
    card.append(header, fold);
    return card;
  }

  /** A card of the Décor part: its title, its ✕ (`remove`, with its tooltip) when there is something to take away. */
  _sceneryCard(key, on, text, { removeTip = null, remove = null } = {}) {
    const { card, header } = this._makeRuleCard(key, on ? '' : 'is-off', false);
    card.classList.add('ve-support-card');
    const title = Object.assign(document.createElement('span'), { className: 've-rule-title', textContent: text });
    const actions = Object.assign(document.createElement('span'), { className: 've-op-actions' });
    header.append(title, actions);
    if (remove) {
      const del = Object.assign(document.createElement('button'), { type: 'button', className: 've-icon-btn danger', title: removeTip, textContent: '✕' });
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        remove();
        this._emit(true);
      });
      actions.append(del);
    }
    card.append(header);
    return { card, header, title };
  }

  /** A studio that holds nothing any more goes: the model is back in the usual studio, its background that of the theme. */
  _dropEmptyStudio() {
    const { studio } = this.program;
    const lamps = Object.values(this.program.lights || {}).some((lamp) => lamp && Object.keys(lamp).length);
    if (studio && Object.entries(studio).every(([k, v]) => v === undefined || (k === 'preset' && v === 'classic') || (k === 'ambient' && !Object.keys(v).length)) && !lamps) this.program.studio = null;
  }

  /** The studio: its name, and its settings in the inspector; ✕ brings back the usual studio. */
  _buildStudioCard() {
    const { program } = this;
    const studio = program.studio;
    const lamps = Object.values(program.lights || {}).some((lamp) => lamp && Object.keys(lamp).length);
    const written = Boolean(studio && Object.keys(studio).some((k) => k !== 'box' && studio[k] !== undefined)) || lamps;
    const name = studio?.preset === 'bright' ? tr('Lumineux') : tr('Classique');
    const { card, header, title } = this._sceneryCard('studio', written, `${tr('Studio')} — ${name}`, {
      removeTip: tr('Revenir au studio habituel : ses lampes, ses reflets, et le fond du thème'),
      remove: written ? () => {
        program.lights = {};
        program.studio = studio?.box ? { box: studio.box } : null;
      } : null,
    });
    this._selectsOnClick(header, title, 'studio');
    return card;
  }

  /** The box of the studio: put the model in one, or take it away; its settings in the inspector. */
  _buildBoxCard() {
    const { program } = this;
    const box = program.studio?.box;
    const { card, header, title } = this._sceneryCard('box', Boolean(box), box ? tr('Boîte de studio') : tr('Pas de boîte'), {
      removeTip: tr('Enlever la boîte : le modèle revient devant le fond'),
      remove: box ? () => {
        delete program.studio.box;
        this._dropEmptyStudio();
      } : null,
    });
    if (box) {
      // hidden, the box keeps its settings in the code (box(hidden: 1, …)) and is shown nowhere
      header.querySelector('.ve-op-actions').prepend(this._makeEyeButton(Boolean(box.hidden), tr('Boîte de studio'), () => {
        if (box.hidden) delete box.hidden;
        else box.hidden = 1;
        this._emit(true);
      }));
      if (box.hidden) card.classList.add('is-hidden-item');
      this._selectsOnClick(header, title, 'box');
      return card;
    }
    const row = Object.assign(document.createElement('div'), { className: 've-camera-row' });
    const add = Object.assign(document.createElement('button'), {
      type: 'button', className: 'btn small ve-box-add', textContent: tr('Poser dans une boîte'),
      title: tr('Met derrière et sous le modèle le fond des photographes : un sol et un mur sans arête, qui se fondent dans le fond, et où le modèle fait son ombre. Il remplace le lieu.'),
    });
    add.addEventListener('click', () => {
      // a box takes the place of a place
      if (program.background?.place) program.background = {};
      program.studio = { ...program.studio, box: {} };
      this._selectNew(program.studio.box);
      this._emit(true);
    });
    row.append(add);
    card.append(row);
    return card;
  }

  /** A colour of the studio, written #rrggbb: its square and its code. `usual`: the colour shown when none is written. */
  _plainColorRow(holder, { key, label, tip, usual, before = null }) {
    const row = Object.assign(document.createElement('div'), { className: 've-field-row' });
    const name = Object.assign(document.createElement('label'), { className: 've-field-label', textContent: tr(label), title: tr(tip) });
    const ctrl = Object.assign(document.createElement('div'), { className: 've-field-ctrl' });
    const picker = Object.assign(document.createElement('input'), { type: 'color', className: 've-color-input', title: tr(tip) });
    const code = Object.assign(document.createElement('input'), { type: 'text', className: 've-val-input ve-hex-input', spellcheck: false, title: tr('Cliquer pour éditer le code couleur (#rrggbb)') });
    // a colour written can go back to the usual one
    const reset = Object.assign(document.createElement('button'), { type: 'button', className: 've-icon-btn', textContent: '↺', title: tr('Revenir à la couleur habituelle') });
    const show = () => {
      const written = typeof holder[key] === 'string';
      picker.value = written ? holder[key] : usual;
      code.value = picker.value;
      reset.hidden = !written;
    };
    const set = (value) => {
      before?.();
      if (value === undefined) delete holder[key];
      else holder[key] = value.toLowerCase();
      show();
      this._emit(false);
    };
    reset.addEventListener('click', () => set(undefined));
    show();
    picker.addEventListener('input', () => set(picker.value));
    code.addEventListener('focus', () => code.select());
    code.addEventListener('change', () => {
      const text = code.value.trim();
      if (/^#[0-9a-f]{6}$/i.test(text)) set(text);
      else show();
    });
    ctrl.append(picker, code, reset);
    row.append(name, ctrl);
    return row;
  }

  /** A menu of the inspector, in a row with its label. */
  _selectRow(label, tip, options, value, onChange) {
    const row = Object.assign(document.createElement('div'), { className: 've-field-row' });
    const name = Object.assign(document.createElement('label'), { className: 've-field-label', textContent: tr(label), title: tr(tip) });
    const select = Object.assign(document.createElement('select'), { className: 've-socle-outline', title: tr(tip) });
    for (const [v, text] of options) select.add(new Option(text, v));
    select.value = value;
    select.addEventListener('change', () => onChange(select.value));
    const ctrl = Object.assign(document.createElement('div'), { className: 've-field-ctrl' });
    ctrl.append(select);
    row.append(name, ctrl);
    return row;
  }

  /**
   * In the inspector of the studio: the ready-made studio, the three lamps, the reflections, the light from everywhere
   * and the background. Nothing is written until a setting moves: the first one writes studio(…).
   */
  _studioFields() {
    const { program } = this;
    const studio = program.studio ?? {};
    const attach = () => {
      program.studio ??= studio;
    };
    const preset = STUDIO_PRESETS[studio.preset] ?? STUDIO_PRESETS.classic;
    const box = document.createElement('div');
    box.className = 've-fields ve-studio-fields';
    box.append(this._selectRow('Studio tout fait', 'Classique : le studio habituel. Lumineux : celui du jeu de construction, aux reflets bien plus forts, sans contre-jour.',
      [['classic', tr('Classique')], ['bright', tr('Lumineux')]], studio.preset ?? 'classic', (value) => {
        attach();
        if (value === 'classic') delete studio.preset;
        else studio.preset = value;
        this._selectNew(studio);
        this._emit(true);
      }));
    for (const role of LAMP_ROLES) {
      const lamp = program.lights?.[role] ?? {};
      const own = () => {
        attach();
        program.lights ??= {};
        program.lights[role] = lamp;
      };
      const base = preset.lights[role] ?? {};
      const head = Object.assign(document.createElement('div'), { className: 've-field-row ve-lamp-head' });
      const label = Object.assign(document.createElement('label'), { className: 've-field-label', title: tr(LAMP_TIPS[role]) });
      const on = Object.assign(document.createElement('input'), { type: 'checkbox', title: tr('Allumer ou éteindre cette lampe') });
      const lit = !(lamp.off || (!Object.keys(lamp).length && base.off));
      on.checked = lit;
      on.addEventListener('change', () => {
        own();
        for (const k of Object.keys(lamp)) delete lamp[k];
        // a lamp that the studio puts out comes back at the usual intensity
        if (!on.checked) lamp.off = true;
        else if (base.off) lamp.intensity = 1;
        this._selectNew(program.studio);
        this._emit(true);
      });
      label.append(on, document.createTextNode(` ${tr(LAMP_NAMES[role])}`));
      head.append(label);
      box.append(head);
      if (!lit) continue;
      const { azimuth, elevation, distance, size } = LAMP_PLACE[role];
      const usual = { intensity: base.intensity ?? 1, azimuth, elevation, distance, size, temperature: base.temperature ?? 6500 };
      // a lamp put by its position shows its angles and its distance, and is written so once one of them moves
      const placed = Array.isArray(lamp.position) ? { ...lamp } : null;
      if (placed) lampAngles(placed);
      for (const field of LAMP_FIELDS) {
        const angle = ['azimuth', 'elevation', 'distance'].includes(field.key);
        // a lamp tinted by a colour keeps it until its temperature moves
        const before = field.key === 'temperature' ? () => { own(); delete lamp.color; }
          : angle ? () => { own(); if (lamp.position) lampAngles(lamp); } : own;
        if (placed && angle) {
          box.append(this._usualSlider(lamp, { ...field, usual: placed[field.key] ?? usual[field.key], before, always: true }));
          continue;
        }
        box.append(this._usualSlider(lamp, { ...field, usual: usual[field.key], before }));
      }
    }
    for (const field of STUDIO_FIELDS) box.append(this._usualSlider(studio, { ...field, usual: preset[field.key], before: attach }));
    const ambient = studio.ambient ?? {};
    const ownAmbient = () => {
      attach();
      studio.ambient = ambient;
    };
    box.append(this._usualSlider(ambient, { ...AMBIENT_FIELD, before: ownAmbient }));
    // from below, the box sends back its own colour, unless one is written
    const stage = studioAtTime(program, 0);
    box.append(
      this._plainColorRow(ambient, { key: 'sky', label: 'Ambiance du haut', tip: 'La couleur de la lumière d’ambiance qui vient d’en haut', usual: preset.ambient.sky, before: ownAmbient }),
      this._plainColorRow(ambient, {
        key: 'ground', label: 'Ambiance du bas', before: ownAmbient,
        tip: stage.box ? 'La couleur de la lumière d’ambiance qui vient d’en bas : celle de la boîte, que son sol renvoie, tant qu’aucune n’est choisie' : 'La couleur de la lumière d’ambiance qui vient d’en bas',
        usual: stage.bounce ?? preset.ambient.ground,
      }),
    );
    box.append(this._plainColorRow(studio, { key: 'background', label: 'Fond', tip: 'La couleur derrière le modèle, et celle de la boîte s’il y en a une', usual: preset.background, before: attach }));
    return box;
  }

  /** In the inspector of the box: its colour, its material, its sizes, its sides. */
  _boxFields(box) {
    const { program } = this;
    const preset = STUDIO_PRESETS[program.studio?.preset] ?? STUDIO_PRESETS.classic;
    const fields = document.createElement('div');
    fields.className = 've-fields ve-box-fields';
    fields.append(this._plainColorRow(box, { key: 'color', label: 'Couleur', tip: 'La couleur de la boîte ; sans elle, celle du fond', usual: program.studio?.background ?? preset.background }));
    const names = [
      ...Object.entries(MATERIAL_PRESETS).filter(([name]) => name !== 'default').map(([name, { label }]) => [name, tr(label ?? name)]),
      ...Object.keys(program.materials || {}).map((name) => [name, `✨ ${name}`]),
    ];
    fields.append(this._selectRow('Matière', 'La matière de la boîte : mate, par défaut, comme le papier des photographes', names, box.material ?? BOX_DEFAULTS.material, (value) => {
      if (value === BOX_DEFAULTS.material) delete box.material;
      else box.material = value;
      this._emit(false);
    }));
    fields.append(...BOX_FIELDS.map((field) => this._usualSlider(box, field)));
    fields.append(this._selectRow('Côtés', 'Le fond seul, ou le fond et deux côtés aux coins arrondis, qui renvoient plus de lumière',
      [['1', tr('Le fond seul')], ['3', tr('Le fond et les deux côtés')]], String(box.walls ?? BOX_DEFAULTS.walls), (value) => {
        if (value === '1') delete box.walls;
        else box.walls = 3;
        this._emit(false);
      }));
    return fields;
  }

  /** The camera of the code: keep the view, come back to it, see the frame of the film; its settings are in the inspector. */
  _buildCameraCard() {
    const { program } = this;
    const kept = isFramed(program.camera);
    const animated = cameraUsesTime(program);
    const { card, header } = this._makeRuleCard('camera', kept ? '' : 'is-off', false);
    card.classList.add('ve-support-card', 've-camera-card');
    const title = document.createElement('span');
    title.className = 've-rule-title';
    title.textContent = animated ? tr('Caméra animée') : kept ? tr('Vue gardée') : tr('Pas de vue gardée');
    const actions = document.createElement('span');
    actions.className = 've-op-actions';
    header.append(title, actions);
    this._selectsOnClick(header, title, 'camera');
    if (kept) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 've-icon-btn danger';
      del.title = tr('Oublier cette vue : le film cadre de nouveau tout seul');
      del.textContent = '✕';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        program.camera = {};
        this._emit(true);
      });
      actions.append(del);
    }
    const row = document.createElement('div');
    row.className = 've-camera-row';
    const button = (cls, text, tip, onClick) => {
      const btn = Object.assign(document.createElement('button'), { type: 'button', className: `btn small ${cls}`, textContent: text, title: tip });
      btn.addEventListener('click', onClick);
      row.append(btn);
      return btn;
    };
    const moved = !kept || Boolean(this.camera?.moved());
    const keep = button('ve-camera-keep', tr('Garder cette vue'),
      animated ? tr('La caméra est animée : elle se règle sur ses pistes, sous la vue') : tr('Écrit dans le code la vue telle que tu la vois : angle, hauteur, éloignement et point visé'), () => {
        const framing = this.camera?.framing();
        if (!framing) return;
        program.camera = keptCamera(program.camera, framing);
        this._emit(true);
      });
    keep.disabled = animated || !moved;
    if (kept) button('ve-camera-back', tr('Y revenir'), tr('Remet la vue là où le code met la caméra'), () => this.camera?.goBack()).disabled = !moved;
    card.append(header, row);
    return card;
  }

  /** The view moved, or the camera of the code was put on it: the card says whether they agree. */
  viewMoved() {
    if (!this.program) return;
    const old = this.leftContainer.querySelector('.ve-camera-card');
    const focus = old?.contains(document.activeElement) && document.activeElement.className;
    old?.replaceWith(this._buildCameraCard());
    this._markSelection();
    if (focus) this.leftContainer.querySelector(`.ve-camera-card [class="${focus}"]`)?.focus();
    // not kept, the sliders show the view
    if (this.selection?.key === 'camera' && !isFramed(this.program.camera)) this._renderInspector();
  }

  /** In the inspector of the camera. The first slider that moves keeps the view as it is, then changes it. */
  _cameraFields() {
    const { program } = this;
    const camera = program.camera;
    // a camera put by its position shows, and is then kept as, the angles of the view
    const view = isFramed(camera) && !camera.position ? null : this.camera?.framing();
    const box = document.createElement('div');
    box.className = 've-fields ve-camera-fields';
    const keep = () => {
      if (isFramed(camera) && !camera.position) return;
      const framing = this.camera?.framing();
      if (!framing) return;
      delete camera.position;
      Object.assign(camera, keptCamera(camera, framing));
    };
    for (const field of CAMERA_FIELDS) {
      box.append(this._usualSlider(camera, { ...field, usual: view?.[field.key] ?? field.usual, before: field.key === 'focal' ? null : keep, always: field.always, animatable: true }));
      if (field.key !== 'distance') continue;
      // the height of the point looked at, inside the target of camera(…)
      const target = Array.isArray(camera.target) ? camera.target : [0, 0, 0];
      const looked = this.camera?.framing()?.target ?? target;
      box.append(this._usualSlider(target, {
        ...CAMERA_AIM, usual: camera.target === 'auto' || !isFramed(camera) ? looked[1] : 0, always: true, animatable: true,
        before: () => {
          keep();
          if (camera.target === target) return;
          // the whole point comes from the view, or from the line that the first slider has just kept
          target.splice(0, 3, ...(Array.isArray(camera.target) ? camera.target : camera.target === 'auto' ? looked : [0, 0, 0]));
          camera.target = target;
        },
      }));
    }
    const row = document.createElement('div');
    row.className = 've-field-row';
    const label = Object.assign(document.createElement('label'), { className: 've-field-label', textContent: tr('Format') });
    const select = Object.assign(document.createElement('select'), { className: 've-socle-outline ve-film-format', title: tr('Carré, large ou vertical : la forme du film et de la photo, et du cadre de rendu dans la vue (camera(format: …))') });
    for (const [value, text] of [['square', tr('Carré')], ['wide', `${tr('Large')} 16:9`], ['tall', `${tr('Vertical')} 9:16`]]) select.add(new Option(text, value));
    select.value = program.film?.format ?? 'square';
    select.addEventListener('change', () => {
      program.film = { ...program.film, format: select.value };
      if (select.value === 'square') delete program.film.format;
      this._emit(false);
    });
    const ctrl = Object.assign(document.createElement('div'), { className: 've-field-ctrl' });
    ctrl.append(select);
    row.append(label, ctrl);
    box.append(row);
    return box;
  }

  _goToPlace(place) {
    // the settings stay: one compares places
    this.program.background = { ...this.program.background, place };
    // a place takes the place of the box of the studio
    if (this.program.studio?.box) delete this.program.studio.box;
    this._selectNew(this.program.background);
    this._emit(true);
  }

  /** Under the pictures: the address of any panorama of Poly Haven, and where to look for one. */
  _placeAddress(place) {
    const box = document.createElement('div');
    box.className = 've-place-address';
    const input = document.createElement('input');
    const current = place && polyhavenAsset(place) ? place : '';
    Object.assign(input, { type: 'text', value: current, placeholder: 'https://polyhaven.com/a/…', spellcheck: false });
    input.title = tr('L’adresse d’un panorama de Poly Haven : le modèle y est mis. L’image, d’environ 20 Mo, est téléchargée depuis leur site.');
    input.setAttribute('aria-label', tr('Adresse Poly Haven'));
    const wrong = document.createElement('p');
    wrong.className = 've-place-wrong';
    wrong.setAttribute('role', 'alert');
    wrong.hidden = true;
    wrong.textContent = tr('Ce n’est pas l’adresse d’un panorama : elle commence par https://polyhaven.com/a/');
    input.addEventListener('change', () => {
      const text = input.value.trim();
      const found = text && placeOf(text);
      wrong.hidden = !text || Boolean(found);
      if (found && found !== place) this._goToPlace(found);
      else if (!text) input.value = current;
    });
    const look = document.createElement('a');
    Object.assign(look, { href: 'https://polyhaven.com/hdris', target: '_blank', rel: 'noreferrer', textContent: `${tr('Chercher sur Poly Haven')} ↗` });
    box.append(look, input, wrong);
    return box;
  }

  _pictureFold(key, text, thumbs) {
    const fold = this._makeFold(`gallery:${key}`, 've-support-gallery');
    const summary = document.createElement('summary');
    summary.textContent = text;
    const list = document.createElement('div');
    list.className = 've-support-list';
    list.append(...thumbs);
    fold.append(summary, list);
    return fold;
  }

  _supportThumb({ id, picture, name, tip = '', active, onPick }) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 've-support-thumb';
    btn.dataset.preset = id;
    btn.title = tip;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    const img = document.createElement('img');
    img.src = `${import.meta.env?.BASE_URL ?? './'}${picture}`;
    img.alt = '';
    img.loading = 'lazy';
    const label = document.createElement('span');
    label.textContent = tr(name);
    btn.append(img, label);
    btn.addEventListener('click', onPick);
    return btn;
  }

  /** The pictures of the ready-made socles or tables. One chosen takes the place of the block, its settings included. */
  _buildSupportGallery(kind) {
    const presets = kind === 'socle' ? SOCLES : TABLES;
    const text = this.program[kind]
      ? tr({ socle: 'Changer de socle…', table: 'Changer de table…' }[kind])
      : tr({ socle: 'Ajouter un socle…', table: 'Ajouter une table…' }[kind]);
    const current = this.program[kind] && supportCode(kind, this.program[kind]);
    return this._pictureFold(kind, text, presets.map((preset) => {
      const block = presetBlock(preset, kind);
      return this._supportThumb({
        id: preset.id,
        picture: `supports/${preset.id}.webp`,
        name: preset.label,
        active: Boolean(current) && supportCode(kind, block) === current,
        onPick: () => {
          this._clearHighlightIfMatches(kind);
          // another wood does not change the shape of the table
          for (const key of ['shape', 'edge', 'turn']) if (this.program[kind]?.[key] !== undefined && kind === 'table') block[key] = this.program[kind][key];
          this.program[kind] = block;
          this._selectNew(block);
          this._emit(true);
        },
      });
    }));
  }

  /** In the inspector of the table, in a place or a box only: elsewhere it has no edge. */
  _tableShape(table) {
    const box = document.createElement('div');
    box.className = 've-fields';
    const row = document.createElement('div');
    row.className = 've-field-row';
    const label = document.createElement('label');
    label.className = 've-field-label';
    label.textContent = tr('Forme');
    const sel = document.createElement('select');
    sel.className = 've-socle-outline ve-table-shape';
    sel.title = tr('Dans un lieu : une table ronde dont le pied touche le sol, ou une grande table qui va d’un bord à l’autre de l’image');
    for (const [value, text] of [['round', 'Ronde, sur un pied'], ['wide', 'Toute la largeur'], ['straight', 'Toute la largeur, bord droit']]) sel.add(new Option(tr(text), value));
    sel.value = table.shape ?? 'round';
    sel.addEventListener('change', () => {
      if (sel.value === 'round') delete table.shape;
      else table.shape = sel.value;
      // each shape has its own distances
      delete table.edge;
      delete table.turn;
      this._emit(true);
    });
    const ctrl = document.createElement('div');
    ctrl.className = 've-field-ctrl';
    ctrl.append(sel);
    row.append(label, ctrl);
    box.append(row);
    box.append(this._usualSlider(table, { ...TABLE_FIELD, usual: PLACE_TABLES[sel.value].radius }));
    if (sel.value === 'straight') box.append(this._usualSlider(table, TABLE_TURN));
    return box;
  }

  /** In the inspector of the socle: its outline, its size and the height of its plate. */
  _socleFields(socle) {
    const box = document.createElement('div');
    box.className = 've-fields ve-socle-fields';
    const row = document.createElement('div');
    row.className = 've-field-row';
    const label = document.createElement('label');
    label.className = 've-field-label';
    label.textContent = tr('Contour');
    const ctrl = document.createElement('div');
    ctrl.className = 've-field-ctrl';
    const sel = document.createElement('select');
    sel.className = 've-socle-outline';
    sel.title = tr('La forme du socle vu de dessus ; « Face posée » reprend le contour de la face sur laquelle le modèle repose');
    for (const [value, text] of Object.entries(OUTLINE_LABELS)) sel.add(new Option(tr(text), value));
    const sides = typeof socle.outline === 'number' ? socle.outline : null;
    sel.value = sides ? 'sides' : socle.outline;
    sel.addEventListener('change', () => {
      socle.outline = sel.value === 'sides' ? 5 : sel.value;
      this._emit(true);
    });
    ctrl.append(sel);
    if (sides) {
      const n = document.createElement('input');
      n.type = 'number';
      n.className = 've-zone-angle ve-socle-sides';
      [n.min, n.max, n.step, n.value] = ['3', '64', '1', String(sides)];
      n.title = tr('Nombre de côtés, de 3 à 64');
      n.addEventListener('change', () => {
        socle.outline = Math.min(64, Math.max(3, Math.round(Number(n.value)) || sides));
        this._emit(true);
      });
      ctrl.append(n);
    }
    row.append(label, ctrl);
    box.append(row);
    for (const field of SOCLE_FIELDS) box.append(this._usualSlider(socle, field));
    return box;
  }

  /**
   * A slider for a number of the socle, of the place or of the camera, which is not written in the code at its usual
   * value, unless `always`. before(): called before each change.
   */
  _usualSlider(holder, { key, label, tip, min, max, dslMin = min, dslMax, step, usual, before = null, always = false, animatable = false }) {
    const row = document.createElement('div');
    row.className = 've-field-row has-slider';
    const name = document.createElement('label');
    name.className = 've-field-label';
    name.textContent = tr(label);
    name.title = tr(tip);
    // animatable: a setting that is not written yet (the camera, as the view shows it) is written first, then animated
    const prepare = animatable ? () => {
      before?.();
      if (holder[key] === undefined) holder[key] = usual;
    } : null;
    name.append(...this._animateButton(holder, key, prepare));
    const ctrl = document.createElement('div');
    ctrl.className = 've-field-ctrl';
    row.append(name, ctrl);
    if (holder[key]?.expr === 'time') {
      const setting = this._settingOf(holder, key);
      ctrl.append(this._animatedValue(holder[key], setting?.id), ...(setting ? [this._fixButton(setting)] : []));
      return row;
    }
    const range = document.createElement('input');
    range.type = 'range';
    range.className = 've-range';
    range.dataset.setting = key;
    [range.min, range.max, range.step] = [min, max, step].map(String);
    const number = document.createElement('input');
    number.type = 'text';
    number.inputMode = 'decimal';
    number.className = 've-val-input';
    number.title = tr('Cliquer pour saisir une valeur précise');
    const show = () => {
      range.value = String(holder[key] ?? usual);
      number.value = fmtDisplay(holder[key] ?? usual, step);
    };
    show();
    const slider = sliderControl(range);
    const set = (n) => {
      before?.();
      if (n === usual && !always) delete holder[key];
      else holder[key] = n;
      show();
      slider.sync();
      this._emit(false);
    };
    range.addEventListener('input', () => set(Number(range.value)));
    number.addEventListener('focus', () => number.select());
    number.addEventListener('change', () => {
      const text = number.value.trim().replace(',', '.');
      if (text && Number.isFinite(Number(text))) set(Math.min(dslMax, Math.max(dslMin, Number(text))));
      else show();
    });
    ctrl.append(slider.el, number);
    return row;
  }

  /** Orientation menu of a rule (everywhere, up, down, side) and its optional angle. */
  _zoneRow(rule, rules) {
    const row = document.createElement('div');
    row.className = 've-zone-row';
    row.append(...this._zoneControls(rule));
    if (rule.faces) row.append(this._faceNumbersInput(rule));
    row.append(...this._variantControls(rule, rules));
    return row;
  }

  /** The face clicked in the 3D view: its number, and a button to give it a rule of its own. */
  _pickedFaceRow(rule, rules) {
    const n = this.pickedFace;
    const row = document.createElement('div');
    row.className = 've-picked-face';
    const label = document.createElement('span');
    label.className = 've-picked-face-label';
    label.textContent = tr(`Face n° ${n}`);
    row.append(label);
    if (rule.faces?.length === 1 && rule.faces[0] === n) return row;
    const own = document.createElement('button');
    own.type = 'button';
    own.className = 'btn small ve-own-face-btn';
    own.textContent = tr('Créer une règle pour cette face seule');
    own.title = tr('Ajouter une règle qui ne vise que cette face, en partant de celle-ci : elle l’emporte sur les autres');
    own.addEventListener('click', () => {
      const copy = structuredClone(rule);
      delete copy.weight;
      copy.faces = [n];
      // after the general rule and its variants
      const last = Math.max(...variantsOf(rule, rules).map((r) => rules.indexOf(r)));
      rules.splice(last + 1, 0, copy);
      this._selectNew(copy);
      this._emit(true);
    });
    row.append(own);
    return row;
  }

  /** Numbers of the faces of a numbered rule, to change them. */
  _faceNumbersInput(rule) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 've-zone-angle ve-face-numbers';
    input.title = tr('Numéros des faces visées par cette règle, séparés par des virgules');
    input.value = rule.faces.join(', ');
    input.addEventListener('change', () => {
      const items = input.value.split(/[\s,;]+/).filter(Boolean);
      if (!items.length || !items.every((x) => /^\d+$/.test(x) && Number(x) >= 1)) {
        input.value = rule.faces.join(', ');
        return;
      }
      rule.faces = [...new Set(items.map(Number))].sort((a, b) => a - b);
      this._emit(true);
    });
    const label = document.createElement('label');
    label.className = 've-face-numbers-label';
    label.append(document.createTextNode('n° '), input);
    return label;
  }

  _variantSuffix(rule, rules) {
    const variants = rule ? variantsOf(rule, rules) : [];
    return variants.length > 1 ? ` · ${tr(`variante ${variants.indexOf(rule) + 1}`)}` : '';
  }

  /** Rules with the same selector are drawn at random: weight of this one, and button to add another. */
  _variantControls(rule, rules, addTip = tr('Ajouter une autre règle pour les mêmes éléments : chacun reçoit l’une des deux, au hasard')) {
    const out = [];
    const variants = variantsOf(rule, rules);
    if (variants.length > 1) {
      const weight = document.createElement('input');
      weight.type = 'number';
      weight.className = 've-zone-angle ve-variant-weight';
      weight.min = '0';
      weight.step = 'any';
      weight.title = tr('Poids de cette variante : plus il est grand, plus elle est tirée souvent');
      weight.value = String(rule.weight ?? 1);
      weight.addEventListener('change', () => {
        const w = weight.value === '' ? 1 : Math.max(0, Number(weight.value) || 0);
        if (w === 1) delete rule.weight;
        else rule.weight = w;
        this._emit(true);
      });
      const chance = chancesOf(variants)[variants.indexOf(rule)];
      const label = document.createElement('span');
      label.className = 've-variant-chance';
      label.textContent = `🎲 ${Math.round(chance * 100)} %`;
      out.push(label, weight);
    }
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn small ve-variant-btn';
    add.textContent = tr('+ Variante');
    add.title = addTip;
    add.addEventListener('click', () => {
      if (this.program.seed === null || this.program.seed === undefined) this.program.seed = 42;
      const copy = structuredClone(rule);
      rules.splice(rules.indexOf(rule) + 1, 0, copy);
      this._selectNew(copy);
      this._emit(true);
    });
    out.push(add);
    return out;
  }

  _zoneControls(rule) {
    const sel = document.createElement('select');
    sel.className = 've-zone-select';
    sel.title = tExtra('zoneTitle');
    for (const z of ['any', ...ZONES]) sel.add(new Option(tExtra(`zone_${z}`), z === 'any' ? '' : z));
    sel.value = rule.zone || '';
    const apply = (zone, angle) => {
      const before = { ...rule };
      delete rule.zone;
      delete rule.zoneAngle;
      if (zone) rule.zone = zone;
      if (zone && angle !== undefined && angle !== ZONE_ANGLES[zone]) rule.zoneAngle = angle;
      if (rule.specificity !== undefined) {
        rule.specificity += (zone ? ZONE_SPECIFICITY : 0) - (before.zone ? ZONE_SPECIFICITY : 0);
      }
      this._emit(true);
    };
    sel.addEventListener('change', () => apply(sel.value || null));
    if (!rule.zone) return [sel];

    const angle = document.createElement('input');
    angle.type = 'number';
    angle.className = 've-zone-angle';
    angle.min = '1';
    angle.max = '90';
    angle.title = tExtra('zoneAngleTitle');
    angle.value = String(rule.zoneAngle ?? ZONE_ANGLES[rule.zone]);
    angle.addEventListener('change', () => {
      apply(rule.zone, Math.max(1, Math.min(90, Number(angle.value) || ZONE_ANGLES[rule.zone])));
    });
    return [sel, angle, document.createTextNode('°')];
  }

  _buildEdgesSection() {
    const rules = this.program.edgeRules || [];
    const { details, body } = this._makeSection('sec:edges', t('secEdges'), t('ruleCount', { n: rules.filter((_, i) => !this.inactiveKeys?.has(`edge:${i}`)).length }), 'hideEdges');
    this._addLookButtons(details, 'sec:edges', ['tubes']);

    const reserve = [];
    rules.forEach((rule, ruleIdx) => {
      const isHidden = Boolean(rule.hidden);
      const edgeKey = `edge:${ruleIdx}`;
      const isUnused = Boolean(this.inactiveKeys?.has(edgeKey));

      const { card, header } = this._makeRuleCard(edgeKey, isHidden ? 'is-hidden-item' : '', isUnused);

      const title = document.createElement('span');
      title.className = 've-rule-title';
      title.textContent = formatEdgeSelector(rule) + this._variantSuffix(rule, rules);

      const actions = document.createElement('span');
      actions.className = 've-op-actions';

      const eyeBtn = this._makeEyeButton(isHidden, formatEdgeSelector(rule), () => {
        rule.hidden = !rule.hidden;
        if (rule.hidden) this._clearHighlightIfMatches(edgeKey);
        this._emit(true);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 've-icon-btn danger';
      delBtn.title = tr(`Supprimer la règle ${formatEdgeSelector(rule)}`);
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._clearHighlightIfMatches(edgeKey);
        this.program.edgeRules.splice(ruleIdx, 1);
        this._emit(true);
      });

      actions.append(eyeBtn, delBtn);
      const edgeTarget = {
        kind: 'edge',
        ruleKey: edgeKey,
        ruleIdx,
        label: formatEdgeSelector(rule),
      };
      if (!isUnused && !isHidden && !this.program.hideEdges) {
        this._attachRuleHeaderFocus(header, actions, edgeTarget.ruleKey, edgeTarget);
      }
      header.append(title, actions);
      this._selectsOnClick(header, title, edgeKey);
      card.appendChild(header);

      const stack = document.createElement('div');
      stack.className = 've-op-stack';

      rule.ops.forEach((op, opIdx) => {
        stack.appendChild(
          this._buildOpRow({
            op,
            opIdx,
            opsArray: rule.ops,
            schemas: EDGE_OP_SCHEMAS,
            cardKey: `edge:${ruleIdx}:${opIdx}:${op.type}`,
            ruleTarget: edgeTarget,
          })
        );
      });

      card.appendChild(stack);
      card.appendChild(this._buildAddOpRow(rule.ops, EDGE_OP_SCHEMAS, t('addEdgeOp')));
      if (isUnused) reserve.push({ card, label: title.textContent });
      else body.appendChild(card);
    });

    // Quick-add selector for detected edge types + global rules
    const addRow = document.createElement('div');
    addRow.className = 've-add-row';
    const sel = document.createElement('select');
    sel.className = 've-add-select';

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = t('addEdgeRule');
    sel.appendChild(placeholder);

    const choices = [
      {
        label: `${tr('Toutes les arêtes de base')} — edges`,
        rule: { scope: 'base', faceSides: null, lengthClass: null, specificity: 0 },
      },
      {
        label: `${tr('Toutes les arêtes (après extrusion)')} — edges(all)`,
        rule: { scope: 'all', faceSides: null, lengthClass: null, specificity: 0 },
      },
    ];

    for (const et of this.summary?.edgeTypes || []) {
      const lenLabel = et.lengthClass ? `, len: ${et.lengthClass}` : '';
      const spec = 2 + (et.lengthClass ? 3 : 0);
      choices.push({
        label: `${et.count}× edges(${et.faceSides[0]}, ${et.faceSides[1]}${lenLabel})`,
        rule: {
          scope: 'base',
          faceSides: [...et.faceSides],
          lengthClass: et.lengthClass ?? null,
          specificity: spec,
        },
      });
    }

    for (const zone of ZONES) {
      const rule = { ...choices[0].rule, zone, specificity: ZONE_SPECIFICITY };
      choices.push({ label: `${tExtra(`zone_${zone}`)} — ${formatEdgeSelector(rule)}`, rule });
    }

    choices.forEach((ch, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = ch.label;
      sel.appendChild(opt);
    });

    sel.addEventListener('change', () => {
      if (sel.value === '') return;
      const chosen = choices[Number(sel.value)];
      if (!chosen) return;
      this.program.edgeRules.push({
        ...chosen.rule,
        ops: [EDGE_OP_SCHEMAS.prism.defaults()],
      });
      this._selectNew(this.program.edgeRules.at(-1));
      this._emit(true);
    });

    addRow.appendChild(sel);
    body.appendChild(addRow);
    this._appendReserve(body, 'sec:edges', reserve);

    return details;
  }

  _buildVerticesSection() {
    const rules = this.program.vertexRules || [];
    const { details, body } = this._makeSection('sec:vertices', t('secVertices'), t('ruleCount', { n: rules.filter((_, i) => !this.inactiveKeys?.has(`vertex:${i}`)).length }), 'hideVertices');
    this._addLookButtons(details, 'sec:vertices', ['balls']);

    const reserve = [];
    rules.forEach((rule, ruleIdx) => {
      const isHidden = Boolean(rule.hidden);
      const vertKey = `vertex:${ruleIdx}`;
      const isUnused = Boolean(this.inactiveKeys?.has(vertKey));

      const { card, header } = this._makeRuleCard(vertKey, isHidden ? 'is-hidden-item' : '', isUnused);

      const title = document.createElement('span');
      title.className = 've-rule-title';
      title.textContent = formatVertexSelector(rule) + this._variantSuffix(rule, rules);

      const actions = document.createElement('span');
      actions.className = 've-op-actions';

      const eyeBtn = this._makeEyeButton(isHidden, formatVertexSelector(rule), () => {
        rule.hidden = !rule.hidden;
        if (rule.hidden) this._clearHighlightIfMatches(vertKey);
        this._emit(true);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 've-icon-btn danger';
      delBtn.title = tr(`Supprimer la règle ${formatVertexSelector(rule)}`);
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._clearHighlightIfMatches(vertKey);
        this.program.vertexRules.splice(ruleIdx, 1);
        this._emit(true);
      });

      actions.append(eyeBtn, delBtn);
      const vertexTarget = {
        kind: 'vertex',
        ruleKey: vertKey,
        ruleIdx,
        label: formatVertexSelector(rule),
      };
      if (!isUnused && !isHidden && !this.program.hideVertices) {
        this._attachRuleHeaderFocus(header, actions, vertexTarget.ruleKey, vertexTarget);
      }
      header.append(title, actions);
      this._selectsOnClick(header, title, vertKey);
      card.appendChild(header);

      const stack = document.createElement('div');
      stack.className = 've-op-stack';

      rule.ops.forEach((op, opIdx) => {
        stack.appendChild(
          this._buildOpRow({
            op,
            opIdx,
            opsArray: rule.ops,
            schemas: VERTEX_OP_SCHEMAS,
            cardKey: `vertex:${ruleIdx}:${opIdx}:${op.type}`,
            ruleTarget: vertexTarget,
          })
        );
      });

      card.appendChild(stack);
      card.appendChild(this._buildAddOpRow(rule.ops, VERTEX_OP_SCHEMAS, t('addVertexOp')));
      if (isUnused) reserve.push({ card, label: title.textContent });
      else body.appendChild(card);
    });

    const addRow = document.createElement('div');
    addRow.className = 've-add-row';
    const sel = document.createElement('select');
    sel.className = 've-add-select';

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = t('addVertexRule');
    sel.appendChild(placeholder);

    const choices = [
      {
        label: `${tr('Tous les sommets de base')} — vertices`,
        rule: { scope: 'base', degree: null, faceSides: null, specificity: 0 },
      },
    ];

    for (const vt of this.summary?.vertexTypes || []) {
      if (vt.needsFaceConfig) {
        choices.push({
          label: `${vt.count}× vertices(${vt.faceSides.join(', ')}) [${tr(`degré ${vt.degree}`)}]`,
          rule: {
            scope: 'base',
            degree: null,
            faceSides: [...vt.faceSides],
            specificity: 2,
          },
        });
      } else {
        choices.push({
          label: `${vt.count}× vertices(${vt.degree}) [${tr(`faces ${vt.faceSides.join(',')}`)}]`,
          rule: {
            scope: 'base',
            degree: vt.degree,
            faceSides: null,
            specificity: 1,
          },
        });
      }
    }

    for (const zone of ZONES) {
      const rule = { ...choices[0].rule, zone, specificity: ZONE_SPECIFICITY };
      choices.push({ label: `${tExtra(`zone_${zone}`)} — ${formatVertexSelector(rule)}`, rule });
    }

    choices.forEach((ch, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = ch.label;
      sel.appendChild(opt);
    });

    sel.addEventListener('change', () => {
      if (sel.value === '') return;
      const chosen = choices[Number(sel.value)];
      if (!chosen) return;
      this.program.vertexRules.push({
        ...chosen.rule,
        hidden: false,
        ops: [VERTEX_OP_SCHEMAS.sphere.defaults()],
      });
      this._selectNew(this.program.vertexRules.at(-1));
      this._emit(true);
    });

    addRow.appendChild(sel);
    body.appendChild(addRow);
    this._appendReserve(body, 'sec:vertices', reserve);

    return details;
  }

  _makeEyeButton(isHidden, label, onToggle, small = false) {
    const eyeBtn = document.createElement('button');
    eyeBtn.type = 'button';
    eyeBtn.className = `ve-eye-btn${small ? ' small' : ''}${isHidden ? ' is-off' : ''}`;
    eyeBtn.innerHTML = isHidden ? EYE_OFF_SVG : EYE_OPEN_SVG;
    eyeBtn.title = isHidden
      ? tr(`Afficher ${label} (vue & export)`)
      : tr(`Masquer ${label} (vue & export)`);
    eyeBtn.setAttribute('aria-pressed', String(!isHidden));
    eyeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onToggle();
    });
    return eyeBtn;
  }

  _opLabel(op, schema) {
    return op.type === 'shape'
      ? `🧩\u00a0${op.name}`
      : `${schema?.badge || '⚙️'}\u00a0${tOpLabel(schema?.labelKey || op.type, schema?.label || op.type)}`;
  }

  /** The header of a rule or of an operation selects it. */
  _selectsOnClick(header, title, key, op = null) {
    title.tabIndex = 0;
    title.setAttribute('role', 'button');
    header.addEventListener('click', () => this.select(key, op));
    title.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      this.select(key, op);
    });
  }

  _selectAdded(opsArray, op) {
    const entry = this._entries().find((e) => e.rule.ops === opsArray);
    if (entry && op.type !== 'shape') this._selectNew(entry.rule, op);
  }

  /** Tell the tuning window which operation is being worked on. */
  _notifyInteract(node, op, opIdx, ruleTarget) {
    if (!ruleTarget || op.type === 'color' || op.type === 'open') return;
    const notify = () => this.onOpInteract?.({ ...ruleTarget, opIdx, opType: op.type, openSubView: true });
    node.addEventListener('pointerdown', notify);
    node.addEventListener('focusin', notify);
  }

  _opTitle(op, schema, hasFlowPill) {
    const left = document.createElement('span');
    left.className = 've-op-title';
    left.textContent = this._opLabel(op, schema);
    const opTip = op.type === 'shape' ? tr('Forme réutilisable : elle se règle dans la section Formes') : tOpTip(op.type);
    if (opTip) left.title = opTip;

    const own = op.type === 'color' ? 'value' : 'color';
    if ((typeof op[own] === 'string' && op[own]) || isPlainHsb(op[own])) {
      const dot = document.createElement('span');
      dot.className = 've-color-dot';
      dot.style.background = swatchColor(op[own]);
      left.appendChild(dot);
      this._colorDots?.push({ dot, get op() { return { value: op[own] }; } });
    }

    if (hasFlowPill) {
      const flowPill = document.createElement('span');
      flowPill.className = 've-flow-pill';
      left.appendChild(flowPill);
    }
    return left;
  }

  /** An operation in the outline: one line. Its settings are in the inspector. */
  _buildOpRow({ op, opIdx, opsArray, schemas, ruleTarget, hasFlowPill = false }) {
    const schema = schemas[op.type];
    const isHidden = Boolean(op.hidden);
    const label = this._opLabel(op, schema);
    const card = document.createElement('div');
    card.className = `ve-op-card${isHidden ? ' is-hidden-item' : ''}`;
    card.dataset.op = String(opIdx);
    if (op.type === 'shape') card.classList.add('ve-shape-call');
    this._notifyInteract(card, op, opIdx, ruleTarget);

    const summary = document.createElement('div');
    summary.className = 've-op-header';
    const left = this._opTitle(op, schema, hasFlowPill);
    // the settings of a shape are those of all its uses
    const shape = op.type === 'shape' && this._entries().find((e) => e.kind === 'shape' && e.rule.name === op.name);
    if (shape) this._selectsOnClick(summary, left, shape.key);
    else this._selectsOnClick(summary, left, ruleTarget.ruleKey, opIdx);

    const actions = document.createElement('span');
    actions.className = 've-op-actions';

    const mkBtn = (txt, title, disabled, onClick, extraCls = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `ve-icon-btn ${extraCls}`.trim();
      b.textContent = txt;
      b.title = title;
      b.disabled = disabled;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      });
      return b;
    };

    actions.append(
      this._makeEyeButton(isHidden, label, () => {
        op.hidden = !op.hidden;
        if (!op.hidden) delete op.hidden;
        this._emit(true);
      }, true),
      mkBtn('▲', tExtra('moveUp'), opIdx === 0, () => {
        [opsArray[opIdx - 1], opsArray[opIdx]] = [opsArray[opIdx], opsArray[opIdx - 1]];
        this._emit(true);
      }),
      mkBtn('▼', tExtra('moveDown'), opIdx === opsArray.length - 1, () => {
        [opsArray[opIdx + 1], opsArray[opIdx]] = [opsArray[opIdx], opsArray[opIdx + 1]];
        this._emit(true);
      }),
      mkBtn(
        '✕',
        tExtra('delete'),
        false,
        () => {
          opsArray.splice(opIdx, 1);
          this._emit(true);
        },
        'danger'
      )
    );

    summary.append(left, actions);
    card.appendChild(summary);
    return card;
  }

  /** An operation in the inspector of its rule: a card to fold or unfold. */
  _buildOpCard({ op, opIdx, opsArray, schemas, cardKey, ruleTarget = null, few = false }) {
    const schema = schemas[op.type];
    const card = document.createElement('details');
    card.className = `ve-op-card${op.hidden ? ' is-hidden-item' : ''}`;
    this._notifyInteract(card, op, opIdx, ruleTarget);

    const isSimple = !schema || schema.fields.length <= 1;
    card.open = isSimple || few || this.openKeys.has(cardKey);
    card.addEventListener('toggle', () => {
      if (card.open) this.openKeys.add(cardKey);
      else this.openKeys.delete(cardKey);
    });

    const summary = document.createElement('summary');
    summary.className = 've-op-header';
    summary.append(this._opTitle(op, schema, false));
    card.appendChild(summary);
    if (schema?.fields.length) card.appendChild(this._buildOpFields(op, opIdx, opsArray, schema, cardKey));
    return card;
  }

  _buildOpFields(op, opIdx, opsArray, schema, cardKey) {
    let ruleColor = null;
    for (let i = opIdx - 1; i >= 0; i--) {
      const prev = opsArray[i];
      if (!prev?.hidden && prev?.type === 'color' && typeof prev.value === 'string') {
        ruleColor = prev.value;
        break;
      }
    }

    const fieldsWrap = document.createElement('div');
    fieldsWrap.className = 've-fields';
    for (const field of schema.fields.filter((f) => !f.group)) {
      fieldsWrap.appendChild(this._buildFieldRow(op, field, ruleColor));
    }

    // the other settings, in folded groups, open when one of them is used
    const addGroup = (group, title, isActive, { tip = '', before = null } = {}) => {
      const fields = schema.fields.filter((f) => f.group === group);
      if (!fields.length) return;
      const subKey = `${cardKey}:${group}`;
      const sub = document.createElement('details');
      sub.className = 've-subpanel';
      sub.open = this.openKeys.has(subKey) || fields.some((f) => isActive(f, op[f.key]));
      sub.addEventListener('toggle', () => {
        if (sub.open) this.openKeys.add(subKey);
        else this.openKeys.delete(subKey);
      });
      const subSum = document.createElement('summary');
      subSum.className = 've-subpanel-header';
      subSum.textContent = title;
      subSum.title = tip;
      const subBody = document.createElement('div');
      subBody.className = 've-subpanel-body';
      if (before) subBody.appendChild(before);
      for (const field of fields) subBody.appendChild(this._buildFieldRow(op, field, ruleColor));
      sub.append(subSum, subBody);
      fieldsWrap.appendChild(sub);
    };
    const isSet = (v) => v !== undefined && v !== null && v !== '';
    addGroup('adjust', tr('Décaler cette couleur'), (f, v) => isSet(v), {
      tip: tr('Réglages relatifs : ils partent de la couleur ci-dessus et la changent sans la remplacer, dans l’ordre teinte, saturation, luminosité, chroma.'),
      before: this._adjustPreview(op, ruleColor),
    });
    // the material itself is set in the definitions, for every rule; its settings here are for this operation only
    const shared = op.type === 'material' && typeof op.value === 'string'
      && Object.keys(this.program.materials || {}).find((n) => n.toLowerCase() === op.value.toLowerCase());
    if (shared) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn small ve-edit-material';
      btn.textContent = tr(`Modifier ${shared} partout…`);
      btn.title = tr('Ouvrir la définition de cette matière : la régler change toutes les règles qui l’utilisent');
      btn.addEventListener('click', () => this.select(`material:${shared}`, null, { reveal: true }));
      fieldsWrap.appendChild(btn);
    }
    addGroup('pbr', t('pbrOverridesTitle'), (f, v) => isSet(v), {
      tip: tr('Les réglages cochés remplacent ceux de la matière, pour cette utilisation seulement ; les autres sont hérités de la matière.'),
    });
    addGroup('transform', tExtra('advancedTransform'), (f, v) => (f.optional ? isSet(v) : v !== undefined && v !== f.default));
    return fieldsWrap;
  }

  /** The colour of a color() operation, then the same with its relative settings; null when it is not a fixed colour. */
  _adjustPreview(op, ruleColor) {
    const shown = () => {
      if (COLOR_ADJUST_KEYS.some((k) => op[k] !== undefined && typeof op[k] !== 'number')) return null; // drawn, or changing with t
      const base = parseHexColorInput(swatchColor(op.value ?? ruleColor));
      return base && { base, result: adjustColor(base, op) };
    };
    if (!shown()) return null;
    const line = document.createElement('div');
    line.className = 've-adjust-preview';
    const from = document.createElement('span');
    const to = document.createElement('span');
    from.className = to.className = 've-color-dot';
    const code = document.createElement('code');
    const paint = () => {
      const colours = shown();
      line.hidden = !colours || !hasColorAdjust(op);
      if (!colours) return;
      from.style.background = colours.base;
      to.style.background = colours.result;
      code.textContent = `${colours.base} → ${colours.result}`;
    };
    paint();
    this._repaints.push(paint);
    line.append(from, '→', to, code);
    return line;
  }

  /** Thumbnails of every standard and imported motif; a click selects it. */
  _buildMotifGallery(op) {
    const panel = document.createElement('div');
    panel.className = 've-motif-gallery';
    const groups = { ...MOTIF_GROUPS, imported: listCustomSvgMotifs().map((n) => `svg:${n}`) };
    for (const [group, names] of Object.entries(groups)) {
      if (!names.length) continue;
      const title = document.createElement('div');
      title.className = 've-motif-group';
      title.textContent = tExtra(`motif_${group}`);
      const list = document.createElement('div');
      list.className = 've-motif-list';
      for (const name of names) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ve-motif-thumb${op.motif === name ? ' is-active' : ''}`;
        btn.dataset.motif = name;
        btn.title = name;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '-1 -1 2 2');
        for (const s of getMotifShapes2D(name, 6)) {
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('fill-rule', 'evenodd');
          path.setAttribute('d', [s.outer, ...(s.holes || [])].map((r) => `M${r.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join('L')}Z`).join(''));
          svg.appendChild(path);
        }
        // Motifs point towards the first corner of the face (+x): show that corner on top
        if (group === 'symmetric' || group === 'center') svg.style.transform = 'rotate(-90deg)';
        btn.appendChild(svg);
        btn.addEventListener('click', () => {
          op.motif = name;
          this._emit(true);
        });
        list.appendChild(btn);
      }
      panel.append(title, list);
    }
    return panel;
  }

  /** The HSB button that opens or closes a panel of sliders; once opened, the panels of the next colours open too. */
  _hsbToggle(panel, title) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ve-scope-btn ve-hsb-btn${panel.hidden ? '' : ' is-active'}`;
    btn.textContent = 'HSB';
    btn.title = title;
    btn.setAttribute('aria-expanded', String(!panel.hidden));
    btn.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      this._hsbOpen = !panel.hidden;
      btn.classList.toggle('is-active', !panel.hidden);
      btn.setAttribute('aria-expanded', String(!panel.hidden));
    });
    return btn;
  }

  /** A click on a coloured square calls `open` (its HSB sliders) instead of opening the picker of the browser. */
  _opensSliders(input, open) {
    input.title = tr('Ouvrir les curseurs de cette couleur');
    input.addEventListener('click', (e) => {
      if (input.dataset.native) return;
      e.preventDefault();
      open();
    });
  }

  /** Under the sliders: the picker of the browser (often with a pipette), for the square that `current()` gives. */
  _nativePickerButton(current) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 've-scope-btn ve-native-picker';
    btn.textContent = tr('Sélecteur du navigateur…');
    btn.title = tr('La fenêtre de couleurs du navigateur, en RVB, souvent avec une pipette : la couleur s’écrit alors #rrggbb');
    btn.addEventListener('click', () => {
      const input = current();
      if (!input) return;
      input.dataset.native = '1';
      input.click();
      delete input.dataset.native;
    });
    return btn;
  }

  /**
   * HSB sliders for a list of colours (a palette, the colours of a pick or of a gradient): chips choose the colour,
   * the sliders set it, written hsb(…), as text in a palette (`asText`). `swatches[i]`, the picker of colour i, follows.
   * A draw or an animated colour in the list has no chip.
   */
  _buildListHsb(list, swatches = [], { asText = false } = {}) {
    const box = document.createElement('div');
    box.className = 've-hsb-list';
    box.hidden = !(this._hsbOpen || list.some((c) => isPlainHsb(c) || hsbTextToHex(c)));
    const editable = list.map((c, i) => (hsbOf(c) ? i : -1)).filter((i) => i >= 0);
    if (!editable.length) return null;
    let current = editable[0];
    const colourOf = (c) => hsbOf(c);

    const chips = document.createElement('div');
    chips.className = 've-hsb-chips';
    const chipEls = new Map();
    const choose = (i) => {
      chipEls.get(current)?.classList.remove('is-active');
      current = i;
      chipEls.get(i).classList.add('is-active');
      panel.set(colourOf(list[i]));
      showCode();
    };
    for (const i of editable) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `ve-hsb-chip${i === current ? ' is-active' : ''}`;
      chip.style.background = swatchColor(list[i]);
      chip.title = tr('Couleur {n} : la régler avec les curseurs').replace('{n}', String(i + 1));
      chip.addEventListener('click', () => choose(i));
      chipEls.set(i, chip);
      chips.appendChild(chip);
    }

    const panel = hsbSliders(colourOf(list[current]), (node) => {
      list[current] = asText ? node.src : node;
      const hex = hsbHex(...node.hsb);
      chipEls.get(current).style.background = hex;
      if (swatches[current]) swatches[current].value = hex;
      showCode();
      this._emit(false);
    });
    const code = document.createElement('code');
    code.className = 've-hsb-code';
    const showCode = () => { code.textContent = hsbCode(list[current]); };
    showCode();
    const foot = document.createElement('div');
    foot.className = 've-hsb-foot';
    foot.append(code, this._nativePickerButton(() => swatches[current]));
    box.append(chips, panel.el, foot);
    // a picker changed colour i: its chip, and the sliders if it is the one chosen
    const follow = (i) => {
      const chip = chipEls.get(i);
      if (chip) chip.style.background = swatchColor(list[i]);
      if (i === current) {
        panel.set(colourOf(list[i]));
        showCode();
      }
    };
    const button = this._hsbToggle(box, tr('Curseurs de teinte, saturation et luminosité pour les couleurs de la liste : une couleur réglée ainsi s’écrit hsb(…)'));
    // a click on a colour of the list opens the sliders on it
    for (const i of editable) {
      if (swatches[i]) this._opensSliders(swatches[i], () => {
        choose(i);
        if (box.hidden) button.click();
      });
    }
    return { box, button, follow };
  }

  /**
   * A fixed colour: its square, its code #rrggbb and, on the next line, its code hsb(…). The square and the hsb(…) code
   * open three sliders (hue, saturation, brightness), which write hsb(h, s, b); the code box and the picker of the
   * browser, under the sliders, write #rrggbb.
   */
  _buildFixedColorCtrl(row, ctrlWrap, targetObj, field, randBtn) {
    const val = targetObj[field.key];
    const hex = isPlainHsb(val) ? hsbHex(...val.hsb) : normalizeHexColor(val || field.default || '#38bdf8');
    // the box shows #rrggbb; a colour written hsb(…) shows its numbers on its sliders, open
    const shown = () => swatchColor(targetObj[field.key]);

    const input = document.createElement('input');
    input.type = 'color';
    input.className = 've-color-input';
    input.value = hex;

    const hexInput = document.createElement('input');
    hexInput.type = 'text';
    hexInput.className = 've-val-input ve-hex-input';
    hexInput.value = hex;
    hexInput.spellcheck = false;
    hexInput.title = tr('Cliquer pour éditer le code couleur (#rrggbb ou hsb(teinte, saturation, luminosité))');

    // the sliders: hue, saturation, brightness, kept as set (a grey keeps its hue); they write hsb(…)
    const panel = hsbSliders(hsbOf(val) || hsbOf(hex) || [0, 0, 0.5], (node) => {
      targetObj[field.key] = node;
      input.value = hsbHex(...node.hsb);
      hexInput.value = input.value;
      showHsb();
      this._emit(false);
    });
    const sliders = panel.el;
    sliders.append(this._nativePickerButton(() => input));
    sliders.hidden = !(this._hsbOpen || isPlainHsb(val));
    // the picker or the code box changed the colour: the sliders follow
    const follow = () => {
      const next = hsbOf(targetObj[field.key]);
      if (next) panel.set(next);
      showHsb();
    };

    const parseTyped = (raw) => {
      const typed = parseHexColorInput(raw);
      if (typed) return typed;
      const m = String(raw).trim().match(/^hsb\s*\(\s*([^,()]+),\s*([^,()]+),\s*([^,()]+)\)$/i);
      if (!m || !hsbTextToHex(raw)) return null;
      const [h, sat, b] = m.slice(1, 4).map(Number);
      return hsbNode(((h % 360) + 360) % 360, Math.max(0, Math.min(1, sat)), Math.max(0, Math.min(1, b)));
    };
    const applyTyped = (raw, revertIfInvalid = false) => {
      const parsed = parseTyped(raw);
      if (parsed) {
        targetObj[field.key] = parsed;
        input.value = swatchColor(parsed);
        if (revertIfInvalid) hexInput.value = shown();
        follow();
        this._emit(false);
      } else if (revertIfInvalid) {
        hexInput.value = shown();
      }
    };

    input.addEventListener('input', () => {
      targetObj[field.key] = input.value;
      hexInput.value = input.value;
      follow();
      this._emit(false);
    });
    hexInput.addEventListener('focus', () => hexInput.select());
    hexInput.addEventListener('input', () => applyTyped(hexInput.value));
    hexInput.addEventListener('blur', () => applyTyped(hexInput.value, true));
    hexInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyTyped(hexInput.value, true);
        hexInput.blur();
      } else if (e.key === 'Escape') {
        hexInput.value = shown();
        hexInput.blur();
      }
    });

    const hsbBtn = this._hsbToggle(sliders, tr('La même couleur en teinte (degrés), saturation et luminosité (de 0 à 1). Un clic ouvre les curseurs ; la couleur s’écrit alors hsb(…) dans le code.'));
    hsbBtn.className = `ve-hsb-btn ve-hsb-code${sliders.hidden ? '' : ' is-active'}`;
    const showHsb = () => { hsbBtn.textContent = hsbCode(targetObj[field.key]) || hsbCode(hex); };
    showHsb();
    this._opensSliders(input, () => hsbBtn.click());

    ctrlWrap.append(input, hexInput, randBtn);
    row.classList.add('has-hsb');
    row.append(hsbBtn, sliders);
  }

  /** Colours along the steps or around the corners: a way of distributing them, and a palette or a list. */
  _buildMultiColorCtrl(ctrlWrap, targetObj, field) {
    const palettes = this.program.palettes || {};
    if (!isRandomExpr(targetObj[field.key])) {
      targetObj[field.key] = { expr: field.kinds[0], values: [String(targetObj[field.key])] };
    }
    const val = targetObj[field.key];
    ctrlWrap.classList.add('is-random');

    const kindLabels = {
      cycle: tr('Alternance'),
      gradient: tr('Dégradé'),
      pick: tr('Hasard'),
      spread: tr('Toujours différents'),
    };
    const kindSel = document.createElement('select');
    kindSel.className = 've-select-input ve-rand-select';
    for (const kind of field.kinds) kindSel.add(new Option(kindLabels[kind], kind));
    kindSel.value = val.expr;
    kindSel.addEventListener('change', () => {
      val.expr = kindSel.value;
      this._emit(true);
    });

    const srcSel = document.createElement('select');
    srcSel.className = 've-select-input ve-rand-select';
    for (const name of Object.keys(palettes)) srcSel.add(new Option(`🎨 ${name}`, `pal:${name}`));
    srcSel.add(new Option(tr('Liste…'), 'inline'));
    srcSel.value = val.palette && palettes[val.palette] ? `pal:${val.palette}` : 'inline';
    srcSel.addEventListener('change', () => {
      if (srcSel.value === 'inline') {
        val.values = [...(palettes[val.palette] || field.default.values)];
        delete val.palette;
      } else {
        val.palette = srcSel.value.slice(4);
        delete val.values;
      }
      this._emit(true);
    });
    ctrlWrap.append(kindSel, srcSel);
    // a gradient mixes in RGB, or in hue, saturation and brightness, the hue turning the shortest way, up or down
    if (val.expr === 'gradient') {
      const mixSel = document.createElement('select');
      mixSel.className = 've-select-input ve-rand-select';
      mixSel.title = tr('Mélange du dégradé : en RGB, il peut passer par le gris ; en HSB, la teinte tourne sur le cercle des couleurs, par le plus court chemin, ou ↑ en montant (rouge, jaune, vert…), ou ↓ en descendant');
      for (const [value, label] of [
        ['rgb', 'RGB'],
        ['hsb', 'HSB'],
        ['hsb:up', 'HSB ↑'],
        ['hsb:down', 'HSB ↓'],
      ]) mixSel.add(new Option(label, value));
      mixSel.value = val.space === 'hsb' ? (val.path ? `hsb:${val.path}` : 'hsb') : 'rgb';
      mixSel.addEventListener('change', () => {
        const [space, path] = mixSel.value.split(':');
        if (space === 'hsb') val.space = 'hsb';
        else delete val.space;
        if (path) val.path = path;
        else delete val.path;
        this._emit(false);
      });
      ctrlWrap.append(mixSel);
    }
    if (val.palette || !Array.isArray(val.values)) return;

    const pickers = [];
    let hsbList = null;
    val.values.forEach((c, idx) => {
      if (isRandomExpr(c) && !isPlainHsb(c)) {
        const badge = document.createElement('span');
        badge.className = 've-rand-badge';
        badge.textContent = formatRandomExpr(c);
        ctrlWrap.appendChild(badge);
        return;
      }
      const sw = document.createElement('input');
      sw.type = 'color';
      sw.className = 've-color-input ve-color-mini';
      sw.value = normalizeHexColor(c);
      sw.addEventListener('input', () => {
        val.values[idx] = sw.value;
        hsbList?.follow(idx);
        this._emit(false);
      });
      pickers[idx] = sw;
      ctrlWrap.appendChild(sw);
    });
    hsbList = this._buildListHsb(val.values, pickers);
    const addButton = (text, title, change) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 've-scope-btn';
      btn.textContent = text;
      btn.title = title;
      btn.addEventListener('click', () => {
        change();
        this._emit(true);
      });
      ctrlWrap.appendChild(btn);
    };
    addButton('+', tr('Ajouter une couleur'), () => val.values.push('#38bdf8'));
    if (val.values.length > 1) addButton('−', tr('Retirer la dernière couleur'), () => val.values.pop());
    if (hsbList) ctrlWrap.append(hsbList.button, hsbList.box);
  }

  /** Kind of rule an operation belongs to, with the sizes meant by the units e and a (for the first matching face). */
  _lengthContext(op) {
    const inRule = (r) => r.ops.includes(op);
    const { faceTypes = [], edgeLength: e = 1 } = this.summary || {};
    const shape = this.program.shapes?.find(inRule);
    const use = shape ? shapeUse(this.program, shape.name) : null;
    if (use && use.kind !== 'face') return { kind: use.kind, lengths: { e } };
    const rule = use ? use.rule || {} : this.program.faceRules.find(inRule);
    if (rule) {
      const ft = faceTypes.find((f) => f.sides === rule.sides) || faceTypes[0];
      return { kind: 'face', lengths: { e, a: ft?.apothem ?? 1 } };
    }
    // the socle knows no edge of the polyhedron: its lengths are in a
    if (this.program.socle && inRule(this.program.socle)) return { kind: 'face', lengths: { a: 0.6 }, noEdge: true };
    if (this.program.edgeRules.some(inRule)) return { kind: 'edge', lengths: { e } };
    if (this.program.vertexRules.some(inRule)) return { kind: 'vertex', lengths: { e } };
    return null;
  }

  /** Unit of a parameter: plain number, edge (e) or apothem (a). Changing it keeps the same size on the model. */
  _buildUnitSelect(op, field, { kind, lengths, noEdge = false }, role) {
    const val = op[field.key];
    const from = val?.unit || '';
    const sel = document.createElement('select');
    sel.className = 've-unit-select';
    sel.add(new Option(role === 'length' ? 'R' : '×', ''));
    if (!noEdge) sel.add(new Option('e', 'e'));
    if (kind === 'face') sel.add(new Option('a', 'a'));
    sel.value = from;
    sel.title = `${role === 'length'
      ? tr('R : fraction du rayon du polyèdre')
      : tr('× : proportion de la face')}${noEdge ? '' : `\n${tr('e : fraction de l’arête')}`}${kind === 'face' ? `\n${tr('a : fraction de l’apothème (du centre de la face à ses côtés)')}` : ''}`;
    sel.addEventListener('change', () => {
      const to = sel.value;
      const plain = { ...op, [field.key]: undefined };
      const at = (n) => (from ? lengthToNumber(plain, field.key, n, from, lengths, kind) : n);
      const conv = (n) => Number((to ? numberToLength(plain, field.key, at(n), to, lengths, kind) : at(n)).toFixed(4));
      const unit = to ? { unit: to } : {};
      if (isRandomExpr(val) && val.expr !== 'length') {
        const [lo, hi] = val.expr === 'jitter' ? [val.base - val.delta, val.base + val.delta] : [val.min, val.max];
        op[field.key] = { expr: 'rand', min: conv(lo), max: conv(hi), scope: val.scope || 'element', ...unit };
      } else {
        const n = conv(val?.expr === 'length' ? val.value : typeof val === 'number' ? val : field.default ?? field.min);
        op[field.key] = to ? { expr: 'length', value: n, unit: to } : n;
      }
      // keep the width of a frame when it was given by its hole
      if (op.type === 'frame' && field.key === 'ratio') op.holeScale = undefined;
      this._emit(true);
    });
    return sel;
  }

  /** The setting of an operation or of a named material, as the tracks know it (timeTrack.js). */
  _settingOf(target, key) {
    this._settings ||= settingGroups(this.program, this.selection && { key: this.selection.key }).flatMap((g) => g.rows);
    return this._settings.find((r) => r.path.at(-1) === key && (r.op ? r.op === target && r.path.at(-3) === 'ops' : getPath(this.program, r.path.slice(0, -1)) === target));
  }

  /** An animated value: its expression, a click showing its track under the view. */
  _animatedValue(val, id) {
    const code = document.createElement('button');
    code.type = 'button';
    code.className = 've-field-time';
    code.textContent = val.src;
    code.title = tr('Valeur animée : t va de 0 à 1 au fil de l’animation, et la vue montre l’instant du curseur de temps. Cliquer : voir sa piste, sous ce curseur.');
    code.addEventListener('click', () => this.onShowTrack?.(id));
    return code;
  }

  _fixButton(setting) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 've-icon-btn ve-anim-off';
    btn.textContent = '✕';
    btn.title = tr('Retirer l’animation : le réglage garde sa valeur de la fin');
    btn.addEventListener('click', () => this.onAnimate?.(fixSetting(this.program, setting), null));
    return btn;
  }

  /** ⏱ beside the name of a fixed setting: animates it. Nothing for a setting that cannot be. */
  _animateButton(target, key, prepare = null) {
    if (!this.onAnimate) return [];
    const setting = this._settingOf(target, key);
    // `prepare` writes the setting first: without it, a setting not written yet has no track to start from
    if (prepare ? target[key]?.expr === 'time' : !setting || !animateSetting(this.program, setting)) return [];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 've-anim-btn';
    btn.textContent = '⏱';
    btn.title = tr('Animer ce réglage : il part d’une autre valeur et arrive, à la fin, à celle qu’il a. Sa piste s’ouvre sous la vue.');
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      prepare?.();
      // the program as it is now: a slider may have moved since the button was drawn
      this._settings = null;
      const now = this._settingOf(target, key);
      const program = now && animateSetting(this.program, now);
      if (program) this.onAnimate(program, now.id);
      else if (prepare) this._emit(true);
    });
    return [btn];
  }

  _buildFieldRow(targetObj, field, ruleColor = null) {
    const row = document.createElement('div');
    row.className = 've-field-row';

    let val = targetObj[field.key];
    const isSet = val !== undefined && val !== null && val !== '';
    // a setting of material(x) that is not changed here: it shows the value of the material x, and moving it changes it here
    const inherits = !isSet && field.group === 'pbr' && targetObj.type === 'material';
    let makeOwn = () => {};

    const labelWrap = document.createElement('label');
    labelWrap.className = 've-field-label';

    if (field.optional) {
      const optCb = document.createElement('input');
      optCb.type = 'checkbox';
      optCb.checked = isSet;
      optCb.title = field.group === 'pbr' && targetObj.type === 'material'
        ? tr('Coché : réglage modifié pour cette utilisation ; décoché : hérité de la matière')
        : tr('Activer / désactiver ce paramètre optionnel');
      makeOwn = () => {
        optCb.checked = true;
        row.classList.remove('is-inherited');
        row.querySelector('.ve-inherited-tag')?.remove();
      };
      optCb.addEventListener('change', () => {
        if (optCb.checked) {
          if (field.type === 'color') {
            const ownColor = typeof targetObj.color === 'string' ? targetObj.color : null;
            targetObj[field.key] =
              field.key === 'color'
                ? ruleColor || field.default
                : ownColor || ruleColor || field.default;
          } else if (field.group === 'pbr' && targetObj.type === 'material') {
            const baseName = typeof targetObj.value === 'string' ? targetObj.value : 'default';
            const baseProps = resolveMaterialProps(baseName, this.program.materials);
            targetObj[field.key] = baseProps[field.key] ?? field.default;
          } else {
            targetObj[field.key] = structuredClone(field.default);
            // a single step would show a single colour
            if (field.key === 'stepColor' && 'steps' in targetObj && !(targetObj.steps > 1 || isRandomExpr(targetObj.steps))) {
              targetObj.steps = DEFAULT_STRIPES;
            }
          }
        } else {
          targetObj[field.key] = undefined;
        }
        // the usual scale of a motif: the copies of a tiling touch one another
        if (field.key === 'tile' && targetObj.scale === (optCb.checked ? 0.72 : 1)) targetObj.scale = optCb.checked ? 1 : 0.72;
        this._emit(true);
      });
      labelWrap.appendChild(optCb);
    }

    const nameSpan = document.createElement('span');
    // the `value` of a colour and the one of a material share their key
    nameSpan.textContent = field.materialSelect === 'required' ? tr(field.label) : tFieldLabel(field.key, field.label);
    const tip = tFieldTip(field.tip || field.key);
    if (tip) nameSpan.title = tip;
    labelWrap.append(nameSpan, ...this._animateButton(targetObj, field.key));
    row.appendChild(labelWrap);

    const ctrlWrap = document.createElement('div');
    ctrlWrap.className = 've-field-ctrl';

    if (inherits) {
      const inherited = typeof targetObj.value === 'string'
        ? resolveMaterialProps(targetObj.value, this.program.materials)[field.key] ?? field.default
        : undefined; // drawn among several materials
      const tag = document.createElement('span');
      tag.className = 've-inherited-tag';
      tag.textContent = tr('hérité');
      tag.title = tr('Valeur de la matière. La changer ici ne la change que pour cette utilisation.');
      row.classList.add('is-inherited');
      ctrlWrap.appendChild(tag);
      if (typeof inherited !== 'number') {
        if (inherited?.src) tag.before(this._animatedValue(inherited));
        row.appendChild(ctrlWrap);
        return row;
      }
      val = inherited;
    } else if (field.optional && !isSet) {
      const autoSpan = document.createElement('span');
      autoSpan.className = 've-field-auto';
      autoSpan.textContent = 'auto';
      ctrlWrap.appendChild(autoSpan);
      row.appendChild(ctrlWrap);
      return row;
    }

    // a value that changes over the animation: the studio shows its first image (t = 0), the code changes it
    if (val?.expr === 'time') {
      const setting = this._settingOf(targetObj, field.key);
      ctrlWrap.append(this._animatedValue(val, setting?.id), ...(setting ? [this._fixButton(setting)] : []));
      row.appendChild(ctrlWrap);
      return row;
    }

    // a colour adjusted, color(#hex, hue: …): shown as written, changed in the code (a plain hsb(…) has its sliders)
    if (val?.expr === 'color' && !isPlainHsb(val)) {
      const code = document.createElement('code');
      code.className = 've-field-time';
      code.textContent = val.src;
      code.title = tr('Couleur réglée (teinte, saturation, luminosité, chroma) : elle se change dans le code.');
      ctrlWrap.appendChild(code);
      row.appendChild(ctrlWrap);
      return row;
    }

    // color(bright: -0.3): settings without a colour of its own
    if (targetObj.type === 'color' && field.key === 'value' && !isSet) {
      const current = document.createElement('span');
      current.className = 've-field-auto';
      current.textContent = tr('couleur courante');
      current.title = tr('Sans couleur à elle, l’opération décale celle que la règle a déjà.');
      const own = document.createElement('button');
      own.type = 'button';
      own.className = 've-scope-btn';
      own.textContent = '+';
      own.title = tr('Donner une couleur à cette opération');
      own.addEventListener('click', () => {
        targetObj.value = parseHexColorInput(swatchColor(ruleColor)) || '#38bdf8';
        this._emit(true);
      });
      ctrlWrap.append(current, own);
      row.appendChild(ctrlWrap);
      return row;
    }

    if (field.type === 'multicolor') {
      this._buildMultiColorCtrl(ctrlWrap, targetObj, field);
    } else if (field.type === 'color') {
      const isRandColor = isRandomExpr(val) && !isPlainHsb(val);
      const palNames = Object.keys(this.program.palettes || {});

      const randBtn = document.createElement('button');
      randBtn.type = 'button';
      randBtn.className = `ve-rand-btn${isRandColor ? ' is-active' : ''}`;
      randBtn.textContent = isRandColor ? '🎲×' : '🎲';
      randBtn.title = isRandColor
        ? tr('Désactiver le hasard (revenir à une couleur fixe)')
        : tr('Basculer en couleur aléatoire (palette ou liste)');

      randBtn.addEventListener('click', () => {
        if (isRandColor) {
          const fallbackHex =
            (val.palette && this.program.palettes?.[val.palette]?.[0]) ||
            val.values?.[0] ||
            field.default ||
            '#38bdf8';
          targetObj[field.key] = normalizeHexColor(fallbackHex);
        } else {
          if (this.program.seed === null || this.program.seed === undefined) {
            this.program.seed = 42;
          }
          if (palNames.length > 0) {
            targetObj[field.key] = { expr: 'pick', palette: palNames[0], scope: 'element' };
          } else {
            const cur = normalizeHexColor(val || field.default || '#38bdf8');
            targetObj[field.key] = { expr: 'pick', values: [cur, '#fbbf24', '#f43f5e'], scope: 'element' };
          }
        }
        this._emit(true);
      });

      if (isRandColor) {
        row.classList.add('is-random');
        ctrlWrap.classList.add('is-random');
        const modeSel = document.createElement('select');
        modeSel.className = 've-select-input ve-rand-select';
        for (const pn of palNames) {
          const opt = document.createElement('option');
          opt.value = `pal:${pn}`;
          opt.textContent = `🎨 ${pn}`;
          modeSel.appendChild(opt);
        }
        const inlineOpt = document.createElement('option');
        inlineOpt.value = 'inline';
        inlineOpt.textContent = tr('Liste…');
        modeSel.appendChild(inlineOpt);
        modeSel.value = val.palette && palNames.includes(val.palette) ? `pal:${val.palette}` : 'inline';

        modeSel.addEventListener('change', () => {
          if (modeSel.value.startsWith('pal:')) {
            targetObj[field.key] = { expr: val.expr, palette: modeSel.value.slice(4), scope: val.scope || 'element' };
          } else {
            const seedList =
              (val.palette && this.program.palettes?.[val.palette]) ||
              val.values || ['#1e3a5f', '#fbbf24', '#f43f5e'];
            targetObj[field.key] = { expr: val.expr, values: [...seedList], scope: val.scope || 'element' };
          }
          this._emit(true);
        });

        const scopeBtn = document.createElement('button');
        scopeBtn.type = 'button';
        scopeBtn.className = 've-scope-btn';
        const isGlobal = val.scope === 'global';
        scopeBtn.textContent = isGlobal ? tr('Global') : tr('Par élément');
        scopeBtn.title = isGlobal
          ? tr('Global : même tirage pour tout le polyèdre (cliquer pour Par élément)')
          : tr('Par élément : tirage différent sur chaque face/arête/sommet (cliquer pour Global)');
        scopeBtn.addEventListener('click', () => {
          val.scope = val.scope === 'global' ? 'element' : 'global';
          this._emit(true);
        });

        const spreadBtn = document.createElement('button');
        spreadBtn.type = 'button';
        spreadBtn.className = `ve-scope-btn ve-spread-btn${val.expr === 'spread' ? ' is-active' : ''}`;
        spreadBtn.textContent = '≠';
        spreadBtn.title = tExtra('spreadTitle');
        spreadBtn.addEventListener('click', () => {
          val.expr = val.expr === 'spread' ? 'pick' : 'spread';
          val.scope = 'element';
          this._emit(true);
        });
        if (val.expr === 'spread') scopeBtn.hidden = true;

        ctrlWrap.append(modeSel);

        const hsbLists = [];
        if (!val.palette && Array.isArray(val.values)) {
          const pickers = [];
          let hsbList = null;
          val.values.forEach((c, idx) => {
            const sw = document.createElement('input');
            sw.type = 'color';
            sw.className = 've-color-input ve-color-mini';
            sw.value = normalizeHexColor(c);
            sw.addEventListener('input', () => {
              val.values[idx] = sw.value;
              hsbList?.follow(idx);
              this._emit(false);
            });
            pickers[idx] = sw;
            ctrlWrap.appendChild(sw);
          });
          hsbList = this._buildListHsb(val.values, pickers);
          if (hsbList) hsbLists.push(hsbList);
          const plusBtn = document.createElement('button');
          plusBtn.type = 'button';
          plusBtn.className = 've-scope-btn';
          plusBtn.textContent = '+';
          plusBtn.title = tr('Ajouter une couleur');
          plusBtn.addEventListener('click', () => {
            val.values.push('#38bdf8');
            this._emit(true);
          });
          ctrlWrap.appendChild(plusBtn);
        }

        ctrlWrap.append(spreadBtn, scopeBtn, randBtn);
        for (const { button, box } of hsbLists) ctrlWrap.append(button, box);
      } else {
        this._buildFixedColorCtrl(row, ctrlWrap, targetObj, field, randBtn);
      }
    } else if (field.type === 'select') {
      if (field.materialSelect === 'required' && isRandomExpr(val)) {
        const exprBadge = document.createElement('span');
        exprBadge.className = 've-rand-badge';
        const vals = Array.isArray(val.values) ? val.values.join(', ') : '';
        exprBadge.textContent = `pick(${vals})`;
        exprBadge.title = tr('Matière tirée aléatoirement par élément (éditer dans le code ou cliquer 🎲 pour revenir à une matière fixe)');

        const randBtn = document.createElement('button');
        randBtn.type = 'button';
        randBtn.className = 've-rand-btn is-active';
        randBtn.textContent = '🎲';
        randBtn.title = tr('Revenir à une matière fixe');
        randBtn.addEventListener('click', () => {
          targetObj[field.key] = (Array.isArray(val.values) && val.values[0]) || field.default || 'matte';
          this._emit(true);
        });

        ctrlWrap.append(exprBadge, randBtn);
      } else {
        const sel = document.createElement('select');
        sel.className = 've-select-input';
        const groups = new Map();
        for (const optDef of field.options) {
          const opt = document.createElement('option');
          opt.value = optDef.value;
          opt.textContent = tr(optDef.label);
          if (optDef.group && !groups.has(optDef.group)) {
            const grp = document.createElement('optgroup');
            grp.label = tExtra(`motif_${optDef.group}`);
            groups.set(optDef.group, grp);
            sel.appendChild(grp);
          }
          (groups.get(optDef.group) || sel).appendChild(opt);
        }

        if (field.materialSelect) {
          const customMatNames = Object.keys(this.program.materials || {});
          if (customMatNames.length > 0) {
            const grp = document.createElement('optgroup');
            grp.label = tr('✨ Personnalisées');
            for (const name of customMatNames) {
              const opt = document.createElement('option');
              opt.value = name;
              opt.textContent = `✨ ${name}`;
              grp.appendChild(opt);
            }
            sel.appendChild(grp);
          }
          const curVal = val ?? field.default;
          if (typeof curVal === 'string' && curVal && ![...sel.options].some((o) => o.value === curVal)) {
            const fallbackOpt = document.createElement('option');
            fallbackOpt.value = curVal;
            fallbackOpt.textContent = curVal;
            sel.appendChild(fallbackOpt);
          }
        }

        if (targetObj.type === 'engrave' && field.key === 'motif') {
          const customNames = listCustomSvgMotifs();
          if (customNames.length > 0) {
            const grp = document.createElement('optgroup');
            grp.label = 'SVG';
            for (const name of customNames) {
              const opt = document.createElement('option');
              opt.value = `svg:${name}`;
              opt.textContent = `SVG: ${name}`;
              grp.appendChild(opt);
            }
            sel.appendChild(grp);
          }
          // Unknown name, or random expression such as pick(snowflake_1, snowflake_2): show it as is
          const curVal = isRandomExpr(val) ? formatRandomExpr(val) : val ?? field.default;
          if (curVal && ![...sel.options].some((o) => o.value === curVal)) {
            const fallbackOpt = document.createElement('option');
            fallbackOpt.value = curVal;
            fallbackOpt.textContent = curVal;
            sel.appendChild(fallbackOpt);
          }
        }

        sel.value = isRandomExpr(val) ? formatRandomExpr(val) : val ?? field.default;
        sel.addEventListener('change', () => {
          targetObj[field.key] = sel.value;
          // a material: the definitions say who uses them
          this._emit(Boolean(field.materialSelect));
        });
        ctrlWrap.appendChild(sel);

        if (field.materialSelect === 'required') {
          const randBtn = document.createElement('button');
          randBtn.type = 'button';
          randBtn.className = 've-rand-btn';
          randBtn.textContent = '🎲';
          randBtn.title = tr('Piocher aléatoirement entre deux matières (pick)');
          randBtn.addEventListener('click', () => {
            const cur = typeof val === 'string' && val ? val : 'matte';
            const alt = cur === 'emissive' ? 'glass' : cur === 'metal' ? 'matte' : 'metal';
            targetObj[field.key] = { expr: 'pick', values: [cur, alt], scope: 'element' };
            if (this.program.seed === null || this.program.seed === undefined) {
              this.program.seed = 42;
            }
            this._emit(true);
          });
          ctrlWrap.appendChild(randBtn);
        }
      }

      if (targetObj.type === 'engrave' && field.key === 'motif') {
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.svg,image/svg+xml';
        fileInput.hidden = true;

        const svgBtn = document.createElement('button');
        svgBtn.type = 'button';
        svgBtn.className = 've-icon-btn';
        svgBtn.style.width = 'auto';
        svgBtn.style.padding = '0 6px';
        svgBtn.style.fontSize = '11px';
        svgBtn.textContent = '⬆ SVG';
        svgBtn.title = tExtra('importSvgTitle');
        svgBtn.addEventListener('click', () => fileInput.click());

        fileInput.addEventListener('change', async () => {
          const file = fileInput.files?.[0];
          fileInput.value = '';
          if (!file) return;
          try {
            const text = await file.text();
            const safeName = registerCustomSvgMotif(file.name, text);
            targetObj.motif = `svg:${safeName}`;
            this._emit(true);
          } catch (err) {
            window.alert(tr(err?.message || String(err)));
          }
        });

        const exportBtn = document.createElement('button');
        exportBtn.type = 'button';
        exportBtn.className = 've-icon-btn ve-svg-export-btn';
        exportBtn.textContent = '⬇ SVG';
        exportBtn.title = tExtra('exportSvgTitle');
        exportBtn.disabled = isRandomExpr(val);
        exportBtn.addEventListener('click', () => {
          const name = String(targetObj.motif || 'rosette');
          const url = URL.createObjectURL(new Blob([motifToSVG(name)], { type: 'image/svg+xml' }));
          const a = document.createElement('a');
          a.href = url;
          a.download = `${name.replace(/^svg:/, '')}.svg`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        });

        const galleryBtn = document.createElement('button');
        galleryBtn.type = 'button';
        galleryBtn.className = 've-icon-btn ve-motif-gallery-btn';
        galleryBtn.textContent = '▦';
        galleryBtn.title = tExtra('motifGalleryTitle');
        galleryBtn.addEventListener('click', () => {
          const open = row.querySelector('.ve-motif-gallery');
          if (open) open.remove();
          else row.appendChild(this._buildMotifGallery(targetObj));
        });

        ctrlWrap.append(galleryBtn, svgBtn, exportBtn, fileInput);
        row.classList.add('ve-motif-row');
      }
    } else {
      // Range slider + inline editable numeric readout + optional random min/max mode
      const isLength = val?.expr === 'length';
      const isRandNum = isRandomExpr(val) && !isLength;
      const unit = val?.unit || '';
      const lengthCtx = targetObj.type ? this._lengthContext(targetObj) : null;
      const role = lengthCtx ? lengthRole(lengthCtx.kind, targetObj.type, field.key) : null;
      const canSwitch = role && (!isRandNum || val.expr === 'rand' || val.expr === 'jitter');
      const unitSel = canSwitch ? [this._buildUnitSelect(targetObj, field, lengthCtx, role)] : [];
      // a relative length is never whole, and has its own range
      let { min: fieldMin, max: fieldMax } = field;
      if (unit && role) {
        const one = (unit === 'a' ? lengthCtx.lengths.a : lengthCtx.lengths.e) || 1;
        [fieldMin, fieldMax] = role === 'offset' ? [-0.5, 0.5] : role === 'border' ? [0, 0.6] : [field.min / one, field.max / one].map((n) => Number(n.toFixed(2)));
      }
      const step = unit ? Math.min(field.step, 0.005) : field.step;
      const toValue = (n) => (unit ? { expr: 'length', value: n, unit } : n);

      const randBtn = document.createElement('button');
      randBtn.type = 'button';
      randBtn.className = `ve-rand-btn${isRandNum ? ' is-active' : ''}`;
      randBtn.textContent = isRandNum ? '🎲×' : '🎲';
      randBtn.title = isRandNum
        ? tr('Désactiver le hasard (revenir à une valeur fixe)')
        : tr('Basculer en intervalle aléatoire min / max (rand)');

      randBtn.addEventListener('click', () => {
        if (isRandNum) {
          const mid =
            val.expr === 'rand'
              ? (val.min + val.max) / 2
              : val.expr === 'jitter'
                ? val.base
                : val.values?.[0] ?? field.default ?? field.min;
          targetObj[field.key] = typeof mid !== 'number' ? mid : field.step >= 1 ? Math.round(mid) : toValue(Number(mid.toFixed(4)));
        } else {
          if (this.program.seed === null || this.program.seed === undefined) {
            this.program.seed = 42;
          }
          const cur = isLength ? val.value : typeof val === 'number' && !Number.isNaN(val) ? val : field.default ?? field.min;
          const span = Math.max(step * 2, (fieldMax - fieldMin) * 0.15);
          const lo = Math.max(fieldMin, cur - span);
          const hi = Math.min(fieldMax, cur + span);
          targetObj[field.key] = {
            expr: 'rand',
            min: field.step >= 1 ? Math.round(lo) : Number(lo.toFixed(3)),
            max: field.step >= 1 ? Math.round(hi) : Number(hi.toFixed(3)),
            scope: 'element',
            ...(unit ? { unit } : {}),
          };
        }
        this._emit(true);
      });

      if (isRandNum) {
        row.classList.add('is-random');
        ctrlWrap.classList.add('is-random');
        const curMin =
          val.expr === 'rand'
            ? val.min
            : val.expr === 'jitter'
              ? val.base - val.delta
              : field.min;
        const curMax =
          val.expr === 'rand'
            ? val.max
            : val.expr === 'jitter'
              ? val.base + val.delta
              : field.max;

        const minIn = document.createElement('input');
        minIn.type = 'text';
        minIn.inputMode = 'decimal';
        minIn.className = 've-val-input ve-minmax-input';
        minIn.value = fmtDisplay(curMin, step);
        minIn.title = tr('Minimum aléatoire');

        const dash = document.createElement('span');
        dash.className = 've-minmax-sep';
        dash.textContent = '…';

        const maxIn = document.createElement('input');
        maxIn.type = 'text';
        maxIn.inputMode = 'decimal';
        maxIn.className = 've-val-input ve-minmax-input';
        maxIn.value = fmtDisplay(curMax, step);
        maxIn.title = tr('Maximum aléatoire');

        const commitRange = () => {
          const a = Number(String(minIn.value).trim().replace(',', '.'));
          const b = Number(String(maxIn.value).trim().replace(',', '.'));
          if (Number.isNaN(a) || Number.isNaN(b)) return;
          const lo = field.step >= 1 ? Math.round(Math.min(a, b)) : Math.min(a, b);
          const hi = field.step >= 1 ? Math.round(Math.max(a, b)) : Math.max(a, b);
          targetObj[field.key] = { expr: 'rand', min: lo, max: hi, scope: val.scope || 'element', ...(unit ? { unit } : {}) };
          minIn.value = fmtDisplay(lo, step);
          maxIn.value = fmtDisplay(hi, step);
          this._emit(false);
        };

        minIn.addEventListener('blur', commitRange);
        maxIn.addEventListener('blur', commitRange);
        minIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commitRange(); minIn.blur(); } });
        maxIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commitRange(); maxIn.blur(); } });

        const scopeBtn = document.createElement('button');
        scopeBtn.type = 'button';
        scopeBtn.className = 've-scope-btn';
        const isGlobal = val.scope === 'global';
        scopeBtn.textContent = isGlobal ? tr('Global') : tr('Par élément');
        scopeBtn.title = isGlobal
          ? tr('Global : même tirage pour tout le polyèdre (cliquer pour Par élément)')
          : tr('Par élément : tirage différent sur chaque face/arête/sommet (cliquer pour Global)');
        scopeBtn.addEventListener('click', () => {
          targetObj[field.key] = {
            expr: 'rand',
            min: curMin,
            max: curMax,
            scope: isGlobal ? 'element' : 'global',
            ...(unit ? { unit } : {}),
          };
          this._emit(true);
        });

        ctrlWrap.append(minIn, dash, maxIn, ...unitSel, scopeBtn, randBtn);
      } else {
        let currentNum = isLength ? val.value : typeof val === 'number' && !Number.isNaN(val) ? val : field.default ?? field.min;
        const min = Math.min(fieldMin, currentNum);
        const max = Math.max(fieldMax, currentNum);

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 've-range';
        row.classList.add('has-slider');
        slider.min = String(min);
        slider.max = String(max);
        slider.step = String(step);
        slider.value = String(currentNum);

        const numInput = document.createElement('input');
        numInput.type = 'text';
        numInput.inputMode = 'decimal';
        numInput.className = 've-val-input';
        numInput.value = fmtDisplay(currentNum, step);
        numInput.title = tr('Cliquer pour saisir une valeur précise');

        const commitNumber = (raw) => {
          const normalized = String(raw).trim().replace(',', '.');
          // "0.2e" typed in the box changes the unit
          const typed = role && normalized.match(/^([+-]?[\d.]+)\s*([ea])$/);
          if (typed && typed[2] !== unit && Number.isFinite(Number(typed[1])) && (typed[2] === 'e' || lengthCtx.kind === 'face')) {
            targetObj[field.key] = { expr: 'length', value: Number(typed[1]), unit: typed[2] };
            this._emit(true);
            return;
          }
          const parsed = Number(typed ? typed[1] : normalized);
          if (normalized === '' || Number.isNaN(parsed) || !Number.isFinite(parsed)) {
            numInput.value = fmtDisplay(currentNum, step);
            return;
          }
          const next = field.step >= 1 ? Math.round(parsed) : parsed;
          // leaving the box of an inherited value without changing it
          if (row.classList.contains('is-inherited') && normalized === fmtDisplay(currentNum, step)) return;
          makeOwn();
          currentNum = next;
          targetObj[field.key] = toValue(next);
          if (targetObj.type === 'frame' && field.key === 'ratio' && targetObj.holeScale !== undefined) {
            targetObj.holeScale = undefined;
          }
          if (next < Number(slider.min)) slider.min = String(next);
          if (next > Number(slider.max)) slider.max = String(next);
          slider.value = String(next);
          sliderBox.sync();
          numInput.value = fmtDisplay(next, step);
          this._emit(false);
        };
        const sliderBox = sliderControl(slider);

        slider.addEventListener('input', () => {
          const next = parseFloat(slider.value);
          makeOwn();
          currentNum = next;
          targetObj[field.key] = toValue(next);
          if (targetObj.type === 'frame' && field.key === 'ratio' && targetObj.holeScale !== undefined) {
            targetObj.holeScale = undefined;
          }
          numInput.value = fmtDisplay(next, step);
          this._emit(false);
        });

        numInput.addEventListener('focus', () => numInput.select());
        numInput.addEventListener('blur', () => commitNumber(numInput.value));
        numInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitNumber(numInput.value);
            numInput.blur();
          } else if (e.key === 'Escape') {
            numInput.value = fmtDisplay(currentNum, step);
            numInput.blur();
          }
        });

        ctrlWrap.append(sliderBox.el, numInput, ...unitSel, randBtn);
      }
    }

    row.appendChild(ctrlWrap);
    return row;
  }

  _buildAddOpRow(opsArray, schemas, placeholderText, inShape = null) {
    const row = document.createElement('div');
    row.className = 've-add-row';

    const sel = document.createElement('select');
    sel.className = 've-add-select';

    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = placeholderText;
    sel.appendChild(ph);

    for (const [key, schema] of Object.entries(schemas)) {
      if (schema.hiddenFromMenu) continue;
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = `${schema.badge} ${tOpLabel(schema.labelKey || key, schema.label)}`;
      sel.appendChild(opt);
    }

    // a shape cannot call itself, even through another one
    const shapes = shapeNames(this.program).filter((n) => n !== inShape && shapeFits(this.program, n, schemas)
      && !(inShape && shapesNamed(this.program, n).some((s) => callsShape(s.ops, this.program, inShape))));
    for (const name of shapes) sel.add(new Option(`🧩 ${name}`, `shape:${name}`));

    sel.addEventListener('change', () => {
      const type = sel.value;
      if (type.startsWith('shape:')) {
        const call = { type: 'shape', name: type.slice(6) };
        opsArray.push(call);
        this._selectAdded(opsArray, call);
        this._emit(true);
        return;
      }
      if (!type || !schemas[type]) return;
      const newOp = schemas[type].defaults();
      // State ops (color / material) apply to subsequent geometry ops: if none of that type exists yet,
      // insert before the first geometry op so adding Color or Material via UI takes effect immediately.
      if ((type === 'material' || type === 'color') && !opsArray.some((o) => o.type === type)) {
        const firstGeomIdx = opsArray.findIndex((o) => o.type !== 'color' && o.type !== 'material');
        if (firstGeomIdx >= 0) {
          opsArray.splice(firstGeomIdx, 0, newOp);
        } else {
          opsArray.push(newOp);
        }
      } else {
        opsArray.push(newOp);
      }
      this._selectAdded(opsArray, newOp);
      this._emit(true);
    });

    row.appendChild(sel);
    return row;
  }
}

function parseHexColorInput(c) {
  if (typeof c !== 'string') return null;
  const trimmed = c.trim();
  const m6 = trimmed.match(/^#?([0-9a-fA-F]{6})$/);
  if (m6) return `#${m6[1].toLowerCase()}`;
  const m3 = trimmed.match(/^#?([0-9a-fA-F]{3})$/);
  if (m3) {
    const [r, g, b] = m3[1].toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

/**
 * A colour wheel with its brightness bar, laid out as in Blender, then three sliders (hue, saturation, brightness) on
 * coloured tracks, from [h, s, b]; `onInput(node)` gets the hsb(…) node of every move. `set([h, s, b])` moves them without calling it.
 */
function hsbSliders(start, onInput) {
  let hsb = [...start];
  const el = document.createElement('div');
  el.className = 've-hsb';
  const parts = [
    ['hue', 360, 1, tr('Teinte, en degrés sur le cercle des couleurs : 0 rouge, 120 vert, 240 bleu.')],
    ['sat', 1, 0.01, tr('Saturation : 0 un gris, 1 la couleur la plus pure de cette teinte.')],
    ['bright', 1, 0.01, tr('Luminosité : 0 le noir, 1 la couleur à pleine puissance, sans la blanchir.')],
  ];
  const ranges = [];
  const readouts = [];

  // the wheel: the hue around, red at the bottom, the saturation from the centre to the edge; the bar: the brightness.
  // The sliders below do the same from the keyboard.
  const part = (cls, title = '') => {
    const node = document.createElement('div');
    node.className = cls;
    node.title = title;
    return node;
  };
  const top = part('ve-hsb-top');
  top.setAttribute('aria-hidden', 'true');
  const wheel = part('ve-hsb-wheel', tr('Teinte autour du disque, saturation du centre (gris) vers le bord (couleur pure)'));
  const shade = part('ve-hsb-shade');
  const spot = part('ve-hsb-spot');
  const bar = part('ve-hsb-bar', tr('Luminosité : 0 le noir, 1 la couleur à pleine puissance, sans la blanchir.'));
  const knob = part('ve-hsb-spot');
  wheel.append(shade, spot);
  bar.append(knob);
  top.append(wheel, bar);
  el.append(top);
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const drag = (node, move) => {
    const follow = (e) => {
      const r = node.getBoundingClientRect();
      move((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      ranges.forEach((range, i) => { range.value = String(hsb[i]); });
      paint();
      onInput(hsbNode(...hsb));
    };
    node.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      node.setPointerCapture(e.pointerId);
      follow(e);
    });
    node.addEventListener('pointermove', (e) => {
      if (node.hasPointerCapture(e.pointerId)) follow(e);
    });
  };
  drag(wheel, (x, y) => {
    const [dx, dy] = [2 * x - 1, 2 * y - 1];
    hsb[1] = clamp01(Math.hypot(dx, dy));
    // at the very centre, a grey keeps its hue
    if (hsb[1] > 0.01) hsb[0] = ((Math.atan2(-dx, dy) * 180) / Math.PI + 360) % 360;
  });
  drag(bar, (x, y) => { hsb[2] = clamp01(1 - y); });

  const paint = () => {
    const [h, sat, b] = hsb;
    const a = (h * Math.PI) / 180;
    shade.style.opacity = String(1 - b);
    spot.style.left = `${50 - 50 * sat * Math.sin(a)}%`;
    spot.style.top = `${50 + 50 * sat * Math.cos(a)}%`;
    spot.style.background = hsbHex(h, sat, b);
    bar.style.background = `linear-gradient(to top, #000000, ${hsbHex(h, sat, 1)})`;
    knob.style.top = `${100 - 100 * b}%`;
    const stops = Array.from({ length: 7 }, (_, i) => hsbHex((360 * i) / 6, Math.max(sat, 0.15), Math.max(b, 0.35))).join(', ');
    ranges[0].style.background = `linear-gradient(to right, ${stops})`;
    ranges[1].style.background = `linear-gradient(to right, ${hsbHex(h, 0, b)}, ${hsbHex(h, 1, b)})`;
    ranges[2].style.background = `linear-gradient(to right, #000000, ${hsbHex(h, sat, 1)})`;
    readouts[0].textContent = `${Math.round(hsb[0])}°`;
    readouts[1].textContent = hsb[1].toFixed(2);
    readouts[2].textContent = hsb[2].toFixed(2);
  };
  parts.forEach(([key, max, step, tip], i) => {
    const line = document.createElement('label');
    line.className = 've-hsb-line';
    line.title = tip;
    const name = document.createElement('span');
    name.className = 've-hsb-name';
    name.textContent = tFieldLabel(key, key);
    const range = document.createElement('input');
    range.type = 'range';
    range.className = 've-hsb-range';
    range.min = '0';
    range.max = String(max);
    range.step = String(step);
    range.value = String(hsb[i]);
    const out = document.createElement('span');
    out.className = 've-hsb-value';
    ranges.push(range);
    readouts.push(out);
    range.addEventListener('input', () => {
      hsb[i] = Number(range.value);
      paint();
      onInput(hsbNode(...hsb));
    });
    line.append(name, range, out);
    el.appendChild(line);
  });
  paint();
  return {
    el,
    set(next) {
      hsb = [...next];
      ranges.forEach((r, i) => { r.value = String(hsb[i]); });
      paint();
    },
  };
}

/** The code hsb(h, s, b) of a colour: as written, or worked out from #rrggbb; '' for anything else. */
function hsbCode(color) {
  if (isPlainHsb(color)) return color.src || hsbNode(...color.hsb).src;
  const hsb = hsbOf(color);
  return hsb ? hsbNode(...hsb).src : '';
}

function normalizeHexColor(c) {
  return parseHexColorInput(c) || hsbTextToHex(c) || (isPlainHsb(c) ? hsbHex(...c.hsb) : null) || '#38bdf8';
}
