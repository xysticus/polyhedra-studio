/**
 * Relative colour settings, as in CFDG (docs/etude-couleurs-tsl.md): color(#e8a33d, hue: 30, sat: -0.2, bright: 0.5).
 *
 *   hue      adds degrees to the hue, modulo 360
 *   sat      positive: brings the saturation (HSB) towards 1 by that fraction of what is left, v + (1 − v) × s;
 *            negative: towards 0, v + v × s. sat: -1 gives a grey, sat: 1 the purest colour of this hue
 *   bright   the same for the brightness (HSB): bright: -1 is black, bright: 1 full power, without turning white
 *   chroma   the same for the chroma in OKLCH, at constant lightness and hue: chroma: t - 1 goes from the grey of the
 *            same lightness (t = 0) to the colour (t = 1); positive, towards the most colourful colour of the screen
 *
 * HSB is the HSV of CFDG, not the HSL of Three.js: there, bringing up the lightness washes the colour out to white.
 * Colours stay #rrggbb strings: the engine applies the settings when it builds the model.
 */

export const COLOR_ADJUST_KEYS = ['hue', 'sat', 'bright', 'chroma'];

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

function hexToRgb(hex) {
  let h = String(hex).trim().replace(/^#/, '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);
}

function rgbToHex(rgb) {
  return `#${rgb.map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** [hue in degrees, saturation, brightness], from r, g, b between 0 and 1. */
export function rgbToHsb([r, g, b]) {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d > 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  return [(h + 360) % 360, max > 0 ? d / max : 0, max];
}

export function hsbToRgb([h, s, v]) {
  const c = v * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = v - c;
  return [r + m, g + m, b + m];
}

/** CFDG's rule: positive, towards 1 by that fraction of what is left; negative, towards 0. */
function towards(v, s, top = 1) {
  const k = Math.max(-1, Math.min(1, s));
  return k >= 0 ? v + (top - v) * k : v + v * k;
}

// ---------- OKLCH (Björn Ottosson's OKLab), for chroma ----------

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgbToOklch(rgb) {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

/** Linear r, g, b (may lie outside 0..1) from L, C, h (radians). */
function oklchToLinear([L, C, h]) {
  const A = C * Math.cos(h);
  const B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (lin) => lin.every((c) => c >= -1e-6 && c <= 1 + 1e-6);

/** The largest chroma of the screen (sRGB) at this lightness and hue. */
function maxChroma(L, h) {
  let lo = 0;
  let hi = 0.5;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToLinear([L, mid, h]))) lo = mid;
    else hi = mid;
  }
  return lo;
}

function withChroma(rgb, s) {
  const [L, C, h] = rgbToOklch(rgb);
  // a colour may lie a hair beyond the computed edge: the edge is then the colour itself
  const target = towards(C, s, Math.max(maxChroma(L, h), C));
  return oklchToLinear([L, target, h]).map((c) => toSrgb(Math.max(0, Math.min(1, c))));
}

/** Whether an operation (or a parameter list) carries a relative colour setting. */
export function hasColorAdjust(op) {
  return COLOR_ADJUST_KEYS.some((k) => op?.[k] !== undefined && op[k] !== 0);
}

/**
 * The colour hex with the settings { hue, sat, bright, chroma } applied, in that order. A colour that is not #rgb or
 * #rrggbb (a CSS name) is given back as it is.
 */
export function adjustColor(hex, { hue = 0, sat = 0, bright = 0, chroma = 0 } = {}) {
  if (typeof hex !== 'string' || !HEX.test(hex.trim())) return hex;
  const nums = [hue, sat, bright, chroma].map((x) => Number(x) || 0);
  if (nums.every((x) => x === 0)) return hex;
  let rgb = hexToRgb(hex);
  if (nums[0] || nums[1] || nums[2]) {
    const [h, s, v] = rgbToHsb(rgb);
    rgb = hsbToRgb([h + nums[0], towards(s, nums[1]), towards(v, nums[2])]);
  }
  if (nums[3]) rgb = withChroma(rgb, nums[3]);
  return rgbToHex(rgb);
}

/** A colour parameter written color(#hex, hue: …) or color(bright: …): see parseVal in dsl.js. */
export function isColorNode(v) {
  return Boolean(v && typeof v === 'object' && v.expr === 'color');
}

const clampAdjust = (k, v) => {
  const n = Number(v) || 0;
  return k === 'hue' ? n : Math.max(-1, Math.min(1, n));
};

/** The colour of a node: its own colour (or `current`, the current colour of the rule), adjusted. */
export function colorOfNode(node, current) {
  const adjust = Object.fromEntries(COLOR_ADJUST_KEYS.filter((k) => node[k] !== undefined).map((k) => [k, clampAdjust(k, node[k])]));
  return adjustColor(node.value ?? current, adjust);
}

/** An operation whose colour parameters (color, sideColor, innerColor…) may be color(…): their colours, made. */
export function resolveColorParams(op, current) {
  let out = null;
  for (const [k, v] of Object.entries(op)) {
    if (k !== 'type' && isColorNode(v)) (out ||= { ...op })[k] = colorOfNode(v, current);
  }
  return out || op;
}

/** The palettes with their settings (PALETTE::name = #a, #b, hue: 30): every colour of the palette adjusted. */
export function adjustedPalettes(palettes, adjust) {
  if (!adjust || !Object.keys(adjust).length) return palettes;
  const out = { ...palettes };
  for (const [name, settings] of Object.entries(adjust)) {
    if (!Array.isArray(out[name])) continue;
    const a = Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, clampAdjust(k, v)]));
    out[name] = out[name].map((c) => adjustColor(c, a));
  }
  return out;
}

// ---------- hsb(h, s, b): a colour written by hue, saturation and brightness ----------

/** #rrggbb from a hue in degrees and a saturation and brightness between 0 and 1 (beyond, they are held at the edge). */
export function hsbHex(h, s, b) {
  const clamp01 = (x) => Math.max(0, Math.min(1, Number(x) || 0));
  return rgbToHex(hsbToRgb([Number(h) || 0, clamp01(s), clamp01(b)]));
}

const HSB_TEXT = /^hsb\s*\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)$/i;

/** The colour of a text hsb(220, 0.7, 0.84), or null when it is not one (or its parts are not numbers). */
export function hsbTextToHex(text) {
  const m = HSB_TEXT.exec(String(text ?? '').trim());
  if (!m) return null;
  const n = m.slice(1, 4).map(Number);
  return n.every(Number.isFinite) ? hsbHex(...n) : null;
}

/** A colour hsb(h, s, b) read by parseVal: { expr: 'color', src, hsb: [h, s, b] }, where h, s, b may change with t. */
export function isHsbNode(v) {
  return isColorNode(v) && Array.isArray(v.hsb);
}

/**
 * The program with its hsb colours made #rrggbb, once its time expressions have their values (programAtTime): the
 * nodes hsb(…) of the rules and shapes, and the texts hsb(…) of the palettes. A color(hsb(…), hue: 30) keeps its
 * settings, on the colour made.
 */
export function resolveHsbColors(program) {
  const walk = (val) => {
    if (typeof val === 'string') return HSB_TEXT.test(val) ? hsbTextToHex(val) ?? val : val;
    if (Array.isArray(val)) {
      const out = val.map(walk);
      return out.some((v, i) => v !== val[i]) ? out : val;
    }
    if (val && typeof val === 'object') {
      let out = null;
      for (const [k, v] of Object.entries(val)) {
        const r = walk(v);
        if (r !== v) (out ||= { ...val })[k] = r;
      }
      const node = out || val;
      if (isHsbNode(node) && node.hsb.every((x) => typeof x === 'number')) return hsbHex(...node.hsb);
      return node;
    }
    return val;
  };
  let out = null;
  for (const k of ['shapes', 'faceRules', 'edgeRules', 'vertexRules', 'palettes', 'socle', 'table']) {
    const r = walk(program[k]);
    if (r !== program[k]) (out ||= { ...program })[k] = r;
  }
  return out || program;
}

/**
 * The colour at u (0..1) between two colours #rrggbb, mixed in hue, saturation and brightness: the hue turns by the
 * shortest way, or `path: 'up'` (increasing hue: red, yellow, green…) or 'down'. A grey has no hue: it takes the
 * other's.
 */
export function mixHsb(a, b, u, path = 'short') {
  if (!HEX.test(String(a).trim()) || !HEX.test(String(b).trim())) return u < 0.5 ? a : b;
  let [h1, s1, v1] = rgbToHsb(hexToRgb(a));
  let [h2, s2, v2] = rgbToHsb(hexToRgb(b));
  if (s1 === 0 || v1 === 0) h1 = h2;
  if (s2 === 0 || v2 === 0) h2 = h1;
  let d = h2 - h1;
  if (path === 'up') d = ((d % 360) + 360) % 360;
  else if (path === 'down') d = -((((-d) % 360) + 360) % 360);
  else d = ((((d + 180) % 360) + 360) % 360) - 180;
  return rgbToHex(hsbToRgb([h1 + d * u, s1 + (s2 - s1) * u, v1 + (v2 - v1) * u]));
}

/** The node hsb(h, s, b) of a colour set by the sliders of the visual editor: hue in whole degrees, the rest to 0.01. */
export function hsbNode(h, s, b) {
  const hsb = [Math.round(h) % 360, Math.round(s * 100) / 100, Math.round(b * 100) / 100];
  return { expr: 'color', src: `hsb(${hsb.join(', ')})`, hsb };
}

/** A hsb(…) node whose three parts are numbers: the visual editor can set it with its sliders. */
export function isPlainHsb(v) {
  return isHsbNode(v) && v.hsb.every((x) => typeof x === 'number');
}

/** [hue, saturation, brightness] of a colour #rrggbb, a text hsb(…) or a plain hsb node; null for anything else. */
export function hsbOf(color) {
  if (isPlainHsb(color)) return [...color.hsb];
  const text = typeof color === 'string' && HSB_TEXT.exec(color.trim());
  if (text && hsbTextToHex(color)) {
    const [h, s, b] = text.slice(1, 4).map(Number);
    return [((h % 360) + 360) % 360, Math.max(0, Math.min(1, s)), Math.max(0, Math.min(1, b))];
  }
  if (typeof color !== 'string' || !HEX.test(color.trim())) return null;
  return rgbToHsb(hexToRgb(color.trim()));
}

/** What a swatch shows for a colour: #rrggbb, a plain hsb node or text made #rrggbb; anything else as it is. */
export function swatchColor(color) {
  if (isPlainHsb(color)) return hsbHex(...color.hsb);
  if (typeof color === 'string') return hsbTextToHex(color) ?? color;
  return '';
}

/**
 * Every colour found in v (#rrggbb, a text or a node hsb(…), in a value, a list, a draw or an object) with its hue
 * turned by `hue` degrees: ANIM::hue, and the colours of the standard film.
 */
export function turnColors(v, hue) {
  if (!hue) return v;
  if (typeof v === 'string') {
    if (HEX.test(v.trim()) && v.trim().startsWith('#')) return adjustColor(v.trim(), { hue });
    const hsb = hsbTextToHex(v); // hsb(220, 0.7, 0.84) in a palette
    return hsb ? adjustColor(hsb, { hue }) : v;
  }
  if (Array.isArray(v)) return v.map((x) => turnColors(x, hue));
  // hsb(…): its hue turns
  if (isHsbNode(v) && typeof v.hsb[0] === 'number') return { ...v, hsb: [v.hsb[0] + hue, ...v.hsb.slice(1)] };
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = turnColors(x, hue);
    return out;
  }
  return v;
}
