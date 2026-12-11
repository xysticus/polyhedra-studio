/**
 * Surface textures: polystyrene beads (grain), chipped paint (chips, rust), wood (wood, figure, knots, aged), stone
 * (marble, granite), fabric (weave, twill) and paper (paper).
 * They are real images, made here without a DOM, that a .glb can carry, and that repeat seamlessly.
 */

import * as THREE from 'three';

const PIXELS = 512; // per repeat of the grain, which is one unit of the model wide
const BEADS = 25; // across one unit
const CHIPS = 20; // across one unit
const METAL = [195, 195, 193];
const DARK_WOOD = [0.5, 0.36, 0.25]; // multiplies the colour of the wood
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

/** Fractal noise on size × size pixels that repeats; `cells` across (and `cellsY` down) at the coarsest. */
function noise(size, cells, seed, cellsY = cells, octaves = 9) {
  const out = new Float32Array(size * size);
  let amp = 1;
  for (let n = cells, m = cellsY, s = seed, o = 0; o < octaves && Math.max(n, m) <= size / 2; n *= 2, m *= 2, s++, o++, amp *= 0.65) {
    const gx = new Float32Array(n * m), gy = new Float32Array(n * m);
    for (let i = 0; i < n * m; i++) {
      const a = 2 * Math.PI * hash(i % n, Math.floor(i / n), s);
      gx[i] = Math.cos(a);
      gy[i] = Math.sin(a);
    }
    const corner = (i, j, fx, fy) => {
      const k = (j % m) * n + (i % n);
      return gx[k] * fx + gy[k] * fy;
    };
    for (let y = 0; y < size; y++) {
      const v = (y * m) / size, j = Math.floor(v), fy = v - j, wy = fy * fy * (3 - 2 * fy);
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

/**
 * Wood, its fibres down the image: the rings of the tree, cut lengthwise, are level lines (straight if figure is 0,
 * flames if it is 1), that go round the knots. `dark` from 0 to 1, `depth` of the relief.
 */
function wood(size, figure, knots) {
  const bend = noise(size, 2, 100, 1, 3); // the shape of the flames
  const wave = noise(size, 8, 110, 2, 3);
  const streak = noise(size, 48, 120, 2, 3);
  const pore = noise(size, 300, 130, 14, 1);
  const spots = [];
  for (let k = 0; k < Math.round(knots * 9); k++) {
    spots.push({ x: hash(k, 1, 7), y: (k * 0.382 + 0.2 * hash(k, 2, 7)) % 1, r: 0.016 + 0.03 * hash(k, 3, 7) });
  }
  const RINGS = 22;
  const dark = new Float32Array(size * size), depth = new Float32Array(size * size);
  const near = (d) => d - Math.round(d); // the image repeats
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      let phase = RINGS * (x / size) + (0.5 + 13 * figure) * bend[i] + (0.35 + 0.9 * figure) * wave[i];
      let knot = 0;
      for (const { x: kx, y: ky, r } of spots) {
        const dx = near(x / size - kx) / r, dy = near(y / size - ky) / (r * 1.25);
        const d = dx * dx + dy * dy;
        if (d > 160) continue;
        phase += 5 * Math.sign(dx || 1) * Math.exp(-d / 5) * smoothstep(0, 2, Math.abs(dx)); // the fibres go round it
        const inside = 1 - smoothstep(0.75, 1.15, d + 0.25 * wave[i]);
        if (inside > 0) phase = phase * (1 - inside) + 3.5 * Math.sqrt(d) * inside;
        knot = Math.max(knot, inside, 0.45 * Math.exp(-d / 3));
      }
      const t = phase - Math.floor(phase);
      const ring = t ** 2.2 * (1 - smoothstep(0.88, 1, t)); // slowly darker, then a sharp line
      const p = smoothstep(0.22, 0.45, pore[i]) * (0.35 + 0.65 * ring) * (1 - knot);
      const s = clamp01(0.5 + 0.7 * streak[i]);
      dark[i] = clamp01(0.62 * ring + 0.45 * p + 0.22 * s + 0.75 * knot);
      depth[i] = 0.7 * ring + p;
    }
  }
  return { dark, depth };
}

/** Old wood: splits along the fibres, and woodworm holes, in clusters. 1 in the hollows, 0 elsewhere. */
function wear(size, aged) {
  const out = new Float32Array(size * size);
  const dig = (x, y, r) => {
    for (let j = Math.floor(y - r - 1); j <= y + r + 1; j++) {
      for (let i = Math.floor(x - r - 1); i <= x + r + 1; i++) {
        const at = ((j + size) % size) * size + ((i + size) % size);
        out[at] = Math.max(out[at], clamp01(r + 0.5 - Math.hypot(i - x, j - y)));
      }
    }
  };
  for (let k = 0; k < Math.round(aged * 18); k++) {
    const [x, y, length, width, bend] = [1, 2, 3, 4, 5].map((n) => hash(k, n, 8));
    const long = size * (0.06 + 0.3 * length ** 2), wide = 0.8 + 2.2 * width * aged;
    for (let t = 0; t < long; t++) {
      const sway = 4 * Math.sin((t / size) * 9 + 6 * bend) + 1.5 * Math.sin((t / size) * 60 + 9 * bend);
      dig(x * size + sway, (y * size + t) % size, wide * Math.sin((Math.PI * t) / long) ** 0.6);
    }
  }
  for (let k = 0; k < Math.round(aged * 110); k++) {
    const group = k % 9; // each around one of nine places
    const turn = 2 * Math.PI * hash(k, 1, 9), away = size * 0.16 * hash(k, 2, 9);
    const x = size * hash(group, 3, 9) + away * Math.cos(turn), y = size * hash(group, 4, 9) + away * Math.sin(turn);
    dig((x + size) % size, (y + size) % size, 1.6 + 2 * hash(k, 5, 9));
  }
  return out;
}

/**
 * Marble: veins, thin and winding, in two families that cross, over a cloudy ground. `vein` from 0 to 1, and `cloud`,
 * the slow changes of the ground (about 0).
 */
function marble(size) {
  const warp = noise(size, 2, 200, 2, 4), fine = noise(size, 6, 210, 6, 4), fade = noise(size, 3, 230, 3, 3);
  const cloud = noise(size, 2, 220, 2, 5);
  const vein = new Float32Array(size * size);
  // a thin dark line in a faint halo
  const line = (phase, width) => {
    const d = (phase - Math.round(phase)) / width;
    return Math.exp(-d * d) + 0.3 * Math.exp(-d * d / 16);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, u = x / size, v = y / size;
      // whole numbers of waves across the image, so that it repeats; long veins, slanting, that come and go
      const main = line(2 * u + v + 0.7 * warp[i] + 0.06 * fine[i], 0.02) * smoothstep(-0.25, 0.2, fade[i]);
      const branch = line(u - 2 * v + 0.9 * warp[i] + 0.12 * fine[i], 0.008) * smoothstep(0, 0.35, -fade[i] + 0.15);
      vein[i] = clamp01(main + 0.7 * branch);
    }
  }
  return { vein, cloud };
}

