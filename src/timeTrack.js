/**
 * An animated value as a track, and back: no interface here (timeTracks.js shows them).
 *
 * A track is another way to read and write the expression of the code; nothing is kept beside it:
 *
 *   ease_in_out(0.1e, 0.5e, 0.2, 0.6)                 { form: 'ease_in_out', from: '0.1e', to: '0.5e', start: 0.2, end: 0.6 }
 *   rand(1.2e, 2.8e) * ease_in_out(0.02, 1, 0, 0.4)   the same, with factor: 'rand(1.2e, 2.8e)'
 *   linear(…), ease_in(…), ease_out(…)         form: their name; each end is sharp or soft (softEnds)
 *   0.1e + 0.4e * t, ANIM::turn = 360          form: 'linear', written as a linear(…) once changed
 *   wave(a, b, 3), pingpong(a, b)              form: 'wave' (turns: 3), 'pingpong': over the whole animation
 *   anything else                              form: 'other': its curve only, changed in the code
 *
 * The two ends and the factor stay the texts of the code (a length, a draw, a colour, a number).
 */
import { adjustColor, COLOR_ADJUST_KEYS, hsbHex, isColorNode, rgbToHsb } from './colorAdjust.js';
import { formatRuleLabel, programRules } from './inspector.js';
import { MATERIAL_PRESETS, PBR_PROP_DEFS } from './materials.js';
import { formatRandomExpr, isRandomExpr } from './rng.js';
import { callsShape } from './shapes.js';
import { startMode, valueText } from './standardFilm.js';
import { LAMP_LIMITS, LAMP_PLACE } from './studio.js';
import { atTime, evalCalc, parseTimeExpr } from './timeExpr.js';

const isTime = (v) => Boolean(v && typeof v === 'object' && v.expr === 'time');
const tidy = (n, digits = 6) => Number(n.toFixed(digits));
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

// ---------------------------------------------------------------- an expression and its track

/** src cut at the top-level occurrences of the character sep. */
function cut(src, sep) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') depth--;
    else if (src[i] === sep && depth === 0) {
      parts.push(src.slice(from, i));
      from = i + 1;
    }
  }
  return [...parts, src.slice(from)].map((s) => s.trim());
}

const CALL = /^(linear|ease_in_out|ease_in|ease_out|wave|pingpong)\s*\(/i;
const usesT = (src) => /\bt\b|\b(?:linear|ease_in_out|ease_in|ease_out|pingpong|wave)\s*\(/i.test(src);

/** Whether the text is one call, its last parenthesis closing the first. */
function isOneCall(src) {
  if (!CALL.test(src) || !src.endsWith(')')) return false;
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')' && --depth === 0) return i === src.length - 1;
  }
  return false;
}

/** The degree in t of a syntax tree (timeExpr.js): 0 fixed, 1 a straight line; Infinity for the rest. */
function degree(n) {
  if (n.t) return 1;
  if (n.num !== undefined) return 0;
  if (n.color || n.draw) return Infinity;
  if (n.fn) return CALL.test(`${n.fn}(`) || n.args.some((a) => degree(a) > 0) ? Infinity : 0;
  const [a, b] = [degree(n.a), n.b ? degree(n.b) : 0];
  if (n.op === '*') return a + b;
  if (n.op === '/') return b === 0 ? a : Infinity;
  if (n.op === '^') return a + b === 0 ? 0 : Infinity;
  return Math.max(a, b);
}

const numberOf = (text) => {
  const n = Number(text);
  return text !== '' && Number.isFinite(n) ? n : null;
};

/** The track of a value that changes with time: a time node, or the number of ANIM::turn and ANIM::hue. */
export function readTrack(value) {
  if (typeof value === 'number') return { form: 'linear', factor: null, from: '0', to: String(value), start: 0, end: 1 };
  const other = { form: 'other', src: value.src };
  if (degree(value.ast) === 1) {
    const at = (t) => valueText(atTime(value, t));
    return { form: 'linear', factor: null, from: at(0), to: at(1), start: 0, end: 1 };
  }
  // v * ease_in_out(…) or ease_in_out(…) * v
  let factor = null;
  let call = value.src;
  if (!isOneCall(call)) {
    if (value.ast.op !== '*') return other;
    const parts = cut(call, '*');
    const [head, last] = [parts.slice(0, -1).join(' * '), parts.at(-1)];
    if (isOneCall(last) && !usesT(head)) [factor, call] = [head, last];
    else if (isOneCall(head) && !usesT(last)) [factor, call] = [last, head];
    else return other;
  }
  const form = call.match(CALL)[1].toLowerCase();
  const [from, to, ...rest] = cut(call.slice(call.indexOf('(') + 1, -1), ',');
  if ([from, to, ...rest].some(usesT)) return other;
  const nums = rest.map(numberOf);
  if (nums.includes(null)) return other;
  const track = { form, factor, from, to };
  if (form === 'wave') return { ...track, turns: nums[0] ?? 1 };
  if (form === 'pingpong') return track;
  return { ...track, start: nums[0] ?? 0, end: nums[1] ?? 1 };
}

