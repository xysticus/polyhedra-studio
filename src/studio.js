/**
 * The studio around the model: its lamps, the light that comes from everywhere, what metals and glass reflect, the
 * colour behind the model, or a place photographed all around. Written in the code as
 *
 *   studio(bright) {
 *     light(key, azimuth: 38, elevation: 43, intensity: 1.2, temperature: 5600)
 *     light(fill, color: #bae6fd)
 *     light(rim, off)
 *     ambient(sky: #f8fafc, ground: #334155, intensity: 1)
 *     reflections(0.7)
 *     background(#eef2f7)
 *     box(color: #f1f5f9, size: 6)     (or, instead, place(meadow, turn: 90 * t))
 *   }
 *
 * The parser (dsl.js) keeps the lamps in program.lights ({ key, fill, rim }, each its settings), the place in
 * program.background ({ place, turn, light, blur }) and the rest in program.studio ({ preset, ambient, reflections,
 * background, box }); the box itself is studioBox.js; the old lines LIGHT:: and BACKGROUND:: fill the first two. studioAtTime() says what lights the model
 * at a time t, for the view, the photo, the GLB and Blender alike.
 */

import { valuesAtTime, isTimeNode } from './timeExpr.js';

/**
 * The three lamps, where each stands when only some of its azimuth, elevation, distance are written, and the width of
 * its panel (model radii): those of ◉ Photo and of Blender, whose lamps are panels (scripts/export_blend.py).
 */
export const LAMP_ROLES = ['key', 'fill', 'rim'];
export const LAMP_PLACE = {
  key: { azimuth: 38, elevation: 43, distance: 8.8, size: 2.8 },
  fill: { azimuth: -121, elevation: 20, distance: 6.2, size: 3.6 },
  rim: { azimuth: 180, elevation: -51, distance: 6.4, size: 3.6 },
};

/** The least and the most of a lamp's distance and of the width of its panel, in model radii. */
// 40 at most: the soft box of the key light, which follows it, stays inside the sphere of the studio (studioEnvironment.js)
export const LAMP_LIMITS = { distance: [1.5, 40], size: [0.1, 20] };

/** The least and the most of a lamp's temperature, in kelvins. */
export const TEMPERATURE_RANGE = [1000, 12000];

/**
 * The ready-made studios. classic is the studio as it always was; bright, that of the construction game: its
 * reflections, 2.4 times stronger, make nearly all its light (docs/etude-camera-et-studio.md, paragraph 5).
 * Intensities: 1 is that of classic, for each lamp and for the ambient light. reflections: how much of the studio a
 * plastic reflects (three.js environmentIntensity). gradient and exposure are not written in the code: they go with
 * the preset.
 */
export const STUDIO_PRESETS = {
  classic: {
    lights: { key: {}, fill: {}, rim: {} },
    ambient: { sky: '#e0f2fe', ground: '#1e293b', intensity: 1 },
    reflections: 0.42,
    background: '#0f172a',
    gradient: 'dark',
    exposure: 1.1,
  },
  bright: {
    lights: { key: { temperature: 6000, intensity: 1.3 }, fill: { color: '#bae6fd', intensity: 1.3 }, rim: { off: true } },
    ambient: { sky: '#f8fafc', ground: '#334155', intensity: 1 },
    reflections: 1,
    background: '#eef2f7',
    gradient: 'light',
    exposure: 1.05,
  },
};

/** The reflections of the classic studio: those of a model that writes no studio. */
export const CLASSIC_REFLECTIONS = STUDIO_PRESETS.classic.reflections;

/**
 * The colour of a body heated to this temperature (kelvins), as #rrggbb: the approximation of Tanner Helland, fitted
 * on the tables of Mitchell Charity. The same for the view, the photo and Blender, whatever the version of Blender.
 */
