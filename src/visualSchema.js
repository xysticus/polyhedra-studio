/**
 * Data-driven schemas for all Polyhedra Studio DSL operations
 * plus lossless AST -> DSL text serialization for bidirectional sync.
 */

import { isRandomExpr, formatRandomExpr } from './rng.js';
import { COLOR_ADJUST_KEYS } from './colorAdjust.js';
import { lengthRole } from './lengths.js';
import { formatFaceSelector, formatWeight, formatZone } from './orientation.js';
import { isStepped } from './stepColors.js';
import { isEdgeOp } from './shapes.js';
import { MATERIAL_OPTIONS, PBR_PROP_DEFS } from './materials.js';

const OPTIONAL_MATERIAL_OPTIONS = [
  { value: '', label: 'Identique (héritée)' },
  ...MATERIAL_OPTIONS,
];

// engrave(tile: …, symmetry: …): the 17 wallpaper groups
const WALLPAPER_OPTIONS = [
  { value: 'p1', label: 'Aucune : copies côte à côte' },
  { value: 'p2', label: 'p2 : demi-tours' },
  { value: 'pm', label: 'pm : miroirs' },
  { value: 'pg', label: 'pg : miroirs glissés' },
  { value: 'cm', label: 'cm : miroirs, en quinconce' },
  { value: 'pmm', label: 'pmm : miroirs croisés' },
  { value: 'pmg', label: 'pmg : miroirs et demi-tours' },
  { value: 'pgg', label: 'pgg : miroirs glissés croisés' },
  { value: 'cmm', label: 'cmm : miroirs croisés, en quinconce' },
  { value: 'p4', label: 'p4 : quarts de tour' },
  { value: 'p4m', label: 'p4m : quarts de tour et miroirs' },
  { value: 'p4g', label: 'p4g : quarts de tour et miroirs glissés' },
  { value: 'p3', label: 'p3 : tiers de tour' },
  { value: 'p3m1', label: 'p3m1 : tiers de tour, tous sur les miroirs' },
  { value: 'p31m', label: 'p31m : tiers de tour, certains hors des miroirs' },
  { value: 'p6', label: 'p6 : sixièmes de tour' },
  { value: 'p6m', label: 'p6m : sixièmes de tour et miroirs' },
];

const ANCHOR_OPTIONS = [
  { value: 'out', label: 'Dehors (out)' },
  { value: 'center', label: 'Centré (center)' },
  { value: 'in', label: 'Dedans (in)' },
];

const MATERIAL_OP_SCHEMA = {
  label: 'Matière PBR (material)',
  badge: '✨',
  defaults: () => ({ type: 'material', value: 'matte' }),
  fields: [
    { key: 'value', label: 'Matière', type: 'select', options: MATERIAL_OPTIONS, default: 'matte', materialSelect: 'required' },
    ...PBR_PROP_DEFS.map((d) => ({
      key: d.key,
      label: d.label,
      type: 'range',
      min: d.min,
      max: d.max,
      step: d.step,
      default: d.default,
      optional: true,
      group: 'pbr',
    })),
  ],
};

const STEP_COLOR_FIELD = {
  key: 'stepColor', label: 'Couleur par étape', type: 'multicolor', optional: true,
  kinds: ['cycle', 'gradient', 'pick', 'spread'],
  default: { expr: 'cycle', values: ['#c2327a', '#f7bdd3'] },
};
const CORNER_COLOR_FIELD = {
  key: 'cornerColor', label: 'Couleur par coin', type: 'multicolor', optional: true,
  kinds: ['spread', 'pick', 'cycle', 'gradient'],
  default: { expr: 'spread', values: ['#e4572e', '#f3c13a', '#4f86c6'] },
};

const STEPPED_FIELD = {
  key: 'stepped',
  label: 'Flancs',
  type: 'select',
  options: [
    { value: 'false', label: 'Continus' },
    { value: 'true', label: 'En marches' },
  ],
  default: 'false',
};

const MOTIF_SHIFT_FIELDS = [
  { key: 'x', label: 'Position x', type: 'range', min: -0.5, max: 0.5, step: 0.005, default: 0 },
  { key: 'y', label: 'Position y', type: 'range', min: -0.5, max: 0.5, step: 0.005, default: 0 },
];

// relative settings of a colour, as in CFDG (colorAdjust.js)
const COLOR_ADJUST_FIELDS = [
  { key: 'hue', label: 'Teinte', type: 'range', min: -360, max: 360, step: 1, default: 0, optional: true, group: 'adjust' },
  { key: 'sat', label: 'Saturation', type: 'range', min: -1, max: 1, step: 0.05, default: 0, optional: true, group: 'adjust' },
  { key: 'bright', label: 'Luminosité', type: 'range', min: -1, max: 1, step: 0.05, default: 0, optional: true, group: 'adjust' },
  { key: 'chroma', label: 'Chroma', type: 'range', min: -1, max: 1, step: 0.05, default: 0, optional: true, group: 'adjust' },
];

