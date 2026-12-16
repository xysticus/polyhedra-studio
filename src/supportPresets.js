/**
 * Ready-made socles and tables, for the « Support » part of the designer: blocks of Hedra code, with their settings of
 * material in them, so that changing socle leaves nothing behind in the definitions. Their pictures are
 * public/supports/<id>.webp (scripts/render-support-thumbs.mjs). Labels are French, for tr().
 */

import { parseDSL } from './dsl.js';
import { serializeProgramToDSL } from './visualSchema.js';

const WALNUT = 'color(#6b4429)\nmaterial(default, roughness: 0.3, metalness: 0, clearcoat: 0.6, wood: 0.9, figure: 0.5)';
const MAHOGANY = 'color(#5e2416)\nmaterial(default, roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, wood: 0.5, figure: 0.15)';
const WHITE_MARBLE = 'color(#f1efe9)\nmaterial(default, roughness: 0.15, metalness: 0, clearcoat: 0.4, marble: 0.6)';

const socle = (id, label, args, ops) => ({ id, label, code: `socle${args && `(${args})`} {\n${ops}\n}` });
const table = (id, label, color, settings) => ({ id, label, code: `table {\ncolor(${color})\nmaterial(default, ${settings})\n}` });

export const SOCLES = [
  socle('socle_black', 'Plastique noir', 'square', 'color(#141416)\nmaterial(satin)\nextrude(height: 0.3a, scale: 0.8)'),
  socle('socle_round', 'Plateau rond', '', `${WHITE_MARBLE}\nextrude(height: 0.14a, bevel: 0.06a, bevelSteps: 8)`),
  socle('socle_steps', 'Marches', 'round, size: 1.5, height: 0.12', `${WALNUT}\ninset(0.16)\nextrude(height: 0.12a)\ninset(0.18)\nextrude(height: 0.12a)`),
  socle('socle_turned', 'Galbé', 'round, size: 1.1, height: 0.12', `${MAHOGANY}\nextrude(height: 0.16a, scale: 0.62)\nextrude(height: 0.16a)\nextrude(height: 0.13a, scale: 1.4)\nextrude(height: 0.08a)`),
  socle('socle_column', 'Colonne', 'round, height: 0.14', `${WHITE_MARBLE}\ninset(0.12)\nextrude(height: 0.08a)\ninset(0.14)\nextrude(height: 1.3a, scale: 0.94)\nextrude(height: 0.1a, scale: 1.25)\nextrude(height: 0.1a)`),
  socle('socle_stone', 'Plaque de pierre', 'hexagon, size: 1.2', 'color(#3b3e46)\nmaterial(default, roughness: 0.3, metalness: 0, granite: 0.8)\nextrude(height: 0.16a, bevel: 0.05a)'),
  socle('socle_print', 'Empreinte', 'face', 'color(#d9b884)\nmaterial(default, roughness: 0.5, metalness: 0, clearcoat: 0.2, wood: 0.5, figure: 0.4)\nextrude(height: 0.1a, bevel: 0.03a)'),
  socle('socle_cradle', 'Berceau', 'round, size: 1.1, height: 0.2', `${WALNUT}\nextrude(height: 0.2a)\ninset(0.25)\nextrude(height: -0.25a, scale: 0.4)`),
  socle('socle_glass', 'Bloc de verre', 'square, size: 1.1', 'color(#dff1f5)\nmaterial(glass)\nextrude(height: 0.3a, bevel: 0.05a)'),
  socle('socle_brass', 'Disque de laiton', 'round, size: 1.1, height: 0.05', 'color(#c9a14a)\nmaterial(default, metalness: 1, roughness: 0.25)\nextrude(height: 0.03a, bevel: 0.02a)'),
];

export const TABLES = [
  table('table_oak', 'Chêne ciré', '#c8995f', 'roughness: 0.5, metalness: 0, clearcoat: 0.2, clearcoatRoughness: 0.4, wood: 0.7, figure: 0.45'),
  table('table_walnut', 'Noyer', '#6b4429', 'roughness: 0.4, metalness: 0, clearcoat: 0.4, wood: 0.9, figure: 0.6'),
  table('table_mahogany', 'Acajou verni', '#5e2416', 'roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, wood: 0.5, figure: 0.15'),
  table('table_pine', 'Pin noueux', '#dcb27a', 'roughness: 0.8, metalness: 0, wood: 0.6, figure: 0.3, knots: 1, grain: 0.15'),
  table('table_old_oak', 'Vieux chêne', '#8f7455', 'roughness: 0.75, metalness: 0, wood: 1, figure: 0.4, knots: 0.4, grain: 0.7, aged: 0.6'),
  table('table_white_marble', 'Marbre blanc', '#f1efe9', 'roughness: 0.15, metalness: 0, clearcoat: 0.4, marble: 0.6'),
  table('table_black_marble', 'Marbre noir', '#17181c', 'roughness: 0.12, metalness: 0, clearcoat: 0.6, marble: 0.8'),
  table('table_granite', 'Granit gris', '#8a8d93', 'roughness: 0.3, metalness: 0, granite: 0.8, textureScale: 0.7'),
  table('table_basalt', 'Basalte', '#34363b', 'roughness: 0.75, metalness: 0, granite: 0.25, textureScale: 0.5'),
  table('table_linen', 'Nappe de lin', '#e6dcc6', 'roughness: 0.9, metalness: 0, weave: 0.8, sheen: 0.3, textureScale: 0.7'),
  table('table_velvet', 'Velours noir', '#15131a', 'roughness: 0.95, metalness: 0, weave: 0.15, sheen: 1, textureScale: 0.4'),
  table('table_denim', 'Jean', '#33507c', 'roughness: 0.85, metalness: 0, twill: 0.8, textureScale: 0.5'),
  table('table_kraft', 'Papier kraft', '#b98d5f', 'roughness: 0.9, metalness: 0, paper: 0.6'),
  table('table_white', 'Blanc mat', '#eeeeec', 'roughness: 0.9, metalness: 0'),
  table('table_lacquer', 'Noir laqué', '#0c0c0f', 'roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03'),
  table('table_metal', 'Métal brossé', '#a9adb3', 'roughness: 0.4, metalness: 1, grain: 0.2'),
];

/** The block of a program, { hidden, ops, … }, that a preset writes. `kind`: 'socle' or 'table'. */
export const presetBlock = (preset, kind) => parseDSL(`POLYHEDRA::base = Cube\n${preset.code}`)[kind];

/** The code of a block as the studio writes it, whether it is hidden or not and whatever the shape of the table: to tell which preset it is. */
export const supportCode = (kind, block) => serializeProgramToDSL({ base: 'Cube', [kind]: { ...block, hidden: false, shape: undefined } });
