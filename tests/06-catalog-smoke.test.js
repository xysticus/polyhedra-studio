import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDSL } from '../src/dsl.js';
import {
  buildPolyhedronMesh,
  summarizePolyhedron,
  buildRepresentativeSample,
} from '../src/polyEngine.js';
import { DATA_DIR, loadPoly, assertMeshDataValid } from './helpers.js';

const catalog = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'catalog.json'), 'utf8'));
const allIds = Object.keys(catalog.entries);

test('6.1 Catalog metadata: 43 categories, 792 polyhedra, every entry has geom .json & thumb .png', () => {
  assert.equal(catalog.categories.length, 43, `Expected 43 categories, got ${catalog.categories.length}`);
  assert.equal(allIds.length, 792, `Expected 792 entries, got ${allIds.length}`);

  let missingGeom = 0;
  let missingThumb = 0;
  for (const id of allIds) {
    if (!fs.existsSync(path.join(DATA_DIR, 'geom', `${id}.json`))) missingGeom++;
    if (!fs.existsSync(path.join(DATA_DIR, 'thumbs', `${id}.png`))) missingThumb++;
  }
  assert.equal(missingGeom, 0, `${missingGeom} missing geom JSON files`);
  assert.equal(missingThumb, 0, `${missingThumb} missing thumbnails`);
});

test('6.1b Catalog hygiene: one category per polyhedron (shared variants aside), no category page listed as a polyhedron, no symmetry tables', () => {
  const seen = new Map();
  for (const cat of catalog.categories) {
    for (const id of cat.items) {
      assert.ok(catalog.entries[id], `${cat.id} lists unknown entry ${id}`);
      if (seen.has(id)) {
        // Only a variant compatible with two categories may be listed twice.
        assert.ok(catalog.entries[id].variantOf, `${id} is listed in both ${seen.get(id)} and ${cat.id}`);
        assert.notEqual(seen.get(id), cat.id, `${id} is listed twice in ${cat.id}`);
        continue;
      }
      seen.set(id, cat.id);
      assert.equal(catalog.entries[id].category, cat.title, `${id} has a wrong category label`);
    }
  }
  assert.equal(seen.size, allIds.length, 'every entry must belong to exactly one category');

  const categoryIds = new Set(catalog.categories.map((c) => c.id));
  for (const id of allIds) {
    assert.ok(!categoryIds.has(id), `${id} is a category page, not a polyhedron`);
    assert.ok(!/^Johnson(Page\d)?$/.test(id), `${id} is a Johnson index page, not a polyhedron`);
  }
  for (const excluded of ['Simplest', 'SymmetricCanonicals', 'SymmetricSelfDuals', 'ImproperSelfDuals']) {
    assert.ok(!categoryIds.has(excluded), `${excluded} (symmetry tables) must stay out of the catalog`);
  }
  assert.ok(!catalog.categories.some((c) => /Page2$/.test(c.id)), 'Page 2 categories must be merged into their first page');
  const johnson = catalog.categories.find((c) => c.id === 'Johnson');
  const johnsonSolids = johnson?.items.filter((id) => !catalog.entries[id].variantOf) || [];
  assert.equal(johnsonSolids.length, 92, 'Johnson category must list the 92 Johnson solids (variants aside)');
});

test('6.1c Catalog variants: each variant sits in the category of the polyhedron it comes from', () => {
  const variants = Object.values(catalog.entries).filter((e) => e.variantOf);
  assert.ok(variants.length > 100, `Expected many variants, got ${variants.length}`);
  for (const v of variants) {
    const origin = catalog.entries[v.variantOf];
    assert.ok(origin, `${v.id} comes from unknown ${v.variantOf}`);
    assert.equal(v.category, origin.category, `${v.id} must share the category of ${v.variantOf}`);
  }
  for (const id of ['ChamferedCube3', 'ElongatedPentagonalDipyramid', 'PentagonalBifrustum', 'RegularTriangularToroid18A2']) {
    assert.ok(catalog.entries[id], `${id} must be reachable in the catalog`);
  }
  const chamfer = catalog.categories.find((c) => c.id === 'Chamfer').items;
  assert.ok(chamfer.indexOf('ChamferedCube3') === chamfer.indexOf('ChamferedCube2') + 1, 'variants follow their origin in order');
});