export const FACE_OP_SCHEMAS = {
  color: {
    label: 'Couleur',
    badge: '🎨',
    defaults: () => ({ type: 'color', value: '#38bdf8' }),
    fields: [{ key: 'value', label: 'Couleur', type: 'color', tip: 'color' }, ...COLOR_ADJUST_FIELDS],
  },
  material: MATERIAL_OP_SCHEMA,
  frame: {
    label: 'Cadre percé (frame)',
    badge: '🪟',
    defaults: () => ({
      type: 'frame',
      thickness: 0.12,
      ratio: 0.32,
      outset: 0,
      anchor: 'out',
      scale: 1.0,
      baseScale: undefined,
      roll: 0,
      holeScale: undefined,
      holeSides: undefined,
      twist: 0,
      steps: 1,
      round: 0,
      roundSize: 0.1,
      bevel: 0,
      bevelSteps: 6,
      holeTwist: 0,
      color: undefined,
      innerColor: undefined,
      innerMaterial: undefined,
      sideColor: undefined,
      sideMaterial: undefined,
    }),
    fields: [
      { key: 'thickness', label: 'Épaisseur', type: 'range', min: 0.01, max: 0.45, step: 0.005, default: 0.12 },
      { key: 'outset', label: 'Décalage (outset)', type: 'range', min: -0.2, max: 0.25, step: 0.005, default: 0 },
      { key: 'anchor', label: 'Ancrage', type: 'select', options: ANCHOR_OPTIONS, default: 'out' },
      { key: 'ratio', label: 'Bordure (ratio)', type: 'range', min: 0.06, max: 0.85, step: 0.01, default: 0.32 },
      { key: 'scale', label: 'Échelle ext.', type: 'range', min: 0.5, max: 1.8, step: 0.01, default: 1.0 },
      { key: 'color', label: 'Couleur ext.', type: 'color', optional: true, default: '#38bdf8' },
      { key: 'innerColor', label: 'Couleur int.', type: 'color', optional: true, default: '#0369a1' },
      { key: 'innerMaterial', label: 'Matière int.', type: 'select', options: OPTIONAL_MATERIAL_OPTIONS, optional: true, default: '', materialSelect: 'optional' },
      { key: 'sideColor', label: 'Couleur tranche ext.', type: 'color', optional: true, default: '#c87533' },
      { key: 'sideMaterial', label: 'Matière tranche ext.', type: 'select', options: OPTIONAL_MATERIAL_OPTIONS, optional: true, default: '', materialSelect: 'optional' },
      STEP_COLOR_FIELD,
      CORNER_COLOR_FIELD,
      { key: 'baseScale', label: 'Échelle base', type: 'range', min: 0.5, max: 1.8, step: 0.01, optional: true, default: 1.0, group: 'transform' },
      { key: 'roll', label: 'Rotation (roll °)', type: 'range', min: -180, max: 180, step: 1, default: 0, group: 'transform' },
      { key: 'holeScale', label: 'Échelle trou', type: 'range', min: 0.1, max: 0.92, step: 0.01, optional: true, default: 0.62, group: 'transform' },
      { key: 'holeSides', label: 'Côtés du trou', type: 'range', min: 3, max: 32, step: 1, optional: true, default: 6, group: 'transform' },
      { key: 'holeTwist', label: 'Rotation trou (°)', type: 'range', min: -180, max: 180, step: 1, default: 0, group: 'transform' },
      { key: 'twist', label: 'Vrille (°)', type: 'range', min: -120, max: 120, step: 1, default: 0, group: 'transform' },
      { key: 'steps', label: 'Étapes (steps)', type: 'range', min: 1, max: 24, step: 1, default: 1, group: 'transform' },
      { key: 'round', label: 'Arrondi (finesse)', type: 'range', min: 0, max: 3, step: 1, default: 0, group: 'transform' },
      { key: 'roundSize', label: 'Portée arrondi', type: 'range', min: 0.05, max: 1.0, step: 0.05, default: 0.1, group: 'transform' },
      { key: 'bevel', label: 'Chanfrein (bevel)', type: 'range', min: 0, max: 0.08, step: 0.002, default: 0, group: 'transform' },
      { key: 'bevelSteps', label: 'Finesse chanfrein', type: 'range', min: 1, max: 12, step: 1, default: 6, group: 'transform' },
    ],
  },
  inset: {
    label: 'Retrait (inset)',
    badge: '⬜',
    defaults: () => ({ type: 'inset', ratio: 0.2, outset: 0, roll: 0, color: undefined }),
    fields: [
      { key: 'ratio', label: 'Ratio', type: 'range', min: 0.02, max: 0.9, step: 0.01, default: 0.2 },
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#38bdf8' },
      { key: 'outset', label: 'Décalage (outset)', type: 'range', min: -0.2, max: 0.25, step: 0.005, default: 0, group: 'transform' },
      { key: 'roll', label: 'Rotation (roll °)', type: 'range', min: -180, max: 180, step: 1, default: 0, group: 'transform' },
    ],
  },
  extrude: {
    label: 'Extrusion (extrude)',
    badge: '⬆️',
    defaults: () => ({
      type: 'extrude',
      height: 0.22,
      scale: 1.0,
      baseScale: 1.0,
      outset: 0,
      anchor: 'out',
      roll: 0,
      twist: 0,
      steps: 1,
      round: 0,
      roundSize: 0.1,
      bevel: 0,
      bevelSteps: 4,
      color: undefined,
      sideColor: undefined,
      sideMaterial: undefined,
    }),
    fields: [
      { key: 'height', label: 'Hauteur', type: 'range', min: -0.4, max: 0.8, step: 0.01, default: 0.22 },
      { key: 'scale', label: 'Échelle sommet', type: 'range', min: 0.1, max: 1.8, step: 0.01, default: 1.0 },
      { key: 'scaleX', label: 'Échelle sommet en x', type: 'range', min: 0, max: 1.8, step: 0.01, optional: true, default: 1.0 },
      { key: 'scaleY', label: 'Échelle sommet en y', type: 'range', min: 0, max: 1.8, step: 0.01, optional: true, default: 1.0 },
      { key: 'twist', label: 'Vrille (°)', type: 'range', min: -180, max: 180, step: 1, default: 0 },
      { key: 'steps', label: 'Étapes', type: 'range', min: 1, max: 24, step: 1, default: 1 },
      STEPPED_FIELD,
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#38bdf8' },
      { key: 'sideColor', label: 'Couleur tranche ext.', type: 'color', optional: true, default: '#c87533' },
      { key: 'sideMaterial', label: 'Matière tranche ext.', type: 'select', options: OPTIONAL_MATERIAL_OPTIONS, optional: true, default: '', materialSelect: 'optional' },
      STEP_COLOR_FIELD,
      CORNER_COLOR_FIELD,
      { key: 'baseScale', label: 'Débordement base', type: 'range', min: 0.3, max: 1.8, step: 0.01, default: 1.0, group: 'transform' },
      { key: 'outset', label: 'Décalage (outset)', type: 'range', min: -0.2, max: 0.3, step: 0.005, default: 0, group: 'transform' },
      { key: 'anchor', label: 'Ancrage', type: 'select', options: ANCHOR_OPTIONS, default: 'out', group: 'transform' },
      { key: 'roll', label: 'Rotation (roll °)', type: 'range', min: -180, max: 180, step: 1, default: 0, group: 'transform' },
      { key: 'round', label: 'Arrondi (finesse)', type: 'range', min: 0, max: 3, step: 1, default: 0, group: 'transform' },
      { key: 'roundSize', label: 'Portée arrondi', type: 'range', min: 0.05, max: 1.0, step: 0.05, default: 0.1, group: 'transform' },
      { key: 'fillet', label: 'Rayon des coins', type: 'range', min: 0, max: 0.2, step: 0.005, default: 0, group: 'transform' },
      { key: 'bevel', label: 'Chanfrein (bevel)', type: 'range', min: 0, max: 0.1, step: 0.002, default: 0, group: 'transform' },
      { key: 'bevelSteps', label: 'Finesse chanfrein', type: 'range', min: 1, max: 12, step: 1, default: 4, group: 'transform' },
    ],
  },
  twist: {
    label: 'Vrille (twist)',
    badge: '🌀',
    hiddenFromMenu: true,
    defaults: () => ({
      type: 'twist',
      twist: 30,
      height: 0.25,
      scale: 0.7,
      baseScale: 1.0,
      outset: 0,
      anchor: 'out',
      roll: 0,
      steps: 6,
      round: 0,
      roundSize: 0.1,
      bevel: 0,
      bevelSteps: 4,
      color: undefined,
    }),
    fields: [
      { key: 'twist', label: 'Angle (°)', type: 'range', min: -180, max: 180, step: 1, default: 30 },
      { key: 'height', label: 'Hauteur', type: 'range', min: -0.4, max: 0.8, step: 0.01, default: 0.25 },
      { key: 'scale', label: 'Échelle sommet', type: 'range', min: 0.1, max: 1.8, step: 0.01, default: 0.7 },
      { key: 'scaleX', label: 'Échelle sommet en x', type: 'range', min: 0, max: 1.8, step: 0.01, optional: true, default: 1.0 },
      { key: 'scaleY', label: 'Échelle sommet en y', type: 'range', min: 0, max: 1.8, step: 0.01, optional: true, default: 1.0 },
      { key: 'steps', label: 'Étapes', type: 'range', min: 1, max: 24, step: 1, default: 6 },
      STEPPED_FIELD,
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#38bdf8' },
      STEP_COLOR_FIELD,
      CORNER_COLOR_FIELD,
      { key: 'baseScale', label: 'Débordement base', type: 'range', min: 0.3, max: 1.8, step: 0.01, default: 1.0, group: 'transform' },
      { key: 'outset', label: 'Décalage (outset)', type: 'range', min: -0.2, max: 0.3, step: 0.005, default: 0, group: 'transform' },
      { key: 'anchor', label: 'Ancrage', type: 'select', options: ANCHOR_OPTIONS, default: 'out', group: 'transform' },
      { key: 'roll', label: 'Rotation (roll °)', type: 'range', min: -180, max: 180, step: 1, default: 0, group: 'transform' },
      { key: 'round', label: 'Arrondi (finesse)', type: 'range', min: 0, max: 3, step: 1, default: 0, group: 'transform' },
      { key: 'roundSize', label: 'Portée arrondi', type: 'range', min: 0.05, max: 1.0, step: 0.05, default: 0.1, group: 'transform' },
      { key: 'fillet', label: 'Rayon des coins', type: 'range', min: 0, max: 0.2, step: 0.005, default: 0, group: 'transform' },
      { key: 'bevel', label: 'Chanfrein (bevel)', type: 'range', min: 0, max: 0.1, step: 0.002, default: 0, group: 'transform' },
      { key: 'bevelSteps', label: 'Finesse chanfrein', type: 'range', min: 1, max: 12, step: 1, default: 4, group: 'transform' },
    ],
  },
  hollow: {
    label: 'Creusement (hollow)',
    badge: '🕳️',
    defaults: () => ({
      type: 'hollow',
      ratio: 0.24,
      depth: 0.14,
      scale: 0.85,
      outset: 0,
      roll: 0,
      twist: 0,
      steps: 1,
      bevel: 0,
      color: undefined,
      innerColor: undefined,
    }),
    fields: [
      { key: 'ratio', label: 'Bordure', type: 'range', min: 0.04, max: 0.85, step: 0.01, default: 0.24 },
      { key: 'depth', label: 'Profondeur', type: 'range', min: 0.01, max: 0.5, step: 0.01, default: 0.14 },
      { key: 'scale', label: 'Échelle fond', type: 'range', min: 0.2, max: 1.2, step: 0.01, default: 0.85 },
      { key: 'color', label: 'Couleur bord', type: 'color', optional: true, default: '#38bdf8' },
      { key: 'innerColor', label: 'Couleur fond', type: 'color', optional: true, default: '#1e3a8a' },
      { key: 'outset', label: 'Décalage (outset)', type: 'range', min: -0.1, max: 0.25, step: 0.005, default: 0, group: 'transform' },
      { key: 'roll', label: 'Rotation (roll °)', type: 'range', min: -180, max: 180, step: 1, default: 0, group: 'transform' },
      { key: 'twist', label: 'Vrille (°)', type: 'range', min: -120, max: 120, step: 1, default: 0, group: 'transform' },
      { key: 'steps', label: 'Étapes', type: 'range', min: 1, max: 16, step: 1, default: 1, group: 'transform' },
      { key: 'bevel', label: 'Chanfrein lèvre', type: 'range', min: 0, max: 0.06, step: 0.002, default: 0, group: 'transform' },
    ],
  },
  pyramid: {
    label: 'Pyramide (pyramid)',
    badge: '🔺',
    defaults: () => ({
      type: 'pyramid',
      height: 0.24,
      baseScale: 1.0,
      outset: 0,
      anchor: 'out',
      roll: 0,
      twist: 0,
      steps: 8,
      round: 0,
      roundSize: 0.1,
      color: undefined,
    }),
    fields: [
      { key: 'height', label: 'Hauteur', type: 'range', min: -0.4, max: 1.0, step: 0.01, default: 0.24 },
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#f43f5e' },
      STEP_COLOR_FIELD,
      CORNER_COLOR_FIELD,
      { key: 'baseScale', label: 'Débordement base', type: 'range', min: 0.25, max: 1.8, step: 0.01, default: 1.0, group: 'transform' },
      { key: 'outset', label: 'Décalage (outset)', type: 'range', min: -0.2, max: 0.35, step: 0.005, default: 0, group: 'transform' },
      { key: 'anchor', label: 'Ancrage', type: 'select', options: ANCHOR_OPTIONS, default: 'out', group: 'transform' },
      { key: 'roll', label: 'Rotation (roll °)', type: 'range', min: -180, max: 180, step: 1, default: 0, group: 'transform' },
      { key: 'twist', label: 'Vrille (°)', type: 'range', min: -180, max: 180, step: 1, default: 0, group: 'transform' },
      { key: 'steps', label: 'Étapes (steps)', type: 'range', min: 1, max: 24, step: 1, optional: true, default: 8, group: 'transform' },
      { key: 'round', label: 'Arrondi (finesse)', type: 'range', min: 0, max: 3, step: 1, default: 0, group: 'transform' },
      { key: 'roundSize', label: 'Portée arrondi', type: 'range', min: 0.05, max: 1.0, step: 0.05, default: 0.1, group: 'transform' },
    ],
  },
  dome: {
    label: 'Dôme (dome)',
    badge: '🍄',
    defaults: () => ({
      type: 'dome',
      height: 0.3,
      profile: 2,
      overhang: 0,
      circle: 0.5,
      top: 0,
      slope: 90,
      steps: 12,
      color: undefined,
    }),
    fields: [
      { key: 'height', label: 'Hauteur', type: 'range', min: -0.6, max: 1.5, step: 0.01, default: 0.3 },
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#f43f5e' },
      STEP_COLOR_FIELD,
      { key: 'profile', label: 'Profil', type: 'range', min: 0.5, max: 8, step: 0.1, default: 2, group: 'transform' },
      { key: 'overhang', label: 'Débord', type: 'range', min: 0, max: 2, step: 0.05, default: 0, group: 'transform' },
      { key: 'circle', label: 'Vers le cercle', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5, group: 'transform' },
      { key: 'top', label: 'Plateau', type: 'range', min: 0, max: 0.95, step: 0.05, default: 0, group: 'transform' },
      { key: 'slope', label: 'Pente au bord (°)', type: 'range', min: 5, max: 90, step: 1, default: 90, group: 'transform' },
      { key: 'steps', label: 'Étapes (steps)', type: 'range', min: 2, max: 64, step: 1, default: 12, group: 'transform' },
    ],
  },
  engrave: {
    label: 'Gravure vectorielle (engrave)',
    badge: '✒️',
    defaults: () => ({
      type: 'engrave',
      motif: 'rosette',
      mode: 'relief',
      depth: 0.03,
      scale: 0.72,
      rotate: 0,
      outset: 0,
      color: undefined,
    }),
    fields: [
      {
        key: 'motif',
        label: 'Motif',
        type: 'select',
        options: [
          { value: 'rosette', label: 'Rosace (rosette)', group: 'symmetric' },
          { value: 'star', label: 'Étoile (star)', group: 'symmetric' },
          { value: 'sun', label: 'Soleil (sun)', group: 'symmetric' },
          { value: 'rings', label: 'Anneaux (rings)', group: 'symmetric' },
          { value: 'spiral', label: 'Spirale (spiral)', group: 'symmetric' },
          { value: 'flower', label: 'Fleur (flower)', group: 'symmetric' },
          ...[1, 2, 3, 4, 5, 6].map((k) => ({ value: `snowflake_${k}`, label: `Flocon ${k} (snowflake_${k})`, group: 'center' })),
          { value: 'circle', label: 'Rond (circle)', group: 'center' },
          { value: 'heart', label: 'Cœur (heart)', group: 'center' },
          { value: 'gear', label: 'Engrenage (gear)', group: 'center' },
          { value: 'moon', label: 'Lune (moon)', group: 'center' },
          { value: 'clover', label: 'Trèfle (clover)', group: 'center' },
          { value: 'weave_warp', label: 'Natte, chaîne (weave_warp)', group: 'fill' },
          { value: 'weave_weft', label: 'Natte, trame (weave_weft)', group: 'fill' },
          ...['a', 'b', 'c', 'd'].map((k) => ({ value: `bricks_${k}`, label: `Briques ${k} (bricks_${k})`, group: 'fill' })),
          { value: 'studs', label: 'Tenons (studs)', group: 'fill' },
          { value: 'checker', label: 'Damier (checker)', group: 'fill' },
          { value: 'stripes', label: 'Rayures (stripes)', group: 'fill' },
          { value: 'hexagons', label: 'Nid d’abeilles (hexagons)', group: 'fill' },
        ],
        default: 'rosette',
      },
      {
        key: 'fit',
        label: 'Étendue',
        type: 'select',
        options: [
          { value: 'inside', label: 'Cercle inscrit' },
          { value: 'face', label: 'Toute la face (découpé)' },
        ],
        default: 'inside',
      },
      {
        key: 'mode',
        label: 'Mode',
        type: 'select',
        options: [
          { value: 'relief', label: 'Relief (+)' },
          { value: 'carve', label: 'Gravé / Creusé (−)' },
          { value: 'through', label: 'Percé de part en part' },
        ],
        default: 'relief',
      },
      { key: 'depth', label: 'Profondeur', type: 'range', min: 0.005, max: 0.15, step: 0.002, default: 0.03 },
      { key: 'scale', label: 'Échelle', type: 'range', min: 0.15, max: 2.0, step: 0.01, default: 0.72 },
      { key: 'radius', label: 'Rayon', type: 'range', min: 0.005, max: 0.5, step: 0.005, optional: true, default: 0.1, tip: 'engraveRadius' },
      { key: 'tile', label: 'Pavage', type: 'range', min: 0.05, max: 1, step: 0.01, optional: true, default: 0.25 },
      {
        key: 'symmetry',
        label: 'Symétrie',
        type: 'select',
        options: WALLPAPER_OPTIONS,
        default: 'p1',
      },
      {
        key: 'place',
        label: 'Emplacement',
        type: 'select',
        options: [
          { value: 'center', label: 'Au centre' },
          { value: 'corners', label: 'À chaque coin' },
          { value: 'sides', label: 'Le long des côtés' },
        ],
        default: 'center',
      },
      { key: 'count', label: 'Nombre', type: 'range', min: 1, max: 12, step: 1, optional: true, default: 1, tip: 'engraveCount' },
      ...MOTIF_SHIFT_FIELDS,
      { key: 'rotate', label: 'Rotation (°)', type: 'range', min: -180, max: 180, step: 1, default: 0 },
      { key: 'outset', label: 'Décalage (outset)', type: 'range', min: -0.1, max: 0.2, step: 0.005, default: 0 },
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#f59e0b' },
    ],
  },
  corners: {
    label: 'Sommets de face (corners)',
    badge: '⚪',
    defaults: () => ({
      type: 'corners',
      radius: 0.032,
      segments: 12,
      stretch: 1.0,
      outset: 0,
      color: undefined,
    }),
    fields: [
      { key: 'radius', label: 'Rayon', type: 'range', min: 0.006, max: 0.12, step: 0.002, default: 0.032 },
      { key: 'outset', label: 'Décalage (outset)', type: 'range', min: -0.1, max: 0.25, step: 0.005, default: 0 },
      { key: 'stretch', label: 'Allongement', type: 'range', min: 0.3, max: 2.5, step: 0.05, default: 1.0 },
      { key: 'segments', label: 'Finesse', type: 'range', min: 6, max: 24, step: 1, default: 12 },
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#fde047' },
    ],
  },
  scatter: {
    label: 'Semer (scatter)',
    badge: '🌲',
    defaults: () => ({
      type: 'scatter',
      form: 'sphere',
      count: 7,
      radius: 0.05,
      outset: 0,
      seed: 1,
      color: undefined,
    }),
    fields: [
      {
        key: 'form',
        label: 'Forme',
        type: 'select',
        options: [
          { value: 'sphere', label: 'Sphère (sphere)' },
          { value: 'cone', label: 'Cône (cone)' },
          { value: 'cylinder', label: 'Cylindre (cylinder)' },
          { value: 'dome', label: 'Dôme (dome)' },
        ],
        default: 'sphere',
      },
      { key: 'count', label: 'Nombre', type: 'range', min: 1, max: 40, step: 1, default: 7 },
      { key: 'radius', label: 'Rayon', type: 'range', min: 0.005, max: 0.3, step: 0.005, default: 0.05 },
      { key: 'height', label: 'Hauteur', type: 'range', min: 0.01, max: 1.0, step: 0.01, optional: true, default: 0.1 },
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#3e7d32' },
      { key: 'outset', label: 'Décalage (outset)', type: 'range', min: -0.2, max: 0.5, step: 0.005, default: 0, group: 'transform' },
      { key: 'seed', label: 'Tirage', type: 'range', min: 1, max: 99, step: 1, default: 1, group: 'transform' },
      { key: 'sides', label: 'Côtés', type: 'range', min: 3, max: 32, step: 1, optional: true, default: 8, group: 'transform' },
      { key: 'stretch', label: 'Allongement', type: 'range', min: 0.25, max: 3, step: 0.05, optional: true, default: 1, group: 'transform' },
      { key: 'scale', label: 'Échelle', type: 'range', min: 0.05, max: 3, step: 0.05, optional: true, default: 1, group: 'transform' },
    ],
  },
  begin: {
    label: 'Repartir de la face (begin)',
    badge: '↺',
    defaults: () => ({ type: 'begin', mode: 'subtract' }),
    fields: [
      {
        key: 'mode',
        label: 'Mode',
        type: 'select',
        options: [
          { value: 'subtract', label: 'Retrancher (−)' },
          { value: 'union', label: 'Ajouter (+)' },
        ],
        default: 'subtract',
        tip: 'beginMode',
      },
      {
        key: 'from',
        label: 'Retrancher à',
        type: 'select',
        options: [
          { value: 'self', label: 'Formes précédentes' },
          { value: 'all', label: 'Tout le modèle' },
        ],
        default: 'self',
      },
    ],
  },
  open: {
    label: 'Ouvrir / Supprimer (open)',
    badge: '✂️',
    defaults: () => ({ type: 'open' }),
    fields: [],
  },
};

