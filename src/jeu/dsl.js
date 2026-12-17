/**
 * Text language (DSL) for the construction game:
 *   POLYHEDRA::base = Rhombicuboctahedron
 *   SHELL::shape = egg
 *   SHELL::size = 1.3, 1.8, 1.2
 *   SHELL::tilt = 0, 0, 0
 *   place(3, on: 5, turn: 1)
 *   eye(7, color: #0284c7)
 *
 * Pure data module (no DOM, no three.js) tested directly with node --test.
 * Piece and seat numbers in the DSL are 1-based; internal indices are 0-based.
 */

import { SHAPES } from './shell.js';
import { ACCESSORY_TYPES, checkArrangement, firstArrangement } from './arrangement.js';

export const DEFAULT_BASE = 'Rhombicuboctahedron';
export const DEFAULT_SHELL = { shape: 'egg', size: [1.3, 1.8, 1.2], tilt: [0, 0, 0], offset: [0, 0, 0] };
const DEFAULT_EYE_COLOR = '#0284c7';
const DEFAULT_ACC_COLOR = '#f59e0b';

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function stripLineComment(line) {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '/' && line[i + 1] === '/') break;
    if (ch === '#') {
      const rest = line.slice(i);
      if (!/^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-fA-F])/.test(rest)) break;
    }
    out += ch;
  }
  return out.trim();
}

function parseVector3(raw, label) {
  const parts = raw.split(/[\s,]+/).filter(Boolean);
  if (parts.length !== 3) throw new Error(`${label} attend trois nombres`);
  const nums = parts.map(Number);
  if (nums.some((n) => !Number.isFinite(n))) throw new Error(`${label} attend trois nombres`);
  return nums;
}

function parseCallArgs(rawArgs) {
  const positional = [];
  const named = {};
  const parts = rawArgs
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const part of parts) {
    const kv = part.match(/^([a-zA-Z_][\w]*)\s*[:=]\s*(.+)$/);
    if (kv) {
      named[kv[1].toLowerCase()] = kv[2].trim();
    } else {
      positional.push(part);
    }
  }
  return { positional, named };
}

function parsePositiveInt(raw, errorText) {
  if (raw === undefined || raw === '') throw new Error(errorText);
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new Error(errorText);
  return n;
}

function parseNonNegInt(raw, errorText) {
  if (raw === undefined || raw === '') return 0;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(errorText);
  return n;
}

/**
 * Parse a construction-game DSL script into { base, shell, places, eyes }.
 * `places` is a Map(pieceIndex -> { seat: seatIndex, turn }) (0-based).
 * `eyes` is a Map(pieceIndex -> { color }) (0-based).
 */
