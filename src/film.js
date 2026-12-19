/**
 * A film made by the browser, as Ardoise à tresse does: each image is rendered by the studio's own three.js view and
 * kept, a small home-made player shows them in order, and the MP4 is encoded by the browser (WebCodecs) and wrapped
 * by mp4.js. No Blender: a few seconds instead of minutes, at the quality of the 3D view.
 *
 * The program's own animation (t in its parameters, ANIM::*) is used when it has one; otherwise the standard film
 * (standardFilm.js): the bare base polyhedron grows into the model.
 */
import * as THREE from 'three';
import { buildPolyhedronMesh } from './polyEngine.js';
import { resolveCuts, resolveCutsNow } from './manifoldBuilder.js';
import { cameraUsesTime, parseTimeExpr, programUsesTime, turnAt } from './timeExpr.js';
import { studioUsesTime } from './studio.js';
import { autoFraming, cameraAtTime, cameraFromFraming, heldFraming, isFramed } from './cameraFraming.js';
import { animate, STANDARD_TURN } from './standardFilm.js';
import { hasSupport, restAtEnd, supportPose } from './support.js';
import { DEFAULT_FILM_SIZE, filmSize, fovForAspect } from './filmFormat.js';
import { construitMP4 } from './mp4.js';
import { tr } from './i18n.js';

/** The smaller side of the images that the player keeps, in pixels. */
const PLAYER_SIZE = 720;

/** What the film shows: { own (the model's own animation), frames, fps, turn, at(t) → program }. */
export function filmPlan(program) {
  const anim = program.anim || {};
  const own = programUsesTime(program) || Object.keys(anim).length > 0;
  const frames = anim.frames ?? 96;
  const fps = anim.fps ?? 24;
  if (own) return { own, frames, fps, turn: anim.turn ?? 0, at: (t) => ({ ...program, time: t }) };
  const standard = animate(program);
  return { own, frames, fps, turn: parseTimeExpr(STANDARD_TURN), at: (t) => standard.at(t) };
}

/** The time of image i: from 0 to 1, the last image being the end (a loop stops one image before it). */
function frameTime(i, frames, loop) {
  if (frames <= 1) return 1;
  return loop ? i / frames : i / (frames - 1);
}

async function meshOf(basePoly, program) {
  const uncut = buildPolyhedronMesh(basePoly, program);
  return resolveCutsNow(uncut) ?? (await resolveCuts(uncut));
}

/** The model of one image put in the view, on its socle or its table when it has one, in the pose `hold`. */
async function showModel(viewer, basePoly, program, hold) {
  const mesh = await meshOf(basePoly, program);
  const pose = hold && await supportPose(mesh, program, hold);
  viewer.setModel(mesh, program);
  if (pose) viewer.placeModel(pose);
}

/**
 * Renders every image of the film with the studio's view, `width` × `height` pixels, the camera turned the way
 * the user looks but framed on the first and the last image; the camera of the code (camera(…)) is followed instead,
 * unless followCamera is false. Returns { images: ImageBitmap[], fps, mp4({ holdMs, title }) → Blob }: each image is
 * encoded as it comes, and kept for the player at PLAYER_SIZE at most, whole films in 1080p being too big to keep.
 * onProgress(k, n) before each image, onImage(image) after; signal (AbortSignal) stops it. The images are drawn on
 * the view's own canvas (the only WebGL context holding the studio's materials and lights), hidden meanwhile; the view
 * is given back as it was. `tracer` (createFilmTracer() of photoRender.js) traces them ray by ray instead.
 */
