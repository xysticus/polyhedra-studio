import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL, PRESETS } from '../src/dsl.js';
import { analyzeRuleActivity, buildPolyhedronMesh, summarizePolyhedron } from '../src/polyEngine.js';
import { findRuleBlocks, joinRules, splitRules, withPolyhedron } from '../src/ruleReserve.js';
import { loadPoly, assertMeshDataValid } from './helpers.js';

const SAMPLE = `# En-tête
POLYHEDRA::base = Dodecahedron
VIEW::hide_edges = false
stl { size: 80 }

# Triangles { accolade en commentaire }
face(3) {
  color(#ff7800) // note }
}

face(5) {
  color(#fff) # blanc
}

face(*) { color(#123456) }

edges(5, 5) {
  tube(radius: 0.02)
}

edges(3, *) {
  tube(radius: 0.03)
}

vertices(4) {
  sphere(radius: 0.05)
}
`;

const inactiveFor = (code) => {
  const program = parseDSL(code);
  return analyzeRuleActivity(program, summarizePolyhedron(loadPoly(program.base))).inactiveKeys;
};
const sorted = (program) => ({
  ...program,
  faceRules: [...program.faceRules].sort((a, b) => String(a.sides).localeCompare(String(b.sides))),
  edgeRules: [...program.edgeRules].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
});

test('13.1 Rule blocks are found with the keys used by analyzeRuleActivity', () => {
  assert.deepEqual(
    findRuleBlocks(SAMPLE).map((b) => [b.key, b.label]),
    [
      ['face:3', 'face(3)'],
      ['face:5', 'face(5)'],
      ['face:*', 'face(*)'],
      ['edge:0', 'edges(5, 5)'],
      ['edge:1', 'edges(3, *)'],
      ['vertex:0', 'vertices(4)'],
    ]
  );
});

test('13.2 Splitting hides unused rules (with their comments) and joining loses nothing', () => {
  const { main, reserve } = splitRules(SAMPLE, inactiveFor(SAMPLE));
  assert.match(main, /face\(5\)/);
  assert.match(main, /edges\(5, 5\)/);
  assert.match(main, /stl \{ size: 80 \}/);
  assert.doesNotMatch(main, /face\(3\)|face\(\*\)|vertices|Triangles/);
  assert.match(reserve, /# Triangles \{ accolade[^\n]*\nface\(3\)/);

  const joined = joinRules(main, reserve);
  assert.deepEqual(sorted(parseDSL(joined)), sorted(parseDSL(SAMPLE)));
  // Splitting again is stable
  const again = splitRules(joined, inactiveFor(joined));
  assert.deepEqual(again, { main, reserve });
});

test('13.3 Nothing to hide, or unclosed block: the code is left as is', () => {
  const code = 'POLYHEDRA::base = Cube\nface(4) { color(#fff) }';
  assert.deepEqual(splitRules(code, new Set()), { main: code, reserve: '' });
  assert.equal(joinRules(code, ''), code);
  assert.deepEqual(findRuleBlocks('face(3) {\n  color(#fff)\n'), []);
});

test('13.4 withPolyhedron keeps the style and overrides base and dual', () => {
  const prog = parseDSL(withPolyhedron(SAMPLE, { base: 'Cube', dual: true }));
  assert.equal(prog.base, 'Cube');
  assert.equal(prog.dual, true);
  assert.deepEqual(prog.faceRules, parseDSL(SAMPLE).faceRules);
  const noDual = parseDSL(withPolyhedron('POLYHEDRA::dual = true\nPOLYHEDRA::base = Cube\nface(4) { color(#fff) }', { base: 'Octahedron' }));
  assert.equal(noDual.dual, false);
  assert.equal(parseDSL(withPolyhedron('face(4) { color(#fff) }', { base: 'Cube' })).base, 'Cube');
});

test('13.5 Every preset dresses every face and edge type of other polyhedra', () => {
  const ids = ['Cube', 'TruncatedIcosahedron', 'Rhombicosidodecahedron', 'TruncatedCuboctahedron', 'TruncatedDodecahedron', 'HeptagonalPrism'];
  for (const preset of PRESETS) {
    for (const id of ids) {
      const label = `${preset.id} on ${id}`;
      const program = parseDSL(withPolyhedron(preset.code, { base: id }));
      const poly = loadPoly(id);
      const summary = summarizePolyhedron(poly);
      for (const { sides } of summary.faceTypes) {
        assert.ok(program.faceRules.some((r) => r.sides === sides || r.sides === '*'), `${label}: face(${sides}) has no rule`);
      }
      const mesh = buildPolyhedronMesh(poly, program);
      assertMeshDataValid(mesh, { label });
      if (program.edgeRules.length > 0) {
        const dressed = new Set(mesh.edgeSolids.map((e) => e.ruleKey));
        assert.ok(dressed.size > 0, `${label}: no edge drawn`);
        assert.ok(program.edgeRules.some((r) => !r.faceSides && r.lengthClass === null), `${label}: no general edges rule`);
      }
      const { main, reserve } = splitRules(preset.code, analyzeRuleActivity(program, summary).inactiveKeys);
      assert.equal(findRuleBlocks(main).length + findRuleBlocks(reserve).length, findRuleBlocks(preset.code).length);
    }
  }
});
