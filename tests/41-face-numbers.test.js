import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import { analyzeRuleActivity, buildPolyhedronMesh, summarizePolyhedron } from '../src/polyEngine.js';
import { faceRuleKeys, formatFaceSelector, sameSelector } from '../src/orientation.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { faceAtPoint } from '../src/facePick.js';
import { computePolygonCentroid, computePolygonNormal } from '../src/mccooey.js';
import { loadPoly } from './helpers.js';

const faceRule = (sel) => parseDSL(`face(${sel}) { color(#ff0000) }`).faceRules[0];

test('41.1 n: is read and written back, alone or with the other criteria', () => {
  assert.deepEqual(faceRule('5/2, n: 11, 3, 7, 3').faces, [3, 7, 11]);
  for (const sel of ['5/2, n: 3', 'n: 4', '4, up, n: 2, 6', '6, n: 1, weight: 2', 'down: 45, n: 5']) {
    assert.equal(formatFaceSelector(faceRule(sel)), `face(${sel})`);
  }
  for (const bad of ['n: 0', 'n: 2.5', 'n: deux', '4, n: 3, x']) assert.throws(() => faceRule(bad), bad);
  const program = parseDSL('POLYHEDRA::base = Cube\nface(4) { color(#111111) }\nface(4, n: 2, 5) { color(#222222) }');
  assert.match(serializeProgramToDSL(program), /face\(4, n: 2, 5\) \{/);
});

test('41.2 A numbered rule has its own key, and is no variant of the general rule', () => {
  const rules = parseDSL('face(4) { open() }\nface(4, n: 2) { open() }\nface(4, n: 2) { open() }\nface(4, n: 3) { open() }').faceRules;
  assert.deepEqual(faceRuleKeys(rules), ['face:4', 'face:4:n2', 'face:4:n2#2', 'face:4:n3']);
  assert.equal(sameSelector(rules[0], rules[1]), false);
  assert.equal(sameSelector(rules[1], rules[2]), true);
});

test('41.3 A numbered rule wins on its faces only, over the oriented rules and the variants', () => {
  const poly = loadPoly('Cube');
  const colors = (code) => {
    const mesh = buildPolyhedronMesh(poly, parseDSL(`POLYHEDRA::base = Cube\nPOLYHEDRA::seed = 3\n${code}`));
    return mesh.faces.map((f) => f.color);
  };
  const got = colors('face(4) { color(#111111) }\nface(4, weight: 5) { color(#111111) }\nface(up) { color(#333333) }\nface(4, n: 2, 5) { color(#222222) }');
  assert.deepEqual(got.map((c, i) => (c === '#222222' ? i + 1 : 0)).filter(Boolean), [2, 5]);
  assert.equal(got.filter((c) => c === '#222222').length, 2);

  // the small stellated dodecahedron: one pentagram left
  const ssd = loadPoly('SmallStellatedDodecahedron');
  const mesh = buildPolyhedronMesh(ssd, parseDSL('POLYHEDRA::base = SmallStellatedDodecahedron\nface(5/2) { hide() }\nface(5/2, n: 4) { color(#e11d48) }'));
  assert.deepEqual(mesh.baseFaceRuleKeys.map((k, i) => (k ? i + 1 : 0)).filter(Boolean), [4]);
});

test('41.4 A numbered rule is idle when none of its faces exists', () => {
  const poly = loadPoly('Cube');
  const program = parseDSL('POLYHEDRA::base = Cube\nface(4) { open() }\nface(4, n: 6) { open() }\nface(4, n: 7) { open() }');
  assert.deepEqual([...analyzeRuleActivity(program, summarizePolyhedron(poly)).inactiveKeys], ['face:4:n7']);
});

test('41.5 A point of the model gives back the number of its face, even on a star polyhedron', () => {
  for (const id of ['Cube', 'SmallStellatedDodecahedron', 'GreatStellatedDodecahedron']) {
    const poly = loadPoly(id);
    const mesh = buildPolyhedronMesh(poly, parseDSL(`POLYHEDRA::base = ${id}\nface(*) { extrude(height: 0.1e) }`));
    mesh.baseFaces.forEach((face, i) => {
      const c = computePolygonCentroid(mesh.baseVertices, face);
      const n = computePolygonNormal(mesh.baseVertices, face);
      // on top of the extrusion, and near a point of the face
      const tip = mesh.baseVertices[face[0]].map((x, k) => 0.75 * x + 0.25 * c[k] + 0.05 * n[k]);
      assert.equal(faceAtPoint(mesh, tip, mesh.baseFaceRuleKeys[i]), i + 1, `${id}, face ${i + 1}`);
    });
  }
  assert.equal(faceAtPoint({}, [0, 0, 0]), null);
});
