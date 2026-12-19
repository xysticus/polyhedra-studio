#!/usr/bin/env node
/**
 * hedra — Standalone Node.js CLI compiler & validator for Hedra (.hedra) scripts.
 *
 * Subcommands:
 *   hedra check <file|->  Parse, build the 3D mesh, tell whether it can be printed (watertight, in one piece)
 *   hedra build <file|->  Compile to .stl (Manifold-3D), .glb, .obj, and/or .hedra
 *   hedra fmt   <file|->  Format / normalize a .hedra script
 *   hedra list  [query]   Search the 792-polyhedra catalog
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

import { parseDSL } from '../src/dsl.js';
import { findIdleMaterialSettings } from '../src/materialChecks.js';
import { serializeProgramToDSL } from '../src/visualSchema.js';
import { buildPolyhedronMesh, triangulateFaces } from '../src/polyEngine.js';
import { analyzePrintability, buildWatertightManifold, resolveCuts } from '../src/manifoldBuilder.js';
import { computePose, buildPoseAccessory } from '../src/poseSolver.js';
import { hasSupport, supportHold, supportPose } from '../src/support.js';
import { parseMcCooey } from '../src/mccooey.js';
import { morphTargetName, withMorphTarget } from '../src/morph.js';
import { buildGLBExportScene } from '../src/exporters.js';
import { loadProgramMotifs, svgSearchDirs } from './svg-motifs.js';
import { createThreeMaterial } from '../src/materials.js';
import { paintColor, withSurfaceUVs } from '../src/surfaceTextures.js';
import { buildTableMesh } from '../src/tableMesh.js';
import { boxPlacement, buildBoxMesh } from '../src/studioBox.js';
import { encodePNG } from '../scripts/png.mjs';
import { filmSize, fovForAspect } from '../src/filmFormat.js';
import { autoFraming, cameraAtTime, cameraFromFraming, extentOfPoints, heldFraming, isFramed } from '../src/cameraFraming.js';
import { stageFor } from '../src/backgrounds.js';
import { cameraUsesTime, frameTime, modelUsesTime, programAtTime, turnAt } from '../src/timeExpr.js';
import { studioAtTime, studioUsesTime } from '../src/studio.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'public', 'polyhedra-data');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));

// ---------- Minimal FileReader shim for Three.js GLTFExporter in Node ----------

if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class NodeFileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (this.onloadend) this.onloadend({ target: this });
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        const b64 = Buffer.from(buf).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        if (this.onloadend) this.onloadend({ target: this });
      });
    }
  };
}

// The canvas with which GLTFExporter turns the textures into PNG files
if (typeof globalThis.OffscreenCanvas === 'undefined') {
  globalThis.ImageData ??= class NodeImageData {
    constructor(data, width, height) { Object.assign(this, { data, width, height }); }
  };
  globalThis.OffscreenCanvas = class NodeCanvas {
    getContext() {
      return { translate() {}, scale() {}, putImageData: (image) => { this.image = image; } };
    }
    async convertToBlob() {
      return new Blob([encodePNG(this.image.data, this.image.width)], { type: 'image/png' });
    }
  };
}

// ---------- Catalog & Input Helpers ----------

let catalogCache = null;
function getCatalog() {
  if (!catalogCache) {
    catalogCache = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'catalog.json'), 'utf8'));
  }
  return catalogCache;
}

function loadPolyhedron(name, customBasePath = null) {
  if (customBasePath) {
    const raw = fs.readFileSync(customBasePath, 'utf8');
    return parseMcCooey(raw);
  }
  const direct = path.join(DATA_DIR, 'geom', `${name}.json`);
  if (fs.existsSync(direct)) {
    return JSON.parse(fs.readFileSync(direct, 'utf8'));
  }
  const catalog = getCatalog();
  const lower = String(name || '').toLowerCase();
  const match = Object.values(catalog.entries).find(
    (e) => e.id.toLowerCase() === lower || String(e.name || '').toLowerCase() === lower
  );
  if (match) {
    const alt = path.join(DATA_DIR, 'geom', `${match.id}.json`);
    if (fs.existsSync(alt)) return JSON.parse(fs.readFileSync(alt, 'utf8'));
  }
  throw new Error(`Polyèdre introuvable dans le catalogue : "${name}". Utilise "hedra list <filtre>".`);
}

function readInputSource(fileArg) {
  if (!fileArg || fileArg === '-') {
    return fs.readFileSync(0, 'utf8');
  }
  if (!fs.existsSync(fileArg)) {
    throw new Error(`Fichier introuvable : ${fileArg}`);
  }
  return fs.readFileSync(fileArg, 'utf8');
}

// ---------- Pure-Node Encoders (STL, GLB, OBJ) ----------

function encodeManifoldToSTLBuffer(manifoldResult) {
  const { vertProperties, triVerts, numProp } = manifoldResult;
  const numTris = triVerts.length / 3;
  const buf = Buffer.alloc(84 + numTris * 50);

  const header = 'Polyhedra Studio CLI (hedra) - Manifold-3D STL';
  buf.write(header, 0, Math.min(header.length, 80), 'ascii');
  buf.writeUInt32LE(numTris, 80);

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

    buf.writeFloatLE(nx, offset); offset += 4;
    buf.writeFloatLE(ny, offset); offset += 4;
    buf.writeFloatLE(nz, offset); offset += 4;

    buf.writeFloatLE(ax, offset); offset += 4;
    buf.writeFloatLE(ay, offset); offset += 4;
    buf.writeFloatLE(az, offset); offset += 4;

    buf.writeFloatLE(bx, offset); offset += 4;
    buf.writeFloatLE(by, offset); offset += 4;
    buf.writeFloatLE(bz, offset); offset += 4;

    buf.writeFloatLE(cx, offset); offset += 4;
    buf.writeFloatLE(cy, offset); offset += 4;
    buf.writeFloatLE(cz, offset); offset += 4;

    buf.writeUInt16LE(0, offset); offset += 2;
  }

  return buf;
}

function buildExportGroup(meshData, program, { smooth = false, poseData = null, poseOptions = null, theme = 'dark' } = {}) {
  // the materials at the program's time (they may change over an animation: MATERIAL::x = wood: ease_in_out(0, 1))
  program = programAtTime(program, program.time ?? 0);
  const root = new THREE.Group();
  const polyGroup = new THREE.Group();

  const addPart = (targetGroup, vertices, faces, colorHex, name, matName = 'default') => {
    if (!vertices?.length || !faces?.length) return;
    const normFaces = faces.map((f) => (Array.isArray(f) ? { indices: f, color: colorHex } : f));
    const tris = triangulateFaces(vertices, normFaces);
    if (!tris.length) return;

    const geom = new THREE.BufferGeometry();
    if (smooth) {
      const pos = new Float32Array(vertices.length * 3);
      for (let i = 0; i < vertices.length; i++) {
        pos[i * 3] = vertices[i][0];
        pos[i * 3 + 1] = vertices[i][1];
        pos[i * 3 + 2] = vertices[i][2];
      }
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const idx = [];
      for (const t of tris) idx.push(t.a, t.b, t.c);
      geom.setIndex(idx);
    } else {
      const pos = new Float32Array(tris.length * 9);
      for (let i = 0; i < tris.length; i++) {
        const t = tris[i];
        const va = vertices[t.a];
        const vb = vertices[t.b];
        const vc = vertices[t.c];
        pos[i * 9] = va[0]; pos[i * 9 + 1] = va[1]; pos[i * 9 + 2] = va[2];
        pos[i * 9 + 3] = vb[0]; pos[i * 9 + 4] = vb[1]; pos[i * 9 + 5] = vb[2];
        pos[i * 9 + 6] = vc[0]; pos[i * 9 + 7] = vc[1]; pos[i * 9 + 8] = vc[2];
      }
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    }
    geom.computeVertexNormals();
    const mat = createThreeMaterial(colorHex || '#cbd5e1', matName, {
      customMaterials: program?.materials || null,
      flatShading: !smooth,
    });
    const mesh = new THREE.Mesh(withSurfaceUVs(geom, mat), mat);
    mesh.name = name;
    targetGroup.add(mesh);
  };

  // One mesh per material and colour: an object may have several (innerColor, sideColor, stepColor...)
  const addColored = (vertices, faces, name, { color = '#cbd5e1', split = false, target = polyGroup } = {}) => {
    const byKey = new Map();
    for (const f of faces || []) {
      const c = f?.color || color;
      const m = f?.material || 'default';
      const k = `${m}__${c}`;
      if (!byKey.has(k)) byKey.set(k, { color: c, material: m, faces: [] });
      byKey.get(k).faces.push(f);
    }
    let idx = 0;
    for (const g of byKey.values()) {
      const partName = split || byKey.size > 1 ? `${name}_${idx++}` : name;
      addPart(target, vertices, g.faces, g.color, partName, g.material);
    }
  };
  const addSolids = (solids, name, color, target = polyGroup) => (solids || []).forEach((s, i) => {
    if (s?.booleanOp !== 'subtract') addColored(s.vertices, s.faces, `${name}_${i}`, { color: s.color || color, target });
  });

  if (!program.hideBody) {
    addColored(meshData.vertices, meshData.faces, 'body', { split: true });
    addSolids(meshData.solids, 'solid', '#cbd5e1');
  }
  if (!program.hideEdges) addSolids(meshData.edgeSolids, 'edge', '#f59e0b');
  if (!program.hideVertices) addSolids(meshData.vertexSolids, 'vertex', '#fbbf24');

  // Measure reference radius before pose translation/accessories
  polyGroup.updateMatrixWorld(true);
  const tmpV = new THREE.Vector3();
  let maxR = 0;
  polyGroup.traverse((c) => {
    if (!c.isMesh || !c.geometry) return;
    const p = c.geometry.getAttribute('position');
    if (!p) return;
    for (let i = 0; i < p.count; i++) {
      tmpV.fromBufferAttribute(p, i).applyMatrix4(c.matrixWorld);
      const r = tmpV.length();
      if (r > maxR) maxR = r;
    }
  });

  if (poseData) {
    const acc = buildPoseAccessory(poseData, poseOptions || {});
    polyGroup.quaternion.copy(poseData.quaternion);
    polyGroup.position.copy(poseData.position);
    root.add(polyGroup);
    if (acc.solid) addPart(root, acc.solid.vertices, acc.solid.faces, acc.solid.faces[0].color, 'pose_accessory', 'metal');
    if (poseData.socle) {
      const socle = new THREE.Group();
      socle.name = 'Socle';
      root.add(socle);
      addColored(poseData.socle.vertices, poseData.socle.faces, 'socle', { target: socle });
      addSolids(poseData.socle.solids, 'socle', '#cbd5e1', socle);
    }
    if (poseData.table) root.add(buildTableMesh(poseData.table, program?.materials || null));
    if (poseData.mode === 'hanging') {
      const R = poseData.maxRadius || maxR || 1;
      const startY = acc.solid ? acc.ringTopY - 0.015 * R : poseData.attachPointY;
      const cordLen = R * 6;
      const cordGeom = new THREE.CylinderGeometry(0.007 * R, 0.007 * R, cordLen, 12);
      const cordMat = new THREE.MeshStandardMaterial({
        color: '#dbeafe',
        roughness: 0.2,
        metalness: 0.0,
        transparent: true,
        opacity: 0.65,
      });
      cordMat.name = 'nylon_cord';
      const cord = new THREE.Mesh(cordGeom, cordMat);
      cord.name = 'HangingCord';
      cord.position.set(0, startY + cordLen / 2, 0);
      root.add(cord);
    }
  } else {
    root.add(polyGroup);
  }
  // the box of the studio, its colour that of the background by default (the theme's without one)
  const { box, background } = studioAtTime(program, program.time ?? 0);
  if (box) {
    const radius = poseData?.maxRadius || maxR || 1;
    const centre = poseData && poseData.mode !== 'resting' ? poseData.position.toArray() : [0, 0, 0];
    const placement = boxPlacement({ studio: { box }, camera: program.camera }, { pose: poseData, extent: { centre, radius } });
    const fallback = background ?? (theme === 'light' ? '#e6edf6' : '#0f172a');
    root.add(buildBoxMesh(box, placement, { background: fallback, customMaterials: program?.materials || null }));
  }

  return { group: root, referenceMaxRadius: maxR || 1 };
}

function encodeGroupToGLBBuffer(group, { diameterMM = 80, referenceMaxRadius = 1, cameraState = null, lights = null, stage = null } = {}) {
  const cloned = group.clone(true);
  const { exportScene } = buildGLBExportScene(cloned, { diameterMM, referenceMaxRadius, cameraState, lights, stage });

  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      exportScene,
      (result) => resolve(Buffer.from(result)),
      (err) => reject(err),
      { binary: true }
    );
  });
}

/** Where the exported model lies (pose and socle included, not the hanging cord): { centre, radius }. */
function groupExtent(group) {
  group.updateMatrixWorld(true);
  const meshes = [];
  group.traverse((c) => {
    if (c.isMesh && c.name !== 'HangingCord' && c.name !== 'Table' && c.name !== 'StudioBox' && c.geometry?.getAttribute('position')) meshes.push(c);
  });
  const v = new THREE.Vector3();
  return extentOfPoints((visit) => {
    for (const mesh of meshes) {
      const p = mesh.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
        visit(v.x, v.y, v.z);
      }
    }
  });
}