/** Whether a track has a beginning and an end to move. */
export const hasWindow = (track) => track.start !== undefined;

// [soft at the start, soft at the end]
const SOFT = { linear: [false, false], ease_in: [true, false], ease_out: [false, true], ease_in_out: [true, true] };

/** Whether the movement starts and stops gently: { start, end }; null for a track without ends. */
export const softEnds = ({ form }) => (SOFT[form] ? { start: SOFT[form][0], end: SOFT[form][1] } : null);

/** The track with one end ('start', 'end') the other way: soft, or sharp. */
export function toggleSoft(track, part) {
  const soft = softEnds(track);
  soft[part] = !soft[part];
  return { ...track, form: Object.keys(SOFT).find((f) => SOFT[f][0] === soft.start && SOFT[f][1] === soft.end) };
}

/** Whether a track comes back to where it started. */
export const comesBack = ({ form }) => form === 'wave' || form === 'pingpong';

/** The track there and back over the whole animation, gentle if it was; or, if it came back already, one way only. */
export function toggleReturn(track) {
  const { form, factor, from, to } = track;
  if (comesBack(track)) return { form: form === 'wave' ? 'ease_in_out' : 'linear', factor, from, to, start: 0, end: 1 };
  return form === 'linear' ? { form: 'pingpong', factor, from, to } : { form: 'wave', factor, from, to, turns: 1 };
}

/** The expression of a track. */
export function writeTrack({ form, factor, from, to, start, end, turns, src }) {
  if (form === 'other') return src;
  const args = [from, to];
  if (form === 'wave') {
    if (turns !== 1) args.push(String(turns));
  } else if (start !== undefined && (start !== 0 || end !== 1)) args.push(String(tidy(start, 4)), String(tidy(end, 4)));
  const call = `${form}(${args.join(', ')})`;
  return factor ? `${factor} * ${call}` : call;
}

/** The value (a time node) of a track; throws when a text typed at one end is not a value. */
export function trackValue(track) {
  const node = parseTimeExpr(writeTrack(track));
  if (!node) throw new Error(`Expression de temps invalide : "${writeTrack(track)}"`);
  return node;
}

/** Image times: a time brought to the nearest image of the film, whose `steps` are its images less one. */
export const snapTime = (t, steps) => Math.max(0, Math.min(1, Math.round(t * steps) / steps));

/** The track with its beginning ('start'), its end ('end') or the whole ('both') moved by dt, on the images. */
export function moveTrack(track, part, dt, steps) {
  const one = 1 / steps;
  if (part === 'start') return { ...track, start: Math.min(snapTime(track.start + dt, steps), Math.max(0, snapTime(track.end, steps) - one)) };
  if (part === 'end') return { ...track, end: Math.max(snapTime(track.end + dt, steps), Math.min(1, snapTime(track.start, steps) + one)) };
  const span = Math.min(1, track.end - track.start);
  const start = Math.min(snapTime(track.start + dt, steps), 1 - span);
  return { ...track, start, end: start + span };
}

/** The plain value of a node at time t, each draw taken at its middle: a number, or a colour. */
export function sampleAt(value, t) {
  if (typeof value === 'number') return value * t;
  const v = atTime(value, t);
  if (v?.expr === 'length') return v.value;
  if (v?.expr !== 'calc') return v;
  return evalCalc(v, (d) => (d.expr === 'rand' ? (d.min + d.max) / 2 : d.values[0]));
}

/** n + 1 plain values of the node from t = 0 to t = 1; whole numbers as the engine rounds them. */
export function sampleCurve(value, { n = 96, whole = false } = {}) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const v = sampleAt(value, i / n);
    return whole && typeof v === 'number' ? Math.round(v) : v;
  });
}

// ---------------------------------------------------------------- animating a fixed value, and back

