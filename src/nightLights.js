/**
 * Night preview: the light that emissive materials give out, as a few point lights.
 *
 * In the Blender render at night (--lighting night), what glows lights what is around it. The 3D view cannot trace
 * that light; it puts instead a point light in front of each cluster of glowing surfaces, of the cluster's colour and
 * of a power that grows with its area and its glow. Plain arrays, no three.js: the view and the tests share it.
 */

const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/**
 * `emitters`: [{ p: [x, y, z], n: [x, y, z] (unit or weighted normal), power, color: [r, g, b] (linear) }], the
 * glowing surfaces. Returns at most `maxLights` lights { position, color, power }: the emitters grouped by k-means
 * (the first centres taken where the power is, far from the others), each light set `offset` in front of its
 * surfaces, along their mean normal. The same emitters give the same lights.
 */
export function clusterEmitters(emitters, { maxLights = 12, offset = 0, iterations = 8 } = {}) {
  const items = emitters.filter((e) => e.power > 0);
  if (!items.length) return [];
  const k = Math.min(maxLights, items.length);

  // first centres: the strongest emitter, then each time the one that most power puts far from the chosen ones
  const centres = [items.reduce((a, b) => (b.power > a.power ? b : a)).p];
  const nearest = items.map((e) => dist2(e.p, centres[0]));
  while (centres.length < k) {
    let best = -1;
    let bestScore = 0;
    items.forEach((e, i) => {
      const score = e.power * nearest[i];
      if (score > bestScore) [best, bestScore] = [i, score];
    });
    if (best < 0) break; // the rest lie on the centres already chosen
    centres.push(items[best].p);
    items.forEach((e, i) => {
      nearest[i] = Math.min(nearest[i], dist2(e.p, items[best].p));
    });
  }

  let owner = new Array(items.length).fill(0);
  for (let it = 0; it < iterations; it++) {
    owner = items.map((e) => {
      let best = 0;
      let bestD = Infinity;
      centres.forEach((c, j) => {
        const d = dist2(e.p, c);
        if (d < bestD) [best, bestD] = [j, d];
      });
      return best;
    });
    centres.forEach((c, j) => {
      let w = 0;
      const sum = [0, 0, 0];
      items.forEach((e, i) => {
        if (owner[i] !== j) return;
        w += e.power;
        for (let a = 0; a < 3; a++) sum[a] += e.p[a] * e.power;
      });
      if (w > 0) centres[j] = sum.map((s) => s / w);
    });
  }

  return centres
    .map((centre, j) => {
      let power = 0;
      const n = [0, 0, 0];
      const color = [0, 0, 0];
      items.forEach((e, i) => {
        if (owner[i] !== j) return;
        power += e.power;
        for (let a = 0; a < 3; a++) {
          n[a] += e.n[a] * e.power;
          color[a] += e.color[a] * e.power;
        }
      });
      if (!(power > 0)) return null;
      const len = Math.hypot(...n);
      // surfaces turned every way (the windows all around a tower) have no mean normal: the light stays at their middle
      const out = len > 1e-9 ? n.map((x) => (x / len) * offset) : [0, 0, 0];
      return { position: centre.map((x, a) => x + out[a]), color: color.map((x) => x / power), power };
    })
    .filter(Boolean);
}
