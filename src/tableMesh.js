/**
 * The table of the code (`table { … }`) as a mesh, the same in the view, the photo and the exports: a wide disc at the
 * foot of the model; in a place (studio { place(…) }), a table of its own thickness, round on a foot, very wide, or with a straight edge behind the model. A wooden one is made of
 * boards, each cut elsewhere in the wood, so that the image does not show that it repeats; its veins are finer than on the model, and run towards the viewer (turned by textureAngle).
 */
import * as THREE from 'three';
import { createThreeMaterial, resolveMaterialProps } from './materials.js';

const BOARD = { width: 0.6, length: 2.6, grain: [0.34, 1] }; // in repeats of the image; size of a repeat across, along
const WIDE_MARBLE = 1.7; // the veins of a slab lie further apart than those of a small object
const RIM_SIDES = 96;

/** Always the same number from 0 to 1 for the same two numbers. */
const draw = (a, b) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** The points [x, z] of a polygon turned by `angle` radians around the middle. */
const turned = (points, angle) => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return points.map(([x, z]) => [cos * x + sin * z, cos * z - sin * x]);
};

/** The outline of a table, [x, z], a convex polygon: a disc, or with `far` a straight edge that far behind the model. */
function outlineOf({ radius, far }) {
  if (far !== undefined) return [[radius, -far], [radius, radius], [-radius, radius], [-radius, -far]];
  // its sides touch the disc
  const reach = radius / Math.cos(Math.PI / RIM_SIDES);
  return Array.from({ length: RIM_SIDES }, (_, i) => {
    const a = (2 * Math.PI * (i + 0.5)) / RIM_SIDES;
    return [reach * Math.cos(a), reach * Math.sin(a)];
  });
}

/** The sides of an outline: { p, q, n: [x, z] facing out, length }. */
const sidesOf = (outline) => outline.map((p, i) => {
  const q = outline[(i + 1) % outline.length];
  const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
  const length = Math.hypot(dx, dz);
  return { p, q, n: [dz / length, -dx / length], length };
});

/** The part of a convex polygon [x, z] inside the outline. */
function cutByOutline(polygon, sides) {
  let out = polygon;
  for (const { p: [px, pz], n: [nx, nz] } of sides) {
    if (!out.length) break;
    const over = out.map(([x, z]) => (x - px) * nx + (z - pz) * nz);
    if (over.every((d) => d <= 0)) continue;
    out = out.flatMap((p, k) => {
      const j = (k + 1) % out.length;
      const inside = over[k] <= 0 ? [p] : [];
      if ((over[k] <= 0) === (over[j] <= 0)) return inside;
      const t = over[k] / (over[k] - over[j]);
      return [...inside, [p[0] + (out[j][0] - p[0]) * t, p[1] + (out[j][1] - p[1]) * t]];
    });
  }
  return out;
}

/** The boards of a table that holds in a disc: [{ polygon, shift: [u, v] }], laid along z, their ends out of step. */
function boards(sides, width, length) {
  const out = [];
  const radius = Math.max(...sides.map(({ p }) => Math.hypot(...p)));
  const half = Math.ceil(radius / width);
  for (let i = -half; i < half; i++) {
    const start = -radius - length * draw(i, 1);
    for (let k = 0; start + k * length < radius; k++) {
      const [x0, x1, z0, z1] = [i * width, (i + 1) * width, start + k * length, start + (k + 1) * length];
      const polygon = cutByOutline([[x0, z0], [x0, z1], [x1, z1], [x1, z0]], sides);
      if (polygon.length > 2) out.push({ polygon, shift: [draw(i, k + 10), draw(i, k + 500)] });
    }
  }
  return out;
}

/** The rim and the underside of a table, after its top. `radius`: that of a disc, whose rim is smooth; 0 for flat sides. */
function addEdge({ position, normal, uv }, sides, { radius, y, thickness, across, along }) {
  let gone = 0;
  const put = ([x, z], down, n, u) => {
    position.push(x, down ? y - thickness : y, z);
    normal.push(...(n ? [n[0], 0, n[1]] : [0, -1, 0]));
    // the veins of a wooden rim run around it
    uv.push(...(n ? [down ? thickness / across : 0, u / along] : [x / across, z / along]));
  };
  const out = (point, n) => (radius ? point.map((x) => x / Math.hypot(...point)) : n);
  sides.forEach(({ p, q, n, length }, i) => {
    const [from, to] = [gone, gone + length];
    for (const [corner, down, u] of [[p, true, from], [p, false, from], [q, false, to], [p, true, from], [q, false, to], [q, true, to]]) put(corner, down, out(corner, n), u);
    gone = to;
    if (i > 0 && i < sides.length - 1) for (const corner of [sides[0].p, p, q]) put(corner, true, null);
  });
}

