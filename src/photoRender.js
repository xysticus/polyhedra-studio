/**
 * The photo render: the model as the view shows it, its light traced ray by ray on the graphics card
 * (three-gpu-pathtracer). The 3D view only imitates glass seen through glass, the reflections of one part in another
 * and soft shadows; here they are right. The image is noisy at first and settles under the user's eyes.
 *
 * Loaded on the first click (main.js), with its own WebGPU device, given back on closing: the view, in WebGL, is left
 * alone. The path tracer relies on parts of three-mesh-bvh that still change: update the two together.
 */
import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { OIDNDenoiser, TRANSMISSIVE_BACKGROUND_ENVIRONMENT, WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';
import { initUNetFromURL } from 'oidn-webgpu';
import { fadeToTransparent } from './tableMesh.js';
import { fadeBoxToTransparent } from './studioBox.js';
import { studioPanorama } from './studioEnvironment.js';
import { LAMP_LIMITS, LAMP_PLACE } from './studio.js';
import { tr } from './i18n.js';

/** The longer side of the image, in pixels. */
const PHOTO_SIZE = 1280;

/** Samples per pixel where it stops, unless the code says otherwise (PHOTO::samples): enough for the denoiser. */
const DEFAULT_SAMPLES = 64;

/** The same for each image of a film (FILM::samples). */
const FILM_SAMPLES = 32;


/** The size of the photo: the proportions of the view, its longer side being `longest`. */
export function photoSize(aspect, longest = PHOTO_SIZE) {
  const even = (x) => Math.max(2, Math.round(x / 2) * 2);
  return aspect >= 1 ? [even(longest), even(longest / aspect)] : [even(longest * aspect), even(longest)];
}

/** A lit panel that gives the model the light of a directional lamp: the same direction, colour and strength. */
export function panelOfLamp(lamp, centre, radius, size) {
  const direction = lamp.position.clone().sub(lamp.target.position);
  const distance = Math.max(direction.length(), LAMP_LIMITS.distance[0]) * radius;
  const [w, h] = [size * radius, size * radius * 0.75];
  // a panel of luminance L and area A seen from afar lights as L × A / d²
  const panel = new THREE.RectAreaLight(lamp.color.clone(), (lamp.intensity * distance * distance) / (w * h), w, h);
  panel.position.copy(centre).addScaledVector(direction.normalize(), distance);
  // a rectangular lamp shines along its -z axis, the one that an object turns away from what it looks at
  panel.lookAt(centre);
  return panel;
}

/**
 * The scene to trace: the model with its real glass, the lamps as panels, the studio around.
 * `kept`, given by a film: the studio panorama of the image before, kept while nothing changes it (it takes some 0.2 s).
 */
export function photoScene(viewer, kept = null) {
  const scene = new THREE.Scene();
  const model = viewer.getExportGroup({ includeHangingCord: true });
  // the path tracer reorders the triangles of the geometries and adds attributes: copies, not those of the view
  model.traverse((obj) => { if (obj.isMesh) obj.geometry = obj.geometry.clone(); });
  const table = model.getObjectByName('Table');
  if (table && !viewer.activePose?.table?.thickness) fadeToTransparent(table);
  const box = model.getObjectByName('StudioBox');
  if (box) fadeBoxToTransparent(box);
  scene.add(model);
  const extent = viewer.modelExtent();
  const centre = new THREE.Vector3(...(extent?.centre ?? [0, 0, 0]));
  const radius = extent?.radius || 1;
  for (const name of ['key', 'fill', 'rim']) {
    const lamp = viewer[`${name}Light`];
    // the width of the panel, as light(…, size: …) says: the wider, the softer the shadows
    if (lamp?.intensity > 0) scene.add(panelOfLamp(lamp, centre, radius, viewer.studio?.lights?.[name]?.size ?? LAMP_PLACE[name].size));
  }
  if (viewer.place) {
    // the place lights the model; its image is laid behind afterwards (drawBackdrop)
    scene.environment = viewer.placeLight().clone();
    scene.environmentIntensity = viewer.scene.environmentIntensity;
    scene.environmentRotation.copy(viewer.scene.environmentRotation);
    return scene;
  }
  const { hemiLight } = viewer;
  const ambient = (color) => color.toArray().map((c) => (c * hemiLight.intensity) / Math.PI);
  const settings = {
    theme: viewer.envGradient,
    keyPosition: viewer.keyLight.position.toArray(),
    intensity: viewer.scene.environmentIntensity,
    // the light that the box sends back up is traced from the box itself: not the stand-in of the view
    ambient: { sky: ambient(hemiLight.color), ground: ambient(viewer.studio?.bounce ? new THREE.Color(viewer.studio.ambient.ground) : hemiLight.groundColor) },
  };
  const key = JSON.stringify(settings);
  if (kept?.key === key) {
    scene.environment = kept.texture;
    return scene;
  }
  const { data, width, height } = studioPanorama(settings);
  const panorama = new THREE.DataTexture(Uint16Array.from(data, THREE.DataUtils.toHalfFloat), width, height, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping);
  panorama.wrapS = THREE.RepeatWrapping;
  panorama.minFilter = THREE.LinearFilter;
  panorama.magFilter = THREE.LinearFilter;
  panorama.needsUpdate = true;
  scene.environment = panorama;
  // the one it replaces is still the tracer's until the new scene is given: the film frees it afterwards
  if (kept) Object.assign(kept, { key, texture: panorama, stale: kept.texture });
  // no background: the image is transparent around the model, and laid on the exact colour of the theme
  return scene;
}

/**
 * Removes the noise left once the samples are done (Open Image Denoise, on the graphics card), guided by the colours and
 * the directions of the surfaces, so that edges stay sharp. `shown` false: the tracer draws the raw image instead.
 */
class PhotoDenoiser extends OIDNDenoiser {
  shown = true;

  get texture() {
    return this.shown ? super.texture : null;
  }
}

/** Throws, saying why, when the browser has no WebGPU or runs it on the processor: an image would need minutes. */
export async function requireGraphicsCard(gpu = globalThis.navigator?.gpu) {
  if (!gpu) throw new Error(tr('ce navigateur n’a pas WebGPU, que demande la photo'));
  const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error(tr('WebGPU ne trouve pas de carte graphique utilisable dans ce navigateur'));
  const { isFallbackAdapter, vendor = '', architecture = '', description = '' } = adapter.info ?? {};
  if (isFallbackAdapter || /swiftshader|llvmpipe|lavapipe|software|basic render/i.test(`${vendor} ${architecture} ${description}`)) {
    throw new Error(tr('il faut une carte graphique, et ce navigateur calcule la 3D sur le processeur'));
  }
}

/** Gives back the copies that photoScene() made, but the panorama that a film keeps. */
function disposeScene(scene, kept = null) {
  if (!kept || ![kept.texture, kept.stale].includes(scene?.environment)) scene?.environment.dispose();
  scene?.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.geometry.dispose();
    obj.material.dispose();
  });
}

