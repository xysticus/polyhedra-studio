import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL, PRESETS } from '../src/dsl.js';
import { buildPolyhedronMesh } from '../src/polyEngine.js';
import { loadPoly, assertMeshDataValid } from './helpers.js';

function buildFromCode(code) {
  const program = parseDSL(code);
  const poly = loadPoly(program.base);
  const mesh = buildPolyhedronMesh(poly, program);
  return { program, poly, mesh };
}

const TEST_POLYHEDRA = [
  'Cube',
  'TruncatedIcosahedron',
  'Rhombicosidodecahedron',
  'RhombicTriacontahedron',
  'LsnubDodecahedron',
  'DisdyakisTriacontahedron',
];

test('2.1 Multi-polyhedra baseline: 6 diverse solids build cleanly with face(*)', () => {
  for (const id of TEST_POLYHEDRA) {
    const { mesh } = buildFromCode(`
      POLYHEDRA::base = ${id}
      face(*) { color(#38bdf8) }
    `);
    const count = assertMeshDataValid(mesh, { label: id });
    assert.ok(count >= 6, `${id}: expected >= 6 faces, got ${count}`);
  }
});

test('2.2 Every face operation individually on Cube & Dodecahedron', () => {
  const faceOps = [
    ['color', 'color(#38bdf8)'],
    ['frame', 'frame(thickness: 0.12, ratio: 0.32, outset: 0.02, round: 2, bevel: 0.01, color: #38bdf8, innerColor: #0369a1)'],
    ['inset', 'inset(0.22)'],
    ['extrude', 'extrude(height: 0.2, scale: 0.7, twist: 20, steps: 4, bevel: 0.01)'],
    ['twist', 'twist(angle: 35, height: 0.25, scale: 0.65, steps: 6)'],
    ['hollow', 'hollow(ratio: 0.25, depth: 0.14, scale: 0.85, bevel: 0.01, innerColor: #0f172a)'],
    ['pyramid', 'pyramid(height: 0.24, twist: 15, steps: 5)'],
    ['engrave_relief', 'engrave(motif: star, mode: relief, depth: 0.04, scale: 0.75, color: #fbbf24)'],
    ['engrave_carve', 'engrave(motif: rosette, mode: carve, depth: 0.04, scale: 0.72, color: #f59e0b)'],
    ['corners', 'corners(radius: 0.035, segments: 10, stretch: 1.1, color: #fde047)'],
    ['open', 'inset(0.25)\nopen()'],
  ];

  for (const base of ['Cube', 'Dodecahedron']) {
    for (const [name, opCode] of faceOps) {
      const { mesh } = buildFromCode(`
        POLYHEDRA::base = ${base}
        face(*) {
          color(#1e3a5f)
          ${opCode}
        }
      `);
      assertMeshDataValid(mesh, { label: `${base}.${name}` });
    }
  }
});

test('2.3 Chained active-face pipeline (inset -> extrude -> hollow -> pyramid) on Rhombicosidodecahedron', () => {
  const { mesh } = buildFromCode(`
    POLYHEDRA::base = Rhombicosidodecahedron
    face(3) {
      color(#f43f5e)
      pyramid(0.22)
    }
    face(4) {
      color(#14b8a6)
      inset(0.15)
      hollow(ratio: 0.25, depth: 0.1, scale: 0.85)
    }
    face(5) {
      color(#8b5cf6)
      inset(0.12)
      extrude(height: 0.2, scale: 0.7, twist: 20, steps: 5)
      hollow(ratio: 0.2, depth: 0.08, scale: 0.8)
      pyramid(0.12)
    }
  `);
  const faces = assertMeshDataValid(mesh, { label: 'chained-rhombicosi' });
  assert.ok(faces > 500, `Expected rich sculpted geometry (>500 faces), got ${faces}`);
});

test('2.4 Wildcard face(*) fallback vs specific face(N) precedence', () => {
  const { mesh } = buildFromCode(`
    POLYHEDRA::base = TruncatedIcosahedron
    face(5) {
      color(#f59e0b)
      pyramid(0.25)
    }
    face(*) {
      color(#38bdf8)
      inset(0.2)
    }
  `);
  assertMeshDataValid(mesh, { label: 'wildcard-precedence' });
  const colors = new Set(mesh.faces.map((f) => f.color));
  assert.ok(colors.has('#f59e0b'), 'Specific face(5) color must be present');
  assert.ok(colors.has('#38bdf8'), 'Wildcard face(*) color must be present for hexagons');
});