/** A colour to start from: the other side of the hue circle; black or white for a grey. */
function oppositeColor(hex) {
  const full = HEX.test(hex) && hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex;
  const rgb = [1, 3, 5].map((k) => parseInt(full.slice(k, k + 2), 16) / 255);
  const [, sat, bright] = rgbToHsb(rgb);
  if (sat < 0.12) return bright > 0.5 ? '#000000' : '#ffffff';
  return adjustColor(full, { hue: 180 });
}

/**
 * A fixed value, animated over the whole animation: from a beginning that suits the setting (2 % of a length, no
 * twist, the opposite colour) to the value itself, so that the end of the animation is the model as it was.
 * null when the value cannot be animated (a choice in a list).
 */
export function animateValue(value, { key = '', type = 'range', min = 0, max = 1, step = 0.01, far = false } = {}) {
  if (type === 'color') {
    if (typeof value === 'string') return HEX.test(value) ? parseTimeExpr(`ease_in_out(${oppositeColor(value)}, ${value})`) : null;
    if (!value || typeof value !== 'object' || value.expr === 'time') return null;
    // a draw, a palette: its colours come half round the hue circle
    if (value.hsb) return value.hsb.every((v) => typeof v === 'number') ? animateValue(hsbHex(...value.hsb), { type }) : null;
    const node = isColorNode(value) ? value : null;
    if (node && node.hue !== undefined) return null;
    return colorNode({ ...(node || { value }), hue: parseTimeExpr('ease_in_out(-180, 0)') });
  }
  const text = valueText(value);
  if (text === null) return null;
  const mode = startMode(key);
  if (mode === 'grow' && sampleSize(value) !== 0) {
    if (value.expr && value.expr !== 'length') return parseTimeExpr(`${text} * ease_in_out(0.02, 1)`);
    const unit = value.unit || '';
    const n = value.value ?? value;
    const from = step >= 1 ? Math.min(n, 1) : tidy(n * 0.02, 4) || tidy(n * 0.02);
    return parseTimeExpr(`ease_in_out(${from}${unit}, ${text})`);
  }
  const unit = value?.unit || '';
  const now = sampleSize(value);
  // a whole number starts from its smallest; the others from 0, or 1 for a scale
  let from = step >= 1 && mode !== 'zero' ? min : mode === 'one' && !unit ? 1 : 0;
  if (far) from = now * 1.6; // a camera that comes closer
  if (!unit) from = Math.max(min, Math.min(max, from));
  if (from === now) {
    const quarter = unit ? 0.1 : (max - min) / 4;
    from = now + quarter <= max || unit ? now + quarter : now - quarter;
  }
  from = step >= 1 ? Math.round(from) : tidy(from, 4);
  return parseTimeExpr(`ease_in_out(${from}${unit}, ${text})`);
}

/** A number for the size of a value, whatever its form: the middle of a draw. */
function sampleSize(v) {
  if (typeof v === 'number') return v;
  if (v?.expr === 'length') return v.value;
  if (v?.expr === 'rand') return (v.min + v.max) / 2;
  if (v?.expr === 'jitter') return v.base;
  return sampleSize(v?.values?.[0] ?? 0);
}

/** The value without its animation: the one of t = 1, its draw kept. */
export function fixedValue(value) {
  if (typeof value === 'number') return value;
  const v = atTime(value, 1);
  if (v?.expr !== 'calc') return v;
  const draws = new Map();
  const look = (n) => {
    if (!n || typeof n !== 'object') return;
    if (n.draw) draws.set(n.draw.text, n.draw);
    [n.a, n.b, ...(n.args || [])].forEach(look);
  };
  look(v.ast);
  const unit = v.unit ? { unit: v.unit } : {};
  if (draws.size === 1) {
    const [draw] = draws.values();
    const at = (x) => tidy(evalCalc(v, () => x));
    if (draw.expr === 'pick') return { expr: 'pick', values: draw.values.map(at), scope: draw.scope, ...unit };
    const [a, b] = [at(draw.min), at(draw.max)];
    return { expr: 'rand', min: Math.min(a, b), max: Math.max(a, b), scope: draw.scope, ...unit };
  }
  const n = tidy(sampleAt(value, 1));
  return v.unit ? { expr: 'length', value: n, unit: v.unit } : n;
}

