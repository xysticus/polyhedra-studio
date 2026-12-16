import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROOT_DIR } from './helpers.js';

const CLI = path.join(ROOT_DIR, 'bin', 'hedra.js');

function runHedra(args, { input = null } = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT_DIR,
    input,
    encoding: 'utf8',
    timeout: 30_000,
  });
}

const SAMPLE_HEDRA = `
POLYHEDRA::base = Cube
STL::size = 60

face(4) {
  color(#1e3a5f)
  engrave(motif: star, mode: relief, depth: 0.04, scale: 0.75, color: #fbbf24)
}

edges {
  tube(radius: 0.025, segments: 8, color: #38bdf8)
}

vertices {
  extrude(sides: 4, radius: 0.08, height: 0.11, scale: 1.0, outset: -0.04, color: #f43f5e)
}
`;

test('10.1 hedra --help & --version', () => {
  const h = runHedra(['--help']);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /hedra check/);
  assert.match(h.stdout, /hedra build/);

  const v = runHedra(['--version']);
  assert.equal(v.status, 0);
  assert.match(v.stdout.trim(), /^\d+\.\d+\.\d+$/);
});

test('10.2 hedra list searches the 792-polyhedra catalog (--json & text)', () => {
  const r = runHedra(['list', 'cube', '--category', 'Platonic', '--json']);
  assert.equal(r.status, 0);
  const data = JSON.parse(r.stdout);
  assert.equal(data.totalMatches, 1);
  assert.equal(data.results[0].id, 'Cube');
});

test('10.3 hedra check validates valid script (file & stdin, pose resting, --json) and rejects invalid script', () => {
  // Stdin valid check; a socle in the code makes the model rest on it
  const ok = runHedra(['check', '-', '--json'], { input: `${SAMPLE_HEDRA}\nsocle {}` });
  assert.equal(ok.status, 0, ok.stderr);
  const report = JSON.parse(ok.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.isManifold, true);
  assert.equal(report.base, 'Cube');
  assert.equal(report.diameterMM, 60);
  assert.equal(report.pose.mode, 'resting');
  assert.ok(report.pose.supportVerticesCount >= 3);
  assert.ok(report.numTriangles > 100);

  const old = runHedra(['check', '-', '--socle'], { input: SAMPLE_HEDRA });
  assert.notEqual(old.status, 0);
  assert.match(old.stderr, /bloc socle/);

  // Syntax error -> non-zero exit code
  const bad = runHedra(['check', '-'], { input: 'face(4) { unknownOp(1) }' });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /Opération inconnue/);
});

test('10.4 hedra fmt formats stdin & writes normalized .hedra file', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-fmt-'));
  try {
    const outFile = path.join(tmp, 'formatted.hedra');
    const r = runHedra(['fmt', '-', '-o', outFile], { input: 'base: Cube\nface(4){color(#fff)}' });
    assert.equal(r.status, 0, r.stderr);
    const formatted = fs.readFileSync(outFile, 'utf8');
    assert.match(formatted, /^POLYHEDRA::base = Cube/m);
    assert.match(formatted, /color\(#fff\)/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('10.5 hedra build compiles multi-format (.stl, .glb, .obj, .hedra) with --out-dir & pose', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-build-'));
  try {
    const inFile = path.join(tmp, 'star_cube.hedra');
    fs.writeFileSync(inFile, `${SAMPLE_HEDRA}\nsocle(square) {}\ntable {}`, 'utf8');

    const r = runHedra([
      'build',
      inFile,
      '--out-dir',
      tmp,
      '--stl',
      '--glb',
      '--obj',
      '--hedra',
      '--smooth',
      '--json',
    ]);
    assert.equal(r.status, 0, r.stderr);
    const res = JSON.parse(r.stdout);
    assert.equal(res.ok, true);
    assert.equal(res.written.length, 4);

    // Verify STL binary
    const stlBuf = fs.readFileSync(path.join(tmp, 'star_cube_pose.stl'));
    const tris = stlBuf.readUInt32LE(80);
    assert.equal(stlBuf.byteLength, 84 + tris * 50);

    // Verify GLB binary magic
    const glbBuf = fs.readFileSync(path.join(tmp, 'star_cube_pose.glb'));
    assert.equal(glbBuf.subarray(0, 4).toString('ascii'), 'glTF');

    // Verify OBJ text
    const objTxt = fs.readFileSync(path.join(tmp, 'star_cube_pose.obj'), 'utf8');
    assert.match(objTxt, /^# Polyhedra Studio CLI/m);
    assert.match(objTxt, /^v /m);
    assert.match(objTxt, /^o socle$/m);
    assert.doesNotMatch(objTxt, /Table/);

    // Verify .hedra text
    const dslTxt = fs.readFileSync(path.join(tmp, 'star_cube_pose.hedra'), 'utf8');
    assert.match(dslTxt, /^POLYHEDRA::base = Cube/m);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('10.6 hedra build supports custom McCooey --base .txt file', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-custom-'));
  try {
    const tetraFile = path.join(tmp, 'custom_tetra.txt');
    fs.writeFileSync(
      tetraFile,
      `CustomTetra\nC0 = 0.5\nV0 = ( C0, C0, C0)\nV1 = ( C0, -C0, -C0)\nV2 = (-C0, C0, -C0)\nV3 = (-C0, -C0, C0)\nFaces:\n{ 0, 1, 2 }\n{ 0, 3, 1 }\n{ 0, 2, 3 }\n{ 1, 3, 2 }\n`,
      'utf8'
    );
    const outStl = path.join(tmp, 'tetra.stl');
    const r = runHedra(['build', '-', '--base', tetraFile, '-o', outStl, '--size', '50'], {
      input: 'POLYHEDRA::base = CustomTetra\nface(3) { color(#38bdf8) }',
    });
    assert.equal(r.status, 0, r.stderr);
    const buf = fs.readFileSync(outStl);
    assert.equal(buf.byteLength, 84 + buf.readUInt32LE(80) * 50);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