test('6.2 Smoke test ALL 792 polyhedra: summarizePolyhedron + buildPolyhedronMesh (face(*) + edges)', () => {
  const baseProg = parseDSL(`
    POLYHEDRA::base = Cube
    face(*) { color(#38bdf8) }
  `);
  let totalFacesAll = 0;

  for (const id of allIds) {
    const poly = loadPoly(id);
    const summary = summarizePolyhedron(poly);
    assert.ok(summary.vertexCount >= 4, `${id}: expected >= 4 vertices`);
    assert.ok(summary.faceCount >= 4, `${id}: expected >= 4 faces`);
    assert.ok(summary.edgeCount >= 6, `${id}: expected >= 6 edges`);

    const prog = { ...baseProg, base: id };
    const mesh = buildPolyhedronMesh(poly, prog);
    totalFacesAll += assertMeshDataValid(mesh, { label: `catalog:${id}` });
  }

  assert.ok(totalFacesAll > 50000, `Expected > 50,000 total faces across 792 solids, got ${totalFacesAll}`);
});

test('6.3 Representative sub-view samples (buildRepresentativeSample) for face, edge & vertex targets', () => {
  const prog = parseDSL(`
    POLYHEDRA::base = TruncatedIcosahedron
    face(5) {
      color(#f59e0b)
      frame(thickness: 0.12, ratio: 0.32, outset: 0.02)
    }
    face(6) {
      color(#38bdf8)
      extrude(height: 0.15, scale: 0.8)
    }
    edges(5, 6) {
      tube(radius: 0.02, segments: 8, color: #e2e8f0)
    }
    vertices {
      sphere(radius: 0.035, segments: 10, color: #fbbf24)
    }
  `);
  const poly = loadPoly('TruncatedIcosahedron');

  const faceSample = buildRepresentativeSample(poly, prog, { kind: 'face', sides: 5, ruleIdx: 0 });
  assert.ok(faceSample && faceSample.meshData, 'Face representative sample must be generated');
  assertMeshDataValid(faceSample.meshData, { label: 'sample:face(5)' });

  const edgeSample = buildRepresentativeSample(poly, prog, { kind: 'edge', ruleIdx: 0 });
  assert.ok(edgeSample && edgeSample.meshData, 'Edge representative sample must be generated');
  assertMeshDataValid(edgeSample.meshData, { label: 'sample:edges(5,6)' });

  const vertexSample = buildRepresentativeSample(poly, prog, { kind: 'vertex', ruleIdx: 0 });
  assert.ok(vertexSample && vertexSample.meshData, 'Vertex representative sample must be generated');
  assertMeshDataValid(vertexSample.meshData, { label: 'sample:vertices' });
});

test('6.9 References: readable, with their links, and those of the whole category', async () => {
  const { referencesOf } = await import('../src/mccooey.js');
  const all = [...Object.values(catalog.entries), ...catalog.categories].flatMap((o) => o.references || []);
  for (const { text, url } of all) {
    assert.doesNotMatch(text, /&\w+;|<|  /, text);
    if (url) assert.match(url, /^https?:\/\//, text);
  }
  assert.ok(Object.values(catalog.entries).filter((e) => e.references).length >= 240);
  assert.ok(referencesOf(catalog, 'KleinBasic').some((r) => /John Baez/.test(r.text) && r.url));
  for (const [id, who] of [['ElongatedSquarePyramid', /Norman W. Johnson/], ['DualGeodesicIcosahedron16', /Goldberg/], ['GeodesicCube16', /George Hart/]]) {
    assert.ok(referencesOf(catalog, id).some((r) => who.test(r.text)), id);
  }
  assert.deepEqual(referencesOf(catalog, 'Cube'), []);
});
