/**
 * Mini-DSL parser for per-face-type polyhedron modeling.
 */

import { TABLE_PRESETS } from './tablePresets.js';
import { WALLPAPER_GROUPS } from './wallpaper.js';
import { PBR_PROP_DEFS } from './materials.js';
import { lengthRole } from './lengths.js';
import { isRandomExpr } from './rng.js';
import { atTime, parseTimeExpr } from './timeExpr.js';
import { COLOR_ADJUST_KEYS, hsbTextToHex } from './colorAdjust.js';
import { checkShapes, isReservedName } from './shapes.js';
import { DEFAULT_STRIPES, isStepExpr } from './stepColors.js';
import { FILM_FORMATS } from './filmFormat.js';
import { PLACE_TABLES, TABLE_EDGE, PLACES, placeOf } from './backgrounds.js';
import { MORPH_DUAL, MORPH_MODES } from './morph.js';
import { STANDS, takeFaceNumbers, takeWeight, takeZone, ZONE_SPECIFICITY } from './orientation.js';
import { FOCAL_RANGE, focalOfFov } from './cameraFraming.js';
import { LAMP_LIMITS, LAMP_ROLES, STUDIO_PRESETS, TEMPERATURE_RANGE } from './studio.js';
import { BOX_LIMITS } from './studioBox.js';