const DIRECTION_FIELD = {
  key: 'direction',
  label: 'Direction',
  type: 'select',
  options: [
    { value: 'out', label: 'Vers l’extérieur' },
    { value: 'up', label: 'Vers le haut' },
    { value: 'down', label: 'Vers le bas' },
  ],
  default: 'out',
};
const EDGE_SHIFT_FIELDS = [
  { key: 'outset', label: 'Décalage', type: 'range', min: -0.1, max: 0.25, step: 0.005, default: 0 },
  DIRECTION_FIELD,
];

/** A vertex has no corners of its own to paint, nor a face whose axes scaleX and scaleY would follow. */
function withoutCorners(fields) {
  return fields.filter((f) => f !== CORNER_COLOR_FIELD && f.key !== 'scaleX' && f.key !== 'scaleY');
}

// On an edge or a vertex, what one wants to cut is usually something else: the faces around
const CUT_SCHEMA = {
  ...FACE_OP_SCHEMAS.begin,
  label: 'Ajouter ou retrancher (begin)',
  labelKey: 'beginShape',
  defaults: () => ({ type: 'begin', mode: 'subtract', from: 'all' }),
};

/** engrave(...) on the bar of an edge, or on the shapes of a vertex. */
function engraveSchema(defaults, extraFields) {
  const keep = (key) => FACE_OP_SCHEMAS.engrave.fields.find((f) => f.key === key);
  return {
    label: 'Graver ou percer (engrave)',
    badge: FACE_OP_SCHEMAS.engrave.badge,
    defaults: () => ({ type: 'engrave', motif: 'circle', mode: 'through', depth: 0.03, scale: 0.72, rotate: 0, outset: 0, ...defaults }),
    fields: [
      keep('motif'),
      { ...keep('mode'), default: 'through' },
      { key: 'radius', label: 'Rayon', type: 'range', min: 0.005, max: 0.2, step: 0.005, default: 0.03, tip: 'engraveRadius' },
      ...extraFields,
      keep('depth'),
      keep('x'),
      keep('y'),
      keep('rotate'),
      keep('color'),
    ],
  };
}