/** A colour parameter color(#hex, hue: …), its text written again. */
function colorNode(node) {
  const own = node.value !== undefined ? [formatRandomExpr(node.value)] : [];
  const parts = node.hsb
    ? node.hsb.map((v) => formatRandomExpr(v))
    : [...own, ...COLOR_ADJUST_KEYS.filter((k) => node[k] !== undefined).map((k) => `${k}: ${formatRandomExpr(node[k])}`)];
  return { ...node, expr: 'color', src: `${node.hsb ? 'hsb' : 'color'}(${parts.join(', ')})` };
}

// ---------------------------------------------------------------- the tracks of a program

export const getPath = (obj, path) => path.reduce((o, k) => o?.[k], obj);

/** The program with another value at this path (undefined: none any more). Nothing else is copied or changed. */
export function withPath(obj, [key, ...rest], value) {
  const out = Array.isArray(obj) ? [...obj] : { ...(obj || {}) };
  if (rest.length) out[key] = withPath(obj?.[key], rest, value);
  else if (value === undefined) delete out[key];
  else out[key] = value;
  return isColorNode(out) ? colorNode(out) : out;
}

/** The program with another value for a setting of the model; a stretch of 1, 1, 1 is no stretch. */
export function setValue(program, path, value) {
  if (path[0] !== 'scale') return withPath(program, path, value);
  const scale = [...(program.scale || [1, 1, 1])];
  scale[path[1]] = value ?? 1;
  return { ...program, scale: scale.every((k) => k === 1) ? null : scale };
}

/** Where the animated values of an operation or a material are: [['height'], ['color', 'hue'], ['ratio', 'values', 1]…]. */
function timedPaths(val, path = []) {
  if (isTime(val)) return [path];
  if (!val || typeof val !== 'object') return [];
  return Object.entries(val).flatMap(([k, v]) => timedPaths(v, [...path, Array.isArray(val) ? Number(k) : k]));
}

const ROOT = { face: 'faceRules', edge: 'edgeRules', vertex: 'vertexRules', shape: 'shapes', socle: 'socle', table: 'table' };
const MATERIAL_KEYS = /material$/i;

/** The names of the materials an operation puts on: material(or), sideMaterial: or, a draw of several. */
function materialsOf(op, program) {
  const values = Object.entries(op).filter(([k]) => (op.type === 'material' ? k === 'value' : MATERIAL_KEYS.test(k))).map(([, v]) => v);
  const names = values.flatMap((v) => (typeof v === 'string' ? [v] : v?.values || [])).filter((v) => typeof v === 'string').map((v) => v.toLowerCase());
  return Object.keys(program.materials || {}).filter((m) => names.includes(m.toLowerCase()));
}

/** The shapes and the named materials these operations use, the shapes used by the shapes included. */
function usedBy(ops, program) {
  const shapes = (program.shapes || []).filter((s) => callsShape(ops, program, s.name));
  const all = [...ops, ...shapes.flatMap((s) => s.ops)];
  return { shapes, materials: [...new Set(all.flatMap((op) => materialsOf(op, program)))] };
}

const pbrField = (key) => ({ ...PBR_PROP_DEFS.find((d) => d.key === key), type: 'range' });
const num = (key, label, min, max, step) => ({ key, label, type: 'range', min, max, step });

