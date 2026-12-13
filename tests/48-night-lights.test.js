import test from 'node:test';
import assert from 'node:assert/strict';
import { clusterEmitters } from '../src/nightLights.js';

const window = (p, n, power = 1, color = [1, 0.6, 0.2]) => ({ p, n, power, color });

test('48.1 night lights: the glowing surfaces grouped in a few lights, in front of them, of their colour', () => {
  // two groups of windows: three on the right facing +x, two on the left facing -x, bluish
  const emitters = [
    window([1, 0, 0], [1, 0, 0]),
    window([1, 0.1, 0], [1, 0, 0]),
    window([1, -0.1, 0], [1, 0, 0]),
    window([-1, 0, 0], [-1, 0, 0], 2, [0.2, 0.6, 1]),
    window([-1, 0.1, 0], [-1, 0, 0], 2, [0.2, 0.6, 1]),
  ];
  const lights = clusterEmitters(emitters, { maxLights: 2, offset: 0.5 });
  assert.equal(lights.length, 2);
  const right = lights.find((l) => l.position[0] > 0);
  const left = lights.find((l) => l.position[0] < 0);
  assert.ok(Math.abs(right.position[0] - 1.5) < 1e-9, 'set in front of its windows, along their normal');
  assert.ok(Math.abs(right.position[1]) < 1e-9);
  assert.equal(right.power, 3);
  assert.equal(left.power, 4);
  assert.deepEqual(left.color, [0.2, 0.6, 1]);
  // the same emitters give the same lights; nothing glowing, no light
  assert.deepEqual(clusterEmitters(emitters, { maxLights: 2, offset: 0.5 }), lights);
  assert.deepEqual(clusterEmitters([window([0, 0, 0], [0, 1, 0], 0)]), []);
});

test('48.2 night lights: never more than asked, and the power all kept', () => {
  const emitters = [];
  for (let i = 0; i < 200; i++) {
    const t = (i / 200) * 2 * Math.PI;
    emitters.push(window([Math.cos(t), Math.sin(t), 0], [Math.cos(t), Math.sin(t), 0], 0.5));
  }
  const lights = clusterEmitters(emitters, { maxLights: 12, offset: 0.1 });
  assert.equal(lights.length, 12);
  assert.ok(Math.abs(lights.reduce((s, l) => s + l.power, 0) - 100) < 1e-9);
  // spread around the ring, each just outside it
  for (const l of lights) assert.ok(Math.abs(Math.hypot(l.position[0], l.position[1]) - 1.1) < 0.05, `${l.position}`);
  // surfaces turned every way have no mean normal: the light stays at their middle
  const tower = clusterEmitters(emitters, { maxLights: 1, offset: 0.1 });
  assert.ok(Math.hypot(...tower[0].position) < 1e-9);
});