// The turned foot: [distance from the axis, in radii of the table; depth, as a share of its height]
const FOOT = [[0, 0], [0.3, 0], [0.27, 0.025], [0.13, 0.07], [0.1, 0.16], [0.095, 0.34], [0.115, 0.58], [0.12, 0.68], [0.1, 0.78], [0.12, 0.85],
  [0.24, 0.92], [0.46, 0.962], [0.5, 0.978], [0.5, 1], [0, 1]];
const FOOT_SIDES = 48;

/** The foot of a round table, from inside the top down to the ground: its outline turned around the axis. */
function addFoot({ position, normal, uv }, { radius, top, foot, across, along }) {
  const line = FOOT.map(([r, d]) => [r * radius, top - d * foot]);
  const lie = line.slice(1).map(([r, y], i) => {
    const [dr, dy] = [r - line[i][0], y - line[i][1]];
    const l = Math.hypot(dr, dy);
    return { across: -dy / l, up: dr / l, length: l };
  });
  // sharp where the outline turns by more than some 50 degrees, smooth elsewhere
  const at = (i, k) => {
    const [a, b] = [lie[i], lie[i + (k ? 1 : -1)]];
    if (!b || a.across * b.across + a.up * b.up < 0.65) return a;
    const l = Math.hypot(a.across + b.across, a.up + b.up);
    return { across: (a.across + b.across) / l, up: (a.up + b.up) / l };
  };
  const far = [0];
  for (const { length } of lie) far.push(far.at(-1) + length);
  const put = (i, k, side) => {
    const a = (2 * Math.PI * side) / FOOT_SIDES;
    const [r, y] = line[i + k];
    const n = at(i, k);
    position.push(r * Math.cos(a), y, r * Math.sin(a));
    normal.push(n.across * Math.cos(a), n.up, n.across * Math.sin(a));
    // the veins of a wooden foot go down
    uv.push((a * 0.15 * radius) / across, far[i + k] / along);
  };
  for (let i = 0; i < lie.length; i++) {
    for (let s = 0; s < FOOT_SIDES; s++) {
      if (line[i + 1][0] > 0) for (const [k, side] of [[0, s], [1, s + 1], [1, s]]) put(i, k, side);
      if (line[i][0] > 0) for (const [k, side] of [[0, s], [0, s + 1], [1, s + 1]]) put(i, k, side);
    }
  }
}

/** The mesh of supportPose().table: { color, material, radius, y, thickness, foot, far, turn }: no thickness, only its top. */
export function buildTableMesh({ color, material, radius, y, thickness = 0, foot = 0, far, turn = 0 }, customMaterials = null) {
  const mat = createThreeMaterial(color, material, { customMaterials, flatShading: false });
  const props = resolveMaterialProps(material, customMaterials);
  const size = mat.userData.textureSize || 1;
  const natural = ['marble', 'granite', 'weave', 'twill', 'paper'].some((k) => props[k] > 0);
  const wooden = props.wood > 0 && !natural;
  const [across, along] = wooden ? BOARD.grain.map((k) => k * size) : [1, 1].map(() => size * (props.marble > 0 ? WIDE_MARBLE : 1));
  const angle = ((mat.userData.textureAngle || 0) * Math.PI) / 180;
  const placed = (turn * Math.PI) / 180;
  // the boards are laid along z, the outline turned the other way: the whole is turned afterwards
  const outline = outlineOf({ radius, far });
  const sides = sidesOf(turned(outline, -angle));
  const pieces = wooden
    ? boards(sides, BOARD.width * across, BOARD.length * along)
    : [{ polygon: sides.map(({ p }) => p).reverse(), shift: [0, 0] }];

  const [cos, sin] = [Math.cos(angle + placed), Math.sin(angle + placed)];
  const position = [];
  const normal = [];
  const uv = [];
  for (const { polygon, shift } of pieces) {
    for (let i = 1; i + 1 < polygon.length; i++) {
      for (const [x, z] of [polygon[0], polygon[i], polygon[i + 1]]) {
        position.push(cos * x + sin * z, y, cos * z - sin * x);
        normal.push(0, 1, 0);
        uv.push(-x / across + shift[0], -z / along + shift[1]);
      }
    }
  }
  if (thickness > 0) addEdge({ position, normal, uv }, sidesOf(turned(outline, placed)), { radius: far === undefined ? radius : 0, y, thickness, across, along });
  if (foot > 0) addFoot({ position, normal, uv }, { radius, top: y - thickness / 2, foot: foot - thickness / 2, across, along });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = 'Table';
  return mesh;
}

/** Where the table starts to fade into the background, as a share of its radius; at the rim it is gone. */
export const FADE_START = 0.3;

