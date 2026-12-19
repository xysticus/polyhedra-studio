/**
 * The box of the studio (studio { box(…) }): a cyclorama, the backdrop of photo studios, a floor and a wall joined by a
 * curve, with no edge to be seen, that fades into the background towards its borders. With walls: 3, two side walls
 * join it the same way, their corners rounded. The same mesh for the view, ◉ Photo, the GLB and Blender.
 *
 * Its sizes are in radii of the model. The floor lies under the model: where it rests (under the socle, or under the
 * foot of the table), else a little under it. The wall stands behind the model, facing the camera of the code (its
 * azimuth at t = 0), turned by `turn`.
 *
 * Every vertex carries in uv1.x how far it is towards the border of the box, from 0 to 1: each renderer fades the box
 * from BOX_FADE[0] to BOX_FADE[1] of it (the view into the background colour, the photo and Blender into transparency).
 */
import * as THREE from 'three';
import { createThreeMaterial } from './materials.js';
import { cameraAtTime, USUAL_AZIMUTH } from './cameraFraming.js';

/** The settings of box(…) and their usual values. */
export const BOX_DEFAULTS = { size: 6, height: 3, curve: 1, turn: 0, walls: 1, material: 'matte' };
export const BOX_LIMITS = { size: [2, 40], height: [0.5, 40], curve: [0, 10], turn: [-180, 180] };

/** Where the box starts to fade and where it is gone, as a share of the way to its border. */
export const BOX_FADE = [0.55, 0.98];

/** How far under a model that rests on nothing the floor lies, in radii of the model. */
const FLOAT_GAP = 0.25;

const ARC_STEPS = 10;
const CORNER_STEPS = 10;
const WALL_STEPS = 8;
const FLOOR_STEPS = 32;

/**
 * Where the box stands: { radius, floorY, rise, turn (degrees) }. `pose`: the resting or hanging pose, if any;
 * `extent`: where the model lies ({ centre, radius }), for a model that rests on nothing. `rise`: how much the wall
 * grows, so that it stands `height` above the top of a table on a foot.
 */
export function boxPlacement(program, { pose = null, extent = null } = {}) {
  const box = program?.studio?.box;
  if (!box) return null;
  // a model that changes over time keeps one box: sized on the finished model
  const radius = pose?.steadyRadius || pose?.maxRadius || extent?.radius || 1;
  let floorY;
  let rise = 0;
  if (pose?.mode === 'resting') {
    const foot = pose.table?.foot || 0;
    floorY = (pose.table?.y ?? 0) - foot;
    rise = foot;
  } else {
    const bottom = extent ? extent.centre[1] - extent.radius : -radius;
    floorY = bottom - FLOAT_GAP * radius;
  }
  const camera = cameraAtTime(program.camera ?? {}, 0);
  const azimuth = Array.isArray(camera.position)
    ? (Math.atan2(camera.position[0], camera.position[2]) * 180) / Math.PI
    : camera.azimuth ?? USUAL_AZIMUTH;
  return { radius, floorY, rise, turn: azimuth + (box.turn ?? 0) };
}

/** The lines along which the curve runs, in the frame of the box (the wall towards -z): points [x, z] and outward normals. */
function boundary({ size, curve, walls }) {
  const half = size / 2;
  const back = -half + curve;
  if (walls !== 3) return { path: [[-half, back], [half, back]], corners: [], normals: [[0, -1]] };
  const side = half - curve;
  return {
    path: [[-side, half], [-side, back], [side, back], [side, half]],
    corners: [1, 2],
    normals: [[-1, 0], [0, -1], [1, 0]],
  };
}

/**
 * The geometry of the box, in radii of the model (multiply by `radius`), its floor at y = 0, its wall towards -z:
 * position, normal, uv (for the textures of its material, in radii) and uv1 (x: the way to the border).
 */
