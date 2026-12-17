/**
 * Procedural 3D decor for the construction game (Three.js):
 * - Kids' room playmats ('puzzle' interlocking pastel foam tiles, 'road' classic winding road mat).
 * - Warm sunlit kids' bedroom equirectangular panorama ('playroom') used as both background and PMREM IBL environment.
 * Zero external network requests — works fully offline and on static hosting.
 */

import * as THREE from 'three';

function makePuzzleTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const cols = ['#fde68a', '#bae6fd', '#bbf7d0', '#fecdd3', '#ddd6fe', '#fed7aa'];
  const n = 6;
  const tile = size / n;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      ctx.fillStyle = cols[(x * 2 + y * 3) % cols.length];
      ctx.fillRect(x * tile, y * tile, tile, tile);
      // Soft foam grain
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x * tile + 4, y * tile + 4, tile - 8, 6);
      ctx.fillStyle = 'rgba(15,23,42,0.06)';
      ctx.fillRect(x * tile, (y + 1) * tile - 4, tile, 4);
      ctx.fillRect((x + 1) * tile - 4, y * tile, 4, tile);
    }
  }

  // Interlocking puzzle tabs along seams
  const r = tile * 0.14;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const col = cols[(x * 2 + y * 3) % cols.length];
      ctx.fillStyle = col;
      // Right tab
      if (x < n - 1 && (x + y) % 2 === 0) {
        ctx.beginPath();
        ctx.arc((x + 1) * tile + r * 0.45, (y + 0.5) * tile, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Bottom tab
      if (y < n - 1 && (x + y) % 2 === 1) {
        ctx.beginPath();
        ctx.arc((x + 0.5) * tile, (y + 1) * tile + r * 0.45, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Subtle seam outline
  ctx.strokeStyle = 'rgba(15,23,42,0.12)';
  ctx.lineWidth = 3;
  for (let i = 1; i < n; i++) {
    ctx.beginPath();
    ctx.moveTo(i * tile, 0);
    ctx.lineTo(i * tile, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * tile);
    ctx.lineTo(size, i * tile);
    ctx.stroke();
  }

  // Outer trim
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, size - 14, size - 14);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeRoadTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Soft grass base
  ctx.fillStyle = '#a7d98c';
  ctx.fillRect(0, 0, size, size);

  // Park patches
  ctx.fillStyle = '#8ec971';
  for (const [cx, cy, rx, ry] of [
    [220, 220, 150, 110],
    [790, 250, 140, 120],
    [260, 790, 170, 120],
    [780, 770, 140, 130],
  ]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Blue pond
  ctx.fillStyle = '#7dd3fc';
  ctx.beginPath();
  ctx.ellipse(780, 250, 88, 62, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 8;
  ctx.stroke();

  // Outer cream sidewalk & rounded road loop + central roundabout
  const drawRoadPath = () => {
    ctx.beginPath();
    ctx.roundRect(140, 140, 744, 744, 180);
  };
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 102;
  drawRoadPath();
  ctx.stroke();

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 78;
  drawRoadPath();
  ctx.stroke();

  // Cross roads
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 88;
  ctx.beginPath();
  ctx.moveTo(140, 512);
  ctx.lineTo(884, 512);
  ctx.moveTo(512, 140);
  ctx.lineTo(512, 884);
  ctx.stroke();

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 66;
  ctx.beginPath();
  ctx.moveTo(140, 512);
  ctx.lineTo(884, 512);
  ctx.moveTo(512, 140);
  ctx.lineTo(512, 884);
  ctx.stroke();

  // Central roundabout
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(512, 512, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8ec971';
  ctx.beginPath();
  ctx.arc(512, 512, 62, 0, Math.PI * 2);
  ctx.fill();

  // Dashed white center lines
  ctx.save();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.setLineDash([22, 18]);
  drawRoadPath();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(512, 512, 90, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Cute tiny houses (top-down rooftops)
  const drawHouse = (x, y, w, h, roof) => {
    ctx.fillStyle = 'rgba(15,23,42,0.16)';
    ctx.fillRect(x + 6, y + 6, w, h);
    ctx.fillStyle = roof;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, y, w, h * 0.5);
  };
  drawHouse(235, 225, 76, 56, '#f87171');
  drawHouse(335, 225, 68, 56, '#fbbf24');
  drawHouse(235, 710, 82, 58, '#60a5fa');
  drawHouse(700, 710, 78, 58, '#c084fc');

  // Tiny trees
  const trees = [
    [195, 260], [320, 310], [415, 235], [640, 220], [835, 345],
    [195, 680], [355, 760], [645, 760], [820, 680], [490, 500], [532, 526],
  ];
  for (const [tx, ty] of trees) {
    ctx.fillStyle = 'rgba(15,23,42,0.15)';
    ctx.beginPath();
    ctx.arc(tx + 4, ty + 4, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(tx, ty, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.arc(tx - 4, ty - 4, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft stitched carpet border
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, size - 18, size - 18);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 16, 128, 128, 122);
  g.addColorStop(0, 'rgba(15,23,42,0.34)');
  g.addColorStop(0.55, 'rgba(15,23,42,0.14)');
  g.addColorStop(1, 'rgba(15,23,42,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export function createPlaymat(style, yLevel = -1.6) {
  const group = new THREE.Group();
  const tex = style === 'road' ? makeRoadTexture() : makePuzzleTexture();
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.0 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(14, 0.12, 14), mat);
  board.position.y = yLevel - 0.06;
  group.add(board);

  // Soft contact shadow directly beneath the toy
  const shadowTex = makeContactShadowTexture();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 3.8),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = yLevel + 0.005;
  group.add(shadow);

  return {
    group,
    dispose() {
      tex.dispose();
      mat.dispose();
      board.geometry.dispose();
      shadowTex.dispose();
      shadow.material.dispose();
      shadow.geometry.dispose();
    },
  };
}

/**
 * Generate a warm sunlit kids' bedroom equirectangular panorama (2:1).
 * Works as both `scene.background` and `PMREMGenerator` environment map.
 */
export function createPlayroomPanorama(renderer) {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Cozy, softly lit kids' room palette (not washed out so bright plastic toys pop)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#d6cfc2');
  bg.addColorStop(0.24, '#c7bfb0');
  bg.addColorStop(0.26, '#7c9eb8');
  bg.addColorStop(0.56, '#b8a586');
  bg.addColorStop(0.58, '#9e9589');
  bg.addColorStop(0.66, '#876d4f');
  bg.addColorStop(1.0, '#5e4630');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Soft warm ceiling lamp
  const lamp = ctx.createRadialGradient(w * 0.5, 42, 6, w * 0.5, 42, 95);
  lamp.addColorStop(0, 'rgba(255,248,225,0.92)');
  lamp.addColorStop(0.35, 'rgba(245,222,165,0.45)');
  lamp.addColorStop(1, 'rgba(245,222,165,0)');
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, w, 150);

  // Soft sunlit window with sky & mullions
  const wx = 170;
  const wy = 152;
  const ww = 165;
  const wh = 128;
  const sky = ctx.createLinearGradient(wx, wy, wx, wy + wh);
  sky.addColorStop(0, '#38bdf8');
  sky.addColorStop(1, '#bae6fd');
  ctx.fillStyle = sky;
  ctx.fillRect(wx, wy, ww, wh);
  const glow = ctx.createRadialGradient(wx + ww / 2, wy + wh / 2, ww * 0.25, wx + ww / 2, wy + wh / 2, ww * 1.0);
  glow.addColorStop(0, 'rgba(255,248,230,0.26)');
  glow.addColorStop(1, 'rgba(255,248,230,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(wx - 100, wy - 80, ww + 200, wh + 160);
  ctx.strokeStyle = '#e7e5e4';
  ctx.lineWidth = 10;
  ctx.strokeRect(wx, wy, ww, wh);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(wx + ww / 2, wy);
  ctx.lineTo(wx + ww / 2, wy + wh);
  ctx.moveTo(wx, wy + wh / 2);
  ctx.lineTo(wx + ww, wy + wh / 2);
  ctx.stroke();

  // Warm wooden wainscoting rail
  ctx.fillStyle = '#d6d3d1';
  ctx.fillRect(0, h * 0.56, w, 8);
  ctx.fillStyle = '#a8a29e';
  ctx.fillRect(0, h * 0.575, w, 4);

  // Soft pastel clouds on the opposite wall
  const drawCloud = (cx, cy, s) => {
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.beginPath();
    ctx.arc(cx, cy, 18 * s, 0, Math.PI * 2);
    ctx.arc(cx - 18 * s, cy + 5 * s, 13 * s, 0, Math.PI * 2);
    ctx.arc(cx + 18 * s, cy + 5 * s, 14 * s, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCloud(560, 195, 1.3);
  drawCloud(720, 175, 1.1);
  drawCloud(880, 200, 1.25);

  // Colorful pastel bunting flags
  const flagCols = ['#fda4af', '#fde047', '#93c5fd', '#86efac', '#c4b5fd'];
  for (let i = 0; i < 16; i++) {
    const fx = 420 + i * 32;
    const fy = 152 + Math.sin((i / 15) * Math.PI) * 16;
    ctx.fillStyle = flagCols[i % flagCols.length];
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + 24, fy);
    ctx.lineTo(fx + 12, fy + 22);
    ctx.closePath();
    ctx.fill();
  }

  // Soft low toy shelf silhouette
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(610, 250, 190, 42);
  const blockCols = ['#fb7185', '#facc15', '#38bdf8', '#4ade80'];
  blockCols.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(628 + i * 42, 260, 28, 24);
  });

  // Subtle wooden floor planks
  ctx.strokeStyle = 'rgba(120,82,48,0.16)';
  ctx.lineWidth = 2;
  for (let y = Math.floor(h * 0.62); y < h; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(c);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;

  let envRT = null;
  let envMap = null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    envRT = pmrem.fromEquirectangular(texture);
    envMap = envRT.texture;
    pmrem.dispose();
  } catch {
    envMap = texture;
  }

  return {
    texture,
    envMap,
    dispose() {
      texture.dispose();
      envRT?.dispose();
    },
  };
}