/**
 * The camera at time `time` (a camera(…) value may be an expression of t). `group`: the export group, for
 * target: auto; or `held`, the autoFraming already measured on the first image of a video.
 */
function buildCameraStateFromCLI(values, { camera = {}, unfold = null }, targetY = 0, group = null, { time = 0, held = null } = {}) {
  const programCamera = cameraAtTime(camera, time);
  const w = values.width ? Number(values.width) : 1024;
  const h = values.height ? Number(values.height) : 1024;
  const aspect = w > 0 && h > 0 ? w / h : 1;
  // --fov is the vertical field of view; without it, a tall picture opens wider, so as not to cut the sides
  const fov = values.fov !== undefined ? Number(values.fov) : fovForAspect(programCamera.fov ?? 42, aspect);

  // the framing of camera(…), which --azimuth, --elevation and --distance override (a position of the code then goes);
  // without any, the default 3/4 view
  const framing = { ...programCamera };
  for (const key of ['azimuth', 'elevation', 'distance']) {
    if (values[key] === undefined) continue;
    framing[key] = Number(values[key]);
    delete framing.position;
  }
  // a net is much wider than its polyhedron: the camera stands back by itself
  if (unfold && framing.target === undefined && framing.distance === undefined && framing.position === undefined) framing.target = 'auto';
  const framed = isFramed(framing);
  if (!framed) {
    return { position: [2.4, targetY + 1.9, 2.8], target: [0, targetY, 0], up: [0, 1, 0], fov, aspect };
  }
  if (framing.target === 'auto') {
    // the middle of the model is measured where it stands, pose included: no offset to add
    held ??= autoFraming({ target: 'auto' }, group ? groupExtent(group) : null, { fov, aspect });
    const { position, target, up } = cameraFromFraming(heldFraming(framing, held));
    return { position, target, up, fov, aspect, held };
  }
  const { position, target, up } = cameraFromFraming(framing, { targetOffset: [0, targetY, 0] });
  return { position, target, up, fov, aspect };
}

