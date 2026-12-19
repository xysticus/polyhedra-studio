#!/usr/bin/env node
/**
 * Polyhedra Studio — MCP Server (stdio + Live Browser WebSocket Bridge)
 *
 * Headless tools (always available):
 *   - hedra_syntax_guide
 *   - search_polyhedra
 *   - get_polyhedron_topology
 *   - validate_hedra
 *   - export_stl
 *
 * Live browser tools (available when Polyhedra Studio is open on localhost):
 *   - live_status
 *   - live_set_hedra
 *   - live_set_view
 *   - live_screenshot
 *   - live_export_glb
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveBridge } from './liveBridge.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import { parseDSL } from '../src/dsl.js';
import { findIdleMaterialSettings } from '../src/materialChecks.js';
import { translateUI } from '../src/i18n-ui.js';
import { buildPolyhedronMesh, computeDual, listFaces, summarizePolyhedron, workingPolyhedron } from '../src/polyEngine.js';
import { morphTargetName, withMorphTarget } from '../src/morph.js';
import { analyzePrintability, buildWatertightManifold, resolveCuts } from '../src/manifoldBuilder.js';
import { listProgramMotifs, parseSVGToNormalizedShapes } from '../src/engraveMotifs.js';
import { loadProgramMotifs, svgSearchDirs } from '../bin/svg-motifs.js';
import { computePose } from '../src/poseSolver.js';
import { supportPose } from '../src/support.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'public', 'polyhedra-data');
const WS_PORT = Number(process.env.POLYHEDRA_MCP_WS_PORT || 5180);

/** The pose asked for; without any, the one of the socle or the table of the code, or null. */
async function poseOf(meshData, program, mode) {
  if (mode === 'free') return null;
  if (mode === 'hanging') return computePose(meshData, program, mode);
  return (await supportPose(meshData, program)) ?? (mode === 'resting' ? computePose(meshData, program, mode) : null);
}

// ---------- Catalog & Polyhedron Loading ----------

let catalogCache = null;

function getCatalog() {
  if (!catalogCache) {
    const raw = fs.readFileSync(path.join(DATA_DIR, 'catalog.json'), 'utf8');
    catalogCache = JSON.parse(raw);
  }
  return catalogCache;
}

function loadPolyhedronById(name) {
  const geomPath = path.join(DATA_DIR, 'geom', `${name}.json`);
  if (!fs.existsSync(geomPath)) {
    // Case-insensitive fallback lookup
    const catalog = getCatalog();
    const lower = String(name || '').toLowerCase();
    const match = Object.values(catalog.entries).find(
      (e) => e.id.toLowerCase() === lower || e.name.toLowerCase() === lower
    );
    if (match) {
      const altPath = path.join(DATA_DIR, 'geom', `${match.id}.json`);
      if (fs.existsSync(altPath)) {
        return JSON.parse(fs.readFileSync(altPath, 'utf8'));
      }
    }
    throw new Error(`Polyèdre introuvable dans le catalogue : "${name}". Utilise search_polyhedra pour trouver l'identifiant exact.`);
  }
  return JSON.parse(fs.readFileSync(geomPath, 'utf8'));
}

/** The polyhedron of a program, with the one that its POLYHEDRA::morph goes to. */
function loadBase(program) {
  const target = morphTargetName(program);
  return withMorphTarget(loadPolyhedronById(program.base), target && loadPolyhedronById(target));
}

function encodeManifoldToBinarySTL(manifoldResult) {
  const { vertProperties, triVerts, numProp } = manifoldResult;
  const numTris = triVerts.length / 3;
  const buffer = Buffer.alloc(84 + numTris * 50);

  const header = 'Polyhedra Studio MCP - Manifold-3D STL';
  buffer.write(header, 0, Math.min(header.length, 80), 'ascii');
  buffer.writeUInt32LE(numTris, 80);

  let offset = 84;
  for (let i = 0; i < numTris; i++) {
    const ia = triVerts[i * 3] * numProp;
    const ib = triVerts[i * 3 + 1] * numProp;
    const ic = triVerts[i * 3 + 2] * numProp;

    const ax = vertProperties[ia], ay = vertProperties[ia + 1], az = vertProperties[ia + 2];
    const bx = vertProperties[ib], by = vertProperties[ib + 1], bz = vertProperties[ib + 2];
    const cx = vertProperties[ic], cy = vertProperties[ic + 1], cz = vertProperties[ic + 2];

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen; ny /= nLen; nz /= nLen;

    buffer.writeFloatLE(nx, offset); offset += 4;
    buffer.writeFloatLE(ny, offset); offset += 4;
    buffer.writeFloatLE(nz, offset); offset += 4;

    buffer.writeFloatLE(ax, offset); offset += 4;
    buffer.writeFloatLE(ay, offset); offset += 4;
    buffer.writeFloatLE(az, offset); offset += 4;

    buffer.writeFloatLE(bx, offset); offset += 4;
    buffer.writeFloatLE(by, offset); offset += 4;
    buffer.writeFloatLE(bz, offset); offset += 4;

    buffer.writeFloatLE(cx, offset); offset += 4;
    buffer.writeFloatLE(cy, offset); offset += 4;
    buffer.writeFloatLE(cz, offset); offset += 4;

    buffer.writeUInt16LE(0, offset); offset += 2;
  }

  return buffer;
}

// ---------- Live Browser WebSocket Bridge ----------

// started at the end of this file; several MCP servers share the port (see liveBridge.js)
let bridge = null;
const callBrowser = (method, params = {}, timeoutMs = 10000) => bridge.call(method, params, timeoutMs);

// ---------- Syntax Guide ----------