export async function renderFilm({ viewer, basePoly, program, followCamera = true, width = 720, height = 720, onProgress = () => {}, onImage = () => {}, signal = null, tracer = null }) {
  const plan = filmPlan(program);
  const renderer = viewer.renderer;
  const camera = viewer.camera;
  const saved = {
    size: renderer.getSize(new THREE.Vector2()),
    ratio: renderer.getPixelRatio(),
    aspect: camera.aspect,
    position: camera.position.clone(),
    quaternion: camera.quaternion.clone(),
    up: camera.up.clone(),
    fov: camera.fov,
    zoom: camera.zoom,
    turn: viewer.poseRoot.rotation.y,
  };
  const out = new OffscreenCanvas(width, height);
  const ctx = out.getContext('2d');
  const aspect = width / height;
  const reduced = Math.min(1, PLAYER_SIZE / Math.min(width, height));
  const small = reduced < 1 ? new OffscreenCanvas(Math.round(width * reduced), Math.round(height * reduced)) : null;
  const smallCtx = small?.getContext('2d');
  if (small) smallCtx.imageSmoothingQuality = 'high';
  const images = [];
  const encoder = await filmEncoder(width, height, plan.fps);
  await viewer.placeReady;
  viewer.renderPaused = true;
  viewer.settleEnvironment();
  renderer.domElement.style.visibility = 'hidden';
  try {
    // framing: the first and the last image (a flat model starts larger than it ends), seen from where the user looks
    viewer.poseRoot.rotation.y = 0;
    const box = new THREE.Box3();
    // the pose of the finished model, for every image; a hung model keeps its own
    const end = plan.at(1);
    const rests = hasSupport(end) && viewer.activePose?.mode !== 'hanging';
    const hold = rests ? await restAtEnd(basePoly, end) : null;
    for (const t of [0, 1]) {
      await showModel(viewer, basePoly, plan.at(t), hold);
      box.expandByObject(viewer.poseRoot);
    }
    // the box of the studio stays where the finished model puts it: a model floating above it changes its size as it grows
    viewer.boxHeld = true;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const dir = camera.position.clone().sub(viewer.controls.target).normalize();
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const dist = (sphere.radius / Math.sin(fov / 2)) * 1.0;
    camera.position.copy(sphere.center).addScaledVector(dir, dist);
    camera.lookAt(sphere.center);
    camera.aspect = aspect;
    camera.zoom = 1;
    camera.fov = fovForAspect(saved.fov, aspect);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);

    // the camera of the code at time t; target: auto looks at the middle of the first and the last image
    const moving = followCamera && (isFramed(program.camera) || cameraUsesTime(program));
    const held = autoFraming({ target: 'auto' }, { centre: sphere.center.toArray(), radius: sphere.radius },
      { fov: cameraAtTime(program.camera, 0).fov ?? saved.fov });
    const moveCamera = (t) => {
      const framing = cameraAtTime(program.camera, t);
      const lift = framing.target === 'auto' ? 0 : hold?.steadyY ?? 0;
      const { position, target, up } = cameraFromFraming(heldFraming(framing, held), { targetOffset: [0, lift, 0] });
      camera.position.fromArray(position);
      camera.up.fromArray(up);
      camera.lookAt(...target);
      camera.fov = fovForAspect(framing.fov ?? saved.fov, aspect);
      camera.updateProjectionMatrix();
    };

    const stopIfCancelled = () => {
      if (signal?.aborted) throw new DOMException(tr('Film annulé'), 'AbortError');
    };
    for (let i = 0; i < plan.frames; i++) {
      stopIfCancelled();
      onProgress(i + 1, plan.frames);
      const t = frameTime(i, plan.frames, Boolean(program.anim?.loop));
      const p = plan.at(t);
      await showModel(viewer, basePoly, p, hold);
      viewer.poseRoot.rotation.y = THREE.MathUtils.degToRad(turnAt(plan.turn, t));
      if (moving) moveCamera(t);
      if (studioUsesTime(program)) viewer.applyStudioDirectives(program, t);
      if (tracer) {
        await tracer.draw(camera, ctx, signal);
        stopIfCancelled();
      } else {
        renderer.setViewport(0, 0, width, height);
        renderer.render(viewer.scene, camera);
        // copied in the same task as the render: the WebGL canvas is cleared once shown
        ctx.drawImage(renderer.domElement, 0, 0);
      }
      await encoder.add(out);
      if (small) smallCtx.drawImage(out, 0, 0, small.width, small.height);
      images.push((small ?? out).transferToImageBitmap());
      onImage(images[i]);
      await new Promise((ok) => setTimeout(ok, 0)); // the page stays alive, the progress shows
    }
    await encoder.end();
  } catch (err) {
    images.forEach((b) => b.close());
    encoder.close();
    throw err;
  } finally {
    viewer.boxHeld = false;
    viewer.poseRoot.rotation.y = saved.turn;
    if (studioUsesTime(program)) viewer.applyStudioDirectives(program);
    camera.aspect = saved.aspect;
    camera.position.copy(saved.position);
    camera.quaternion.copy(saved.quaternion);
    camera.up.copy(saved.up);
    camera.fov = saved.fov;
    camera.zoom = saved.zoom;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(saved.ratio);
    renderer.setSize(saved.size.x, saved.size.y, false);
    renderer.domElement.style.visibility = '';
    viewer.renderPaused = false;
  }
  return { images, fps: plan.fps, mp4: (options) => encoder.finish(options) };
}

