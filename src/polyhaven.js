/**
 * A panorama of Poly Haven made into a place: what one sees, and what lights the model, as those of public/backgrounds/
 * (backgrounds.js says what each image is for). The Blender render does the same (scripts/places.py).
 */
import { DataUtils } from 'three';

const LIGHT_WIDTH = 512;
// where the first view of the studio looks behind the model, as a share of the width: the middle of the panorama goes there
const FIRST_VIEW = 0.1374;
// the light on a level surface that leaves a panorama as it is; outside, its strength is brought nearer, not all the
// way: a night stays darker than a day
const USUAL_LIGHT = [0.7, 1.7];
const CORRECTION = 0.6;

const TO_REC2020 = [0.6274, 0.3293, 0.0433, 0.0691, 0.9195, 0.0113, 0.0164, 0.088, 0.8956];
const FROM_REC2020 = [1.6605, -0.5876, -0.0728, -0.1246, 1.1329, -0.0083, -0.0182, -0.1006, 1.1187];
const AGX_INSET = [0.856627153315983, 0.0951212405381588, 0.0482516061458583, 0.137318972929847, 0.761241990602591, 0.101439036467562, 0.11189821299995, 0.0767994186031903, 0.811302368396859];
const AGX_OUTSET = [1.1271005818144368, -0.11060664309660323, -0.016493938717834573, -0.1413297634984383, 1.157823702216272, -0.016493938717834257, -0.14132976349843826, -0.11060664309660294, 1.2519364065950405];
const AGX_LOG2 = [-12.47393, 4.026069];
// the inverse of the AgX curve of Blender at 33 even steps (scripts/export_blend.py)
const AGX_INVERSE_CURVE = [
  0.0147, 0.1857, 0.2803, 0.3432, 0.3894, 0.4259, 0.4557, 0.4808, 0.5025, 0.5219, 0.5396, 0.5552, 0.5703, 0.5839, 0.5974, 0.6102, 0.623,
  0.6363, 0.6496, 0.6638, 0.6782, 0.6939, 0.7101, 0.7274, 0.7463, 0.7666, 0.7886, 0.8131, 0.8406, 0.8719, 0.9079, 0.9497, 1,
];

const product = (a, b) => a.map((_, i) => [0, 1, 2].reduce((s, k) => s + a[3 * Math.floor(i / 3) + k] * b[3 * k + (i % 3)], 0));
const STEPS = 4096;
const table = (f) => Float32Array.from({ length: STEPS + 1 }, (_, i) => f(i / STEPS));

const curve = table((x) => {
  const i = AGX_INVERSE_CURVE.findIndex((v) => v >= x);
  if (i <= 0) return 0;
  const [a, b] = [AGX_INVERSE_CURVE[i - 1], AGX_INVERSE_CURVE[i]];
  return (i - 1 + (x - a) / (b - a)) / (AGX_INVERSE_CURVE.length - 1);
});
const decode = table((x) => x ** 2.2);
const encode = table((x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
const look = (values, x) => values[x <= 0 ? 0 : x >= 1 ? STEPS : Math.round(x * STEPS)];

/** How much brighter a panorama is made, from the light it gives a level surface. */
export function placeGain(light) {
  const [low, high] = USUAL_LIGHT;
  const aim = Math.min(high, Math.max(low, light));
  return (aim / Math.max(light, 1e-3)) ** CORRECTION;
}

/**
 * { data, width, height }, RGBA half floats, its top first, as HDRLoader reads a panorama →
 * { seen: RGBA bytes of the same size, through AgX; light: RGBA half floats of lightWidth × lightHeight }.
 */
export function developPanorama({ data, width, height }) {
  const shift = 8 * Math.round(((0.5 - FIRST_VIEW) * width) / 8);
  const k = width / LIGHT_WIDTH;
  const [lightWidth, lightHeight] = [LIGHT_WIDTH, height / k];
  const sums = new Float64Array(3 * lightWidth * lightHeight);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = 4 * (y * width + ((x + shift) % width));
      const to = 3 * (Math.floor(y / k) * lightWidth + Math.floor(x / k));
      for (let c = 0; c < 3; c++) sums[to + c] += DataUtils.fromHalfFloat(data[from + c]);
    }
  }
  let level = 0;
  for (let y = 0; y < lightHeight / 2; y++) {
    const elevation = (0.5 - (y + 0.5) / lightHeight) * Math.PI;
    const weight = ((Math.PI / lightHeight) ** 2 * Math.cos(elevation) * Math.sin(elevation)) / Math.PI / (k * k);
    for (let x = 0; x < lightWidth; x++) {
      const o = 3 * (y * lightWidth + x);
      level += weight * (0.2126 * sums[o] + 0.7152 * sums[o + 1] + 0.0722 * sums[o + 2]);
    }
  }
  const gain = placeGain(level);
  const light = new Uint16Array(4 * lightWidth * lightHeight);
  for (let i = 0; i < lightWidth * lightHeight; i++) {
    for (let c = 0; c < 3; c++) light[4 * i + c] = DataUtils.toHalfFloat(Math.min(65504, (gain * sums[3 * i + c]) / (k * k)));
    light[4 * i + 3] = DataUtils.toHalfFloat(1);
  }

  const into = product(AGX_INSET, TO_REC2020);
  const [low, high] = AGX_LOG2;
  const seen = new Uint8ClampedArray(4 * width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = 4 * (y * width + ((x + shift) % width));
      const to = 4 * (y * width + x);
      const [r, g, b] = [gain * DataUtils.fromHalfFloat(data[from]), gain * DataUtils.fromHalfFloat(data[from + 1]), gain * DataUtils.fromHalfFloat(data[from + 2])];
      const tone = (i) => look(curve, (Math.log2(Math.max(1e-10, into[i] * r + into[i + 1] * g + into[i + 2] * b)) - low) / (high - low));
      const [p, q, s] = [tone(0), tone(3), tone(6)];
      const out = (i) => look(decode, AGX_OUTSET[i] * p + AGX_OUTSET[i + 1] * q + AGX_OUTSET[i + 2] * s);
      const [u, v, w] = [out(0), out(3), out(6)];
      for (let c = 0; c < 3; c++) seen[to + c] = look(encode, FROM_REC2020[3 * c] * u + FROM_REC2020[3 * c + 1] * v + FROM_REC2020[3 * c + 2] * w);
      seen[to + 3] = 255;
    }
  }
  return { seen, width, height, light, lightWidth, lightHeight };
}