export function parseGameDSL(source) {
  if (typeof source !== 'string') throw new Error('Le code doit être un texte');

  let base = DEFAULT_BASE;
  const shell = {
    shape: DEFAULT_SHELL.shape,
    size: [...DEFAULT_SHELL.size],
    tilt: [...DEFAULT_SHELL.tilt],
    offset: [...DEFAULT_SHELL.offset],
  };
  const places = new Map();
  const eyes = new Map();
  const colors = new Map();
  const accessories = new Map();
  let allColor = null;

  const lines = source.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = stripLineComment(rawLine);
    if (!line) continue;

    const dirMatch = line.match(/^([A-Z]+)::([a-zA-Z_][\w]*)\s*=\s*(.+)$/);
    if (dirMatch) {
      const ns = dirMatch[1];
      const key = dirMatch[2].toLowerCase();
      const val = dirMatch[3].trim();
      if (ns === 'POLYHEDRA' && key === 'base') {
        if (!val) throw new Error('Nom de polyèdre manquant');
        base = val;
        continue;
      }
      if (ns === 'SHELL' && key === 'shape') {
        if (!Object.hasOwn(SHAPES, val)) throw new Error(`Forme de coque inconnue : "${val}"`);
        shell.shape = val;
        continue;
      }
      if (ns === 'SHELL' && key === 'size') {
        const vec = parseVector3(val, 'SHELL::size');
        if (vec.some((x) => x <= 0)) throw new Error('La coque demande trois tailles positives');
        shell.size = vec;
        continue;
      }
      if (ns === 'SHELL' && key === 'tilt') {
        shell.tilt = parseVector3(val, 'SHELL::tilt');
        continue;
      }
      if (ns === 'SHELL' && key === 'offset') {
        shell.offset = parseVector3(val, 'SHELL::offset');
        continue;
      }
      throw new Error(`Directive inconnue : ${ns}::${dirMatch[2]}`);
    }

    const callMatch = line.match(/^([a-zA-Z_][\w]*)\s*\((.*)\)$/);
    if (callMatch) {
      const op = callMatch[1].toLowerCase();
      const { positional, named } = parseCallArgs(callMatch[2]);
      if (op === 'place') {
        const pieceNum = parsePositiveInt(named.piece ?? positional[0], 'Numéro de pièce invalide');
        const seatNum = parsePositiveInt(named.on ?? named.seat ?? positional[1], 'Numéro de face invalide');
        const turn = parseNonNegInt(named.turn ?? positional[2], 'Tour invalide');
        const piece = pieceNum - 1;
        if (places.has(piece)) throw new Error(`La pièce ${pieceNum} est placée deux fois`);
        places.set(piece, { seat: seatNum - 1, turn });
        continue;
      }
      if (op === 'eye') {
        const pieceNum = parsePositiveInt(named.piece ?? positional[0], 'Numéro de pièce invalide');
        const color = (named.color ?? positional[1] ?? DEFAULT_EYE_COLOR).trim();
        if (!HEX_COLOR_RE.test(color)) throw new Error(`Couleur invalide : ${color}`);
        const piece = pieceNum - 1;
        if (eyes.has(piece)) throw new Error(`La pièce ${pieceNum} a déjà un œil`);
        eyes.set(piece, { color: color.toLowerCase() });
        continue;
      }
      if (op === 'color') {
        const target = (named.piece ?? positional[0] ?? '').trim();
        const color = (named.color ?? positional[1] ?? '').trim();
        if (!HEX_COLOR_RE.test(color)) throw new Error(`Couleur invalide : ${color}`);
        const hex = color.toLowerCase();
        if (target === '*') {
          allColor = hex;
        } else {
          const pieceNum = parsePositiveInt(target, 'Numéro de pièce invalide');
          colors.set(pieceNum - 1, hex);
        }
        continue;
      }
      if (op === 'accessory' || op === 'acc') {
        const pieceNum = parsePositiveInt(named.piece ?? positional[0], 'Numéro de pièce invalide');
        const type = (named.type ?? positional[1] ?? '').trim().toLowerCase();
        if (!ACCESSORY_TYPES.includes(type)) throw new Error(`Accessoire inconnu : "${type}"`);
        const color = (named.color ?? positional[2] ?? DEFAULT_ACC_COLOR).trim();
        if (!HEX_COLOR_RE.test(color)) throw new Error(`Couleur invalide : ${color}`);
        const rawAngle = named.angle ?? positional[3];
        let angle = 0;
        if (rawAngle !== undefined && rawAngle !== '') {
          const n = Number(rawAngle);
          if (!Number.isFinite(n)) throw new Error('Angle invalide');
          angle = ((n % 360) + 360) % 360;
        }
        const rawScale = named.scale ?? positional[4];
        let scale = 1;
        if (rawScale !== undefined && rawScale !== '') {
          const s = Number(rawScale);
          if (!Number.isFinite(s) || s <= 0) throw new Error('Taille invalide');
          scale = Math.max(0.4, Math.min(2.5, Number(s.toFixed(3))));
        }
        const piece = pieceNum - 1;
        if (accessories.has(piece)) throw new Error(`La pièce ${pieceNum} a déjà un accessoire`);
        accessories.set(piece, { type, color: color.toLowerCase(), angle, scale });
        continue;
      }
      throw new Error(`Instruction inconnue : ${callMatch[1]}`);
    }

    throw new Error(`Ligne non reconnue : ${line}`);
  }

  return { base, shell, places, eyes, colors, accessories, allColor };
}

/**
 * Convert a parsed program's `places`, `eyes`, `colors`, and `accessories` into a validated arrangement for `seats`.
 * Pieces not mentioned in `place(...)` stay on their own seat with turn 0.
 */