export const PRESETS = [
  {
    id: 'sculpted_edges_prism',
    label: 'Arêtes sculptées torsadées (prism + arc)',
    code: `# Dodécaèdre ouvert : arêtes carrées torsadées en arches + nœuds sphériques
POLYHEDRA::base = Dodecahedron

face(5) {
  color(#ff7800)
  frame(thickness: 0.08, outset: -0.07, ratio: 0.24, innerColor: #63452c)
}

face(3) {
  color(#ffbe6f)
  frame(thickness: 0.06, outset: -0.07, ratio: 0.28, innerColor: #63452c)
}

face(4) {
  color(#ffa348)
  frame(thickness: 0.08, outset: -0.07, ratio: 0.24, innerColor: #63452c)
}

face(6) {
  color(#e66100)
  frame(thickness: 0.08, outset: -0.07, ratio: 0.24, innerColor: #4a2f1b)
}

face(8) {
  color(#c64600)
  frame(thickness: 0.08, outset: -0.07, ratio: 0.22, innerColor: #4a2f1b)
}

face(10) {
  color(#a51d2d)
  frame(thickness: 0.08, outset: -0.07, ratio: 0.2, innerColor: #3d1f16)
}

face(*) {
  color(#ff7800)
  frame(thickness: 0.08, outset: -0.07, ratio: 0.24, innerColor: #63452c)
}

edges {
  prism(sides: 4, radius: 0.036, twist: 180, steps: 16, midScale: 0.65, arc: 0.07, extend: 0.02, color: #f59e0b)
}

vertices {
  sphere(radius: 0.062, segments: 16, color: #fbbf24)
}`,
  },
  {
    id: 'beads_and_chains_by_edge_type',
    label: 'Perles & chaînes par type d\'arête (5,6 vs 6,6)',
    code: `# Icosaèdre tronqué : 2 types d'arêtes distincts !
# edges(5, 6) = fil + enfilade de perles | edges(6, 6) = chaînette de tores
POLYHEDRA::base = TruncatedIcosahedron
BLENDER::smooth = true

face(5) {
  color(#f59e0b)
  frame(thickness: 0.11, ratio: 0.34, outset: -0.09, innerColor: #b45309)
}

face(6) {
  color(#0ea5e9)
  frame(thickness: 0.10, ratio: 0.32, outset: -0.085, innerColor: #0369a1)
}

face(3) {
  color(#fde68a)
  frame(thickness: 0.08, ratio: 0.32, outset: -0.07, innerColor: #b45309)
}

face(4) {
  color(#fb923c)
  frame(thickness: 0.1, ratio: 0.32, outset: -0.085, innerColor: #9a3412)
}

face(8) {
  color(#0284c7)
  frame(thickness: 0.1, ratio: 0.28, outset: -0.085, innerColor: #075985)
}

face(10) {
  color(#4f46e5)
  frame(thickness: 0.1, ratio: 0.26, outset: -0.085, innerColor: #312e81)
}

face(*) {
  color(#0ea5e9)
  frame(thickness: 0.1, ratio: 0.32, outset: -0.085, innerColor: #0369a1)
}

edges {
  tube(radius: 0.012, segments: 8, extend: 0.015, color: #cbd5e1)
  beads(count: 5, radius: 0.025, midScale: 1.4, stretch: 1.15, segments: 12, color: #fde68a)
}

edges(5, 6) {
  tube(radius: 0.012, segments: 8, extend: 0.015, color: #cbd5e1)
  beads(count: 5, radius: 0.025, midScale: 1.4, stretch: 1.15, segments: 12, color: #fbbf24)
}

edges(6, 6) {
  chain(count: 5, major: 0.032, minor: 0.010, arc: 0.035, segments: 12, tubeSegments: 8, color: #38bdf8)
}

vertices {
  sphere(radius: 0.036, segments: 12, color: #fde68a)
}`,
  },
  {
    id: 'thick_pierced_faces',
    label: 'Faces épaisses creusées (fenêtres)',
    code: `# Chaque face est une plaque épaisse percée par elle-même en plus petit
# 100% étanche dans Manifold-3D pour l'impression 3D !
POLYHEDRA::base = TruncatedIcosahedron

face(5) {
  color(#f59e0b)
  frame(thickness: 0.14, ratio: 0.34, outset: 0.03, anchor: in, holeTwist: 36, innerColor: #b45309)
}

face(6) {
  color(#38bdf8)
  frame(thickness: 0.12, ratio: 0.30, outset: 0.02, anchor: in, innerColor: #0369a1)
}

face(3) {
  color(#fde68a)
  frame(thickness: 0.1, ratio: 0.36, outset: 0.02, anchor: in, holeTwist: 60, innerColor: #b45309)
}

face(4) {
  color(#fb923c)
  frame(thickness: 0.12, ratio: 0.32, outset: 0.02, anchor: in, holeTwist: 45, innerColor: #9a3412)
}

face(8) {
  color(#0284c7)
  frame(thickness: 0.12, ratio: 0.28, outset: 0.02, anchor: in, innerColor: #075985)
}

face(10) {
  color(#4f46e5)
  frame(thickness: 0.12, ratio: 0.26, outset: 0.02, anchor: in, innerColor: #312e81)
}

face(*) {
  color(#38bdf8)
  frame(thickness: 0.12, ratio: 0.32, outset: 0.02, anchor: in, innerColor: #0369a1)
}

vertices {
  sphere(radius: 0.036, segments: 12, color: #fde68a)
}`,
  },
  {
    id: 'twisted_petals',
    label: 'Fleurs vrillées (pétales doux aux sommets)',
    code: `# Cuboctaèdre (2 types de faces : triangles + carrés)
# Pétales plats, arrondis (round: 3), doucement vrillés et débordants autour des sphères-cœurs
POLYHEDRA::base = Cuboctahedron
BLENDER::smooth = true

face(3) {
  color(#f472b6)
  frame(thickness: 0.075, outset: 0.05, anchor: in, baseScale: 1.0, scale: 1.42, holeScale: 0.56, round: 3, bevel: 0.03, twist: 22, steps: 6, innerColor: #db2777)
}

face(4) {
  color(#fdba74)
  frame(thickness: 0.07, outset: 0.045, anchor: in, baseScale: 1.0, scale: 1.38, holeScale: 0.58, round: 3, bevel: 0.028, twist: 20, steps: 6, innerColor: #ea580c)
}

face(5) {
  color(#c4b5fd)
  frame(thickness: 0.07, outset: 0.045, anchor: in, baseScale: 1.0, scale: 1.36, holeScale: 0.58, round: 3, bevel: 0.028, twist: 18, steps: 6, innerColor: #7c3aed)
}

face(6) {
  color(#93c5fd)
  frame(thickness: 0.07, outset: 0.045, anchor: in, baseScale: 1.0, scale: 1.3, holeScale: 0.58, round: 3, bevel: 0.028, twist: 16, steps: 6, innerColor: #2563eb)
}

face(8) {
  color(#86efac)
  frame(thickness: 0.07, outset: 0.045, anchor: in, baseScale: 1.0, scale: 1.22, holeScale: 0.62, round: 3, bevel: 0.028, twist: 14, steps: 6, innerColor: #16a34a)
}

face(10) {
  color(#5eead4)
  frame(thickness: 0.07, outset: 0.045, anchor: in, baseScale: 1.0, scale: 1.18, holeScale: 0.64, round: 3, bevel: 0.028, twist: 12, steps: 6, innerColor: #0d9488)
}

face(*) {
  color(#fda4af)
  frame(thickness: 0.07, outset: 0.045, anchor: in, baseScale: 1.0, scale: 1.2, holeScale: 0.58, round: 3, bevel: 0.028, twist: 14, steps: 6, innerColor: #e11d48)
}

vertices {
  sphere(radius: 0.095, segments: 24, color: #fde047)
}`,
  },
  {
    id: 'mixed_hole_frames',
    label: 'Cadres percés hybrides (trous triangles & ronds)',
    code: `# Hexagones percés par des triangles, pentagones percés par des cercles (24 côtés)
POLYHEDRA::base = TruncatedIcosahedron

face(6) {
  color(#38bdf8)
  frame(thickness: 0.14, outset: 0.03, anchor: in, holeSides: 3, holeScale: 0.62, holeTwist: 30, innerColor: #0369a1)
}

face(5) {
  color(#f59e0b)
  frame(thickness: 0.14, outset: 0.03, anchor: in, holeSides: 24, holeScale: 0.58, innerColor: #b45309)
}

face(3) {
  color(#fde68a)
  frame(thickness: 0.11, outset: 0.03, anchor: in, holeSides: 24, holeScale: 0.5, innerColor: #b45309)
}

face(4) {
  color(#fb923c)
  frame(thickness: 0.14, outset: 0.03, anchor: in, holeSides: 24, holeScale: 0.58, innerColor: #9a3412)
}

face(8) {
  color(#0284c7)
  frame(thickness: 0.14, outset: 0.03, anchor: in, holeSides: 4, holeScale: 0.64, innerColor: #075985)
}

face(10) {
  color(#4f46e5)
  frame(thickness: 0.14, outset: 0.03, anchor: in, holeSides: 5, holeScale: 0.66, innerColor: #312e81)
}

face(*) {
  color(#38bdf8)
  frame(thickness: 0.14, outset: 0.03, anchor: in, holeSides: 3, holeScale: 0.62, innerColor: #0369a1)
}

vertices {
  sphere(radius: 0.034, segments: 12, color: #fde68a)
}`,
  },
  {
    id: 'overhanging_frames',
    label: 'Cadres épais qui débordent (interlocking)',
    code: `# Faces épaisses percées qui débordent au-delà des arêtes (scale > 1)
# Les cadres s'entrecroisent et fusionnent proprement dans Manifold-3D !
POLYHEDRA::base = Dodecahedron

face(5) {
  color(#f97316)
  frame(thickness: 0.12, ratio: 0.30, outset: -0.04, scale: 1.32, holeScale: 0.72, innerColor: #9a3412)
}

face(3) {
  color(#fdba74)
  frame(thickness: 0.1, ratio: 0.3, outset: -0.04, scale: 1.36, holeScale: 0.66, innerColor: #9a3412)
}

face(4) {
  color(#fb923c)
  frame(thickness: 0.12, ratio: 0.3, outset: -0.04, scale: 1.32, holeScale: 0.72, innerColor: #9a3412)
}

face(6) {
  color(#ea580c)
  frame(thickness: 0.12, ratio: 0.3, outset: -0.04, scale: 1.26, holeScale: 0.72, innerColor: #7c2d12)
}

face(8) {
  color(#dc2626)
  frame(thickness: 0.12, ratio: 0.3, outset: -0.04, scale: 1.2, holeScale: 0.72, innerColor: #7f1d1d)
}

face(10) {
  color(#be123c)
  frame(thickness: 0.12, ratio: 0.3, outset: -0.04, scale: 1.16, holeScale: 0.72, innerColor: #881337)
}

face(*) {
  color(#f97316)
  frame(thickness: 0.12, ratio: 0.3, outset: -0.04, scale: 1.22, holeScale: 0.72, innerColor: #9a3412)
}

edges {
  tube(radius: 0.028, segments: 10, color: #38bdf8)
}`,
  },
  {
    id: 'rhombicosi_jewel',
    label: 'Joyau Rhombicosidodécaèdre (3, 4, 5)',
    code: `# 3 types de faces : triangles en pointes, carrés creusés, pentagones en cristal
POLYHEDRA::base = Rhombicosidodecahedron

face(3) {
  color(#f5c211)
  pyramid(0.24)
}

face(4) {
  color(#e66100)
  hollow(ratio: 0.28, depth: 0.12, scale: 0.8)
}

face(5) {
  color(#8ff0a4)
  material(glass)
  inset(ratio: 0.15)
  extrude(height: 0.22, scale: 0.65, twist: 24, steps: 6)
  hollow(ratio: 0.25, depth: 0.1, scale: 0.9)
}

face(6) {
  color(#99c1f1)
  material(glass)
  inset(ratio: 0.15)
  extrude(height: 0.2, scale: 0.68, twist: 20, steps: 6)
  hollow(ratio: 0.25, depth: 0.1, scale: 0.9)
}

face(8) {
  color(#c01c28)
  hollow(ratio: 0.24, depth: 0.14, scale: 0.8)
}

face(10) {
  color(#dc8add)
  material(glass)
  inset(ratio: 0.14)
  extrude(height: 0.18, scale: 0.72, twist: 12, steps: 6)
  hollow(ratio: 0.22, depth: 0.1, scale: 0.9)
}

face(*) {
  color(#e66100)
  hollow(ratio: 0.26, depth: 0.12, scale: 0.8)
}

edges {
  material(yellow_gold)
  tube(radius: 0.016, segments: 8, color: #e2e8f0)
}

vertices {
  material(yellow_gold)
  sphere(radius: 0.028, segments: 12, color: #f8fafc)
}`,
  },
  {
    id: 'dodeca_spire',
    label: 'Dodécaèdre flèches torsadées',
    code: `# Flèches torsadées sur chaque pentagone
POLYHEDRA::base = Dodecahedron

face(5) {
  color(#06b6d4)
  inset(0.16)
  extrude(height: 0.45, scale: 0.35, twist: 72, steps: 14)
  pyramid(0.18)
}

face(3) {
  color(#f97316)
  inset(0.16)
  extrude(height: 0.3, scale: 0.35, twist: 120, steps: 14)
  pyramid(0.12)
}

face(4) {
  color(#eab308)
  inset(0.16)
  extrude(height: 0.36, scale: 0.35, twist: 90, steps: 14)
  pyramid(0.14)
}

face(6) {
  color(#0284c7)
  inset(0.28)
  extrude(height: 0.36, scale: 0.35, twist: 60, steps: 14)
  pyramid(0.14)
}

face(8) {
  color(#4f46e5)
  inset(0.42)
  extrude(height: 0.32, scale: 0.35, twist: 45, steps: 14)
  pyramid(0.12)
}

face(10) {
  color(#7c3aed)
  inset(0.5)
  extrude(height: 0.3, scale: 0.35, twist: 36, steps: 14)
  pyramid(0.12)
}

face(*) {
  color(#14b8a6)
  inset(0.42)
  extrude(height: 0.3, scale: 0.35, twist: 60, steps: 14)
  pyramid(0.12)
}

edges {
  tube(radius: 0.032, segments: 12, color: #334155)
}

vertices {
  sphere(radius: 0.058, segments: 16, color: #f97316)
}`,
  },
  {
    id: 'cage_wireframe',
    label: 'Cage ouverte (arêtes + sphères)',
    code: `# Cage architecturale : faces évidées, arêtes tubulaires, nœuds sphériques
POLYHEDRA::base = TruncatedOctahedron

face(4) {
  color(#64748b)
  inset(0.28)
  open()
}

face(6) {
  color(#0ea5e9)
  inset(0.22)
  extrude(height: 0.08, scale: 0.9)
  open()
}

face(3) {
  color(#94a3b8)
  inset(0.3)
  open()
}

face(5) {
  color(#14b8a6)
  inset(0.25)
  extrude(height: 0.07, scale: 0.9)
  open()
}

face(8) {
  color(#6366f1)
  inset(0.2)
  extrude(height: 0.09, scale: 0.9)
  open()
}

face(10) {
  color(#8b5cf6)
  inset(0.18)
  extrude(height: 0.1, scale: 0.9)
  open()
}

face(*) {
  color(#64748b)
  inset(0.22)
  open()
}

edges {
  tube(radius: 0.032, segments: 12, color: #f59e0b)
}

vertices {
  sphere(radius: 0.055, segments: 16, color: #ef4444)
}`,
  },
  {
    id: 'snub_organic',
    label: 'Snub Dodécaèdre organique',
    code: `# Polyèdre chiral : pentagones creusés + triangles torsadés
POLYHEDRA::base = LsnubDodecahedron

face(5) {
  color(#ec4899)
  hollow(ratio: 0.2, depth: 0.18, scale: 0.72, twist: 30, steps: 6)
}

face(3) {
  color(#22c55e)
  extrude(height: 0.16, scale: 0.45, twist: 20, steps: 5)
}

face(4) {
  color(#84cc16)
  extrude(height: 0.16, scale: 0.5, twist: 24, steps: 6)
}

face(6) {
  color(#a855f7)
  hollow(ratio: 0.2, depth: 0.18, scale: 0.72, twist: 24, steps: 6)
}

face(8) {
  color(#f97316)
  hollow(ratio: 0.18, depth: 0.2, scale: 0.72, twist: 20, steps: 6)
}

face(10) {
  color(#ef4444)
  hollow(ratio: 0.16, depth: 0.22, scale: 0.72, twist: 16, steps: 6)
}

face(*) {
  color(#f472b6)
  hollow(ratio: 0.2, depth: 0.16, scale: 0.72, twist: 20, steps: 6)
}

vertices {
  sphere(radius: 0.025, segments: 10, color: #fef08a)
}`,
  },
  {
    id: 'engraved_dodecahedron',
    label: 'Dodécaèdre gravé (Rosaces)',
    code: `# Gravure vectorielle : rosaces en relief sur les faces pentagonales
POLYHEDRA::base = Dodecahedron
STL::size = 80

face(5) {
  color(#1e3a8a)
  engrave(motif: rosette, mode: relief, depth: 0.032, scale: 0.78, color: #f59e0b)
}

face(3) {
  color(#312e81)
  engrave(motif: rosette, mode: relief, depth: 0.032, scale: 0.7, color: #f59e0b)
}

face(4) {
  color(#1e40af)
  engrave(motif: rosette, mode: relief, depth: 0.032, scale: 0.76, color: #f59e0b)
}

face(6) {
  color(#1e3a5f)
  engrave(motif: rosette, mode: relief, depth: 0.032, scale: 0.8, color: #f59e0b)
}

face(8) {
  color(#134e4a)
  engrave(motif: rosette, mode: relief, depth: 0.032, scale: 0.8, color: #f59e0b)
}

face(10) {
  color(#4c1d95)
  engrave(motif: rosette, mode: relief, depth: 0.032, scale: 0.8, color: #f59e0b)
}

face(*) {
  color(#1e293b)
  engrave(motif: rosette, mode: relief, depth: 0.032, scale: 0.76, color: #f59e0b)
}

edges {
  tube(radius: 0.018, segments: 12, color: #fbbf24)
}`,
  },
  {
    id: 'geodesic_pastel_gold',
    label: 'Géodésique pastel & or (palettes & matières)',
    code: `# Géodésique pastel & or : hexagones plastique mat pastel, autres faces métal doré brillant
POLYHEDRA::base = DualGeodesicIcosahedron3
POLYHEDRA::seed = 42
STL::size = 80
PALETTE::pastel = #fbcfe8, #ddd6fe, #bae6fd, #a7f3d0, #fef08a
PALETTE::or = #fbbf24, #f59e0b, #d97706, #fde68a

face(6) {
  material(matte)
  color(pick(pastel))
}

face(*) {
  material(metal)
  color(pick(or))
}`,
  },
  {
    id: 'wicker_ball',
    label: 'Vannerie (natte & bambou)',
    code: `# Vannerie : deux textures tressées couvrent chaque face, arêtes en bambou
POLYHEDRA::base = LsnubCube
MATERIAL::paille = metalness: 0, roughness: 0.6
MATERIAL::bambou = metalness: 0, roughness: 0.35

face(*) {
  color(#5a4526)
  material(paille)
  engrave(motif: weave_warp, mode: relief, depth: 0.02, color: #d9b86c)
  engrave(motif: weave_weft, mode: relief, depth: 0.02, color: #e8d29a)
}

edges {
  material(bambou)
  tube(radius: 0.05, segments: 20, extend: 0.1, color: #c9a35e)
  rings(count: 2, margin: 0.33, major: 0.0495, minor: 0.008, segments: 20, color: #7a5a32)
}`,
  },
  {
    id: 'glass_beadwork',
    label: 'Verroterie (verre coloré & or, ajourée)',
    code: `# Verroterie : petites faces en verre sur monture dorée, grandes faces laissées ouvertes
POLYHEDRA::base = GreatDitrigonalDodecicosidodecahedron
POLYHEDRA::seed = 42
BLENDER::smooth = true

face(3) {
  color(#f59e0b)
  material(glass)
  extrude(height: 0.12, scale: 1)
  hollow(ratio: 0.29, depth: 0.04, scale: 0.85)
}

face(5) {
  color(#38bdf8)
  material(glass)
  frame(thickness: 0.12, ratio: 0.32)
}

face(10) {
  hide()
  color(#99c1f1)
  material(satin)
  extrude(height: 0.01, scale: 1)
}

face(4) {
  color(#f43f5e)
  material(glass)
  frame(thickness: 0.12, ratio: 0.32)
}

face(6) {
  color(#a78bfa)
  material(glass)
  frame(thickness: 0.12, ratio: 0.26)
}

face(8) {
  hide()
  color(#99c1f1)
  material(satin)
  extrude(height: 0.01, scale: 1)
}

face(*) {
  hide()
  color(#99c1f1)
  material(satin)
  extrude(height: 0.01, scale: 1)
}

edges {
  material(yellow_gold)
  tube(radius: 0.016, segments: 10, color: #64748b)
}

vertices {
  material(yellow_gold)
  sphere(radius: 0.02, segments: 14, color: #fbbf24)
}`,
  },
  {
    id: 'spring_flowers',
    label: 'Printemps (cœurs en creux)',
    code: `# Fleurs : chaque face porte une extrusion vrillée, par à-coups, qui déborde sur ses voisines, percée d'un trou droit.
# Il n'en reste que les coins : autour d'un sommet, ils font les pétales d'une fleur, d'une seule couleur.
# Les longueurs en « e » sont des fractions de l'arête : les proportions suivent le polyèdre.
POLYHEDRA::base = LsnubCube
PALETTE::vives = #C9427F, #8A68C8, #4A86C8, #DD7A58, #DCD3DC
PALETTE::claires = #dc84ac, #b39ddb, #89b0db, #e9a992, #e8e2e8
MATERIAL::petale = metalness: 0, roughness: 0.45, clearcoat: 1

face(3) {
  material(petale)
  extrude(height: 0.18e, scale: +0.035e, baseScale: +0.085e, roll: 14.0625, twist: 28.125, steps: 6, stepped: true, cornerColor: cycle(spread(vives), spread(claires)))
  begin(subtract)
  extrude(outset: -0.18e, height: 0.54e, scale: -0.015e, baseScale: -0.015e, cornerColor: spread(vives))
}

face(4) {
  material(petale)
  extrude(height: 0.18e, scale: +0.035e, baseScale: +0.085e, roll: 10.9375, twist: 21.875, steps: 6, stepped: true, cornerColor: cycle(spread(vives), spread(claires)))
  begin(subtract)
  extrude(outset: -0.18e, height: 0.54e, scale: -0.015e, baseScale: -0.015e, cornerColor: spread(vives))
}

face(*) {
  material(petale)
  extrude(height: 0.18e, scale: +0.035e, baseScale: +0.085e, roll: 9.375, twist: 18.75, steps: 6, stepped: true, cornerColor: cycle(spread(vives), spread(claires)))
  begin(subtract)
  extrude(outset: -0.18e, height: 0.54e, scale: -0.015e, baseScale: -0.015e, cornerColor: spread(vives))
}

# le cœur de chaque fleur, au fond d'un puits creusé dans les pétales, de leur couleur
vertices {
  material(petale)
  begin(subtract, from: all)
  extrude(sides: 12, radius: 0.13e, outset: 0.02e, height: 1e, color: spread(vives))
  begin()
  extrude(sides: 24, radius: 0.095e, height: 0.0816e, color: #F9C450)
}`,
  },
  {
    id: 'spring_flowers_raised',
    label: 'Printemps (cœurs en relief)',
    code: `# Fleurs : chaque face porte une extrusion vrillée, par à-coups, qui déborde sur ses voisines, percée d'un trou droit.
# Il n'en reste que les coins : autour d'un sommet, ils font les pétales d'une fleur, d'une seule couleur.
# Les longueurs en « e » sont des fractions de l'arête : les proportions suivent le polyèdre.
POLYHEDRA::base = LsnubCube
PALETTE::vives = #C9427F, #8A68C8, #4A86C8, #DD7A58, #DCD3DC
PALETTE::claires = #dc84ac, #b39ddb, #89b0db, #e9a992, #e8e2e8
MATERIAL::petale = metalness: 0, roughness: 0.45, clearcoat: 1

face(3) {
  material(petale)
  extrude(height: 0.18e, scale: +0.035e, baseScale: +0.085e, roll: 14.0625, twist: 28.125, steps: 6, stepped: true, cornerColor: cycle(spread(vives), spread(claires)))
  begin(subtract)
  extrude(outset: -0.18e, height: 0.54e, scale: -0.015e, baseScale: -0.015e, cornerColor: spread(vives))
}

face(4) {
  material(petale)
  extrude(height: 0.18e, scale: +0.035e, baseScale: +0.085e, roll: 10.9375, twist: 21.875, steps: 6, stepped: true, cornerColor: cycle(spread(vives), spread(claires)))
  begin(subtract)
  extrude(outset: -0.18e, height: 0.54e, scale: -0.015e, baseScale: -0.015e, cornerColor: spread(vives))
}

face(*) {
  material(petale)
  extrude(height: 0.18e, scale: +0.035e, baseScale: +0.085e, roll: 9.375, twist: 18.75, steps: 6, stepped: true, cornerColor: cycle(spread(vives), spread(claires)))
  begin(subtract)
  extrude(outset: -0.18e, height: 0.54e, scale: -0.015e, baseScale: -0.015e, cornerColor: spread(vives))
}

# le cœur de chaque fleur
vertices {
  extrude(sides: 24, radius: 0.075e, height: 0.12e, color: #F9C450)
}`,
  },
  {
    id: 'spring_flowers_smooth',
    label: 'Printemps (pétales lisses)',
    code: `# Fleurs : chaque face porte une extrusion vrillée qui déborde sur ses voisines, percée d'un trou droit.
# Il n'en reste que les coins : autour d'un sommet, ils font les pétales d'une fleur, d'une seule couleur.
# Les longueurs en « e » sont des fractions de l'arête : les proportions suivent le polyèdre.
POLYHEDRA::base = LsnubCube
PALETTE::vives = #C9427F, #8A68C8, #4A86C8, #DD7A58, #DCD3DC
PALETTE::claires = #dc84ac, #b39ddb, #89b0db, #e9a992, #e8e2e8
MATERIAL::petale = metalness: 0, roughness: 0.45, clearcoat: 1

face(3) {
  material(petale)
  extrude(height: 0.18e, scale: +0.035e, baseScale: +0.085e, roll: 11.25, twist: 33.75, steps: 6, cornerColor: cycle(spread(vives), spread(claires)))
  begin(subtract)
  extrude(outset: -0.18e, height: 0.54e, scale: -0.015e, baseScale: -0.015e, cornerColor: spread(vives))
}

face(4) {
  material(petale)
  extrude(height: 0.18e, scale: +0.035e, baseScale: +0.085e, roll: 8.75, twist: 26.25, steps: 6, cornerColor: cycle(spread(vives), spread(claires)))
  begin(subtract)
  extrude(outset: -0.18e, height: 0.54e, scale: -0.015e, baseScale: -0.015e, cornerColor: spread(vives))
}

face(*) {
  material(petale)
  extrude(height: 0.18e, scale: +0.035e, baseScale: +0.085e, roll: 7.5, twist: 22.5, steps: 6, cornerColor: cycle(spread(vives), spread(claires)))
  begin(subtract)
  extrude(outset: -0.18e, height: 0.54e, scale: -0.015e, baseScale: -0.015e, cornerColor: spread(vives))
}

# le cœur de chaque fleur
vertices {
  extrude(sides: 24, radius: 0.075e, height: 0.12e, color: #F9C450)
}`,
  },
  {
    id: 'studded_plates',
    label: 'Plaques à tenons',
    code: `# Plaques à tenons : une plaque par face, et ses tenons ; sous la surface, les plaques se rejoignent
POLYHEDRA::base = Cuboctahedron
MATERIAL::abs = metalness: 0, roughness: 0.15

face(*) {
  material(abs)
  color(spread(#C91A09, #FE8A18, #F2CD37, #582A12))
  extrude(outset: -0.1e, height: 0.2e, scale: -0.0025e, baseScale: -0.0025e, bevel: 0.0075e)
  engrave(motif: studs, scale: 1.25, depth: 0.0531e)
}`,
  },
  {
    id: 'pierced_beams',
    label: 'Poutres percées et axes',
    code: `# Poutres percées : une par arête, et un axe à chaque sommet
POLYHEDRA::base = LsnubCube
MATERIAL::abs = metalness: 0, roughness: 0.15

face(*) {
  hide()
}

edges {
  material(abs)
  color(spread(#A0A5A9, #6C6E68, #1B2A34))
  prism(sides: 4, radius: 0.1591e, joint: round)
  # les trous : une gravure qui traverse la poutre
  engrave(motif: circle, mode: through, radius: 0.0775e, count: 3, margin: 0.25)
}

vertices {
  material(abs)
  # une étoile à quatre branches, dont on coupe les pointes : une croix
  extrude(sides: 4, star: 0.15, radius: 0.265e, height: 0.475e, anchor: center, color: #C91A09)
  begin(subtract)
  frame(sides: 24, radius: 0.325e, holeScale: 0.24, thickness: 0.57e, anchor: center, color: #C91A09)
}`,
  },
  {
    id: 'polystyrene_facets',
    label: 'Polystyrène (facettes)',
    code: `# Polystyrène : une plaque par face, un creux en V le long des arêtes
POLYHEDRA::base = LsnubCube
MATERIAL::polystyrene = metalness: 0, roughness: 0.85, grain: 0.4

face(*) {
  material(polystyrene)
  color(#F4F4EF)
  extrude(height: 0.05e)
}`,
  },
  {
    id: 'meccano_plates',
    label: 'Meccano (peinture écaillée)',
    code: `# Meccano : plaques évidées qui débordent et se croisent le long des arêtes
POLYHEDRA::base = LsnubCube
MATERIAL::peinture = metalness: 0, roughness: 0.3, chips: 0.06, rust: 0.3

face(3) {
  material(peinture)
  color(#9E2B25)
  frame(thickness: 0.04e, anchor: center, scale: +0.125e, holeScale: -0.15e, round: 3, roundSize: 0.55)
}

face(*) {
  material(peinture)
  color(#9E2B25)
  frame(thickness: 0.04e, anchor: center, scale: +0.125e, holeScale: -0.15e, round: 3, roundSize: 0.22)
}`,
  },
  {
    id: 'stained_glass_lead',
    label: 'Vitrail (verre et plomb)',
    code: `# Vitrail : des verres colorés sertis dans un réseau de plomb
POLYHEDRA::base = TruncatedIcosahedron
MATERIAL::verre = metalness: 0, roughness: 0.15, transmission: 0.7, ior: 1.5, emissive: 0.5
MATERIAL::plomb = metalness: 0.8, roughness: 0.55

face(5) {
  material(plomb)
  color(#2E3036)
  extrude(anchor: center, height: 0.1e)
  engrave(motif: circle, mode: through, tile: 0.36e, scale: 0.86)
  begin()
  material(verre)
  color(#FFC247)
  extrude(anchor: center, height: 0.03e)
}

face(*) {
  material(plomb)
  color(#2E3036)
  extrude(anchor: center, height: 0.1e)
  engrave(motif: hexagons, mode: through, scale: 1.6)
  begin()
  material(verre)
  color(spread(#E8304A, #3B7BE0, #2FB676, #A452D6))
  extrude(anchor: center, height: 0.03e)
  # le médaillon : un verre d'une autre couleur, cerclé de plomb
  color(spread(#5AB4E8, #F2A7B8, #F2D16B, #9ED67A))
  extrude(anchor: center, height: 0.04e, scale: 0.5, baseScale: 0.5)
  material(plomb)
  color(#2E3036)
  frame(anchor: center, thickness: 0.12e, scale: 0.54, holeScale: 0.87)
}

edges {
  material(plomb)
  color(#2E3036)
  tube(radius: 0.06e, segments: 12)
}

vertices {
  material(plomb)
  color(#2E3036)
  sphere(radius: 0.06e)
}`,
  },
  {
    id: 'scene_forest_glade',
    group: 'Scènes',
    label: 'Forêt et clairière',
    code: `# Forêt et clairière : sapins à étages et feuillus tout autour, au sommet une clairière d'herbe tendre, de fleurs et de champignons
POLYHEDRA::base = DualGeodesicIcosahedron10
POLYHEDRA::seed = 21
POLYHEDRA::stand = face
camera(target: auto)
BLENDER::smooth = true
PALETTE::sapin = #1F4D2B, #24553A, #2B5E33, #1C4428
PALETTE::feuillu = #4F8A2E, #5E9B34, #6FA83D, #8AAE3A, #B8A23A
PALETTE::fleurs = #F4D03F, #FFFFFF, #E85D9E, #9B6DD6, #F08A4B, #E8E3F7
MATERIAL::sol = roughness: 0.95, grain: 0.5
MATERIAL::feuilles = roughness: 0.85, grain: 0.7, textureScale: 0.5
MATERIAL::ecorce = roughness: 0.9, grain: 0.4
MATERIAL::chapeau = roughness: 0.45

shape tronc { material(ecorce) color(#5B3A22) inset(0.3) extrude(height: rand(0.6e, 0.9e), scale: 0.5) }
shape sapin { tronc() material(feuilles) color(pick(sapin)) extrude(height: 0.03e, scale: 2.6) extrude(height: rand(0.5e, 0.8e), scale: 0.45) extrude(height: 0.03e, scale: 1.7) extrude(height: 0.5e, scale: 0.4) extrude(height: 0.03e, scale: 1.8) pyramid(height: 0.6e) }
shape feuillu { tronc() material(feuilles) color(pick(feuillu)) extrude(height: 0.05e, scale: 2.4) extrude(height: rand(0.15e, 0.3e), scale: 1.1) pyramid(height: rand(1.5e, 2e), steps: 10, round: 2, roundSize: 0.9) }
shape fleurs { material(sol) color(#7CC45A) extrude(height: 0.04e, scale: 0.97) scatter(form: sphere, count: 9, radius: rand(0.08e, 0.12e), stretch: 0.7, sides: 10, color: pick(fleurs)) }
# un champignon : le pied, puis le chapeau aux mêmes places (même count, même seed), posé sur le pied par outset
shape amanite { material(sol) color(#7CC45A) material(chapeau) scatter(form: cylinder, count: 3, radius: 0.1e, height: 0.5e, sides: 10, seed: 4, color: #F2EDE1) scatter(form: dome, count: 3, radius: 0.3e, height: 0.3e, sides: 14, seed: 4, outset: 0.5e, color: #D62828) }
shape cepe { material(sol) color(#7CC45A) material(chapeau) scatter(form: cylinder, count: 2, radius: 0.16e, height: 0.4e, scale: 1.15, sides: 10, seed: 7, color: #E8DCC0) scatter(form: dome, count: 2, radius: 0.32e, height: 0.25e, sides: 14, seed: 7, outset: 0.4e, color: #7A4A23) }

face(*, weight: 3) { material(sol) color(#3E5A2A) sapin() }
face(*, weight: 2) { material(sol) color(#4A6B2E) feuillu() }
face(*) { material(sol) color(#4A6B2E) }
face(up: 40, weight: 3) { material(sol) color(#7CC45A) }
face(up: 40, weight: 3) { material(sol) color(#7CC45A) fleurs() }
face(up: 40) { amanite() }
face(up: 40) { cepe() }`,
  },
  {
    id: 'scene_moon',
    group: 'Scènes',
    label: 'Lune',
    code: `# La Lune : régolithe gris, mers à peine plus sombres, cratères ronds de toutes tailles semés au hasard
POLYHEDRA::base = DualGeodesicIcosahedron14
POLYHEDRA::seed = 1969
POLYHEDRA::stand = face
BLENDER::smooth = true
PALETTE::plaine = #ABAAA5, #AEADA8, #A9A8A3
PALETTE::mer = #A09F9A, #A2A19C, #9E9D98
MATERIAL::regolithe = roughness: 0.97, grain: 0.5, textureScale: 0.25

# des cratères : des puits ronds à parois droites creusées au hasard sur la face
shape crateres { scatter(form: cylinder, count: 2, radius: rand(0.25e, 0.4e), height: rand(-0.12e, -0.07e), sides: 20, color: #85837E) }
shape grandcratere { scatter(form: cylinder, count: 1, radius: 0.75e, height: -0.22e, sides: 28, color: #7A7873) }
# une poussière de petits impacts
shape poussiere { scatter(form: cylinder, count: 4, radius: rand(0.07e, 0.12e), height: -0.04e, sides: 10, color: #8E8C87) }

face(*, weight: 4) { material(regolithe) color(pick(plaine)) }
face(*, weight: 2) { material(regolithe) color(pick(mer)) }
face(*, weight: 3) { material(regolithe) color(pick(plaine)) crateres() }
face(*, weight: 3) { material(regolithe) color(pick(plaine)) poussiere() }
face(*, weight: 2) { material(regolithe) color(pick(mer)) grandcratere() }`,
  },
  {
    id: 'scene_scorpionfish',
    group: 'Scènes',
    label: 'Rascasse',
    code: `# Rascasse : corps rouge marbré et verruqueux, grosse tête, grande dorsale épineuse, pectorales en éventail, lambeaux de peau
POLYHEDRA::base = ElongatedPentagonalPyramid
POLYHEDRA::seed = 13
BLENDER::smooth = true
# le cadrage trouvé à la souris : de trois quarts face, la caméra penchée
camera(target: [0.063, 0.189, -0.121], azimuth: 36.39, elevation: 28.58, distance: 5.146, roll: -20.3)
PALETTE::peau = #C1272D, #D9472B, #B5321F, #E0663A, #A61E22, #E8A07A
MATERIAL::peau = roughness: 0.6, grain: 0.9, textureScale: 0.4
MATERIAL::nageoire = roughness: 0.5
# l'œil, verni et très lisse : les boîtes à lumière s'y reflètent
MATERIAL::oeil = roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, metalness: 0.2

# l'arrière du corps s'effile et s'aplatit sur les côtés, puis la queue s'évase en une nageoire plate, haute et mince
face(5) { material(peau) color(#B5321F) extrude(height: 1.3e, scaleX: 0.3, scaleY: 0.5, steps: 6, stepColor: pick(peau)) material(nageoire) color(#E0663A) extrude(height: 0.9e, scaleX: 0.5, scaleY: 3.4, steps: 8, stepColor: cycle(#E0663A, #E0663A, #8E1B1B)) }
# la tête : de gros yeux ronds, saillants et brillants, sur les faces du dessus, une bouche sombre dessous
face(3, up: 70) { material(peau) color(pick(peau)) inset(0.4) material(oeil) extrude(height: 0.15e, round: 3, roundSize: 1, bevel: 0.06e, bevelSteps: 4, color: #F2C14E) begin() inset(0.4) inset(0.45) extrude(height: 0.2e, round: 3, roundSize: 1, bevel: 0.05e, bevelSteps: 4, color: #0A0A0A) }
face(3, down: 70) { material(peau) color(pick(peau)) inset(0.3) hollow(ratio: 0.12, depth: 0.25e, scale: 0.7, innerColor: #3A0A0A) }
face(3) { material(peau) color(pick(peau)) }
face(*) { material(peau) color(pick(peau)) }

# la dorsale : de longues épines sur l'arête du dos
edges(up: 15) { material(nageoire) spikes(outset: -0.05e, count: 10, radius: 0.05e, height: rand(0.6e, 1.1e), vary: 0.4, sides: 6, margin: 0.04, direction: up, color: #C1272D) }
# les pectorales : un éventail de rayons sur les arêtes des flancs
edges(side: 25) { material(nageoire) spikes(outset: -0.05e, count: 8, radius: 0.04e, height: rand(0.5e, 0.8e), vary: 0.3, sides: 6, margin: 0.1, direction: out, color: #E0663A) }
# les pelviennes
edges(down: 45) { material(nageoire) spikes(outset: -0.05e, count: 4, radius: 0.04e, height: 0.4e, vary: 0.2, sides: 6, margin: 0.3, direction: down, color: #D9472B) }
# des lambeaux de peau, courts et pointus, sur les autres arêtes
edges(weight: 2) { material(peau) spikes(outset: -0.05e, count: rand(1, 3), radius: 0.04e, height: rand(0.12e, 0.25e), vary: 0.5, sides: 5, margin: 0.2, direction: out, color: pick(peau)) }
edges { none() }`,
  },
  {
    id: 'scene_coral',
    group: 'Scènes',
    label: 'Corail',
    code: `# Corail : des branches qui s'effilent en se tordant, une bouche de polype au bout
POLYHEDRA::base = DualGeodesicIcosahedron3
POLYHEDRA::seed = 7
BLENDER::smooth = true
PALETTE::corail = #FF7F50, #F25C6E, #E8875F, #F4A6A0, #D9466F
MATERIAL::calcaire = roughness: 0.75, grain: 0.55, textureScale: 0.6

# une branche : un tronc qui s'effile et se tord, une tête qui s'évase, une bouche creuse
shape branche {
  material(calcaire)
  inset(0.18)
  extrude(height: rand(0.6e, 1.5e), scale: rand(0.45, 0.6), twist: rand(-35, 35), steps: 14, stepColor: gradient(#7A1F3D, #C2324F, #FF7F50))
  extrude(height: 0.18e, scale: 1.35, steps: 3)
  hollow(ratio: 0.25, depth: 0.12e, scale: 0.8, innerColor: #5A0F2A)
}

# un polype bas, un dôme
shape polype {
  material(calcaire)
  inset(0.12)
  pyramid(height: rand(0.25e, 0.45e), steps: 8, round: 1)
}

face(6, weight: 3) {
  color(pick(corail))
  branche()
}

face(6) {
  color(pick(corail))
  polype()
}

face(5) {
  color(#F4A6A0)
  polype()
}

# sur un autre polyèdre, ses autres faces : des branches aussi
face(*) {
  color(pick(corail))
  branche()
}

vertices {
  material(calcaire)
  sphere(radius: rand(0.08e, 0.13e), segments: 14, color: pick(#FFD6A5, #FFB4A2, #F7C59F))
}`,
  },
  {
    id: 'scene_city_planet',
    group: 'Scènes',
    label: 'Mini-planète ville',
    code: `# Mini-planète : une ville de gratte-ciel, ses parcs et ses lacs, des lampadaires aux carrefours
POLYHEDRA::base = DualGeodesicIcosahedron10
POLYHEDRA::seed = 12
PALETTE::verre = #9DB4C8, #6E8CA8, #8FA3B8, #A7B9C9
PALETTE::beton = #D9D4C7, #BFB8A8, #E6DFD0, #C9B79C
MATERIAL::vitre = metalness: 0.55, roughness: 0.18
MATERIAL::pierre = roughness: 0.8, grain: 0.25
MATERIAL::bitume = roughness: 0.95, grain: 0.4
MATERIAL::eau = roughness: 0.05, metalness: 0.1
MATERIAL::feuillage = roughness: 0.9, grain: 0.6

shape gratteciel { color(pick(verre)) material(vitre) extrude(height: rand(1.2e, 2.8e), scale: rand(0.78, 0.9), steps: 24, stepColor: cycle(#5A6F84, #A9C1D6)) extrude(height: 0.1e, scale: 0.8, color: #E5E7EB) }
shape tordue { color(pick(verre)) material(vitre) extrude(height: rand(1.8e, 2.6e), scale: 0.7, twist: rand(-50, 50), steps: 24, stepColor: cycle(#4E6274, #C3D4E2)) pyramid(height: 0.4e, color: #E5E7EB) }
shape artdeco { color(pick(beton)) material(pierre) extrude(height: rand(0.9e, 1.6e), scale: 0.45, steps: 4, stepped: true) }
shape immeuble { color(pick(beton)) material(pierre) extrude(height: rand(0.3e, 0.7e), scale: 0.92, steps: 6, stepColor: cycle(#8A8F96, #E2DCCD)) }
shape parc { color(#6BAA4C) material(feuillage) extrude(height: 0.05e, scale: 0.96) inset(0.35) corners(radius: rand(0.16e, 0.22e), stretch: 1.4, outset: 0.08e, segments: 12, color: pick(#2F6B2F, #3E7D32, #4C8B3A)) }
shape lac { color(#6BAA4C) material(feuillage) extrude(height: 0.04e, scale: 0.97) inset(0.15) color(#2E78C7) material(eau) extrude(height: 0.01e, scale: 0.97) }

face(6, weight: 4) { material(bitume) color(#3A3F47) inset(0.12) gratteciel() }
face(6, weight: 3) { material(bitume) color(#3A3F47) inset(0.12) immeuble() }
face(6, weight: 2) { material(bitume) color(#3A3F47) inset(0.12) artdeco() }
face(6) { material(bitume) color(#3A3F47) inset(0.12) tordue() }
face(6, weight: 3) { material(bitume) color(#3A3F47) inset(0.08) parc() }
face(6) { material(bitume) color(#3A3F47) inset(0.08) lac() }
face(5) { material(bitume) color(#3A3F47) inset(0.12) color(#B8C4CC) material(vitre) extrude(height: 2.8e, scale: 0.4, twist: 36, steps: 24, stepColor: gradient(#3A4B5C, #6E8CA8, #DCE6EE)) pyramid(height: 0.9e, color: #F3F4F6) }
# sur un autre polyèdre, ses autres faces : des immeubles
face(*) { material(bitume) color(#3A3F47) inset(0.12) immeuble() }
vertices { material(emissive) sphere(radius: 0.035e, segments: 8, color: #FDE68A) }`,
  },
  {
    id: 'wood_marquetry',
    group: 'Bois',
    label: 'Marqueterie : érable et palissandre',
    code: `# Marqueterie : bois clair et bois sombre, vernis brillant
POLYHEDRA::base = Cuboctahedron
MATERIAL::erable = roughness: 0.25, metalness: 0, clearcoat: 1, wood: 0.35, figure: 0.3
MATERIAL::palissandre = roughness: 0.25, metalness: 0, clearcoat: 1, wood: 1, figure: 0.6

face(4) {
  material(palissandre)
  color(#8A4B2E)
  extrude(height: 0.02e)
}

face(*) {
  material(erable)
  color(#EFD9AE)
  extrude(height: 0.02e)
}`,
  },
  {
    id: 'wood_inlay',
    group: 'Bois',
    label: 'Marqueterie : parquet et étoiles',
    code: `# Marqueterie : placages de bois clair et sombre, filets et étoiles incrustés, vernis brillant
POLYHEDRA::base = TruncatedOctahedron
MATERIAL::placage = roughness: 0.4, metalness: 0, clearcoat: 0.5, wood: 0.8, figure: 0.4
MATERIAL::placage_travers = roughness: 0.4, metalness: 0, clearcoat: 0.5, wood: 0.8, figure: 0.4, textureAngle: 90

face(4) {
  material(placage)
  color(#4A2618)
  inset(ratio: 0.1e)
  color(#E9CB92)
  inset(ratio: 0.03e)
  color(#5C2E1C)
  extrude(height: 0.004)
  material(placage_travers)
  engrave(motif: checker, scale: 0.85, depth: 0.006, color: #E3C088)
}

face(*) {
  material(placage)
  color(#4A2618)
  inset(ratio: 0.1e)
  color(#E9CB92)
  inset(ratio: 0.03e)
  color(#4A2618)
  extrude(height: 0.004)
  engrave(motif: weave_warp, scale: 0.8, depth: 0.006, color: #B9783F)
  material(placage_travers)
  engrave(motif: weave_weft, scale: 0.8, depth: 0.006, color: #8A4B2A)
  material(placage)
  engrave(motif: circle, scale: 0.66, depth: 0.010, color: #3A1C12)
  engrave(motif: star, scale: 0.6, depth: 0.014, color: #EFD9AE)
}`,
  },
  {
    id: 'wood_walnut_burl',
    group: 'Bois',
    label: 'Marqueterie : ronce de noyer',
    code: `# Ronce de noyer : très flammée, vernie, le fil change de sens à chaque face
POLYHEDRA::base = Octahedron
MATERIAL::noyer = roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, wood: 0.95, figure: 1

face(*) {
  material(noyer, textureAngle: pick(0, 45, 90, 135))
  color(spread(#7E5232, #714728, #8A5C3A))
  extrude(height: 0.02e)
}`,
  },
  {
    id: 'wood_oak',
    group: 'Bois',
    label: 'Meuble : chêne clair ciré',
    code: `# Chêne clair ciré : veiné, satiné
POLYHEDRA::base = Cube
MATERIAL::chene = roughness: 0.5, metalness: 0, clearcoat: 0.2, clearcoatRoughness: 0.4, wood: 0.7, figure: 0.45

face(*) {
  material(chene)
  color(#C08E52)
}`,
  },
  {
    id: 'wood_mahogany',
    group: 'Bois',
    label: 'Meuble : acajou verni',
    code: `# Acajou verni : rouge, à peine veiné, brillant
POLYHEDRA::base = Dodecahedron
MATERIAL::acajou = roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, wood: 0.5, figure: 0.15

face(*) {
  material(acajou)
  color(#7A3220)
  extrude(height: 0.03e)
}`,
  },
  {
    id: 'wood_pine',
    group: 'Bois',
    label: 'Rustique : pin noueux',
    code: `# Pin noueux : blond, mat, plein de nœuds
POLYHEDRA::base = TruncatedTetrahedron
MATERIAL::pin = roughness: 0.8, metalness: 0, wood: 0.6, figure: 0.3, knots: 1, grain: 0.15

face(*) {
  material(pin)
  color(#DDAC66)
}`,
  },
  {
    id: 'wood_old_oak',
    group: 'Bois',
    label: 'Rustique : vieux chêne',
    code: `# Vieux chêne : sombre, mat, les veines en relief, fendu et piqué des vers
POLYHEDRA::base = RhombicDodecahedron
MATERIAL::vieux_chene = roughness: 0.75, metalness: 0, wood: 1, figure: 0.4, knots: 0.4, grain: 0.7, aged: 0.6

face(*) {
  material(vieux_chene)
  color(spread(#7A5233, #6B4529, #86603E))
  extrude(height: 0.03e)
}`,
  },
  {
    id: 'stone_white_marble',
    group: 'Pierre',
    label: 'Marbre blanc de Carrare',
    code: `# Marbre blanc de Carrare : veines grises, poli
POLYHEDRA::base = Dodecahedron
MATERIAL::pierre = metalness: 0, roughness: 0.15, clearcoat: 0.4, marble: 0.6

face(*) {
  material(pierre)
  color(#EDEBE6)
}`,
  },
  {
    id: 'stone_black_marble',
    group: 'Pierre',
    label: 'Marbre noir',
    code: `# Marbre noir (Nero Marquina) : veines blanches, poli miroir
POLYHEDRA::base = Octahedron
MATERIAL::pierre = metalness: 0, roughness: 0.12, clearcoat: 0.6, marble: 0.8

face(*) {
  material(pierre)
  color(#1C1C1E)
}`,
  },
  {
    id: 'stone_pink_marble',
    group: 'Pierre',
    label: 'Marbre rose',
    code: `# Marbre rose : veines brunes, poli
POLYHEDRA::base = Icosahedron
MATERIAL::pierre = metalness: 0, roughness: 0.18, clearcoat: 0.4, marble: 0.5

face(*) {
  material(pierre)
  color(#E2B4A6)
}`,
  },
  {
    id: 'stone_granite',
    group: 'Pierre',
    label: 'Granit gris',
    code: `# Granit gris : cristaux noirs, blancs et gris, poli ; le quartz brille
POLYHEDRA::base = Cube
MATERIAL::pierre = metalness: 0, roughness: 0.3, granite: 0.8

face(*) {
  material(pierre)
  color(#A3A19C)
}`,
  },
  {
    id: 'stone_pink_granite',
    group: 'Pierre',
    label: 'Granit rose',
    code: `# Granit rose : feldspath rose, mica noir, quartz
POLYHEDRA::base = TruncatedOctahedron
MATERIAL::pierre = metalness: 0, roughness: 0.3, granite: 0.85

face(*) {
  material(pierre)
  color(#C98B78)
}`,
  },
  {
    id: 'stone_basalt',
    group: 'Pierre',
    label: 'Basalte',
    code: `# Basalte : une colonne, sombre, au grain fin, mate
POLYHEDRA::base = HexagonalPrism
MATERIAL::pierre = metalness: 0, roughness: 0.75, granite: 0.25, textureScale: 0.5

face(*) {
  material(pierre)
  color(#3B3D40)
}`,
  },
  {
    id: 'stone_quartzite',
    group: 'Pierre',
    label: 'Quartzite',
    code: `# Quartzite : grain de sucre qui scintille, à peine veinée
POLYHEDRA::base = RhombicDodecahedron
MATERIAL::pierre = metalness: 0, roughness: 0.35, granite: 0.3, marble: 0.2, textureScale: 0.6

face(*) {
  material(pierre)
  color(#E3D7C4)
}`,
  },
  {
    id: 'fabric_linen',
    group: 'Tissu',
    label: 'Coussins de lin',
    code: `# Coussins de lin : toile écrue, fils irréguliers
POLYHEDRA::base = Cube
MATERIAL::tissu = metalness: 0, roughness: 0.9, weave: 0.8, sheen: 0.3, textureScale: 0.7

face(*) {
  material(tissu)
  color(#CDBEA2)
  extrude(anchor: center, height: 0.2e, round: 3, roundSize: 0.3, bevel: 0.08e, bevelSteps: 4)
}`,
  },
  {
    id: 'fabric_denim',
    group: 'Tissu',
    label: 'Coussins en jean',
    code: `# Jean : sergé bleu, trame blanche, lignes en biais
POLYHEDRA::base = TruncatedOctahedron
MATERIAL::tissu = metalness: 0, roughness: 0.85, twill: 0.8, textureScale: 0.5

face(*) {
  material(tissu)
  color(#2A4570)
  extrude(anchor: center, height: 0.2e, round: 3, roundSize: 0.3, bevel: 0.08e, bevelSteps: 4)
}`,
  },
  {
    id: 'fabric_velvet',
    group: 'Tissu',
    label: 'Velours',
    code: `# Velours : la lumière glisse sur le poil, aux bords des coussins
POLYHEDRA::base = Rhombicuboctahedron
MATERIAL::tissu = metalness: 0, roughness: 0.95, weave: 0.15, sheen: 1, textureScale: 0.4

face(*) {
  material(tissu)
  color(#7A1E3A)
  extrude(anchor: center, height: 0.2e, round: 3, roundSize: 0.3, bevel: 0.08e, bevelSteps: 4)
}`,
  },
  {
    id: 'fabric_silk',
    group: 'Tissu',
    label: 'Satin de soie',
    code: `# Satin de soie : lisse et lustré, deux couleurs qui alternent
POLYHEDRA::base = Icosidodecahedron
MATERIAL::soie = metalness: 0, roughness: 0.35, weave: 0.2, sheen: 0.7, textureScale: 0.3

face(*) {
  material(soie)
  color(spread(#C9A24A, #1F5C5B))
  extrude(anchor: center, height: 0.2e, round: 3, roundSize: 0.3, bevel: 0.08e, bevelSteps: 4)
}`,
  },
  {
    id: 'paper_kraft',
    group: 'Papier',
    label: 'Papier kraft plié',
    code: `# Papier kraft : brun, mat, fibres sombres ; chaque face pliée en pointe
POLYHEDRA::base = Icosahedron
MATERIAL::papier = metalness: 0, roughness: 0.9, paper: 0.6

face(*) {
  material(papier)
  color(#B88A5A)
  pyramid(height: 0.3e)
}`,
  },
  {
    id: 'paper_washi',
    group: 'Papier',
    label: 'Papier japonais (washi)',
    code: `# Washi : papier japonais, longues fibres visibles
POLYHEDRA::base = Dodecahedron
MATERIAL::papier = metalness: 0, roughness: 0.9, paper: 1, textureScale: 2

face(*) {
  material(papier)
  color(#F0E9DA)
  pyramid(height: 0.5e)
}`,
  },
  {
    id: 'paper_origami',
    group: 'Papier',
    label: 'Origami',
    code: `# Origami : papier de couleur, une couleur par face, plié en étoile
POLYHEDRA::base = Cuboctahedron
MATERIAL::papier = metalness: 0, roughness: 0.8, paper: 0.4

face(*) {
  material(papier)
  color(spread(#D64545, #F2B134, #2F8F83, #3A5BA0))
  pyramid(height: 0.6e)
}`,
  },
  ...TABLE_PRESETS,
];

