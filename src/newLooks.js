/**
 * Ready-made rules for a beginner: one colour per type of face, of edge or of vertex.
 * Each look replaces the rules of its own kind only; the rest of the program is kept.
 */

import { parseDSL } from './dsl.js';

export const DEFAULT_FACE_COLORS = ['#f59e0b', '#38bdf8', '#f472b6', '#22c55e', '#a78bfa', '#fb7185'];
const EDGE_COLORS = ['#475569', '#e11d48', '#0284c7', '#16a34a', '#9333ea', '#ea580c'];
const VERTEX_COLORS = ['#fde047', '#f9a8d4', '#6ee7b7', '#93c5fd', '#fdba74', '#d8b4fe'];

export const LOOKS = {
  colored: 'faces',
  extruded: 'faces',
  tubes: 'edges',
  balls: 'vertices',
};

const pick = (colors, i) => colors[i % colors.length];
const block = (head, ops) => `${head} {\n  ${ops.join('\n  ')}\n}`;

/** Hedra rules of a look, for the types listed in a summary of the polyhedron (summarizePolyhedron()). */
export function lookCode(look, { faceTypes = [], edgeTypes = [], vertexTypes = [] }) {
  if (look === 'colored' || look === 'extruded') {
    return faceTypes.map(({ sides }, i) => {
      const color = `color(${pick(DEFAULT_FACE_COLORS, i)})`;
      return block(`face(${sides})`, look === 'extruded' ? ['material(matte)', color, 'extrude(height: 0.02, scale: 1, anchor: center)'] : [color]);
    });
  }
  if (look === 'tubes') {
    return edgeTypes.map(({ faceSides, lengthClass }, i) => block(
      `edges(${faceSides.join(', ')}${lengthClass ? `, len: ${lengthClass}` : ''})`,
      ['material(matte)', `color(${pick(EDGE_COLORS, i)})`, 'tube(radius: 0.04e, segments: 12)']
    ));
  }
  if (look === 'balls') {
    return vertexTypes.map(({ degree, faceSides, needsFaceConfig }, i) => block(
      `vertices(${needsFaceConfig ? faceSides.join(', ') : degree})`,
      ['material(matte)', `color(${pick(VERTEX_COLORS, i)})`, 'sphere(radius: 0.07e, segments: 16)']
    ));
  }
  throw new Error(`Habillage inconnu : ${look}`);
}

/** A copy of `program` whose rules of the look's kind are replaced by those of the look. */
export function applyLook(program, look, summary) {
  const parsed = parseDSL(lookCode(look, summary).join('\n\n'));
  const key = { faces: 'faceRules', edges: 'edgeRules', vertices: 'vertexRules' }[LOOKS[look]];
  return { ...program, [key]: parsed[key] };
}
