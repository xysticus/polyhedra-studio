/**
 * Surface textures: polystyrene beads (grain), chipped paint (chips, rust).
 * They are real images, made here without a DOM, that a .glb can carry, and that repeat seamlessly.
 */

import * as THREE from 'three';

const PIXELS = 512; // per repeat of the grain, which is one unit of the model wide
const BEADS = 25; // across one unit
const CHIPS = 20; // across one unit
const METAL = [195, 195, 193];
const RUST = [0x6a, 0x3a, 0x1c];

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const round = (x, step) => Math.round(x / step) * step;

/** A number from 0 to 1 for a cell of a grid: always the same. */
function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Fractal noise on size × size pixels that repeats; `cells` across at the coarsest. */
function noise(size, cells, seed) {
  const out = new Float32Array(size * size);
  let amp = 1;
  for (let n = cells, s = seed; n <= size / 3; n *= 2, s++, amp *= 0.65) {
    const gx = new Float32Array(n * n), gy = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) {
      const a = 2 * Math.PI * hash(i % n, Math.floor(i / n), s);
      gx[i] = Math.cos(a);
      gy[i] = Math.sin(a);
    }
    const corner = (i, j, fx, fy) => {
      const k = (j % n) * n + (i % n);
      return gx[k] * fx + gy[k] * fy;
    };
    for (let y = 0; y < size; y++) {
      const v = (y * n) / size, j = Math.floor(v), fy = v - j, wy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) {
        const u = (x * n) / size, i = Math.floor(u), fx = u - i, wx = fx * fx * (3 - 2 * fx);
        const top = corner(i, j, fx, fy) * (1 - wx) + corner(i + 1, j, fx - 1, fy) * wx;
        const low = corner(i, j + 1, fx, fy - 1) * (1 - wx) + corner(i + 1, j + 1, fx - 1, fy - 1) * wx;
        out[y * size + x] += amp * (top * (1 - wy) + low * wy);
      }
    }
  }
  return out;
}

/** 1 over the given share of the surface, 0 elsewhere, with a narrow edge. */
function mask(field, share) {
  if (share <= 0) return new Float32Array(field.length);
  if (share >= 1) return new Float32Array(field.length).fill(1);
  const limit = Float32Array.from(field).sort()[Math.floor((1 - share) * (field.length - 1))];
  return field.map((v) => smoothstep(limit - 0.03, limit + 0.03, v));
}

/** Beads pressed together: the height of each point, and its shade (darker in the joints). */
function beads(size, cells) {
  const height = new Float32Array(size * size), shade = new Float32Array(size * size);
  const wrap = (k) => (k + cells) % cells;
  const px = new Float32Array(9), py = new Float32Array(9), d = new Float32Array(9);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x * cells) / size, v = (y * cells) / size, i = Math.floor(u), j = Math.floor(v);
      let best = 0;
      for (let k = 0; k < 9; k++) {
        const a = i - 1 + (k % 3), b = j - 1 + Math.floor(k / 3);
        px[k] = a + hash(wrap(a), wrap(b), 1) - u;
        py[k] = b + hash(wrap(a), wrap(b), 2) - v;
        d[k] = px[k] ** 2 + py[k] ** 2;
        if (d[k] < d[best]) best = k;
      }
      let edge = 9;
      for (let k = 0; k < 9; k++) {
        if (k !== best) edge = Math.min(edge, (d[k] - d[best]) / (2 * Math.hypot(px[k] - px[best], py[k] - py[best])));
      }
      const id = hash(wrap(i - 1 + (best % 3)), wrap(j - 1 + Math.floor(best / 3)), 3);
      height[y * size + x] = smoothstep(0, 0.35, edge);
      shade[y * size + x] = 0.97 + 0.03 * id - 0.1 * (1 - smoothstep(0.02, 0.08, edge));
    }
  }
  return { height, shade };
}

// ---------- Cache ----------

const cache = new Map();
const CACHE_SIZE = 64;

