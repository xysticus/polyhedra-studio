/**
 * Text-level helpers that keep the Hedra code pane focused on the current polyhedron:
 * rules matching none of its faces / edges / vertices are moved to a "reserve".
 * The full program is always joinRules(main, reserve).
 */

import { parseFaceSelector } from './dsl.js';
import { faceRuleKeys } from './orientation.js';

const RULE_HEAD =
  /(?:face\s*\(([^)]*)\)|(edges)(?:\s*\([^)]*\))?|(vertices)(?:\s*\([^)]*\))?)\s*\{/iy;

/** Blank out comments exactly where parseDSL() strips them, preserving offsets. */
function maskComments(code) {
  const blank = (s) => ' '.repeat(s.length);
  return code
    .split('\n')
    .map((line) =>
      line.replace(/(^|\s)#(?![0-9a-fA-F]{3,8}\b).*$/, blank).replace(/\/\/.*$/, blank)
    )
    .join('\n');
}

/**
 * Locate every top-level rule block: [{ key, label, start, end }].
 * `key` matches analyzeRuleActivity(): face:<sides>, edge:<index>, vertex:<index>.
 */
export function findRuleBlocks(code) {
  const masked = maskComments(code);
  const blocks = [];
  let edgeIdx = 0;
  let vertexIdx = 0;
  const faceSelectors = [];
  let depth = 0;

  const faceKey = (selector) => {
    faceSelectors.push(selector);
    return faceRuleKeys(faceSelectors).at(-1);
  };

  for (let pos = 0; pos < masked.length; pos++) {
    const ch = masked[pos];
    if (ch === '{') {
      depth++;
      continue;
    }
    if (ch === '}') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth > 0 || !/[fev]/i.test(ch) || (pos > 0 && /[\w:]/.test(masked[pos - 1]))) continue;

    RULE_HEAD.lastIndex = pos;
    const head = RULE_HEAD.exec(masked);
    if (!head) continue;

    let end = pos + head[0].length;
    let inner = 1;
    while (end < masked.length && inner > 0) {
      if (masked[end] === '{') inner++;
      else if (masked[end] === '}') inner--;
      end++;
    }
    if (inner > 0) break; // unclosed block: leave the rest untouched

    let key;
    try {
      key = head[2] ? `edge:${edgeIdx++}` : head[3] ? `vertex:${vertexIdx++}` : faceKey(parseFaceSelector(head[1]));
    } catch {
      continue; // invalid selector: reported by parseDSL()
    }
    blocks.push({
      key,
      label: head[0].slice(0, -1).trim().replace(/\s+/g, ' '),
      start: includeLeadingComments(code, masked, pos),
      end,
    });
    pos = end - 1;
  }
  return blocks;
}

/** Extend a block upwards over the comment lines stuck right above it. */
function includeLeadingComments(code, masked, pos) {
  let start = pos;
  let lineStart = code.lastIndexOf('\n', pos - 1) + 1;
  if (code.slice(lineStart, pos).trim()) return start;
  start = lineStart;
  while (lineStart > 0) {
    const prevStart = code.lastIndexOf('\n', lineStart - 2) + 1;
    const isComment =
      code.slice(prevStart, lineStart).trim() && !masked.slice(prevStart, lineStart).trim();
    if (!isComment) break;
    start = prevStart;
    lineStart = prevStart;
  }
  return start;
}

/** Move the rules listed in `inactiveKeys` out of the main code. */
export function splitRules(code, inactiveKeys) {
  const moved = findRuleBlocks(code).filter((b) => inactiveKeys.has(b.key));
  if (moved.length === 0) return { main: code, reserve: '' };

  let main = '';
  let last = 0;
  for (const b of moved) {
    main += code.slice(last, b.start);
    last = b.end;
  }
  main += code.slice(last);
  return {
    main: `${main.replace(/[ \t]*\n(?:[ \t]*\n){2,}/g, '\n\n').trim()}\n`,
    reserve: `${moved.map((b) => code.slice(b.start, b.end).trim()).join('\n\n')}\n`,
  };
}

const BASE_LINE = /^[ \t]*(?:POLYHEDRA::base\s*=|base\s*:)/im;

/** A complete Hedra program: a polyhedron and at least one rule. */
export function isWholeProgram(text) {
  return BASE_LINE.test(text) && findRuleBlocks(text).length > 0;
}

/** Did a single edit of the main pane replace its program (or empty the pane)? Its reserve is then obsolete. */
export function isProgramReplaced(before, after) {
  if (!after.trim()) return true;
  if (!isWholeProgram(before)) return false;
  const a = before.split('\n');
  const b = after.split('\n');
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < Math.min(a.length, b.length) - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  // replaced: neither the polyhedron line nor the first line of any rule is left
  const kept = `${a.slice(0, head).join('\n')}\n${a.slice(a.length - tail).join('\n')}`;
  return !BASE_LINE.test(kept) && !/^\s*(?:face\s*\(|edges\b|vertices\b)/im.test(kept);
}

export function joinRules(main, reserve) {
  if (!reserve.trim()) return main;
  return `${main.trimEnd()}\n\n${reserve.trim()}\n`;
}

export const DEFAULT_FACE_COLORS = ['#f59e0b', '#38bdf8', '#f472b6', '#22c55e', '#a78bfa', '#fb7185'];

/**
 * A blank start, one colour per face type (`faceTypes`: [{ sides }]): flat faces without material, or with
 * `extruded` plates of matte plastic 0.02 thick, centred on the face.
 */
export function plainColorsProgram({ base, dual = false }, faceTypes, { extruded = false } = {}) {
  const rules = faceTypes.map(
    ({ sides }, i) => {
      const color = `color(${DEFAULT_FACE_COLORS[i % DEFAULT_FACE_COLORS.length]})`;
      const ops = extruded ? ['material(matte)', color, 'extrude(height: 0.02, scale: 1, anchor: center)'] : [color];
      return `face(${sides}) {\n  ${ops.join('\n  ')}\n}`;
    }
  );
  return withPolyhedron(`${rules.join('\n\n')}\n`, { base, dual });
}

/** Same style, other polyhedron: override the base (and dual flag) of a Hedra source. */
export function withPolyhedron(code, { base, dual = false }) {
  const body = code.replace(/^[ \t]*POLYHEDRA::dual\s*=.*(?:\n|$)/gim, '');
  const header = `POLYHEDRA::base = ${base}${dual ? '\nPOLYHEDRA::dual = true' : ''}`;
  const baseLine = /^[ \t]*(?:POLYHEDRA::base\s*=|base\s*:)[ \t]*[^\s;]+/im;
  return baseLine.test(body) ? body.replace(baseLine, () => header) : `${header}\n\n${body}`;
}
