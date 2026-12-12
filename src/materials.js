/**
 * PBR Material presets & Three.js MeshPhysicalMaterial builder.
 * Shared across the Three.js live viewport, GLB export (glTF 2.0 PBR extensions),
 * and the hedra CLI / Blender Cycles pipeline.
 */

import * as THREE from 'three';
import { addSurfaceTextures } from './surfaceTextures.js';

export const MATERIAL_PRESETS = {
  default: {
    label: 'Défaut (studio)',
    metalness: 0.12,
    roughness: 0.38,
    clearcoat: 0,
    clearcoatRoughness: 0.1,
    transmission: 0,
    ior: 1.5,
    emissive: 0,
  },
  matte: {
    label: 'Plastique mat (matte)',
    metalness: 0.0,
    roughness: 0.86,
    clearcoat: 0,
    clearcoatRoughness: 0.1,
    transmission: 0,
    ior: 1.46,
    emissive: 0,
  },
  satin: {
    label: 'Satiné (satin)',
    metalness: 0.05,
    roughness: 0.44,
    clearcoat: 0.15,
    clearcoatRoughness: 0.25,
    transmission: 0,
    ior: 1.48,
    emissive: 0,
  },
  ceramic: {
    label: 'Céramique / Vernis (ceramic)',
    metalness: 0.0,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transmission: 0,
    ior: 1.52,
    emissive: 0,
  },
  metal: {
    label: 'Métal brillant (metal)',
    metalness: 0.96,
    roughness: 0.12,
    clearcoat: 0,
    clearcoatRoughness: 0.1,
    transmission: 0,
    ior: 1.5,
    emissive: 0,
  },
  brushed: {
    label: 'Métal brossé (brushed)',
    metalness: 0.90,
    roughness: 0.32,
    clearcoat: 0,
    clearcoatRoughness: 0.1,
    transmission: 0,
    ior: 1.5,
    emissive: 0,
  },
  yellow_gold: {
    label: 'Or jaune (yellow_gold)',
    color: '#ffd166',
    metalness: 1.0,
    roughness: 0.05,
    clearcoat: 0.25,
    clearcoatRoughness: 0.03,
    transmission: 0,
    ior: 1.5,
    emissive: 0,
  },
  white_gold: {
    label: 'Or blanc (white_gold)',
    color: '#ebe6dc',
    metalness: 1.0,
    roughness: 0.05,
    clearcoat: 0.25,
    clearcoatRoughness: 0.03,
    transmission: 0,
    ior: 1.5,
    emissive: 0,
  },
  rose_gold: {
    label: 'Or rose (rose_gold)',
    color: '#f2b59f',
    metalness: 1.0,
    roughness: 0.05,
    clearcoat: 0.25,
    clearcoatRoughness: 0.03,
    transmission: 0,
    ior: 1.5,
    emissive: 0,
  },
  rhodium: {
    label: 'Rhodium (rhodium)',
    color: '#e6ebf0',
    metalness: 1.0,
    roughness: 0.03,
    clearcoat: 0.35,
    clearcoatRoughness: 0.02,
    transmission: 0,
    ior: 1.5,
    emissive: 0,
  },
  glass: {
    label: 'Verre / Cristal (glass)',
    metalness: 0.0,
    roughness: 0.05,
    clearcoat: 0.2,
    clearcoatRoughness: 0.05,
    transmission: 0.92,
    ior: 1.52,
    emissive: 0,
  },
  frosted: {
    label: 'Verre dépoli (frosted)',
    metalness: 0.0,
    roughness: 0.32,
    clearcoat: 0,
    clearcoatRoughness: 0.1,
    transmission: 0.80,
    ior: 1.48,
    emissive: 0,
  },
  emissive: {
    label: 'Néon / Lumineux (emissive)',
    metalness: 0.0,
    roughness: 0.35,
    clearcoat: 0,
    clearcoatRoughness: 0.1,
    transmission: 0,
    ior: 1.5,
    emissive: 2.2,
  },
};

export const MATERIAL_ALIASES = {
  plastic: 'matte',
  mat: 'matte',
  glossy: 'ceramic',
  laque: 'ceramic',
  chrome: 'metal',
  metallic: 'metal',
  gold: 'yellow_gold',
  or: 'yellow_gold',
  or_jaune: 'yellow_gold',
  yellowgold: 'yellow_gold',
  or_blanc: 'white_gold',
  whitegold: 'white_gold',
  or_rose: 'rose_gold',
  rosegold: 'rose_gold',
  pink_gold: 'rose_gold',
  neon: 'emissive',
  glow: 'emissive',
};