const JOINT_FIELD = {
  key: 'joint',
  label: 'Raccord',
  type: 'select',
  options: [
    { value: 'flat', label: 'Bouts droits' },
    { value: 'miter', label: 'En onglet (miter)' },
  ],
  default: 'flat',
};
const PRISM_JOINT_FIELD = {
  ...JOINT_FIELD,
  tip: 'prismJoint',
  options: [...JOINT_FIELD.options, { value: 'round', label: 'Bouts arrondis (round)' }],
};

export const EDGE_OP_SCHEMAS = {
  prism: {
    label: 'Barreau sculpté (prism)',
    badge: '🔩',
    defaults: () => ({
      type: 'prism',
      sides: 4,
      radius: 0.032,
      aspect: 1.0,
      star: undefined,
      flutes: undefined,
      round: 0,
      roundSize: 0.1,
      roll: 0,
      twist: 180,
      steps: 14,
      midScale: 0.7,
      arc: 0.04,
      extend: 0.01,
      color: '#f59e0b',
    }),
    fields: [
      { key: 'sides', label: 'Côtés', type: 'range', min: 3, max: 24, step: 1, default: 4 },
      { key: 'radius', label: 'Rayon', type: 'range', min: 0.005, max: 0.12, step: 0.002, default: 0.032 },
      { key: 'aspect', label: 'Aplatissement', type: 'range', min: 0.2, max: 2.5, step: 0.05, default: 1.0 },
      { key: 'star', label: 'Étoile / Cannelures', type: 'range', min: 0.25, max: 1.5, step: 0.05, optional: true, default: 0.65 },
      { key: 'round', label: 'Arrondi (finesse)', type: 'range', min: 0, max: 3, step: 1, default: 0 },
      { key: 'roundSize', label: 'Portée arrondi', type: 'range', min: 0.05, max: 1.0, step: 0.05, default: 0.1 },
      { key: 'roll', label: 'Rotation départ (°)', type: 'range', min: -180, max: 180, step: 5, default: 0 },
      { key: 'twist', label: 'Vrille (°)', type: 'range', min: -720, max: 720, step: 15, default: 0 },
      { key: 'steps', label: 'Étapes', type: 'range', min: 1, max: 40, step: 1, optional: true, default: 14 },
      { key: 'midScale', label: 'Profil milieu', type: 'range', min: 0.25, max: 2.2, step: 0.05, default: 1.0 },
      { key: 'arc', label: 'Courbure (arc)', type: 'range', min: -0.2, max: 0.25, step: 0.005, default: 0 },
      { key: 'extend', label: 'Dépassement', type: 'range', min: -0.05, max: 0.15, step: 0.005, default: 0 },
      PRISM_JOINT_FIELD,
      ...EDGE_SHIFT_FIELDS,
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#f59e0b' },
      STEP_COLOR_FIELD,
    ],
  },
  tube: {
    label: 'Tube rond (tube)',
    badge: '➖',
    defaults: () => ({
      type: 'tube',
      radius: 0.024,
      segments: 10,
      arc: 0,
      extend: 0,
      color: '#f59e0b',
    }),
    fields: [
      { key: 'radius', label: 'Rayon', type: 'range', min: 0.005, max: 0.12, step: 0.002, default: 0.024 },
      { key: 'segments', label: 'Segments', type: 'range', min: 4, max: 32, step: 1, default: 10 },
      { key: 'arc', label: 'Courbure (arc)', type: 'range', min: -0.2, max: 0.25, step: 0.005, default: 0 },
      { key: 'extend', label: 'Dépassement', type: 'range', min: -0.05, max: 0.15, step: 0.005, default: 0 },
      JOINT_FIELD,
      ...EDGE_SHIFT_FIELDS,
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#f59e0b' },
    ],
  },
  beads: {
    label: 'Enfilade de perles (beads)',
    badge: '📿',
    defaults: () => ({
      type: 'beads',
      count: 5,
      spacing: undefined,
      radius: 0.025,
      midScale: 1.35,
      stretch: 1.1,
      margin: 0.14,
      arc: 0,
      segments: 12,
      color: '#fbbf24',
    }),
    fields: [
      { key: 'count', label: 'Nombre fixe', type: 'range', min: 1, max: 20, step: 1, default: 5 },
      { key: 'spacing', label: 'Espacement (auto)', type: 'range', min: 0.015, max: 0.25, step: 0.005, optional: true, default: 0.055 },
      { key: 'radius', label: 'Rayon', type: 'range', min: 0.006, max: 0.1, step: 0.002, default: 0.025 },
      { key: 'midScale', label: 'Échelle milieu', type: 'range', min: 0.4, max: 2.2, step: 0.05, default: 1.0 },
      { key: 'stretch', label: 'Allongement', type: 'range', min: 0.4, max: 2.2, step: 0.05, default: 1.0 },
      { key: 'margin', label: 'Marge bouts', type: 'range', min: 0.0, max: 0.4, step: 0.02, default: 0.14 },
      { key: 'arc', label: 'Courbure (arc)', type: 'range', min: -0.2, max: 0.25, step: 0.005, default: 0 },
      { key: 'segments', label: 'Finesse', type: 'range', min: 6, max: 24, step: 1, default: 12 },
      ...EDGE_SHIFT_FIELDS,
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#fbbf24' },
    ],
  },
  rings: {
    label: 'Tores / Chaîne (rings)',
    badge: '⛓️',
    defaults: () => ({
      type: 'rings',
      count: 5,
      spacing: undefined,
      major: 0.032,
      minor: 0.01,
      align: 'chain',
      roll: 0,
      altRoll: 90,
      twist: 0,
      margin: 0.1,
      arc: 0,
      segments: 12,
      tubeSegments: 8,
      color: '#38bdf8',
    }),
    fields: [
      {
        key: 'align',
        label: 'Disposition',
        type: 'select',
        options: [
          { value: 'chain', label: 'Chaîne (maillons)' },
          { value: 'radial', label: 'Collerettes (radial)' },
          { value: 'flat', label: 'Ruban plat (flat)' },
        ],
        default: 'chain',
      },
      { key: 'count', label: 'Nombre fixe', type: 'range', min: 1, max: 20, step: 1, default: 5 },
      { key: 'spacing', label: 'Espacement (auto)', type: 'range', min: 0.015, max: 0.25, step: 0.005, optional: true, default: 0.055 },
      { key: 'major', label: 'Rayon tore', type: 'range', min: 0.008, max: 0.12, step: 0.002, default: 0.032 },
      { key: 'minor', label: 'Épaisseur', type: 'range', min: 0.003, max: 0.05, step: 0.001, default: 0.01 },
      { key: 'altRoll', label: 'Alternance (°)', type: 'range', min: 0, max: 180, step: 5, default: 90 },
      { key: 'roll', label: 'Rotation départ (°)', type: 'range', min: -180, max: 180, step: 5, default: 0 },
      { key: 'twist', label: 'Vrille (°)', type: 'range', min: -360, max: 360, step: 10, default: 0 },
      { key: 'margin', label: 'Marge bouts', type: 'range', min: 0.0, max: 0.4, step: 0.02, default: 0.1 },
      { key: 'arc', label: 'Courbure (arc)', type: 'range', min: -0.2, max: 0.25, step: 0.005, default: 0 },
      { key: 'segments', label: 'Segments tore', type: 'range', min: 6, max: 24, step: 1, default: 12 },
      { key: 'tubeSegments', label: 'Segments tube', type: 'range', min: 5, max: 16, step: 1, default: 8 },
      ...EDGE_SHIFT_FIELDS,
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#38bdf8' },
    ],
  },
  spikes: {
    label: 'Pointes / Stalactites (spikes)',
    badge: '🧊',
    defaults: () => ({
      type: 'spikes',
      count: 3,
      radius: 0.03,
      height: 0.2,
      vary: 0.5,
      sides: 6,
      margin: 0.14,
      outset: 0,
      direction: 'down',
      color: '#bfe3f5',
    }),
    fields: [
      DIRECTION_FIELD,
      { key: 'count', label: 'Nombre', type: 'range', min: 1, max: 12, step: 1, default: 3 },
      { key: 'height', label: 'Hauteur', type: 'range', min: 0.02, max: 0.8, step: 0.01, default: 0.2 },
      { key: 'radius', label: 'Rayon', type: 'range', min: 0.005, max: 0.12, step: 0.002, default: 0.03 },
      { key: 'vary', label: 'Irrégularité', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
      { key: 'sides', label: 'Côtés', type: 'range', min: 3, max: 24, step: 1, default: 6 },
      { key: 'margin', label: 'Marge bouts', type: 'range', min: 0.0, max: 0.4, step: 0.02, default: 0.14 },
      { key: 'outset', label: 'Décalage', type: 'range', min: -0.1, max: 0.25, step: 0.005, default: 0 },
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#bfe3f5' },
    ],
  },
  color: {
    label: 'Couleur',
    badge: '🎨',
    defaults: () => ({ type: 'color', value: '#f59e0b' }),
    fields: [{ key: 'value', label: 'Couleur', type: 'color', tip: 'color' }, ...COLOR_ADJUST_FIELDS],
  },
  material: MATERIAL_OP_SCHEMA,
  corners: {
    label: 'Sommets de face (corners)',
    badge: '⚪',
    defaults: () => ({
      type: 'corners',
      radius: 0.032,
      segments: 12,
      stretch: 1.0,
      outset: 0,
      color: undefined,
    }),
    fields: [
      { key: 'radius', label: 'Rayon', type: 'range', min: 0.006, max: 0.12, step: 0.002, default: 0.032 },
      { key: 'outset', label: 'Décalage (outset)', type: 'range', min: -0.1, max: 0.25, step: 0.005, default: 0 },
      { key: 'stretch', label: 'Allongement', type: 'range', min: 0.3, max: 2.5, step: 0.05, default: 1.0 },
      { key: 'segments', label: 'Finesse', type: 'range', min: 6, max: 24, step: 1, default: 12 },
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#fde047' },
    ],
  },
  engrave: engraveSchema({ radius: 0.015, count: 3, margin: 0.2 }, [
    { key: 'count', label: 'Nombre', type: 'range', min: 1, max: 20, step: 1, default: 3 },
    { key: 'margin', label: 'Marge bouts', type: 'range', min: 0.0, max: 0.4, step: 0.02, default: 0.2 },
    { key: 'around', label: 'Autour de l’arête (°)', type: 'range', min: -180, max: 180, step: 5, default: 0 },
  ]),
  begin: CUT_SCHEMA,
  open: {
    label: 'Masquer arêtes (none)',
    badge: '🚫',
    defaults: () => ({ type: 'open' }),
    fields: [],
  },
};

const VERTEX_TANGENT_PREFIX_FIELDS = [
  { key: 'radius', label: 'Rayon sommet', type: 'range', min: 0.02, max: 0.35, step: 0.005, default: 0.12 },
  { key: 'sides', label: 'Côtés (auto=degré)', type: 'range', min: 3, max: 24, step: 1, optional: true, default: 5 },
];

const VERTEX_STAR_FIELD = { key: 'star', label: 'Étoile / Cannelures', type: 'range', min: 0.15, max: 1.5, step: 0.05, optional: true, default: 0.65 };

export const VERTEX_OP_SCHEMAS = {
  sphere: {
    label: 'Sphère / Perle (sphere)',
    badge: '🟡',
    defaults: () => ({
      type: 'sphere',
      radius: 0.045,
      segments: 14,
      stretch: 1.0,
      outset: 0,
      color: '#fbbf24',
    }),
    fields: [
      { key: 'radius', label: 'Rayon', type: 'range', min: 0.008, max: 0.2, step: 0.002, default: 0.045 },
      { key: 'segments', label: 'Finesse', type: 'range', min: 6, max: 32, step: 1, default: 14 },
      { key: 'stretch', label: 'Allongement radial', type: 'range', min: 0.3, max: 2.5, step: 0.05, default: 1.0 },
      { key: 'outset', label: 'Décalage radial', type: 'range', min: -0.1, max: 0.25, step: 0.005, default: 0 },
      DIRECTION_FIELD,
      { key: 'color', label: 'Couleur', type: 'color', optional: true, default: '#fbbf24' },
    ],
  },
  frame: {
    label: 'Rosace / Cadre (frame)',
    badge: '🪟',
    defaults: () => ({
      ...FACE_OP_SCHEMAS.frame.defaults(),
      radius: 0.14,
      sides: undefined,
      thickness: 0.06,
      outset: 0.03,
      color: '#f59e0b',
    }),
    fields: [DIRECTION_FIELD, ...VERTEX_TANGENT_PREFIX_FIELDS, ...withoutCorners(FACE_OP_SCHEMAS.frame.fields)],
  },
  extrude: {
    label: 'Plot / Bouton (extrude)',
    badge: '⬆️',
    defaults: () => ({
      ...FACE_OP_SCHEMAS.extrude.defaults(),
      radius: 0.1,
      sides: undefined,
      height: 0.07,
      scale: 1.0,
      outset: 0,
      bevel: 0.012,
      color: '#38bdf8',
    }),
    fields: [DIRECTION_FIELD, ...VERTEX_TANGENT_PREFIX_FIELDS, VERTEX_STAR_FIELD, ...withoutCorners(FACE_OP_SCHEMAS.extrude.fields)],
  },
  pyramid: {
    label: 'Pointe / Clou (pyramid)',
    badge: '🔺',
    defaults: () => ({
      ...FACE_OP_SCHEMAS.pyramid.defaults(),
      radius: 0.09,
      sides: undefined,
      height: 0.16,
      outset: 0.01,
      color: '#fde047',
    }),
    fields: [DIRECTION_FIELD, ...VERTEX_TANGENT_PREFIX_FIELDS, ...withoutCorners(FACE_OP_SCHEMAS.pyramid.fields)],
  },
  twist: {
    label: 'Vrille (twist)',
    badge: '🌀',
    hiddenFromMenu: true,
    defaults: () => ({
      ...FACE_OP_SCHEMAS.twist.defaults(),
      radius: 0.1,
      sides: undefined,
      height: 0.14,
      scale: 0.65,
      color: '#a78bfa',
    }),
    fields: [DIRECTION_FIELD, ...VERTEX_TANGENT_PREFIX_FIELDS, VERTEX_STAR_FIELD, ...withoutCorners(FACE_OP_SCHEMAS.twist.fields)],
  },
  color: {
    label: 'Couleur',
    badge: '🎨',
    defaults: () => ({ type: 'color', value: '#fbbf24' }),
    fields: [{ key: 'value', label: 'Couleur', type: 'color', tip: 'color' }, ...COLOR_ADJUST_FIELDS],
  },
  material: MATERIAL_OP_SCHEMA,
  engrave: engraveSchema({ radius: 0.02 }, [DIRECTION_FIELD]),
  begin: CUT_SCHEMA,
  open: {
    label: 'Masquer sommets (none)',
    badge: '🚫',
    defaults: () => ({ type: 'open' }),
    fields: [],
  },
};

function fmtNum(v) {
  if (typeof v !== 'number' || Number.isNaN(v)) return '0';
  const rounded = Math.round(v * 10000) / 10000;
  return String(rounded);
}

function fmtVal(val) {
  if (isRandomExpr(val)) return formatRandomExpr(val, fmtNum);
  return typeof val === 'number' ? fmtNum(val) : String(val);
}

function formatArgs(pairs) {
  return pairs
    .filter(([, val]) => val !== undefined && val !== null && val !== '')
    .map(([k, val]) => `${k}: ${val?.expr === 'length' && val.value >= 0 && lengthRole('face', 'frame', k) === 'offset' ? '+' : ''}${fmtVal(val)}`)
    .join(', ');
}

function serializeMaterialOp(op) {
  const parts = [fmtVal(op.value)];
  const named = [];
  for (const def of PBR_PROP_DEFS) {
    if (op[def.key] !== undefined && op[def.key] !== null) {
      named.push([def.key, op[def.key]]);
    }
  }
  if (op.hidden) named.push(['hidden', 1]);
  if (named.length > 0) parts.push(formatArgs(named));
  return `material(${parts.join(', ')})`;
}

function pushStepColors(args, op) {
  if (op.stepColor) args.push(['stepColor', op.stepColor]);
  if (op.cornerColor) args.push(['cornerColor', op.cornerColor]);
}

function serializeShapeCall(op) {
  return `${op.name}(${op.hidden ? 'hidden: 1' : ''})`;
}

/** color(#hex), with its relative settings: color(#e8a33d, hue: 30), color(bright: -0.4). */
function serializeColorOp(op) {
  const args = op.value !== undefined ? [fmtVal(op.value)] : [];
  for (const k of COLOR_ADJUST_KEYS) if (op[k] !== undefined) args.push(`${k}: ${fmtVal(op[k])}`);
  if (op.hidden) args.push('hidden: 1');
  return `color(${args.join(', ')})`;
}

function serializeFaceOp(op) {
  const h = op.hidden ? [['hidden', 1]] : [];
  if (op.type === 'shape') return serializeShapeCall(op);
  if (op.type === 'color') return serializeColorOp(op);
  if (op.type === 'material') {
    return serializeMaterialOp(op);
  }
  if (op.type === 'open') return op.hidden ? `open(hidden: 1)` : `open()`;
  if (op.type === 'begin') {
    return `begin(${[op.mode === 'subtract' ? 'subtract' : '', op.mode === 'subtract' && op.from === 'all' ? 'from: all' : '', op.hidden ? 'hidden: 1' : ''].filter(Boolean).join(', ')})`;
  }
  if (op.type === 'inset') {
    const args = [['ratio', op.ratio]];
    if (op.outset) args.push(['outset', op.outset]);
    if (op.roll) args.push(['roll', op.roll]);
    if (op.color) args.push(['color', op.color]);
    args.push(...h);
    return `inset(${formatArgs(args)})`;
  }
  if (op.type === 'corners') {
    const args = [
      ['radius', op.radius],
      ['segments', op.segments],
    ];
    if (op.outset) args.push(['outset', op.outset]);
    if (op.stretch !== undefined && op.stretch !== 1) args.push(['stretch', op.stretch]);
    if (op.color) args.push(['color', op.color]);
    args.push(...h);
    return `corners(${formatArgs(args)})`;
  }
  if (op.type === 'pyramid') {
    const args = [];
    if (op.radius !== undefined) args.push(['radius', op.radius]);
    if (op.sides !== undefined) args.push(['sides', op.sides]);
    args.push(['height', op.height]);
    if (op.baseScale !== undefined && op.baseScale !== 1) args.push(['baseScale', op.baseScale]);
    if (op.outset) args.push(['outset', op.outset]);
    if (op.anchor && op.anchor !== 'out') args.push(['anchor', op.anchor]);
    if (op.roll) args.push(['roll', op.roll]);
    if (op.twist) args.push(['twist', op.twist]);
    // written when given: the engine uses it without a twist too (the rings of a rounded pyramid)
    if (op.steps !== undefined) args.push(['steps', op.steps]);
    if (op.round) {
      args.push(['round', op.round]);
      if (op.roundSize !== undefined && op.roundSize !== 0.1) args.push(['roundSize', op.roundSize]);
    }
    if (op.bevel) {
      args.push(['bevel', op.bevel]);
      if (op.bevelSteps !== undefined && op.bevelSteps !== 4) args.push(['bevelSteps', op.bevelSteps]);
    }
    if (op.color) args.push(['color', op.color]);
    pushStepColors(args, op);
    args.push(...h);
    if (args.length === 1 && args[0][0] === 'height' && !isRandomExpr(op.height)) return `pyramid(${fmtNum(op.height)})`;
    return `pyramid(${formatArgs(args)})`;
  }
  if (op.type === 'scatter') {
    const args = [];
    if (op.form && op.form !== 'sphere') args.push(['form', op.form]);
    args.push(['count', op.count], ['radius', op.radius]);
    for (const key of ['height', 'sides', 'stretch', 'scale']) if (op[key] !== undefined) args.push([key, op[key]]);
    if (op.outset) args.push(['outset', op.outset]);
    if (op.seed !== undefined && op.seed !== 1) args.push(['seed', op.seed]);
    if (op.color) args.push(['color', op.color]);
    args.push(...h);
    return `scatter(${formatArgs(args)})`;
  }
  if (op.type === 'dome') {
    const args = [['height', op.height]];
    const extra = (key, def) => {
      if (op[key] !== undefined && (isRandomExpr(op[key]) || op[key] !== def)) args.push([key, op[key]]);
    };
    extra('profile', 2);
    extra('overhang', 0);
    extra('circle', 0.5);
    extra('top', 0);
    extra('slope', 90);
    extra('steps', 12);
    if (op.color) args.push(['color', op.color]);
    pushStepColors(args, op);
    args.push(...h);
    if (args.length === 1 && !isRandomExpr(op.height)) return `dome(${fmtNum(op.height)})`;
    return `dome(${formatArgs(args)})`;
  }
  if (op.type === 'extrude' || op.type === 'twist') {
    const args = [];
    if (op.radius !== undefined) args.push(['radius', op.radius]);
    if (op.sides !== undefined) args.push(['sides', op.sides]);
    if (op.star !== undefined) args.push(['star', op.star]);
    args.push(['height', op.height], ['scale', op.scale]);
    if (op.scaleX !== undefined) args.push(['scaleX', op.scaleX]);
    if (op.scaleY !== undefined) args.push(['scaleY', op.scaleY]);
    if (op.baseScale !== undefined && op.baseScale !== 1) args.push(['baseScale', op.baseScale]);
    if (op.outset) args.push(['outset', op.outset]);
    if (op.anchor && op.anchor !== 'out') args.push(['anchor', op.anchor]);
    if (op.roll) args.push(['roll', op.roll]);
    if (op.twist) args.push(['twist', op.twist]);
    if (op.steps !== undefined && (op.steps !== 1 || op.stepColor)) args.push(['steps', op.steps]);
    if (isStepped(op)) args.push(['stepped', true]);
    if (op.round) {
      args.push(['round', op.round]);
      if (op.roundSize !== undefined && op.roundSize !== 0.1) args.push(['roundSize', op.roundSize]);
    }
    if (op.fillet) args.push(['fillet', op.fillet]);
    if (op.bevel) {
      args.push(['bevel', op.bevel]);
      if (op.bevelSteps !== undefined && op.bevelSteps !== 4) args.push(['bevelSteps', op.bevelSteps]);
    }
    if (op.color) args.push(['color', op.color]);
    if (op.sideColor) args.push(['sideColor', op.sideColor]);
    if (op.sideMaterial) args.push(['sideMaterial', op.sideMaterial]);
    pushStepColors(args, op);
    args.push(...h);
    return `${op.type}(${formatArgs(args)})`;
  }
  if (op.type === 'hollow') {
    const args = [
      ['ratio', op.ratio],
      ['depth', op.depth],
      ['scale', op.scale],
    ];
    if (op.outset) args.push(['outset', op.outset]);
    if (op.roll) args.push(['roll', op.roll]);
    if (op.twist) args.push(['twist', op.twist]);
    if (op.steps !== undefined && op.steps !== 1) args.push(['steps', op.steps]);
    if (op.bevel) args.push(['bevel', op.bevel]);
    if (op.color) args.push(['color', op.color]);
    if (op.innerColor) args.push(['innerColor', op.innerColor]);
    if (op.innerMaterial) args.push(['innerMaterial', op.innerMaterial]);
    args.push(...h);
    return `hollow(${formatArgs(args)})`;
  }
  if (op.type === 'frame') {
    const args = [];
    if (op.radius !== undefined) args.push(['radius', op.radius]);
    if (op.sides !== undefined) args.push(['sides', op.sides]);
    args.push(['thickness', op.thickness]);
    if (op.outset) args.push(['outset', op.outset]);
    if (op.anchor && op.anchor !== 'out') args.push(['anchor', op.anchor]);
    if (op.holeScale !== undefined) {
      args.push(['holeScale', op.holeScale]);
    } else {
      args.push(['ratio', op.ratio]);
    }
    if (op.scale !== undefined && op.scale !== 1) args.push(['scale', op.scale]);
    const effBaseScale = op.baseScale ?? op.backScale;
    if (effBaseScale !== undefined) args.push(['baseScale', effBaseScale]);
    if (op.roll) args.push(['roll', op.roll]);
    if (op.holeSides !== undefined) args.push(['holeSides', op.holeSides]);
    if (op.holeTwist) args.push(['holeTwist', op.holeTwist]);
    if (op.twist) args.push(['twist', op.twist]);
    if (op.steps !== undefined && (op.steps > 1 || isRandomExpr(op.steps) || op.twist || op.stepColor)) args.push(['steps', op.steps]);
    if (op.round) {
      args.push(['round', op.round]);
      if (op.roundSize !== undefined && op.roundSize !== 0.1) args.push(['roundSize', op.roundSize]);
    }
    if (op.bevel) {
      args.push(['bevel', op.bevel]);
      if (op.bevelSteps !== undefined && op.bevelSteps !== 6) args.push(['bevelSteps', op.bevelSteps]);
    }
    if (op.color) args.push(['color', op.color]);
    if (op.innerColor) args.push(['innerColor', op.innerColor]);
    if (op.innerMaterial) args.push(['innerMaterial', op.innerMaterial]);
    if (op.sideColor) args.push(['sideColor', op.sideColor]);
    if (op.sideMaterial) args.push(['sideMaterial', op.sideMaterial]);
    pushStepColors(args, op);
    args.push(...h);
    return `frame(${formatArgs(args)})`;
  }
  if (op.type === 'engrave') {
    const args = [
      ['motif', op.motif || 'rosette'],
      ['mode', op.mode || 'relief'],
      ['depth', op.depth ?? 0.03],
    ];
    if (op.scale !== undefined && op.scale !== (op.tile !== undefined ? 1 : 0.72)) args.push(['scale', op.scale]);
    if (op.tile !== undefined) args.push(['tile', op.tile]);
    if (op.symmetry && op.symmetry !== 'p1') args.push(['symmetry', op.symmetry]);
    if (op.fit === 'face') args.push(['fit', 'face']);
    if (op.radius !== undefined) args.push(['radius', op.radius]);
    if (op.place !== undefined && op.place !== 'center') args.push(['place', op.place]);
    for (const k of ['count', 'margin']) if (op[k] !== undefined) args.push([k, op[k]]);
    for (const k of ['around', 'x', 'y']) if (op[k]) args.push([k, op[k]]);
    if (op.rotate) args.push(['rotate', op.rotate]);
    if (op.outset) args.push(['outset', op.outset]);
    if (op.color) args.push(['color', op.color]);
    args.push(...h);
    return `engrave(${formatArgs(args)})`;
  }
  return '';
}

/** Add the parameters shared by several edge or vertex operations. */
function withShift(text, op, { outset = false } = {}) {
  const args = [];
  if (outset && op.outset) args.push(['outset', op.outset]);
  if (op.direction === 'up' || op.direction === 'down') args.push(['direction', op.direction]);
  return text && args.length ? text.replace(/\)$/, `, ${formatArgs(args)})`) : text;
}