/** The settings of the model itself: the path of each, its field, and the value it has when nothing is written. */
const MODEL_SETTINGS = [
  { path: ['morph', 'amount'], field: num('amount', 'Morphisme', 0, 1, 0.01), text: 'ease_in_out(0, 1)' },
  { path: ['unfold', 'amount'], field: num('amount', 'Dépliage', 0, 1, 0.01), text: 'ease_in_out(0, 1)' },
  { path: ['anim', 'turn'], field: num('turn', 'Tour du modèle', -360, 360, 1), start: 360, text: 'linear(0, 360)' },
  { path: ['anim', 'hue'], field: num('hue', 'Teinte de toutes les couleurs', -360, 360, 1), start: 360, text: 'ease_in_out(-180, 0)' },
  ...['x', 'y', 'z'].map((axis, i) => ({ path: ['scale', i], field: num('scale', `Étirement selon ${axis}`, 0.05, 4.05, 0.05), start: 1 })),
  ...[['azimuth', 'Caméra : azimut', -360, 360, 1], ['elevation', 'Caméra : élévation', -89, 89, 1], ['distance', 'Caméra : distance', 0.5, 40, 0.1],
    ['roll', 'Caméra : roulis', -180, 180, 1], ['focal', 'Caméra : focale', 7, 300, 1]].map(([k, ...f]) => ({ path: ['camera', k], field: { ...num(k, ...f), far: k === 'distance' || k === 'focal' } })),
  ...['x', 'y', 'z'].map((axis, i) => ({ path: ['camera', 'target', i], field: num('target', `Caméra : point visé (${axis})`, -5, 5, 0.05) })),
  // the lamps of studio(…): intensity 1 is that of the classic studio
  ...[['key', 'Lumière principale', '#fff8ee'], ['fill', 'Lumière d’appoint', '#93c5fd']].flatMap(([lamp, name, color]) => [
    { path: ['lights', lamp, 'color'], field: { key: 'color', label: `${name} : couleur`, type: 'color' }, start: color },
    { path: ['lights', lamp, 'intensity'], field: num('intensity', `${name} : intensité`, 0, 4, 0.05), start: 1 },
    { path: ['lights', lamp, 'azimuth'], field: num('azimuth', `${name} : azimut`, -360, 360, 1), start: LAMP_PLACE[lamp].azimuth },
    { path: ['lights', lamp, 'elevation'], field: num('elevation', `${name} : élévation`, -89, 89, 1), start: LAMP_PLACE[lamp].elevation },
    { path: ['lights', lamp, 'distance'], field: { ...num('distance', `${name} : éloignement`, ...LAMP_LIMITS.distance, 0.1), far: true }, start: LAMP_PLACE[lamp].distance },
    { path: ['lights', lamp, 'size'], field: num('size', `${name} : taille du panneau`, ...LAMP_LIMITS.size, 0.1), start: LAMP_PLACE[lamp].size },
  ]),
  { path: ['studio', 'reflections'], field: num('reflections', 'Studio : reflets', 0, 3, 0.01), start: 0.42 },
  ...[['turn', 'Lieu : orientation', -360, 360, 1, 0], ['light', 'Lieu : lumière', 0, 10, 0.05, 1], ['blur', 'Lieu : flou', 0, 1, 0.01, 0]].map(([k, name, min, max, step, start]) => (
    { path: ['background', k], field: num(k, name, min, max, step), start, needs: 'background.place' })),
];

/** The settings of these operations, as rows { path, value, field, op, sub }: `sub`, a setting inside a colour or a list. */
function opRows(ops, at, schemas, only = null) {
  return ops.flatMap((op, i) => {
    if (only !== null && i !== only) return [];
    const schema = schemas[op.type];
    const same = ops.filter((o) => o.type === op.type);
    const nth = same.length > 1 ? same.indexOf(op) + 1 : 0;
    const fieldOf = (key) => {
      if (COLOR_ADJUST_KEYS.includes(key) && op.type === 'color') return num(key, '', key === 'hue' ? -180 : -1, key === 'hue' ? 180 : 1, key === 'hue' ? 1 : 0.01);
      return schema?.fields.find((f) => f.key === key) || { key, label: key, type: 'range' };
    };
    const written = Object.entries(op).filter(([k, v]) => k !== 'type' && v !== undefined && v !== null);
    // a setting left at its usual value is not in the code, but can be animated too
    const usual = (schema?.fields || []).filter((f) => f.type === 'range' && !f.optional && f.default !== undefined && (op[f.key] ?? null) === null).map((f) => [f.key, f.default]);
    return [...written, ...usual].flatMap(([key, value]) => {
      const row = { path: [...at, i, key], op, nth, schema, field: fieldOf(key), value };
      const inside = timedPaths(value);
      if (!inside.length) return [row];
      return inside.map((p) => ({ ...row, path: [...row.path, ...p], value: getPath(value, p), ...(p.length ? subOf(p) : {}) }));
    });
  });
}

/** A setting inside a value: the hue of a colour, an item of a list. */
function subOf(p) {
  const last = p.at(-1);
  const name = typeof last === 'number' ? (p.at(-2) === 'hsb' ? ['hue', 'sat', 'bright'][last] : null) : last;
  if (name) return { sub: name, field: num(name, '', name === 'hue' ? -360 : -1, name === 'hue' ? 360 : 1, name === 'hue' ? 1 : 0.01) };
  return { sub: `${last + 1}` };
}

/**
 * What the tracks show for a selection { key, op } (that of the visual editor; null: the model itself):
 *   [{ key, kind, label, name, shared, rows: [{ id, path, value, animated, field, op, schema, sub }] }]
 * first the rule or the operation, then the shapes and the named materials that it uses, `shared` being the number of
 * rules they are used by. Every setting is a row; `animated` those that have a track.
 */