const HEDRA_GUIDE = `# Hedra DSL — Quick Reference (Polyhedra Studio)

## Directives (CFDG3 style)
POLYHEDRA::base = TruncatedIcosahedron   # Any ID from search_polyhedra (792 solids)
POLYHEDRA::dual = true                   # Optional: compute exact dual polyhedron
POLYHEDRA::stand = face                  # Optional: rotate so that it stands on its most stable face (or: edge, vertex)
POLYHEDRA::morph = Octahedron, 0.5       # Optional: the polyhedron on its way to another one (a catalogue id, or dual), from 0 (the base) to 1. Both must be convex. mode: truncate (a polyhedron and its dual: cube, cuboctahedron, octahedron) or blend (Minkowski sum, any convex pair); by default truncate when possible, else blend. Computed after dual, before stand and scale.
POLYHEDRA::unfold = 0.5                  # Optional: the polyhedron opened flat, as a net, from 0 (closed) to 1 (flat). Each face carries its decoration along and becomes a closed plate (printable). It opens at the top: the bottom face is made level and stays in the middle, so once flat the outside of the faces is underneath and the view from above shows their backs (frame() is seen from both sides). Computed last; up/down/side are those of the closed solid. Convex solids never overlap once flat, others may. A net is much wider than its solid: camera(target: auto) frames it.
POLYHEDRA::scale = 1, 0.7, 2.5           # Optional: stretch along x, y (vertical), z, after stand. Faces stay flat; up/down/side follow the stretched normals; e and len: classes stay those of the unstretched solid, a follows the stretched face. The model grows: camera(target: auto) frames it.
POLYHEDRA::seed = 42                     # Optional: deterministic PRNG seed (int or word)
PALETTE::noel = #1e3a5f, #fbbf24, #f43f5e # Optional: named reusable color palette
MATERIAL::or = metalness: 0.96, roughness: 0.12 # Optional: custom PBR material (also built-ins: matte|satin|ceramic|metal|brushed|glass|frosted|emissive)
MATERIAL::paint = roughness: 0.3, chips: 0.1, rust: 0.3 # Optional surface textures, also on material(...): grain 0-1 (polystyrene beads), chips 0-1 (chipped paint over metal), rust 0-1, textureScale 0.2-5. Kept in GLB/Blender, not in STL/OBJ.
MATERIAL::oak = roughness: 0.5, wood: 0.7, figure: 0.4 # Optional wood, tinted by color(...): wood 0-1 (veins), figure 0-1 (straight to wavy), knots 0-1, aged 0-1 (splits, worm holes), textureAngle 0-180; on wood, grain carves the veins.
VIEW::hide_body = true                   # Optional: hide faces (view & export)
VIEW::hide_edges = true                  # Optional: hide edges (view & export)
VIEW::hide_vertices = true               # Optional: hide vertices (view & export)
STL::size = 80                           # Target bounding diameter in mm
BLENDER::smooth = true                   # Smooth normals for GLB/OBJ export
PHOTO::samples = 64                      # Optional: samples per pixel of the studio's path-traced still (Photo button), before denoising; default 64, more is cleaner and slower
FILM::size = 1080                        # Optional: the smaller side of the film in pixels (720 by default). Also used by hedra build --render film.mp4 without --width/--height
FILM::samples = 32                       # Optional: the same for each image of a film made again in photo quality (◉ Photo quality in the film player); default 32
camera(azimuth: 35, elevation: 28, distance: 4.1, target: [0, 0.2, 0], roll: -20, focal: 35)   # Optional, one per model: where the camera stands, put on the view when the model loads, in the film, the photo and the GLB/Blender export. azimuth (degrees around the vertical), elevation (degrees, -85 to 85), distance (in model radii) place it around target, the point looked at ([x, y, z], the origin by default); roll tilts it about its line of sight (degrees, positive: leans right); focal is the focal length in mm on a 24 mm high sensor, as in Blender (31.3 by default, i.e. a 42° field; 50 sees as the eye, 85 is a telephoto); format is the shape of the picture, film and photo alike: square (default), wide (16:9) or tall (9:16), also for hedra build --render (a still image: 1024 px on its smaller side) without --width/--height. Every setting is optional
camera(target: auto)                     # Optional: target: auto looks at the middle of what was built and, without distance, stands just far enough to see it all: use it when a rule builds far from the origin
camera(position: [3, 2, 4], target: [0, 0.2, 0])   # Optional: position [x, y, z] puts the camera there instead of azimuth, elevation and distance (never with them). live_status gives the view's own framing (azimuth, elevation, distance, target, roll) to copy into camera(…); the Keep this view button (Camera part of the designer) writes it too. The old CAMERA::azimuth = … lines are still read (CAMERA::fov becomes focal), never mixed with camera(…); so is FILM::format, never with camera(format: …)
ANIM::frames = 96                        # Optional: images of the video made by \`hedra build x.hedra --render x.mp4\` (.mp4, .webm, .gif); default 96
ANIM::fps = 24                           # Optional: images per second; default 24
ANIM::turn = 360                         # Optional: the whole polyhedron turns on itself about the vertical, this many degrees over the animation (positive: anticlockwise seen from above); camera and lights stay put. Or the angle as an expression of t: ANIM::turn = ease_in_out(-90, 0) starts a quarter turn away and comes to rest on the studio's view
ANIM::hue = ease_in_out(-180, 0)                # Optional: the hue of every colour of the model turned, in degrees, as ANIM::turn turns the model (the pedestal and the table keep theirs)
ANIM::loop = true                        # Optional: for a looping video, t stops one step before 1 (the last image is not a copy of the first)

## Seeded random expressions (usable on any numeric or color parameter)
  rand(min, max)       # Per-element uniform random in [min, max]
  rand_all(min, max)   # Global (whole polyhedron) uniform random in [min, max]
  base +- delta        # Centered per-element jitter in [base - delta, base + delta]
  pick(paletteName)    # Per-element random pick from PALETTE::paletteName
  pick(a, b, c)        # Per-element random pick from inline list (numbers or #hex colors)
  pick_all(...)        # Global random pick (same value for all elements of the polyhedron)
  spread(palette) or spread(a, b, c)  # Like pick, but neighbouring elements get different values. Two spreads with lists of equal length agree on the index (e.g. dark face + matching light engraving)

## Adjusting a colour (relative, as in CFDG), in color(...): color(#e8a33d, hue: 30, sat: -0.2, bright: 0.5, chroma: -0.5)
  hue: 30          # turns the hue by 30 degrees round the colour wheel
  sat: -0.5        # HSB saturation: negative, towards 0 by that fraction (-1: grey, lighter than the colour); positive, towards 1 by that fraction of what is left
  bright: -0.4     # HSB brightness, same rule: -1 black, 1 full power without turning white
  chroma: -1       # OKLCH chroma at constant lightness and hue: -1 the grey of the same lightness, 1 the most vivid colour of the screen
  color(bright: -0.4)   # without a colour: the current colour of the rule, darker. Order: hue, sat, bright, chroma
    # With t: color(#F5B98E, hue: ease_in_out(-150, 0)) comes round the wheel to its colour; color(#2f6bd6, chroma: t - 1) rises from the grey of the same lightness. A grey has no hue: start from the colour and desaturate it
  frame(innerColor: color(bright: -0.5))    # in a colour parameter (color, sideColor, innerColor…): the current colour of the rule adjusted, or color(#hex, hue: …). Also in the lists of stepColor and cornerColor: stepColor: cycle(color(bright: -0.4), color(sat: -0.5))
  PALETTE::warm = #e63946, #f4a261, hue: ease_in_out(-180, 0)   # settings after the colours of a palette: every colour of it adjusted
  color(hsb(220, 0.7, 0.84))   # a colour by hue (degrees), saturation and brightness (0 to 1), as in CFDG: wherever a colour goes, palettes included; its numbers may use t (not in a palette)

## Animation: t, from 0 (first image) to 1 (last), in any operation parameter
  extrude(height: 0.1e + 0.3e * t)          # arithmetic: + - * / ^, parentheses, pi, sin, cos, abs, min, max, sqrt (radians). A unit (e, a) applies to the whole result
  extrude(height: linear(0.1e, 0.3e))         # from a to b at constant speed; linear(a, b, 0.2, 0.6): only between t = 0.2 and 0.6
  extrude(height: ease_in_out(0.1e, 0.3e))         # the same, starting and stopping gently (also with a window); ease_in: gentle start, sharp stop; ease_out: sharp start, gentle stop. These four names are the only ones (ramp and ease no longer exist)
  corners(outset: pingpong(0, 0.2e))        # from a to b and back
  extrude(scale: wave(0.8, 1.2, 3))         # there and back gently, 3 times (once by default)
  color(linear(#e63946, #457b9d))             # colours in all of these
  extrude(height: rand(1.2e, 2.8e) * ease_in_out(0.02, 1, 0, 0.4))   # a draw (rand, rand_all, pick, pick_all of numbers) inside: drawn once per element, as alone; the same draw written twice is the same number
  MATERIAL::bois = wood: ease_in_out(0, 1, 0.15, 0.75)   # material settings animate too (and palette settings)
ANIM::hue = ease_in_out(-180, 0, 0, 0.85)          # turns the hue of every colour of the model, not of its pedestal and table, in degrees (a number alone: that many degrees over the animation, like ANIM::turn)
POLYHEDRA::scale = 1, ease_in_out(0.3, 1), 1       # stretches the whole polyhedron over the animation (here it unfolds upwards): each number may be an expression of t, kept between 0.05 and 20. up/down/side follow the stretched faces, so a slanted face may change rule along the way
POLYHEDRA::morph = Octahedron, ease_in_out(0, 1)   # turns the polyhedron into another one over the animation. Faces appear and vanish on the way, but each keeps the kind it has in the polyhedron it comes from, so no rule changes: give a rule to the kinds of both (cube to octahedron: 4 and 3, never 8 or 6), or face(*). In a blend, the faces that come from neither are face(4). The lengths of a small face grow with it.
POLYHEDRA::unfold = ease_in_out(0, 1)              # opens the polyhedron flat over the animation (ease_in_out(1, 0) closes it). With an animated morph, the net stays the same all along
camera(azimuth: 35 + 360 * t, target: auto)  # moves the camera: azimuth, elevation, distance, roll, focal and each number of target or position (target: [0, ease_in_out(0, 0.5), 0]) take an expression of t. Here it goes round the model, which stays still under its lights (with ANIM::turn, the model turns). target: auto is measured once, on the first image
studio(bright) {                            # the studio around the model, one per model: classic (the usual one, the default) or bright (that of the construction game: reflections 1, warmer key light, no rim light). Writing studio(…) fixes the background and the reflections, whatever the theme of the interface; without it, they follow the theme
  light(key, azimuth: 360 * t, elevation: 43, intensity: 1.2, temperature: 5600)   # a lamp: key (main), fill or rim (from below behind, view only). azimuth, elevation (degrees) and distance (model radii, 1.5 to 40), or position: [x, y, z] instead of all three; size, the width of its panel in model radii (2.8 for key, 3.6 for the others: larger, softer shadows); distance and size are seen in ◉ Photo, the photo-quality film and Blender, the view's lamps having neither (the light at the centre of the model stays the same, whatever the distance); intensity, 1 being that of the classic studio (0 is dark, the studio around still gives a little light); temperature in kelvins (2700 a bulb, 6500 an overcast sky) or color: #bae6fd, not both; light(rim, off) puts one out. Each value takes an expression of t: color: linear(#fff8ee, #ff8a3d)
  ambient(sky: #e0f2fe, ground: #1e293b, intensity: 1)   # the light that comes from everywhere: its colours from above and from below
  reflections(0.7)                          # how much of the studio plastics reflect: 0.42 in classic, 1 in bright. The setting that brightens most (it lightens the shadows), at the cost of paler colours
  background(#eef2f7)                       # the colour behind the model
  box(color: #d9cfc0, walls: 3)             # a photo studio box (cyclorama) instead of a place: a floor and a wall joined by a curve, no edge, fading into the background towards their borders; walls: 3 adds both sides. The wall stands behind the model, facing the camera of the code; the floor lies under the socle or the foot of the table (else a little under the model) and takes its shadow; a model stood on a face (POLYHEDRA::stand) or unfolding lies on it, as on a table, its net opening in the middle; a table there has the shapes of a table in a place. Its colour is the background's by default; in the view its floor also lights the model from below (the ground colour of the ambient light, unless ambient(ground: …) is written); material (a material name, matte by default), size (width and depth, 6), height (of the wall above the floor or the table, 3), curve (radius between floor and wall, 1), all in model radii, and turn (degrees) set it; none follows t; hidden: 1 hides it everywhere and keeps its settings. View, film, ◉ Photo, GLB and Blender show it; STL and OBJ ignore it; never with place(…)
  place(meadow, turn: 90, light: 1.5, blur: 0.1)   # instead of the background, a real place photographed all around: meadow (sun), chapel, cave, greenhouse (soft light), snow; or any panorama (HDRI) of Poly Haven by the address of its page, e.g. https://polyhaven.com/a/venice_sunset (downloaded; the strength of its light is estimated, correct it with light:). The place lights the model and is reflected in it; the studio lamps go out, except one that a light(…) sets. A table is then round, on a foot that stands on the ground of the place; table(wide) { … } goes from one side of the image to the other instead (good for a close view); table(straight) too, with a straight edge behind the model; edge: 3 sets the distance from the model to the edge, in model radii (1.1 to 12, any shape), turn: 10 slants the straight edge; with a socle and no table, the model stands on the ground of the place, which takes its shadow (good outdoors: meadow, snow). turn (degrees), light (strength, default 1) and blur (0 sharp to 1) take an expression of t
}                                           # the old lines LIGHT::key_… and BACKGROUND::… are still read (LIGHT:: intensities 2.4 and 1.1 are 1 here), never with studio(…)
    # The model is recomputed for each image; the studio shows the time of its slider under the view (t = 0 at first; its ▶ plays the animation in the view), every tool here shows t = 0 (hedra --time 0.5 builds another time). Draws (rand, pick, spread) do not change with t
    # Scale, camera and lights are those of the first image, unless camera(…) or studio(…) changes them. Animation is for rendering: an STL is made at one time
    # Render: hedra build x.hedra --render x.mp4 [--frames 48 --fps 24 --width 1024 --samples 32]; one Blender renders every image (a few seconds each), ffmpeg writes the video
    # In the studio, the ▶ Film button makes the film in the browser with the 3D view (seconds, no Blender), seen from the camera of the code (camera(…), fixed or moving), else framed on the first and last image, and saves an MP4. A model without t gets the standard film: the bare base polyhedron grows into the model (faces, then edges, then vertices), colours coming round the wheel; an almost flat model assembles from detached faces
    # The film player's ✎ Film code button writes the standard film into the model's code (every value an ease_in_out(…) from its start to its end, ANIM::turn and ANIM::hue), to change by hand
    # The film player's ◉ Photo quality button makes the same film again path-traced on the graphics card (one to a few seconds per image, no Blender)

## Rules drawn at random
  face(4) { ... }  face(4, weight: 3) { ... }
    # The same selector written several times: each element gets ONE of these rules, drawn with the seed (weight: 1 by default). They never add up: put all the operations of a face in one rule
    # An empty rule leaves the face bare; hide() removes it. Same for edges(weight: 2) and vertices(5, weight: 2)

## Reusable shapes
  shape bud { inset(0.2) extrude(height: 0.2e, scale: 0.7) pyramid(0.3a) }
  face(3) { color(#F9C450) bud() }   face(4) { color(#E8556D) bud() }
    # A named list of operations; each call bud() is replaced by its content. No parameters, no recursion; a shape may call another one
    # Written several times (shape bud(weight: 3) { ... }), it has variants: each call draws one. Works in edges and vertices too

## Relative lengths (the model keeps its proportions when the base polyhedron changes; prefer them to plain numbers)
  0.2e   # 0.2 x the mean edge of the polyhedron. Face, edge and vertex rules
  0.8a   # 0.8 x the apothem of the face (distance from its center to its sides). Face rules only
    # Lengths: height, depth, thickness, outset, radius, bevel, spacing, major, minor, arc, extend. Plain numbers are fractions of the polyhedron's radius
    # scale, baseScale, holeScale (faces, not engrave): how far the sides move out (+0.1e) or in (-0.1e). ratio (inset, hollow, frame): width of the border
    # Also in draws: rand(0.1e, 0.2e), 0.2e +- 0.05e, pick(0.1e, 0.3a). Same unit on both ends
    # One face(*) rule is then enough for all faces: face(*) { inset(0.1e) pyramid(height: 0.8a) }

## Cutting and combining (face, edge and vertex rules)
  begin()           # the next operations start again from the base face (edge, vertex) and add separate solids
  begin(subtract)   # same, but the shapes that follow are removed (real boolean cut) from the shapes before it on the same face; if those are joined to the body, the body is cut
  begin(subtract, from: all)   # the shapes that follow are removed from the whole model (body, faces, edges, vertices), except from the shapes placed after the next begin() on the same element
    # e.g. a button in a well at each vertex: vertices { begin(subtract, from: all) extrude(sides: 24, radius: 0.15e, outset: -0.15e, height: 1e) begin() extrude(sides: 24, radius: 0.1e, outset: -0.2e, height: 0.2e) }
    # To cut right through, the cutter must stick out on both sides, e.g. extrude(outset: -0.1, height: 0.4, scale: 0.7, baseScale: 0.7). The walls of the hole take the colour of the cutter

## Several colors on one operation
  stepColor: cycle(#a, #b) | gradient(#a, #b, ...) | pick(palette) | spread(palette)
    # One color per step on the sides of extrude, twist, frame, pyramid and prism (6 steps by default if neither steps nor twist). gradient() needs #rrggbb or hsb() colors. gradient(#a, #b, space: hsb) mixes in hue, saturation and brightness (no grey in the middle), the hue by the shortest way, or path: up (increasing hue: red, yellow, green…) or path: down
  cornerColor: spread(palette) | pick(palette) | cycle(...) | gradient(...)
    # Face rules only (extrude, twist, frame, pyramid): each corner of the face takes the color of its vertex, the same on all faces around it. The operation becomes a detached solid
    # Draws may be nested: cornerColor: cycle(spread(#c2327a, #e08a1e, #4f6fc0), spread(#f3b4d2, #f7d9a6, #b9c8ee)) = one hue per vertex, striped with its light version
    # vertices(*) { color(spread(...)) } with a list of the same length gets the matching color

## Oriented rules (vertical = +Y; add POLYHEDRA::stand = face so that the model stands upright)
  face(up) | face(4, down) | edges(up) | edges(3, 4, side) | vertices(down)
    # up / down: outward normal within 80 degrees of the vertical. side: within 10 degrees of the horizontal. Custom angle: edges(up: 45)
    # An oriented rule REPLACES the general rule on its elements: repeat the general operations in it

## Face rules: face(N) { ... } or face(*) { ... }
  # Star faces {n/d}: face(8/3) octagrams, face(5/2) pentagrams, face(10/3) decagrams. face(8) still covers the 8-cornered faces that have no face(8/3) rule.
  # One face: face(5/2, n: 3) targets face number 3 only, face(4, n: 2, 5) faces 2 and 5 (numbered from 1, in the order of the base polyhedron). A numbered rule wins over every other rule, oriented ones included, and REPLACES them on its faces: repeat their operations, or put them in a shape. To find a number: get_polyhedron_topology with faces: true (and the code, for its stand and scale) lists each face with its n, centre and normal; the face on top has the largest normal y. In the studio, a click on a face gives its number
  color(#38bdf8)
  frame(thickness: 0.12, ratio: 0.34, outset: 0.025, scale: 1.0, backScale: 1.0, holeSides: 6, holeScale: 0.6, holeTwist: 0, roll: 0, twist: 0, steps: 1, round: 2, roundSize: 0.25, bevel: 0.015, bevelSteps: 6, color: #38bdf8, innerColor: #0369a1)   # a hole turned (holeTwist) or with its own sides (holeSides) is made smaller if it would touch the sides of the face
  extrude(height: 0.2, scale: 0.7, baseScale: 1.0, outset: 0, roll: 0, twist: 20, steps: 6, round: 0, bevel: 0.01, color: #f59e0b)
    # fillet: 0.04e rounds the outward corners with true arcs of that radius (inward corners, as in stars, stay sharp). Rounded plate: extrude(anchor: center, outset: 0.015e, height: 0.05e, bevel: 0.02e, fillet: 0.05e)
    # Made apart (outset ≠ 0, anchor ≠ out, baseScale ≠ 1, roll, round, fillet, bevel, cornerColor, stepped): a separate closed solid. The next operations go on on its top, leaving the face of the polyhedron alone (e.g. extrude(outset: 0.2e, height: 0.3e) pyramid(height: 0.4e)). After a begin(), each operation starts again from the base face
  extrude(height: 0.8e, scaleX: 0.1, scaleY: 0.6)  # scaleX / scaleY (face rules, extrude and twist): the top scale along each axis of the face, in place of scale. x: the horizontal of the face (on a face lying flat, the x axis of the scene); y: up the face. A flat fin, a wing, a blade. The axes turn with roll and the twist
  extrude(height: 0.5e, scale: 0.3, steps: 5, stepped: true)  # stepped: a staircase of straight slabs (first one at baseScale, last one at scale and twist) instead of a slope; a separate closed solid
  pyramid(height: 0.25, baseScale: 1.0, outset: 0, roll: 0, twist: 0, steps: 8, round: 0, color: #f43f5e)
  scatter(form: sphere|cone|cylinder|dome, count: 7, radius: 0.05e, height: 0.2e, sides: 8, stretch: 1, scale: 1, outset: 0, seed: 1, color: pick(#2f6b2f, #4c8b3a))
    # scatter: count pieces in places drawn at random on the face, each as far as possible from the others and from the rim (no overlap while the face has room). Each piece draws its own rand()/pick() values. The places depend only on the face, count and seed: two scatter with the same count and seed fall in the same places (trunks, then crowns with outset: scatter(count: 9, form: cylinder, radius: 0.03e, height: 0.15e, seed: 2) scatter(count: 9, form: cone, radius: 0.09e, height: 0.4e, outset: 0.12e, seed: 2)). The sphere is half sunk; height defaults to two radii (one for dome). A negative height (cone, cylinder, dome) hollows the face (craters, windows), as does begin(subtract). Face rules only. The face is not moved
  dome(height: 0.4e, profile: 2, overhang: 0, circle: 0.5, top: 0, slope: 90, steps: 12, color: #e63946, stepColor: gradient(#e63946, #f1faee))
    # dome: the face swells into a dome that follows its outline, a separate closed solid (smooth). profile 2 = ellipsoid cap, < 2 pointed, > 2 flattened (0.5–8). overhang 0–2: wider than the face, a mushroom cap (put it on an extrude stem). circle 0–1: the outline turns into a circle as it rises. top 0–0.95: a flat top, as a share of the width, on which the next operations go on; with top 0 (a point) nothing can follow. slope 5–90: the angle with the face at the rim, 90 upright, low for a face barely swollen as if under pressure (e.g. face(*) { dome(height: 0.1e, slope: 25) }); without overhang, and a tall dome cannot have a very low slope. height < 0: a hollow cut into the face; deep hollows on neighbouring faces cut the edges loose, so inset first. Face rules only
  hollow(ratio: 0.2, depth: 0.15, scale: 0.85, outset: 0, roll: 0, twist: 0, steps: 1, bevel: 0, innerColor: #1e293b)
  inset(0.2)
  engrave(motif: <name>, mode: relief|carve|through, depth: 0.035, scale: 0.75, fit: face, rotate: 0, outset: 0, color: #f59e0b)
    # Symmetric motifs: rosette|star|sun|rings|spiral|flower. Centered: snowflake_1..snowflake_6|circle|heart|gear|moon|clover. Imported: svg:<name>
    # mode: through pierces the whole piece (no depth needed). radius: 0.1e = exact size, instead of scale. x, y: 0.1e move the motif. place: corners, or place: sides with count: 2 (per side), repeats it; x is then outwards, so x: -0.2e brings it inside
    # e.g. holes near the corners of a plate: extrude(outset: 0.02e, height: 0.1e) engrave(motif: circle, mode: through, radius: 0.08e, place: corners, x: -0.2e)
    # tile: 0.25e repeats the motif (also svg:<name>, page against page) all over the face, that far apart, cut at its outline; scale then defaults to 1: copies touch
    # symmetry (with tile): one of the 17 wallpaper groups, which turns and mirrors the copies: p1 (default, side by side), p2, pm, pg, cm, pmm, pmg, pgg, cmm, p4, p4m, p4g, p3, p3m1, p31m, p6, p6m; at scale 1 they are as big as they can be without overlapping
    # fit: face (optional): scale 1 covers the whole face, cut at its outline. Without it: scale 1 = inscribed circle, up to 3, never cut
    # A carve after a relief also cuts that relief: a crater and its rim, e.g. engrave(motif: circle, mode: relief, scale: 0.8, depth: 0.08) engrave(motif: circle, mode: carve, scale: 0.5, depth: 0.08)
    # Textures, always covering the face (scale = mesh size): weave_warp + weave_weft, bricks_a..bricks_d, studs, checker, stripes, hexagons
  corners(radius: 0.032, outset: 0, stretch: 1.0, segments: 12, color: #fde047)
    # stretch: along the normal of the face (above 1 a drop, below 1 a flat disc). Centred on the corner, each sphere is half sunk in the body: outset brings it out
  open()

## Edge rules: edges { ... } | edges(5, 6) | edges(5, *) | edges(len: 1) | edges(all)
  tube(radius: 0.022, segments: 10, arc: 0, extend: 0, color: #e2e8f0)   # joint: miter (tube, prism; not with arc or outset) cuts the bars cleanly where they meet, no vertex sphere needed
  prism(sides: 4, radius: 0.03, star: 0.65, aspect: 1.0, round: 0, roll: 0, twist: 180, steps: 14, midScale: 0.7, arc: 0.04, extend: 0.01, color: #f59e0b)   # joint: round rounds the ends (beams)
  beads(count: 5, spacing: 0.055, radius: 0.024, midScale: 1.35, stretch: 1.1, margin: 0.14, arc: 0, segments: 12, color: #fbbf24)
  rings(count: 5, major: 0.032, minor: 0.01, align: radial|chain|flat, roll: 0, altRoll: 90, arc: 0, color: #38bdf8)
  spikes(count: rand(1, 3), radius: 0.03, height: 0.2, vary: 0.5, sides: 6, margin: 0.14, direction: down, color: #bfe3f5)   # icicles; with stand, they stop above the ground
  engrave(motif: circle, mode: relief|carve|through, radius: 0.015, count: 3, margin: 0.2, around: 0, x: 0, y: 0, depth: 0.03)   # on the shapes written before it, e.g. holes across a bar; around: 90 = on its side
  # Every edge operation accepts outset: 0.05, direction: out|up|down to shift the whole piece (snow: outset + direction: up)
  chain(count: 5, major: 0.032, minor: 0.01, arc: 0.03, color: #38bdf8)
  none()

## Vertex rules: vertices { ... } | vertices(3) | vertices(3, 4, 4, 5) | vertices(all)
  engrave(motif: circle, mode: relief|carve|through, radius: 0.02, depth: 0.03, x: 0, y: 0)   # on the shapes written before it, e.g. a hole through a sphere
  sphere(radius: 0.04, segments: 14, stretch: 1.0, outset: 0, color: #fbbf24)
  frame(sides: 5, radius: 0.12, thickness: 0.05, ratio: 0.35, outset: 0, round: 2, bevel: 0.01, color: #f59e0b)
  extrude(sides: 5, radius: 0.1, height: 0.07, scale: 0.85, outset: 0, bevel: 0.01, color: #38bdf8)   # star: 0.15..2 gives a star with <sides> points
  pyramid(sides: 5, radius: 0.09, height: 0.15, twist: 20, outset: 0, direction: out|up|down, color: #fde047)   # direction: also on sphere, frame, extrude, twist

## What the model stands on: socle (a pedestal) and table
socle(round, size: 1.2) {  # round (default) | square | hexagon | octagon | a number of sides 3-64 | face (outline of the face it rests on)
  color(#f1efe9)
  material(default, marble: 0.6, roughness: 0.15)
  extrude(height: 0.12a, bevel: 0.05a)
}
table {
  color(#c8995f)
  material(default, wood: 0.7, figure: 0.45)
}
  # One block of each at most; the object is there when its block is. The socle is a thin plate (height: its thickness, default 0.08 of the distance from its centre to its sides; size: 1 = a little wider than what it carries) whose top takes every face operation. Relative lengths in a (centre to sides of the socle), never e. Examples: black plastic cap: socle(square, height: 0.02) { color(#111111) material(satin) extrude(height: 0.28a, scale: 0.8) }; steps: inset(0.12) extrude(height: 0.1a) inset(0.15) extrude(height: 0.1a); cradle for a tip: inset(0.3) extrude(height: -0.3a), the tip goes down into it.
  # The table takes color and material only.
  # With either, the model rests: as POLYHEDRA::stand says, else on its most stable side. STL: socle fused, STL::size stays the model's diameter, the table never in it. GLB/Blender: both. ANIM::turn turns the socle with the model, not the table. camera(target: auto) frames the model and its socle.
`;