test('2.5 Every edge operation (tube, prism, beads, rings radial/chain/flat, chain, none)', () => {
  const edgeOps = [
    ['tube', 'tube(radius: 0.025, segments: 10, arc: 0.02, extend: 0.01, color: #38bdf8)'],
    ['prism', 'prism(sides: 5, radius: 0.03, star: 0.65, aspect: 1.1, round: 1, twist: 120, steps: 10, midScale: 0.75, arc: 0.03, color: #f59e0b)'],
    ['beads_count', 'beads(count: 5, radius: 0.024, midScale: 1.3, stretch: 1.1, margin: 0.14, arc: 0.02, segments: 10, color: #fbbf24)'],
    ['beads_spacing', 'beads(spacing: 0.08, radius: 0.02, segments: 10, color: #fbbf24)'],
    ['rings_radial', 'rings(count: 5, major: 0.03, minor: 0.01, align: radial, color: #38bdf8)'],
    ['rings_chain', 'rings(count: 5, major: 0.03, minor: 0.01, align: chain, altRoll: 90, arc: 0.02, color: #38bdf8)'],
    ['rings_flat', 'rings(count: 5, major: 0.03, minor: 0.01, align: flat, twist: 45, color: #38bdf8)'],
    ['chain_alias', 'chain(count: 4, major: 0.032, minor: 0.01, arc: 0.02, color: #38bdf8)'],
  ];

  for (const [name, opCode] of edgeOps) {
    const { mesh } = buildFromCode(`
      POLYHEDRA::base = Cube
      face(4) { color(#1e293b) }
      edges { ${opCode} }
    `);
    assertMeshDataValid(mesh, { label: `edge.${name}` });
    assert.ok(mesh.edgeSolids.length >= 12, `edge.${name}: expected >= 12 edge solids on Cube, got ${mesh.edgeSolids.length}`);
  }

  // none() suppresses edges
  const { mesh: noneMesh } = buildFromCode(`
    POLYHEDRA::base = Cube
    face(4) { color(#1e293b) }
    edges { none() }
  `);
  assert.equal(noneMesh.edgeSolids.length, 0, 'edges { none() } must produce 0 edge solids');
});

test('2.6 Edge selectors: edges(5,6), edges(5,*), edges(len: 1/2), edges(all)', () => {
  // TruncatedIcosahedron: 60 (5,6) edges and 30 (6,6) edges
  const { mesh: tiMesh } = buildFromCode(`
    POLYHEDRA::base = TruncatedIcosahedron
    face(*) { color(#1e293b) }
    edges(5, 6) { tube(radius: 0.015, segments: 8, color: #f59e0b) }
    edges(6, 6) { none() }
  `);
  assertMeshDataValid(tiMesh, { label: 'edges(5,6)' });
  assert.equal(tiMesh.edgeSolids.length, 60, 'TruncatedIcosahedron has exactly 60 (5,6) edges');

  // DisdyakisTriacontahedron has multiple edge length classes
  const { mesh: lenMesh } = buildFromCode(`
    POLYHEDRA::base = DisdyakisTriacontahedron
    face(*) { color(#1e293b) }
    edges(len: 1) { tube(radius: 0.012, segments: 6, color: #38bdf8) }
    edges(len: 2) { tube(radius: 0.016, segments: 6, color: #f59e0b) }
  `);
  assertMeshDataValid(lenMesh, { label: 'edges(len:1/2)' });
  assert.ok(lenMesh.edgeSolids.length > 0, 'Length-class edge selectors must match edges');

  // edges(all) includes sculpted edges
  const { mesh: allMesh } = buildFromCode(`
    POLYHEDRA::base = Cube
    face(4) { inset(0.25) }
    edges(all) { tube(radius: 0.015, segments: 6, color: #38bdf8) }
  `);
  assertMeshDataValid(allMesh, { label: 'edges(all)' });
  assert.ok(allMesh.edgeSolids.length > 12, `edges(all) on inset Cube should have > 12 edges, got ${allMesh.edgeSolids.length}`);
});

test('2.7 Every vertex operation & selector (degree, face config, all, none)', () => {
  const vertexOps = [
    ['sphere', 'sphere(radius: 0.05, segments: 12, stretch: 1.1, outset: 0.01, color: #fbbf24)'],
    ['frame', 'frame(sides: 4, radius: 0.12, thickness: 0.05, ratio: 0.35, outset: 0.02, color: #f59e0b)'],
    ['extrude', 'extrude(sides: 4, radius: 0.085, height: 0.12, scale: 1.0, outset: -0.05, bevel: 0.006, color: #f43f5e)'],
    ['pyramid', 'pyramid(sides: 5, radius: 0.09, height: 0.15, twist: 20, color: #fde047)'],
    ['twist', 'twist(sides: 4, radius: 0.09, height: 0.14, scale: 0.7, twist: 30, steps: 5, color: #a78bfa)'],
  ];

  for (const [name, opCode] of vertexOps) {
    const { mesh } = buildFromCode(`
      POLYHEDRA::base = Cube
      face(4) { color(#1e293b) }
      vertices { ${opCode} }
    `);
    assertMeshDataValid(mesh, { label: `vertex.${name}` });
    assert.ok(mesh.vertexSolids.length >= 8, `vertex.${name}: expected >= 8 vertex solids on Cube`);
  }

  // Degree-based selection on RhombicTriacontahedron (20 degree-3 vertices, 12 degree-5 vertices)
  const { mesh: degMesh } = buildFromCode(`
    POLYHEDRA::base = RhombicTriacontahedron
    face(4) { color(#1e293b) }
    vertices(5) { sphere(radius: 0.05, segments: 10, color: #f59e0b) }
    vertices(3) { none() }
  `);
  assertMeshDataValid(degMesh, { label: 'vertices(5)' });
  assert.equal(degMesh.vertexSolids.length, 12, 'RhombicTriacontahedron has exactly 12 degree-5 vertices');

  // Face-config selection on Rhombicosidodecahedron: all 60 vertices have config (3, 4, 4, 5)
  const { mesh: cfgMesh } = buildFromCode(`
    POLYHEDRA::base = Rhombicosidodecahedron
    face(*) { color(#1e293b) }
    vertices(3, 4, 4, 5) { sphere(radius: 0.03, segments: 8, color: #38bdf8) }
  `);
  assertMeshDataValid(cfgMesh, { label: 'vertices(3,4,4,5)' });
  assert.equal(cfgMesh.vertexSolids.length, 60, 'Rhombicosidodecahedron has 60 vertices of config (3,4,4,5)');
});

