#!/usr/bin/env node
/**
 * Jeu de construction — MCP Server (stdio + Live Browser WebSocket Bridge)
 *
 * Dedicated MCP server for jeu.html on ws://127.0.0.1:5181 (reusing mcp/liveBridge.js
 * so it never collides with the studio's MCP server on port 5180).
 *
 * Headless tools:
 *   - jeu_seats_info : lists all 26 seats (1-based), types, turns, outward normals & shell heights
 *
 * Live browser tools (require jeu.html open on localhost):
 *   - jeu_get_state
 *   - jeu_swap
 *   - jeu_turn
 *   - jeu_set_arrangement
 *   - jeu_shuffle
 *   - jeu_reset
 *   - jeu_undo
 *   - jeu_redo
 *   - jeu_set_eye
 *   - jeu_move_eye
 *   - jeu_set_look
 *   - jeu_set_view
 *   - jeu_screenshot
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { createLiveBridge } from './liveBridge.js';
import { computePolygonNormal } from '../src/mccooey.js';
import { makeShell } from '../src/jeu/shell.js';
import { makeSeats } from '../src/jeu/seats.js';
import { middle, scale, unit } from '../src/jeu/vectors.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const POLY_PATH = path.join(ROOT_DIR, 'public', 'polyhedra-data', 'geom', 'Rhombicuboctahedron.json');
const WS_PORT = Number(process.env.JEU_MCP_WS_PORT || 5181);
const SHELL_OPTS = { shape: 'egg', size: [1.3, 1.8, 1.2], tilt: [0, 0, 0] };

const round3 = (n) => Math.round(n * 1000) / 1000;

function directionLabel([x, y, z]) {
  const parts = [];
  if (y > 0.35) parts.push('top');
  else if (y < -0.35) parts.push('bottom');
  if (z > 0.35) parts.push('front');
  else if (z < -0.35) parts.push('back');
  if (x > 0.35) parts.push('right');
  else if (x < -0.35) parts.push('left');
  return parts.join('-') || 'center';
}

let cachedSeatsInfo = null;
function getSeatsInfo() {
  if (cachedSeatsInfo) return cachedSeatsInfo;
  const poly = JSON.parse(fs.readFileSync(POLY_PATH, 'utf8'));
  const shell = makeShell(SHELL_OPTS);
  const seats = makeSeats(poly);
  const list = poly.faces.map((face, idx) => {
    const corners = face.map((v) => poly.vertices[v]);
    const n = computePolygonNormal(poly.vertices, face);
    const d = unit(middle(corners));
    const height = shell.radius(d);
    const pos = scale(d, height);
    const typeIdx = seats.typeOf[idx];
    const type = seats.types[typeIdx];
    return {
      seat: idx + 1,
      sides: type.sides,
      turns: type.turns,
      type: typeIdx,
      label: directionLabel(n),
      normal: n.map(round3),
      shellPosition: pos.map(round3),
      shellRadius: round3(height),
    };
  });
  cachedSeatsInfo = {
    polyId: 'Rhombicuboctahedron',
    shell: SHELL_OPTS,
    note: 'Pieces are numbered 1..26 matching their original seat. Higher shellRadius = thicker/pointier egg piece. Only seats with the same `sides` (4 or 3) can swap.',
    types: seats.types.map((t, idx) => ({
      type: idx,
      sides: t.sides,
      turns: t.turns,
      seats: t.seats.map((s) => s + 1),
    })),
    seats: list,
  };
  return cachedSeatsInfo;
}

const log = (msg) => process.stderr.write(`[jeu-mcp] ${msg}\n`);
const bridge = createLiveBridge({ port: WS_PORT, log });

const TOOLS = [
  {
    name: 'jeu_seats_info',
    description:
      'List all 26 seats (1-based) of the Rhombicuboctahedron egg: sides (4=square, 3=triangle), possible turns, direction label (top/bottom/front/back/left/right), outward normal, and shellRadius (taller/pointier pieces have larger shellRadius). Use this to plan symmetric swaps (ears, wings, beak, feet) and eye placements.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'jeu_get_state',
    description: 'Read the live game state from the connected jeu.html browser tab (1-based places, eyes, eyeCount, undo/redo availability, camera, lookTarget).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'jeu_swap',
    description: 'Swap the pieces currently on two compatible seats (1-based). Both pieces animate out, cross on distinct lanes, and lower back in.',
    inputSchema: {
      type: 'object',
      properties: {
        a: { type: 'integer', minimum: 1, maximum: 26, description: 'First seat number (1..26)' },
        b: { type: 'integer', minimum: 1, maximum: 26, description: 'Second seat number (1..26, same number of sides as a)' },
        animate: { type: 'boolean', description: 'Animate the gesture (default true)' },
      },
      required: ['a', 'b'],
    },
  },
  {
    name: 'jeu_turn',
    description: 'Turn the piece currently on `seat` (1-based) by `by` notches. The piece lifts straight out, rotates, and lowers straight back in.',
    inputSchema: {
      type: 'object',
      properties: {
        seat: { type: 'integer', minimum: 1, maximum: 26, description: 'Seat number (1..26)' },
        by: { type: 'integer', description: 'Number of notches (default 1; negative turns counter-clockwise)' },
        animate: { type: 'boolean', description: 'Animate the gesture (default true)' },
      },
      required: ['seat'],
    },
  },
  {
    name: 'jeu_set_arrangement',
    description:
      'Apply a complete character edit in ONE undoable step: optionally reset to the fresh egg first, apply a list of seat `swaps` ([[a,b],...]) and `turns` ([[seat,by],...]) or full `places` ([{piece,seat,turn},...]), and set `eyes` ([{piece,color},...]).',
    inputSchema: {
      type: 'object',
      properties: {
        reset: { type: 'boolean', description: 'Start from the fresh egg before applying swaps/turns (default false)' },
        swaps: {
          type: 'array',
          items: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2 },
          description: 'Sequence of 1-based [seatA, seatB] swaps',
        },
        turns: {
          type: 'array',
          items: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2 },
          description: 'Sequence of 1-based [seat, notches] turns',
        },
        places: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              piece: { type: 'integer' },
              seat: { type: 'integer' },
              turn: { type: 'integer' },
            },
            required: ['piece', 'seat'],
          },
          description: 'Optional full permutation of all 26 pieces (1-based)',
        },
        eyes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              piece: { type: 'integer', minimum: 1, maximum: 26 },
              color: { type: 'string', description: 'Hex iris color, e.g. #0284c7, #16a34a, #d97706, #db2777, #1e293b' },
            },
            required: ['piece'],
          },
          description: 'Replace all eyes with this list (no limit to 2 eyes; empty array removes all eyes)',
        },
        animate: { type: 'boolean', description: 'Animate piece moves (default true)' },
      },
    },
  },
  {
    name: 'jeu_shuffle',
    description: 'Shuffle all pieces among compatible seats (eyes stay plugged in their pieces). Pass `seed` for reproducibility.',
    inputSchema: {
      type: 'object',
      properties: {
        seed: { type: 'integer', description: 'Optional deterministic seed' },
        animate: { type: 'boolean' },
      },
    },
  },
  {
    name: 'jeu_reset',
    description: 'Reset all 26 pieces to the fresh egg and remove all eyes (undoable).',
    inputSchema: {
      type: 'object',
      properties: { animate: { type: 'boolean' } },
    },
  },
  {
    name: 'jeu_undo',
    description: 'Undo the last gesture in the live game.',
    inputSchema: { type: 'object', properties: { animate: { type: 'boolean' } } },
  },
  {
    name: 'jeu_redo',
    description: 'Redo the previously undone gesture in the live game.',
    inputSchema: { type: 'object', properties: { animate: { type: 'boolean' } } },
  },
  {
    name: 'jeu_set_eye',
    description: 'Plug an eye into `piece` (1-based piece number — eyes follow their piece when it moves), or remove it when `color` is omitted/null.',
    inputSchema: {
      type: 'object',
      properties: {
        piece: { type: 'integer', minimum: 1, maximum: 26 },
        color: { type: ['string', 'null'], description: 'Hex iris color (e.g. #16a34a), or null to remove the eye' },
      },
      required: ['piece'],
    },
  },
  {
    name: 'jeu_move_eye',
    description: 'Move an eye from piece `from` to piece `to` (1-based). If `to` already has an eye, the two eyes swap.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'integer', minimum: 1, maximum: 26 },
        to: { type: 'integer', minimum: 1, maximum: 26 },
      },
      required: ['from', 'to'],
    },
  },
  {
    name: 'jeu_set_look',
    description: 'Point all eyes toward the same 3D world coordinate `[x, y, z]`, or pass `"auto"` to follow the cursor/camera again.',
    inputSchema: {
      type: 'object',
      properties: {
        target: {
          oneOf: [
            { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            { type: 'string', enum: ['auto', 'camera'] },
            { type: 'null' },
          ],
        },
      },
    },
  },
  {
    name: 'jeu_set_view',
    description: 'Move the 3D camera using spherical angles (`azimuth`, `elevation` in degrees, `distance`) or explicit `position`/`target` `[x, y, z]`.',
    inputSchema: {
      type: 'object',
      properties: {
        azimuth: { type: 'number', description: 'Horizontal angle in degrees (0 = front +Z, 90 = right +X, 180 = back -Z)' },
        elevation: { type: 'number', description: 'Vertical angle in degrees (-85..85)' },
        distance: { type: 'number', description: 'Distance from target (default ~7)' },
        position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
        target: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
      },
    },
  },
  {
    name: 'jeu_screenshot',
    description: 'Capture the live 3D game canvas as a PNG image. Returns an inline PNG image and optionally writes it to `savePath`.',
    inputSchema: {
      type: 'object',
      properties: {
        savePath: { type: 'string', description: 'Optional relative/absolute file path to save the PNG' },
      },
    },
  },
  {
    name: 'jeu_get_code',
    description: 'Return the current model serialized in the construction-game text DSL (base, shell, places, eyes, colors, accessories).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'jeu_set_code',
    description: 'Load a full construction-game model from DSL text (POLYHEDRA::base, SHELL::*, place, eye, color, accessory).',
    inputSchema: {
      type: 'object',
      required: ['code'],
      properties: {
        code: { type: 'string', description: 'Full DSL source text' },
        preserveCamera: { type: 'boolean', description: 'Keep current camera view (default true)' },
      },
    },
  },
  {
    name: 'jeu_set_decor',
    description: 'Set the floor playmat, background panorama, resting pose mode, and free-pose tilt angles.',
    inputSchema: {
      type: 'object',
      properties: {
        floor: { type: 'string', enum: ['none', 'puzzle', 'road'] },
        background: { type: 'string', enum: ['studio', 'playroom'] },
        rest: { type: 'boolean', description: 'true = automatic balanced pose, false = manual freeTilt' },
        freeTilt: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
      },
    },
  },
  {
    name: 'jeu_get_share_link',
    description: 'Return the full shareable URL hash link containing the model, decor, camera, and square frame state.',
    inputSchema: { type: 'object', properties: {} },
  },
];

const server = new Server(
  { name: 'polyhedra-jeu-mcp', version: '0.1.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

const jsonResult = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args = {} } = req.params;
  try {
    if (name === 'jeu_seats_info') return jsonResult(getSeatsInfo());
    if (name === 'jeu_get_state') return jsonResult(await bridge.call('get_state'));
    if (name === 'jeu_swap') return jsonResult(await bridge.call('swap', args));
    if (name === 'jeu_turn') return jsonResult(await bridge.call('turn', args));
    if (name === 'jeu_set_arrangement') return jsonResult(await bridge.call('set_arrangement', args));
    if (name === 'jeu_shuffle') return jsonResult(await bridge.call('shuffle', args));
    if (name === 'jeu_reset') return jsonResult(await bridge.call('reset', args));
    if (name === 'jeu_undo') return jsonResult(await bridge.call('undo', args));
    if (name === 'jeu_redo') return jsonResult(await bridge.call('redo', args));
    if (name === 'jeu_set_eye') return jsonResult(await bridge.call('set_eye', args));
    if (name === 'jeu_move_eye') return jsonResult(await bridge.call('move_eye', args));
    if (name === 'jeu_set_look') return jsonResult(await bridge.call('set_look', args));
    if (name === 'jeu_set_view') return jsonResult(await bridge.call('set_view', args));
    if (name === 'jeu_get_code') return jsonResult(await bridge.call('get_code', {}));
    if (name === 'jeu_set_code') return jsonResult(await bridge.call('set_code', args, 15000));
    if (name === 'jeu_set_decor') return jsonResult(await bridge.call('set_decor', args));
    if (name === 'jeu_get_share_link') return jsonResult(await bridge.call('get_share_link', {}));
    if (name === 'jeu_screenshot') {
      const { dataUrl, camera } = await bridge.call('screenshot', {}, 15000);
      const base64 = String(dataUrl || '').replace(/^data:image\/png;base64,/, '');
      if (!base64) throw new Error('Capture PNG vide.');
      if (args.savePath) {
        fs.mkdirSync(path.dirname(path.resolve(args.savePath)), { recursive: true });
        fs.writeFileSync(args.savePath, Buffer.from(base64, 'base64'));
      }
      return {
        content: [
          { type: 'image', data: base64, mimeType: 'image/png' },
          { type: 'text', text: JSON.stringify({ savedTo: args.savePath || null, camera }) },
        ],
      };
    }
    throw new Error(`Outil MCP inconnu : "${name}"`);
  } catch (err) {
    return {
      isError: true,
      content: [{ type: 'text', text: err?.message || String(err) }],
    };
  }
});

const shutdown = async () => {
  await bridge.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const transport = new StdioServerTransport();
await server.connect(transport);