function readSvgMotifs(program, dir) {
  const out = {};
  for (const motif of listProgramMotifs(program)) {
    const name = motif.replace(/^svg:/, '');
    const file = path.join(dir, `${name}.svg`);
    if (motif.startsWith('svg:') && /^[\w-]+$/.test(name) && fs.existsSync(file)) {
      out[name] = parseSVGToNormalizedShapes(fs.readFileSync(file, 'utf8'));
    }
  }
  return out;
}

// ---------- MCP Server Setup ----------

const server = new Server(
  { name: 'polyhedra-studio', version: '0.1.0' },
  { capabilities: { tools: {} } }
);

const SVG_DIR_ARG = {
  type: 'string',
  description: 'Absolute path of the folder holding the <name>.svg files of the svg:<name> motifs used by the code.',
};

const TOOLS = [
  {
    name: 'hedra_syntax_guide',
    description: 'Return the complete Hedra DSL syntax reference (directives, face/edge/vertex operations, engrave motifs). Call this first before writing Hedra scripts.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'search_polyhedra',
    description: 'Search the 792 McCooey polyhedra catalog by keyword, face side count, or category.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Substring to match against polyhedron ID, name, or category (e.g. "truncated", "snub", "catalan", "dodeca").' },
        category: { type: 'string', description: 'Optional category filter (e.g. "Platonic", "Archimedean", "Catalan", "Johnson").' },
        limit: { type: 'number', description: 'Max results to return (default 20, max 100).' },
      },
    },
  },
  {
    name: 'get_polyhedron_topology',
    description: 'Return the exact topological summary (face types, edge types, vertex degrees) of a polyhedron so you know which face(N), edges(...), and vertices(...) selectors exist. With faces: true, also list every face with its number (for face(N, n: …)), its kind, its centre and its outward normal: pass the Hedra code to get them as in its scene (stand, scale), to pick, say, the face on top (largest normal y).',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Polyhedron ID (e.g. "TruncatedCube", "Dodecahedron", "LsnubDodecahedron"). May be left out when code is given.' },
        dual: { type: 'boolean', description: 'If true, summarize the dual polyhedron instead.' },
        code: { type: 'string', description: 'Optional Hedra code: its POLYHEDRA::base, dual, stand and scale are used, so that the faces are numbered and placed as in its scene.' },
        faces: { type: 'boolean', description: 'If true, add the list of faces: { n, kind, centre, normal }. y is the vertical.' },
        kind: { type: 'string', description: 'With faces: only the faces of this kind, e.g. "6" or "5/2".' },
      },
    },
  },
  {
    name: 'validate_hedra',
    description: 'Parse a Hedra script, build its 3D mesh and report facts about its STL: closed volume or not (looseTriangles written as they are), separate pieces, closed cavities, triangles of a piece that cross each other, triangle count, volume (mm³), optional physical pose stability, and idleMaterialSettings: material settings that have no effect (knots without wood, rust without chips…). printable = closed, no crossing triangles, one piece: a structural check, not a promise that it prints well (walls, overhangs and material are for the slicer).',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Hedra DSL source code.' },
        svgDir: SVG_DIR_ARG,
        diameterMM: { type: 'number', description: 'Target bounding diameter in mm (defaults to STL::size or 80).' },
        pose: { type: 'string', enum: ['free', 'resting', 'hanging'], description: 'Physical pose to evaluate (default: "resting" when the code has a socle or a table block, else "free").' },
      },
      required: ['code'],
    },
  },
  {
    name: 'export_stl',
    description: 'Compile a Hedra script into a binary STL file on disk (Z-up when pose is resting/hanging), fused by Manifold-3D. It is a raw mesh: pieces that pass through themselves (star polyhedra, plates on star faces) are not repaired, and what cannot be fused is written as it is (looseTriangles). Check it in a slicer, or repair it (MeshLab, Blender), before printing.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Hedra DSL source code.' },
        svgDir: SVG_DIR_ARG,
        outputPath: { type: 'string', description: 'Absolute or workspace-relative path for the .stl file.' },
        diameterMM: { type: 'number', description: 'Target diameter in mm (defaults to STL::size or 80).' },
        pose: { type: 'string', enum: ['free', 'resting', 'hanging'], description: 'Physical pose mode (default: "resting" when the code has a socle or a table block, else "free"). The socle is fused with the model; the table is never in the STL.' },
        withRing: { type: 'boolean', description: 'Add a watertight hanging ring when pose is "hanging".' },
      },
      required: ['code', 'outputPath'],
    },
  },
  {
    name: 'live_status',
    description: 'Check if a Polyhedra Studio browser tab is connected via the live WebSocket bridge, and read its current Hedra code, document name, active pose and camera (position, target, up, and as the framing of camera(…): azimuth, elevation, distance, roll).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'live_set_hedra',
    description: 'Push Hedra DSL code directly into the open Polyhedra Studio browser tab, updating the 3D viewport and visual designer in real time.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Hedra DSL source code to load into the live studio.' },
        saveAs: {
          type: 'string',
          description: 'Optional model name to save into browser localStorage (also selectable in "My Models").',
        },
        svgDir: SVG_DIR_ARG,
      },
      required: ['code'],
    },
  },
  {
    name: 'live_list_models',
    description: 'List the models saved in the open Polyhedra Studio browser tab ("My Models", kept in its localStorage), most recent first, with their name and Hedra code. To change one, push the new code with live_set_hedra and saveAs set to its name: it is saved over it.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'live_set_view',
    description: 'Adjust the live 3D viewport camera, physical pose, or display layers in the open browser tab. azimuth, elevation and distance turn the camera around the point it looks at and set it upright; position, target and up (as live_status gives them) put back an exact camera, tilt included (a tilted one turns free rotation on). Returns the camera as it ends up.',
    inputSchema: {
      type: 'object',
      properties: {
        azimuth: { type: 'number', description: 'Camera horizontal angle in degrees (0-360).' },
        elevation: { type: 'number', description: 'Camera vertical angle in degrees (-85 to 85).' },
        distance: { type: 'number', description: 'Camera distance from the point looked at (default ~4.0).' },
        position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'Exact camera position [x, y, z], applied after azimuth/elevation/distance.' },
        target: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'Point the camera looks at [x, y, z].' },
        up: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'Camera up vector [x, y, z]: [0, 1, 0] is upright, anything else tilts it.' },
        pose: { type: 'string', enum: ['free', 'hanging'], description: 'free: as the code says, resting when it has a socle or a table block; hanging: hung by a vertex.' },
        withRing: { type: 'boolean', description: 'Toggle hanging ring (hanging pose).' },
        wireframe: { type: 'boolean', description: 'Toggle wireframe overlay.' },
        smooth: { type: 'boolean', description: 'Toggle smooth shading in viewport.' },
        axes: { type: 'boolean', description: 'Toggle XYZ axes gizmo.' },
        autoRotate: { type: 'boolean', description: 'Toggle turntable auto-rotation.' },
        night: { type: 'boolean', description: 'Night preview: lamps turned down to moonlight as in the Blender render with --lighting night; emissive materials (windows, lamps, neon) light the model through a few point lights.' },
        renderColors: { type: 'boolean', description: 'Soft tones (AgX): softens vivid colours in the view, the photo and the film, as the Blender render always does, instead of showing them bright. Changes neither the light nor the glass.' },
      },
    },
  },
  {
    name: 'live_screenshot',
    description: 'Capture a PNG screenshot of the live Three.js 3D viewport (optionally rotating the camera first) so you can visually inspect the polyhedron.',
    inputSchema: {
      type: 'object',
      properties: {
        azimuth: { type: 'number', description: 'Optional camera horizontal angle in degrees before capture.' },
        elevation: { type: 'number', description: 'Optional camera vertical angle in degrees before capture.' },
        distance: { type: 'number', description: 'Optional camera distance before capture.' },
      },
    },
  },
  {
    name: 'live_export_glb',
    description: 'Export the model of the open browser tab as a .glb, exactly as its GLB button does (the model as seen, its pose, the camera of the view and the lights), and write it to disk. Render it with scripts/export_blend.py; the result says which theme the studio shows.',
    inputSchema: {
      type: 'object',
      properties: {
        outputPath: {
          type: 'string',
          description: 'Absolute or workspace-relative path of the .glb file, or of a folder: the file then takes the name the studio gives it (<base>.glb, <base>_pose.glb…).',
        },
      },
      required: ['outputPath'],
    },
  },
];

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args = {} } = req.params;

  try {
    if (name === 'hedra_syntax_guide') {
      return { content: [{ type: 'text', text: HEDRA_GUIDE }] };
    }

    if (name === 'search_polyhedra') {
      const catalog = getCatalog();
      const q = String(args.query || '').trim().toLowerCase();
      const cat = String(args.category || '').trim().toLowerCase();
      const limit = Math.max(1, Math.min(100, Number(args.limit || 20)));

      const matches = Object.values(catalog.entries).filter((e) => {
        if (cat && !String(e.category || '').toLowerCase().includes(cat)) return false;
        if (!q) return true;
        return (
          e.id.toLowerCase().includes(q) ||
          String(e.name || '').toLowerCase().includes(q) ||
          String(e.label || '').toLowerCase().includes(q) ||
          String(e.category || '').toLowerCase().includes(q)
        );
      });

      const slice = matches.slice(0, limit).map((e) => ({
        id: e.id,
        name: e.name,
        category: e.category,
        vertices: e.vertexCount,
        faces: e.faceCount,
        sides: e.sides,
      }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ totalMatches: matches.length, returned: slice.length, results: slice }, null, 2),
          },
        ],
      };
    }

    if (name === 'get_polyhedron_topology') {
      let poly;
      if (args.code) {
        const program = parseDSL(args.code);
        poly = workingPolyhedron(loadBase(program), program);
      } else {
        if (!args.name) throw new Error('get_polyhedron_topology: give name or code.');
        poly = loadPolyhedronById(args.name);
        if (args.dual) poly = computeDual(poly);
      }
      const summary = summarizePolyhedron(poly);
      if (args.faces) {
        const kind = args.kind === undefined ? null : String(args.kind).trim();
        summary.faces = listFaces(poly).filter((f) => kind === null || String(f.kind) === kind);
      }
      return { content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }] };
    }

    if (name === 'validate_hedra') {
      const program = parseDSL(args.code);
      loadProgramMotifs(program, svgSearchDirs(null, args.svgDir));
      const basePoly = loadBase(program);
      const meshData = await resolveCuts(buildPolyhedronMesh(basePoly, program));
      const diameterMM = Number(args.diameterMM || program.stl?.size || 80);

      const poseData = await poseOf(meshData, program, args.pose);

      const verdict = await analyzePrintability(meshData, program, { diameterMM, poseData });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ok: true,
                base: program.base,
                dual: program.dual,
                diameterMM,
                isOpen: meshData.isOpen,
                isManifold: verdict.watertight,
                printable: verdict.printable,
                closed: verdict.closed,
                looseTriangles: verdict.looseTriangles,
                componentCount: verdict.componentCount,
                cavityCount: verdict.cavityCount,
                crossingTriangles: verdict.crossingTriangles,
                idleMaterialSettings: findIdleMaterialSettings(program).map((s) => translateUI(s, 'en')),
                reason: verdict.reason,
                numTriangles: verdict.numTri,
                volumeMM3: Math.round(verdict.volumeMM3 * 10) / 10,
                pose: poseData
                  ? {
                      mode: poseData.mode,
                      supportCount: poseData.supportVerticesCount || 0,
                      maxRadius: Math.round(poseData.maxRadius * 1000) / 1000,
                    }
                  : 'free',
              },
              null,
              2
            ),
          },
        ],
      };
    }

    if (name === 'export_stl') {
      const program = parseDSL(args.code);
      loadProgramMotifs(program, svgSearchDirs(null, args.svgDir));
      const basePoly = loadBase(program);
      const meshData = await resolveCuts(buildPolyhedronMesh(basePoly, program));
      const diameterMM = Number(args.diameterMM || program.stl?.size || 80);

      const poseData = await poseOf(meshData, program, args.pose);

      const manifold = await buildWatertightManifold(meshData, program, {
        diameterMM,
        poseData,
        poseOptions: { withRing: Boolean(args.withRing) },
      });

      const outPath = path.isAbsolute(args.outputPath)
        ? args.outputPath
        : path.resolve(ROOT_DIR, args.outputPath);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      const stlBuf = encodeManifoldToBinarySTL(manifold);
      fs.writeFileSync(outPath, stlBuf);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ok: true,
                outputPath: outPath,
                bytes: stlBuf.length,
                isManifold: manifold.isManifold,
                looseTriangles: manifold.looseTriangles,
                numTriangles: manifold.numTri,
                volumeMM3: Math.round(manifold.volumeMM3 * 10) / 10,
                note: 'Raw mesh: check it in your slicer, or repair it (MeshLab, Blender), before printing. Manifold-3D does not repair a piece that passes through itself.',
              },
              null,
              2
            ),
          },
        ],
      };
    }

    if (name === 'live_status') {
      if (!(await bridge.connected())) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  connected: false,
                  wsUrl: bridge.url,
                  bridge: bridge.mode, // hub: this server holds the port; peer: it relays through the one that does
                  hint: 'Start Polyhedra Studio locally (npm run dev) and open http://localhost:5179 to connect.',
                },
                null,
                2
              ),
            },
          ],
        };
      }
      const state = await callBrowser('get_state');
      return {
        content: [{ type: 'text', text: JSON.stringify({ connected: true, bridge: bridge.mode, ...state }, null, 2) }],
      };
    }

    if (name === 'live_set_hedra') {
      // The browser cannot read the disk: send it the SVG motifs along with the code
      const motifs = args.svgDir ? readSvgMotifs(parseDSL(args.code), args.svgDir) : undefined;
      const res = await callBrowser('set_hedra', { code: args.code, saveAs: args.saveAs, motifs });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (name === 'live_list_models') {
      const models = await callBrowser('list_models');
      return { content: [{ type: 'text', text: JSON.stringify({ count: models.length, models }, null, 2) }] };
    }

    if (name === 'live_set_view') {
      const res = await callBrowser('set_view', args);
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (name === 'live_screenshot') {
      const res = await callBrowser('screenshot', {
        azimuth: args.azimuth,
        elevation: args.elevation,
        distance: args.distance,
      });
      return {
        content: [
          {
            type: 'image',
            data: res.base64,
            mimeType: 'image/png',
          },
          {
            type: 'text',
            text: `Screenshot captured (${res.width}×${res.height}) — base: ${res.base || 'unknown'}`,
          },
        ],
      };
    }

    if (name === 'live_export_glb') {
      const res = await callBrowser('export_glb');
      let outPath = path.isAbsolute(args.outputPath) ? args.outputPath : path.resolve(ROOT_DIR, args.outputPath);
      if (!outPath.toLowerCase().endsWith('.glb')) outPath = path.join(outPath, res.filename);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, Buffer.from(res.base64, 'base64'));
      const result = { ok: true, outputPath: outPath, bytes: res.bytes, diameterMM: res.diameterMM, theme: res.theme };
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }

    return {
      isError: true,
      content: [{ type: 'text', text: `Unknown tool: ${name}` }],
    };
  } catch (err) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Error in ${name}: ${err?.message || String(err)}` }],
    };
  }
});

bridge = createLiveBridge({ port: WS_PORT, log: (msg) => console.error(`[polyhedra-mcp] ${msg}`) });
const transport = new StdioServerTransport();
await server.connect(transport);
console.error('[polyhedra-mcp] MCP stdio server ready.');