// ---------------------------------------------------------------- MP4 (H.264, else AV1), as in Ardoise à tresse

function levelH264(w, h) {
  const mb = Math.ceil(w / 16) * Math.ceil(h / 16);
  return mb <= 8192 ? '28' : mb <= 22080 ? '32' : '33';
}

function levelAV1(w, h) {
  const area = w * h;
  for (const [max, level] of [[147456, 0], [278784, 1], [665856, 4], [1065024, 5], [2359296, 8], [8912896, 12]]) {
    if (area <= max) return level;
  }
  return 16;
}

async function videoConfig(w, h, fps) {
  if (typeof VideoEncoder === 'undefined') throw new Error(tr('Ce navigateur ne sait pas fabriquer de vidéo'));
  const area = w * h;
  for (const profile of ['6400', '4D40', '42E0']) {
    const config = { codec: `avc1.${profile}${levelH264(w, h)}`, width: w, height: h, avc: { format: 'avc' },
      bitrate: Math.min(20e6, Math.max(3e6, Math.round(8e6 * area / 518400))), framerate: fps };
    if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, codec: 'h264', level: 0 };
  }
  const level = levelAV1(w, h);
  const config = { codec: `av01.0.${String(level).padStart(2, '0')}M.08`, width: w, height: h,
    bitrate: Math.max(2e6, Math.round(4e6 * area / 518400)), framerate: fps };
  if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, codec: 'av1', level };
  throw new Error(tr('Ce navigateur ne sait pas fabriquer de vidéo'));
}

/**
 * Encodes a film image by image: add(canvas) for each, end(), then finish({ holdMs, title }) gives the MP4 as a Blob, the last
 * image held `holdMs` (a player going back to the first image at the end leaves the finished model on screen a moment).
 * A browser that cannot encode says so in finish(): its film can still be watched.
 */
export async function filmEncoder(w, h, fps) {
  const chunks = [];
  const frameMs = 1000 / fps;
  const start = (i) => Math.round(i * frameMs);
  let description = null;
  let failure = null;
  let count = 0;
  let encoder = null;
  let codec;
  let level;
  try {
    const found = await videoConfig(w, h, fps);
    ({ codec, level } = found);
    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        chunks.push({ bytes, key: chunk.type === 'key', ts: chunk.timestamp });
        const d = meta?.decoderConfig?.description;
        if (!description && d) description = new Uint8Array(d instanceof ArrayBuffer ? d : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
      },
      error: (e) => { failure = e; },
    });
    encoder.configure(found.config);
  } catch (err) {
    failure = err;
  }
  const close = () => {
    if (encoder && encoder.state !== 'closed') encoder.close();
  };
  return {
    async add(canvas) {
      const i = count++;
      if (failure) return;
      try {
        const frame = new VideoFrame(canvas, { timestamp: start(i) * 1000, duration: (start(i + 1) - start(i)) * 1000 });
        encoder.encode(frame, { keyFrame: i % 48 === 0 });
        frame.close();
        while (!failure && encoder.encodeQueueSize > 6) await new Promise((ok) => setTimeout(ok, 0));
      } catch (err) {
        failure ??= err;
      }
    },
    /** No more images. */
    async end() {
      if (!failure) await encoder.flush().catch((err) => { failure ??= err; });
      close();
    },
    finish({ holdMs = 1000, title = '' } = {}) {
      if (failure) throw failure;
      chunks.sort((a, b) => a.ts - b.ts);
      return construitMP4({
        largeur: w, hauteur: h, niveau: level, codec, avcC: description,
        echantillons: chunks.map((c, i) => ({ octets: c.bytes, cle: c.key, duree: start(i + 1) - start(i) + (i === chunks.length - 1 ? holdMs : 0) })),
        mentions: { titre: title, commentaire: 'Polyhedra Studio' },
      });
    },
    close,
  };
}