/** Crystals side by side (Voronoi cells): `id` of each, from 0 to 1, and `edge`, the distance to the next one, in cells. */
function crystals(size, cells, seed) {
  const id = new Float32Array(size * size), edge = new Float32Array(size * size);
  const wrap = (k) => ((k % cells) + cells) % cells;
  const px = new Float32Array(9), py = new Float32Array(9), d = new Float32Array(9);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x * cells) / size, v = (y * cells) / size, i = Math.floor(u), j = Math.floor(v);
      let best = 0;
      for (let k = 0; k < 9; k++) {
        const a = i - 1 + (k % 3), b = j - 1 + Math.floor(k / 3);
        px[k] = a + hash(wrap(a), wrap(b), seed) - u;
        py[k] = b + hash(wrap(a), wrap(b), seed + 1) - v;
        d[k] = px[k] ** 2 + py[k] ** 2;
        if (d[k] < d[best]) best = k;
      }
      let e = 9;
      for (let k = 0; k < 9; k++) {
        if (k !== best) e = Math.min(e, (d[k] - d[best]) / (2 * Math.hypot(px[k] - px[best], py[k] - py[best])));
      }
      id[y * size + x] = hash(wrap(i - 1 + (best % 3)), wrap(j - 1 + Math.floor(best / 3)), seed + 2);
      edge[y * size + x] = e;
    }
  }
  return { id, edge };
}

/**
 * Woven threads, `threads` across: plain weave (over one, under one), or twill (over two, under two, the lines going
 * slantwise, as in jeans). `height` of the threads, `weft` 1 where the weft is on top, `shade` darker between them.
 */