function resolveBlenderRunner(explicitCmd = null) {
  const custom = explicitCmd || process.env.HEDRA_BLENDER;
  if (custom) {
    const isPy = /python/i.test(path.basename(custom));
    return { bin: custom, mode: isPy ? 'python' : 'blender' };
  }

  // 1. Check cad-env / active conda python with bpy
  const home = os.homedir();
  const pyCandidates = [
    process.env.CONDA_PREFIX ? path.join(process.env.CONDA_PREFIX, 'bin', 'python') : null,
    path.join(home, 'miniforge3', 'envs', 'cad-env', 'bin', 'python'),
    path.join(home, 'miniconda3', 'envs', 'cad-env', 'bin', 'python'),
    path.join(home, 'anaconda3', 'envs', 'cad-env', 'bin', 'python'),
  ].filter(Boolean);

  for (const py of pyCandidates) {
    if (fs.existsSync(py)) {
      const check = spawnSync(py, ['-c', 'import bpy'], { stdio: 'ignore', timeout: 5000 });
      if (check.status === 0) return { bin: py, mode: 'python' };
    }
  }

  // 2. Check /opt/blender-*/blender (newest first)
  if (fs.existsSync('/opt')) {
    const optDirs = fs
      .readdirSync('/opt')
      .filter((d) => d.toLowerCase().startsWith('blender'))
      .sort()
      .reverse();
    for (const d of optDirs) {
      const b = path.join('/opt', d, 'blender');
      if (fs.existsSync(b)) return { bin: b, mode: 'blender' };
    }
  }

  // 3. Fallback to `blender` in PATH
  const which = spawnSync('which', ['blender'], { encoding: 'utf8', timeout: 3000 });
  if (which.status === 0 && which.stdout.trim()) {
    return { bin: which.stdout.trim(), mode: 'blender' };
  }

  throw new Error(
    'Blender ou Python bpy introuvable. Installe Blender ou précise --blender <chemin> / HEDRA_BLENDER.'
  );
}

/**
 * Runs scripts/export_blend.py in Blender. `animation`: { frames: [{ glb, t, turn, camera, lights, background }], framesDir },
 * turn in degrees, camera, lights and background only when they change (as in meta), the images of a video,
 * rendered one after the other in this one Blender; the scene is set up on the first one.
 */