test('2.8 Directives: POLYHEDRA::dual, VIEW::hide_*, rule hide(), op hidden: 1', () => {
  // Dual of Cube is Octahedron (8 triangular faces)
  const { mesh: dualMesh } = buildFromCode(`
    POLYHEDRA::base = Cube
    POLYHEDRA::dual = true
    face(3) { color(#38bdf8) }
  `);
  assertMeshDataValid(dualMesh, { label: 'dual-cube' });
  assert.equal(dualMesh.faces.length, 8, 'Dual of Cube must have 8 triangular faces');

  // Rule hide() suppresses the rule
  const { mesh: hiddenRuleMesh } = buildFromCode(`
    POLYHEDRA::base = Cube
    face(4) {
      hide()
      color(#38bdf8)
    }
    edges { tube(radius: 0.03, segments: 8) }
  `);
  assert.equal(hiddenRuleMesh.faces.length, 0, 'Hidden face rule must produce 0 body faces');
  assert.equal(hiddenRuleMesh.edgeSolids.length, 12, 'Edges should still build');

  // Op hidden: 1 skips the hidden op while keeping active ops
  const { mesh: hiddenOpMesh } = buildFromCode(`
    POLYHEDRA::base = Cube
    face(4) {
      color(#38bdf8)
      pyramid(0.4, hidden: 1)
    }
  `);
  assert.equal(hiddenOpMesh.faces.length, 6, 'Hidden pyramid op should leave 6 original Cube faces');
});

test('2.9 All 14 built-in PRESETS build valid non-empty 3D geometry', () => {
  for (const preset of PRESETS) {
    const { mesh } = buildFromCode(preset.code);
    const total = assertMeshDataValid(mesh, { label: `preset:${preset.id}` });
    assert.ok(total > 0, `Preset ${preset.id} produced empty geometry`);
  }
});

test('2.10 Unified anchor (out|center|in) places frame, extrude, and pyramid consistently along face normal', () => {
  // On normalized Cube (circumradius = 1), each face lies at distance d = 1 / sqrt(3) (~0.57735)
  const faceDist = 1 / Math.sqrt(3);
  const h = 0.2;

  const maxCoord = (mesh) => {
    let m = 0;
    if (mesh.faces.length > 0) {
      for (const v of mesh.vertices) {
        m = Math.max(m, Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2]));
      }
    }
    for (const s of mesh.solids) {
      for (const v of s.vertices) {
        m = Math.max(m, Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2]));
      }
    }
    return m;
  };

  for (const opExpr of [
    (a) => `frame(thickness: ${h}, outset: 0, anchor: ${a}, ratio: 0.3)`,
    (a) => `extrude(height: ${h}, scale: 1.0, outset: 0, anchor: ${a}, bevel: 0.005)`,
    (a) => `pyramid(height: ${h}, outset: 0, anchor: ${a}, baseScale: 1.0)`,
  ]) {
    const { mesh: mOut } = buildFromCode(`POLYHEDRA::base = Cube\nface(4) { ${opExpr('out')} }`);
    const { mesh: mCen } = buildFromCode(`POLYHEDRA::base = Cube\nface(4) { ${opExpr('center')} }`);
    const { mesh: mIn } = buildFromCode(`POLYHEDRA::base = Cube\nface(4) { ${opExpr('in')} }`);

    assertMeshDataValid(mOut, { label: 'anchor:out' });
    assertMeshDataValid(mCen, { label: 'anchor:center' });
    assertMeshDataValid(mIn, { label: 'anchor:in' });

    const rOut = maxCoord(mOut);
    const rCen = maxCoord(mCen);
    const rIn = maxCoord(mIn);

    assert.ok(Math.abs(rOut - (faceDist + h)) < 1e-3, `out max ${rOut} != ${faceDist + h}`);
    assert.ok(Math.abs(rCen - (faceDist + h / 2)) < 1e-3, `center max ${rCen} != ${faceDist + h / 2}`);
    assert.ok(Math.abs(rIn - faceDist) < 1e-3, `in max ${rIn} != ${faceDist}`);
  }
});