export function buildBoxGeometry({ size = 6, height = 3, curve = 1, walls = 1, rise = 0 } = {}) {
  const top = height + rise;
  const c = Math.max(0, Math.min(curve, top, size / 2 - 1e-3));
  const half = size / 2;
  // the way to the border: the front of the floor, the top of the wall and, with one wall, its sides
  const border = (x, y, z) => Math.min(1, Math.max(Math.max(0, z) / half, y / top, walls === 3 ? 0 : Math.abs(x) / half));
  const position = [];
  const uv = [];
  const uv1 = [];
  const index = [];
  const vertex = (x, y, z, u, v) => {
    position.push(x, y, z);
    uv.push(u, v);
    uv1.push(border(x, y, z), 0.5);
    return position.length / 3 - 1;
  };
  /** A grid of vertices, rows by columns, made into triangles facing the inside of the box. */
  const grid = (rows) => {
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let j = 0; j + 1 < rows[i].length; j++) {
        const [a, b, d, e] = [rows[i][j], rows[i][j + 1], rows[i + 1][j], rows[i + 1][j + 1]];
        index.push(a, d, b, b, d, e);
      }
    }
  };

  const { path, normals } = boundary({ size, curve: c, walls });
  // the floor, inside the path
  const xs = walls === 3 ? [path[0][0], path[3][0]] : [-half, half];
  const zs = [path[walls === 3 ? 1 : 0][1], half];
  const floor = [];
  for (let i = 0; i <= FLOOR_STEPS; i++) {
    const z = zs[0] + ((zs[1] - zs[0]) * i) / FLOOR_STEPS;
    const row = [];
    for (let j = 0; j <= FLOOR_STEPS; j++) {
      const x = xs[0] + ((xs[1] - xs[0]) * j) / FLOOR_STEPS;
      row.push(vertex(x, 0, z, x, z));
    }
    floor.push(row);
  }
  grid(floor);

  // the curve and the wall: a profile swept along the path, turning round the corners
  const profile = [];
  for (let k = 0; k <= ARC_STEPS; k++) {
    const a = ((Math.PI / 2) * k) / ARC_STEPS;
    profile.push([c * Math.sin(a), c - c * Math.cos(a), c * a]);
  }
  for (let k = 1; k <= WALL_STEPS; k++) {
    const y = c + ((top - c) * k) / WALL_STEPS;
    profile.push([c, y, (c * Math.PI) / 2 + (y - c)]);
  }
  const stations = []; // { p: [x, z], n: [nx, nz], s: way along }
  let s = 0;
  for (let seg = 0; seg + 1 < path.length; seg++) {
    const [p, q] = [path[seg], path[seg + 1]];
    const n = normals[seg];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const steps = Math.max(2, Math.round(FLOOR_STEPS * (length / size)));
    for (let i = seg === 0 ? 0 : 1; i <= steps; i++) {
      stations.push({ p: [p[0] + ((q[0] - p[0]) * i) / steps, p[1] + ((q[1] - p[1]) * i) / steps], n, s: s + (length * i) / steps });
    }
    s += length;
    if (seg + 2 < path.length) {
      // round the corner at q, from this normal to the next
      const [n0, n1] = [Math.atan2(n[1], n[0]), Math.atan2(normals[seg + 1][1], normals[seg + 1][0])];
      let turn = n1 - n0;
      if (turn > Math.PI) turn -= 2 * Math.PI;
      if (turn < -Math.PI) turn += 2 * Math.PI;
      for (let i = 1; i < CORNER_STEPS; i++) {
        const a = n0 + (turn * i) / CORNER_STEPS;
        stations.push({ p: q, n: [Math.cos(a), Math.sin(a)], s });
      }
    }
  }
  const rows = stations.map(({ p, n, s: along }) => profile.map(([out, y, v]) => vertex(p[0] + n[0] * out, y, p[1] + n[1] * out, along, v)));
  grid(rows);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** The box as a mesh named StudioBox, placed (boxPlacement) and coloured: its colour is that of the background by default. */
export function buildBoxMesh(box, placement, { background = '#0f172a', customMaterials = null } = {}) {
  const geometry = buildBoxGeometry({ ...BOX_DEFAULTS, ...box, rise: placement.rise / placement.radius });
  const material = createThreeMaterial(box.color ?? background, box.material ?? BOX_DEFAULTS.material, { customMaterials, flatShading: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'StudioBox';
  mesh.scale.setScalar(placement.radius);
  mesh.position.y = placement.floorY;
  mesh.rotation.y = (placement.turn * Math.PI) / 180;
  mesh.updateMatrixWorld(true);
  return mesh;
}

/** In the view, the border of the box takes the colour of `background` ({ value }, a uniform the view goes on changing). */
export function fadeBoxIntoBackground(mesh, background) {
  const uv1 = mesh.geometry.getAttribute('uv1');
  mesh.geometry.setAttribute('boxBorder', new THREE.Float32BufferAttribute(Array.from({ length: uv1.count }, (_, i) => uv1.getX(i)), 1));
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.boxBackground = background;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float boxBorder;\nvarying float vBoxBorder;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoxBorder = boxBorder;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBoxBorder;\nuniform vec3 boxBackground;')
      .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(boxBackground, 1.0)).rgb,
          smoothstep(${BOX_FADE[0].toFixed(2)}, ${BOX_FADE[1].toFixed(2)}, vBoxBorder));`);
  };
  mesh.material.customProgramCacheKey = () => 'studio-box';
  return mesh;
}

/** For the photo, laid on the background afterwards: a box that becomes transparent towards its border. */
export function fadeBoxToTransparent(mesh) {
  const size = 256;
  const data = new Uint8Array(size * 4).fill(255);
  for (let i = 0; i < size; i++) data[4 * i + 1] = Math.round(255 * (1 - THREE.MathUtils.smoothstep((i + 0.5) / size, BOX_FADE[0], BOX_FADE[1])));
  const map = new THREE.DataTexture(data, size, 1);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.channel = 1;
  map.needsUpdate = true;
  mesh.material = mesh.material.clone();
  mesh.material.alphaMap = map;
  mesh.material.transparent = true;
  return mesh;
}