async function runBlenderExport({ glbBuffer, outBlendPath, outRenderPath, meta, values, animation = null, onFrame = null }) {
  const runner = resolveBlenderRunner(values.blender || null);
  const scriptPath = path.join(ROOT_DIR, 'scripts', 'export_blend.py');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-blend-'));

  try {
    const tmpGlb = animation ? animation.frames[0].glb : path.join(tmpDir, 'scene.glb');
    const tmpMeta = path.join(tmpDir, 'meta.json');
    if (!animation) fs.writeFileSync(tmpGlb, glbBuffer);
    fs.writeFileSync(tmpMeta, JSON.stringify(meta, null, 2), 'utf8');

    const scriptArgs = [
      '--glb', tmpGlb,
      '--meta', tmpMeta,
      '--samples', String(values.samples || 32),
      '--width', String(values.width || 1024),
      '--height', String(values.height || 1024),
      '--engine', values.engine || 'cycles',
      '--device', values.device || 'auto',
      '--lighting', values.lighting || 'studio',
    ];
    if (outBlendPath) scriptArgs.push('--out', outBlendPath);
    if (outRenderPath) scriptArgs.push('--render', outRenderPath);
    if (animation) {
      const framesJson = path.join(tmpDir, 'frames.json');
      fs.writeFileSync(framesJson, JSON.stringify(animation.frames), 'utf8');
      scriptArgs.push('--frames', framesJson, '--frames-dir', animation.framesDir);
    }

    const cmdArgs =
      runner.mode === 'python'
        ? [scriptPath, ...scriptArgs]
        : ['--background', '--factory-startup', '--python', scriptPath, '--', ...scriptArgs];

    // a still image has five minutes; an animation as long as it takes
    const res = await new Promise((resolve, reject) => {
      const child = spawn(runner.bin, cmdArgs, { cwd: ROOT_DIR });
      let stdout = '';
      let stderr = '';
      let pending = '';
      const timer = animation ? null : setTimeout(() => child.kill('SIGKILL'), 300_000);
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        stdout += chunk;
        pending += chunk;
        const lines = pending.split('\n');
        pending = lines.pop();
        for (const line of lines) {
          const m = line.match(/^FRAME:(\d+)\/(\d+)/);
          if (m && onFrame) onFrame(Number(m[1]), Number(m[2]));
        }
      });
      child.stderr.on('data', (chunk) => { stderr += chunk; });
      child.on('error', reject);
      child.on('close', (status) => {
        if (timer) clearTimeout(timer);
        resolve({ status, stdout, stderr });
      });
    });

    if (res.status !== 0) {
      throw new Error(`Échec Blender (${runner.bin}) :\n${res.stderr || res.stdout}`);
    }

    const match = (res.stdout || '').match(/^BLEND_RESULT:(.+)$/m);
    return match ? JSON.parse(match[1]) : { ok: true, runner: runner.bin };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ---------- Video ----------

const VIDEO_EXTS = ['mp4', 'webm', 'gif'];

/** Writes the images frame_0000.png… of framesDir as a video, with ffmpeg; the format follows the extension. */
function encodeVideo(framesDir, fps, outPath) {
  const ext = path.extname(outPath).toLowerCase().slice(1);
  const input = ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(framesDir, 'frame_%04d.png')];
  const even = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
  // x264 when ffmpeg has it; some distributions only ship OpenH264, which takes a bit rate instead of a quality, and
  // leaves specks of the previous images behind what moves: each image is then coded whole (-g 1)
  const encoders = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout || '';
  const h264 = /\blibx264\b/.test(encoders)
    ? ['-c:v', 'libx264', '-crf', '18']
    : /\blibopenh264\b/.test(encoders)
      ? ['-c:v', 'libopenh264', '-b:v', '12M', '-g', '1']
      : ['-c:v', 'mpeg4', '-q:v', '2'];
  const codec = {
    mp4: ['-vf', even, ...h264, '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
    webm: ['-vf', even, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-crf', '30', '-b:v', '0'],
    gif: ['-vf', 'split[a][b];[a]palettegen[p];[b][p]paletteuse'],
  }[ext];
  const res = spawnSync('ffmpeg', [...input, ...codec, outPath], { encoding: 'utf8' });
  if (res.error?.code === 'ENOENT') throw new Error('ffmpeg introuvable : il faut l’installer pour écrire une vidéo.');
  if (res.status !== 0) throw new Error(`Échec ffmpeg :\n${res.stderr || res.stdout}`);
}

/** A progress line on the terminal, rewritten in place; nothing when the output goes to a file. */
function progress(text) {
  if (process.stderr.isTTY) process.stderr.write(`\r${text}\x1b[K`);
}

function encodeGroupToOBJString(group, { diameterMM = 80, referenceMaxRadius = 1 } = {}) {
  const cloned = group.clone(true);
  const targetRadiusMM = diameterMM / 2;
  const scaleFactor = referenceMaxRadius > 1e-6 ? targetRadiusMM / referenceMaxRadius : targetRadiusMM;
  cloned.scale.multiplyScalar(scaleFactor);
  cloned.updateMatrixWorld(true);

  const lines = ['# Polyhedra Studio CLI (hedra) — Wavefront OBJ with per-vertex sRGB colors'];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const defaultColor = new THREE.Color('#cbd5e1');

  let vertexOffset = 1;
  let normalOffset = 1;
  let meshIdx = 0;

  cloned.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const geom = child.geometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr || posAttr.count === 0) return;

    const normAttr = geom.getAttribute('normal');
    const idxAttr = geom.getIndex();
    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    const col = (mat?.color ? paintColor(mat).clone() : defaultColor.clone()).convertLinearToSRGB();
    const cr = col.r.toFixed(4);
    const cg = col.g.toFixed(4);
    const cb = col.b.toFixed(4);

    lines.push(`o ${(child.name || `mesh_${meshIdx}`).replace(/\s+/g, '_')}`);
    meshIdx++;

    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(child.matrixWorld);
      lines.push(`v ${v.x.toFixed(6)} ${v.y.toFixed(6)} ${v.z.toFixed(6)} ${cr} ${cg} ${cb}`);
    }

    const hasNormals = Boolean(normAttr && normAttr.count === posAttr.count);
    if (hasNormals) {
      normalMatrix.getNormalMatrix(child.matrixWorld);
      for (let i = 0; i < normAttr.count; i++) {
        n.fromBufferAttribute(normAttr, i).applyMatrix3(normalMatrix).normalize();
        lines.push(`vn ${n.x.toFixed(6)} ${n.y.toFixed(6)} ${n.z.toFixed(6)}`);
      }
    }

    const emitTri = (a, b, c) => {
      const ia = a + vertexOffset;
      const ib = b + vertexOffset;
      const ic = c + vertexOffset;
      if (hasNormals) {
        lines.push(`f ${ia}//${a + normalOffset} ${ib}//${b + normalOffset} ${ic}//${c + normalOffset}`);
      } else {
        lines.push(`f ${ia} ${ib} ${ic}`);
      }
    };

    if (idxAttr) {
      for (let i = 0; i + 2 < idxAttr.count; i += 3) {
        emitTri(idxAttr.getX(i), idxAttr.getX(i + 1), idxAttr.getX(i + 2));
      }
    } else {
      for (let i = 0; i + 2 < posAttr.count; i += 3) {
        emitTri(i, i + 1, i + 2);
      }
    }

    vertexOffset += posAttr.count;
    if (hasNormals) normalOffset += normAttr.count;
  });

  return lines.join('\n') + '\n';
}