/** A path tracer with its denoiser, whose first samples are not shown before they are whole. */
function createTracer(renderer, samples) {
  const tracer = new WebGPUPathTracer(renderer);
  tracer.maxSamples = samples;
  // glass shows the studio behind it, tinted by its colour; the other modes let the page through, which greys it
  tracer.transmissiveBackground = TRANSMISSIVE_BACKGROUND_ENVIRONMENT;
  const denoiser = new PhotoDenoiser({ initUNetFromURL, auxWeightsUrl: new URL('denoise/rt_hdr_alb_nrm.tza', document.baseURI).href });
  tracer.setDenoiser(denoiser);
  return { tracer, denoiser };
}

/** The renderer of a photo or of a film, in the colours that the view shows, « Tons doux (AgX) » included. */
function createRenderer(viewer, width, height) {
  // trackTimestamp: the path tracer measures its own pace, to keep the page alive
  const renderer = new WebGPURenderer({ alpha: true, powerPreference: 'high-performance', trackTimestamp: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = viewer.renderer.toneMapping;
  renderer.toneMappingExposure = viewer.renderer.toneMappingExposure;
  return renderer;
}

/**
 * Traces the images of a film, one after the other, as the photo does: draw(camera, ctx, signal) traces what the view
 * holds at that moment and lays it on ctx, `width` × `height`. The same grain for every image, so that what is left of it does not flicker.
 */
export async function createFilmTracer(viewer, { width, height, samples = FILM_SAMPLES }) {
  await requireGraphicsCard();
  const renderer = createRenderer(viewer, width, height);
  await renderer.init();
  const { tracer, denoiser } = createTracer(renderer, samples);
  Object.assign(tracer, { dynamicLowRes: false, renderDelay: 0, fadeDuration: 1, minSamples: 0, targetFrameTime: 60 });
  // a fixed share of the image per pass: the adaptive one doubles image after image while the tracer is kept, and the
  // bigger passes are slower (0.83 s an image at 250 000 rays, 1.7 s by the 40th image with the adaptive share)
  Object.assign(tracer, { adaptiveFrameBudget: false, frameBudget: 250000 });
  let lost = null;
  renderer.onDeviceLost = () => { lost = new Error(tr('la carte graphique a interrompu le calcul')); };
  let last = null;
  const kept = { key: null, texture: null, stale: null };
  denoiser.addEventListener('error', () => tracer.setDenoiser(null));
  return {
    async draw(camera, ctx, signal) {
      const scene = photoScene(viewer, kept);
      const backdrop = viewer.drawBackdrop(camera, width, height);
      await tracer.setScene(scene, camera);
      disposeScene(last, kept);
      kept.stale?.dispose();
      kept.stale = null;
      last = scene;
      while (!tracer.complete) {
        if (lost) throw lost;
        if (signal?.aborted) return;
        tracer.renderSample();
        await new Promise((ok) => setTimeout(ok, 0));
      }
      ctx.fillStyle = `#${viewer.backgroundColor.getHexString()}`;
      ctx.fillRect(0, 0, width, height);
      if (backdrop) ctx.drawImage(backdrop, 0, 0);
      // a WebGPU canvas can only be read in the same task as it was drawn
      tracer.renderSample();
      ctx.drawImage(renderer.domElement, 0, 0);
    },
    dispose() {
      // the last measurements are still being read back from the card: freeing them now would be an error
      renderer.backend.device.queue.onSubmittedWorkDone().catch(() => {}).then(() => setTimeout(() => {
        disposeScene(last, kept);
        kept.texture?.dispose();
        tracer.dispose();
        denoiser.dispose();
        renderer.dispose();
      }, 200));
    },
  };
}

/**
 * Opens the photo of the model over the page and refines it until it is closed (✕, Escape) or done.
 * `picture`, the kept view: { position, target, up, fov, aspect }; without it, the photo is of the view as it is.
 * onDownload(blob) is given the PNG of the moment. Resolves to { el, close }; rejects without a graphics card.
 */
export async function openPhoto({ viewer, picture = null, samples = DEFAULT_SAMPLES, title = '', onDownload = () => {}, onError = () => {}, onClose = () => {} }) {
  await requireGraphicsCard();
  const [width, height] = photoSize(picture?.aspect ?? viewer.camera.aspect);
  const renderer = createRenderer(viewer, width, height);
  const camera = viewer.camera.clone();
  camera.clearViewOffset();
  camera.aspect = width / height;
  if (picture) {
    camera.zoom = 1;
    camera.fov = picture.fov;
    camera.position.fromArray(picture.position);
    camera.up.fromArray(picture.up);
    camera.lookAt(...picture.target);
  }
  camera.updateProjectionMatrix();
  await viewer.placeReady;
  const background = `#${viewer.backgroundColor.getHexString()}`;
  const backdrop = viewer.drawBackdrop(camera, width, height);

  const el = document.createElement('div');
  el.className = 'film-overlay photo-overlay';
  el.innerHTML = `
    <div class="film-box" role="dialog" aria-modal="true">
      <div class="film-head"><span class="film-title"></span>
        <button type="button" class="film-close" title="${tr('Fermer')}">✕</button></div>
      <div class="photo-controls">
        <progress class="photo-progress" max="${samples}" value="0"></progress>
        <span class="photo-status"></span>
        <label class="photo-denoise" title="${tr('Enlever le grain une fois les échantillons terminés ; décocher montre l’image brute')}"><input type="checkbox" checked> ${tr('Débruiter')}</label>
        <button type="button" class="btn small photo-png" disabled title="${tr('Télécharger la photo en PNG, telle qu’elle est à cet instant')}">⬇ PNG</button>
      </div>
    </div>`;
  el.querySelector('.film-title').textContent = title;
  const canvas = renderer.domElement;
  canvas.className = 'photo-canvas';
  canvas.style.aspectRatio = `${width} / ${height}`;
  canvas.style.width = `min(86vw, ${((78 * width) / height).toFixed(2)}vh)`;
  canvas.style.background = backdrop ? `url(${backdrop.toDataURL('image/jpeg', 0.95)}) 0 0 / 100% 100%` : background;
  el.querySelector('.film-head').after(canvas);
  document.body.appendChild(el);
  const status = el.querySelector('.photo-status');
  const bar = el.querySelector('.photo-progress');
  const png = el.querySelector('.photo-png');
  status.textContent = tr('Préparation de la photo… (une vingtaine de secondes la première fois)');

  let closed = false;
  let scene = null;
  let tracer = null;
  let denoiser = null;
  let finished = false; // nothing more to compute: the image is only drawn again on request
  viewer.renderPaused = true; // the graphics card for the photo alone
  const release = () => {
    disposeScene(scene);
    tracer?.dispose();
    denoiser?.dispose();
    renderer.dispose();
  };
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    el.remove();
    viewer.renderPaused = false;
    onClose();
    // the last measurements are still being read back from the card: freeing them now would be an error
    if (tracer) renderer.backend.device.queue.onSubmittedWorkDone().catch(() => {}).then(() => setTimeout(release, 200));
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  el.querySelector('.film-close').addEventListener('click', close);
  const fail = (err) => {
    close();
    onError(err);
  };
  renderer.onDeviceLost = () => {
    if (!closed) fail(new Error(tr('la carte graphique a interrompu le calcul')));
  };

  png.addEventListener('click', () => {
    const out = document.createElement('canvas');
    [out.width, out.height] = [width, height];
    const ctx = out.getContext('2d');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    if (backdrop) ctx.drawImage(backdrop, 0, 0);
    // a WebGPU canvas can only be read in the same task as it was drawn
    tracer.renderSample();
    ctx.drawImage(canvas, 0, 0);
    out.toBlob((blob) => blob && onDownload(blob), 'image/png');
  });

  const denoise = el.querySelector('.photo-denoise input');
  denoise.addEventListener('change', () => {
    if (denoiser) denoiser.shown = denoise.checked;
    if (finished) tracer.renderSample();
  });
  const finish = (message) => {
    finished = true;
    bar.value = samples;
    status.textContent = message;
  };

  const step = () => {
    if (closed || finished) return;
    try {
      tracer.renderSample();
      requestAnimationFrame(step);
    } catch (err) {
      fail(err);
    }
  };
  const start = async () => {
    await renderer.init();
    if (closed) {
      release();
      return;
    }
    scene = photoScene(viewer);
    ({ tracer, denoiser } = createTracer(renderer, samples));
    denoiser.shown = denoise.checked;
    denoiser.addEventListener('error', () => {
      if (closed) return;
      denoise.checked = false;
      denoise.disabled = true;
      finish(tr('Photo terminée, sans débruitage : il n’a pas pu démarrer'));
    });
    tracer.addEventListener('progress', ({ stage, samples: counts }) => {
      if (!closed && stage === 'denoising') status.textContent = tr('Débruitage…');
      const done = Math.floor(counts?.avg ?? 0);
      if (closed || stage !== 'rendering' || done < 1) return;
      png.disabled = false;
      bar.value = done;
      status.textContent = tr(`Échantillon ${done} sur ${samples}`);
    });
    tracer.addEventListener('complete', () => finish(tr('Photo terminée')));
    await tracer.setScene(scene, camera);
    step();
  };
  // after the first message is on screen
  requestAnimationFrame(() => setTimeout(() => {
    if (!closed) start().catch((err) => { if (!closed) fail(err); });
  }, 0));
  return { el, close };
}