function cached(key, make) {
  let value = cache.get(key);
  if (value) cache.delete(key); // back to the end: the most recently used
  else value = make();
  cache.set(key, value);
  if (cache.size > CACHE_SIZE) {
    const [oldest, old] = cache.entries().next().value;
    cache.delete(oldest);
    old.dispose?.(); // sent to the graphics card again if a model still shows it
  }
  return value;
}

function makeTexture(data, size, colorSpace = THREE.NoColorSpace) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = colorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** An RGBA image at half the size of the fields: `pixel(index)` gives [r, g, b] for a field point, averaged by four. */
function halfImage(size, pixel) {
  const half = size / 2, data = new Uint8Array(half * half * 4);
  for (let y = 0; y < half; y++) {
    for (let x = 0; x < half; x++) {
      const sum = [0, 0, 0];
      for (let k = 0; k < 4; k++) {
        const p = pixel((2 * y + (k >> 1)) * size + 2 * x + (k & 1));
        for (let c = 0; c < 3; c++) sum[c] += p[c];
      }
      const at = (y * half + x) * 4;
      for (let c = 0; c < 3; c++) data[at + c] = Math.round(sum[c] / 4);
      data[at + 3] = 255;
    }
  }
  return [data, half];
}

const beadsOf = (tile) => cached(`beads ${tile}`, () => beads(PIXELS * tile, BEADS * tile));
const noiseOf = (tile, cells, seed) => cached(`noise ${tile} ${cells}`, () => noise(PIXELS * tile, cells * tile, seed));
const chipsOf = (tile, chips) => cached(`chips ${tile} ${chips}`, () => mask(noiseOf(tile, CHIPS, 10), chips));
const rustOf = (tile, rust) => cached(`rust ${tile} ${rust}`, () => mask(noiseOf(tile, CHIPS / 2, 40), rust));

/** The relief, as a glTF normal map (green towards the top of the image). */
function normalMap(tile, grain, chips) {
  return cached(`normal ${tile} ${grain} ${chips}`, () => {
    const size = PIXELS * tile;
    const bead = grain > 0 ? beadsOf(tile).height : null;
    const bare = chips > 0 ? chipsOf(tile, chips) : null;
    const beadHeight = (0.25 * PIXELS * grain) / BEADS; // in pixels
    const h = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) h[i] = (bead ? beadHeight * bead[i] : 0) - (bare ? 1.2 * bare[i] : 0);
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      const up = ((y + size - 1) % size) * size, down = ((y + 1) % size) * size;
      for (let x = 0; x < size; x++) {
        const dx = (h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)]) / 2;
        const dy = (h[down + x] - h[up + x]) / 2;
        const len = Math.hypot(dx, dy, 1), at = (y * size + x) * 4;
        data[at] = Math.round(127.5 * (1 - dx / len));
        data[at + 1] = Math.round(127.5 * (1 + dy / len));
        data[at + 2] = Math.round(127.5 * (1 + 1 / len));
        data[at + 3] = 255;
      }
    }
    return makeTexture(data, size);
  });
}

/** With chips, the colours themselves; with the grain alone, a shade that multiplies the colour of the material. */
function colorMap(tile, grain, chips, rust, hex) {
  return cached(`color ${tile} ${grain} ${chips} ${rust} ${chips > 0 ? hex : ''}`, () => {
    const shade = grain > 0 ? beadsOf(tile).shade : null;
    const bare = chips > 0 ? chipsOf(tile, chips) : null;
    const rusty = bare && rustOf(tile, rust);
    const worn = bare && noiseOf(tile, CHIPS / 4, 70);
    const paint = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return makeTexture(...halfImage(PIXELS * tile, (i) => {
      const s = shade ? 1 - (1 - shade[i]) * grain : 1;
      if (!bare) return [255 * s, 255 * s, 255 * s];
      const dull = 0.88 + 0.12 * clamp01(0.5 + worn[i]);
      return paint.map((c, k) => s * (c * dull * (1 - bare[i]) + (METAL[k] * (1 - rusty[i]) + RUST[k] * rusty[i]) * bare[i]));
    }), THREE.SRGBColorSpace);
  });
}