export function parseDSL(source) {
  const program = {
    base: 'TruncatedIcosahedron',
    dual: false,
    stand: null,
    morph: null,
    unfold: null,
    scale: null,
    seed: null,
    palettes: {},
    paletteAdjust: {},
    materials: {},
    hideBody: false,
    hideEdges: false,
    hideVertices: false,
    smooth: false,
    stl: { size: null },
    blender: { smooth: false, samples: null },
    photo: {},
    film: {},
    camera: {},
    lights: {},
    studio: null,
    background: {},
    socle: null,
    table: null,
    anim: {},
    shapes: [],
    faceRules: [],
    edgeRules: [],
    vertexRules: [],
  };

  // Strip comments (# not followed by a hex color, or //, but for an address)
  const cleaned = source
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/(^|\s)#(?![0-9a-fA-F]{3,8}\b).*$/, '')
        .replace(/(?<!https?:)\/\/.*$/i, '')
        .trim()
    )
    .join('\n');

  let pos = 0;
  const len = cleaned.length;

  function skipWS() {
    while (pos < len && /\s/.test(cleaned[pos])) pos++;
  }

  function readUntil(regex) {
    const start = pos;
    while (pos < len && !regex.test(cleaned[pos])) pos++;
    return cleaned.slice(start, pos).trim();
  }

  function readBlock() {
    skipWS();
    if (cleaned[pos] !== '{') {
      throw new Error(`Attendu '{' près de "${cleaned.slice(pos, pos + 20)}"`);
    }
    pos++; // skip '{'
    let depth = 1;
    const start = pos;
    while (pos < len && depth > 0) {
      if (cleaned[pos] === '{') depth++;
      else if (cleaned[pos] === '}') depth--;
      pos++;
    }
    if (depth !== 0) throw new Error("Accolade '{' non fermée");
    return cleaned.slice(start, pos - 1);
  }

  // camera(…) and the old CAMERA:: lines say the same thing: one way per model
  let cameraWriting = null;
  const cameraBy = (way) => {
    if (cameraWriting && cameraWriting !== way) throw new Error('camera(…) et les lignes CAMERA:: disent la même chose : garder camera(…) seul');
    if (way === 'element' && cameraWriting) throw new Error('Un seul camera(…) par modèle');
    cameraWriting = way;
  };
  const oldCamera = () => cameraBy('directive');
  // studio(…) and the old LIGHT:: and BACKGROUND:: lines the same
  let studioWriting = null;
  const studioBy = (way) => {
    if (studioWriting && studioWriting !== way) throw new Error('studio(…) et les lignes LIGHT:: ou BACKGROUND:: disent la même chose : garder studio(…) seul');
    if (way === 'element' && studioWriting) throw new Error('Un seul studio(…) par modèle');
    studioWriting = way;
  };
  /** An old LIGHT::key_… line: its lamp in program.lights, its intensity in the unit of studio(…), 1 being that of classic. */
  const oldLight = (lamp, setting, value) => {
    studioBy('directive');
    const settings = (program.lights[lamp] ||= {});
    if (setting === 'intensity') {
      const unit = OLD_LIGHT_UNIT[lamp];
      settings.intensity = typeof value === 'number' ? Math.round((value / unit) * 1000) / 1000 : timeExprOf(`(${value.src}) / ${unit}`, 'number');
    } else settings[setting] = value;
  };
  let cameraFormat = false;

  /** What is between the parentheses that start at pos, nested ones included; pos goes past them. */
  function readParens() {
    skipWS();
    if (cleaned[pos] !== '(') throw new Error(`Attendu '(' près de "${cleaned.slice(pos, pos + 20)}"`);
    let depth = 0;
    const start = pos + 1;
    for (; pos < len; pos++) {
      if (cleaned[pos] === '(') depth++;
      else if (cleaned[pos] === ')' && --depth === 0) break;
    }
    if (depth !== 0) throw new Error("Parenthèse '(' non fermée");
    pos++;
    return cleaned.slice(start, pos - 1);
  }

  while (pos < len) {
    skipWS();
    if (pos >= len) break;

    const rest = cleaned.slice(pos);

    // Named color palette directive: PALETTE::name = #c1, #c2, #c3
    const palMatch = rest.match(/^PALETTE::([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([^\n;]+)/i);
    if (palMatch) {
      const palName = palMatch[1].trim();
      // the colours, then settings for all of them: PALETTE::x = #a, #b, hue: 30, sat: -0.2 (colorAdjust.js)
      const colors = [];
      const adjust = {};
      for (const item of splitTopLevelCommas(palMatch[2])) {
        // (a palette of motifs holds svg:name entries: only the four settings are read as settings)
        const setting = item.match(/^(hue|sat|bright|chroma)\s*:\s*(.+)$/);
        if (setting) {
          adjust[setting[1]] = parseVal(setting[2]);
          continue;
        }
        // hsb(220, 0.7, 0.84), kept as written; the engine makes it #rrggbb
        if (/^hsb\s*\(/i.test(item)) {
          if (!hsbTextToHex(item)) throw new Error(`PALETTE::${palName} : hsb(…) y prend trois nombres : « ${item} »`);
          colors.push(item.replace(/\s+/g, ' '));
          continue;
        }
        colors.push(...item.split(/\s+/).map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean));
      }
      if (colors.length > 0) {
        program.palettes[palName] = colors;
        if (Object.keys(adjust).length) program.paletteAdjust[palName] = adjust;
      }
      pos += palMatch[0].length;
      continue;
    }

    // The point the camera looks at: CAMERA::target = x, y, z (a list, so the line is read to its end), or auto: the
    // middle of what was built
    const camTargetMatch = rest.match(/^CAMERA::target\s*=\s*([^\n;]+)/i);
    if (camTargetMatch) {
      oldCamera();
      if (/^auto$/i.test(camTargetMatch[1].trim())) {
        program.camera.target = 'auto';
        pos += camTargetMatch[0].length;
        continue;
      }
      const xyz = splitTopLevelCommas(camTargetMatch[1]).map((v) => timeExprOf(v, 'number') ?? Number(v));
      if (xyz.length !== 3 || !xyz.every((v) => typeof v === 'object' || Number.isFinite(v))) {
        throw new Error(`CAMERA::target invalide : "${camTargetMatch[1].trim()}" (attendu : x, y, z ou auto)`);
      }
      program.camera.target = xyz;
      pos += camTargetMatch[0].length;
      continue;
    }

    // The other CAMERA:: values as an expression of t, read to the end of the line: CAMERA::azimuth = 35 + 360 * t. A
    // plain number is read below, with the other directives
    const camTimeMatch = rest.match(/^CAMERA::(azimuth|elevation|distance|roll|fov)\s*=\s*([^\n;]+)/i);
    const camTime = camTimeMatch && timeExprOf(camTimeMatch[2], 'number');
    if (camTime !== null) {
      const key = camTimeMatch[1].toLowerCase();
      oldCamera();
      if (key === 'fov') throw new Error('CAMERA::fov ne suit pas t : écrire camera(focal: …), la focale en millimètres');
      if (typeof camTime !== 'object') throw new Error(`CAMERA::${key} invalide : "${camTimeMatch[2].trim()}" (attendu : un nombre)`);
      program.camera[key] = camTime;
      pos += camTimeMatch[0].length;
      continue;
    }

    // The place around the model: BACKGROUND::place = meadow, BACKGROUND::turn = 90 * t
    const placeMatch = rest.match(/^BACKGROUND::([a-z_]+)\s*=\s*([^\n;]+)/i);
    if (placeMatch) {
      const [key, raw] = [placeMatch[1].toLowerCase(), placeMatch[2].trim()];
      studioBy('directive');
      if (key === 'place') {
        const place = placeOf(raw);
        if (!place) throw new Error(`Lieu inconnu : "${raw}" (attendu : ${Object.keys(PLACES).join(', ')}, https://polyhaven.com/a/…)`);
        program.background.place = place;
      } else if (['turn', 'light', 'blur'].includes(key)) {
        const value = timeExprOf(raw, 'number') ?? (raw === '' ? NaN : Number(raw));
        if (typeof value !== 'object' && !Number.isFinite(value)) throw new Error(`BACKGROUND::${key} invalide : "${raw}" (attendu : un nombre)`);
        const max = { light: 10, blur: 1 }[key];
        program.background[key] = typeof value === 'number' && max ? clampVal(value, 0, max) : value;
      } else throw new Error(`Directive inconnue : BACKGROUND::${key} (attendu : place, turn, light ou blur)`);
      pos += placeMatch[0].length;
      continue;
    }

    // The lights the same: LIGHT::key_azimuth = 360 * t, LIGHT::key_color = linear(#fff8ee, #ff8a3d)
    const lightTimeMatch = rest.match(/^LIGHT::(key|fill)_(color|intensity|azimuth|elevation)\s*=\s*([^\n;]+)/i);
    if (lightTimeMatch) {
      const [lamp, setting] = [lightTimeMatch[1].toLowerCase(), lightTimeMatch[2].toLowerCase()];
      const raw = lightTimeMatch[3].trim();
      const node = timeExprOf(raw, setting === 'color' ? 'string' : 'number');
      if (node !== null) {
        if (typeof node !== 'object') {
          throw new Error(setting === 'color'
            ? `LIGHT::${lamp}_${setting} invalide : "${raw}" (attendu : une couleur)`
            : `LIGHT::${lamp}_${setting} invalide : "${raw}" (attendu : un nombre)`);
        }
        oldLight(lamp, setting, node);
        pos += lightTimeMatch[0].length;
        continue;
      }
    }

    // ANIM::turn = 360 (degrees over the animation, from 0) or an expression of t, read to the end of the line:
    // ANIM::turn = ease_in_out(-90, 0) starts a quarter turn away and comes to rest on the studio's view. ANIM::hue the same
    // for the hue of every colour: ANIM::hue = ease_in_out(-180, 0) comes half round the colour circle
    const turnMatch = rest.match(/^ANIM::(turn|hue)\s*=\s*([^\n;]+)/i);
    if (turnMatch) {
      const key = turnMatch[1].toLowerCase();
      const raw = turnMatch[2].trim();
      const node = parseTimeExpr(raw);
      const num = Number(raw);
      if (!node && !Number.isFinite(num)) throw new Error(`ANIM::${key} invalide : "${raw}" (attendu : un nombre)`);
      program.anim[key] = node || num;
      pos += turnMatch[0].length;
      continue;
    }

    // Named custom PBR material directive: MATERIAL::name = metalness: 0.9, roughness: 0.2, ...
    const matDefMatch = rest.match(/^MATERIAL::([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([^\n;]+)/i);
    if (matDefMatch) {
      const matName = matDefMatch[1].trim();
      const { named } = parseArgs(matDefMatch[2].trim());
      const def = {};
      for (const p of PBR_PROP_DEFS) {
        if (named[p.key] !== undefined) def[p.key] = clampVal(toNum(named[p.key], p.default), p.min, p.dslMax ?? p.max);
      }
      program.materials[matName] = def;
      pos += matDefMatch[0].length;
      continue;
    }

    // POLYHEDRA::scale = x, y, z: stretch the polyhedron along the axes of the scene
    const scaleMatch = rest.match(/^POLYHEDRA::scale\s*=\s*([^\n;]*)/i);
    if (scaleMatch) {
      const rawVal = scaleMatch[1].trim();
      // each number may be an expression of t (then between commas): POLYHEDRA::scale = 1, ease_in_out(0.3, 1), 1
      const timed = splitTopLevelCommas(rawVal).map((v) => timeExprOf(v, 'number') ?? Number(v));
      const nums = timed.some((x) => typeof x === 'object') ? timed : rawVal.split(/\s*,\s*|\s+/).filter(Boolean).map(Number);
      if (nums.length !== 3 || nums.some((x) => typeof x !== 'object' && !(Number.isFinite(x) && x > 0))) {
        throw new Error(`POLYHEDRA::scale invalide : "${rawVal}" (attendu : trois nombres positifs, par exemple 1, 0.7, 2.5)`);
      }
      // an expression is kept within the same limits when it has its value (workingPolyhedron)
      program.scale = nums.every((x) => x === 1) ? null : nums.map((x) => (typeof x === 'object' ? x : clampVal(x, 0.05, 20)));
      pos += scaleMatch[0].length;
      continue;
    }

    // POLYHEDRA::morph = Octahedron, 0.5 (or an expression of t) [, mode: blend]: the shape on its way to another polyhedron
    const morphMatch = rest.match(/^POLYHEDRA::morph\s*=\s*([^\n;]*)/i);
    if (morphMatch) {
      const rawVal = morphMatch[1].trim();
      const parts = splitTopLevelCommas(rawVal);
      const at = parts.findIndex((p) => /^mode\s*:/i.test(p));
      const mode = at < 0 ? null : parts.splice(at, 1)[0].replace(/^mode\s*:\s*/i, '').toLowerCase();
      const [to, rawAmount = '0.5', ...more] = parts;
      const amount = timeExprOf(rawAmount, 'number') ?? Number(rawAmount);
      if (!/^(?![\d.]+$)[\w.-]+$/.test(to ?? '') || more.length || (typeof amount !== 'object' && !(amount >= 0 && amount <= 1))) {
        throw new Error(`POLYHEDRA::morph invalide : "${rawVal}" (attendu : un polyèdre ou dual, puis un nombre de 0 à 1, par exemple Octahedron, 0.5)`);
      }
      if (mode !== null && !MORPH_MODES.includes(mode)) {
        throw new Error(`Mode de POLYHEDRA::morph invalide : "${mode}" (attendu : ${MORPH_MODES.join(', ')})`);
      }
      program.morph = { to: to.toLowerCase() === MORPH_DUAL ? MORPH_DUAL : to, amount, ...(mode && { mode }) };
      pos += morphMatch[0].length;
      continue;
    }

    // POLYHEDRA::unfold = 0.5 (or an expression of t): the polyhedron opened flat, from 0 (closed) to 1 (its net)
    const unfoldMatch = rest.match(/^POLYHEDRA::unfold\s*=\s*([^\n;]*)/i);
    if (unfoldMatch) {
      const rawVal = unfoldMatch[1].trim();
      const amount = timeExprOf(rawVal, 'number') ?? (rawVal ? Number(rawVal) : NaN);
      if (typeof amount !== 'object' && !(amount >= 0 && amount <= 1)) {
        throw new Error(`POLYHEDRA::unfold invalide : "${rawVal}" (attendu : un nombre de 0, fermé, à 1, à plat)`);
      }
      program.unfold = { amount };
      pos += unfoldMatch[0].length;
      continue;
    }

    // CFDG3-style namespaced directives: NAMESPACE::key = value
    // Supports POLYHEDRA::base, POLYHEDRA::dual, POLYHEDRA::seed, VIEW::hide_*,
    // STL::size, BLENDER::smooth/samples, PHOTO::samples, FILM::samples, CAMERA::* (the old camera(…)), LIGHT::*
    const nsMatch = rest.match(/^([a-zA-Z_]+)::([a-zA-Z0-9_]+)\s*=\s*([^\s\n;]+)/);
    if (nsMatch) {
      const ns = nsMatch[1].toUpperCase();
      const key = nsMatch[2].toLowerCase();
      const rawVal = nsMatch[3];
      const boolVal = rawVal.toLowerCase() === 'true' || rawVal === '1';

      if (ns === 'POLYHEDRA') {
        if (key === 'base') program.base = rawVal;
        else if (key === 'dual') program.dual = boolVal;
        else if (key === 'stand') {
          const stand = rawVal.toLowerCase();
          if (!STANDS.includes(stand)) throw new Error(`POLYHEDRA::stand invalide : "${rawVal}" (attendu : ${STANDS.join(', ')})`);
          program.stand = stand;
        }
        else if (key === 'seed') {
          const cleanSeed = rawVal.replace(/^['"]|['"]$/g, '');
          program.seed = /^-?\d+$/.test(cleanSeed) ? parseInt(cleanSeed, 10) : cleanSeed;
        }
      } else if (ns === 'VIEW') {
        if (key === 'hide_body' || key === 'hide_faces') program.hideBody = boolVal;
        else if (key === 'hide_edges') program.hideEdges = boolVal;
        else if (key === 'hide_vertices') program.hideVertices = boolVal;
      } else if (ns === 'STL') {
        if (key === 'size' || key === 'diameter') {
          const num = parseFloat(rawVal);
          if (!Number.isNaN(num) && num > 0) program.stl.size = num;
        }
      } else if (ns === 'BLENDER') {
        if (key === 'smooth') {
          program.blender.smooth = boolVal;
          program.smooth = boolVal;
        } else if (key === 'samples') {
          const num = Math.round(parseFloat(rawVal));
          if (!Number.isNaN(num) && num >= 1) program.blender.samples = num;
        }
      } else if (ns === 'PHOTO' || ns === 'FILM') {
        // the still image of ◉ Photo, and each image of a film in photo quality
        // FILM::format = wide and FILM::size = 1080 give the film its picture (filmFormat.js)
        const num = Number(rawVal);
        if (ns === 'FILM' && key === 'format') {
          const format = rawVal.toLowerCase();
          if (!Object.hasOwn(FILM_FORMATS, format)) throw new Error(`FILM::format invalide : "${rawVal}" (attendu : ${Object.keys(FILM_FORMATS).join(', ')})`);
          // the old writing of camera(format: …), still read
          if (cameraFormat) throw new Error('camera(format: …) et FILM::format disent la même chose : garder camera(format: …) seul');
          program.film.format = format;
          pos += nsMatch[0].length;
          continue;
        }
        if (ns === 'FILM' && key === 'size') {
          if (!(num >= 240 && num <= 2160)) throw new Error(`FILM::size invalide : "${rawVal}" (attendu : de 240 à 2160 pixels)`);
          program.film.size = Math.round(num);
          pos += nsMatch[0].length;
          continue;
        }
        if (key !== 'samples' && ns === 'FILM') throw new Error(`Directive inconnue : FILM::${key} (attendu : format, size ou samples)`);
        if (key !== 'samples') throw new Error(`Directive inconnue : PHOTO::${key} (attendu : samples)`);
        if (!(num >= 1)) throw new Error(`${ns}::samples invalide : "${rawVal}" (attendu : un nombre à partir de 1)`);
        program[ns.toLowerCase()].samples = Math.round(clampVal(num, 1, 10000));
      } else if (ns === 'CAMERA') {
        // the old writing of camera(…), still read: the field of view becomes a focal length
        oldCamera();
        const num = parseFloat(rawVal);
        if (!Number.isNaN(num)) {
          if (key === 'roll') program.camera.roll = clampVal(num, -180, 180);
          else if (key === 'azimuth') program.camera.azimuth = num;
          else if (key === 'elevation') program.camera.elevation = clampVal(num, -85, 85);
          else if (key === 'distance' && num > 0.2) program.camera.distance = num;
          else if (key === 'fov' && num >= 10 && num <= 120) program.camera.focal = Math.round(focalOfFov(num) * 10) / 10;
        }
      } else if (ns === 'ANIM') {
        // ANIM::frames = 96, ANIM::fps = 24, ANIM::turn = 360, ANIM::loop = true: see timeExpr.js for `t`
        const num = parseFloat(rawVal);
        if (key === 'loop') program.anim.loop = boolVal;
        else if (Number.isNaN(num)) throw new Error(`ANIM::${key} invalide : "${rawVal}" (attendu : un nombre)`);
        else if (key === 'frames') program.anim.frames = Math.round(clampVal(num, 1, 10000));
        else if (key === 'fps') program.anim.fps = clampVal(num, 1, 120);
        else throw new Error(`Directive inconnue : ANIM::${key} (attendu : frames, fps, turn, hue ou loop)`);
      } else if (ns === 'LIGHT') {
        // the old writing of studio { light(…) }, still read
        const old = key.match(/^(key|fill)_(color|intensity|azimuth|elevation)$/);
        if (old && old[2] === 'color') oldLight(old[1], 'color', rawVal);
        else if (old) {
          const num = parseFloat(rawVal);
          if (!Number.isNaN(num)) {
            if (old[2] === 'intensity') oldLight(old[1], 'intensity', Math.max(0, num));
            else oldLight(old[1], old[2], old[2] === 'elevation' ? clampVal(num, -89, 89) : num);
          }
        }
      } else if (ns === 'SOCLE') {
        throw new Error('Les directives SOCLE:: n’existent plus : écrire un bloc socle { color(…) material(…) }');
      }
      pos += nsMatch[0].length;
      continue;
    }

    // Legacy base: PolyName
    const baseMatch = rest.match(/^base\s*:\s*([^\s\n;]+)/i);
    if (baseMatch) {
      program.base = baseMatch[1].trim();
      pos += baseMatch[0].length;
      continue;
    }

    // dual
    const dualMatch = rest.match(/^dual\b(?:\(\))?/i);
    if (dualMatch) {
      program.dual = true;
      pos += dualMatch[0].length;
      continue;
    }

    // hide_body / hide_edges / hide_vertices
    const hideMatch = rest.match(/^hide_body\b(?:\(\))?/i);
    if (hideMatch) {
      program.hideBody = true;
      pos += hideMatch[0].length;
      continue;
    }

    const hideEdgesMatch = rest.match(/^hide_edges\b(?:\(\))?/i);
    if (hideEdgesMatch) {
      program.hideEdges = true;
      pos += hideEdgesMatch[0].length;
      continue;
    }

    const hideVertsMatch = rest.match(/^hide_vertices\b(?:\(\))?/i);
    if (hideVertsMatch) {
      program.hideVertices = true;
      pos += hideVertsMatch[0].length;
      continue;
    }

    // Legacy top-level smooth (mapped to blender { smooth: true })
    const smoothMatch = rest.match(/^smooth\b(?:\(\))?/i);
    if (smoothMatch) {
      program.smooth = true;
      program.blender.smooth = true;
      pos += smoothMatch[0].length;
      continue;
    }

    // stl { size: 80 } — 3D printing export directive
    const stlMatch = rest.match(/^stl\b/i);
    if (stlMatch) {
      pos += stlMatch[0].length;
      const body = readBlock();
      const sizeMatch = body.match(/\b(?:size|diameter)\s*(?::|\()\s*([+-]?\d*\.?\d+)/i);
      if (sizeMatch) {
        const val = parseFloat(sizeMatch[1]);
        if (!Number.isNaN(val) && val > 0) program.stl.size = val;
      }
      continue;
    }

    // blender { smooth: true } — Blender GLB/OBJ export directive
    const blenderMatch = rest.match(/^blender\b/i);
    if (blenderMatch) {
      pos += blenderMatch[0].length;
      const body = readBlock();
      const smMatch = body.match(/\bsmooth\b(?:\s*:\s*(true|false|1|0)|\s*\(\s*(true|false)?\s*\))?/i);
      if (smMatch) {
        const raw = (smMatch[1] ?? smMatch[2] ?? 'true').toLowerCase();
        const isSmooth = raw === 'true' || raw === '1';
        program.blender.smooth = isSmooth;
        program.smooth = isSmooth;
      }
      continue;
    }

    // shape name, shape name(weight: 3)
    const shapeMatch = rest.match(/^shape\s+([a-zA-Z_]\w*)\s*(?:\(([^)]*)\))?/i);
    if (shapeMatch) {
      pos += shapeMatch[0].length;
      const name = shapeMatch[1];
      if (isReservedName(name)) throw new Error(`« ${name} » est un mot du langage : choisir un autre nom de forme`);
      const rawOps = parseOps(readBlock(), 'shape');
      program.shapes.push({
        name,
        ...takeWeight(parseArgs(shapeMatch[2] || '').named),
        hidden: rawOps.some((o) => o.type === 'hide'),
        ops: rawOps.filter((o) => o.type !== 'hide'),
      });
      continue;
    }

    // face(N), face(*), face(up), face(4, down), face(up: 45)
    const faceMatch = rest.match(/^face\s*\(([^)]*)\)/i);
    if (faceMatch) {
      pos += faceMatch[0].length;
      const body = readBlock();
      const selector = parseFaceSelector(faceMatch[1]);
      const rawOps = parseOps(body, 'face');
      const hidden = rawOps.some((o) => o.type === 'hide');
      program.faceRules.push({
        ...selector,
        hidden,
        ops: rawOps.filter((o) => o.type !== 'hide'),
      });
      continue;
    }

    // edges, edges(*), edges(base), edges(all), edges(5, 6), edges(5, *), edges(len: 1), edges(4, 4, len: 2)
    const edgeMatch = rest.match(/^edges(?:\s*\(([^)]*)\))?/i);
    if (edgeMatch) {
      pos += edgeMatch[0].length;
      const body = readBlock();
      const selector = parseEdgeSelector(edgeMatch[1] || '');
      const rawOps = parseOps(body, 'edge');
      const hidden = rawOps.some((o) => o.type === 'hide');
      program.edgeRules.push({
        ...selector,
        hidden,
        ops: rawOps.filter((o) => o.type !== 'hide'),
      });
      continue;
    }

    // vertices, vertices(*), vertices(base), vertices(all), vertices(5), vertices(3, 4, 4, 5)
    const vertMatch = rest.match(/^vertices(?:\s*\(([^)]*)\))?/i);
    if (vertMatch) {
      pos += vertMatch[0].length;
      const body = readBlock();
      const selector = parseVertexSelector(vertMatch[1] || '');
      const rawOps = parseOps(body, 'vertex');
      const hidden = rawOps.some((o) => o.type === 'hide');
      program.vertexRules.push({
        ...selector,
        hidden,
        ops: rawOps.filter((o) => o.type !== 'hide'),
      });
      continue;
    }

    // socle, socle(square, size: 1.2, height: 0.1): the top of a plate, with the operations of the faces
    const socleMatch = rest.match(/^socle\b(?:\s*\(([^)]*)\))?/i);
    if (socleMatch) {
      pos += socleMatch[0].length;
      if (program.socle) throw new Error('Un seul bloc socle par modèle');
      const rawOps = parseOps(readBlock(), 'face');
      program.socle = {
        ...parseSocleSelector(socleMatch[1] || ''),
        hidden: rawOps.some((o) => o.type === 'hide'),
        ops: rawOps.filter((o) => o.type !== 'hide'),
      };
      continue;
    }

    // camera(target: auto, azimuth: 35 + 360 * t, elevation: 28, distance: 5, roll: -20, focal: 35), or
    // camera(position: [3, 2, 4], target: [0, 0.2, 0]): where the camera stands, what it looks at, its lens
    if (/^camera\s*\(/i.test(rest)) {
      pos += rest.match(/^camera\s*/i)[0].length;
      cameraBy('element');
      const { format, ...camera } = parseCameraArgs(readParens());
      program.camera = camera;
      // the shape of the picture, film and photo alike: kept with the film, as FILM::format did
      if (format) {
        if (program.film.format) throw new Error('camera(format: …) et FILM::format disent la même chose : garder camera(format: …) seul');
        program.film.format = format;
        cameraFormat = true;
      }
      continue;
    }

    // studio(bright) { light(key, temperature: 5600) ambient(…) reflections(0.7) background(#eef2f7) place(meadow) }:
    // what lights the model and what is around it (studio.js)
    const studioMatch = rest.match(/^studio\b\s*/i);
    if (studioMatch && /^\s*[({]/.test(rest.slice(studioMatch[0].length))) {
      pos += studioMatch[0].length;
      studioBy('element');
      const header = cleaned[pos] === '(' ? readParens() : '';
      skipWS();
      const block = cleaned[pos] === '{' ? readBlock() : '';
      parseStudio(program, header, block);
      continue;
    }

    // table { color(…) material(…) }, table(wide, edge: 5) { … }, table(straight, edge: 3, turn: 10) { … }
    const tableMatch = rest.match(/^table\b(?:\s*\(([^)]*)\))?/i);
    if (tableMatch) {
      pos += tableMatch[0].length;
      if (program.table) throw new Error('Un seul bloc table par modèle');
      const { positional, named } = parseArgs((tableMatch[1] ?? '').trim());
      const shape = String(positional[0] ?? 'round').toLowerCase();
      if (positional.length > 1 || !Object.hasOwn(PLACE_TABLES, shape)) throw new Error(`Forme de table inconnue : "${positional.join(', ')}" (attendu : ${Object.keys(PLACE_TABLES).join(', ')})`);
      const rawOps = parseOps(readBlock(), 'face');
      if (rawOps.some((o) => !['color', 'material', 'hide'].includes(o.type))) throw new Error('La table ne prend que color(…) et material(…)');
      for (const [key, value] of Object.entries(named)) {
        if (key !== 'edge' && key !== 'turn') throw new Error(`table(…) : réglage inconnu « ${key} » (attendu : edge ou turn)`);
        if (typeof value !== 'number') throw new Error(`table(…) : ${key} demande un nombre`);
        named[key] = key === 'edge' ? clampVal(value, ...TABLE_EDGE) : clampVal(value, -180, 180);
      }
      program.table = { ...(shape === 'round' ? {} : { shape }), ...named, hidden: rawOps.some((o) => o.type === 'hide'), ops: rawOps.filter((o) => o.type !== 'hide') };
      continue;
    }

    // Unknown token
    const bad = readUntil(/[\n;]/);
    throw new Error(`Instruction inconnue : "${bad}"`);
  }

  checkShapes(program, checkLengths);
  if (program.socle) checkSocleLengths(program, program.socle.ops);
  return program;
}

export const SOCLE_OUTLINES = ['round', 'square', 'hexagon', 'octagon', 'face'];

/** The outline of the socle (a name or a number of sides), its size and the height of its plate. */
function parseSocleSelector(raw) {
  const { positional, named } = parseArgs(raw.trim());
  const text = String(positional[0] ?? 'round').trim().toLowerCase();
  const sides = /^\d+$/.test(text) ? Number(text) : null;
  if (positional.length > 1 || (sides === null ? !SOCLE_OUTLINES.includes(text) : sides < 3 || sides > 64)) {
    throw new Error(`Contour du socle invalide : "${raw}" (attendu : ${SOCLE_OUTLINES.join(', ')} ou un nombre de côtés de 3 à 64)`);
  }
  const out = { outline: sides ?? text };
  for (const [key, value] of Object.entries(named)) {
    if (key !== 'size' && key !== 'height') throw new Error(`socle(…) : réglage inconnu « ${key} » (attendu : size ou height)`);
    if (typeof value !== 'number' || !(value > 0)) throw new Error(`socle(…) : ${key} demande un nombre positif`);
    out[key] = key === 'size' ? clampVal(value, 0.2, 5) : clampVal(value, 0.005, 5);
  }
  return out;
}

/** The unit e, an edge of the polyhedron, has no meaning on the socle, nor in the shapes it uses. */
function checkSocleLengths(program, ops) {
  for (const op of ops) {
    if (op.type === 'shape') program.shapes.filter((s) => s.name === op.name).forEach((s) => checkSocleLengths(program, s.ops));
    else if (Object.values(op).some((v) => unitsOf(v).includes('e'))) {
      throw new Error('Dans un socle, les longueurs relatives s’écrivent en a (du centre du socle à ses côtés), pas en e');
    }
  }
}

/** Units of the relative lengths in a value: 0.2e, rand(0.1e, 0.2e), pick(0.1e, 0.2a)… */
function unitsOf(val) {
  if (!isRandomExpr(val)) return [];
  return [...(val.unit ? [val.unit] : []), ...(val.values || []).flatMap(unitsOf)];
}

function checkLengths(op, kind) {
  if (op.type === 'dome' && kind !== 'face') throw new Error('dome(…) ne s’emploie que dans les règles de faces');
  if (op.type === 'scatter' && kind !== 'face') throw new Error('scatter(…) ne s’emploie que dans les règles de faces');
  if ((op.scaleX !== undefined || op.scaleY !== undefined) && kind !== 'face') throw new Error('scaleX et scaleY ne s’emploient que dans les règles de faces');
  for (const [key, val] of Object.entries(op)) {
    const units = unitsOf(val);
    if (!units.length) continue;
    if (!lengthRole(kind, op.type, key)) throw new Error(`Une longueur relative (0.2e, 0.8a) ne s’emploie pas pour ${key} dans ${op.type}(…)`);
    if (kind !== 'face' && units.includes('a')) throw new Error('L’unité a (apothème) ne s’emploie que dans les règles de faces');
  }
}

function scanOpCalls(block) {
  const calls = [];
  let i = 0;
  const n = block.length;
  while (i < n) {
    while (i < n && /[\s;,]/.test(block[i])) i++;
    if (i >= n) break;
    const idMatch = block.slice(i).match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
    if (!idMatch) {
      // Advance to next newline or semicolon if stray text
      while (i < n && block[i] !== '\n' && block[i] !== ';') i++;
      continue;
    }
    const raw = idMatch[1];
    const name = raw.toLowerCase();
    i += idMatch[0].length;
    let depth = 1;
    const argStart = i;
    while (i < n && depth > 0) {
      if (block[i] === '(') depth++;
      else if (block[i] === ')') depth--;
      i++;
    }
    if (depth !== 0) {
      throw new Error(`Parenthèse '(' non fermée dans "${name}(...)"`);
    }
    calls.push({ name, raw, argsStr: block.slice(argStart, i - 1).trim() });
  }
  return calls;
}

const SCATTER_FORMS = ['sphere', 'cone', 'cylinder', 'dome'];

function toIntClamped(v, fallback, lo, hi) {
  if (isRandomExpr(v)) return v;
  return Math.max(lo, Math.min(hi, Math.round(toNum(v, fallback))));
}

function parseOps(block, kind) {
  const ops = [];
  for (const { name, raw, argsStr } of scanOpCalls(block)) {
    const { positional, named } = parseArgs(argsStr);
    if (positional.some(isStepExpr) || Object.entries(named).some(([k, v]) => isStepExpr(v) && !/^(step|corner)_?color$/i.test(k))) {
      throw new Error('cycle(…) et gradient(…) ne s’emploient que dans stepColor ou cornerColor');
    }
    const stepColor = named.stepColor ?? named.step_color;
    const cornerColor = named.cornerColor ?? named.corner_color;
    const isHiddenOp =
      named.hidden === 1 || named.hidden === true || String(named.hidden).toLowerCase() === 'true';
    const pushOp = (obj) => {
      if (isHiddenOp) obj.hidden = true;
      const dir = String(named.direction ?? '').toLowerCase();
      if (dir === 'up' || dir === 'down') obj.direction = dir;
      if (['tube', 'prism', 'beads', 'rings'].includes(obj.type) && named.outset !== undefined) {
        obj.outset = toNum(named.outset, 0);
      }
      if (kind !== 'shape') checkLengths(obj, kind); // a shape is checked once its uses are known
      ops.push(obj);
    };

    if (name === 'hide') {
      ops.push({ type: 'hide' });
    } else if (name === 'color') {
      // hue, sat, bright, chroma: settings relative to this colour, or to the current one without a colour (colorAdjust.js)
      const adjust = Object.fromEntries(COLOR_ADJUST_KEYS.filter((k) => named[k] !== undefined).map((k) => [k, toNum(named[k], 0)]));
      const rawColor = named.value ?? positional[0] ?? (Object.keys(adjust).length ? undefined : '#5b8def');
      const colorOp = { type: 'color', ...(rawColor !== undefined ? { value: isRandomExpr(rawColor) ? rawColor : String(rawColor) } : {}) };
      for (const [k, v] of Object.entries(adjust)) colorOp[k] = k === 'hue' ? v : clampVal(v, -1, 1);
      pushOp(colorOp);
    } else if (name === 'material') {
      const rawMat = named.name ?? named.value ?? positional[0] ?? 'matte';
      const matOp = { type: 'material', value: isRandomExpr(rawMat) ? rawMat : String(rawMat) };
      for (const p of PBR_PROP_DEFS) {
        if (named[p.key] !== undefined) matOp[p.key] = clampVal(toNum(named[p.key], p.default), p.min, p.dslMax ?? p.max);
      }
      pushOp(matOp);
    } else if (name === 'begin') {
      const mode = String(named.mode ?? positional[0] ?? 'union').toLowerCase();
      if (!['union', 'subtract', 'carve'].includes(mode)) throw new Error(`begin(…) : mode inconnu "${mode}" (union ou subtract)`);
      const from = String(named.from ?? 'self').toLowerCase();
      if (!['self', 'all'].includes(from)) throw new Error(`begin(…) : from inconnu "${from}" (self ou all)`);
      const cuts = mode !== 'union';
      pushOp({ type: 'begin', mode: cuts ? 'subtract' : 'union', ...(cuts && from === 'all' ? { from } : {}) });
    } else if (name === 'inset') {
      pushOp({
        type: 'inset',
        ratio: toNum(named.ratio ?? positional[0], 0.25),
        outset: toNum(named.outset, 0),
        roll: toNum(named.roll, 0),
        color: named.color,
      });
    } else if (name === 'extrude') {
      pushOp({
        type: 'extrude',
        radius: named.radius !== undefined ? toNum(named.radius, undefined) : undefined,
        sides: named.sides !== undefined ? toIntClamped(named.sides, 6, 3, 32) : undefined,
        ...(named.star !== undefined ? { star: clampVal(toNum(named.star, 0.65), 0.15, 2.0) } : {}),
        height: toNum(named.height ?? positional[0], 0.2),
        scale: toNum(named.scale ?? positional[1], 1.0),
        baseScale: toNum(named.baseScale ?? named.base_scale, 1.0),
        ...(named.scaleX !== undefined ? { scaleX: toNum(named.scaleX, 1.0) } : {}),
        ...(named.scaleY !== undefined ? { scaleY: toNum(named.scaleY, 1.0) } : {}),
        outset: toNum(named.outset, 0),
        anchor: parseAnchor(named.anchor),
        roll: toNum(named.roll, 0),
        twist: toNum(named.twist ?? named.angle ?? positional[2], 0),
        steps:
          named.steps !== undefined || positional[3] !== undefined
            ? toIntClamped(named.steps ?? positional[3], 1, 1, 64)
            : undefined,
        round: toIntClamped(named.round, 0, 0, 3),
        roundSize: clampVal(toNum(named.roundSize ?? named.round_size ?? named.roundRadius, 0.1), 0.02, 1.0),
        ...(named.fillet !== undefined ? { fillet: clampVal(toNum(named.fillet, 0), 0, 10) } : {}),
        bevel: clampVal(toNum(named.bevel, 0), 0, 10),
        bevelSteps: toIntClamped(named.bevelSteps ?? named.bevel_steps, 4, 1, 16),
        ...(named.stepped !== undefined && /^(true|1|yes)$/i.test(String(named.stepped)) ? { stepped: true } : {}),
        color: named.color,
        sideColor: named.sideColor ?? named.side_color,
        sideMaterial: named.sideMaterial ?? named.side_material,
        stepColor,
        cornerColor,
      });
    } else if (name === 'twist') {
      pushOp({
        type: 'twist',
        radius: named.radius !== undefined ? toNum(named.radius, undefined) : undefined,
        sides: named.sides !== undefined ? toIntClamped(named.sides, 6, 3, 32) : undefined,
        ...(named.star !== undefined ? { star: clampVal(toNum(named.star, 0.65), 0.15, 2.0) } : {}),
        twist: toNum(named.angle ?? named.twist ?? positional[0], 30),
        height: toNum(named.height ?? positional[1], 0.25),
        scale: toNum(named.scale ?? positional[2], 0.7),
        baseScale: toNum(named.baseScale ?? named.base_scale, 1.0),
        ...(named.scaleX !== undefined ? { scaleX: toNum(named.scaleX, 0.7) } : {}),
        ...(named.scaleY !== undefined ? { scaleY: toNum(named.scaleY, 0.7) } : {}),
        outset: toNum(named.outset, 0),
        anchor: parseAnchor(named.anchor),
        roll: toNum(named.roll, 0),
        steps: toIntClamped(named.steps ?? positional[3], 6, 1, 64),
        round: toIntClamped(named.round, 0, 0, 3),
        roundSize: clampVal(toNum(named.roundSize ?? named.round_size ?? named.roundRadius, 0.1), 0.02, 1.0),
        ...(named.fillet !== undefined ? { fillet: clampVal(toNum(named.fillet, 0), 0, 10) } : {}),
        bevel: clampVal(toNum(named.bevel, 0), 0, 10),
        bevelSteps: toIntClamped(named.bevelSteps ?? named.bevel_steps, 4, 1, 16),
        ...(named.stepped !== undefined && /^(true|1|yes)$/i.test(String(named.stepped)) ? { stepped: true } : {}),
        color: named.color,
        sideColor: named.sideColor ?? named.side_color,
        sideMaterial: named.sideMaterial ?? named.side_material,
        stepColor,
        cornerColor,
      });
    } else if (name === 'hollow') {
      pushOp({
        type: 'hollow',
        ratio: toNum(named.ratio ?? positional[0], 0.25),
        depth: toNum(named.depth ?? positional[1], 0.16),
        scale: toNum(named.scale ?? positional[2], 0.9),
        outset: toNum(named.outset, 0),
        roll: toNum(named.roll, 0),
        twist: toNum(named.twist ?? named.angle ?? positional[3], 0),
        steps:
          named.steps !== undefined || positional[4] !== undefined
            ? toIntClamped(named.steps ?? positional[4], 1, 1, 32)
            : undefined,
        bevel: clampVal(toNum(named.bevel, 0), 0, 10),
        color: named.color,
        innerColor: named.innerColor ?? named.inner_color,
        innerMaterial: named.innerMaterial ?? named.inner_material,
        sideColor: named.sideColor ?? named.side_color,
        sideMaterial: named.sideMaterial ?? named.side_material,
      });
    } else if (name === 'pyramid' || name === 'stellate') {
      pushOp({
        type: 'pyramid',
        radius: named.radius !== undefined ? toNum(named.radius, undefined) : undefined,
        sides: named.sides !== undefined ? toIntClamped(named.sides, 6, 3, 32) : undefined,
        height: toNum(named.height ?? positional[0], 0.3),
        baseScale: toNum(named.baseScale ?? named.base_scale ?? named.scale, 1.0),
        outset: toNum(named.outset, 0),
        anchor: parseAnchor(named.anchor),
        roll: toNum(named.roll, 0),
        twist: toNum(named.twist ?? named.angle, 0),
        steps: named.steps !== undefined ? toIntClamped(named.steps, 8, 1, 48) : undefined,
        round: toIntClamped(named.round, 0, 0, 3),
        roundSize: clampVal(toNum(named.roundSize ?? named.round_size ?? named.roundRadius, 0.1), 0.02, 1.0),
        bevel: clampVal(toNum(named.bevel, 0), 0, 10),
        bevelSteps: toIntClamped(named.bevelSteps ?? named.bevel_steps, 4, 1, 16),
        color: named.color,
        sideColor: named.sideColor ?? named.side_color,
        sideMaterial: named.sideMaterial ?? named.side_material,
        stepColor,
        cornerColor,
      });
    } else if (name === 'dome') {
      pushOp({
        type: 'dome',
        height: toNum(named.height ?? positional[0], 0.3),
        profile: clampVal(toNum(named.profile, 2), 0.5, 8),
        overhang: clampVal(toNum(named.overhang, 0), 0, 2),
        circle: clampVal(toNum(named.circle, 0.5), 0, 1),
        top: clampVal(toNum(named.top, 0), 0, 0.95),
        slope: clampVal(toNum(named.slope, 90), 5, 90),
        steps: toIntClamped(named.steps, 12, 2, 64),
        color: named.color,
        stepColor,
      });
    } else if (name === 'scatter') {
      const form = named.form === undefined || isRandomExpr(named.form) ? named.form ?? 'sphere' : String(named.form).toLowerCase();
      if (typeof form === 'string' && !SCATTER_FORMS.includes(form)) {
        throw new Error(`scatter(…) : form inconnu "${form}" (sphere, cone, cylinder ou dome)`);
      }
      const given = (key, value) => (named[key] === undefined ? {} : { [key]: value });
      pushOp({
        type: 'scatter',
        form,
        count: toIntClamped(named.count ?? positional[0], 7, 1, 40),
        radius: toNum(named.radius ?? positional[1], 0.05),
        ...given('height', toNum(named.height, 0.1)),
        ...given('sides', toIntClamped(named.sides, 8, 3, 32)),
        ...given('stretch', clampVal(toNum(named.stretch, 1), 0.25, 3)),
        ...given('scale', clampVal(toNum(named.scale, 1), 0.05, 3)),
        outset: toNum(named.outset, 0),
        seed: toIntClamped(named.seed, 1, 1, 999),
        color: named.color,
      });
    } else if (name === 'frame' || name === 'pierce') {
      const twistVal = toNum(named.twist, 0);
      const hasTwist = isRandomExpr(twistVal) || Math.abs(twistVal) > 0;
      const rawBaseScale = named.baseScale ?? named.base_scale ?? named.backScale;
      pushOp({
        type: 'frame',
        radius: named.radius !== undefined ? toNum(named.radius, undefined) : undefined,
        sides: named.sides !== undefined ? toIntClamped(named.sides, 6, 3, 32) : undefined,
        thickness: toNum(named.thickness ?? named.height ?? positional[0], 0.12),
        ratio: toNum(named.ratio ?? positional[1], 0.32),
        outset: toNum(named.outset ?? positional[2], 0),
        anchor: parseAnchor(named.anchor),
        scale: toNum(named.scale, 1.0),
        baseScale: rawBaseScale !== undefined ? toNum(rawBaseScale, undefined) : undefined,
        roll: toNum(named.roll, 0),
        holeScale: named.holeScale !== undefined ? toNum(named.holeScale, undefined) : undefined,
        holeSides: named.holeSides !== undefined ? toIntClamped(named.holeSides, 3, 3, 64) : undefined,
        twist: twistVal,
        steps: toIntClamped(named.steps, hasTwist ? 8 : stepColor !== undefined ? DEFAULT_STRIPES : 1, 1, 48),
        round: toIntClamped(named.round, 0, 0, 4),
        roundSize: clampVal(toNum(named.roundSize ?? named.round_size ?? named.roundRadius, 0.1), 0.02, 1.0),
        bevel: clampVal(toNum(named.bevel, 0), 0, 10),
        bevelSteps: toIntClamped(named.bevelSteps, 6, 1, 24),
        holeTwist: toNum(named.holeTwist, 0),
        color: named.color,
        innerColor: named.innerColor ?? named.inner_color,
        innerMaterial: named.innerMaterial ?? named.inner_material,
        sideColor: named.sideColor ?? named.side_color,
        sideMaterial: named.sideMaterial ?? named.side_material,
        stepColor,
        cornerColor,
      });
    } else if (name === 'open' || name === 'delete' || name === 'none') {
      pushOp({ type: 'open' });
    } else if (name === 'tube') {
      pushOp({
        type: 'tube',
        radius: toNum(named.radius ?? positional[0], 0.025),
        segments: toIntClamped(named.segments ?? positional[1], 10, 3, 48),
        extend: toNum(named.extend, 0),
        arc: toNum(named.arc, 0),
        steps: named.steps !== undefined ? toIntClamped(named.steps, 1, 1, 64) : undefined,
        color: named.color,
        ...(String(named.joint).toLowerCase() === 'miter' ? { joint: 'miter' } : {}),
      });
    } else if (name === 'prism') {
      pushOp({
        type: 'prism',
        sides: toIntClamped(named.sides ?? positional[0], 4, 3, 48),
        radius: toNum(named.radius ?? positional[1], 0.03),
        aspect: clampVal(toNum(named.aspect, 1.0), 0.1, 5.0),
        star: named.star !== undefined ? clampVal(toNum(named.star, 0.65), 0.15, 2.0) : undefined,
        flutes: named.flutes !== undefined ? toIntClamped(named.flutes, 6, 3, 32) : undefined,
        round: toIntClamped(named.round, 0, 0, 3),
        roundSize: clampVal(toNum(named.roundSize ?? named.round_size ?? named.roundRadius, 0.1), 0.02, 1.0),
        roll: toNum(named.roll, 0),
        twist: toNum(named.twist ?? named.angle, 0),
        steps: named.steps !== undefined ? toIntClamped(named.steps, 12, 1, 64) : undefined,
        midScale: clampVal(toNum(named.midScale ?? named.mid_scale, 1.0), 0.1, 4.0),
        arc: toNum(named.arc, 0),
        extend: toNum(named.extend, 0),
        color: named.color,
        stepColor,
        ...(['miter', 'round'].includes(String(named.joint).toLowerCase()) ? { joint: String(named.joint).toLowerCase() } : {}),
      });
    } else if (name === 'beads') {
      pushOp({
        type: 'beads',
        count: toIntClamped(named.count ?? positional[0], 5, 1, 40),
        spacing: named.spacing !== undefined ? clampVal(toNum(named.spacing, 0.055), 0.005, 1.0) : undefined,
        radius: toNum(named.radius ?? positional[1], 0.026),
        midScale: clampVal(toNum(named.midScale ?? named.mid_scale, 1.0), 0.2, 3.0),
        stretch: clampVal(toNum(named.stretch, 1.0), 0.3, 3.0),
        margin: clampVal(toNum(named.margin, 0.14), 0.0, 0.45),
        arc: toNum(named.arc, 0),
        segments: toIntClamped(named.segments, 12, 6, 32),
        color: named.color,
      });
    } else if (name === 'rings' || name === 'chain') {
      const defaultAlign = name === 'chain' ? 'chain' : 'radial';
      const alignRaw = String(named.align ?? defaultAlign).toLowerCase();
      const align = ['radial', 'chain', 'flat'].includes(alignRaw) ? alignRaw : defaultAlign;
      pushOp({
        type: 'rings',
        count: toIntClamped(named.count ?? positional[0], 5, 1, 40),
        spacing: named.spacing !== undefined ? clampVal(toNum(named.spacing, 0.055), 0.005, 1.0) : undefined,
        major: toNum(named.major ?? named.radius ?? positional[1], 0.032),
        minor: toNum(named.minor ?? named.tube ?? positional[2], 0.01),
        align,
        roll: toNum(named.roll, 0),
        altRoll: toNum(named.altRoll ?? named.alt_roll, align === 'chain' ? 90 : 0),
        twist: toNum(named.twist, 0),
        margin: clampVal(toNum(named.margin, align === 'chain' ? 0.1 : 0.12), 0.0, 0.45),
        arc: toNum(named.arc, 0),
        segments: toIntClamped(named.segments, 12, 6, 32),
        tubeSegments: toIntClamped(named.tubeSegments ?? named.tube_segments, 8, 5, 24),
        color: named.color,
      });
    } else if (name === 'spikes') {
      pushOp({
        type: 'spikes',
        count: toIntClamped(named.count ?? positional[0], 3, 1, 40),
        radius: toNum(named.radius ?? positional[1], 0.03),
        height: toNum(named.height ?? positional[2], 0.2),
        vary: clampVal(toNum(named.vary, 0.5), 0, 1),
        sides: toIntClamped(named.sides, 6, 3, 32),
        margin: clampVal(toNum(named.margin, 0.14), 0.0, 0.45),
        outset: toNum(named.outset, 0),
        color: named.color,
      });
    } else if (name === 'sphere') {
      pushOp({
        type: 'sphere',
        radius: toNum(named.radius ?? positional[0], 0.045),
        segments: toIntClamped(named.segments ?? positional[1], 14, 6, 32),
        stretch: clampVal(toNum(named.stretch, 1.0), 0.25, 3.0),
        outset: toNum(named.outset, 0),
        color: named.color,
      });
    } else if (name === 'corners' || name === 'nodes') {
      pushOp({
        type: 'corners',
        radius: toNum(named.radius ?? positional[0], 0.032),
        segments: toIntClamped(named.segments ?? positional[1], 12, 6, 28),
        stretch: clampVal(toNum(named.stretch, 1.0), 0.25, 3.0),
        outset: toNum(named.outset, 0),
        color: named.color,
      });
    } else if (name === 'engrave' || name === 'motif') {
      const rawMotif = named.motif ?? positional[0] ?? 'rosette';
      const rawMode = String(named.mode ?? 'relief').toLowerCase();
      const place = named.place === undefined || isRandomExpr(named.place) ? named.place : String(named.place).toLowerCase();
      if (typeof place === 'string' && !['center', 'corners', 'sides'].includes(place)) {
        throw new Error(`engrave(…) : place inconnu "${place}" (center, corners ou sides)`);
      }
      const symmetry = named.symmetry === undefined ? undefined : String(named.symmetry).trim().toLowerCase();
      if (symmetry !== undefined && !WALLPAPER_GROUPS.includes(symmetry)) {
        throw new Error(`engrave(…) : symmetry inconnue "${named.symmetry}" (p1, p2, pm, pg, cm, pmm, pmg, pgg, cmm, p4, p4m, p4g, p3, p3m1, p31m, p6 ou p6m)`);
      }
      pushOp({
        type: 'engrave',
        motif: isRandomExpr(rawMotif) ? rawMotif : String(rawMotif),
        mode: rawMode === 'carve' || rawMode === 'creux' ? 'carve' : ['through', 'pierce', 'perce'].includes(rawMode) ? 'through' : 'relief',
        depth: clampVal(toNum(named.depth ?? positional[1], 0.03), 0.004, 0.25),
        scale: clampVal(toNum(named.scale, named.tile !== undefined ? 1 : 0.72), 0.1, 3),
        ...(named.tile !== undefined ? { tile: toNum(named.tile, 0.25) } : {}),
        ...(symmetry !== undefined && symmetry !== 'p1' ? { symmetry } : {}),
        ...(String(named.fit ?? '').toLowerCase() === 'face' ? { fit: 'face' } : {}),
        ...(named.radius !== undefined ? { radius: toNum(named.radius, 0.03) } : {}),
        ...(place !== undefined && place !== 'center' ? { place } : {}),
        ...(named.count !== undefined ? { count: toIntClamped(named.count, 1, 1, 40) } : {}),
        ...(named.margin !== undefined ? { margin: clampVal(toNum(named.margin, 0.2), 0, 0.45) } : {}),
        ...(named.around !== undefined ? { around: toNum(named.around, 0) } : {}),
        ...(named.x !== undefined ? { x: toNum(named.x, 0) } : {}),
        ...(named.y !== undefined ? { y: toNum(named.y, 0) } : {}),
        rotate: toNum(named.rotate ?? named.roll, 0),
        outset: toNum(named.outset, 0),
        color: named.color,
      });
    } else {
      // the shapes may be written further down: see checkShapes()
      const args = positional.length + Object.keys(named).filter((k) => k !== 'hidden').length;
      pushOp({ type: 'shape', name: raw, ...(args ? { args } : {}) });
    }
  }
  return ops;
}

/** The units of the old LIGHT::*_intensity lines, for each lamp: the intensity of the classic studio. */
const OLD_LIGHT_UNIT = { key: 2.4, fill: 1.1 };

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** A value of studio(…): a number, a colour or a list [x, y, z], each of which may depend on t. */
function studioValue(where, key, raw, kind) {
  if (kind === 'name') {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(raw)) throw new Error(`${where} : ${key} invalide : « ${raw} » (attendu : un nom de matière)`);
    return raw;
  }
  if (kind === 'list') {
    const list = raw.match(/^\[([\s\S]*)\]$/);
    const xyz = list ? splitTopLevelCommas(list[1]).map((v) => timeExprOf(v, 'number') ?? Number(v)) : [];
    if (xyz.length !== 3 || !xyz.every((v) => typeof v === 'object' || Number.isFinite(v))) throw new Error(`${where} : ${key} invalide : « ${raw} » (attendu : [x, y, z])`);
    return xyz;
  }
  const node = timeExprOf(raw, kind === 'color' ? 'string' : 'number');
  if (node !== null) {
    if (typeof node !== 'object') throw new Error(kind === 'color' ? `${where} : ${key} invalide : « ${raw} » (attendu : une couleur #rrggbb)` : `${where} : ${key} invalide : « ${raw} » (attendu : un nombre)`);
    return node;
  }
  if (kind === 'color') {
    if (!HEX_COLOR.test(raw)) throw new Error(`${where} : ${key} invalide : « ${raw} » (attendu : une couleur #rrggbb)`);
    return raw.toLowerCase();
  }
  const num = Number(raw);
  if (raw === '' || !Number.isFinite(num)) throw new Error(`${where} : ${key} invalide : « ${raw} » (attendu : un nombre)`);
  return num;
}

/** The named settings of a call of studio(…), each of the kind given; the others, in order. */
function studioArgs(where, text, kinds) {
  const named = {};
  const positional = [];
  for (const part of splitTopLevelCommas(text)) {
    // an address (https://…) is not a setting
    const kv = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:(?!\/\/)\s*([\s\S]+)$/);
    if (!kv) {
      positional.push(part);
      continue;
    }
    const key = kv[1].toLowerCase();
    if (!Object.hasOwn(kinds, key)) throw new Error(`${where} : réglage inconnu « ${kv[1]} » (attendu : ${Object.keys(kinds).join(', ')})`);
    if (Object.hasOwn(named, key)) throw new Error(`${where} : ${key} écrit deux fois`);
    named[key] = studioValue(where, key, kv[2].trim(), kinds[key]);
  }
  return { named, positional };
}

const LAMP_KINDS = { azimuth: 'number', elevation: 'number', distance: 'number', position: 'list', intensity: 'number', temperature: 'number', color: 'color', size: 'number' };

/** light(key, azimuth: 38, elevation: 43, intensity: 1, temperature: 5600), light(fill, color: #bae6fd), light(rim, off). */
function parseLamp(text) {
  const { named, positional } = studioArgs('light(…)', text, LAMP_KINDS);
  const role = String(positional.shift() ?? '').toLowerCase();
  if (!LAMP_ROLES.includes(role)) throw new Error(`light(…) : lampe inconnue « ${role} » (attendu : ${LAMP_ROLES.join(', ')})`);
  const off = positional.length === 1 && /^off$/i.test(positional[0]);
  if (positional.length > (off ? 1 : 0)) throw new Error(`light(${role}, …) : « ${positional.join(', ')} » sans nom (attendu : off, ou ${Object.keys(LAMP_KINDS).join(', ')}, suivis de « : »)`);
  if (off) {
    if (Object.keys(named).length) throw new Error(`light(${role}, off) : une lampe éteinte n’a pas de réglages`);
    return [role, { off: true }];
  }
  if (named.color !== undefined && named.temperature !== undefined) throw new Error(`light(${role}, …) : color remplace temperature : garder l’une ou l’autre`);
  if (named.position && (named.azimuth !== undefined || named.elevation !== undefined || named.distance !== undefined)) throw new Error(`light(${role}, …) : position remplace azimuth, elevation et distance : garder l’une ou les autres`);
  if (typeof named.elevation === 'number') named.elevation = clampVal(named.elevation, -89, 89);
  if (typeof named.intensity === 'number') named.intensity = clampVal(named.intensity, 0, 20);
  if (typeof named.temperature === 'number') named.temperature = clampVal(named.temperature, ...TEMPERATURE_RANGE);
  for (const key of ['distance', 'size']) if (typeof named[key] === 'number') named[key] = clampVal(named[key], ...LAMP_LIMITS[key]);
  return [role, named];
}

/** studio(preset) { … }: the lamps in program.lights, the place in program.background, the rest in program.studio. */
function parseStudio(program, header, block) {
  const presetName = header.trim().toLowerCase() || 'classic';
  if (!Object.hasOwn(STUDIO_PRESETS, presetName)) throw new Error(`studio(…) : studio inconnu « ${header.trim()} » (attendu : ${Object.keys(STUDIO_PRESETS).join(', ')})`);
  const studio = { preset: presetName };
  const once = (name) => {
    if (studio[`_${name}`]) throw new Error(`studio { … } : un seul ${name}(…)`);
    studio[`_${name}`] = true;
  };
  for (const { name, raw, argsStr } of scanOpCalls(block)) {
    if (name === 'light') {
      const [role, settings] = parseLamp(argsStr);
      if (program.lights[role]) throw new Error(`studio { … } : light(${role}, …) écrit deux fois`);
      program.lights[role] = settings;
    } else if (name === 'ambient') {
      once(name);
      const { named, positional } = studioArgs('ambient(…)', argsStr, { sky: 'color', ground: 'color', intensity: 'number' });
      if (positional.length) throw new Error(`ambient(…) : « ${positional.join(', ')} » sans nom (attendu : sky, ground ou intensity, suivis de « : »)`);
      if (typeof named.intensity === 'number') named.intensity = clampVal(named.intensity, 0, 20);
      studio.ambient = named;
    } else if (name === 'reflections' || name === 'background') {
      once(name);
      const parts = splitTopLevelCommas(argsStr);
      if (parts.length !== 1) throw new Error(name === 'reflections' ? 'reflections(…) : un nombre, 0,42 dans le studio classic' : 'background(…) : une couleur #rrggbb');
      const value = studioValue(`${name}(…)`, name, parts[0], name === 'reflections' ? 'number' : 'color');
      studio[name] = typeof value === 'number' ? clampVal(value, 0, 3) : value;
    } else if (name === 'box') {
      once(name);
      const { named, positional } = studioArgs('box(…)', argsStr, { color: 'color', material: 'name', size: 'number', height: 'number', curve: 'number', turn: 'number', walls: 'number', hidden: 'number' });
      if (positional.length) throw new Error(`box(…) : « ${positional.join(', ')} » sans nom (attendu : color, material, size, height, curve, turn, walls ou hidden, suivis de « : »)`);
      for (const [key, value] of Object.entries(named)) {
        if (typeof value === 'object') throw new Error(`box(…) : ${key} ne suit pas t`);
        if (BOX_LIMITS[key]) named[key] = clampVal(value, ...BOX_LIMITS[key]);
      }
      if (named.walls !== undefined && named.walls !== 1 && named.walls !== 3) throw new Error('box(…) : walls vaut 1 (le fond seul) ou 3 (le fond et les deux côtés)');
      // hidden: 1, the box is kept in the code and shown nowhere
      if (named.hidden !== undefined) {
        if (named.hidden !== 0 && named.hidden !== 1) throw new Error('box(…) : hidden vaut 1 (la boîte cachée) ou 0');
        if (named.hidden) named.hidden = 1;
        else delete named.hidden;
      }
      studio.box = named;
    } else if (name === 'place') {
      once(name);
      const { named, positional } = studioArgs('place(…)', argsStr, { turn: 'number', light: 'number', blur: 'number' });
      const place = positional.length === 1 ? placeOf(positional[0]) : null;
      if (!place) throw new Error(`Lieu inconnu : "${positional.join(', ')}" (attendu : ${Object.keys(PLACES).join(', ')}, https://polyhaven.com/a/…)`);
      if (typeof named.light === 'number') named.light = clampVal(named.light, 0, 10);
      if (typeof named.blur === 'number') named.blur = clampVal(named.blur, 0, 1);
      program.background = { place, ...named };
    } else {
      throw new Error(`studio { … } : « ${raw}(…) » inconnu (attendu : light, ambient, reflections, background, box ou place)`);
    }
  }
  if (studio.box && program.background.place) throw new Error('studio { … } : box(…) et place(…) s’excluent : garder l’un ou l’autre');
  for (const key of Object.keys(studio)) if (key.startsWith('_')) delete studio[key];
  program.studio = studio;
}

/** The settings of camera(…), with their limits: a number, or an expression of t kept as it is (cameraAtTime keeps it within them). */
const CAMERA_LIMITS = { azimuth: null, elevation: [-85, 85], distance: [0.2, Infinity], roll: [-180, 180], focal: FOCAL_RANGE };

/** camera(…): its settings, named; target and position are lists [x, y, z], target may be auto; format is the shape of the picture. */
function parseCameraArgs(text) {
  const camera = {};
  for (const part of splitTopLevelCommas(text)) {
    const kv = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([\s\S]+)$/);
    if (!kv) throw new Error(`camera(…) : « ${part} » sans nom (attendu : target, position, azimuth, elevation, distance, roll, focal ou format, suivis de « : »)`);
    const key = kv[1].toLowerCase();
    const raw = kv[2].trim();
    if (Object.hasOwn(camera, key)) throw new Error(`camera(…) : ${key} écrit deux fois`);
    if (key === 'target' && /^auto$/i.test(raw)) {
      camera.target = 'auto';
    } else if (key === 'target' || key === 'position') {
      const list = raw.match(/^\[([\s\S]*)\]$/);
      const xyz = list ? splitTopLevelCommas(list[1]).map((v) => timeExprOf(v, 'number') ?? Number(v)) : [];
      if (xyz.length !== 3 || !xyz.every((v) => typeof v === 'object' || Number.isFinite(v))) {
        if (key === 'target') throw new Error(`camera(…) : ${key} invalide : « ${raw} » (attendu : [x, y, z] ou auto)`);
        throw new Error(`camera(…) : ${key} invalide : « ${raw} » (attendu : [x, y, z])`);
      }
      camera[key] = xyz;
    } else if (Object.hasOwn(CAMERA_LIMITS, key)) {
      const node = timeExprOf(raw, 'number');
      if (node !== null) {
        if (typeof node !== 'object') throw new Error(`camera(…) : ${key} invalide : « ${raw} » (attendu : un nombre)`);
        camera[key] = node;
        continue;
      }
      const num = Number(raw);
      if (raw === '' || !Number.isFinite(num)) throw new Error(`camera(…) : ${key} invalide : « ${raw} » (attendu : un nombre)`);
      const range = CAMERA_LIMITS[key];
      camera[key] = range ? clampVal(num, range[0], range[1]) : num;
    } else if (key === 'format') {
      const format = raw.toLowerCase();
      if (!Object.hasOwn(FILM_FORMATS, format)) throw new Error(`camera(…) : format invalide : « ${raw} » (attendu : ${Object.keys(FILM_FORMATS).join(', ')})`);
      camera.format = format;
    } else if (key === 'fov') {
      throw new Error('camera(…) : le champ s’écrit en focale, en millimètres : focal (42° font 31 mm)');
    } else {
      throw new Error(`camera(…) : réglage inconnu « ${kv[1]} » (attendu : target, position, azimuth, elevation, distance, roll, focal ou format)`);
    }
  }
  if (camera.position && ['azimuth', 'elevation', 'distance'].some((k) => camera[k] !== undefined)) {
    throw new Error('camera(…) : position remplace azimuth, elevation et distance : garder l’une ou les autres');
  }
  return camera;
}

