/**
 * The photo render: the model as the view shows it, its light traced ray by ray on the graphics card
 * (three-gpu-pathtracer). The 3D view only imitates glass seen through glass, the reflections of one part in another
 * and shadows; here they are right. The image is noisy at first and settles under the user's eyes.
 *
 * Loaded on the first click (main.js), with its own WebGL context, given back on closing: the view is left alone.
 * The library is kept at 0.0.23, the last version for this three.js.
 */
import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { studioPanorama } from './studioEnvironment.js';
import { tr } from './i18n.js';

/** The longer side of the image, in pixels, and the number of samples where it stops. */
const PHOTO_SIZE = 1280;
const PHOTO_SAMPLES = 300;

/** Size of each lamp, in model radii (those of the Blender render, scripts/export_blend.py): soft shadows. */
const LAMP_SIZE = { key: 2.8, fill: 3.6, rim: 3.6 };

/** The size of the photo: the proportions of the view, its longer side being `longest`. */
export function photoSize(aspect, longest = PHOTO_SIZE) {
  const even = (x) => Math.max(2, Math.round(x / 2) * 2);
  return aspect >= 1 ? [even(longest), even(longest / aspect)] : [even(longest * aspect), even(longest)];
}

/** A lit panel that gives the model the light of a directional lamp: the same direction, colour and strength. */
export function panelOfLamp(lamp, centre, radius, size) {
  const direction = lamp.position.clone().sub(lamp.target.position);
  const distance = Math.max(direction.length(), 4) * radius;
  const [w, h] = [size * radius, size * radius * 0.75];
  // a panel of luminance L and area A seen from afar lights as L × A / d²
  const panel = new THREE.RectAreaLight(lamp.color.clone(), (lamp.intensity * distance * distance) / (w * h), w, h);
  panel.position.copy(centre).addScaledVector(direction.normalize(), distance);
  // a rectangular lamp shines along its -z axis, the one that an object turns away from what it looks at
  panel.lookAt(centre);
  return panel;
}

/**
 * Glass tints the light each time it goes through a surface, so twice for a plate. The path tracer takes the whole
 * colour each time, Blender its square root: that one, or glass comes out far too dark.
 */
export function tintGlassAsBlender(material) {
  if (material.transmission > 0) material.color.setRGB(...material.color.toArray().map(Math.sqrt));
  return material;
}

/**
 * Two words changed in the shader of the path tracer, which has no setting for them:
 * - the background seen through glass, also after the light was reflected inside it, as in Blender; it would show the
 *   studio there, whose floor is dark;
 * - the image transparent only where the background is seen directly, not through glass, which tints it.
 */
export function keepBackgroundInGlass(fragmentShader) {
  return [
    ['if ( ! surf.volumeParticle && ! isBelowSurface ) {', 'if ( ! surf.volumeParticle && ! isBelowSurface && surf.frontFace ) {'],
    ['gl_FragColor.a = backgroundAlpha;', 'gl_FragColor.a = state.firstRay ? backgroundAlpha : 1.0;'],
  ].reduce((code, [before, after]) => {
    if (!code.includes(before)) throw new Error('three-gpu-pathtracer: unknown shader');
    return code.replace(before, after);
  }, fragmentShader);
}

/** The scene to trace: the model with its real glass, the lamps as panels, the studio around. */
export function photoScene(viewer) {
  const scene = new THREE.Scene();
  const model = viewer.getExportGroup({ includeHangingCord: true });
  model.traverse((obj) => { if (obj.isMesh) tintGlassAsBlender(obj.material); });
  scene.add(model);
  const extent = viewer.modelExtent();
  const centre = new THREE.Vector3(...(extent?.centre ?? [0, 0, 0]));
  const radius = extent?.radius || 1;
  for (const name of ['key', 'fill', 'rim']) {
    const lamp = viewer[`${name}Light`];
    if (lamp?.intensity > 0) scene.add(panelOfLamp(lamp, centre, radius, LAMP_SIZE[name]));
  }
  const { hemiLight } = viewer;
  const ambient = (color) => color.toArray().map((c) => (c * hemiLight.intensity) / Math.PI);
  const { data, width, height } = studioPanorama({
    theme: viewer.theme,
    keyPosition: viewer.keyLight.position.toArray(),
    intensity: viewer.scene.environmentIntensity,
    ambient: { sky: ambient(hemiLight.color), ground: ambient(hemiLight.groundColor) },
  });
  const panorama = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType, THREE.EquirectangularReflectionMapping);
  panorama.wrapS = THREE.RepeatWrapping;
  panorama.minFilter = THREE.LinearFilter;
  panorama.magFilter = THREE.LinearFilter;
  panorama.needsUpdate = true;
  scene.environment = panorama;
  // what is seen through glass; around the model, the image is transparent and laid on the exact colour
  scene.background = viewer.scene.background.clone();
  return scene;
}

/** True when WebGL runs on the processor: a path tracer would need minutes for the first image. */
function isSoftwareRenderer(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|software|basic render/i.test(name);
}

/**
 * Opens the photo of the model over the page and refines it until it is closed (✕, Escape) or done.
 * onDownload(blob) is given the PNG of the moment. Returns { el, close }. Throws without a graphics card.
 */
