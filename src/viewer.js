/**
 * Three.js interactive studio viewer for polyhedron constructions.
 */

import { programAtTime } from './timeExpr.js';
import { CLASSIC_REFLECTIONS, studioAtTime, VIEW_LAMPS, viewLamps } from './studio.js';
import { boxPlacement, buildBoxMesh, fadeBoxIntoBackground } from './studioBox.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { TrackballControls } from 'three/examples/jsm/controls/TrackballControls.js';
import { createStudioEnvironment, DEFAULT_KEY_POSITION, envIntensityFor } from './studioEnvironment.js';
import { triangulateFaces } from './polyEngine.js';
import { extentOfPoints, framingFromCamera, isRolled } from './cameraFraming.js';
import { buildPoseAccessory } from './poseSolver.js';
import { createThreeMaterial, createVeilMaterial, isStackedGlass, realGlass, resolveMaterialProps } from './materials.js';
import { paintColor, withSurfaceUVs } from './surfaceTextures.js';
import { softNormals } from './softNormals.js';
import { clusterEmitters } from './nightLights.js';
import { fovForAspect } from './filmFormat.js';
import { buildTableMesh, dressTableForView } from './tableMesh.js';
import { panoramaUrl, polyhavenAsset } from './backgrounds.js';
import { castShadows, fitShadow } from './keyShadow.js';
import { FloorShadow, GROUND_RADIUS, groundMesh, lightDirections, sunOf, withoutSun } from './placeShadow.js';

/** The light that a material gives out by itself (neon), after an element was highlighted or dimmed. */
function setGlow(material, glow) {
  if (glow > 0) material.emissive.copy(paintColor(material));
  else material.emissive.set('#000000');
  material.emissiveIntensity = glow || 0;
}

// Night preview, as the Blender render at night (scripts/export_blend.py): the lamps at 4 %, turned to moonlight, the
// sky and the reflections at 8 %; what glows lights the model through a few point lights (nightLights.js)
const NIGHT_LAMPS = 0.04;
const NIGHT_SKY = 0.08;
const MOONLIGHT = new THREE.Color().setRGB(0.55, 0.66, 1.0, THREE.LinearSRGBColorSpace);
const NIGHT_MAX_LIGHTS = 12;
// candela for a glow of 1 over one square unit of the model: against a night render of the night city, its stone
// buildings take the warm light of the windows nearby (a unit of area lit from a unit away: the same at any size)
const NIGHT_LIGHT_GAIN = 0.1;

// The exposure under AgX that gives about the brightness of the Blender render: measured on a swatch of saturated
// faces, the render lies between 1.1 and 1.5
const RENDER_COLORS_EXPOSURE = 1.3;
/** The lamps of the classic studio in the view: an intensity of 1 in studio(…) is these. */
const LAMP_CLASSIC = {
  key: VIEW_LAMPS.key.intensity, keyColor: VIEW_LAMPS.key.color,
  fill: VIEW_LAMPS.fill.intensity, fillColor: VIEW_LAMPS.fill.color,
  rim: VIEW_LAMPS.rim.intensity, rimColor: VIEW_LAMPS.rim.color,
  hemi: VIEW_LAMPS.hemi,
};

/**
 * The two images of a place (backgrounds.js), and its light in two parts, for the view: { seen, light, sun, sky, from }:
 * its sun, the light without it, and where the light of the floor comes from, with and without the sun.
 */
async function loadPlace(id, holder) {
  const asset = polyhavenAsset(id);
  if (asset) return loadPanorama(asset, holder);
  const url = (ext) => new URL(`backgrounds/${id}.${ext}`, document.baseURI).href;
  const [seen, light] = await Promise.all([new THREE.TextureLoader().loadAsync(url('webp')), new HDRLoader().loadAsync(url('hdr'))]);
  seen.colorSpace = THREE.SRGBColorSpace;
  return placeImages(seen, light);
}

function placeImages(seen, light) {
  for (const texture of [seen, light]) texture.mapping = THREE.EquirectangularReflectionMapping;
  const sun = sunOf(light.image);
  const all = lightDirections(light.image);
  return { seen, light, sun, sky: sun ? withoutSun(light) : light, from: { all, sunless: sun ? lightDirections(light.image, { sunless: true }) : all } };
}