function serializeEdgeOp(op) {
  return withShift(serializeEdgeOpArgs(op), op, { outset: op.type !== 'engrave' }); // engrave writes its own
}

function serializeVertexOp(op) {
  return withShift(serializeVertexOpArgs(op), op);
}

function serializeEdgeOpArgs(op) {
  const h = op.hidden ? [['hidden', 1]] : [];
  if (op.type === 'begin' || op.type === 'engrave') return serializeFaceOp(op);
  if (op.type === 'shape') return serializeShapeCall(op);
  if (op.type === 'color') return serializeColorOp(op);
  if (op.type === 'material') {
    return serializeMaterialOp(op);
  }
  if (op.type === 'open') return op.hidden ? `none(hidden: 1)` : `none()`;
  if (op.type === 'tube') {
    const args = [
      ['radius', op.radius],
      ['segments', op.segments],
    ];
    if (op.arc) args.push(['arc', op.arc]);
    if (op.extend) args.push(['extend', op.extend]);
    if (op.joint === 'miter') args.push(['joint', 'miter']);
    if (op.steps !== undefined) args.push(['steps', op.steps]);
    if (op.color) args.push(['color', op.color]);
    args.push(...h);
    return `tube(${formatArgs(args)})`;
  }
  if (op.type === 'prism') {
    const args = [
      ['sides', op.sides],
      ['radius', op.radius],
    ];
    if (op.aspect !== undefined && op.aspect !== 1) args.push(['aspect', op.aspect]);
    if (op.star !== undefined) args.push(['star', op.star]);
    if (op.flutes !== undefined) args.push(['flutes', op.flutes]);
    if (op.round) {
      args.push(['round', op.round]);
      if (op.roundSize !== undefined && op.roundSize !== 0.1) args.push(['roundSize', op.roundSize]);
    }
    if (op.roll) args.push(['roll', op.roll]);
    if (op.twist) args.push(['twist', op.twist]);
    if (op.steps !== undefined) args.push(['steps', op.steps]);
    if (op.midScale !== undefined && op.midScale !== 1) args.push(['midScale', op.midScale]);
    if (op.arc) args.push(['arc', op.arc]);
    if (op.extend) args.push(['extend', op.extend]);
    if (op.joint && op.joint !== 'flat') args.push(['joint', op.joint]);
    if (op.color) args.push(['color', op.color]);
    pushStepColors(args, op);
    args.push(...h);
    return `prism(${formatArgs(args)})`;
  }
  if (op.type === 'spikes') {
    const args = [
      ['count', op.count],
      ['radius', op.radius],
      ['height', op.height],
    ];
    if (op.vary !== undefined && op.vary !== 0.5) args.push(['vary', op.vary]);
    if (op.sides !== undefined && op.sides !== 6) args.push(['sides', op.sides]);
    if (op.margin !== undefined && op.margin !== 0.14) args.push(['margin', op.margin]);
    if (op.color) args.push(['color', op.color]);
    args.push(...h);
    return `spikes(${formatArgs(args)})`;
  }
  if (op.type === 'beads') {
    const args = [];
    if (op.spacing !== undefined) args.push(['spacing', op.spacing]);
    else args.push(['count', op.count]);
    args.push(['radius', op.radius]);
    if (op.midScale !== undefined && op.midScale !== 1) args.push(['midScale', op.midScale]);
    if (op.stretch !== undefined && op.stretch !== 1) args.push(['stretch', op.stretch]);
    if (op.margin !== undefined && op.margin !== 0.14) args.push(['margin', op.margin]);
    if (op.arc) args.push(['arc', op.arc]);
    if (op.segments !== undefined) args.push(['segments', op.segments]);
    if (op.color) args.push(['color', op.color]);
    args.push(...h);
    return `beads(${formatArgs(args)})`;
  }
  if (op.type === 'rings') {
    const args = [];
    if (op.spacing !== undefined) args.push(['spacing', op.spacing]);
    else args.push(['count', op.count]);
    args.push(['major', op.major], ['minor', op.minor], ['align', op.align || 'radial']);
    if (op.roll) args.push(['roll', op.roll]);
    if (op.altRoll) args.push(['altRoll', op.altRoll]);
    if (op.twist) args.push(['twist', op.twist]);
    if (op.margin !== undefined) args.push(['margin', op.margin]);
    if (op.arc) args.push(['arc', op.arc]);
    if (op.segments !== undefined) args.push(['segments', op.segments]);
    if (op.tubeSegments !== undefined) args.push(['tubeSegments', op.tubeSegments]);
    if (op.color) args.push(['color', op.color]);
    args.push(...h);
    return `rings(${formatArgs(args)})`;
  }
  return '';
}