export function kelvinToHex(kelvin) {
  const k = Math.max(TEMPERATURE_RANGE[0], Math.min(TEMPERATURE_RANGE[1], Number(kelvin) || 6500)) / 100;
  const red = k <= 66 ? 255 : 329.698727446 * (k - 60) ** -0.1332047592;
  const green = k <= 66 ? 99.4708025861 * Math.log(k) - 161.1195681661 : 288.1221695283 * (k - 60) ** -0.0755148492;
  const blue = k >= 66 ? 255 : k <= 19 ? 0 : 138.5177312231 * Math.log(k - 10) - 305.0447927307;
  const hex = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${hex(red)}${hex(green)}${hex(blue)}`;
}

function spherical(azimuth, elevation, distance) {
  const az = (azimuth * Math.PI) / 180;
  const el = (elevation * Math.PI) / 180;
  return [distance * Math.cos(el) * Math.sin(az), distance * Math.sin(el), distance * Math.cos(el) * Math.cos(az)];
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A lamp as the code writes it, over the one of the preset: its colour or temperature replaces the other. */
function lampOf(role, preset, written, inPlace) {
  const base = preset.lights[role] || {};
  const set = written || {};
  const touched = Object.keys(set).length > 0;
  // in a place, the lamps go out, but one that the code sets
  if (set.off || (!touched && (base.off || inPlace))) return { on: false, intensity: 0 };
  const tint = set.color !== undefined || set.temperature !== undefined;
  const merged = { ...(tint ? { ...base, color: undefined, temperature: undefined } : base), ...set };
  const lamp = { on: true, intensity: Math.max(0, Number(merged.intensity ?? 1)) };
  if (merged.color !== undefined) lamp.color = String(merged.color);
  else if (merged.temperature !== undefined) lamp.color = kelvinToHex(merged.temperature);
  const place = LAMP_PLACE[role];
  if (Array.isArray(merged.position)) lamp.position = merged.position.map(Number);
  else if (merged.azimuth !== undefined || merged.elevation !== undefined || merged.distance !== undefined) {
    const distance = clamp(Number(merged.distance ?? place.distance), ...LAMP_LIMITS.distance);
    lamp.position = spherical(Number(merged.azimuth ?? place.azimuth), clamp(Number(merged.elevation ?? place.elevation), -89, 89), distance);
  }
  if (merged.size !== undefined) lamp.size = clamp(Number(merged.size), ...LAMP_LIMITS.size);
  return lamp;
}

/** The place around the model at time t: { place, turn (degrees), light, blur }, or null in the studio. */
export function placeAtTime(background, t = 0) {
  if (!background?.place) return null;
  const { place, turn = 0, light = 1, blur = 0 } = valuesAtTime(background, t);
  return { place, turn, light: clamp(light, 0, 10), blur: clamp(blur, 0, 1) };
}

/**
 * What lights the model at time t, all values plain:
 *   lights: { key, fill, rim }, each { on, intensity (1 = that of classic), color (#rrggbb, or none: the renderer's
 *     own), position ([x, y, z] in model radii, or none: the renderer's own), size (the width of its panel in model
 *     radii, or none: LAMP_PLACE's) }. The view's lamps are directional: there, distance and size change nothing, but
 *     the distance of the key light moves the soft box that metals reflect
 *   ambient: { sky, ground, intensity (1 = that of classic) }
 *   reflections: how much of the studio a plastic reflects
 *   background, gradient, exposure: null when the code writes no studio(…): the theme of the interface decides
 *   box: the settings of box(…), its colour that of the background unless written, or null (also when hidden: 1)
 *   bounce: the light that the floor of the box sends back up, as the colour from below of the ambient light (#rrggbb),
 *     unless the code writes ambient(ground: …); null without a box. The view has no light that bounces: this stands for
 *     it. Blender and ◉ Photo compute it, from the box itself
 *   place: the place around the model, or null
 *   written: whether the code writes studio(…)
 */
export function studioAtTime(program, t = 0) {
  const studio = valuesAtTime(program?.studio ?? null, t);
  const lights = valuesAtTime(program?.lights ?? {}, t);
  const preset = STUDIO_PRESETS[studio?.preset] ?? STUDIO_PRESETS.classic;
  const place = placeAtTime(program?.background, t);
  const written = Boolean(studio);
  const ambient = { ...preset.ambient, ...(studio?.ambient ?? {}) };
  const background = written ? String(studio.background ?? preset.background) : null;
  ambient.intensity = Math.max(0, Number(ambient.intensity));
  // a hidden box keeps its settings in the code, and is nowhere
  const { hidden, ...shown } = studio?.box ?? {};
  const box = studio?.box && !hidden ? { ...shown, color: shown.color ?? background } : null;
  return {
    lights: Object.fromEntries(LAMP_ROLES.map((role) => [role, lampOf(role, preset, lights[role], Boolean(place))])),
    ambient,
    reflections: clamp(Number(studio?.reflections ?? preset.reflections), 0, 3),
    background,
    box,
    bounce: box && studio.ambient?.ground === undefined ? scaleHex(box.color, BOX_BOUNCE) : null,
    gradient: written ? preset.gradient : null,
    exposure: written ? preset.exposure : null,
    place,
    written,
  };
}

/**
 * The lamps of a 3D view (three.js) for the studio of studioAtTime(): the light of the classic studio, in three.js
 * units, and where each lamp stands when the code does not say (directional lamps: only their direction counts).
 * The studio's view and the construction game share them.
 */
export const VIEW_LAMPS = {
  key: { intensity: 1.6, color: '#ffffff', position: [4, 6, 5] },
  fill: { intensity: 0.65, color: '#93c5fd', position: [-5, 2, -3] },
  rim: { intensity: 0.55, color: '#fde68a', position: [0, -5, -4] },
  hemi: 0.85,
};

/**
 * What a 3D view sets from a stage (studioAtTime): for each lamp { intensity, color, position } in three.js units,
 * and the hemisphere light { intensity, sky, ground }. In a place, the rim light and the ambient light go out.
 */
export function viewLamps(stage) {
  const lamp = (role) => {
    const { on, intensity, color, position } = stage.lights[role];
    const base = VIEW_LAMPS[role];
    const out = role === 'rim' && stage.place;
    return { intensity: on && !out ? base.intensity * intensity : 0, color: color ?? base.color, position: position ?? base.position };
  };
  return {
    key: lamp('key'),
    fill: lamp('fill'),
    rim: lamp('rim'),
    hemi: { intensity: stage.place ? 0 : VIEW_LAMPS.hemi * stage.ambient.intensity, sky: stage.ambient.sky, ground: stage.bounce ?? stage.ambient.ground },
  };
}

/** How much of the colour of the box its floor sends back up, as the colour from below of the ambient light. */
export const BOX_BOUNCE = 1;

/** A colour #rrggbb, darker by this factor. */
function scaleHex(hex, k) {
  const n = parseInt(String(hex).slice(1), 16);
  if (!Number.isFinite(n)) return hex;
  return `#${[16, 8, 0].map((shift) => Math.round(((n >> shift) & 255) * k).toString(16).padStart(2, '0')).join('')}`;
}

function hasTime(val) {
  if (isTimeNode(val)) return true;
  if (Array.isArray(val)) return val.some(hasTime);
  if (val && typeof val === 'object') return Object.values(val).some(hasTime);
  return false;
}

/** Whether what lights the model changes over the animation: its lamps, the studio, or the place around it. */
export function studioUsesTime(program) {
  return hasTime(program?.lights) || hasTime(program?.studio) || Boolean(program?.background?.place && hasTime(program.background));
}