export function settingGroups(program, selection = null) {
  const entries = programRules(program);
  const entry = selection && entries.find((e) => e.key === selection.key);
  const group = (g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, id: r.path.join('.'), animated: isTime(r.value) || Boolean(r.animated) })) });
  if (!entry) return modelGroups(program).map(group);

  const rules = entries.filter((e) => ROOT[e.kind] && e.kind !== 'shape');
  const materialGroup = (name, shared) => group({
    key: `material:${name}`, kind: 'material', name, label: `✨ ${name}`, shared,
    rows: PBR_PROP_DEFS.map((d) => ({
      path: ['materials', name, d.key], field: pbrField(d.key), value: program.materials[name][d.key] ?? MATERIAL_PRESETS.default[d.key] ?? d.default,
    })),
  });
  if (entry.kind === 'material') return [materialGroup(entry.name)];
  const roots = { place: ['background'], camera: ['camera'], studio: ['lights', 'studio'], box: [] }[entry.kind];
  if (roots) {
    return [group({ key: entry.key, kind: entry.kind, label: entry.target.label, rows: modelGroups(program)[0].rows.filter((r) => roots.includes(r.path[0])) })];
  }

  const ops = entry.rule.ops || [];
  const only = selection.op ?? null;
  const at = (e) => (e.target.support ? [e.kind, 'ops'] : [ROOT[e.kind], e.rules.indexOf(e.rule), 'ops']);
  const own = { key: entry.key, kind: entry.kind, label: formatRuleLabel(entry), rows: opRows(ops, at(entry), entry.schemas, only) };
  const used = usedBy(only === null ? ops : ops.slice(only, only + 1), program);
  return [
    group(own),
    ...used.shapes.filter((s) => s !== entry.rule).map((s) => {
      const e = entries.find((x) => x.rule === s);
      const shared = rules.filter((r) => callsShape(r.rule.ops || [], program, s.name)).length;
      return group({ key: e.key, kind: 'shape', label: formatRuleLabel(e), shared, rows: opRows(s.ops, at(e), e.schemas) });
    }),
    ...used.materials.map((name) => materialGroup(name, rules.filter((r) => usedBy(r.rule.ops || [], program).materials.includes(name)).length)),
  ];
}

function modelGroups(program) {
  // a lamp put by its position has no angles nor distance to animate: they would stand with it
  const placed = (s) => s.path[0] === 'lights' && ['azimuth', 'elevation', 'distance'].includes(s.path[2]) && Boolean(program.lights?.[s.path[1]]?.position);
  const rows = MODEL_SETTINGS.filter((s) => (!s.needs || getPath(program, s.needs.split('.'))) && !placed(s)).map((s) => {
    const value = getPath(program, s.path);
    const moves = s.path[0] === 'anim' && value !== undefined;
    return { path: s.path, field: s.field, value: value ?? s.start, animated: moves, text: s.text };
  }).filter((r) => r.value !== undefined && r.value !== null);
  const palettes = Object.entries(program.paletteAdjust || {}).flatMap(([name, adjust]) => Object.entries(adjust || {}).map(([k, value]) => ({
    path: ['paletteAdjust', name, k], palette: name, sub: k, value,
    field: num(k, '', k === 'hue' ? -360 : -1, k === 'hue' ? 360 : 1, k === 'hue' ? 1 : 0.01),
  })));
  return [{ key: 'model', kind: 'model', label: '', rows: [...rows, ...palettes] }];
}

// settings that count for nothing, and are not written in the code, without another one
const NEEDS = { bevelSteps: 'bevel', roundSize: 'round' };

/** The program with this setting animated; null when it cannot be. */
export function animateSetting(program, row) {
  const { op, field, path } = row;
  if (row.animated || !['range', 'color'].includes(field.type) || (NEEDS[field.key] && op && !op[NEEDS[field.key]])) return null;
  // color(pick(…)): its colours turn, with the hue setting of the operation
  if (op?.type === 'color' && path.at(-1) === 'value' && typeof op.value === 'object' && !op.value.hsb) {
    return op.hue === undefined ? setValue(program, [...path.slice(0, -1), 'hue'], parseTimeExpr('ease_in_out(-180, 0)')) : null;
  }
  const value = row.text ? parseTimeExpr(row.text) : animateValue(row.value, row.field);
  return value ? setValue(program, row.path, value) : null;
}

/** The program with this setting fixed, at its value of the end; the turns of ANIM:: go away. */
export function fixSetting(program, row) {
  return setValue(program, row.path, row.path[0] === 'anim' ? undefined : fixedValue(row.value));
}