/**
 * The time node of a camera(…) or LIGHT:: value; null when it does not depend on time, NaN when its values are not of
 * the type wanted: 'number' (a length or a draw is none) or 'string' (a colour).
 */
function timeExprOf(raw, type) {
  const node = parseTimeExpr(raw);
  if (!node) return null;
  return typeof atTime(node, 0) === type ? node : NaN;
}

function splitTopLevelCommas(str) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const chunk = str.slice(start, i).trim();
      if (chunk) parts.push(chunk);
      start = i + 1;
    }
  }
  const tail = str.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseArgs(str) {
  const positional = [];
  const named = {};
  if (!str) return { positional, named };

  const parts = splitTopLevelCommas(str);
  for (const part of parts) {
    const kv = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*[:=]\s*(.+)$/);
    if (kv) {
      named[kv[1]] = parseVal(kv[2].trim());
    } else {
      positional.push(parseVal(part));
    }
  }
  return { positional, named };
}

const MIXED_UNITS = 'Les valeurs d’un même tirage doivent avoir la même unité';

function parseVal(raw) {
  const trimmed = raw.trim();

  // A colour adjusted, in a colour parameter: color(#hex, hue: 30), or color(bright: -0.4) for the current colour of the
  // rule; the settings may change with t (colorAdjust.js). Before the time expressions, which would read ease_in_out(…) in it.
  const colorMatch = trimmed.match(/^color\s*\(([\s\S]*)\)$/i);
  if (colorMatch) {
    const { positional, named } = parseArgs(colorMatch[1]);
    const unknown = Object.keys(named).find((k) => !COLOR_ADJUST_KEYS.includes(k));
    if (unknown) throw new Error(`color(…) : réglage inconnu « ${unknown} » (attendu : hue, sat, bright ou chroma)`);
    const node = { expr: 'color', src: trimmed.replace(/\s+/g, ' ') };
    if (positional[0] !== undefined) node.value = isRandomExpr(positional[0]) ? positional[0] : String(positional[0]);
    for (const k of COLOR_ADJUST_KEYS) if (named[k] !== undefined) node[k] = named[k];
    return node;
  }

  // A colour by hue (degrees), saturation and brightness (0 to 1), as in CFDG: hsb(220, 0.7, 0.84); each may change
  // with t. The engine makes it #rrggbb (colorAdjust.js)
  const hsbMatch = trimmed.match(/^hsb\s*\(([\s\S]*)\)$/i);
  if (hsbMatch) {
    const parts = splitTopLevelCommas(hsbMatch[1]);
    const hsb = parts.map(parseVal);
    if (hsb.length !== 3 || !hsb.every((v) => typeof v === 'number' || v?.expr === 'time')) {
      throw new Error(`hsb(…) : trois nombres attendus, teinte, saturation et luminosité : « ${trimmed} »`);
    }
    return { expr: 'color', src: trimmed.replace(/\s+/g, ' '), hsb };
  }

  // A value that changes over the animation: 0.1e + 0.2e * t, linear(0.1e, 0.3e), wave(#f00, #00f)… (timeExpr.js)
  const timeNode = parseTimeExpr(trimmed);
  if (timeNode) return timeNode;

  // Relative length: 0.2e (edge), 0.8a (apothem)
  const lengthMatch = trimmed.match(/^([+-]?(?:\d+\.?\d*|\.\d+))([ea])$/);
  if (lengthMatch) return { expr: 'length', value: parseFloat(lengthMatch[1]), unit: lengthMatch[2] };

  // rand(min, max) or rand_all(min, max)
  const randMatch = trimmed.match(/^(rand|rand_all)\s*\((.+)\)$/i);
  if (randMatch) {
    const scope = randMatch[1].toLowerCase() === 'rand_all' ? 'global' : 'element';
    const items = splitTopLevelCommas(randMatch[2]).map(parseVal);
    const units = items.map((v) => (v?.expr === 'length' ? v.unit : ''));
    if (units.some(Boolean)) {
      if (units.length !== 2 || units[0] !== units[1]) throw new Error(MIXED_UNITS);
      const [a, b] = items.map((v) => v.value);
      return { expr: 'rand', min: Math.min(a, b), max: Math.max(a, b), scope, unit: units[0] };
    }
    const a = Number(items[0]);
    const b = Number(items[1] ?? items[0]);
    if (!Number.isNaN(a) && !Number.isNaN(b)) {
      return { expr: 'rand', min: Math.min(a, b), max: Math.max(a, b), scope };
    }
  }

  // pick(paletteName) or pick(a, b, c) / pick_all(...) / spread(...)
  const pickMatch = trimmed.match(/^(pick|pick_all|spread)\s*\((.+)\)$/i);
  if (pickMatch) {
    const expr = pickMatch[1].toLowerCase() === 'spread' ? 'spread' : 'pick';
    const scope = pickMatch[1].toLowerCase() === 'pick_all' ? 'global' : 'element';
    const rawItems = splitTopLevelCommas(pickMatch[2]);
    if (rawItems.length === 1 && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(rawItems[0])) {
      return { expr, palette: rawItems[0], scope };
    }
    const values = rawItems.map(parseVal);
    if (values.length > 0) {
      return { expr, values, scope };
    }
  }

  // cycle(a, b, ...) / gradient(a, b, ...): colours that follow the steps (a palette name, colours, or draws)
  const stepMatch = trimmed.match(/^(cycle|gradient)\s*\((.+)\)$/i);
  if (stepMatch) {
    const expr = stepMatch[1].toLowerCase();
    // gradient(…, space: hsb, path: up): mixed in hue, saturation and brightness, the hue turning by path (stepColors.js)
    const options = {};
    const rawItems = splitTopLevelCommas(stepMatch[2]).filter((item) => {
      const opt = item.match(/^(space|path)\s*:\s*(.+)$/i);
      if (!opt) return true;
      const [key, value] = [opt[1].toLowerCase(), opt[2].trim().toLowerCase()];
      if (expr !== 'gradient') throw new Error(`${expr}(…) : ${key} ne vaut que pour gradient(…)`);
      if (key === 'space' && !['rgb', 'hsb'].includes(value)) throw new Error(`gradient(…) : space inconnu « ${value} » (rgb ou hsb)`);
      if (key === 'path' && !['short', 'up', 'down'].includes(value)) throw new Error(`gradient(…) : path inconnu « ${value} » (short, up ou down)`);
      if (value !== 'rgb' && value !== 'short') options[key] = value;
      return false;
    });
    if (options.path && options.space !== 'hsb') throw new Error('gradient(…) : path ne vaut qu’avec space: hsb');
    if (rawItems.length === 1 && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(rawItems[0])) {
      return { expr, palette: rawItems[0], ...options };
    }
    if (rawItems.length > 0) return { expr, values: rawItems.map(parseVal), ...options };
  }

  // Centered jitter: base +- delta or base ± delta
  const jitterMatch = trimmed.match(/^([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s*(?:\+-|±)\s*([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)$/);
  if (jitterMatch) {
    return {
      expr: 'jitter',
      base: parseFloat(jitterMatch[1]),
      delta: Math.abs(parseFloat(jitterMatch[2])),
      scope: 'element',
    };
  }

  const unitJitter = trimmed.match(/^(.+?)\s*(?:\+-|±)\s*(.+)$/);
  if (unitJitter) {
    const [base, delta] = [parseVal(unitJitter[1]), parseVal(unitJitter[2])];
    if (base?.expr === 'length' || delta?.expr === 'length') {
      if (base?.unit !== delta?.unit) throw new Error(MIXED_UNITS);
      return { expr: 'jitter', base: base.value, delta: Math.abs(delta.value), scope: 'element', unit: base.unit };
    }
  }

  const unquoted = trimmed.replace(/^['"]|['"]$/g, '');
  if (/^[+-]?\d*\.?\d+(?:[eE][+-]?\d+)?$/.test(unquoted)) {
    return parseFloat(unquoted);
  }
  return unquoted;
}

export function parseFaceSelector(raw) {
  const { rest, faces } = takeFaceNumbers(raw.trim());
  const { positional, named } = parseArgs(rest.trim());
  const zone = takeZone(positional, named);
  const s = String(positional[0] ?? '').trim();
  const star = /^(\d+)\/(\d+)$/.exec(s);
  const isStar = star && Number(star[2]) >= 2 && 2 * Number(star[2]) < Number(star[1]);
  if (positional.length > 1 || (!isStar && !/^(\*|\d+)$/.test(s || (zone.zone || faces ? '*' : '')))) {
    throw new Error(`Sélecteur face() invalide : "${raw}"`);
  }
  const sides = !s || s === '*' ? '*' : isStar ? `${Number(star[1])}/${Number(star[2])}` : parseInt(s, 10);
  return { sides, ...zone, ...(faces ? { faces } : {}), ...takeWeight(named) };
}

function parseEdgeSelector(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === '*' || /^base$/i.test(trimmed)) {
    return { scope: 'base', faceSides: null, lengthClass: null, specificity: 0 };
  }
  if (/^all$/i.test(trimmed)) {
    return { scope: 'all', faceSides: null, lengthClass: null, specificity: 0 };
  }

  const { positional, named } = parseArgs(trimmed);
  const zone = takeZone(positional, named);
  let scope = 'base';
  let lengthClass = null;

  if (named.len !== undefined || named.length !== undefined) {
    const lc = Math.round(toNum(named.len ?? named.length, 0));
    if (lc >= 1) lengthClass = lc;
  }

  const sidesTokens = [];
  for (const tok of positional) {
    const s = String(tok).trim().toLowerCase();
    if (s === 'all') {
      scope = 'all';
    } else if (s === 'base') {
      scope = 'base';
    } else if (s === '*') {
      sidesTokens.push('*');
    } else if (/^\d+$/.test(s)) {
      sidesTokens.push(parseInt(s, 10));
    } else {
      throw new Error(`Sélecteur edges() invalide : "${tok}"`);
    }
  }

  let faceSides = null;
  let specificity = 0;

  if (sidesTokens.length === 1) {
    if (sidesTokens[0] !== '*') {
      faceSides = [sidesTokens[0], '*'];
      specificity += 1;
    }
  } else if (sidesTokens.length >= 2) {
    const a = sidesTokens[0];
    const b = sidesTokens[1];
    if (a === '*' && b === '*') {
      faceSides = null;
    } else if (a === '*' || b === '*') {
      faceSides = [a === '*' ? b : a, '*'];
      specificity += 1;
    } else {
      faceSides = a <= b ? [a, b] : [b, a];
      specificity += 2;
    }
  }

  if (lengthClass !== null) {
    specificity += 3;
  }

  if (zone.zone) specificity += ZONE_SPECIFICITY;

  return { scope, faceSides, lengthClass, specificity, ...zone, ...takeWeight(named) };
}

function parseVertexSelector(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === '*' || /^base$/i.test(trimmed)) {
    return { scope: 'base', degree: null, faceSides: null, specificity: 0 };
  }
  if (/^all$/i.test(trimmed)) {
    return { scope: 'all', degree: null, faceSides: null, specificity: 0 };
  }

  const { positional, named } = parseArgs(trimmed);
  const zone = takeZone(positional, named);
  let scope = 'base';
  let degree = null;

  if (named.deg !== undefined || named.degree !== undefined) {
    const d = Math.round(toNum(named.deg ?? named.degree, 0));
    if (d >= 3) degree = d;
  }

  const nums = [];
  for (const tok of positional) {
    const s = String(tok).trim().toLowerCase();
    if (s === 'all') scope = 'all';
    else if (s === 'base' || s === '*') continue;
    else if (/^\d+$/.test(s)) nums.push(parseInt(s, 10));
    else throw new Error(`Sélecteur vertices() invalide : "${tok}"`);
  }

  let faceSides = null;
  let specificity = 0;

  if (nums.length === 1) {
    degree = nums[0];
    specificity = 1;
  } else if (nums.length >= 2) {
    faceSides = [...nums].sort((a, b) => a - b);
    specificity = 2;
  } else if (degree !== null) {
    specificity = 1;
  }

  if (zone.zone) specificity += ZONE_SPECIFICITY;

  return { scope, degree, faceSides, specificity, ...zone, ...takeWeight(named) };
}

function parseAnchor(raw) {
  if (raw === undefined || raw === null || raw === '') return 'out';
  const s = String(raw).trim().toLowerCase();
  if (s === 'in' || s === 'center' || s === 'out') return s;
  return 'out';
}

function clampVal(v, lo, hi) {
  if (isRandomExpr(v)) return v;
  return Math.max(lo, Math.min(hi, v));
}

function toNum(v, fallback) {
  if (isRandomExpr(v)) return v;
  if (v === undefined || v === null || Number.isNaN(Number(v))) return fallback;
  return Number(v);
}
