/**
 * Normals of loose triangles ([x, y, z] × 3 per triangle): smooth across the edges that hardly bend, sharp elsewhere.
 * Weighted by the areas, so that a flat plate stays flat up to its rounded edge.
 */
export function softNormals(positions, maxAngle = 32) {
  const count = positions.length / 9;
  const area = new Float64Array(count * 3);
  const groups = new Map();
  const keyOf = (o) => `${Math.round(positions[o] * 1e5)},${Math.round(positions[o + 1] * 1e5)},${Math.round(positions[o + 2] * 1e5)}`;
  for (let t = 0; t < count; t++) {
    const o = t * 9;
    const [ux, uy, uz] = [3, 4, 5].map((k) => positions[o + k] - positions[o + k - 3]);
    const [vx, vy, vz] = [6, 7, 8].map((k) => positions[o + k] - positions[o + k - 6]);
    area.set([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], t * 3);
    for (let c = 0; c < 3; c++) {
      const key = keyOf(o + c * 3);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
  }
  const len = (t) => Math.hypot(area[t * 3], area[t * 3 + 1], area[t * 3 + 2]);
  const limit = Math.cos((maxAngle * Math.PI) / 180);
  const normals = new Float32Array(positions.length);
  for (let t = 0; t < count; t++) {
    const l = len(t) || 1;
    for (let c = 0; c < 3; c++) {
      const sum = [0, 0, 0];
      for (const q of groups.get(keyOf(t * 9 + c * 3))) {
        const d = area[t * 3] * area[q * 3] + area[t * 3 + 1] * area[q * 3 + 1] + area[t * 3 + 2] * area[q * 3 + 2];
        if (d < limit * l * len(q)) continue;
        for (let k = 0; k < 3; k++) sum[k] += area[q * 3 + k];
      }
      const s = Math.hypot(...sum) || 1;
      for (let k = 0; k < 3; k++) normals[t * 9 + c * 3 + k] = sum[k] / s;
    }
  }
  return normals;
}