// How much of the light of the room the model hides from the table right under it
const CONTACT_SHADE = 0.6;

/**
 * In the view, the edge of the table takes the colour of `background`, and the model dims the light of the room around
 * its foot, as the ball `occluder` would (x, y, z, radius). Both are uniforms, { value }, which the view goes on
 * changing. The table stays opaque: glass goes on showing it. `fades` false keeps its edge, that of a table in a place,
 * where `shade` is the share of the light of the place that the model hides (placeShadow.js), taken from all the light or,
 * when a lamp is lit too (shadeAll 0), from that of the place alone. The foot of that table is in the shade of its top:
 * `sun`, the direction of the sun of the place.
 */
export function dressTableForView(mesh, { radius, y, foot, reach = radius }, { background, occluder, shade, shadeAll, sun }, fades = true) {
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.tableBackground = background;
    shader.uniforms.tableOccluder = occluder;
    shader.uniforms.tableRadius = { value: radius };
    if (!fades) Object.assign(shader.uniforms, { tableShade: shade, tableShadeAll: shadeAll, tableSun: sun, tableY: { value: y }, tableFoot: { value: foot || 1 }, tableReach: { value: reach } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOnTable;\nvarying float vTableUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOnTable = position;\nvTableUp = normal.y;');
    if (!fades) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOnTable;\nvarying float vTableUp;\nuniform sampler2D tableShade;\nuniform float tableShadeAll;\nuniform float tableRadius;\nuniform vec3 tableSun;\nuniform float tableY;\nuniform float tableFoot;\nuniform float tableReach;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // the top of the table only, not its rim
        vec3 tableLit = vec3(1.0) - texture2D(tableShade, 0.5 * vOnTable.xz / tableReach + 0.5).rgb * step(max(abs(vOnTable.x), abs(vOnTable.z)), tableReach) * step(0.9, vTableUp) * step(-1e-3 * tableRadius, vOnTable.y - tableY);
        float under = tableY - vOnTable.y;
        if (under > 0.2 * tableRadius) {
          tableLit *= mix(0.25, 0.85, clamp(under / tableFoot, 0.0, 1.0));
          vec2 through = vOnTable.xz + tableSun.xz * under / max(tableSun.y, 1e-3);
          if (length(through) < tableRadius) { reflectedLight.directDiffuse *= 0.0; reflectedLight.directSpecular *= 0.0; }
        }
        reflectedLight.indirectDiffuse *= tableLit;
        reflectedLight.indirectSpecular *= tableLit;
        reflectedLight.directDiffuse *= mix(vec3(1.0), tableLit, tableShadeAll);
        reflectedLight.directSpecular *= mix(vec3(1.0), tableLit, tableShadeAll);
        `);
      return;
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOnTable;\nuniform vec3 tableBackground;\nuniform vec4 tableOccluder;\nuniform float tableRadius;')
      .replace('#include <opaque_fragment>', `
        vec3 toOccluder = tableOccluder.xyz - vOnTable;
        float occluderDistance = max(length(toOccluder), tableOccluder.w);
        outgoingLight *= 1.0 - ${CONTACT_SHADE.toFixed(2)} * tableOccluder.w * tableOccluder.w * max(toOccluder.y, 0.0) / pow(occluderDistance, 3.0);
        #include <opaque_fragment>`)
      .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(tableBackground, 1.0)).rgb,
          smoothstep(${FADE_START.toFixed(2)}, 0.98, length(vOnTable.xz) / tableRadius));`);
  };
  return mesh;
}

/** For the photo, whose image is laid on the background afterwards: a table that becomes transparent at its edge. */
export function fadeToTransparent(mesh) {
  const size = 256;
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let i = 0; i < size * size; i++) {
    const d = Math.hypot((i % size) + 0.5 - size / 2, Math.floor(i / size) + 0.5 - size / 2) / (size / 2);
    data[4 * i + 1] = Math.round(255 * (1 - THREE.MathUtils.smoothstep(d, FADE_START, 0.98)));
  }
  const map = new THREE.DataTexture(data, size, size);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.channel = 1;
  map.needsUpdate = true;
  const p = mesh.geometry.getAttribute('position');
  let radius = 0;
  for (let i = 0; i < p.count; i++) radius = Math.max(radius, Math.hypot(p.getX(i), p.getZ(i)));
  const uv = new Float32Array(2 * p.count);
  for (let i = 0; i < p.count; i++) uv.set([0.5 + p.getX(i) / (2 * radius), 0.5 + p.getZ(i) / (2 * radius)], 2 * i);
  mesh.geometry.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
  mesh.material = mesh.material.clone();
  mesh.material.alphaMap = map;
  mesh.material.transparent = true;
  return mesh;
}