/** Green: roughness; blue: metalness (as in glTF). */
function roughMetalMap(tile, chips, rust, roughness, metalness) {
  return cached(`rough ${tile} ${chips} ${rust} ${roughness} ${metalness}`, () => {
    const bare = chipsOf(tile, chips), rusty = rustOf(tile, rust);
    const mix = (i, paint, metal, rusted) => 255 * (paint * (1 - bare[i]) + (metal * (1 - rusty[i]) + rusted * rusty[i]) * bare[i]);
    return makeTexture(...halfImage(PIXELS * tile, (i) => [255, mix(i, roughness, 0.35, 0.9), mix(i, metalness, 1, 0)]));
  });
}

/** Give a Three.js material the textures that its Hedra properties ask for. */
export function addSurfaceTextures(mat, props) {
  // rounded, so that rand() does not make an image per face
  const grain = round(clamp01(props.grain || 0), 0.05);
  const chips = round(clamp01(props.chips || 0), 0.02);
  if (grain <= 0 && chips <= 0) return;
  const rust = round(clamp01(props.rust ?? 0.3), 0.05);
  const tile = chips > 0 ? 2 : 1; // chips show that they repeat: further apart
  const hex = `#${mat.color.getHexString()}`;
  mat.normalMap = normalMap(tile, grain, chips);
  mat.normalScale.set(1, -1); // glTF normal map, without tangents: as GLTFLoader does
  mat.map = colorMap(tile, grain, chips, rust, hex);
  if (chips > 0) {
    mat.metalnessMap = mat.roughnessMap = roughMetalMap(tile, chips, rust, round(props.roughness, 0.01), round(props.metalness, 0.01));
    mat.metalness = mat.roughness = 1;
    mat.userData.paint = hex; // the colour is in the image
    mat.color.set('#ffffff');
  }
  mat.userData.textureSize = tile * (props.textureScale || 1);
}

/** The colour that a material shows, be it in its texture. */
export function paintColor(mat, color = mat.color) {
  return mat.userData?.paint ? new THREE.Color(mat.userData.paint) : color;
}

// ---------- Where the image goes on the triangles ----------

// 26 directions: axes, edges and corners of a cube. A triangle gets the image projected along the nearest one.
const DIRECTIONS = [];
for (let x = -1; x <= 1; x++) {
  for (let y = -1; y <= 1; y++) {
    for (let z = -1; z <= 1; z++) {
      if (!x && !y && !z) continue;
      const n = new THREE.Vector3(x, y, z).normalize();
      const up = Math.abs(n.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      const s = up.cross(n).normalize();
      const t = new THREE.Vector3().crossVectors(n, s);
      const k = DIRECTIONS.length;
      DIRECTIONS.push({ n, s, t, du: hash(k, 0, 5), dv: hash(k, 0, 6) });
    }
  }
}

/** The geometry with the coordinates that the textures of the material need (as it is if there are none). */
export function withSurfaceUVs(geometry, mat) {
  const size = mat.userData?.textureSize;
  if (!size) return geometry;
  const geom = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = geom.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const p = [0, 1, 2].map(() => new THREE.Vector3());
  const e = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i + 2 < pos.count; i += 3) {
    p.forEach((v, k) => v.fromBufferAttribute(pos, i + k));
    n.subVectors(p[1], p[0]).cross(e.subVectors(p[2], p[0])).normalize();
    let dir = DIRECTIONS[0], best = -2;
    for (const d of DIRECTIONS) {
      const dot = d.n.dot(n);
      if (dot > best + 1e-4) { // coplanar triangles choose the same one
        best = dot;
        dir = d;
      }
    }
    p.forEach((v, k) => {
      uv[2 * (i + k)] = v.dot(dir.s) / size + dir.du;
      uv[2 * (i + k) + 1] = -v.dot(dir.t) / size + dir.dv; // the image goes down
    });
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geom;
}