export const PBR_PROP_DEFS = [
  { key: 'metalness', short: 'm', label: 'Métallique', min: 0, max: 1, step: 0.01, default: 0.12 },
  { key: 'roughness', short: 'r', label: 'Rugosité', min: 0.01, max: 1, step: 0.01, default: 0.38 },
  { key: 'clearcoat', short: 'c', label: 'Vernis (clearcoat)', min: 0, max: 1, step: 0.01, default: 0 },
  { key: 'clearcoatRoughness', short: 'cr', label: 'Rugosité vernis', min: 0.01, max: 1, step: 0.01, default: 0.1 },
  { key: 'transmission', short: 't', label: 'Transparence', min: 0, max: 1, step: 0.01, default: 0 },
  { key: 'ior', short: 'ior', label: 'Réfraction (IOR)', min: 1.0, max: 2.5, step: 0.01, default: 1.5 },
  { key: 'emissive', short: 'e', label: 'Émission', min: 0, max: 10, dslMax: 20, step: 0.05, default: 0 },
  // surface textures (surfaceTextures.js)
  { key: 'grain', short: 'g', label: 'Grain', min: 0, max: 1, step: 0.05, default: 0 },
  { key: 'chips', short: 'ch', label: 'Éclats', min: 0, max: 1, step: 0.02, default: 0 },
  { key: 'rust', short: 'ru', label: 'Rouille', min: 0, max: 1, step: 0.05, default: 0.3 },
  { key: 'wood', short: 'w', label: 'Bois', min: 0, max: 1, step: 0.05, default: 0 },
  { key: 'figure', short: 'fi', label: 'Flammé', min: 0, max: 1, step: 0.05, default: 0.4 },
  { key: 'knots', short: 'k', label: 'Nœuds', min: 0, max: 1, step: 0.1, default: 0 },
  { key: 'aged', short: 'ag', label: 'Vieilli', min: 0, max: 1, step: 0.05, default: 0 },
  { key: 'marble', short: 'ma', label: 'Marbre (veines)', min: 0, max: 1, step: 0.05, default: 0 },
  { key: 'granite', short: 'gr', label: 'Granit (cristaux)', min: 0, max: 1, step: 0.05, default: 0 },
  { key: 'weave', short: 'wv', label: 'Tissage (toile)', min: 0, max: 1, step: 0.05, default: 0 },
  { key: 'twill', short: 'tw', label: 'Sergé (jean)', min: 0, max: 1, step: 0.05, default: 0 },
  { key: 'sheen', short: 'sh', label: 'Lustre (tissu)', min: 0, max: 1, step: 0.05, default: 0 },
  { key: 'paper', short: 'pa', label: 'Papier (fibres)', min: 0, max: 1, step: 0.05, default: 0 },
  { key: 'textureAngle', short: 'ta', label: 'Sens du fil (°)', min: 0, max: 180, step: 5, default: 0 },
  { key: 'textureScale', short: 'ts', label: 'Taille texture', min: 0.2, max: 5, step: 0.05, default: 1 },
];

const SHORT_TO_PBR = Object.fromEntries(PBR_PROP_DEFS.map((d) => [d.short, d]));

export const MATERIAL_OPTIONS = Object.entries(MATERIAL_PRESETS).map(([value, def]) => ({
  value,
  label: def.label,
}));

/**
 * Encode optional inline PBR overrides into a deterministic material key string,
 * e.g. "emissive~e=2.35~r=0.2". Returns baseMat unchanged when no overrides are present.
 * Values are quantized to 2 decimals so continuous rand() values deduplicate cleanly in GLB/Three.js.
 */
export function encodeInlineMaterial(baseMat, overrides = null) {
  const base = String(baseMat || 'default').trim() || 'default';
  if (!overrides || typeof overrides !== 'object') return base;
  const parts = [];
  for (const def of PBR_PROP_DEFS) {
    const raw = overrides[def.key];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
    const hi = def.dslMax ?? def.max;
    const clamped = Math.max(def.min, Math.min(hi, raw));
    const q = Math.round(clamped * 100) / 100;
    parts.push(`${def.short}=${q}`);
  }
  return parts.length > 0 ? `${base}~${parts.join('~')}` : base;
}

/**
 * Parse inline PBR overrides from a material key string (after stripping structural suffixes).
 */
export function parseInlineMaterialKey(matName) {
  const raw = String(matName || '').trim();
  const stripped = raw.replace(
    /_(cap|side|inner|bevel|frame|top|bottom|wall|engrave|corners|hollow|extrude|pyramid)$/i,
    ''
  );
  const tildeIdx = stripped.indexOf('~');
  if (tildeIdx < 0) return { baseName: stripped, overrides: null };
  const baseName = stripped.slice(0, tildeIdx).trim() || 'default';
  const overrides = {};
  let hasAny = false;
  for (const seg of stripped.slice(tildeIdx + 1).split('~')) {
    const eqIdx = seg.indexOf('=');
    if (eqIdx <= 0) continue;
    const shortKey = seg.slice(0, eqIdx).trim();
    const def = SHORT_TO_PBR[shortKey];
    if (!def) continue;
    const num = Number(seg.slice(eqIdx + 1));
    if (!Number.isFinite(num)) continue;
    const hi = def.dslMax ?? def.max;
    overrides[def.key] = Math.max(def.min, Math.min(hi, num));
    hasAny = true;
  }
  return { baseName, overrides: hasAny ? overrides : null };
}

