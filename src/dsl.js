/**
 * Mini-DSL parser for per-face-type polyhedron modeling.
 */

export const PRESETS = [
  {
    id: 'sculpted_vertices_catalan',
    label: 'Sommets sculptés par type (Catalan 3 vs 5)',
    code: `# Triacontaèdre rhombique (Catalan) : 2 types de sommets (degré 3 et degré 5)
# Sommets de degré 5 = rosaces percées + pointes | Degré 3 = boutons chanfreinés
POLYHEDRA::base = RhombicTriacontahedron
BLENDER::smooth = true

face(4) {
  color(#1e293b)
  frame(thickness: 0.08, outset: 0.01, ratio: 0.28, bevel: 0.015, innerColor: #0f172a)
}

edges {
  tube(radius: 0.016, segments: 10, color: #64748b)
}

vertices(5) {
  frame(radius: 0.16, thickness: 0.06, outset: 0.04, ratio: 0.38, round: 2, roundSize: 0.4, bevel: 0.012, color: #f59e0b)
  pyramid(radius: 0.08, height: 0.16, outset: 0.03, twist: 36, steps: 6, bevel: 0.02, color: #fde047)
}

vertices(3) {
  extrude(radius: 0.10, height: 0.07, scale: 0.85, outset: 0.01, round: 2, roundSize: 0.35, bevel: 0.014, color: #38bdf8)
}`,
  },
  {
    id: 'sculpted_edges_prism',
    label: 'Arêtes sculptées torsadées (prism + arc)',
    code: `# Dodécaèdre ouvert : arêtes carrées torsadées en arches + nœuds sphériques
POLYHEDRA::base = Dodecahedron

face(5) {
  color(#1e293b)
  frame(thickness: 0.08, outset: 0.01, ratio: 0.24, innerColor: #0f172a)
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
  frame(thickness: 0.11, ratio: 0.34, outset: 0.02, innerColor: #b45309)
}

face(6) {
  color(#0ea5e9)
  frame(thickness: 0.10, ratio: 0.32, outset: 0.015, innerColor: #0369a1)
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
  frame(thickness: 0.14, ratio: 0.34, outset: 0.03, holeTwist: 36, innerColor: #b45309)
}

face(6) {
  color(#38bdf8)
  frame(thickness: 0.12, ratio: 0.30, outset: 0.02, innerColor: #0369a1)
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
  frame(thickness: 0.075, outset: 0.05, backScale: 1.0, scale: 1.42, holeScale: 0.56, round: 3, bevel: 0.03, twist: 22, steps: 6, innerColor: #db2777)
}

face(4) {
  color(#fdba74)
  frame(thickness: 0.07, outset: 0.045, backScale: 1.0, scale: 1.38, holeScale: 0.58, round: 3, bevel: 0.028, twist: 20, steps: 6, innerColor: #ea580c)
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
  frame(thickness: 0.14, outset: 0.03, holeSides: 3, holeScale: 0.62, holeTwist: 30, innerColor: #0369a1)
}

face(5) {
  color(#f59e0b)
  frame(thickness: 0.14, outset: 0.03, holeSides: 24, holeScale: 0.58, innerColor: #b45309)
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
  frame(thickness: 0.12, ratio: 0.30, outset: 0.08, scale: 1.32, holeScale: 0.72, innerColor: #9a3412)
}

edges {
  tube(radius: 0.028, segments: 10, color: #38bdf8)
}`,
  },
  {
    id: 'soccer_twist',
    label: 'Ballon twisté + tubes & sphères',
    code: `# Icosaèdre tronqué : pentagones twistés, hexagones creusés
POLYHEDRA::base = TruncatedIcosahedron

face(5) {
  color(#e05d44)
  inset(0.18)
  extrude(height: 0.32, scale: 0.52, twist: 36, steps: 8)
}

face(6) {
  color(#3b82f6)
  hollow(ratio: 0.22, depth: 0.14, scale: 0.85)
}

edges {
  tube(radius: 0.022, segments: 10, color: #f59e0b)
}

vertices {
  sphere(radius: 0.042, segments: 14, color: #fbbf24)
}`,
  },
  {
    id: 'rhombicosi_jewel',
    label: 'Joyau Rhombicosidodécaèdre (3, 4, 5)',
    code: `# 3 types de faces : triangles en pointes, carrés creusés, pentagones en spirale
POLYHEDRA::base = Rhombicosidodecahedron

face(3) {
  color(#f43f5e)
  pyramid(0.24)
}

face(4) {
  color(#14b8a6)
  hollow(ratio: 0.28, depth: 0.12, scale: 0.8)
}

face(5) {
  color(#8b5cf6)
  inset(0.15)
  extrude(height: 0.22, scale: 0.65, twist: 24, steps: 6)
  hollow(ratio: 0.25, depth: 0.1)
}

edges {
  tube(radius: 0.016, segments: 8, color: #e2e8f0)
}

vertices {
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

edges {
  tube(radius: 0.018, segments: 12, color: #fbbf24)
}`,
  },
];

