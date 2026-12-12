/**
 * Material settings that are written but do nothing: knots without wood, rust without chips, and so on.
 * The studio shows them under the designer; `hedra check` and the MCP server report them.
 */
import { PBR_PROP_DEFS, resolveMaterialProps } from './materials.js';
import { isRandomExpr } from './rng.js';

const NATURAL = ['marble', 'granite', 'weave', 'twill', 'paper'];
const TEXTURES = ['grain', 'chips', 'wood', ...NATURAL];
const PBR_KEYS = PBR_PROP_DEFS.map((d) => d.key);

// a random value may be above zero
const on = (props, key) => isRandomExpr(props[key]) || Number(props[key]) > 0;

/**
 * The settings of one material that have no effect, as French messages (translated by tr()).
 * `explicit` is the set of keys written by the user; `props` the resolved properties.
 */
function idleSettings(name, explicit, props) {
  const out = [];
  const m = name;
  for (const k of ['figure', 'knots', 'aged']) {
    if (explicit.has(k) && !on(props, 'wood')) out.push(`material(${m}) : ${k} est sans effet sans wood.`);
  }
  if (explicit.has('rust') && !on(props, 'chips')) out.push(`material(${m}) : rust est sans effet sans chips.`);
  if (explicit.has('clearcoatRoughness') && !on(props, 'clearcoat')) {
    out.push(`material(${m}) : clearcoatRoughness est sans effet sans clearcoat.`);
  }
  if (explicit.has('ior') && !['transmission', 'clearcoat', 'sheen'].some((k) => on(props, k))) {
    out.push(`material(${m}) : ior est sans effet sans transmission, clearcoat ou sheen.`);
  }
  const anyTexture = TEXTURES.some((k) => on(props, k));
  for (const k of ['textureAngle', 'textureScale']) {
    if (explicit.has(k) && !anyTexture) out.push(`material(${m}) : ${k} est sans effet sans texture (grain, chips, wood, marble, granite, weave, twill ou paper).`);
  }
  const natural = NATURAL.find((k) => on(props, k));
  if (natural) {
    for (const k of ['grain', 'chips', 'wood']) {
      if (explicit.has(k) && on(props, k)) out.push(`material(${m}) : ${k} est sans effet avec ${natural}, qui remplace grain, chips et wood.`);
    }
  }
  if ((explicit.has('weave') || explicit.has('twill')) && on(props, 'weave') && on(props, 'twill')) {
    out.push(`material(${m}) : weave et twill ne se cumulent pas, le tissage est un sergé.`);
  }
  return out;
}

/** Every material() of the program whose settings include one with no effect: French messages, without repeats. */
export function findIdleMaterialSettings(program) {
  const custom = program?.materials || {};
  const found = new Set();
  const seen = new WeakSet();
  const visit = (node) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (node.type === 'material' && typeof node.value === 'string' && !isRandomExpr(node.value)) {
      const name = node.value;
      const def = custom[name] || Object.entries(custom).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
      const explicit = new Set([
        ...Object.keys(def || {}),
        ...PBR_KEYS.filter((k) => node[k] !== undefined),
      ]);
      if (explicit.size) {
        const props = { ...resolveMaterialProps(name, custom) };
        for (const k of PBR_KEYS) if (node[k] !== undefined) props[k] = node[k];
        for (const msg of idleSettings(name, explicit, props)) found.add(msg);
      }
    }
    for (const v of Object.values(node)) if (v && typeof v === 'object') visit(v);
  };
  visit(program);
  return [...found];
}

