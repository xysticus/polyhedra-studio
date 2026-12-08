/**
 * PBR Material presets & Three.js MeshPhysicalMaterial builder.
 * Shared across the Three.js live viewport, GLB export (glTF 2.0 PBR extensions),
 * and the hedra CLI / Blender Cycles pipeline.
 */

import * as THREE from 'three';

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
  gold: 'metal',
  metallic: 'metal',
  neon: 'emissive',
  glow: 'emissive',
};

export const MATERIAL_OPTIONS = Object.entries(MATERIAL_PRESETS).map(([value, def]) => ({
  value,
  label: def.label,
}));

/**
 * Resolve a material name (preset, alias, or user-defined MATERIAL::<name>) into PBR numbers.
 */
export function resolveMaterialProps(matName, customMaterials = null, fallback = null) {
  const raw = String(matName || '').trim();
  const baseName = raw.replace(/_(cap|side|inner|bevel|frame|top|bottom|wall|engrave|corners|hollow|extrude|pyramid)$/i, '');
  const key = baseName.toLowerCase();
  if (customMaterials) {
    if (customMaterials[raw]) return { ...MATERIAL_PRESETS.default, ...customMaterials[raw] };
    if (customMaterials[baseName]) return { ...MATERIAL_PRESETS.default, ...customMaterials[baseName] };
    const matchKey = Object.keys(customMaterials).find((k) => k.toLowerCase() === key);
    if (matchKey) return { ...MATERIAL_PRESETS.default, ...customMaterials[matchKey] };
  }
  const canonical = MATERIAL_ALIASES[key] || key;
  if (MATERIAL_PRESETS[canonical]) {
    return { ...MATERIAL_PRESETS[canonical] };
  }
  return { ...MATERIAL_PRESETS.default, ...(fallback || {}) };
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
  const col = new THREE.Color(colorHex || '#cbd5e1');
  const needsPhysical = props.clearcoat > 0 || props.transmission > 0;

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
    mat = new THREE.MeshPhysicalMaterial(opts);
  } else {
    mat = new THREE.MeshStandardMaterial(opts);
  }

  const safeMat = String(matName || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeCol = col.getHexString();
  mat.name = `${safeMat}_${safeCol}`;
  return mat;
}