export function parseDSL(source) {
  const program = {
    base: 'TruncatedIcosahedron',
    dual: false,
    hideBody: false,
    hideEdges: false,
    hideVertices: false,
    smooth: false,
    stl: { size: null },
    blender: { smooth: false, samples: null },
    camera: {},
    lights: {},
    socle: {},
    faceRules: [],
    edgeRules: [],
    vertexRules: [],
  };

  // Strip comments (# not followed by a hex color, or //)
  const cleaned = source
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/(^|\s)#(?![0-9a-fA-F]{3,8}\b).*$/, '')
        .replace(/\/\/.*$/, '')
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

  while (pos < len) {
    skipWS();
    if (pos >= len) break;

    const rest = cleaned.slice(pos);

    // CFDG3-style namespaced directives: NAMESPACE::key = value
    // Supports POLYHEDRA::base, POLYHEDRA::dual, VIEW::hide_body/hide_edges/hide_vertices,
    // STL::size, BLENDER::smooth
    const nsMatch = rest.match(/^([a-zA-Z_]+)::([a-zA-Z0-9_]+)\s*=\s*([^\s\n;]+)/);
    if (nsMatch) {
      const ns = nsMatch[1].toUpperCase();
      const key = nsMatch[2].toLowerCase();
      const rawVal = nsMatch[3];
      const boolVal = rawVal.toLowerCase() === 'true' || rawVal === '1';

      if (ns === 'POLYHEDRA') {
        if (key === 'base') program.base = rawVal;
        else if (key === 'dual') program.dual = boolVal;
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
      } else if (ns === 'CAMERA') {
        const num = parseFloat(rawVal);
        if (!Number.isNaN(num)) {
          if (key === 'azimuth') program.camera.azimuth = num;
          else if (key === 'elevation') program.camera.elevation = clampVal(num, -85, 85);
          else if (key === 'distance' && num > 0.2) program.camera.distance = num;
          else if (key === 'fov' && num >= 10 && num <= 120) program.camera.fov = num;
        }
      } else if (ns === 'LIGHT') {
        if (key === 'key_color') program.lights.keyColor = rawVal;
        else if (key === 'fill_color') program.lights.fillColor = rawVal;
        else {
          const num = parseFloat(rawVal);
          if (!Number.isNaN(num)) {
            if (key === 'key_intensity' && num >= 0) program.lights.keyIntensity = num;
            else if (key === 'key_azimuth') program.lights.keyAzimuth = num;
            else if (key === 'key_elevation') program.lights.keyElevation = clampVal(num, -89, 89);
            else if (key === 'fill_intensity' && num >= 0) program.lights.fillIntensity = num;
            else if (key === 'fill_azimuth') program.lights.fillAzimuth = num;
            else if (key === 'fill_elevation') program.lights.fillElevation = clampVal(num, -89, 89);
          }
        }
      } else if (ns === 'SOCLE') {
        if (key === 'color') {
          program.socle.color = rawVal;
        } else {
          const num = parseFloat(rawVal);
          if (!Number.isNaN(num) && num > 0) {
            if (key === 'diameter') program.socle.diameter = clampVal(num, 0.2, 4.0);
            else if (key === 'radius') program.socle.diameter = clampVal(num * 2, 0.2, 4.0);
            else if (key === 'thickness' || key === 'height') program.socle.thickness = clampVal(num, 0.02, 1.0);
          }
        }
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

    // face(N) { ... } or face(*) { ... }
    const faceMatch = rest.match(/^face\s*\(\s*(\*|\d+)\s*\)/i);
    if (faceMatch) {
      pos += faceMatch[0].length;
      const body = readBlock();
      const sides = faceMatch[1] === '*' ? '*' : parseInt(faceMatch[1], 10);
      const rawOps = parseOps(body);
      const hidden = rawOps.some((o) => o.type === 'hide');
      program.faceRules.push({
        sides,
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
      const rawOps = parseOps(body);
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
      const rawOps = parseOps(body);
      const hidden = rawOps.some((o) => o.type === 'hide');
      program.vertexRules.push({
        ...selector,
        hidden,
        ops: rawOps.filter((o) => o.type !== 'hide'),
      });
      continue;
    }

    // Unknown token
    const bad = readUntil(/[\n;]/);
    throw new Error(`Instruction inconnue : "${bad}"`);
  }

  return program;
}

function parseOps(block) {
  const ops = [];
  const regex = /([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)/g;
  let match;
  while ((match = regex.exec(block)) !== null) {
    const name = match[1].toLowerCase();
    const argsStr = match[2].trim();
    const { positional, named } = parseArgs(argsStr);
    const isHiddenOp =
      named.hidden === 1 || named.hidden === true || String(named.hidden).toLowerCase() === 'true';
    const pushOp = (obj) => {
      if (isHiddenOp) obj.hidden = true;
      ops.push(obj);
    };

    if (name === 'hide') {
      ops.push({ type: 'hide' });
    } else if (name === 'color') {
      pushOp({ type: 'color', value: String(named.value ?? positional[0] ?? '#5b8def') });
    } else if (name === 'material') {
      pushOp({ type: 'material', value: String(named.name ?? positional[0] ?? 'mat') });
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
        sides: named.sides !== undefined ? Math.max(3, Math.min(32, Math.round(toNum(named.sides, 6)))) : undefined,
        height: toNum(named.height ?? positional[0], 0.2),
        scale: toNum(named.scale ?? positional[1], 1.0),
        baseScale: toNum(named.baseScale ?? named.base_scale, 1.0),
        outset: toNum(named.outset, 0),
        roll: toNum(named.roll, 0),
        twist: toNum(named.twist ?? named.angle ?? positional[2], 0),
        steps: named.steps !== undefined || positional[3] !== undefined
          ? Math.max(1, Math.min(64, Math.round(toNum(named.steps ?? positional[3], 1))))
          : undefined,
        round: Math.max(0, Math.min(3, Math.round(toNum(named.round, 0)))),
        roundSize: clampVal(toNum(named.roundSize ?? named.round_size ?? named.roundRadius, 0.1), 0.02, 1.0),
        bevel: Math.max(0, toNum(named.bevel, 0)),
        bevelSteps: Math.max(1, Math.min(16, Math.round(toNum(named.bevelSteps ?? named.bevel_steps, 4)))),
        color: named.color,
      });
    } else if (name === 'twist') {
      pushOp({
        type: 'twist',
        radius: named.radius !== undefined ? toNum(named.radius, undefined) : undefined,
        sides: named.sides !== undefined ? Math.max(3, Math.min(32, Math.round(toNum(named.sides, 6)))) : undefined,
        twist: toNum(named.angle ?? named.twist ?? positional[0], 30),
        height: toNum(named.height ?? positional[1], 0.25),
        scale: toNum(named.scale ?? positional[2], 0.7),
        baseScale: toNum(named.baseScale ?? named.base_scale, 1.0),
        outset: toNum(named.outset, 0),
        roll: toNum(named.roll, 0),
        steps: Math.max(1, Math.min(64, Math.round(toNum(named.steps ?? positional[3], 6)))),
        round: Math.max(0, Math.min(3, Math.round(toNum(named.round, 0)))),
        roundSize: clampVal(toNum(named.roundSize ?? named.round_size ?? named.roundRadius, 0.1), 0.02, 1.0),
        bevel: Math.max(0, toNum(named.bevel, 0)),
        bevelSteps: Math.max(1, Math.min(16, Math.round(toNum(named.bevelSteps ?? named.bevel_steps, 4)))),
        color: named.color,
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
        steps: named.steps !== undefined || positional[4] !== undefined
          ? Math.max(1, Math.min(32, Math.round(toNum(named.steps ?? positional[4], 1))))
          : undefined,
        bevel: Math.max(0, toNum(named.bevel, 0)),
        color: named.color,
        innerColor: named.innerColor ?? named.inner_color,
      });
    } else if (name === 'pyramid' || name === 'stellate') {
      pushOp({
        type: 'pyramid',
        radius: named.radius !== undefined ? toNum(named.radius, undefined) : undefined,
        sides: named.sides !== undefined ? Math.max(3, Math.min(32, Math.round(toNum(named.sides, 6)))) : undefined,
        height: toNum(named.height ?? positional[0], 0.3),
        baseScale: toNum(named.baseScale ?? named.base_scale ?? named.scale, 1.0),
        outset: toNum(named.outset, 0),
        roll: toNum(named.roll, 0),
        twist: toNum(named.twist ?? named.angle, 0),
        steps: named.steps !== undefined ? Math.max(1, Math.min(48, Math.round(toNum(named.steps, 8)))) : undefined,
        round: Math.max(0, Math.min(3, Math.round(toNum(named.round, 0)))),
        roundSize: clampVal(toNum(named.roundSize ?? named.round_size ?? named.roundRadius, 0.1), 0.02, 1.0),
        bevel: Math.max(0, toNum(named.bevel, 0)),
        bevelSteps: Math.max(1, Math.min(16, Math.round(toNum(named.bevelSteps ?? named.bevel_steps, 4)))),
        color: named.color,
      });
    } else if (name === 'frame' || name === 'pierce') {
      const twistVal = toNum(named.twist, 0);
      pushOp({
        type: 'frame',
        radius: named.radius !== undefined ? toNum(named.radius, undefined) : undefined,
        sides: named.sides !== undefined ? Math.max(3, Math.min(32, Math.round(toNum(named.sides, 6)))) : undefined,
        thickness: toNum(named.thickness ?? positional[0], 0.12),
        ratio: toNum(named.ratio ?? positional[1], 0.32),
        outset: toNum(named.outset ?? positional[2], undefined),
        scale: toNum(named.scale, 1.0),
        backScale: named.backScale !== undefined ? toNum(named.backScale, undefined) : undefined,
        roll: toNum(named.roll, 0),
        holeScale: named.holeScale !== undefined ? toNum(named.holeScale, undefined) : undefined,
        holeSides:
          named.holeSides !== undefined
            ? Math.max(3, Math.min(64, Math.round(toNum(named.holeSides, 3))))
            : undefined,
        twist: twistVal,
        steps: Math.max(1, Math.min(48, Math.round(toNum(named.steps, Math.abs(twistVal) > 0 ? 8 : 1)))),
        round: Math.max(0, Math.min(4, Math.round(toNum(named.round, 0)))),
        roundSize: clampVal(toNum(named.roundSize ?? named.round_size ?? named.roundRadius, 0.1), 0.02, 1.0),
        bevel: Math.max(0, toNum(named.bevel, 0)),
        bevelSteps: Math.max(1, Math.min(24, Math.round(toNum(named.bevelSteps, 6)))),
        holeTwist: toNum(named.holeTwist, 0),
        color: named.color,
        innerColor: named.innerColor ?? named.inner_color,
      });
    } else if (name === 'open' || name === 'delete' || name === 'none') {
      pushOp({ type: 'open' });
    } else if (name === 'tube') {
      pushOp({
        type: 'tube',
        radius: toNum(named.radius ?? positional[0], 0.025),
        segments: Math.max(3, Math.min(48, Math.round(toNum(named.segments ?? positional[1], 10)))),
        extend: toNum(named.extend, 0),
        arc: toNum(named.arc, 0),
        steps: named.steps !== undefined ? Math.max(1, Math.min(64, Math.round(toNum(named.steps, 1)))) : undefined,
        color: named.color,
      });
    } else if (name === 'prism') {
      pushOp({
        type: 'prism',
        sides: Math.max(3, Math.min(48, Math.round(toNum(named.sides ?? positional[0], 4)))),
        radius: toNum(named.radius ?? positional[1], 0.03),
        aspect: clampVal(toNum(named.aspect, 1.0), 0.1, 5.0),
        star: named.star !== undefined ? clampVal(toNum(named.star, 0.65), 0.15, 2.0) : undefined,
        flutes: named.flutes !== undefined ? Math.max(3, Math.min(32, Math.round(toNum(named.flutes, 6)))) : undefined,
        round: Math.max(0, Math.min(3, Math.round(toNum(named.round, 0)))),
        roundSize: clampVal(toNum(named.roundSize ?? named.round_size ?? named.roundRadius, 0.1), 0.02, 1.0),
        roll: toNum(named.roll, 0),
        twist: toNum(named.twist ?? named.angle, 0),
        steps: named.steps !== undefined ? Math.max(1, Math.min(64, Math.round(toNum(named.steps, 12)))) : undefined,
        midScale: clampVal(toNum(named.midScale ?? named.mid_scale, 1.0), 0.1, 4.0),
        arc: toNum(named.arc, 0),
        extend: toNum(named.extend, 0),
        color: named.color,
      });
    } else if (name === 'beads') {
      pushOp({
        type: 'beads',
        count: Math.max(1, Math.min(40, Math.round(toNum(named.count ?? positional[0], 5)))),
        spacing: named.spacing !== undefined ? clampVal(toNum(named.spacing, 0.055), 0.005, 1.0) : undefined,
        radius: toNum(named.radius ?? positional[1], 0.026),
        midScale: clampVal(toNum(named.midScale ?? named.mid_scale, 1.0), 0.2, 3.0),
        stretch: clampVal(toNum(named.stretch, 1.0), 0.3, 3.0),
        margin: clampVal(toNum(named.margin, 0.14), 0.0, 0.45),
        arc: toNum(named.arc, 0),
        segments: Math.max(6, Math.min(32, Math.round(toNum(named.segments, 12)))),
        color: named.color,
      });
    } else if (name === 'rings' || name === 'chain') {
      const defaultAlign = name === 'chain' ? 'chain' : 'radial';
      const alignRaw = String(named.align ?? defaultAlign).toLowerCase();
      const align = ['radial', 'chain', 'flat'].includes(alignRaw) ? alignRaw : defaultAlign;
      pushOp({
        type: 'rings',
        count: Math.max(1, Math.min(40, Math.round(toNum(named.count ?? positional[0], 5)))),
        spacing: named.spacing !== undefined ? clampVal(toNum(named.spacing, 0.055), 0.005, 1.0) : undefined,
        major: toNum(named.major ?? named.radius ?? positional[1], 0.032),
        minor: toNum(named.minor ?? named.tube ?? positional[2], 0.01),
        align,
        roll: toNum(named.roll, 0),
        altRoll: toNum(named.altRoll ?? named.alt_roll, align === 'chain' ? 90 : 0),
        twist: toNum(named.twist, 0),
        margin: clampVal(toNum(named.margin, align === 'chain' ? 0.1 : 0.12), 0.0, 0.45),
        arc: toNum(named.arc, 0),
        segments: Math.max(6, Math.min(32, Math.round(toNum(named.segments, 12)))),
        tubeSegments: Math.max(5, Math.min(24, Math.round(toNum(named.tubeSegments ?? named.tube_segments, 8)))),
        color: named.color,
      });
    } else if (name === 'sphere') {
      pushOp({
        type: 'sphere',
        radius: toNum(named.radius ?? positional[0], 0.045),
        segments: Math.max(6, Math.min(32, Math.round(toNum(named.segments ?? positional[1], 14)))),
        stretch: clampVal(toNum(named.stretch, 1.0), 0.25, 3.0),
        outset: toNum(named.outset, 0),
        color: named.color,
      });
    } else if (name === 'corners' || name === 'nodes') {
      pushOp({
        type: 'corners',
        radius: toNum(named.radius ?? positional[0], 0.032),
        segments: Math.max(6, Math.min(28, Math.round(toNum(named.segments ?? positional[1], 12)))),
        stretch: clampVal(toNum(named.stretch, 1.0), 0.25, 3.0),
        outset: toNum(named.outset, 0),
        color: named.color,
      });
    } else if (name === 'engrave' || name === 'motif') {
      const rawMotif = named.motif ?? positional[0] ?? 'rosette';
      const rawMode = String(named.mode ?? 'relief').toLowerCase();
      pushOp({
        type: 'engrave',
        motif: String(rawMotif),
        mode: rawMode === 'carve' || rawMode === 'creux' ? 'carve' : 'relief',
        depth: clampVal(toNum(named.depth ?? positional[1], 0.03), 0.004, 0.25),
        scale: clampVal(toNum(named.scale, 0.72), 0.1, 1.1),
        rotate: toNum(named.rotate ?? named.roll, 0),
        outset: toNum(named.outset, 0),
        color: named.color,
      });
    } else {
      throw new Error(`Opération inconnue : "${name}(...)"`);
    }
  }
  return ops;
}

function parseArgs(str) {
  const positional = [];
  const named = {};
  if (!str) return { positional, named };

  const parts = str.split(',').map((s) => s.trim()).filter(Boolean);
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

function parseVal(raw) {
  const unquoted = raw.replace(/^['"]|['"]$/g, '');
  if (/^[+-]?\d*\.?\d+(?:[eE][+-]?\d+)?$/.test(unquoted)) {
    return parseFloat(unquoted);
  }
  return unquoted;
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

  return { scope, faceSides, lengthClass, specificity };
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

  return { scope, degree, faceSides, specificity };
}

function clampVal(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function toNum(v, fallback) {
  if (v === undefined || v === null || Number.isNaN(Number(v))) return fallback;
  return Number(v);
}