// ---------------------------------------------------------------- the player

/**
 * A small player over the page: the images in order at fps, ▶/⏸, a slider, a loop; at the end it stays on the last
 * image. The arrow keys step image by image. While the film is computed, it shows each image as it comes
 * (showImage). Buttons ⬇ MP4 and ✕. Returns { el, setProgress(text), showImage(image), setImages(images, fps), close() }.
 * onDownload(): asked by ⬇ MP4; onPhoto(): by ◉ Photo quality, the same film traced ray by ray, meanwhile setBusy(true);
 * onFormat({ format, size }): another shape or size was chosen, `film` being the ones it opens with;
 * onCancel(): closed while the images are being computed.
 */
export function openFilmPlayer({ title = '', film = {}, onFormat = () => {}, onDownload = () => {}, onPhoto = () => {}, onCancel = () => {}, onClose = () => {}, onCode = null } = {}) {
  const el = document.createElement('div');
  el.className = 'film-overlay';
  el.innerHTML = `
    <div class="film-box" role="dialog" aria-modal="true">
      <div class="film-head"><span class="film-title"></span>
        <button type="button" class="film-close" title="${tr('Fermer')}">✕</button></div>
      <canvas class="film-canvas"></canvas>
      <div class="film-progress"></div>
      <div class="film-controls hidden">
        <button type="button" class="btn small film-play" data-act="play" title="${tr('Lire / pause (espace)')}">▶</button>
        <input type="range" class="film-slider" min="0" max="0" value="0" title="${tr('Aller à une image')}" />
        <span class="film-count"></span>
        <label class="toggle" title="${tr('Rejouer le film sans fin')}"><input type="checkbox" class="film-loop" /> ${tr('Boucle')}</label>
        <select class="film-format" title="${tr('Forme de l’image. Elle s’écrit dans le code (camera(format: …)), et le film se recalcule')}">
          <option value="square">${tr('Carré')}</option><option value="wide">${tr('Large')} 16:9</option><option value="tall">${tr('Vertical')} 9:16</option>
        </select>
        <select class="film-size" title="${tr('Plus petit côté de l’image, en pixels. Il s’écrit dans le code (FILM::size), et le film se recalcule ; en qualité photo, 1080 px prend environ deux fois plus de temps que 720')}"></select>
        <button type="button" class="btn small film-photo" title="${tr('Refaire ce film avec la lumière de ◉ Photo : ombres douces, vrais reflets, verre juste. Une à quelques secondes par image ; il faut une carte graphique')}">◉ ${tr('Qualité photo')}</button>
        <button type="button" class="btn small film-mp4" title="${tr('Télécharger le film en MP4 (calculé dans le navigateur)')}">⬇ MP4</button>
        <button type="button" class="btn small film-code" title="${tr('Écrire ce film dans le code du modèle, pour le modifier à la main (Annuler le défait)')}">✎ ${tr('Code du film')}</button>
      </div>
    </div>`;
  document.body.appendChild(el);
  el.querySelector('.film-title').textContent = title;
  const canvas = el.querySelector('.film-canvas');
  const ctx = canvas.getContext('2d');
  const fit = (w, h) => {
    if (canvas.width === w && canvas.height === h) return;
    [canvas.width, canvas.height] = [w, h];
    canvas.style.aspectRatio = `${w} / ${h}`;
    canvas.style.width = `min(86vw, ${((78 * w) / h).toFixed(2)}vh)`;
  };
  fit(...filmSize({ format: film.format }));
  const formatBox = el.querySelector('.film-format');
  const sizeBox = el.querySelector('.film-size');
  formatBox.value = film.format ?? 'square';
  const asked = film.size ?? DEFAULT_FILM_SIZE;
  for (const px of [...new Set([DEFAULT_FILM_SIZE, 1080, asked])].sort((a, b) => a - b)) sizeBox.add(new Option(`${px} px`, px));
  sizeBox.value = String(asked);
  for (const box of [formatBox, sizeBox]) {
    box.addEventListener('change', () => onFormat({ format: formatBox.value, size: Number(sizeBox.value) }));
  }
  const progress = el.querySelector('.film-progress');
  const controls = el.querySelector('.film-controls');
  const slider = el.querySelector('.film-slider');
  const count = el.querySelector('.film-count');
  const playBtn = el.querySelector('.film-play');
  const loopBox = el.querySelector('.film-loop');
  let images = [];
  let fps = 24;
  let index = 0;
  let playing = false;
  let startTime = 0;
  let startIndex = 0;
  let raf = 0;
  let closed = false;
  let busy = true; // images are being computed

  const show = (i) => {
    index = Math.max(0, Math.min(images.length - 1, i));
    if (images[index]) ctx.drawImage(images[index], 0, 0, canvas.width, canvas.height);
    slider.value = String(index);
    count.textContent = `${index + 1} / ${images.length}`;
  };
  const stop = () => {
    playing = false;
    cancelAnimationFrame(raf);
    playBtn.textContent = '▶';
  };
  const tick = (now) => {
    if (!playing) return;
    let i = startIndex + Math.floor(((now - startTime) / 1000) * fps);
    if (i >= images.length) {
      if (loopBox.checked) {
        startTime = now;
        startIndex = 0;
        i = 0;
      } else {
        show(images.length - 1);
        stop();
        return;
      }
    }
    if (i !== index) show(i);
    raf = requestAnimationFrame(tick);
  };
  const play = () => {
    if (!images.length) return;
    if (index >= images.length - 1) show(0); // at the end, ▶ starts again
    playing = true;
    playBtn.textContent = '⏸';
    startTime = performance.now();
    startIndex = index;
    raf = requestAnimationFrame(tick);
  };
  const close = () => {
    if (closed) return;
    closed = true;
    if (busy) onCancel();
    stop();
    document.removeEventListener('keydown', onKey);
    el.remove();
    images.forEach((b) => b.close());
    onClose();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    else if (busy || e.target.closest?.('select')) return;
    else if (e.key === ' ') { e.preventDefault(); playing ? stop() : play(); }
    else if (e.key === 'ArrowLeft') { stop(); show(index - 1); }
    else if (e.key === 'ArrowRight') { stop(); show(index + 1); }
  };
  document.addEventListener('keydown', onKey);
  el.querySelector('.film-close').addEventListener('click', close);
  el.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'play') playing ? stop() : play();
  });
  slider.addEventListener('input', () => { stop(); show(Number(slider.value)); });
  el.querySelector('.film-mp4').addEventListener('click', () => onDownload());
  const photoBtn = el.querySelector('.film-photo');
  photoBtn.addEventListener('click', () => onPhoto());
  // the standard film only: a film of the model's own is already in its code
  const codeBtn = el.querySelector('.film-code');
  if (onCode) {
    codeBtn.addEventListener('click', () => {
      close();
      onCode();
    });
  } else codeBtn.remove();

  return {
    el,
    setProgress(text) { progress.textContent = text || ''; progress.classList.toggle('hidden', !text); },
    showImage(image) {
      fit(image.width, image.height);
      ctx.drawImage(image, 0, 0);
    },
    /** New images are being computed; false without setImages(): the film there was comes back. */
    setBusy(value) {
      busy = value;
      stop();
      controls.classList.toggle('hidden', busy);
      if (!busy) show(index);
    },
    /** traced: the film in photo quality, the last one there is to ask for. */
    setImages(list, rate, { traced = false } = {}) {
      images.forEach((b) => b.close());
      images = list;
      busy = false;
      photoBtn.classList.toggle('hidden', traced);
      fps = rate;
      fit(list[0].width, list[0].height);
      slider.max = String(list.length - 1);
      controls.classList.remove('hidden');
      show(0);
      play();
    },
    close,
  };
}