function serializeVertexOpArgs(op) {
  const h = op.hidden ? [['hidden', 1]] : [];
  if (op.type === 'sphere') {
    const args = [
      ['radius', op.radius],
      ['segments', op.segments],
    ];
    if (op.stretch !== undefined && op.stretch !== 1) args.push(['stretch', op.stretch]);
    if (op.outset) args.push(['outset', op.outset]);
    if (op.color) args.push(['color', op.color]);
    args.push(...h);
    return `sphere(${formatArgs(args)})`;
  }
  if (op.type === 'open') return op.hidden ? `none(hidden: 1)` : `none()`;
  return serializeFaceOp(op);
}

export function formatEdgeSelector(rule) {
  const parts = [];
  if (rule.scope === 'all') parts.push('all');
  if (rule.faceSides) {
    parts.push(`${rule.faceSides[0]}, ${rule.faceSides[1]}`);
  }
  if (rule.lengthClass !== null && rule.lengthClass !== undefined) {
    parts.push(`len: ${rule.lengthClass}`);
  }
  if (rule.zone) parts.push(formatZone(rule));
  parts.push(...formatWeight(rule));
  return parts.length > 0 ? `edges(${parts.join(', ')})` : 'edges';
}

export function formatVertexSelector(rule) {
  const parts = [];
  if (rule.scope === 'all') parts.push('all');
  if (rule.faceSides?.length) parts.push(...rule.faceSides);
  else if (rule.degree !== null && rule.degree !== undefined) parts.push(rule.degree);
  if (rule.zone) parts.push(formatZone(rule));
  parts.push(...formatWeight(rule));
  return parts.length > 0 ? `vertices(${parts.join(', ')})` : 'vertices';
}