// ---------- Help ----------

function printHelp() {
  console.log(`hedra v${PKG.version} — Compilateur & validateur Hedra (.hedra) en Node.js

Usage :
  hedra check <fichier.hedra|-> [options]
  hedra build <fichier.hedra|-> [-o <sortie>] [options]
  hedra fmt   <fichier.hedra|-> [-w | -o <sortie>]
  hedra list  [filtre] [--category <cat>] [--limit <n>]

hedra check donne les faits du maillage STL, comme le studio : volume fermé, pièces, cavités, triangles qui se
croisent. Code de sortie 1 si ce n'est pas un volume fermé d'une seule pièce sans triangles qui se croisent.

Options communes (check / build) :
  --size <mm>          Diamètre englobant en mm (défaut : STL::size ou 80)
  --pose <mode>        Pose physique : free | resting | hanging (défaut : resting si le code a un bloc socle ou
                       table, sinon free)
  --ring               Ajoute un anneau en mode --pose hanging
  --smooth             Active les normales lissées pour GLB/OBJ
  --base <fichier>     Utilise un polyèdre McCooey custom (.txt / .html)
  --seed <valeur>      Surcharge POLYHEDRA::seed pour générer une variante déterministe
  --svg <dossier>      Dossier des motifs svg:<nom> (défaut : svg/ à côté du script)
  --json               Sortie structurée JSON

Options de sortie (build) :
  -o, --output <path>  Fichier de sortie (.stl, .glb, .obj, .blend ou .hedra)
  --out-dir <dir>      Dossier de sortie pour export multi-formats
  --stl                Génère <nom>.stl (Manifold-3D étanche)
  --glb                Génère <nom>.glb (glTF 2.0 + caméra + 2 lumières)
  --obj                Génère <nom>.obj (Wavefront OBJ + couleurs sRGB)
  --blend              Génère <nom>.blend (scène Blender + caméra + 2 lumières + Cycles)
  --hedra              Génère <nom>.hedra (normalisé)
  --render <out.png>   Calcule un rendu PNG via Blender (sur le GPU AMD ou Intel Arc s'il y en a un)
  --render <out.mp4>   Calcule une vidéo de l'animation (ANIM::*, t) : .mp4, .webm ou .gif (Blender et ffmpeg)

Options d'animation :
  --time <t>           Construit le modèle au temps t, de 0 à 1 (défaut : 0), pour un STL, un GLB ou une image
  --frames <n>         Nombre d'images de la vidéo (défaut : ANIM::frames ou 96)
  --fps <n>            Images par seconde (défaut : ANIM::fps ou 24)

Options caméra & rendu Blender :
  --azimuth <deg>      Angle horizontal caméra (défaut : vue 3/4)
  --elevation <deg>    Angle vertical caméra (défaut : 28°)
  --distance <n>       Distance caméra (défaut : 4.1)
  --fov <deg>          Champ de vision vertical (défaut : 42°, plus large pour une image en hauteur)
  --samples <n>        Échantillons Cycles (défaut : 32)
  --width <px>         Largeur du rendu (défaut : 1024, au format de camera(format: …) ; pour une vidéo, FILM::size)
  --height <px>        Hauteur du rendu (défaut : 1024)
  --engine <e>         cycles | eevee (défaut : cycles)
  --device <d>         auto | hip | oneapi | cpu (défaut : auto → AMD HIP, sinon Intel Arc par oneAPI, sinon processeur)
  --theme <t>          dark | light (fond du monde Blender)
  --lighting <l>       studio | night (nuit : lampes baissées, ce qui émet de la lumière éclaire le modèle)
  --blender <path>     Chemin explicite vers blender ou python (bpy)

Options générales :
  -w, --write          Écrase le fichier en place (hedra fmt)
  -h, --help           Affiche cette aide
  -v, --version        Affiche la version`);
}