export function applyGameProgram(seats, program) {
  const baseArr = firstArrangement(seats);
  const count = baseArr.places.length;
  const places = baseArr.places.map((p) => ({ ...p }));
  for (const [piece, target] of program.places.entries()) {
    if (piece < 0 || piece >= count) throw new Error(`La pièce ${piece + 1} n’existe pas`);
    places[piece] = { seat: target.seat, turn: target.turn };
  }
  const eyes = {};
  for (const [piece, eye] of program.eyes.entries()) {
    if (piece < 0 || piece >= count) throw new Error(`Aucune pièce ${piece + 1} pour cet œil`);
    eyes[piece] = { color: eye.color };
  }
  const colors = {};
  if (program.allColor) {
    for (let i = 0; i < count; i++) colors[i] = program.allColor;
  }
  if (program.colors) {
    for (const [piece, hex] of program.colors.entries()) {
      if (piece < 0 || piece >= count) throw new Error(`La pièce ${piece + 1} n’existe pas`);
      colors[piece] = hex;
    }
  }
  const accessories = {};
  if (program.accessories) {
    for (const [piece, acc] of program.accessories.entries()) {
      if (piece < 0 || piece >= count) throw new Error(`La pièce ${piece + 1} n’existe pas`);
      accessories[piece] = { ...acc };
    }
  }
  const arrangement = { places, eyes, colors, accessories };
  checkArrangement(seats, arrangement);
  return arrangement;
}

const fmtNum = (n) => {
  const rounded = Number(Number(n).toFixed(4));
  return Object.is(rounded, -0) ? '0' : String(rounded);
};

/** Serialize { base, shell, arrangement } into canonical DSL text. */
export function serializeGameProgram({ base = DEFAULT_BASE, shell = DEFAULT_SHELL, arrangement }) {
  const lines = [
    `POLYHEDRA::base = ${base}`,
    `SHELL::shape = ${shell.shape}`,
    `SHELL::size = ${shell.size.map(fmtNum).join(', ')}`,
    `SHELL::tilt = ${shell.tilt.map(fmtNum).join(', ')}`,
  ];
  const off = shell.offset || [0, 0, 0];
  if (off[0] !== 0 || off[1] !== 0 || off[2] !== 0) {
    lines.push(`SHELL::offset = ${off.map(fmtNum).join(', ')}`);
  }

  const placeLines = [];
  if (arrangement?.places) {
    arrangement.places.forEach((p, piece) => {
      if (p.seat === piece && p.turn === 0) return;
      const turnPart = p.turn ? `, turn: ${p.turn}` : '';
      placeLines.push(`place(${piece + 1}, on: ${p.seat + 1}${turnPart})`);
    });
  }
  if (placeLines.length > 0) lines.push('', ...placeLines);

  const eyeLines = [];
  if (arrangement?.eyes) {
    const pieces = Object.keys(arrangement.eyes)
      .map(Number)
      .sort((a, b) => a - b);
    for (const piece of pieces) {
      const eye = arrangement.eyes[piece];
      eyeLines.push(`eye(${piece + 1}, color: ${eye.color})`);
    }
  }
  if (eyeLines.length > 0) lines.push('', ...eyeLines);

  const colorLines = [];
  if (arrangement?.colors) {
    const count = arrangement.places?.length || 0;
    const entries = Object.entries(arrangement.colors)
      .map(([k, v]) => [Number(k), v])
      .sort((a, b) => a[0] - b[0]);
    if (count > 0 && entries.length === count && entries.every(([, v]) => v === entries[0][1])) {
      colorLines.push(`color(*, ${entries[0][1]})`);
    } else {
      for (const [piece, hex] of entries) {
        colorLines.push(`color(${piece + 1}, ${hex})`);
      }
    }
  }
  if (colorLines.length > 0) lines.push('', ...colorLines);

  const accLines = [];
  if (arrangement?.accessories) {
    const pieces = Object.keys(arrangement.accessories)
      .map(Number)
      .sort((a, b) => a - b);
    for (const piece of pieces) {
      const acc = arrangement.accessories[piece];
      const anglePart = acc.angle ? `, angle: ${fmtNum(acc.angle)}` : '';
      const scalePart = acc.scale && acc.scale !== 1 ? `, scale: ${fmtNum(acc.scale)}` : '';
      accLines.push(`accessory(${piece + 1}, type: ${acc.type}, color: ${acc.color}${anglePart}${scalePart})`);
    }
  }
  if (accLines.length > 0) lines.push('', ...accLines);

  return `${lines.join('\n')}\n`;
}