/** socle, socle(square), socle(5, size: 1.2, height: 0.1) */
export function formatSocle(socle) {
  if (!socle) return '';
  const args = [
    ...(socle.outline === 'round' ? [] : [socle.outline]),
    ...['size', 'height'].filter((k) => socle[k] !== undefined).map((k) => `${k}: ${fmtNum(socle[k])}`),
  ];
  return args.length ? `socle(${args.join(', ')})` : 'socle';
}

function formatTable(table) {
  if (!table) return '';
  const args = [
    ...(table.shape ? [table.shape] : []),
    ...['edge', 'turn'].filter((k) => table[k] !== undefined).map((k) => `${k}: ${fmtNum(table[k])}`),
  ];
  return args.length ? `table(${args.join(', ')})` : 'table';
}

/** The camera(…) of a program, its format included (square, the usual one, is not written); '' when it says nothing. */
export function formatCamera(program) {
  const cam = program.camera || {};
  // a number, or an expression of t as it was written
  const fmtTimed = (v) => (typeof v === 'number' ? fmtNum(v) : v.src);
  const args = [];
  if (cam.target === 'auto') args.push('target: auto');
  else if (Array.isArray(cam.target)) args.push(`target: [${cam.target.map(fmtTimed).join(', ')}]`);
  if (Array.isArray(cam.position)) args.push(`position: [${cam.position.map(fmtTimed).join(', ')}]`);
  for (const key of ['azimuth', 'elevation', 'distance', 'roll', 'focal']) {
    if (cam[key] !== undefined) args.push(`${key}: ${fmtTimed(cam[key])}`);
  }
  const format = program.film?.format;
  if (format && format !== 'square') args.push(`format: ${format}`);
  return args.length ? `camera(${args.join(', ')})` : '';
}