function weaving(size, threads, twill) {
  const height = new Float32Array(size * size), weft = new Float32Array(size * size), shade = new Float32Array(size * size);
  const slub = noise(size, threads / 4, 300, 2, 3), slub2 = noise(size, 2, 310, threads / 4, 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const u = (x * threads) / size, v = (y * threads) / size, a = Math.floor(u), b = Math.floor(v);
      const fu = u - a, fv = v - b;
      const overWeft = twill ? (((a + b) % 4) + 4) % 4 < 2 : (a + b) % 2 === 0;
      // a thread is round across, and dips where it goes under the other one
      const across = overWeft ? fv : fu, along = overWeft ? fu : fv;
      const thick = 0.42 + 0.08 * (overWeft ? slub2[i] : slub[i]);
      const r = Math.abs(across - 0.5) / thick;
      const round = r < 1 ? Math.sqrt(1 - r * r) : 0;
      height[i] = round * (0.6 + 0.4 * Math.sin(Math.PI * along));
      weft[i] = overWeft ? 1 : 0;
      shade[i] = 0.72 + 0.28 * round;
    }
  }
  return { height, weft, shade };
}

/** Paper: pulp, and fibres lying every which way. `height` of the fibres, `fleck`, some darker, others lighter. */
function pulp(size, length) {
  const height = new Float32Array(size * size), fleck = new Float32Array(size * size);
  const base = noise(size, 64, 400, 64, 2);
  for (let i = 0; i < height.length; i++) height[i] = 0.25 * base[i];
  const fibres = Math.round(size * size / 90);
  for (let k = 0; k < fibres; k++) {
    const [x0, y0, turn, long, tone] = [1, 2, 3, 4, 5].map((n) => hash(k, n, 41));
    const a = 2 * Math.PI * turn, len = size * length * (0.3 + long), ca = Math.cos(a), sa = Math.sin(a);
    const t = tone < 0.12 ? -1 : tone > 0.94 ? 1 : 0; // a few coloured fibres
    for (let s = 0; s < len; s++) {
      const bend = 0.04 * Math.sin((s / len) * 6 + 9 * long) * s;
      const x = Math.round(x0 * size + ca * s - sa * bend), y = Math.round(y0 * size + sa * s + ca * bend);
      const at = (((y % size) + size) % size) * size + (((x % size) + size) % size);
      height[at] += 0.5;
      if (t) fleck[at] = t;
    }
  }
  return { height, fleck };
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

/** An RGBA image at the size of the fields. */
function fullImage(size, pixel) {
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let i = 0; i < size * size; i++) data.set(pixel(i), 4 * i);
  return [data, size];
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
const woodOf = (tile, figure, knots) => cached(`wood ${tile} ${figure} ${knots}`, () => wood(PIXELS * tile, figure, knots));
const wearOf = (tile, aged) => cached(`wear ${tile} ${aged}`, () => wear(PIXELS * tile, aged));
const noiseOf = (tile, cells, seed) => cached(`noise ${tile} ${cells}`, () => noise(PIXELS * tile, cells * tile, seed));
const chipsOf = (tile, chips) => cached(`chips ${tile} ${chips}`, () => mask(noiseOf(tile, CHIPS, 10), chips));
const rustOf = (tile, rust) => cached(`rust ${tile} ${rust}`, () => mask(noiseOf(tile, CHIPS / 2, 40), rust));

/** The relief, as a glTF normal map (green towards the top of the image). */
function normalMap(tile, grain, chips, plank) {
  return cached(`normal ${tile} ${grain} ${chips} ${plank.key}`, () => {
    const size = PIXELS * tile;
    const groove = plank.wood > 0 ? woodOf(tile, plank.figure, plank.knots).depth : null;
    const hollow = groove && plank.aged > 0 ? wearOf(tile, plank.aged) : null;
    const grooveDepth = 0.08 + 4 * grain; // in pixels
    const bead = grain > 0 && !groove ? beadsOf(tile).height : null;
    const bare = chips > 0 ? chipsOf(tile, chips) : null;
    const beadHeight = (0.25 * PIXELS * grain) / BEADS; // in pixels
    const h = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) h[i] = (bead ? beadHeight * bead[i] : 0) - (groove ? grooveDepth * groove[i] : 0) - (hollow ? 4 * hollow[i] : 0) - (bare ? 1.2 * bare[i] : 0);
    return heightToNormals(h, size);
  });
}