export function openPhoto({ viewer, title = '', onDownload = () => {}, onError = () => {}, onClose = () => {} }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  const release = () => {
    renderer.dispose();
    renderer.forceContextLoss();
  };
  if (isSoftwareRenderer(renderer.getContext())) {
    release();
    throw new Error(tr('il faut une carte graphique, et ce navigateur calcule la 3D sur le processeur'));
  }
  const [width, height] = photoSize(viewer.camera.aspect);
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x000000, 0);
  // the colours that the view shows, « Couleurs du rendu » included
  renderer.toneMapping = viewer.renderer.toneMapping;
  renderer.toneMappingExposure = viewer.renderer.toneMappingExposure;
  const camera = viewer.camera.clone();
  camera.clearViewOffset();
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  const background = `#${viewer.scene.background.getHexString()}`;

  const el = document.createElement('div');
  el.className = 'film-overlay photo-overlay';
  el.innerHTML = `
    <div class="film-box" role="dialog" aria-modal="true">
      <div class="film-head"><span class="film-title"></span>
        <button type="button" class="film-close" title="${tr('Fermer')}">✕</button></div>
      <div class="photo-controls">
        <progress class="photo-progress" max="${PHOTO_SAMPLES}" value="0"></progress>
        <span class="photo-status"></span>
        <button type="button" class="btn small photo-png" disabled title="${tr('Télécharger la photo en PNG, telle qu’elle est à cet instant')}">⬇ PNG</button>
      </div>
    </div>`;
  el.querySelector('.film-title').textContent = title;
  const canvas = renderer.domElement;
  canvas.className = 'photo-canvas';
  canvas.style.aspectRatio = `${width} / ${height}`;
  canvas.style.width = `min(86vw, ${((78 * width) / height).toFixed(2)}vh)`;
  canvas.style.background = background;
  el.querySelector('.film-head').after(canvas);
  document.body.appendChild(el);
  const status = el.querySelector('.photo-status');
  const bar = el.querySelector('.photo-progress');
  const png = el.querySelector('.photo-png');
  status.textContent = tr('Préparation de la photo… (une vingtaine de secondes la première fois)');

  let closed = false;
  let scene = null;
  let tracer = null;
  viewer.renderPaused = true; // the graphics card for the photo alone
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    el.remove();
    scene?.environment.dispose();
    // the materials are copies made for the photo; the geometries are those of the view
    scene?.traverse((obj) => { if (obj.isMesh) obj.material.dispose(); });
    release();
    viewer.renderPaused = false;
    onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  el.querySelector('.film-close').addEventListener('click', close);
  const fail = (err) => {
    close();
    onError(err);
  };
  canvas.addEventListener('webglcontextlost', () => {
    if (!closed) fail(new Error(tr('la carte graphique a interrompu le calcul')));
  });

  png.addEventListener('click', () => {
    const out = document.createElement('canvas');
    [out.width, out.height] = [width, height];
    const ctx = out.getContext('2d');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(canvas, 0, 0);
    out.toBlob((blob) => blob && onDownload(blob), 'image/png');
  });

  const start = () => {
    scene = photoScene(viewer);
    tracer = new WebGLPathTracer(renderer);
    tracer.bounces = 8;
    tracer.transmissiveBounces = 12;
    tracer.filterGlossyFactor = 0.5; // fewer isolated bright dots
    tracer.renderDelay = 0;
    tracer.minSamples = 1;
    tracer.fadeDuration = 0;
    tracer.rasterizeScene = false;
    const { material } = tracer._pathTracer; // no public way to what follows, hence the version kept
    material.fragmentShader = keepBackgroundInGlass(material.fragmentShader);
    tracer.setScene(scene, camera);
    // the image transparent around the model, the colour still seen through glass
    material.backgroundAlpha = 0;
  };

  // one tile per image of the screen, as large as keeps the page alive
  let last = 0;
  let slow = 0;
  const step = (now) => {
    if (closed) return;
    try {
      tracer.renderSample();
      const samples = Math.floor(tracer.samples);
      if (samples >= 1) {
        png.disabled = false;
        bar.value = samples;
        status.textContent = tr(`Échantillon ${samples} sur ${PHOTO_SAMPLES}`);
        const ms = now - last;
        slow = slow ? slow * 0.9 + ms * 0.1 : ms;
        if (tracer.samples === samples) {
          const { tiles } = tracer;
          if (slow < 30 && tiles.x > 1) tiles.set(tiles.x - 1, tiles.y - 1);
          else if (slow > 150 && tiles.x < 8) tiles.set(tiles.x + 1, tiles.y + 1);
          if (samples >= PHOTO_SAMPLES) {
            status.textContent = tr('Photo terminée');
            return;
          }
        }
      }
      last = now;
      requestAnimationFrame(step);
    } catch (err) {
      fail(err);
    }
  };
  // after the first message is on screen
  requestAnimationFrame(() => setTimeout(() => {
    if (closed) return;
    try {
      start();
      requestAnimationFrame(step);
    } catch (err) {
      fail(err);
    }
  }, 0));
  return { el, close };
}