const LAMP_KEYS = ['azimuth', 'elevation', 'distance', 'position', 'intensity', 'temperature', 'color', 'size'];

/**
 * The studio of `program` as the code writes it (studio.js): studio(preset) { light(…) ambient(…) reflections(…)
 * background(…) box(…) place(…) }, its lines indented; [] when it has none. The old LIGHT:: and BACKGROUND:: lines come out so.
 */
export function formatStudio(program) {
  const fmt = (v) => (typeof v === 'number' ? fmtNum(v) : Array.isArray(v) ? `[${v.map(fmt).join(', ')}]` : v?.src ?? String(v));
  const named = (obj, keys) => keys.filter((k) => obj[k] !== undefined).map((k) => `${k}: ${fmt(obj[k])}`);
  const studio = program.studio || {};
  const inside = [];
  for (const role of ['key', 'fill', 'rim']) {
    const lamp = program.lights?.[role];
    // a lamp with nothing written (the designer leaves one so) says nothing
    if (!lamp || !Object.keys(lamp).length) continue;
    if (lamp.off) inside.push(`light(${role}, off)`);
    // a colour animated over a temperature replaces it, as a position the angles
    else inside.push(`light(${[role, ...named(lamp, LAMP_KEYS.filter((k) => !(k === 'temperature' && lamp.color !== undefined) && !(lamp.position && (k === 'azimuth' || k === 'elevation' || k === 'distance'))))].join(', ')})`);
  }
  if (studio.ambient && Object.keys(studio.ambient).length) inside.push(`ambient(${named(studio.ambient, ['sky', 'ground', 'intensity']).join(', ')})`);
  if (studio.reflections !== undefined) inside.push(`reflections(${fmt(studio.reflections)})`);
  if (studio.background !== undefined) inside.push(`background(${fmt(studio.background)})`);
  if (studio.box) inside.push(`box(${named(studio.box, ['color', 'material', 'size', 'height', 'curve', 'turn', 'walls', 'hidden']).join(', ')})`);
  const bg = program.background || {};
  if (bg.place) inside.push(`place(${[bg.place, ...named(bg, ['turn', 'light', 'blur'])].join(', ')})`);
  if (!program.studio && !inside.length) return [];
  const preset = studio.preset && studio.preset !== 'classic' ? `(${studio.preset})` : '';
  if (!inside.length) return [`studio${preset || '(classic)'}`];
  return [`studio${preset} {`, ...inside.map((line) => `  ${line}`), '}'];
}

/**
 * The code with the camera of `program` (formatCamera) in place of the one it has: its camera(…), or its old CAMERA::
 * and FILM::format lines, at the place of the first; else after the last directive. The rest is left as it is.
 */
export function writeCameraInCode(code, program) {
  const line = formatCamera(program);
  const lines = code.split('\n');
  let at = -1;
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];
    if (/^\s*(?:CAMERA::\w+|FILM::format)\s*=/i.test(text)) {
      if (at < 0) at = out.length;
      continue;
    }
    const start = text.search(/^\s*camera\s*\(/i) === 0 ? text.indexOf('(') : -1;
    if (start >= 0) {
      // to its closing parenthesis, which may be on a later line
      let depth = 0;
      let j = i;
      let k = start;
      for (; j < lines.length; j++, k = 0) {
        for (; k < lines[j].length; k++) {
          if (lines[j][k] === '(') depth++;
          else if (lines[j][k] === ')' && --depth === 0) break;
        }
        if (depth === 0) break;
      }
      if (at < 0) at = out.length;
      const rest = j < lines.length ? lines[j].slice(k + 1) : '';
      if (rest.trim()) out.push(rest.trim());
      i = j;
      continue;
    }
    out.push(text);
  }
  if (line) {
    if (at < 0) at = out.findLastIndex((l) => /^\s*[a-z_]+::\w+\s*=/i.test(l)) + 1;
    out.splice(at, 0, line);
  }
  return out.join('\n');
}

export function serializeProgramToDSL(program) {
  const lines = [];
  lines.push(`POLYHEDRA::base = ${program.base}`);
  if (program.dual) lines.push('POLYHEDRA::dual = true');
  if (program.morph) {
    const { to, amount, mode } = program.morph;
    lines.push(`POLYHEDRA::morph = ${[to, amount.src ?? amount, ...(mode ? [`mode: ${mode}`] : [])].join(', ')}`);
  }
  if (program.unfold) lines.push(`POLYHEDRA::unfold = ${program.unfold.amount.src ?? program.unfold.amount}`);
  if (program.stand) lines.push(`POLYHEDRA::stand = ${program.stand}`);
  if (Array.isArray(program.scale)) lines.push(`POLYHEDRA::scale = ${program.scale.map((k) => k.src ?? k).join(', ')}`);
  if (program.seed !== null && program.seed !== undefined && program.seed !== '') {
    lines.push(`POLYHEDRA::seed = ${program.seed}`);
  }
  for (const [palName, colors] of Object.entries(program.palettes || {})) {
    if (Array.isArray(colors) && colors.length > 0) {
      // its settings after its colours: PALETTE::x = #a, #b, hue: 30
      const adjust = program.paletteAdjust?.[palName] || {};
      const settings = COLOR_ADJUST_KEYS.filter((k) => adjust[k] !== undefined).map((k) => `${k}: ${fmtVal(adjust[k])}`);
      lines.push(`PALETTE::${palName} = ${[...colors, ...settings].join(', ')}`);
    }
  }
  for (const [matName, def] of Object.entries(program.materials || {})) {
    if (!def || typeof def !== 'object') continue;
    const pairs = Object.entries(def).filter(([, v]) => v !== undefined && v !== null);
    if (pairs.length > 0) {
      lines.push(`MATERIAL::${matName} = ${formatArgs(pairs)}`);
    }
  }
  if (program.hideBody) lines.push('VIEW::hide_body = true');
  if (program.hideEdges) lines.push('VIEW::hide_edges = true');
  if (program.hideVertices) lines.push('VIEW::hide_vertices = true');

  const stlSize = program.stl?.size;
  if (typeof stlSize === 'number' && stlSize > 0) {
    lines.push(`STL::size = ${stlSize}`);
  }

  const blenderSmooth = Boolean(program.blender?.smooth ?? program.smooth);
  if (blenderSmooth) {
    lines.push('BLENDER::smooth = true');
  }
  if (typeof program.blender?.samples === 'number' && program.blender.samples >= 1) {
    lines.push(`BLENDER::samples = ${Math.round(program.blender.samples)}`);
  }
  if (program.photo?.samples) lines.push(`PHOTO::samples = ${program.photo.samples}`);
  if (program.film?.size) lines.push(`FILM::size = ${program.film.size}`);
  if (program.film?.samples) lines.push(`FILM::samples = ${program.film.samples}`);

  // a number, or an expression of t as it was written
  const fmtTimed = (v) => (typeof v === 'number' ? fmtNum(v) : v.src);
  const camLine = formatCamera(program);
  if (camLine) lines.push(camLine);

  const anim = program.anim || {};
  if (anim.frames !== undefined) lines.push(`ANIM::frames = ${anim.frames}`);
  if (anim.fps !== undefined) lines.push(`ANIM::fps = ${fmtNum(anim.fps)}`);
  if (anim.turn !== undefined) lines.push(`ANIM::turn = ${fmtTimed(anim.turn)}`);
  if (anim.hue !== undefined) lines.push(`ANIM::hue = ${fmtTimed(anim.hue)}`);
  if (anim.loop !== undefined) lines.push(`ANIM::loop = ${anim.loop}`);

  const studioLines = formatStudio(program);
  if (studioLines.length) lines.push(...studioLines);

  for (const shape of program.shapes || []) {
    lines.push('');
    lines.push(`shape ${shape.name}${shape.weight === undefined ? '' : `(${formatWeight(shape)})`} {`);
    if (shape.hidden) lines.push('  hide()');
    for (const op of shape.ops || []) {
      const s = isEdgeOp(op) ? serializeEdgeOp(op) : serializeVertexOp(op);
      if (s) lines.push(`  ${s}`);
    }
    lines.push('}');
  }

  for (const fr of program.faceRules || []) {
    lines.push('');
    lines.push(`${formatFaceSelector(fr)} {`);
    if (fr.hidden) lines.push('  hide()');
    for (const op of fr.ops || []) {
      const s = serializeFaceOp(op);
      if (s) lines.push(`  ${s}`);
    }
    lines.push('}');
  }

  for (const er of program.edgeRules || []) {
    lines.push('');
    lines.push(`${formatEdgeSelector(er)} {`);
    if (er.hidden) lines.push('  hide()');
    for (const op of er.ops || []) {
      const s = serializeEdgeOp(op);
      if (s) lines.push(`  ${s}`);
    }
    lines.push('}');
  }

  for (const vr of program.vertexRules || []) {
    lines.push('');
    lines.push(`${formatVertexSelector(vr)} {`);
    if (vr.hidden) lines.push('  hide()');
    for (const op of vr.ops || []) {
      const s = serializeVertexOp(op);
      if (s) lines.push(`  ${s}`);
    }
    lines.push('}');
  }

  for (const [head, block] of [[formatSocle(program.socle), program.socle], [formatTable(program.table), program.table]]) {
    if (!block) continue;
    lines.push('', `${head} {`);
    if (block.hidden) lines.push('  hide()');
    for (const op of block.ops) lines.push(`  ${serializeFaceOp(op)}`);
    lines.push('}');
  }

  return lines.join('\n') + '\n';
}