/** A place made from a file of Poly Haven, in a worker that holder.stop() ends. */
function developFile(url, holder) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./polyhavenWorker.js', import.meta.url), { type: 'module' });
    const end = (settle, value) => { worker.terminate(); settle(value); };
    holder.stop = () => end(reject, new Error('stopped'));
    worker.onerror = (e) => end(reject, new Error(e.message));
    worker.onmessage = ({ data }) => {
      if (data.error) { end(reject, new Error(data.error)); return; }
      const seen = new THREE.DataTexture(new Uint8Array(data.seen.buffer), data.width, data.height);
      Object.assign(seen, { flipY: true, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
      const light = new THREE.DataTexture(data.light, data.lightWidth, data.lightHeight, THREE.RGBAFormat, THREE.HalfFloatType);
      Object.assign(light, { flipY: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      for (const texture of [seen, light]) texture.needsUpdate = true;
      end(resolve, placeImages(seen, light));
    };
    worker.postMessage({ url });
  });
}

/** A panorama of Poly Haven: the small file first, for the view, then the sharp one, twenty megabytes. */
async function loadPanorama(asset, holder) {
  const quick = await developFile(panoramaUrl(asset, '1k'), holder);
  holder.show(quick);
  // without the sharp one, the first stays
  return developFile(panoramaUrl(asset, '4k'), holder).catch(() => quick);
}

export class PolyViewer {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.backgroundColor = new THREE.Color('#0f172a');
    this.scene.background = this.backgroundColor;

    this.camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.05, 100);
    this.camera.position.set(2.4, 1.9, 2.8);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);
    // whoever draws the view (the page, a film, a picture), its shadow is up to date
    this.scene.onBeforeRender = () => this._updateShadow();
    this.tableLook = { background: { value: this.backgroundColor }, occluder: { value: new THREE.Vector4(0, 1, 0, 0) },
      shade: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, shadeAll: { value: 1 }, sun: { value: new THREE.Vector3(0, 1, 0) } };
    this.groundShade = { value: this.tableLook.shade.value };
    this.tableLook.shade.value.needsUpdate = true;

    // The studio that metals and glass reflect: the same as in the Blender render (studioEnvironment.js)
    // a place around the model instead (studio { place(…) }): the images of those already loaded, the one shown, and the
    // promise that the one asked for is there
    this._places = new Map(); // id → { images, stop, show }
    this._placeShown = null; // its images
    this.place = null;
    this.placeReady = Promise.resolve();
    this.onPlaceError = null;
    this.theme = 'dark';
    // what studio(…) says at the time shown (studio.js); without it, the theme decides the background and the gradient
    this.studio = studioAtTime(null);
    this._envKey = null;
    this.scene.environmentIntensity = this.studio.reflections;
    this._rebuildEnvironment(DEFAULT_KEY_POSITION);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 1.2;
    this.orbitControls = this.controls;
    // Free rotation (setFreeRotation): a trackball, which turns the model every way, rolling included, to bring any
    // detail where one wants it. Made on first use.
    this.trackballControls = null;
    this.freeRotation = false;
    // told when setCameraView turns free rotation on by itself (a leaning camera), so that the toggle follows
    this.onFreeRotationChange = null;

    // Studio 3-point lighting
    const hemi = new THREE.HemisphereLight('#e0f2fe', '#1e293b', 0.85);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#ffffff', 1.6);
    key.position.set(4, 6, 5);
    this.keyLight = key;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight('#93c5fd', 0.65);
    fill.position.set(-5, 2, -3);
    this.fillLight = fill;
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight('#fde68a', 0.55);
    rim.position.set(0, -5, -4);
    this.rimLight = rim;
    this.scene.add(rim);
    // the sun of a place (placeShadow.js): hidden, it costs nothing
    this.sunLight = new THREE.DirectionalLight();
    this.sunLight.visible = false;
    this.scene.add(this.sunLight);
    // the lamps as the studio and the code set them, before the night turns them down
    this.lampBase = { ...LAMP_CLASSIC };
    this.night = false;

    this.poseRoot = new THREE.Group();
    this.poseRoot.name = 'PoseRoot';
    this.scene.add(this.poseRoot);

    this.modelGroup = new THREE.Group();
    this.modelGroup.name = 'PolyhedronModel';
    this.poseRoot.add(this.modelGroup);

    this.accessoryGroup = new THREE.Group();
    this.accessoryGroup.name = 'PoseAccessory';
    this.poseRoot.add(this.accessoryGroup);

    // the light of what glows, at night: beside the model and its accessory, so that no export takes it
    this.nightLightGroup = new THREE.Group();
    this.nightLightGroup.name = 'NightLights';
    this.poseRoot.add(this.nightLightGroup);

    // beside poseRoot: the table stays still while the model turns
    this.tableGroup = new THREE.Group();
    this.tableGroup.name = 'TableGroup';
    this.scene.add(this.tableGroup);

    // the box of the studio (studio { box(…) }), which stays still as the table does
    this.boxGroup = new THREE.Group();
    this.boxGroup.name = 'StudioBoxGroup';
    this.scene.add(this.boxGroup);
    this._boxKey = null;
    this.boxPlace = null;
    this.boxHeld = false; // a film holds the box still (film.js)

    // the ground of a place, under a socle without a table or the foot of one: only its shadow shows
    this.ground = groundMesh(this.groundShade);
    this.scene.add(this.ground);

    this.stageGroup = new THREE.Group();
    this.stageGroup.name = 'PoseStageHelpers';
    this.scene.add(this.stageGroup);

    this.activePose = null;
    this.poseOptions = { withRing: false };
    this.focusRuleKey = null;
    this.showAxes = false;
    this.inspectMode = false;
    this.onMeshHover = null;
    this.onMeshClick = null;
    this._raycaster = new THREE.Raycaster();
    this._pointer = new THREE.Vector2();
    this._hoverTimer = null;
    this._lastHoverKey = null;
    this._isPointerDown = false;
    this._downPos = null;
    this.wireframeOverlay = false;
    this.verticesOverlay = false;
    this.faceMode = 'flat'; // 'flat' | 'smooth' | 'none'
    this.smoothOverride = null; // null = follow program.smooth, boolean = user override

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      this._isPointerDown = true;
      this._downPos = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
      if (e.button !== 0) {
        this._clearMeshHover();
      }
    });
    dom.addEventListener('pointerup', (e) => {
      const start = this._downPos;
      this._downPos = null;
      this._isPointerDown = false;
      if (!start || e.button !== 0) return;
      const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (dist >= 5) return; // Dragged to orbit camera — not a click
      const rect = dom.getBoundingClientRect();
      this._pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this._pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const hit = this._raycastHit();
      this.onMeshClick?.(hit?.ruleKey ?? null, hit?.point ?? null);
    });
    window.addEventListener('pointerup', () => {
      this._isPointerDown = false;
      this._downPos = null;
    });
    dom.addEventListener('pointerleave', () => {
      this._clearMeshHover();
    });
    dom.addEventListener('pointermove', (e) => {
      if (!this.inspectMode) return;
      if (this._isPointerDown || e.buttons !== 0) {
        if (!this._downPos || Math.hypot(e.clientX - this._downPos.x, e.clientY - this._downPos.y) >= 5) {
          this._clearMeshHover();
        }
        return;
      }
      const rect = dom.getBoundingClientRect();
      this._pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this._pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      clearTimeout(this._hoverTimer);
      this._hoverTimer = setTimeout(() => {
        this._pickMeshUnderPointer();
      }, 60);
    });

    this._initAxesGizmo();
    this._animate();
  }

  _initAxesGizmo() {
    this._axesScene = new THREE.Scene();
    this._axesCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 20);

    const makeAxis = (dir, color, label) => {
      const len = 1.05;
      const arrow = new THREE.ArrowHelper(
        dir.clone().normalize(),
        new THREE.Vector3(0, 0, 0),
        len,
        color,
        0.26,
        0.14
      );
      this._axesScene.add(arrow);

      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.font = 'bold 42px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(label, 32, 34);

      const tex = new THREE.CanvasTexture(canvas);
      const spMat = new THREE.SpriteMaterial({ map: tex, depthTest: false });
      const sprite = new THREE.Sprite(spMat);
      sprite.position.copy(dir).normalize().multiplyScalar(len + 0.28);
      sprite.scale.set(0.46, 0.46, 1);
      this._axesScene.add(sprite);
    };

    makeAxis(new THREE.Vector3(1, 0, 0), '#ef4444', 'X');
    makeAxis(new THREE.Vector3(0, 1, 0), '#22c55e', 'Y');
    makeAxis(new THREE.Vector3(0, 0, 1), '#3b82f6', 'Z');

    const originMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 12, 12),
      new THREE.MeshBasicMaterial({ color: '#94a3b8' })
    );
    this._axesScene.add(originMesh);
  }

  /**
   * Soft tones: the AgX tone mapping of the Blender render instead of the studio's ACES Filmic, which saturates
   * and darkens the bright reds and oranges that AgX turns pastel. Three.js picks the change up at the next frame.
   */
  setRenderColors(enabled) {
    this.renderColors = Boolean(enabled);
    this.renderer.toneMapping = this.renderColors ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.renderColors ? RENDER_COLORS_EXPOSURE : this.studio.exposure ?? 1.1;
  }

  /** The gradient of the studio that metals reflect, dark or light: that of studio(…), else that of the theme. */
  get envGradient() {
    return this.studio.gradient ?? this.theme;
  }

  /**
   * Night preview: the lamps, the sky and the reflections turned down as in the Blender render at night, and the
   * light of emissive materials (windows, lamps, neon) given by a few point lights, so that it lights the model.
   */
  setNight(enabled) {
    this.night = Boolean(enabled);
    this._applyNightLamps();
    this._applyEnvironment(this.poseRoot);
    this._applyEnvironment(this.tableGroup);
    this._buildNightLights();
  }

  _applyNightLamps() {
    const lamps = this.night ? NIGHT_LAMPS : 1;
    const sky = this.night ? NIGHT_SKY : 1;
    const { key, keyColor, fill, fillColor, rim, rimColor, hemi } = this.lampBase;
    if (this.keyLight) {
      this.keyLight.intensity = key * lamps;
      if (this.night) this.keyLight.color.copy(MOONLIGHT);
      else this.keyLight.color.set(keyColor);
    }
    if (this.fillLight) {
      this.fillLight.intensity = fill * lamps;
      if (this.night) this.fillLight.color.copy(MOONLIGHT);
      else this.fillLight.color.set(fillColor);
    }
    if (this.rimLight) {
      this.rimLight.intensity = rim * lamps;
      if (this.night) this.rimLight.color.copy(MOONLIGHT);
      else this.rimLight.color.set(rimColor);
    }
    if (this.hemiLight) this.hemiLight.intensity = this.place ? 0 : hemi * sky;
    this.scene.environmentIntensity = (this.place ? this.place.light : this.studio.reflections) * sky;
    const { sun } = this._placeShown ?? {};
    this.sunLight.visible = Boolean(sun);
    if (sun) {
      this.sunLight.color.setRGB(...sun.color, THREE.LinearSRGBColorSpace);
      this.sunLight.intensity = this.place.light * sky;
      this.sunLight.position.copy(sun.direction).multiplyScalar(8.8).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.scene.environmentRotation.y);
    }
    this.scene.backgroundIntensity = (this.place?.light ?? 1) * (this.place ? sky : 1);
  }

  /** The point lights of what glows, in the space of poseRoot (they follow the pose); none by day. */
  _buildNightLights() {
    for (const light of [...this.nightLightGroup.children]) {
      this.nightLightGroup.remove(light);
      light.dispose?.();
    }
    if (!this.night) return;
    this.poseRoot.updateMatrixWorld(true);
    const toPose = new THREE.Matrix4().copy(this.poseRoot.matrixWorld).invert();
    const extent = this.modelExtent();
    if (!extent) return;
    // the glowing triangles, gathered in cells (a tower of windows is thousands of them)
    const cell = Math.max(extent.radius / 12, 1e-6);
    const cells = new Map();
    const m = new THREE.Matrix4();
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const [ab, ac] = [new THREE.Vector3(), new THREE.Vector3()];
    for (const group of [this.modelGroup, this.accessoryGroup]) {
      group.traverse((mesh) => {
        const glow = mesh.userData?.glow;
        if (!mesh.isMesh || !(glow > 0)) return;
        const pos = mesh.geometry?.getAttribute('position');
        if (!pos) return;
        const colour = new THREE.Color(mesh.userData.baseColor ?? mesh.material.color);
        const peak = Math.max(colour.r, colour.g, colour.b);
        if (!(peak > 1e-4)) return;
        m.multiplyMatrices(toPose, mesh.matrixWorld);
        const index = mesh.geometry.getIndex();
        const count = index ? index.count : pos.count;
        const at = (i) => (index ? index.getX(i) : i);
        for (let i = 0; i + 2 < count; i += 3) {
          a.fromBufferAttribute(pos, at(i)).applyMatrix4(m);
          b.fromBufferAttribute(pos, at(i + 1)).applyMatrix4(m);
          c.fromBufferAttribute(pos, at(i + 2)).applyMatrix4(m);
          const n = ab.subVectors(b, a).cross(ac.subVectors(c, a));
          const area = n.length() / 2;
          if (!(area > 0)) continue;
          const power = area * glow * peak;
          const p = [(a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3];
          const key = p.map((x) => Math.floor(x / cell)).join(',');
          let e = cells.get(key);
          if (!e) cells.set(key, (e = { p: [0, 0, 0], n: [0, 0, 0], power: 0, color: [0, 0, 0] }));
          e.power += power;
          for (let k = 0; k < 3; k++) e.p[k] += p[k] * power;
          // the normal weighted by the area already (half the cross product), then by the glow
          e.n[0] += (n.x / 2) * glow * peak;
          e.n[1] += (n.y / 2) * glow * peak;
          e.n[2] += (n.z / 2) * glow * peak;
          e.color[0] += (colour.r / peak) * power;
          e.color[1] += (colour.g / peak) * power;
          e.color[2] += (colour.b / peak) * power;
        }
      });
    }
    const emitters = [...cells.values()].map((e) => ({
      p: e.p.map((x) => x / e.power),
      n: e.n,
      power: e.power,
      color: e.color.map((x) => x / e.power),
    }));
    for (const l of clusterEmitters(emitters, { maxLights: NIGHT_MAX_LIGHTS, offset: extent.radius * 0.06 })) {
      const light = new THREE.PointLight(0xffffff, NIGHT_LIGHT_GAIN * l.power, 0, 2);
      light.color.setRGB(...l.color, THREE.LinearSRGBColorSpace);
      light.position.set(...l.position);
      this.nightLightGroup.add(light);
    }
  }

  setAxesVisible(enabled) {
    this.showAxes = Boolean(enabled);
  }

  setTheme(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    this._applyBackdrop();
    this._syncRenderOverlays();
  }

  /** The colour behind the model and the gradient that metals reflect: those of studio(…), else those of the theme. */
  _applyBackdrop() {
    const colour = this.studio.background ?? (this.theme === 'light' ? '#e6edf6' : '#0f172a');
    if (`#${this.backgroundColor.getHexString()}` !== colour.toLowerCase()) {
      this.backgroundColor = new THREE.Color(colour);
      if (!this.place) this.scene.background = this.backgroundColor;
      this.tableLook.background.value = this.backgroundColor;
    }
    this._updateBox?.();
    if (this.keyLight) this._rebuildEnvironment(this.keyLight.position.toArray());
  }

  /**
   * Bakes the studio again when the theme or the key light changes: its softbox follows the lamp, as in Blender. It is
   * a long work for a computer without a graphics card: one bake at a time, or those of a lamp that moves would pile
   * up. The last position asked for waits (_animate), but never for a picture (settleEnvironment).
   */
  _rebuildEnvironment(keyPosition) {
    this._envWanted = { theme: this.envGradient, keyPosition, box: this._bakedBox() };
    if (!this._envBaking || this.renderPaused) this.settleEnvironment();
  }

  /** Bakes now the studio that waits, if any. */
  settleEnvironment() {
    if (!this._envWanted) return;
    const { theme, keyPosition, box } = this._envWanted;
    this._envWanted = null;
    const key = `${theme} ${keyPosition.map((v) => v.toFixed(3)).join(' ')} ${JSON.stringify(box)}`;
    if (key === this._envKey) return;
    this._envKey = key;
    const old = this.envTexture;
    this.envTexture = createStudioEnvironment(this.renderer, { theme, keyPosition, box });
    if (!this.place) this.scene.environment = this.envTexture;
    this._applyEnvironment(this.poseRoot);
    this._applyEnvironment(this.tableGroup);
    old?.dispose();
    const gl = this.renderer.getContext();
    if (this._envBaking) gl.deleteSync(this._envBaking);
    this._envBaking = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  /** Once the last bake is done, the one that waits. */
  _continueEnvironment() {
    if (!this._envBaking) return;
    const gl = this.renderer.getContext();
    if (!gl.isContextLost() && gl.getSyncParameter(this._envBaking, gl.SYNC_STATUS) !== gl.SIGNALED) return;
    gl.deleteSync(this._envBaking);
    this._envBaking = null;
    this.settleEnvironment();
  }

  /**
   * Gives each Hedra material its own share of the studio. three.js applies scene.environmentIntensity to any
   * material without an envMap of its own, so metals get the map explicitly, to reflect more of it. A place lights
   * them all alike, as it would for real.
   */
  _applyEnvironment(root) {
    if (!root || !this.envTexture) return;
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        if (!mat?.isMeshStandardMaterial || mat.userData.metal === undefined) continue;
        mat.envMap = this.place ? null : this.envTexture;
        mat.envMapIntensity = envIntensityFor(mat.userData.metal) * ((this.studio?.reflections ?? CLASSIC_REFLECTIONS) / CLASSIC_REFLECTIONS) * (this.night ? NIGHT_SKY : 1);
      }
    });
  }

  setInspectMode(enabled) {
    this.inspectMode = Boolean(enabled);
    if (!this.inspectMode) {
      this._clearMeshHover();
    }
  }

  _clearMeshHover() {
    clearTimeout(this._hoverTimer);
    this._hoverTimer = null;
    if (this._lastHoverKey !== null) {
      this._lastHoverKey = null;
      this.onMeshHover?.(null);
    }
  }

  _raycastRuleKey() {
    return this._raycastHit()?.ruleKey ?? null;
  }

  /** What is under the pointer: { ruleKey, point }, the point in the coordinates of the model; or null. */
  _raycastHit() {
    const targets = [];
    for (const group of [this.modelGroup, this.accessoryGroup, this.tableGroup]) {
      group.traverse((obj) => {
        if (obj.isMesh && !obj.userData?.isWireOverlay && !obj.userData?.isVertexOverlay && obj.userData?.ruleKey) targets.push(obj);
      });
    }
    if (targets.length === 0) return null;
    this._raycaster.setFromCamera(this._pointer, this.camera);
    const hits = this._raycaster.intersectObjects(targets, false);
    if (!hits.length) return null;
    const { object, point } = hits[0];
    const local = object.worldToLocal(point.clone());
    return { ruleKey: object.userData.ruleKey, point: [local.x, local.y, local.z] };
  }

  _pickMeshUnderPointer() {
    if (!this.inspectMode || !this.onMeshHover) return;
    const hitKey = this._raycastRuleKey();
    if (hitKey !== this._lastHoverKey) {
      this._lastHoverKey = hitKey;
      this.onMeshHover(hitKey);
    }
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this._placeFilmFrame();
    if (this.trackballControls) this.trackballControls.handleResize();
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    // a film is being rendered (film.js): it draws the view itself, at its own size
    if (this.renderPaused) return;
    this._continueEnvironment();
    this.controls.update();

    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    // here rather than on an event, a resized canvas being blank until it is drawn again
    const canvas = this.renderer.domElement;
    if (canvas.clientWidth !== w || canvas.clientHeight !== h) this.resize();
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.render(this.scene, this.camera);

    if (this.showAxes && this._axesScene && this._axesCamera && w > 140 && h > 140) {
      const size = 124;
      const padX = 10;
      const padY = 38;
      const dir = new THREE.Vector3()
        .subVectors(this.camera.position, this.controls.target)
        .normalize();
      this._axesCamera.position.copy(dir).multiplyScalar(4.35);
      this._axesCamera.up.copy(this.camera.up);
      this._axesCamera.lookAt(0, 0, 0);

      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.setScissorTest(true);
      this.renderer.setViewport(padX, padY, size, size);
      this.renderer.setScissor(padX, padY, size, size);
      this.renderer.render(this._axesScene, this._axesCamera);
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.autoClear = true;
    }
  }

  setAutoRotate(enabled) {
    this.orbitControls.autoRotate = enabled;
  }

  /**
   * Free rotation: the mouse turns the model every way, the camera rolling with it, instead of keeping the model's
   * vertical (+Y) upright on the screen. Only in the free pose: setPose turns it off. Leaving it puts the vertical
   * back upright, the camera keeping its place.
   */
  setFreeRotation(enabled) {
    const on = Boolean(enabled);
    if (on === this.freeRotation) return;
    const target = this.controls.target.clone();
    if (on) {
      if (!this.trackballControls) {
        const tb = new TrackballControls(this.camera, this.renderer.domElement);
        tb.rotateSpeed = 3.0;
        tb.zoomSpeed = 1.2;
        tb.panSpeed = 0.8;
        tb.dynamicDampingFactor = 0.15;
        this.trackballControls = tb;
      }
      this.orbitControls.enabled = false;
      this.trackballControls.enabled = true;
      this.trackballControls.target.copy(target);
      this.trackballControls.handleResize();
      this.controls = this.trackballControls;
    } else {
      this.trackballControls.enabled = false;
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(target);
      this.orbitControls.target.copy(target);
      this.orbitControls.enabled = true;
      this.controls = this.orbitControls;
    }
    this.freeRotation = on;
    this.controls.update();
  }

  setWireframe(enabled) {
    this.wireframeOverlay = Boolean(enabled);
    this._syncRenderOverlays();
  }

  setVerticesVisible(enabled) {
    this.verticesOverlay = Boolean(enabled);
    this._syncRenderOverlays();
  }

  setFocusRule(ruleKey) {
    const next = ruleKey || null;
    if (this.focusRuleKey === next) return;
    this.focusRuleKey = next;
    this._syncRenderOverlays();
  }

  /**
   * Set face rendering mode: 'flat' | 'smooth' | 'none'.
   * Returns true if geometry needs to be rebuilt (flat <-> smooth transition).
   */
  setFaceMode(mode) {
    const prevSmooth = this.smoothOverride;
    this.faceMode = mode;
    if (mode === 'smooth') {
      this.smoothOverride = true;
    } else if (mode === 'flat') {
      this.smoothOverride = false;
    }
    const needsRebuild =
      (mode === 'smooth' && prevSmooth !== true) ||
      (mode === 'flat' && prevSmooth !== false);
    if (!needsRebuild) {
      this._syncRenderOverlays();
    }
    return needsRebuild;
  }

  _syncRenderOverlays() {
    const showFaces = this.faceMode !== 'none';
    const rawFocus = this.focusRuleKey;

    // Never dim the scene if the focused rule has no visible meshes (e.g. just hidden via eye button)
    let hasFocusMatch = false;
    if (rawFocus) {
      this.poseRoot.traverse((obj) => {
        if (obj.isMesh && !obj.userData?.isWireOverlay && !obj.userData?.isVertexOverlay && obj.userData?.ruleKey === rawFocus) {
          hasFocusMatch = true;
        }
      });
    }
    const focus = hasFocusMatch ? rawFocus : null;

    const isLight = this.theme === 'light';
    const wireColor = showFaces ? '#0f172a' : isLight ? '#1e3a8a' : '#93c5fd';
    const wireOpacity = showFaces ? 0.3 : 0.78;

    this.poseRoot.traverse((obj) => {
      const rk = obj.userData?.ruleKey || null;
      const isFocused = Boolean(focus && rk === focus);
      const isDimmed = Boolean(focus && rk !== focus);

      if (obj.userData?.isWireOverlay) {
        if (focus) {
          // Only show wireframe on dimmed parts if user enabled wireframe (very faint),
          // and on focused part keep it crisp without smothering the solid faces.
          if (isFocused) {
            obj.visible = !showFaces || this.wireframeOverlay;
            if (obj.material) {
              obj.material.color.set(showFaces ? '#0f172a' : '#38bdf8');
              obj.material.opacity = showFaces ? 0.32 : 0.95;
            }
          } else {
            obj.visible = !showFaces || this.wireframeOverlay;
            if (obj.material) {
              obj.material.color.set('#475569');
              obj.material.opacity = 0.1;
            }
          }
        } else {
          obj.visible = this.wireframeOverlay;
          if (obj.material) {
            obj.material.color.set(wireColor);
            obj.material.opacity = wireOpacity;
          }
        }
      } else if (obj.userData?.isVertexOverlay) {
        obj.visible = this.verticesOverlay && !isDimmed;
      } else if (obj.isMesh && obj.material && obj.userData?.baseColor) {
        obj.visible = showFaces;
        const mat = obj.material;
        if (isDimmed) {
          obj.renderOrder = 0;
          mat.color.set('#475569');
          mat.emissive.set('#000000');
          mat.emissiveIntensity = 0;
          mat.transparent = true;
          mat.opacity = 0.08;
          mat.depthWrite = false;
          mat.needsUpdate = true;
        } else if (isFocused) {
          obj.renderOrder = 2;
          mat.color.copy(obj.userData.baseColor);
          mat.emissive.copy(paintColor(mat, obj.userData.baseColor));
          mat.emissiveIntensity = 0.35;
          mat.transparent = false;
          mat.opacity = 1;
          mat.depthWrite = true;
          mat.needsUpdate = true;
        } else {
          obj.renderOrder = 0;
          mat.color.copy(obj.userData.baseColor);
          setGlow(mat, obj.userData.glow);
          const veil = Boolean(realGlass(mat));
          mat.transparent = veil;
          mat.opacity = 1;
          mat.depthWrite = !veil;
          mat.needsUpdate = true;
        }
      } else if (obj.isMesh) {
        obj.visible = showFaces;
      }
    });
  }

  _addMeshOverlays(parent, geom, ruleKey = null) {
    const showFaces = this.faceMode !== 'none';
    const wireMat = new THREE.MeshBasicMaterial({
      color: showFaces ? '#0f172a' : '#93c5fd',
      wireframe: true,
      transparent: true,
      opacity: showFaces ? 0.3 : 0.78,
    });
    const wireMesh = new THREE.Mesh(geom, wireMat);
    wireMesh.userData.isWireOverlay = true;
    wireMesh.userData.ruleKey = ruleKey;
    wireMesh.visible = this.wireframeOverlay;
    parent.add(wireMesh);

    const ptsMat = new THREE.PointsMaterial({
      color: '#fbbf24',
      size: 4,
      sizeAttenuation: false,
    });
    const pts = new THREE.Points(geom, ptsMat);
    pts.userData.isVertexOverlay = true;
    pts.userData.ruleKey = ruleKey;
    pts.visible = this.verticesOverlay;
    parent.add(pts);
  }

  _disposeGroupChildren(group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
  }

  /**
   * Places the model in a pose, with its socle, its table or its hanging ring, without touching the camera; null gives
   * it back its place at the origin. A pose that rests comes from supportPose() (support.js).
   */
  placeModel(poseData, options = null) {
    this.activePose = poseData || null;
    this._shadowStale = true;
    this.poseOptions = { withRing: Boolean(options?.withRing) };
    for (const group of [this.accessoryGroup, this.tableGroup, this.stageGroup]) this._disposeGroupChildren(group);

    if (!poseData) {
      this.modelGroup.position.set(0, 0, 0);
      this.modelGroup.quaternion.identity();
    } else {
      this.modelGroup.quaternion.copy(poseData.quaternion);
      this.modelGroup.position.copy(poseData.position);
      if (poseData.socle) this._addMeshes(this.accessoryGroup, poseData.socle, { materials: this._customMaterials });
      if (poseData.table) this.tableGroup.add(this._tableMesh(poseData.table));
      if (poseData.mode === 'hanging') this._addHanging(poseData);
      this._applyEnvironment(this.accessoryGroup);
      this._applyEnvironment(this.tableGroup);
      if (this.focusRuleKey) this._syncRenderOverlays();
    }
    this._updateBox?.();
    if (this.night) this._buildNightLights();
  }

  /** What the studio bakes of the box, for metals to reflect it: in radii of the model; null without a box. */
  _bakedBox() {
    const { box } = this.studio;
    const place = this.boxPlace;
    if (!box || !place) return null;
    return { ...box, color: box.color ?? `#${this.backgroundColor.getHexString()}`, floorY: place.floorY / place.radius, rise: place.rise / place.radius, turn: place.turn };
  }

  /** Builds the box of the studio again when it, the pose or the place of the model changed; takes it away without one. */
  _updateBox() {
    const box = this.place ? null : this.studio?.box;
    if (!box && !this._boxKey) return;
    // a film holds the box where the finished model put it: it must not move from one image to the next
    if (this.boxHeld && box && this._boxKey) return;
    const resting = this.activePose?.mode === 'resting';
    const placement = box ? boxPlacement({ studio: { box }, camera: this._stageProgram?.camera }, { pose: this.activePose, extent: resting ? null : this.modelExtent() }) : null;
    const background = `#${this.backgroundColor.getHexString()}`;
    const key = placement ? JSON.stringify([box, placement, background, this._customMaterials ? Object.keys(this._customMaterials) : null]) : null;
    if (key === this._boxKey) return;
    this._boxKey = key;
    this.boxPlace = placement;
    this._disposeGroupChildren(this.boxGroup);
    this._shadowStale = true;
    if (placement) {
      const mesh = fadeBoxIntoBackground(buildBoxMesh(box, placement, { background, customMaterials: this._customMaterials }), this.tableLook.background);
      mesh.receiveShadow = true;
      this.boxGroup.add(mesh);
      this._applyEnvironment(this.boxGroup);
    }
    if (this.keyLight) this._rebuildEnvironment(this.keyLight.position.toArray());
  }

  _tableMesh(table) {
    const mesh = dressTableForView(buildTableMesh(table, this._customMaterials), table, this.tableLook, !table.thickness);
    mesh.receiveShadow = true;
    mesh.userData.ruleKey = 'table';
    return mesh;
  }

  /** In a place, the shadow on the table, and on the ground around its foot or around a socle, from all the light of the place. */
  _updateFloorShadow() {
    const { table } = this.activePose ?? {};
    const resting = Boolean(this.place && this._shadowExtent);
    this.ground.visible = resting && (!table || table.foot > 0);
    if (!resting) return;
    // a lamp that the code lights (studio { light(…) }) throws its own shadow, and so does the sun then
    const lamps = this.keyLight.intensity > 0;
    const sunless = Boolean(table && lamps);
    for (const mesh of this.tableGroup.children) mesh.receiveShadow = lamps;
    const turn = this.scene.environmentRotation.y;
    const key = [this._placeShown.seen.uuid, turn, this.poseRoot.rotation.y, sunless].join();
    if (key === this._floorShadowKey) return;
    this._floorShadowKey = key;
    this.tableLook.shadeAll.value = sunless ? 0 : 1;
    const meshes = [];
    for (const group of [this.modelGroup, this.accessoryGroup]) {
      group.updateWorldMatrix(true, true);
      group.traverseVisible((obj) => {
        if (obj.isMesh && !obj.userData.isWireOverlay && !obj.userData.isVertexOverlay) meshes.push(obj);
      });
    }
    const { from, sun } = this._placeShown;
    if (table) {
      this._floorShadow ??= new FloorShadow(this.renderer);
      this._floorShadow.update(meshes, from[sunless ? 'sunless' : 'all'], { turn, floorY: table.y, reach: table.reach ?? table.radius });
      this.tableLook.shade.value = this._floorShadow.texture;
      if (sun) this.tableLook.sun.value.copy(sun.direction).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    }
    if (!this.ground.visible) return;
    const floorY = table ? table.y - table.foot : 0;
    const reach = (table ? GROUND_RADIUS + 3 : GROUND_RADIUS) * this._shadowExtent.radius;
    this.ground.position.y = floorY;
    this.ground.scale.set(reach, 1, reach);
    this._groundShadow ??= new FloorShadow(this.renderer);
    this._groundShadow.update([...meshes, ...(table ? this.tableGroup.children : [])], from.all, { turn, floorY, reach });
    this.groundShade.value = this._groundShadow.texture;
  }

  /** The shadow of a model that rests on a socle or a table; the others float, and only shade themselves in the sun. */
  _updateShadow() {
    if (this._shadowStale) {
      this._shadowStale = false;
      const resting = this.activePose?.mode === 'resting';
      // on a socle, a table or the floor of the box
      this._shadowExtent = resting || this.boxPlace ? this.modelExtent() : null;
      this._sunExtent = this._shadowExtent ?? (this.sunLight.visible ? this.modelExtent() : null);
      this._floorShadowKey = null;
      if (this._sunExtent) for (const group of [this.modelGroup, this.accessoryGroup]) castShadows(group);
      // a ball a little smaller than the one that holds the model, which corners alone reach
      const { centre: [x, y, z], radius } = this._shadowExtent ?? { centre: [0, 1, 0], radius: 0 };
      this.tableLook.occluder.value.set(x, y, z, 0.75 * radius);
    }
    const floorY = Math.min(this.activePose?.table?.y ?? 0, this.boxPlace?.floorY ?? 0);
    fitShadow(this.keyLight, this._shadowExtent, floorY);
    if (this.sunLight.visible) {
      const { spread } = this._placeShown.sun;
      fitShadow(this.sunLight, this._sunExtent, floorY, 3.5 + spread / 2);
    }
    this._updateFloorShadow();
  }

  /** The ring, which the exports take, and the cord, which only the view shows. */
  _addHanging(poseData) {
    const { solid, ringTopY } = buildPoseAccessory(poseData, this.poseOptions);
    const R = poseData.maxRadius || 1;
    if (solid) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(solid.vertices.flat(), 3));
      geom.setIndex(triangulateFaces(solid.vertices, solid.faces).flatMap((t) => [t.a, t.b, t.c]));
      geom.computeVertexNormals();
      const mat = createThreeMaterial(solid.faces[0].color, 'metal', {
        customMaterials: this._customMaterials || null,
        fallback: { roughness: 0.25, metalness: 0.65 },
      });
      const mesh = new THREE.Mesh(withSurfaceUVs(geom, mat), mat);
      mesh.name = mat.name;
      mesh.visible = this.faceMode !== 'none';
      this.accessoryGroup.add(mesh);
      this._addMeshOverlays(this.accessoryGroup, geom);
    }
    const startY = solid ? ringTopY - 0.015 * R : poseData.attachPointY;
    const cordLen = R * 6;
    const cordGeom = new THREE.CylinderGeometry(0.006 * R, 0.006 * R, cordLen, 8);
    const cord = new THREE.Mesh(cordGeom, new THREE.MeshBasicMaterial({ color: '#94a3b8', transparent: true, opacity: 0.75 }));
    cord.position.set(0, startY + cordLen / 2, 0);
    this.stageGroup.add(cord);
  }

  /**
   * placeModel(), and what it asks of the camera: it looks at the middle of a model that comes to rest or is hung, and
   * never goes under a table. It stays where it is when only the pose changes.
   */
  setPose(poseData, options = null, { follows = true } = {}) {
    const before = this.activePose;
    this.placeModel(poseData, options);
    const mode = poseData?.mode ?? null;
    const hanging = mode === 'hanging';
    if (hanging) this.setFreeRotation(false);
    this.controls.enablePan = !hanging;
    this.controls.minPolarAngle = hanging ? 0.08 : 0;
    this.controls.maxPolarAngle = hanging ? Math.PI - 0.08 : poseData?.table ? Math.PI * 0.492 : Math.PI;
    if (mode !== (before?.mode ?? null) && (follows || hanging || before?.mode === 'hanging')) {
      const { controls, camera } = this;
      const middle = (pose) => (pose?.mode === 'resting' ? (pose.boundsY.max + pose.position.y - pose.groundY) / 2 : 0);
      const target = new THREE.Vector3(0, middle(poseData), 0);
      // between free and resting, the view follows the model up and down; a hung model is put in the middle
      if (!hanging && before?.mode !== 'hanging') target.copy(controls.target).add(new THREE.Vector3(0, middle(poseData) - middle(before), 0));
      camera.position.add(target.clone().sub(controls.target));
      controls.target.copy(target);
    }
    this.controls.update();
  }

  getExportScaleRadius() {
    // the box would count in the size of the model
    return this.activePose ? this.activePose.maxRadius : this.boxPlace?.radius ?? null;
  }

  setSmooth(enabled) {
    this.smoothOverride = enabled;
  }

  setModel(meshData, program) {
    // the materials at the time shown (they may change over an animation: MATERIAL::x = wood: ease_in_out(0, 1))
    if (program) program = programAtTime(program, program.time ?? this.time ?? 0);
    this._customMaterials = program?.materials || null;
    this._shadowStale = true;
    this._disposeGroupChildren(this.modelGroup);
    this._addMeshes(this.modelGroup, meshData, {
      materials: this._customMaterials,
      smooth: this.smoothOverride !== null ? this.smoothOverride : Boolean(program.blender?.smooth ?? program.smooth),
      program,
    });
    this._applyEnvironment(this.modelGroup);
    if (this.focusRuleKey) {
      this._syncRenderOverlays();
    }
    this._updateBox?.();
    if (this.night) this._buildNightLights();
  }

  /** The meshes of a model or of its socle, added to a group: one per material, colour and rule. */
  _addMeshes(target, meshData, { materials = null, smooth: useSmoothGlobal = false, program = {} }) {
    const pushBatchTri = (group, verts, solidKey, t) => {
      if (group.smooth) {
        let baseOff = group.solidOffsets.get(solidKey);
        if (baseOff === undefined) {
          baseOff = group.vArr.length / 3;
          group.solidOffsets.set(solidKey, baseOff);
          for (let i = 0; i < verts.length; i++) {
            const v = verts[i];
            group.vArr.push(v[0], v[1], v[2]);
          }
        }
        group.iArr.push(baseOff + t.a, baseOff + t.b, baseOff + t.c);
      } else {
        const va = verts[t.a];
        const vb = verts[t.b];
        const vc = verts[t.c];
        group.positions.push(va[0], va[1], va[2], vb[0], vb[1], vb[2], vc[0], vc[1], vc[2]);
      }
    };

    const buildBatchGeometry = (group) => {
      const geom = new THREE.BufferGeometry();
      if (group.smooth) {
        geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(group.vArr), 3));
        geom.setIndex(group.iArr);
      } else {
        geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(group.positions), 3));
      }
      if (group.soft) geom.setAttribute('normal', new THREE.BufferAttribute(softNormals(group.positions), 3));
      else geom.computeVertexNormals();
      return geom;
    };

    // 1. Main body + independent thick frame solids grouped by material/color/ruleKey
    if (!program.hideBody) {
      // layers of glass: a mesh per solid, so that they are drawn from back to front
      const stackedGlass = isStackedGlass(meshData, materials);
      const solidIds = new Map();
      const byMat = new Map();
      // Smooth glass is smoothed by angle only: three.js refracts along the normals, and normals averaged across a
      // plate's sharp edges made it a bumpy lens, which bent what lay behind it into zigzags.
      const glassNames = new Map();
      const isGlass = (name) => {
        if (!glassNames.has(name)) glassNames.set(name, resolveMaterialProps(name, materials).transmission > 0);
        return glassNames.get(name);
      };
      const addMeshFaces = (verts, faces, fallbackRuleKey = null, isShell = false, solidKey = verts) => {
        if (!faces || faces.length === 0) return;
        const tris = triangulateFaces(verts, faces);
        if (stackedGlass) solidIds.set(solidKey, solidIds.size);
        for (const t of tris) {
          const rk = t.ruleKey || fallbackRuleKey || '';
          const doubleSided = Boolean((isShell && meshData.isOpen) || t.twoSided);
          const glassByAngle = useSmoothGlobal && isGlass(t.material);
          const soft = glassByAngle || (!useSmoothGlobal && Boolean(solidKey.softEdges));
          const key = `${t.material}__${t.color}__${rk}__${doubleSided ? 'ds' : 'fs'}__${soft ? 1 : 0}__${solidIds.get(solidKey) ?? ''}`;
          let grp = byMat.get(key);
          if (!grp) {
            grp = {
              material: t.material,
              color: t.color,
              ruleKey: rk || null,
              doubleSided,
              soft,
              smooth: useSmoothGlobal && !glassByAngle,
              positions: [],
              vArr: [],
              iArr: [],
              solidOffsets: new Map(),
            };
            byMat.set(key, grp);
          }
          pushBatchTri(grp, verts, solidKey, t);
        }
      };

      addMeshFaces(meshData.vertices, meshData.faces, null, true, meshData);
      if (meshData.solids) {
        for (const solid of meshData.solids) {
          addMeshFaces(solid.vertices, solid.faces, solid.ruleKey || null, false, solid);
        }
      }

      for (const group of byMat.values()) {
        let geom = buildBatchGeometry(group);

        const mat = createThreeMaterial(group.color, group.material, {
          customMaterials: materials,
          flatShading: !useSmoothGlobal && !group.soft,
          side: group.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
          fallback: {
            roughness: useSmoothGlobal ? 0.48 : 0.38,
            metalness: useSmoothGlobal ? 0.06 : 0.12,
          },
        });

        geom = withSurfaceUVs(geom, mat);
        const mesh = new THREE.Mesh(geom, stackedGlass ? createVeilMaterial(mat) : mat);
        mesh.name = group.material;
        mesh.userData.ruleKey = group.ruleKey;
        mesh.userData.baseColor = mesh.material.color.clone();
        mesh.userData.glow = mesh.material.emissive.getHex() ? mesh.material.emissiveIntensity : 0;
        mesh.visible = this.faceMode !== 'none';
        target.add(mesh);

        this._addMeshOverlays(target, geom, group.ruleKey);
      }
    }

    // 2. Sculpted edge solids (prism, tube, beads, rings) batched by material/color/shading
    if (!program.hideEdges && meshData.edgeSolids && meshData.edgeSolids.length > 0) {
      const edgeByMat = new Map();

      for (const solid of meshData.edgeSolids) {
        const smooth = useSmoothGlobal || Boolean(solid.smoothHint);
        const rk = solid.ruleKey || '';
        const tris = triangulateFaces(solid.vertices, solid.faces);
        for (const t of tris) {
          const key = `${t.material}__${t.color}__${smooth ? 1 : 0}__${rk}`;
          let grp = edgeByMat.get(key);
          if (!grp) {
            grp = {
              material: t.material,
              color: t.color,
              smooth,
              ruleKey: rk || null,
              positions: [],
              vArr: [],
              iArr: [],
              solidOffsets: new Map(),
            };
            edgeByMat.set(key, grp);
          }
          pushBatchTri(grp, solid.vertices, solid, t);
        }
      }

      const edgeGroup = new THREE.Group();
      edgeGroup.name = 'EdgeSolids';

      for (const group of edgeByMat.values()) {
        let geom = buildBatchGeometry(group);

        const edgeMat = createThreeMaterial(group.color, group.material, {
          customMaterials: materials,
          flatShading: !group.smooth,
          fallback: { roughness: group.smooth ? 0.3 : 0.34, metalness: 0.32 },
        });

        geom = withSurfaceUVs(geom, edgeMat);
        const mesh = new THREE.Mesh(geom, edgeMat);
        mesh.name = group.material;
        mesh.userData.ruleKey = group.ruleKey;
        mesh.userData.baseColor = edgeMat.color.clone();
        mesh.userData.glow = edgeMat.emissive.getHex() ? edgeMat.emissiveIntensity : 0;
        mesh.visible = this.faceMode !== 'none';
        edgeGroup.add(mesh);

        this._addMeshOverlays(edgeGroup, geom, group.ruleKey);
      }

      target.add(edgeGroup);
    }

    // 3. Sculpted vertex solids (sphere, tangent frame/extrude/pyramid) batched by material/color/shading
    if (!program.hideVertices && meshData.vertexSolids && meshData.vertexSolids.length > 0) {
      const vertByMat = new Map();

      for (const solid of meshData.vertexSolids) {
        const smooth = useSmoothGlobal || Boolean(solid.smoothHint);
        const rk = solid.ruleKey || '';
        const tris = triangulateFaces(solid.vertices, solid.faces);
        for (const t of tris) {
          const key = `${t.material}__${t.color}__${smooth ? 1 : 0}__${rk}`;
          let grp = vertByMat.get(key);
          if (!grp) {
            grp = {
              material: t.material,
              color: t.color,
              smooth,
              ruleKey: rk || null,
              positions: [],
              vArr: [],
              iArr: [],
              solidOffsets: new Map(),
            };
            vertByMat.set(key, grp);
          }
          pushBatchTri(grp, solid.vertices, solid, t);
        }
      }

      const vertGroup = new THREE.Group();
      vertGroup.name = 'VertexSolids';

      for (const group of vertByMat.values()) {
        let geom = buildBatchGeometry(group);

        const vertMat = createThreeMaterial(group.color, group.material, {
          customMaterials: materials,
          flatShading: !group.smooth,
          fallback: { roughness: group.smooth ? 0.28 : 0.34, metalness: 0.38 },
        });

        geom = withSurfaceUVs(geom, vertMat);
        const mesh = new THREE.Mesh(geom, vertMat);
        mesh.name = group.material;
        mesh.userData.ruleKey = group.ruleKey;
        mesh.userData.baseColor = vertMat.color.clone();
        mesh.userData.glow = vertMat.emissive.getHex() ? vertMat.emissiveIntensity : 0;
        mesh.visible = this.faceMode !== 'none';
        vertGroup.add(mesh);

        this._addMeshOverlays(vertGroup, geom, group.ruleKey);
      }

      target.add(vertGroup);
    }
  }

  getExportGroup({ includeHangingCord = false, includeTable = true } = {}) {
    // Clone posed model + optional accessory without wireframe overlay helper meshes
    this.poseRoot.updateMatrixWorld(true);
    const exportGroup = new THREE.Group();
    exportGroup.name = 'PolyhedronExport';
    const turned = new THREE.Group();
    turned.rotation.y = this.poseRoot.rotation.y; // ANIM::turn at the time shown
    exportGroup.add(turned);

    const addCleanBranch = (sourceGroup, parent, name = null) => {
      if (!sourceGroup || sourceGroup.children.length === 0) return;
      const cloned = sourceGroup.clone(true);
      if (name) cloned.name = name;
      const toRemove = [];
      cloned.traverse((obj) => {
        if (obj.userData?.isWireOverlay || obj.userData?.isVertexOverlay) {
          toRemove.push(obj);
        } else if (obj.isMesh) {
          obj.visible = true;
          if (obj.material && obj.userData?.baseColor !== undefined) {
            const glass = realGlass(obj.material);
            obj.material = (glass || obj.material).clone();
            if (!glass) obj.material.color.set(obj.userData.baseColor);
            setGlow(obj.material, obj.userData.glow);
            obj.material.transparent = false;
            obj.material.opacity = 1;
            obj.material.depthWrite = true;
          }
        }
      });
      for (const obj of toRemove) obj.parent?.remove(obj);
      parent.add(cloned);
    };

    addCleanBranch(this.modelGroup, turned);
    addCleanBranch(this.accessoryGroup, turned, this.activePose?.socle ? 'Socle' : null);
    if (includeTable) {
      addCleanBranch(this.tableGroup, exportGroup);
      const box = this.boxGroup?.children[0];
      if (box) {
        // without the fade of the view, which each renderer makes its own way
        const clean = box.clone();
        clean.geometry = box.geometry.clone();
        clean.geometry.deleteAttribute('boxBorder');
        clean.material = box.material.clone();
        exportGroup.add(clean);
      }
    }

    if (includeHangingCord && this.activePose?.mode === 'hanging') {
      const R = this.activePose.maxRadius || 1;
      const { solid, ringTopY } = buildPoseAccessory(this.activePose, this.poseOptions);
      const startY = solid ? ringTopY - 0.015 * R : this.activePose.attachPointY;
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
      exportGroup.add(cord);
    }

    return exportGroup;
  }

  setCameraSpherical(azimuthDeg, elevationDeg, distance) {
    const target = this.controls.target;
    const curDist = this.camera.position.distanceTo(target) || 4.0;
    const dist = typeof distance === 'number' && distance > 0.2 ? distance : curDist;
    const az = ((azimuthDeg ?? 45) * Math.PI) / 180;
    const el = (Math.max(-85, Math.min(85, elevationDeg ?? 28)) * Math.PI) / 180;
    const cosEl = Math.cos(el);
    // an azimuth and an elevation are measured from the vertical: it comes back upright, even in free rotation
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(
      target.x + dist * cosEl * Math.sin(az),
      target.y + dist * Math.sin(el),
      target.z + dist * cosEl * Math.cos(az)
    );
    this.controls.update();
  }

  /**
   * Put the camera at a position, looking at a target, with an up vector (each optional: what is missing stays).
   * A leaning up vector needs free rotation, which an orbit camera would set upright again: it is turned on.
   */
  setCameraView({ position, target, up } = {}) {
    const ok = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(Number(x)));
    if (ok(up) && isRolled(up.map(Number)) && !this.freeRotation) {
      this.setFreeRotation(true);
      if (this.onFreeRotationChange) this.onFreeRotationChange(true);
    }
    // what is left of the last gesture must not carry the camera away from there
    const { enableDamping } = this.controls;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = enableDamping;
    if (ok(target)) this.controls.target.set(Number(target[0]), Number(target[1]), Number(target[2]));
    if (ok(position)) this.camera.position.set(Number(position[0]), Number(position[1]), Number(position[2]));
    if (ok(up)) this.camera.up.set(Number(up[0]), Number(up[1]), Number(up[2])).normalize();
    this.camera.lookAt(this.controls.target);
    this.controls.update();
  }

  /**
   * Puts a place around the model ({ place, turn, light, blur }), or the plain studio back (null). The images of a place
   * come from the network: until they are there, the studio stays, and lights the model.
   */
  _showPlace(background) {
    const known = background && this._places.get(background.place);
    const images = known?.images ?? null;
    this.place = images ? background : null;
    const { scene } = this;
    const turn = THREE.MathUtils.degToRad(this.place?.turn ?? 0);
    scene.backgroundRotation.y = turn;
    scene.environmentRotation.y = turn;
    scene.backgroundBlurriness = this.place?.blur ?? 0;
    if (images !== this._placeShown) {
      const left = this._placeShown;
      this._placeShown = images;
      scene.background = this.place ? images.seen : this.backgroundColor;
      scene.environment = this.place ? images.sky : this.envTexture;
      this._shadowStale = true;
      this._applyEnvironment(this.poseRoot);
      this._applyEnvironment(this.tableGroup);
      // the graphics card keeps one place at a time (a hundred megabytes each)
      left?.seen?.dispose();
      left?.light?.dispose();
      left?.sky?.dispose();
    }
    // those of Poly Haven weigh as much in memory, and the browser keeps their files
    for (const [id, holder] of this._places) {
      if (id === background?.place || !polyhavenAsset(id)) continue;
      this._places.delete(id);
      holder.stop?.();
    }
    if (!background || known) return;
    const id = background.place;
    const holder = { images: null };
    holder.show = (loaded) => {
      if (this._places.get(id) !== holder) return;
      holder.images = loaded;
      if (this._stageProgram?.background?.place === id) this.applyStudioDirectives(this._stageProgram);
    };
    this._places.set(id, holder);
    this.placeReady = loadPlace(id, holder).then(holder.show, () => {
      if (this._places.get(id) !== holder) return; // left meanwhile
      this._places.delete(id); // asked again at the next change
      this.onPlaceError?.(id);
    });
  }

  /** What studio(…) says at time t, the time of the view by default: the lamps, the reflections, the background, the place. */
  applyStudioDirectives(program, t = this.time ?? 0) {
    this._stageProgram = program;
    const studio = studioAtTime(program, t);
    const reflectionsChange = studio.reflections !== this.studio.reflections;
    this.studio = studio;
    this._showPlace(studio.place);
    const lamps = viewLamps(studio);
    if (this.keyLight) this.keyLight.position.set(...lamps.key.position);
    if (this.fillLight) this.fillLight.position.set(...lamps.fill.position);
    if (this.rimLight) this.rimLight.position.set(...lamps.rim.position);
    this.lampBase = {
      key: lamps.key.intensity,
      keyColor: lamps.key.color,
      fill: lamps.fill.intensity,
      fillColor: lamps.fill.color,
      // the rim light goes out in a place (once its images are there), as the ambient light
      rim: this.place ? 0 : lamps.rim.intensity,
      rimColor: lamps.rim.color,
      hemi: VIEW_LAMPS.hemi * studio.ambient.intensity,
    };
    if (this.hemiLight) {
      this.hemiLight.color.set(lamps.hemi.sky);
      this.hemiLight.groundColor.set(lamps.hemi.ground);
    }
    if (!this.renderColors) this.renderer.toneMappingExposure = studio.exposure ?? 1.1;
    this._applyNightLamps();
    if (reflectionsChange) {
      this._applyEnvironment(this.poseRoot);
      this._applyEnvironment(this.tableGroup);
      this._applyEnvironment(this.boxGroup);
    }
    this._applyBackdrop();
  }

  /** The vertical field of view, in degrees (from the focal length of camera(…)); undefined leaves it as it is. */
  setFov(fov) {
    if (fov === undefined || this.camera.fov === fov) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this._placeFilmFrame();
  }

  /** Shows what a film of this aspect (width over height) takes, the view standing back to hold it; null: no frame. */
  setFilmFrame(aspect) {
    if (aspect === this._filmAspect) return;
    this._filmAspect = aspect;
    this._filmFrame ??= Object.assign(document.createElement('div'), { className: 'film-frame' });
    this._filmFrame.remove();
    if (aspect) this.container.append(this._filmFrame);
    this._placeFilmFrame();
  }

  _placeFilmFrame() {
    const { camera, container } = this;
    const [w, h] = [container.clientWidth, container.clientHeight];
    const half = (deg) => Math.tan(THREE.MathUtils.degToRad(deg / 2));
    let zoom = 1;
    if (this._filmAspect && w && h) {
      // the picture of the film, in half heights of the view
      const high = half(fovForAspect(camera.fov, this._filmAspect)) / half(camera.fov);
      const wide = high * this._filmAspect;
      zoom = Math.min(1, 0.94 / high, (0.94 * (w / h)) / wide);
      Object.assign(this._filmFrame.style, { width: `${wide * zoom * h}px`, height: `${high * zoom * h}px` });
    }
    if (camera.zoom === zoom) return;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }

  /** Where the model lies, as it is shown (pose and socle included): { centre, radius }, or null when empty. */
  modelExtent() {
    const meshes = [];
    for (const group of [this.modelGroup, this.accessoryGroup]) {
      group.updateMatrixWorld(true);
      group.traverse((c) => {
        if (c.isMesh && c.geometry?.getAttribute('position')) meshes.push(c);
      });
    }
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

  getCameraState() {
    this.controls.update();
    const pos = this.camera.position;
    const tgt = this.controls.target;
    const dx = pos.x - tgt.x;
    const dy = pos.y - tgt.y;
    const dz = pos.z - tgt.z;
    const distance = Math.hypot(dx, dy, dz) || 1;
    const elevation = (Math.asin(Math.max(-1, Math.min(1, dy / distance))) * 180) / Math.PI;
    const azimuth = (Math.atan2(dx, dz) * 180) / Math.PI;
    const { roll } = framingFromCamera({ position: pos.toArray(), target: tgt.toArray(), up: this.camera.up.toArray() });
    return {
      position: pos.toArray(),
      target: tgt.toArray(),
      up: this.camera.up.toArray(),
      fov: this.camera.fov,
      aspect: this.camera.aspect,
      azimuth: Math.round(azimuth * 100) / 100,
      elevation: Math.round(elevation * 100) / 100,
      distance: Math.round(distance * 1000) / 1000,
      roll,
    };
  }

  capturePNG() {
    this.controls.update();
    this.settleEnvironment();
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/png');
    return {
      base64: dataUrl.replace(/^data:image\/png;base64,/, ''),
      width: this.renderer.domElement.width,
      height: this.renderer.domElement.height,
    };
  }

  /** The light of the place, its sun included (the view gives it a lamp of its own). */
  placeLight() {
    return this._placeShown.light;
  }

  /** The place around the model alone, with the shadow on its ground but without the model, as `camera` sees it: a canvas; null in the plain studio. */
  drawBackdrop(camera, width, height) {
    if (!this.place) return null;
    const { renderer, scene } = this;
    const [size, ratio] = [renderer.getSize(new THREE.Vector2()), renderer.getPixelRatio()];
    const shown = scene.children.filter((c) => c.visible && c !== this.ground);
    for (const c of shown) c.visible = false;
    const out = document.createElement('canvas');
    [out.width, out.height] = [width, height];
    try {
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.setScissorTest(false);
      renderer.render(scene, camera);
      out.getContext('2d').drawImage(renderer.domElement, 0, 0);
    } finally {
      for (const c of shown) c.visible = true;
      renderer.setPixelRatio(ratio);
      renderer.setSize(size.x, size.y, false);
      renderer.render(scene, this.camera); // a resized canvas is blank until it is drawn again
    }
    return out;
  }

  async capturePNGBlob() {
    await this.placeReady;
    this.controls.update();
    this.settleEnvironment();
    this.renderer.render(this.scene, this.camera);
    const canvas = this.renderer.domElement;
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) reject(new Error('Échec de la capture PNG'));
        else resolve({ blob, width: canvas.width, height: canvas.height });
      }, 'image/png');
    });
  }
}