/** A field of heights, in pixels, as a glTF normal map. */
function heightToNormals(h, size) {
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
}

/** With chips, the colours themselves; with the grain alone, a shade that multiplies the colour of the material. */
function colorMap(tile, grain, chips, rust, hex, plank) {
  return cached(`color ${tile} ${grain} ${chips} ${rust} ${plank.key} ${chips > 0 ? hex : ''}`, () => {
    const vein = plank.wood > 0 ? woodOf(tile, plank.figure, plank.knots).dark : null;
    const hollow = vein && plank.aged > 0 ? wearOf(tile, plank.aged) : null;
    const shade = grain > 0 && !vein ? beadsOf(tile).shade : null;
    const bare = chips > 0 ? chipsOf(tile, chips) : null;
    const rusty = bare && rustOf(tile, rust);
    const worn = bare && noiseOf(tile, CHIPS / 4, 70);
    const paint = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return makeTexture(...(vein ? fullImage : halfImage)(PIXELS * tile, (i) => {
      const pit = hollow ? 1 - 0.85 * hollow[i] : 1;
      if (vein && !bare) return DARK_WOOD.map((c) => 255 * pit * (1 - (1 - c) * plank.wood * vein[i]));
      const s = vein ? pit * (1 - 0.6 * plank.wood * vein[i]) : shade ? 1 - (1 - shade[i]) * grain : 1;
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

// ---------- Stone, fabric and paper ----------

const MARBLE_LIGHT_VEIN = [236, 229, 216]; // the white veins of a dark marble
const QUARTZ = [232, 232, 228];
const marbleOf = (tile) => cached(`marble ${tile}`, () => marble(PIXELS * tile));
const crystalsOf = (tile) => cached(`crystals ${tile}`, () => crystals(PIXELS * tile, 60 * tile, 500));
const weavingOf = (tile, twill) => cached(`weaving ${tile} ${twill}`, () => weaving(PIXELS * tile, 48 * tile, twill));
const pulpOf = (tile) => cached(`pulp ${tile}`, () => pulp(PIXELS * tile, 0.035));
const mixRGB = (a, b, t) => a.map((c, k) => c + (b[k] - c) * t);

/**
 * The textures of stone, fabric and paper: their colours are in the image (the veins of a dark marble are lighter than
 * it), a relief where there is one, and the roughness of each crystal of a granite (the quartz shines).
 */
function addNaturalTextures(mat, props) {
  const r = (key, step = 0.05) => round(clamp01(props[key] || 0), step);
  const m = r('marble'), g = r('granite'), w = r('weave'), tw = r('twill'), p = r('paper');
  const hex = `#${mat.color.getHexString()}`, base = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const tile = m > 0 ? 2 : 1; // the veins are wide: further apart
  const size = PIXELS * tile;
  const key = `${tile} ${m} ${g} ${w} ${tw} ${p} ${hex}`;
  const veins = m > 0 ? marbleOf(tile) : null;
  const rock = g > 0 ? crystalsOf(tile) : null;
  const cloth = w > 0 || tw > 0 ? weavingOf(tile, tw > 0) : null;
  const sheet = p > 0 ? pulpOf(tile) : null;
  const light = (0.299 * base[0] + 0.587 * base[1] + 0.114 * base[2]) / 255;
  const veinColor = light > 0.45 ? mixRGB(base.map((c) => c * 0.4), [70, 70, 72], 0.4) : MARBLE_LIGHT_VEIN;
  const thread = Math.max(w, tw);
  mat.map = cached(`natural color ${key}`, () => makeTexture(...fullImage(size, (i) => {
    let c = base;
    if (veins) c = mixRGB(c.map((v) => v * (1 + 0.07 * veins.cloud[i])), veinColor, m * veins.vein[i]);
    if (rock) {
      const id = rock.id[i];
      if (id < 0.25) c = c.map((v) => v * (1 - 0.85 * g)); // black mica and hornblende
      else if (id < 0.5) c = mixRGB(c, QUARTZ, 0.7 * g);
      else c = c.map((v) => v * (0.9 + 0.2 * hash(Math.round(id * 1e6), 0, 3)));
      c = c.map((v) => v * (1 - 0.25 * g * (1 - smoothstep(0, 0.05, rock.edge[i]))));
    }
    if (cloth) {
      if (tw > 0 && cloth.weft[i]) c = mixRGB(c, [240, 238, 232], 0.35 * tw); // the weft of jeans is white
      c = c.map((v) => v * (1 - thread * (1 - cloth.shade[i])));
    }
    if (sheet) {
      if (sheet.fleck[i] < 0) c = c.map((v) => v * (1 - 0.45 * p));
      else if (sheet.fleck[i] > 0) c = mixRGB(c, [250, 248, 240], 0.5 * p);
    }
    return c.map((v) => Math.max(0, Math.min(255, v)));
  }), THREE.SRGBColorSpace));
  mat.userData.paint = hex; // the colour is in the image
  mat.color.set('#ffffff');
  if (rock || cloth || sheet) {
    mat.normalMap = cached(`natural normal ${key}`, () => {
      const h = new Float32Array(size * size);
      for (let i = 0; i < h.length; i++) {
        h[i] = (rock ? -0.8 * g * (1 - smoothstep(0, 0.06, rock.edge[i])) : 0) + (cloth ? 3 * thread * cloth.height[i] : 0) + (sheet ? 1.2 * p * sheet.height[i] : 0);
      }
      return heightToNormals(h, size);
    });
    mat.normalScale.set(1, -1);
  }
  if (rock) {
    const rough = round(props.roughness ?? 0.4, 0.01), metal = round(props.metalness || 0, 0.01);
    mat.metalnessMap = mat.roughnessMap = cached(`natural rough ${key} ${rough} ${metal}`, () => makeTexture(...halfImage(size, (i) => {
      const id = rock.id[i];
      return [255, 255 * rough * (id < 0.5 ? 1 - 0.6 * g : 1), 255 * metal];
    })));
    mat.metalness = mat.roughness = 1;
  }
  mat.userData.textureAngle = props.textureAngle || 0;
  mat.userData.textureSize = tile * (props.textureScale || 1);
}

/** Give a Three.js material the textures that its Hedra properties ask for. */
export function addSurfaceTextures(mat, props) {
  if (['marble', 'granite', 'weave', 'twill', 'paper'].some((k) => props[k] > 0)) {
    addNaturalTextures(mat, props);
    return;
  }
  // rounded, so that rand() does not make an image per face
  const grain = round(clamp01(props.grain || 0), 0.05);
  const chips = round(clamp01(props.chips || 0), 0.02);
  const plank = { wood: round(clamp01(props.wood || 0), 0.05), figure: round(clamp01(props.figure ?? 0.4), 0.05), knots: round(clamp01(props.knots || 0), 0.1), aged: round(clamp01(props.aged || 0), 0.05) };
  plank.key = plank.wood > 0 ? `${plank.wood} ${plank.figure} ${plank.knots} ${plank.aged}` : '';
  if (grain <= 0 && chips <= 0 && plank.wood <= 0) return;
  const rust = round(clamp01(props.rust ?? 0.3), 0.05);
  const tile = chips > 0 || plank.wood > 0 ? 2 : 1; // chips and wood show that they repeat: further apart
  const hex = `#${mat.color.getHexString()}`;
  mat.normalMap = normalMap(tile, grain, chips, plank);
  mat.normalScale.set(1, -1); // glTF normal map, without tangents: as GLTFLoader does
  mat.map = colorMap(tile, grain, chips, rust, hex, plank);
  if (chips > 0) {
    mat.metalnessMap = mat.roughnessMap = roughMetalMap(tile, chips, rust, round(props.roughness, 0.01), round(props.metalness, 0.01));
    mat.metalness = mat.roughness = 1;
    mat.userData.paint = hex; // the colour is in the image
    mat.color.set('#ffffff');
  }
  mat.userData.textureAngle = props.textureAngle || 0;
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
  const angle = ((mat.userData.textureAngle || 0) * Math.PI) / 180, cos = Math.cos(angle), sin = Math.sin(angle);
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
      const a = v.dot(dir.s) / size, b = v.dot(dir.t) / size;
      uv[2 * (i + k)] = cos * a - sin * b + dir.du;
      uv[2 * (i + k) + 1] = -(sin * a + cos * b) + dir.dv; // the image goes down
    });
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geom;
}