/**
 * Resolve a material name (preset, alias, user-defined MATERIAL::<name>, or inline PBR key) into PBR numbers.
 */
export function resolveMaterialProps(matName, customMaterials = null, fallback = null) {
  const raw = String(matName || '').trim();
  const { baseName, overrides } = parseInlineMaterialKey(raw);
  const key = baseName.toLowerCase();
  let resolved = null;
  if (customMaterials) {
    if (customMaterials[raw]) resolved = { ...MATERIAL_PRESETS.default, ...customMaterials[raw] };
    else if (customMaterials[baseName]) resolved = { ...MATERIAL_PRESETS.default, ...customMaterials[baseName] };
    else {
      const matchKey = Object.keys(customMaterials).find((k) => k.toLowerCase() === key);
      if (matchKey) resolved = { ...MATERIAL_PRESETS.default, ...customMaterials[matchKey] };
    }
  }
  if (!resolved) {
    const canonical = MATERIAL_ALIASES[key] || key;
    if (MATERIAL_PRESETS[canonical]) {
      resolved = { ...MATERIAL_PRESETS[canonical] };
    } else {
      resolved = { ...MATERIAL_PRESETS.default, ...(fallback || {}) };
    }
  }
  return overrides ? { ...resolved, ...overrides } : resolved;
}

/**
 * Create a Three.js MeshPhysicalMaterial / MeshStandardMaterial from color + Hedra material name.
 * GLTFExporter natively writes metalness, roughness, clearcoat, transmission, ior, and emissive
 * into glTF 2.0 PBR + KHR_materials_* extensions (imported directly into Blender Principled BSDF).
 */
export function createThreeMaterial(
  colorHex,
  matName,
  { customMaterials = null, flatShading = true, side = THREE.FrontSide, fallback = null } = {}
) {
  const props = resolveMaterialProps(matName, customMaterials, fallback);
  const col = new THREE.Color(props.color || colorHex || '#cbd5e1');
  const needsPhysical = props.clearcoat > 0 || props.transmission > 0 || props.sheen > 0;

  const opts = {
    color: col,
    metalness: props.metalness,
    roughness: props.roughness,
    flatShading,
    side,
  };

  if (props.emissive > 0) {
    opts.emissive = col.clone();
    opts.emissiveIntensity = props.emissive;
  }

  let mat;
  if (needsPhysical) {
    opts.clearcoat = props.clearcoat;
    opts.clearcoatRoughness = props.clearcoatRoughness ?? 0.1;
    opts.transmission = props.transmission;
    opts.ior = props.ior ?? 1.5;
    if (props.transmission > 0) {
      opts.thickness = 0.25;
      opts.transparent = true;
    }
    if (props.sheen > 0) {
      // the soft light that fibres scatter at grazing angles: velvet, satin
      opts.sheen = props.sheen;
      opts.sheenColor = col.clone();
      opts.sheenRoughness = 0.5;
    }
    mat = new THREE.MeshPhysicalMaterial(opts);
  } else {
    mat = new THREE.MeshStandardMaterial(opts);
  }

  const safeMat = String(matName || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeCol = col.getHexString();
  mat.name = `${safeMat}_${safeCol}`;
  // the metal part of the finish, kept apart: surface textures move it into a map (and set metalness to 1)
  mat.userData.metal = props.metalness || 0;
  addSurfaceTextures(mat, props);
  return mat;
}

/** Does every face of the model let light through? Its far side, or other glass, is then seen through it. */
export function isStackedGlass(meshData, customMaterials = null) {
  const lists = [meshData, ...(meshData.solids || []), ...(meshData.edgeSolids || []), ...(meshData.vertexSolids || [])];
  const names = new Set(lists.flatMap((l) => (l.faces || []).map((f) => f.material)));
  return names.size > 0 && [...names].every((m) => resolveMaterialProps(m, customMaterials).transmission > 0);
}

/**
 * Glass seen through other glass: three.js leaves it out of what real glass lets through, and only the dark background
 * would remain. A lit, tinted veil shows every layer instead, both sides of it, denser where it is seen at a slant.
 */
export function createVeilMaterial(glass) {
  const veil = glass.clone();
  veil.transmission = 0;
  veil.transparent = true;
  veil.depthWrite = false;
  veil.side = THREE.DoubleSide;
  // the light goes through several layers: deeper colours
  veil.color.setRGB(veil.color.r ** VEIL_DEPTH, veil.color.g ** VEIL_DEPTH, veil.color.b ** VEIL_DEPTH);
  veil.roughness = Math.min(veil.roughness, 0.15);
  veil.envMapIntensity = 1;
  veil.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float slant = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
      diffuseColor.a *= mix(${VEIL_OPACITY.toFixed(2)}, 0.8, slant * slant * slant);
      #include <opaque_fragment>`);
  };
  glassOfVeil.set(veil, glass);
  return veil;
}

/** The glass that a veil stands for, or undefined. */
export const realGlass = (material) => glassOfVeil.get(material);

const glassOfVeil = new WeakMap();
const VEIL_OPACITY = 0.3;
const VEIL_DEPTH = 2.2;