// ---------- Main CLI ----------

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'v', default: false },
      output: { type: 'string', short: 'o' },
      'out-dir': { type: 'string' },
      size: { type: 'string' },
      pose: { type: 'string' },
      socle: { type: 'boolean', default: false },
      ring: { type: 'boolean', default: false },
      smooth: { type: 'boolean', default: false },
      base: { type: 'string' },
      svg: { type: 'string' },
      seed: { type: 'string' },
      stl: { type: 'boolean', default: false },
      glb: { type: 'boolean', default: false },
      obj: { type: 'boolean', default: false },
      blend: { type: 'boolean', default: false },
      hedra: { type: 'boolean', default: false },
      render: { type: 'string' },
      time: { type: 'string' },
      frames: { type: 'string' },
      fps: { type: 'string' },
      azimuth: { type: 'string' },
      elevation: { type: 'string' },
      distance: { type: 'string' },
      fov: { type: 'string' },
      samples: { type: 'string' },
      width: { type: 'string' },
      height: { type: 'string' },
      engine: { type: 'string', default: 'cycles' },
      device: { type: 'string', default: 'auto' },
      theme: { type: 'string', default: 'dark' },
      lighting: { type: 'string', default: 'studio' },
      blender: { type: 'string' },
      write: { type: 'boolean', short: 'w', default: false },
      json: { type: 'boolean', default: false },
      category: { type: 'string' },
      limit: { type: 'string', default: '25' },
    },
  });

  if (values.version) {
    console.log(PKG.version);
    return;
  }

  const cmd = positionals[0];
  if (values.help || !cmd || cmd === 'help') {
    printHelp();
    return;
  }

  if (cmd === 'list') {
    const q = (positionals[1] || '').toLowerCase();
    const cat = (values.category || '').toLowerCase();
    const limit = Math.max(1, Math.min(792, parseInt(values.limit, 10) || 25));
    const catalog = getCatalog();
    const matches = Object.values(catalog.entries).filter((e) => {
      if (cat && !String(e.category || '').toLowerCase().includes(cat)) return false;
      if (!q) return true;
      return (
        e.id.toLowerCase().includes(q) ||
        String(e.name || '').toLowerCase().includes(q) ||
        String(e.category || '').toLowerCase().includes(q)
      );
    });
    const slice = matches.slice(0, limit);
    if (values.json) {
      console.log(JSON.stringify({ totalMatches: matches.length, returned: slice.length, results: slice }, null, 2));
    } else {
      console.log(`${matches.length} polyèdre(s) trouvé(s) (affichage ${slice.length}) :`);
      for (const e of slice) {
        console.log(`  ${e.id.padEnd(32)} ${e.category} (${e.vertexCount}V / ${e.faceCount}F)`);
      }
    }
    return;
  }

  if (cmd === 'fmt') {
    const fileArg = positionals[1];
    const source = readInputSource(fileArg);
    const program = parseDSL(source);
    const formatted = serializeProgramToDSL(program) + '\n';

    if (values.write) {
      if (!fileArg || fileArg === '-') throw new Error('--write nécessite un chemin de fichier.');
      fs.writeFileSync(fileArg, formatted, 'utf8');
      console.log(`Formaté : ${fileArg}`);
    } else if (values.output) {
      fs.mkdirSync(path.dirname(path.resolve(values.output)), { recursive: true });
      fs.writeFileSync(values.output, formatted, 'utf8');
      console.log(`Formaté : ${values.output}`);
    } else {
      process.stdout.write(formatted);
    }
    return;
  }

  if (cmd === 'check' || cmd === 'build') {
    const fileArg = positionals[1];
    const source = readInputSource(fileArg);
    const t0 = performance.now();
    const program = parseDSL(source);
    if (values.seed !== undefined) {
      const s = values.seed.trim();
      program.seed = /^-?\d+$/.test(s) ? parseInt(s, 10) : s;
    }
    if (values.time !== undefined) {
      const time = Number(values.time);
      if (!Number.isFinite(time) || time < 0 || time > 1) throw new Error(`Temps --time invalide : "${values.time}" (attendu : de 0 à 1)`);
      program.time = time;
    }
    loadProgramMotifs(program, svgSearchDirs(fileArg, values.svg || null));
    const target = morphTargetName(program);
    const poly = withMorphTarget(loadPolyhedron(program.base, values.base || null), target && loadPolyhedron(target));
    const meshData = await resolveCuts(buildPolyhedronMesh(poly, program));

    const diameterMM = values.size ? Number(values.size) : Number(program.stl?.size || 80);
    if (!Number.isFinite(diameterMM) || diameterMM <= 0) {
      throw new Error(`Diamètre --size invalide : "${values.size}"`);
    }

    if (values.socle) throw new Error('--socle n’existe plus : écrire un bloc socle { … } dans le code du modèle');
    const poseMode = values.pose || (hasSupport(program) ? 'resting' : 'free');
    if (!['free', 'resting', 'hanging'].includes(poseMode)) {
      throw new Error(`Pose invalide : "${poseMode}" (attendu : free, resting ou hanging)`);
    }

    const hold = poseMode === 'resting' ? await supportHold(poly, program) : null;
    // the pose of a mesh: that of the model, or of one image of its film
    const poseOf = async (data, at) => {
      if (poseMode === 'free') return null;
      return (poseMode === 'resting' && (await supportPose(data, at, hold))) || computePose(data, at, poseMode);
    };
    const poseData = await poseOf(meshData, program);
    const poseOptions = { withRing: Boolean(values.ring) };
    const smooth = Boolean(values.smooth || program.blender?.smooth || program.smooth);

    if (cmd === 'check') {
      const verdict = await analyzePrintability(meshData, program, { diameterMM, poseData, poseOptions });
      const elapsedMs = Math.round(performance.now() - t0);
      const report = {
        ok: verdict.printable,
        base: program.base,
        dual: Boolean(program.dual),
        diameterMM,
        isManifold: verdict.watertight,
        closed: verdict.closed,
        looseTriangles: verdict.looseTriangles,
        componentCount: verdict.componentCount,
        cavityCount: verdict.cavityCount,
        crossingTriangles: verdict.crossingTriangles,
        idleMaterialSettings: findIdleMaterialSettings(program),
        reason: verdict.reason,
        numTriangles: verdict.numTri,
        volumeMM3: Math.round(verdict.volumeMM3 * 10) / 10,
        volumeCM3: Math.round((verdict.volumeMM3 / 1000) * 100) / 100,
        pose: poseData
          ? {
              mode: poseData.mode,
              supportVerticesCount: poseData.supportVerticesCount,
              stabilityMargin: Math.round((poseData.stabilityMargin || 0) * 10000) / 10000,
            }
          : 'free',
        elapsedMs,
      };
      if (values.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        const line = `${report.base} — ${verdict.reason.replace(/\.$/, '')} · Ø ${diameterMM} mm · pose: ${poseMode} · ${elapsedMs} ms`;
        if (!report.ok) console.error(`✗ ${line}`);
        else console.log(`✓ ${line}`);
        for (const note of report.idleMaterialSettings) console.log(`  ⚠ ${note}`);
      }
      if (!report.ok) process.exitCode = 1;
      return;
    }

    // cmd === 'build'
    const targets = [];
    if (values.output) {
      const ext = path.extname(values.output).toLowerCase().slice(1);
      if (!['stl', 'glb', 'obj', 'blend', 'hedra'].includes(ext)) {
        throw new Error(`Extension de sortie non supportée : ".${ext}" (attendu .stl, .glb, .obj, .blend ou .hedra)`);
      }
      targets.push({ format: ext, outPath: path.resolve(values.output) });
    }

    const outDir = values['out-dir'] ? path.resolve(values['out-dir']) : process.cwd();
    const stem =
      fileArg && fileArg !== '-'
        ? path.basename(fileArg, path.extname(fileArg))
        : program.base;
    const poseSuffix = poseMode === 'resting' ? '_pose' : poseMode === 'hanging' ? '_suspendu' : '';

    for (const fmt of ['stl', 'glb', 'obj', 'blend', 'hedra']) {
      if (values[fmt]) {
        targets.push({ format: fmt, outPath: path.join(outDir, `${stem}${poseSuffix}.${fmt}`) });
      }
    }

    const renderPath = values.render ? path.resolve(values.render) : null;
    const videoOutPath = renderPath && VIDEO_EXTS.includes(path.extname(renderPath).toLowerCase().slice(1)) ? renderPath : null;
    const renderOutPath = videoOutPath ? null : renderPath;
    // a video takes the shape and size of the code (camera(format: …), FILM::size), an image its shape, its smaller
    // side 1024: unless they are given here
    if (videoOutPath && !values.width && !values.height && (program.film.format || program.film.size)) {
      [values.width, values.height] = filmSize(program.film).map(String);
    } else if (renderOutPath && !values.width && !values.height && program.film.format) {
      [values.width, values.height] = filmSize({ format: program.film.format, size: 1024 }).map(String);
    }
    if (targets.length === 0 && !renderPath) {
      throw new Error('Précise une sortie via -o <fichier.stl|.glb|.obj|.blend|.hedra>, --render <out.png|.mp4> ou --stl/--glb/--obj/--blend.');
    }

    let cachedManifold = null;
    let cachedExportGroup = null;
    let cachedGlbBuf = null;
    const poseTargetY =
      poseData && poseMode === 'resting'
        ? (poseData.steadyY ?? poseData.position.y)
        : 0;
    // made with the export group, which target: auto measures
    let cameraState = null;
    const effectiveSamples = values.samples ? Number(values.samples) : (program.blender?.samples ?? 32);
    const written = [];
    let blendTargetPath = null;

    const ensureGlbBuffer = async () => {
      if (!cachedExportGroup) {
        cachedExportGroup = buildExportGroup(meshData, program, { smooth, poseData, poseOptions, theme: values.theme });
      }
      cameraState ??= buildCameraStateFromCLI(values, program, poseTargetY, cachedExportGroup.group, { time: program.time });
      if (!cachedGlbBuf) {
        cachedGlbBuf = await encodeGroupToGLBBuffer(cachedExportGroup.group, {
          diameterMM,
          referenceMaxRadius: cachedExportGroup.referenceMaxRadius,
          cameraState,
          stage: stageFor(studioAtTime(program, program.time), poseData),
        });
      }
      return cachedGlbBuf;
    };

    for (const target of targets) {
      fs.mkdirSync(path.dirname(target.outPath), { recursive: true });
      if (target.format === 'stl') {
        if (!cachedManifold) {
          cachedManifold = await buildWatertightManifold(meshData, program, {
            diameterMM,
            poseData,
            poseOptions,
          });
        }
        const buf = encodeManifoldToSTLBuffer(cachedManifold);
        fs.writeFileSync(target.outPath, buf);
        written.push({
          format: 'stl',
          path: target.outPath,
          bytes: buf.byteLength,
          numTriangles: cachedManifold.numTri,
          isManifold: cachedManifold.isManifold,
          // triangles that are not part of a closed volume, written as they are
          looseTriangles: cachedManifold.looseTriangles,
          note: 'Raw mesh: check it in your slicer, or repair it (MeshLab, Blender), before printing. Manifold-3D does not repair a piece that passes through itself.',
        });
      } else if (target.format === 'glb') {
        const buf = await ensureGlbBuffer();
        fs.writeFileSync(target.outPath, buf);
        written.push({ format: 'glb', path: target.outPath, bytes: buf.byteLength });
      } else if (target.format === 'obj') {
        if (!cachedExportGroup) {
          cachedExportGroup = buildExportGroup(meshData, program, { smooth, poseData, poseOptions, theme: values.theme });
        }
        // an OBJ is for the model and its socle
        const solid = cachedExportGroup.group.clone(true);
        solid.remove(solid.getObjectByName('Table'));
        solid.remove(solid.getObjectByName('StudioBox'));
        const text = encodeGroupToOBJString(solid, {
          diameterMM,
          referenceMaxRadius: cachedExportGroup.referenceMaxRadius,
        });
        fs.writeFileSync(target.outPath, text, 'utf8');
        written.push({ format: 'obj', path: target.outPath, bytes: Buffer.byteLength(text, 'utf8') });
      } else if (target.format === 'blend') {
        blendTargetPath = target.outPath;
      } else if (target.format === 'hedra') {
        const text = serializeProgramToDSL(program) + '\n';
        fs.writeFileSync(target.outPath, text, 'utf8');
        written.push({ format: 'hedra', path: target.outPath, bytes: Buffer.byteLength(text, 'utf8') });
      }
    }

    let blenderReport = null;
    if (blendTargetPath || renderOutPath) {
      const glbBuf = await ensureGlbBuffer();
      const targetRadiusMeters = diameterMM / 2 / 1000;
      const scaleFactor =
        cachedExportGroup.referenceMaxRadius > 1e-6
          ? targetRadiusMeters / cachedExportGroup.referenceMaxRadius
          : targetRadiusMeters;
      blenderReport = await runBlenderExport({
        glbBuffer: glbBuf,
        outBlendPath: blendTargetPath,
        outRenderPath: renderOutPath,
        meta: {
          diameterMM,
          scaleFactor,
          theme: values.theme || 'dark',
          camera: cameraState,
          ...stageFor(studioAtTime(program, program.time), poseData),
        },
        values: { ...values, samples: String(effectiveSamples) },
      });
      if (blendTargetPath && fs.existsSync(blendTargetPath)) {
        written.push({
          format: 'blend',
          path: blendTargetPath,
          bytes: fs.statSync(blendTargetPath).size,
          blenderVersion: blenderReport.blenderVersion,
        });
      }
      if (renderOutPath && fs.existsSync(renderOutPath)) {
        written.push({
          format: 'png',
          path: renderOutPath,
          bytes: fs.statSync(renderOutPath).size,
          backend: blenderReport.backend,
          gpuDevices: blenderReport.gpuDevices,
        });
      }
    }

    if (videoOutPath) {
      const anim = program.anim || {};
      const frames = values.frames !== undefined ? Math.round(Number(values.frames)) : (anim.frames ?? 96);
      const fps = values.fps !== undefined ? Number(values.fps) : (anim.fps ?? 24);
      if (!Number.isFinite(frames) || frames < 1 || frames > 10000) throw new Error(`Nombre d'images --frames invalide : "${values.frames}" (attendu : de 1 à 10000)`);
      if (!Number.isFinite(fps) || fps < 1 || fps > 120) throw new Error(`Cadence --fps invalide : "${values.fps}" (attendu : de 1 à 120)`);
      const moving = modelUsesTime(program);
      const cameraMoves = cameraUsesTime(program);
      const stageMoves = studioUsesTime(program);
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-video-'));
      try {
        // every image keeps the scale and the pose of the first one: the model grows and turns in a studio that stays
        // put, camera and lights included, unless camera(…) or studio(…) moves them
        const frameList = [];
        let first = null;
        for (let i = 0; i < frames; i++) {
          const t = frameTime(i, frames, Boolean(anim.loop));
          if (i === 0 || moving) {
            progress(`Modèle : image ${i + 1}/${moving ? frames : 1}`);
            const data = await resolveCuts(buildPolyhedronMesh(poly, { ...program, time: t }));
            const at = { ...program, time: t };
            const exportGroup = buildExportGroup(data, at, { smooth, poseData: hold ? await poseOf(data, at) : poseData, poseOptions, theme: values.theme });
            if (!first) {
              // what unfolds is framed as the film of the studio is: so as to hold the first image and the last
              const framed = new THREE.Group().add(exportGroup.group.clone());
              if (moving && program.unfold) {
                const end = { ...program, time: 1 };
                const open = await resolveCuts(buildPolyhedronMesh(poly, end));
                framed.add(buildExportGroup(open, end, { smooth, poseData: hold ? await poseOf(open, end) : poseData, poseOptions, theme: values.theme }).group);
              }
              first = {
                referenceMaxRadius: exportGroup.referenceMaxRadius,
                camera: buildCameraStateFromCLI(values, program, poseTargetY, framed),
              };
            }
            const buf = await encodeGroupToGLBBuffer(exportGroup.group, {
              diameterMM,
              referenceMaxRadius: first.referenceMaxRadius,
              cameraState: first.camera,
              stage: studioAtTime(program, 0),
            });
            const glb = path.join(tmpDir, `model_${String(i).padStart(4, '0')}.glb`);
            fs.writeFileSync(glb, buf);
            frameList.push({ glb, t, turn: turnAt(anim.turn, t) });
          } else {
            frameList.push({ glb: frameList[0].glb, t, turn: turnAt(anim.turn, t) });
          }
          if (cameraMoves) {
            frameList[i].camera = buildCameraStateFromCLI(values, program, poseTargetY, null, { time: t, held: first.camera.held });
          }
          if (stageMoves) {
            const { lights, place } = studioAtTime(program, t);
            Object.assign(frameList[i], { lights, place });
          }
        }
        const targetRadiusMeters = diameterMM / 2 / 1000;
        const framesDir = path.join(tmpDir, 'frames');
        const report = await runBlenderExport({
          outBlendPath: null,
          outRenderPath: null,
          meta: {
            diameterMM,
            scaleFactor: first.referenceMaxRadius > 1e-6 ? targetRadiusMeters / first.referenceMaxRadius : targetRadiusMeters,
            theme: values.theme || 'dark',
            camera: first.camera,
            ...stageFor(studioAtTime(program, 0), poseData),
          },
          values: { ...values, samples: String(effectiveSamples) },
          animation: { frames: frameList, framesDir },
          onFrame: (n, total) => progress(`Rendu : image ${n}/${total}`),
        });
        progress('');
        fs.mkdirSync(path.dirname(videoOutPath), { recursive: true });
        encodeVideo(framesDir, fps, videoOutPath);
        written.push({
          format: path.extname(videoOutPath).slice(1).toLowerCase(),
          path: videoOutPath,
          bytes: fs.statSync(videoOutPath).size,
          frames,
          fps,
          seconds: Math.round((frames / fps) * 100) / 100,
          backend: report.backend,
          gpuDevices: report.gpuDevices,
        });
        if (!moving && !cameraMoves && !stageMoves && !anim.turn) {
          console.error('Note : rien ne bouge (ni t dans les paramètres, la caméra ou les lumières, ni ANIM::turn) : la vidéo montre une image fixe.');
        }
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }

    const elapsedMs = Math.round(performance.now() - t0);
    if (values.json) {
      console.log(
        JSON.stringify(
          { ok: true, base: program.base, diameterMM, pose: poseMode, written, blender: blenderReport, elapsedMs },
          null,
          2
        )
      );
    } else {
      for (const w of written) {
        const extra = w.frames
          ? ` · ${w.frames} images, ${w.seconds} s`
          : w.format === 'png' && w.backend
            ? ` · ${w.backend}${w.gpuDevices?.length ? ` (${w.gpuDevices.join(', ')})` : ''}`
            : '';
        console.log(`✓ [${w.format.toUpperCase()}] ${w.path} (${(w.bytes / 1024).toFixed(1)} Ko${extra})`);
      }
      if (written.some((w) => w.format === 'stl')) {
        console.log('Note : le STL est un maillage brut ; vérifiez-le dans votre slicer, ou réparez-le (MeshLab, Blender), avant d’imprimer.');
      }
      console.log(`Terminé en ${elapsedMs} ms.`);
    }
    return;
  }

  throw new Error(`Sous-commande inconnue : "${cmd}". Utilise "hedra --help".`);
}

main().catch((err) => {
  console.error(`Erreur hedra : ${err.message}`);
  process.exit(1);
});
