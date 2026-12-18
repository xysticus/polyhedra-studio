import './style.css';
import { loadCatalog, loadLocalPolyhedron, parseMcCooey, referencesOf } from './mccooey.js';
import { PolyPicker } from './polyPicker.js';
import { resolveCuts, resolveCutsNow } from './manifoldBuilder.js';
import { analyzeRuleActivity, buildPolyhedronMesh, summarizeProgram, workingPolyhedron } from './polyEngine.js';
import { morphTargetName, withMorphTarget } from './morph.js';
import { netRadius } from './unfold.js';
import { PRESETS, parseDSL } from './dsl.js';
import { findUnknownMotifs, registerCustomSvgMotif, registerMotifShapes } from './engraveMotifs.js';
import { findRuleBlocks, isProgramReplaced, isWholeProgram, joinRules, splitRules, withPolyhedron } from './ruleReserve.js';
import { faceRuleKeys } from './orientation.js';
import { faceAtPoint } from './facePick.js';
import { findIdleMaterialSettings } from './materialChecks.js';
import { PolyViewer } from './viewer.js';
import { DesignSubViewManager } from './designSubView.js';
import { computeGeometrySignature, computePose } from './poseSolver.js';
import { hasSupport, supportHold, supportPose } from './support.js';
import { SUPPORTED_LANGS, applyStaticI18n, getLang, onLangChange, setLang, t, tExtra, tr } from './i18n.js';
import { analyzePrintabilityAsync, buildWatertightManifoldAsync } from './manifoldClient.js';
import { downloadBlob, encodeGroupToGLB, exportGroupToGLB, exportGroupToOBJ, exportManifoldToSTL } from './exporters.js';
import { deleteSavedModel, listSavedModels, loadDraft, saveDraft, saveModel } from './storage.js';
import { VisualEditor } from './visualEditor.js';
import { serializeProgramToDSL, writeCameraInCode } from './visualSchema.js';
import { initMcpBridge } from './mcpBridge.js';
import { initPanelResize } from './panelResize.js';
import { LOOKS } from './newLooks.js';
import { ExamplePicker } from './examplePicker.js';
import { filmPlan, openFilmPlayer, renderFilm } from './film.js';
import { DEFAULT_FILM_SIZE, FILM_FORMATS, filmSize, fovForAspect, writeFilmLine } from './filmFormat.js';
import { filmCode } from './standardFilm.js';
import { TimeTracks } from './timeTracks.js';
import { stageFor } from './backgrounds.js';
import { cameraUsesTime, lightsAtTime, programUsesTime, stageAtTime, stageUsesTime, turnAt } from './timeExpr.js';
import { autoFraming, cameraAtTime, cameraFromFraming, DEFAULT_FOV, framingFromCamera, heldFraming, isFramed } from './cameraFraming.js';

const workspaceEl = document.querySelector('.workspace');
initPanelResize(workspaceEl);
const docTitleEl = document.getElementById('doc-title');
const savedSelect = document.getElementById('saved-select');
const btnSave = document.getElementById('btn-save');
const btnDeleteSave = document.getElementById('btn-delete-save');
const btnToggleCode = document.getElementById('btn-toggle-code');
const btnLoupeMode = document.getElementById('btn-loupe-mode');
const codeToggleGroupEl = document.getElementById('code-toggle-group');
const btnCloseCode = document.getElementById('btn-close-code');
const codeDrawerEl = document.getElementById('code-drawer');
const PRESET_KEEP_KEY = 'polyhedra_studio_preset_keep_v1';
// what a first visit shows, before any draft
const WELCOME_PRESET = 'catalan_glossy_8TruncatedTriakisOctahedron2';
const presetSelect = document.getElementById('preset-select');
const polyPickerHost = document.getElementById('poly-picker-host');
const catalogCount = document.getElementById('catalog-count');
const mccooeyFile = document.getElementById('mccooey-file');
const dslFile = document.getElementById('dsl-file');
const polyInfo = document.getElementById('poly-info');
const visualEditorLeftEl = document.getElementById('visual-editor-left');
const visualEditorRightEl = document.getElementById('visual-editor-right');
const codeEditor = document.getElementById('code-editor');
const codeReservePanel = document.getElementById('code-reserve-panel');
const codeReserveEditor = document.getElementById('code-reserve');
const codeReserveSummary = document.getElementById('code-reserve-summary');
const presetKeepCheck = document.getElementById('preset-keep');
const errorBox = document.getElementById('error-box');
const toggleVertices = document.getElementById('toggle-vertices');
const toggleWire = document.getElementById('toggle-wire');
const toggleFaces = document.getElementById('toggle-faces');
const toggleSmooth = document.getElementById('toggle-smooth');
const toggleAxes = document.getElementById('toggle-axes');
const toggleRenderColors = document.getElementById('toggle-render-colors');
const toggleNight = document.getElementById('toggle-night');
const toggleRotate = document.getElementById('toggle-rotate');
const toggleRenderFrame = document.getElementById('toggle-render-frame');
const toggleFreeRotate = document.getElementById('toggle-free-rotate');
const langSelect = document.getElementById('lang-select');
const btnTheme = document.getElementById('btn-theme');
const poseGroupEl = document.getElementById('pose-group');
const poseFreeRadio = document.getElementById('pose-free');
const poseHangingRadio = document.getElementById('pose-hanging');
const poseRingLabel = document.getElementById('pose-ring-label');
const poseRingCheck = document.getElementById('pose-ring');
const btnPoseRecalc = document.getElementById('btn-pose-recalc');
const btnDSL = document.getElementById('btn-dsl');
const btnSTL = document.getElementById('btn-stl');
const btnGLB = document.getElementById('btn-glb');
const btnOBJ = document.getElementById('btn-obj');
const btnPNG = document.getElementById('btn-png');
const btnPhoto = document.getElementById('btn-photo');
const btnFilm = document.getElementById('btn-film');
const timeBar = document.getElementById('time-bar');
const timeSlider = document.getElementById('time-slider');
const timePlay = document.getElementById('time-play');
const timeValue = document.getElementById('time-value');
const timeDuration = document.getElementById('time-duration');
const statusBar = document.getElementById('status-bar');
const printabilityBadge = document.getElementById('printability-badge');

const viewer = new PolyViewer(document.getElementById('viewport'));

const customPolyhedra = new Map();
let fullCatalog = { categories: [], entries: {}, totalCount: 0, isLocalMirror: false };
let currentMeshData = null;
let currentProgram = null;
let currentSummary = null;
let currentBasePoly = null;
let activeSavedId = null;
let activeDocName = null;
let cleanCodeSnapshot = '';
let debounceTimer = null;
let rafBuildId = null;
let buildSeq = 0;
// The time shown of an animated model (t from 0 to 1), kept while the code changes; and whether ▶ is playing it
let viewTime = 0;
let timeSteps = 95; // steps of the time slider: the images of the film, less one
let timePlaying = false;
let codeDrawerOpen = localStorage.getItem('polyhedra_studio_code_drawer_v1') === '1';

// The pose of the model on the socle or the table of its code, or null; and what holds it still over an animation
let restPose = null;
let restHold = null;
// How the view shows the model: 'free', as its code says, or 'hanging', computed on demand. activePoseData is the pose
// shown, resting or hanging
let poseMode = 'free';
let poseStale = false;
let activePoseData = null;
let poseGeoSignature = '';

function getPoseOptions() {
  return { withRing: Boolean(poseRingCheck.checked) };
}

function updatePoseUI() {
  poseFreeRadio.checked = poseMode === 'free';
  poseHangingRadio.checked = poseMode === 'hanging';

  poseGroupEl.classList.toggle('is-stale', poseStale && poseMode !== 'free');
  poseRingLabel.classList.toggle('hidden', poseMode !== 'hanging');
  poseRingCheck.disabled = poseStale;
  btnPoseRecalc.classList.toggle('hidden', !(poseStale && poseMode !== 'free'));
  // no free rotation round a hung model, which keeps its vertical (viewer.setPose turns it off)
  toggleFreeRotate.disabled = poseMode !== 'free';
  if (poseMode !== 'free') toggleFreeRotate.checked = false;
}

// The framing of camera(…), last put on the view: it is put again only when it changes (a model loaded, camera(…)
// edited, or the time of a camera that moves), so that the view stays free in between.
let appliedFramingSig = '';
// target: auto under a moving camera: measured once per program, so that it stays put while time goes by
let heldAuto = { program: null, framing: null };

function applyCameraFraming(program) {
  const cam = cameraAtTime(program?.camera, viewTime);
  viewer.setFov(cam.fov ?? DEFAULT_FOV);
  const framing = {};
  for (const key of ['azimuth', 'elevation', 'distance', 'position', 'target', 'roll']) {
    if (cam[key] !== undefined) framing[key] = cam[key];
  }
  const sig = Object.keys(framing).length ? JSON.stringify(framing) : '';
  if (sig === appliedFramingSig) {
    // the model was raised or lowered (a socle, a table): the camera of the code goes with it, and the view too
    const up = sig && poseMode === 'free' && framing.target !== 'auto' ? steadyHeight() - appliedLift : 0;
    if (Math.abs(up) > 1e-6 && appliedView) {
      const raise = ([x, y, z]) => [x, y + up, z];
      const { position, target } = viewer.getCameraState();
      viewer.setCameraView({ position: raise(position), target: raise(target) });
      appliedView = { ...appliedView, position: raise(appliedView.position), target: raise(appliedView.target) };
      appliedLift += up;
    }
    return;
  }
  appliedFramingSig = sig;
  // a hung model is framed by its pose: the framing waits for the free view
  if (!sig || poseMode !== 'free') return;
  if (framing.target === 'auto' && !(cameraUsesTime(program) && heldAuto.program === program)) {
    // measured before the turn of ANIM::turn, as the film does: the same framing at any moment
    const turn = viewer.poseRoot.rotation.y;
    viewer.poseRoot.rotation.y = 0;
    const measured = autoFraming({ target: 'auto' }, viewer.modelExtent(), { fov: viewer.camera.fov, aspect: viewer.camera.aspect });
    viewer.poseRoot.rotation.y = turn;
    heldAuto = { program, framing: measured };
  }
  // on a socle or a table, the target is measured from the centre of the model, as on the command line
  appliedLift = steadyHeight();
  viewer.setCameraView(cameraOfCode(framing));
  appliedView = viewer.getCameraState();
}

/** How high the centre of the model is, for the camera: the same at every moment of an animation (steadyY, support.js). */
const steadyHeight = () => activePoseData?.steadyY ?? activePoseData?.position.y ?? 0;
let appliedLift = 0;

/** { position, target, up } of camera(…) settings; those of target = auto were measured by applyCameraFraming(). */
const cameraOfCode = (framing) => cameraFromFraming(heldFraming(framing, heldAuto.framing), { targetOffset: [0, framing.target === 'auto' ? 0 : steadyHeight(), 0] });

/**
 * The picture of the photo, in the format of camera(…), as the film takes it: from the kept view at this moment, else
 * from the view as it is (what the render frame shows in it).
 */
function photoPicture(program) {
  const aspect = FILM_FORMATS[program.film?.format ?? 'square'];
  if (poseMode !== 'free' || !isFramed(program.camera)) {
    const { position, target, up } = viewer.getCameraState();
    return { position, target, up, aspect, fov: fovForAspect(viewer.camera.fov, aspect) };
  }
  const framing = cameraAtTime(program.camera, viewTime);
  return { ...cameraOfCode(framing), aspect, fov: fovForAspect(framing.fov ?? DEFAULT_FOV, aspect) };
}

// ---------------------------------------------------------------- the Camera part of the designer
let appliedView = null; // the view as the code last put it
// the render frame: what the film and the photo take, in the format of camera(…)
const placeFilmFrame = (program) => viewer.setFilmFrame(toggleRenderFrame.checked ? FILM_FORMATS[program?.film?.format ?? 'square'] : null);

const cameraOfView = {
  framing() {
    if (poseMode !== 'free') return null;
    const { position, target, up } = viewer.getCameraState();
    const lift = steadyHeight();
    const lower = ([x, y, z]) => [x, y - lift, z];
    return framingFromCamera({ position: lower(position), target: lower(target), up });
  },
  moved() {
    if (!appliedView) return false;
    const { position, target, up } = viewer.getCameraState();
    const gap = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
    return Math.max(gap(position, appliedView.position), gap(target, appliedView.target)) > 0.01 * appliedView.distance || gap(up, appliedView.up) > 0.01;
  },
  goBack() {
    appliedFramingSig = '';
    applyCameraFraming(currentProgram);
    visualEditor.viewMoved();
  },
};

// once the view has come to rest after a gesture
let viewRest = 0;
for (const type of ['pointerup', 'wheel', 'keyup']) {
  document.getElementById('viewport').addEventListener(type, () => {
    clearTimeout(viewRest);
    viewRest = setTimeout(() => visualEditor.viewMoved(), 400);
  }, { passive: true });
}

// Recentrer: the camera keeps its angles and looks at the middle of the model, from a distance that holds it all
function recenterView() {
  const { azimuth, elevation, roll } = framingFromCamera(viewer.getCameraState());
  const framing = autoFraming({ azimuth, elevation, roll, target: 'auto' }, viewer.modelExtent(), { fov: viewer.camera.fov, aspect: viewer.camera.aspect });
  viewer.setCameraView(cameraFromFraming(framing));
}

// A net is much wider than its polyhedron: the view stands back once, when a model starts to unfold, unless the code
// says where the camera is
function holdTheNet(basePoly, program) {
  const { target, distance, position } = program.camera ?? {};
  if (poseMode !== 'free' || target !== undefined || distance !== undefined || position !== undefined) return;
  const { azimuth, elevation, roll } = framingFromCamera(viewer.getCameraState());
  const extent = viewer.modelExtent();
  if (!extent) return;
  const radius = Math.max(extent.radius, netRadius(workingPolyhedron(basePoly, { ...program, time: 1 }), { centred: !hasSupport(program) }));
  const framing = autoFraming({ azimuth, elevation, roll, target: 'auto' }, { ...extent, radius }, { fov: viewer.camera.fov, aspect: viewer.camera.aspect });
  viewer.setCameraView(cameraFromFraming(framing));
}

function clearPoseToFree() {
  poseMode = 'free';
  poseStale = false;
  activePoseData = restPose;
  poseGeoSignature = '';
  viewer.setPose(activePoseData);
  updatePoseUI();
}

function hangModel() {
  if (!currentMeshData || !currentProgram) return;
  poseMode = 'hanging';
  setStatus(t('statusComputingPose'));

  // Defer one frame so the status bar updates before convex hull computation
  requestAnimationFrame(() => {
    try {
      activePoseData = computePose(currentMeshData, currentProgram, 'hanging');
      poseStale = false;
      poseGeoSignature = computeGeometrySignature(currentProgram);
      viewer.setPose(activePoseData, getPoseOptions());
      updatePoseUI();
      schedulePrintabilityCheck({ delayMs: 250 });
      setStatus(t('statusPoseHanging', { ms: activePoseData.computeMs.toFixed(1) }));
    } catch (err) {
      showError(`Calcul de pose : ${err.message}`);
      clearPoseToFree();
    }
  });
}

function setCodeDrawerOpen(open) {
  codeDrawerOpen = Boolean(open);
  localStorage.setItem('polyhedra_studio_code_drawer_v1', codeDrawerOpen ? '1' : '0');
  codeDrawerEl.classList.toggle('hidden', !codeDrawerOpen);
  codeToggleGroupEl.classList.toggle('hidden', codeDrawerOpen);
  workspaceEl.classList.toggle('has-code', codeDrawerOpen);
  btnToggleCode.classList.toggle('is-active', codeDrawerOpen);
  btnToggleCode.setAttribute('aria-pressed', String(codeDrawerOpen));
  requestAnimationFrame(() => viewer.resize());
}

btnToggleCode.addEventListener('click', () => setCodeDrawerOpen(!codeDrawerOpen));
btnCloseCode.addEventListener('click', () => setCodeDrawerOpen(false));

// The code pane shows the rules used by the current polyhedron; the others wait in the
// folded reserve. getCode() is always the whole program.
let distributedFor = null;

function getCode() {
  return joinRules(codeEditor.value, codeReserveEditor.value);
}

function setReserve(text) {
  codeReserveEditor.value = text;
  const blocks = findRuleBlocks(text);
  codeReservePanel.classList.toggle('hidden', !text.trim());
  codeReserveSummary.textContent = t('codeReserve', {
    n: blocks.length,
    rules: blocks.map((b) => b.label).join(', '),
  });
  codeReserveEditor.rows = Math.min(18, text.split('\n').length + 1);
}

let lastMainCode = '';
let droppedReserve = ''; // given back by an undo

function setMainCode(text) {
  codeEditor.value = text;
  lastMainCode = text;
}

/** The program of the main pane is being replaced: the reserve belonged to the old one. */
function dropReserve() {
  if (!codeReserveEditor.value) return;
  droppedReserve = codeReserveEditor.value;
  setReserve('');
}

function setCode(code) {
  hideUndoLook();
  droppedReserve = '';
  setMainCode(code);
  setReserve('');
  distributeRules();
}

function polyhedronKey(program) {
  return `${program.base}|${program.dual}|${JSON.stringify(program.morph)}`;
}

/** Split the code between both panes. No-op while it is invalid or its polyhedron not loaded yet. */
function distributeRules() {
  distributedFor = null;
  if (!currentProgram || !currentSummary) return;
  const code = getCode();
  let program;
  try {
    program = parseDSL(code);
  } catch {
    return;
  }
  if (polyhedronKey(program) !== polyhedronKey(currentProgram)) return;
  distributedFor = polyhedronKey(program);

  const wasClean = cleanCodeSnapshot !== '' && code.trim() === cleanCodeSnapshot.trim();
  const { main, reserve } = splitRules(code, analyzeRuleActivity(program, currentSummary).inactiveKeys);
  if (codeEditor.value !== main) {
    const { selectionStart, selectionEnd, scrollTop } = codeEditor;
    setMainCode(main);
    codeEditor.setSelectionRange(selectionStart, selectionEnd);
    codeEditor.scrollTop = scrollTop;
  }
  if (codeReserveEditor.value !== reserve) setReserve(reserve);
  if (wasClean) cleanCodeSnapshot = getCode();
  updateDocTitle();
}

function updateDocTitle() {
  const displayName = activeDocName || t('draft');
  const isDirty = cleanCodeSnapshot !== '' && getCode().trim() !== cleanCodeSnapshot.trim();
  const label = isDirty ? `${displayName} •` : displayName;
  docTitleEl.textContent = label;
  docTitleEl.classList.toggle('is-dirty', isDirty);
  docTitleEl.title = isDirty
    ? t('docTitleDirty', { name: displayName })
    : t('docTitleClean', { name: displayName });
  document.title = `${label} — Polyhedra Studio`;
}

let inspectMode = false;
let lockedFocusRuleKey = null;
let viewportHoverRuleKey = null;

function syncViewerFocus({ scrollDesigner = false } = {}) {
  const effective = lockedFocusRuleKey || (inspectMode ? viewportHoverRuleKey : null);
  viewer.setFocusRule(effective);
  visualEditor.setHighlightedRule(effective, { scroll: scrollDesigner });
}

function setInspectMode(enabled) {
  inspectMode = Boolean(enabled);
  viewer.setInspectMode(inspectMode);
  if (btnLoupeMode) {
    btnLoupeMode.classList.toggle('is-active', inspectMode);
    btnLoupeMode.setAttribute('aria-pressed', String(inspectMode));
  }
  if (!inspectMode) {
    lockedFocusRuleKey = null;
    viewportHoverRuleKey = null;
    visualEditor?.setLockedFocus(null);
    syncViewerFocus();
  }
}

btnLoupeMode?.addEventListener('click', () => {
  setInspectMode(!inspectMode);
});

viewer.onMeshHover = (ruleKey) => {
  if (!inspectMode) return;
  viewportHoverRuleKey = ruleKey;
  syncViewerFocus({ scrollDesigner: Boolean(ruleKey && !lockedFocusRuleKey) });
};

viewer.onMeshClick = (ruleKey, point) => {
  // on a face, the inspector also tells which one it is
  const face = ruleKey?.startsWith('face:') ? faceAtPoint(currentMeshData, point, ruleKey) : null;
  if (ruleKey) visualEditor.select(ruleKey, null, { reveal: true, face });
  if (!inspectMode) return;
  if (lockedFocusRuleKey !== null) {
    lockedFocusRuleKey = null;
    visualEditor.setLockedFocus(null);
    syncViewerFocus();
    return;
  }
  if (ruleKey) {
    lockedFocusRuleKey = ruleKey;
    visualEditor.setLockedFocus(ruleKey);
    syncViewerFocus({ scrollDesigner: true });
  }
};

const designSubViews = new DesignSubViewManager(document.querySelector('.viewport-wrap'), {
  onParamChange(updatedProgram, { commit }) {
    const dsl = serializeProgramToDSL(updatedProgram);
    setCode(dsl);
    saveDraft(dsl);
    updateDocTitle();

    if (rafBuildId !== null) cancelAnimationFrame(rafBuildId);
    rafBuildId = requestAnimationFrame(() => {
      rafBuildId = null;
      applyProgramToScene(updatedProgram, { syncVisual: Boolean(commit) });
    });
  },
  onWindowsChange(openKeys) {
    visualEditor?.setOpenSubViews(openKeys);
  },
});

// Theme management (respects OS/browser prefers-color-scheme by default, persisted in localStorage)
const THEME_KEY = 'polyhedra_studio_theme_v1';
const mediaLight = window.matchMedia?.('(prefers-color-scheme: light)');
let currentTheme =
  localStorage.getItem(THEME_KEY) || (mediaLight?.matches ? 'light' : 'dark');

function applyTheme(theme, persist = false) {
  currentTheme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = currentTheme;
  btnTheme.textContent = currentTheme === 'light' ? '☾' : '☀';
  viewer.setTheme(currentTheme);
  designSubViews.setTheme(currentTheme);
  if (persist) {
    try { localStorage.setItem(THEME_KEY, currentTheme); } catch { /* ignore */ }
  }
}

btnTheme.addEventListener('click', () => {
  applyTheme(currentTheme === 'light' ? 'dark' : 'light', true);
});
mediaLight?.addEventListener?.('change', (e) => {
  if (!localStorage.getItem(THEME_KEY)) {
    applyTheme(e.matches ? 'light' : 'dark', false);
  }
});

// Language selector (auto-detects browser language by default, persisted in localStorage)
for (const lang of SUPPORTED_LANGS) {
  const opt = document.createElement('option');
  opt.value = lang.code;
  opt.textContent = lang.label;
  langSelect.appendChild(opt);
}
langSelect.value = getLang();
langSelect.addEventListener('change', () => setLang(langSelect.value));

onLangChange(() => {
  applyStaticI18n();
  refreshPresetLabels();
  updateDocTitle();
  setReserve(codeReserveEditor.value);
  if (lastPrintabilityResult) renderPrintabilityBadge(lastPrintabilityResult);
  refreshSavedSelect(activeSavedId);
  polyPicker.refreshI18n();
  examplePicker.refreshI18n();
  designSubViews.refreshI18n();
  if (currentProgram && currentSummary) {
    visualEditor.render(currentProgram, currentSummary);
    rebuild(); // status bar and error message
  }
});

/** A program changed by the visual editor or by the tracks: its code, then the view. */
let designerStale = false; // a change of structure waits to be drawn in the designer
function changeProgram(updatedProgram, { structureChanged }) {
  designerStale ||= structureChanged;
  const dsl = serializeProgramToDSL(updatedProgram);
  setCode(dsl);
  saveDraft(dsl);
  updateDocTitle();

  if (rafBuildId !== null) cancelAnimationFrame(rafBuildId);
  rafBuildId = requestAnimationFrame(() => {
    rafBuildId = null;
    const syncVisual = designerStale;
    designerStale = false;
    applyProgramToScene(updatedProgram, { syncVisual });
  });
}

/** A setting was animated (`id`, its track) or fixed again. */
function changeAnimation(program, id) {
  // a first animation: the view stays on the model as it was, which is the end
  if (id && currentProgram && !isAnimated(currentProgram)) setViewTime(1);
  trackToShow = id;
  changeProgram(program, { structureChanged: true });
}
let trackToShow = null;

const visualEditor = new VisualEditor(visualEditorLeftEl, visualEditorRightEl, {
  onProgramChange: changeProgram,
  onSelect(selection) {
    if (currentProgram) timeTracks.update(currentProgram, selection);
  },
  onAnimate: changeAnimation,
  onShowTrack(id) {
    timeTracks.reveal(id);
  },
  camera: cameraOfView,
  onPickPolyhedron(request) {
    polyPicker.pick(request);
  },
  onRuleFocus(ruleKey) {
    lockedFocusRuleKey = ruleKey;
    if (ruleKey && !inspectMode) {
      setInspectMode(true);
    }
    syncViewerFocus();
  },
  onBeforeLook() {
    codeBeforeLook = getCode();
    newLookVeil.classList.add('hidden');
  },
  onLook(look) {
    undoLookCode = codeBeforeLook;
    document.getElementById('undo-toast-text').textContent = t(`lookDone_${LOOKS[look]}`);
    undoToast.classList.remove('hidden');
  },
  onLookHintClose() {
    newLookVeil.classList.add('hidden');
  },
  onOpInteract(target) {
    if (!currentBasePoly || !currentProgram) return;
    if (target?.toggleSubView) {
      designSubViews.toggle(currentBasePoly, currentProgram, target);
    } else if (target?.openSubView && designSubViews.windows.has(target.ruleKey)) {
      designSubViews.open(currentBasePoly, currentProgram, target);
    }
  },
});

// Populate presets
for (const p of PRESETS) {
  const opt = document.createElement('option');
  opt.value = p.id;
  let parent = presetSelect;
  if (p.group) {
    parent = [...presetSelect.children].find((el) => el.dataset.group === p.group);
    if (!parent) {
      parent = document.createElement('optgroup');
      parent.dataset.group = p.group;
      presetSelect.appendChild(parent);
    }
  }
  parent.appendChild(opt);
}

function refreshPresetLabels() {
  for (const el of presetSelect.querySelectorAll('optgroup')) el.label = tr(el.dataset.group);
  for (const opt of presetSelect.options) {
    const preset = PRESETS.find((p) => p.id === opt.value);
    if (!preset) continue;
    if (opt.textContent && activeDocName === opt.textContent) activeDocName = tr(preset.label);
    opt.textContent = tr(preset.label);
  }
}
refreshPresetLabels();

// The examples window: its choice goes through presetSelect, hidden
const examplePicker = new ExamplePicker(document.getElementById('example-picker-host'), presetSelect);

function refreshSavedSelect(selectedId = activeSavedId) {
  const saves = listSavedModels();
  savedSelect.innerHTML = '';

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent =
    saves.length > 0 ? t('myModelsCount', { n: saves.length }) : t('noSaves');
  savedSelect.appendChild(placeholder);

  for (const s of saves) {
    const opt = document.createElement('option');
    opt.value = s.id;
    const dateStr = new Date(s.updatedAt).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    opt.textContent = `${s.name} (${dateStr})`;
    savedSelect.appendChild(opt);
  }

  if (selectedId && saves.some((s) => s.id === selectedId)) {
    savedSelect.value = selectedId;
    activeSavedId = selectedId;
  } else {
    savedSelect.value = '';
    activeSavedId = null;
  }
  btnDeleteSave.disabled = !activeSavedId;
}

const newLookVeil = document.getElementById('new-look-veil');
const undoToast = document.getElementById('undo-toast');
let undoLookCode = null;
let codeBeforeLook = null; // undoLookCode is cleared by the setCode() of the change itself

/** Grey the interface out around the Faces section and its looks (true), or stop (false). */
function showNewLookHint(on) {
  newLookVeil.classList.toggle('hidden', !on);
  visualEditor.setLookHint(on);
}
newLookVeil.addEventListener('click', () => showNewLookHint(false));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') showNewLookHint(false);
});

function hideUndoLook() {
  undoLookCode = null;
  undoToast.classList.add('hidden');
}
document.getElementById('btn-undo-look').addEventListener('click', () => {
  const code = undoLookCode;
  hideUndoLook();
  if (code === null) return;
  setCode(code);
  saveDraft(code);
  updateDocTitle();
  rebuild();
});

/** No face rule of the program matches a face of the polyhedron just opened. */
function hasNoFaceRule() {
  if (!currentProgram || !currentSummary || currentProgram.hideBody) return false;
  const { inactiveKeys } = analyzeRuleActivity(currentProgram, currentSummary);
  return faceRuleKeys(currentProgram.faceRules).every((key) => inactiveKeys.has(key));
}

async function selectBasePolyhedron(id) {
  if (!id) return;
  if (/^\s*POLYHEDRA::base\s*=/im.test(codeEditor.value)) {
    setMainCode(codeEditor.value.replace(/^(\s*POLYHEDRA::base\s*=\s*)[^\s\n;]+/im, `$1${id}`));
  } else if (/^\s*base\s*:/im.test(codeEditor.value)) {
    setMainCode(codeEditor.value.replace(/^\s*base\s*:\s*[^\s\n;]+/im, `POLYHEDRA::base = ${id}`));
  } else {
    setMainCode(`POLYHEDRA::base = ${id}\n\n${codeEditor.value}`);
  }
  hideUndoLook();
  saveDraft(getCode());
  updateDocTitle();
  await rebuild();
  if (currentProgram?.base === id) showNewLookHint(hasNoFaceRule());
}

const polyPicker = new PolyPicker(polyPickerHost, {
  onSelect(id) {
    selectBasePolyhedron(id);
  },
});

function showError(msg) {
  errorBox.classList.remove('is-hint');
  if (!msg) {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  } else {
    errorBox.classList.remove('hidden');
    errorBox.textContent = tr(msg);
  }
}

/** Settings that do nothing, one per line, in the same box as the errors but quieter; an error wins. */
function showHints(lines) {
  if (!lines.length || !errorBox.classList.contains('hidden')) return;
  errorBox.classList.remove('hidden');
  errorBox.classList.add('is-hint');
  errorBox.textContent = lines.map((l) => tr(l)).join('\n');
}

function setStatus(msg) {
  statusBar.textContent = tr(msg);
}

// Live facts about the STL mesh (closed volume, pieces, cavities, crossing triangles)
let printabilityTimer = null;
let printabilitySeq = 0;
let lastPrintabilityKey = '';
let lastPrintabilityResult = null;
let isSliderDragging = false;
let pendingPrintabilityAfterDrag = false;

window.addEventListener(
  'pointerdown',
  (e) => {
    const target = e.target;
    if (
      target instanceof HTMLElement &&
      (target.matches('input[type="range"]') ||
        target.closest('.subview-canvas') ||
        target.closest('#viewport'))
    ) {
      isSliderDragging = true;
      if (printabilityTimer !== null) {
        clearTimeout(printabilityTimer);
        printabilityTimer = null;
        pendingPrintabilityAfterDrag = true;
      }
    }
  },
  true
);

const endSliderDrag = () => {
  if (!isSliderDragging) return;
  isSliderDragging = false;
  if (pendingPrintabilityAfterDrag) {
    pendingPrintabilityAfterDrag = false;
    schedulePrintabilityCheck({ delayMs: 250 });
  }
};
window.addEventListener('pointerup', endSliderDrag, true);
window.addEventListener('pointercancel', endSliderDrag, true);

function renderPrintabilityBadge(state) {
  if (!printabilityBadge) return;
  printabilityBadge.classList.remove('is-checking', 'is-ok', 'is-warn', 'is-fail');

  if (!state || state.checking) {
    printabilityBadge.classList.add('is-checking');
    printabilityBadge.innerHTML = `<span class="pb-chip is-muted">${t('pbAnalyzing')}</span>`;
    printabilityBadge.title = t('pbAnalyzingTitle');
    visualEditor.setModelStats({ printHtml: printabilityBadge.innerHTML });
    return;
  }

  // facts that MeshLab or a slicer can check, no verdict (docs/etude-export-stl.md)
  const chip = (cls, text) => `<span class="pb-chip ${cls}">${text}</span>`;
  const n = (x) => x.toLocaleString(getLang());
  const chips = [
    state.closed
      ? chip('is-pass', t('pbClosed'))
      : state.looseTriangles
        ? chip('is-fail', t('pbLoose', { n: n(state.looseTriangles) }))
        : chip('is-fail', `✕ ${tr(state.reason || '')}`), // nothing could be built: the error
  ];
  if (state.closed) chips.push(chip('', state.componentCount === 1 ? t('pbPiece') : t('pbPieces', { n: n(state.componentCount) })));
  if (state.cavityCount) chips.push(chip('is-warn', state.cavityCount === 1 ? t('pbCavity') : t('pbCavities', { n: n(state.cavityCount) })));
  if (state.crossingTriangles) chips.push(chip('is-fail', t('pbCrossing', { n: n(state.crossingTriangles) })));

  printabilityBadge.classList.add(state.closed && !state.crossingTriangles ? 'is-ok' : 'is-fail');
  printabilityBadge.innerHTML = chips.join('<span class="pb-sep"></span>');
  visualEditor.setModelStats({ printHtml: printabilityBadge.innerHTML });
  printabilityBadge.title = `${t('pbFactsTitle')}\n\n(${t('pbClickRetry')})`;
}

function schedulePrintabilityCheck({ delayMs = 900, force = false } = {}) {
  if (!printabilityBadge || !currentMeshData || !currentProgram) return;
  if (isSliderDragging && !force) {
    pendingPrintabilityAfterDrag = true;
    clearTimeout(printabilityTimer);
    return;
  }
  const poseOpts = getPoseOptions();
  const poseActive = !poseStale && activePoseData ? activePoseData.mode : 'free';
  const key = [
    computeGeometrySignature(currentProgram),
    poseActive,
    poseActive === 'resting' ? computeGeometrySignature({ block: currentProgram.socle }) : '',
    poseActive === 'hanging' && poseOpts.withRing ? 'ring' : '',
  ].join('|');

  if (!force && key === lastPrintabilityKey && lastPrintabilityResult) {
    return;
  }
  clearTimeout(printabilityTimer);
  printabilityTimer = null;
  const seq = ++printabilitySeq;
  renderPrintabilityBadge({ checking: true });

  const meshSnap = currentMeshData;
  const progSnap = currentProgram;
  const poseSnap = !poseStale ? activePoseData : null;
  const diameterMM = progSnap.stl?.size ?? 80;

  printabilityTimer = setTimeout(async () => {
    printabilityTimer = null;
    const result = await analyzePrintabilityAsync(meshSnap, progSnap, {
      diameterMM,
      poseData: poseSnap,
      poseOptions: poseOpts,
    });
    if (!result || seq !== printabilitySeq) return;
    lastPrintabilityKey = key;
    lastPrintabilityResult = result;
    renderPrintabilityBadge(result);
  }, delayMs);
}

printabilityBadge?.addEventListener('click', () => {
  schedulePrintabilityCheck({ delayMs: 0, force: true });
});

async function resolvePolyhedron(id) {
  if (customPolyhedra.has(id)) return customPolyhedra.get(id);
  return loadLocalPolyhedron(id);
}

/** The polyhedron of a program, with the one that its POLYHEDRA::morph goes to. */
async function resolveBase(program) {
  const target = morphTargetName(program);
  const [base, to] = await Promise.all([resolvePolyhedron(program.base), target && resolvePolyhedron(target)]);
  return withMorphTarget(base, to);
}

/** Works that a polyhedron comes from, with their links, under its description. */
function showReferences(refs) {
  if (!refs.length) return;
  const box = document.createElement('div');
  box.className = 'poly-refs';
  box.append(`${tExtra('refPrefix')} :`);
  const list = document.createElement('ul');
  for (const { text, url } of refs) {
    const item = document.createElement(url ? 'a' : 'span');
    item.textContent = text;
    if (url) Object.assign(item, { href: url, target: '_blank', rel: 'noreferrer', className: 'ext-link' });
    const li = document.createElement('li');
    li.append(item);
    list.append(li);
  }
  box.append(list);
  polyInfo.append(box);
}

async function applyProgramToScene(program, { syncVisual = true } = {}) {
  const t0 = performance.now();
  const seq = ++buildSeq;
  try {
    showError(null);
    const basePoly =
      currentBasePoly && currentProgram?.base === program.base && morphTargetName(currentProgram) === morphTargetName(program)
        ? currentBasePoly
        : await resolveBase(program);
    if (seq !== buildSeq) return; // a newer build started while the polyhedron was loading

    const summary = summarizeProgram(basePoly, program);
    currentSummary = summary;

    const faceBadges = summary.faceTypes
      .map((ft) => `<strong>${ft.count}× face(${ft.sides})</strong>`)
      .join(' · ');
    const edgeBadges = (summary.edgeTypes || [])
      .map((et) => {
        const lenPart = et.lengthClass ? `, len:${et.lengthClass}` : '';
        return `<strong>${et.count}× edges(${et.faceSides[0]},${et.faceSides[1]}${lenPart})</strong>`;
      })
      .join(' · ');
    const vertexBadges = (summary.vertexTypes || [])
      .map((vt) => {
        const sel = vt.needsFaceConfig ? vt.faceSides.join(',') : vt.degree;
        return `<strong>${vt.count}× vertices(${sel})</strong>`;
      })
      .join(' · ');
    polyInfo.innerHTML =
      `${summary.name}<br/>` +
      `${faceBadges}` +
      (edgeBadges ? `<br/>${edgeBadges}` : ` · ${summary.edgeCount} ${tExtra('edgesUnit')}`) +
      (vertexBadges ? `<br/>${vertexBadges}` : ` · ${summary.vertexCount} ${tExtra('verticesUnit')}`);
    showReferences(referencesOf(fullCatalog, program.base));

    const mcLink = document.getElementById('mccooey-link');
    if (mcLink && fullCatalog.entries?.[program.base]) {
      mcLink.href = `https://dmccooey.com/polyhedra/${program.base}.html`;
      mcLink.title = `Fiche Visual Polyhedra (David I. McCooey) — ${summary.name}`;
    }

    polyPicker.setSelected(program.base);

    const animated = isAnimated(program);
    const uncut = buildPolyhedronMesh(basePoly, animated ? { ...program, time: viewTime } : program);
    const meshData = resolveCutsNow(uncut) ?? (await resolveCuts(uncut));
    const hold = await supportHold(basePoly, program);
    const rest = await supportPose(meshData, animated ? { ...program, time: viewTime } : program, hold);
    if (seq !== buildSeq) return; // a newer build started while Manifold was loading
    if (viewer.faceMode !== 'none') {
      const isSmooth =
        viewer.smoothOverride !== null
          ? viewer.smoothOverride
          : Boolean(program.blender?.smooth ?? program.smooth);
      toggleFaces.checked = !isSmooth;
      toggleSmooth.checked = isSmooth;
      viewer.faceMode = isSmooth ? 'smooth' : 'flat';
    }
    viewer.setModel(meshData, program);
    [restPose, restHold] = [rest, hold];
    if (poseMode === 'free') activePoseData = rest;
    else if (poseStale || computeGeometrySignature(program) !== poseGeoSignature) {
      // a hung model keeps its pose while only its colours change; otherwise it waits to be hung again
      poseStale = true;
      activePoseData = null;
    }
    // the camera of the code goes with the model by itself (applyCameraFraming)
    viewer.setPose(activePoseData, getPoseOptions(), { follows: !isFramed(program.camera) || program.camera.target === 'auto' });
    updatePoseUI();
    turnModel(program);
    viewer.applyStudioDirectives(program);
    applyCameraFraming(program);
    placeFilmFrame(program);
    if (program.unfold && !currentProgram?.unfold) holdTheNet(basePoly, program);

    currentMeshData = meshData;
    currentBasePoly = basePoly;
    currentProgram = program;
    if (distributedFor !== polyhedronKey(program)) distributeRules();

    if (syncVisual) {
      visualEditor.render(program, summary);
    } else visualEditor.viewMoved();
    // a rule now applies to faces of the polyhedron: the screen is no longer empty
    if (!newLookVeil.classList.contains('hidden') && !hasNoFaceRule()) showNewLookHint(false);
    designSubViews.updateAll(basePoly, program);
    visualEditor.setModelStats({ size: modelSize(meshData, program) });

    setStatus(statusLine(meshData, performance.now() - t0));
    showTimeBar(program, animated);
    const unknown = findUnknownMotifs(program);
    if (meshData.cutFailed) showError(tr('Découpe impossible : begin(subtract) demande une forme fermée.'));
    if (unknown.length) showError(`${tExtra('unknownMotif')} ${unknown.join(', ')}`);
    showHints(findIdleMaterialSettings(program));
    schedulePrintabilityCheck();
  } catch (err) {
    if (seq !== buildSeq) return;
    showError(err.message || String(err));
    setStatus(t('statusBuildError'));
  }
}

/**
 * Bottom line of the 3D view: the separate pieces made by the operations, on the faces, the edges and the
 * vertices (before they are joined for printing), and the size of the mesh in triangles.
 */
function statusLine(meshData, ms) {
  const lists = [meshData, ...(meshData.solids || []), ...(meshData.edgeSolids || []), ...(meshData.vertexSolids || [])];
  const triangles = lists.reduce((n, l) => n + (l.faces || []).reduce((k, f) => k + (f.parts > 1 ? 2 * f.parts : Math.max(0, f.indices.length - 2)), 0), 0);
  const count = (solids) => (solids || []).filter((s) => s.booleanOp !== 'subtract').length;
  const pieces = [
    [count(meshData.solids), 'statusOnFaces'],
    [count(meshData.edgeSolids), 'statusOnEdges'],
    [count(meshData.vertexSolids), 'statusOnVertices'],
  ].filter(([n]) => n > 0).map(([n, key]) => t(key, { n }));
  return [
    meshData.name,
    ...(pieces.length ? [t('statusPieces', { list: pieces.join(', ') })] : []),
    t('statusTriangles', { n: triangles.toLocaleString(getLang()) }),
    `${ms.toFixed(1)} ms`,
  ].join(' · ');
}

/** Width × height × depth of the printed model. */
function modelSize(meshData, program) {
  const lists = [meshData, ...(meshData.solids || []), ...(meshData.edgeSolids || []), ...(meshData.vertexSolids || [])];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let radius = 0;
  for (const { vertices, faces, booleanOp } of lists) {
    if (booleanOp === 'subtract') continue;
    for (const i of new Set((faces || []).flatMap((f) => f.indices))) {
      const v = vertices[i];
      radius = Math.max(radius, Math.hypot(...v));
      v.forEach((x, k) => {
        min[k] = Math.min(min[k], x);
        max[k] = Math.max(max[k], x);
      });
    }
  }
  if (!radius) return '';
  const scale = (program.stl?.size ?? 80) / 2 / radius;
  return `${max.map((x, k) => Math.round((x - min[k]) * scale)).join(' × ')} mm`;
}

// ---------------------------------------------------------------- the time of an animation

/** True when the model is animated: t in a parameter, or an ANIM:: directive. */
function isAnimated(program) {
  return programUsesTime(program) || Object.keys(program.anim || {}).length > 0;
}

/** The length of the film, in seconds. */
const filmSeconds = (program) => (program.anim?.frames ?? 96) / (program.anim?.fps ?? 24);
const shortSeconds = (program) => `${Number(filmSeconds(program).toFixed(2))} s`;

function showTimeLabel() {
  timeValue.textContent = `t = ${viewTime.toFixed(2)}`;
  if (currentProgram) timeValue.title = `${(viewTime * filmSeconds(currentProgram)).toFixed(2)} s`;
  timeTracks.setTime(viewTime);
}

/** The model turned on itself (ANIM::turn) as it is at the time shown; a model without animation is not turned. */
function turnModel(program) {
  viewer.poseRoot.rotation.y = (Math.PI / 180) * turnAt(program.anim?.turn ?? 0, viewTime);
}

/** The slider under the view, for an animated model only: one step per image of its film. */
function showTimeBar(program, animated) {
  timeBar.classList.toggle('hidden', !animated);
  if (!animated) {
    viewTime = 0; // the next animated model starts at its beginning
    viewer.time = viewTime;
    return;
  }
  const frames = program.anim?.frames ?? 96;
  // rounded down: a step a hair too long (1/11) puts the last image past 1, where the slider cannot go
  timeSteps = Math.max(1, frames - 1);
  timeSlider.step = String(Math.floor(1e9 / timeSteps) / 1e9);
  if (!timePlaying) timeSlider.value = String(viewTime);
  if (document.activeElement !== timeDuration) timeDuration.value = shortSeconds(program);
  showTimeLabel();
  timeTracks.update(program, visualEditor.selection);
  if (trackToShow) timeTracks.reveal(trackToShow);
  trackToShow = null;
}

/** Another moment, without building the model: what follows does. */
function setViewTime(t) {
  timePlaying = false;
  viewTime = t;
  viewer.time = viewTime;
  timeSlider.value = String(t);
  showTimeLabel();
}

const timeTracks = new TimeTracks(timeBar, {
  steps: () => timeSteps,
  check: (program) => parseDSL(serializeProgramToDSL(program)),
  onEdit(program, { commit, time, animated }) {
    if (animated) trackToShow = animated;
    // the end that moves is the moment to look at
    if (time !== undefined) setViewTime(time);
    changeProgram(program, { structureChanged: commit });
  },
  onPick(key) {
    visualEditor.select(key, null, { reveal: true });
  },
});

timeSlider.addEventListener('input', () => {
  timePlaying = false;
  viewTime = Math.round(Number(timeSlider.value) * timeSteps) / timeSteps;
  viewer.time = viewTime;
  showTimeLabel();
  if (currentProgram) applyProgramToScene(currentProgram, { syncVisual: false });
});

/** Another length for the film, in seconds: more or fewer images, at the same rate. */
function setFilmSeconds(seconds) {
  const fps = currentProgram.anim?.fps ?? 24;
  const frames = Math.max(2, Math.min(10000, Math.round(seconds * fps)));
  const same = !(seconds > 0) || frames === (currentProgram.anim?.frames ?? 96);
  const program = same ? currentProgram : { ...currentProgram, anim: { ...currentProgram.anim, frames } };
  timeDuration.value = shortSeconds(program);
  if (same) return;
  // the next click on an arrow starts from here, even before the model is drawn again
  currentProgram = program;
  changeProgram(program, { structureChanged: true });
}

timeDuration.addEventListener('focus', () => timeDuration.select());
timeDuration.addEventListener('change', () => {
  if (currentProgram) setFilmSeconds(parseFloat(timeDuration.value.replace(',', '.')));
});
timeDuration.addEventListener('keydown', (e) => {
  if (!currentProgram) return;
  if (e.key === 'Enter') timeDuration.blur();
  else if (e.key === 'Escape') timeDuration.value = shortSeconds(currentProgram);
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    stepDuration(e.key === 'ArrowUp' ? 1 : -1);
  }
});

/** The next half second up or down (4.2 gives 4.5 or 4). */
function stepDuration(dir) {
  const halves = filmSeconds(currentProgram) * 2;
  const next = dir > 0 ? Math.floor(halves + 0.01) + 1 : Math.ceil(halves - 0.01) - 1;
  if (next > 0) setFilmSeconds(next / 2);
}
for (const btn of document.querySelectorAll('[data-duration]')) {
  btn.addEventListener('click', () => {
    if (currentProgram) stepDuration(Number(btn.dataset.duration));
  });
}

/**
 * ▶: plays the animation in the view, at its speed (ANIM::frames, ANIM::fps), the model turning (ANIM::turn). Each
 * image is computed when it is shown: a heavy model skips images to keep time. It stops at the end, or loops
 * (ANIM::loop); the view keeps the time where it stopped.
 */
async function playTime() {
  if (!currentProgram || !currentBasePoly) return;
  timePlaying = true;
  timePlay.textContent = '⏸';
  const seconds = () => filmSeconds(currentProgram);
  if (viewTime >= 1) viewTime = 0;
  viewer.time = viewTime;
  let length = seconds();
  let start = performance.now() - viewTime * length * 1000;
  try {
    while (timePlaying && currentProgram && isAnimated(currentProgram)) {
      if (seconds() !== length) {
        // another duration meanwhile: it goes on from the same moment
        length = seconds();
        start = performance.now() - viewTime * length * 1000;
      }
      let t = (performance.now() - start) / (length * 1000);
      if (t >= 1) {
        if (currentProgram.anim?.loop) {
          start = performance.now();
          t = 0;
        } else {
          t = 1;
          timePlaying = false;
        }
      }
      viewTime = t;
      viewer.time = viewTime;
      timeSlider.value = String(t);
      showTimeLabel();
      const program = currentProgram;
      const uncut = buildPolyhedronMesh(currentBasePoly, { ...program, time: t });
      const meshData = resolveCutsNow(uncut) ?? (await resolveCuts(uncut));
      const rest = poseMode === 'free' ? await supportPose(meshData, { ...program, time: t }, restHold) : null;
      if (program !== currentProgram) continue; // the code changed meanwhile
      viewer.setModel(meshData, program);
      if (rest) viewer.placeModel(rest);
      turnModel(program);
      applyCameraFraming(program);
      if (stageUsesTime(program)) viewer.applyStudioDirectives(program);
      await new Promise((ok) => requestAnimationFrame(ok));
    }
  } finally {
    timePlaying = false;
    timePlay.textContent = '▶';
    // the view, its statistics and its exports at the time where it stopped
    if (currentProgram) await applyProgramToScene(currentProgram, { syncVisual: false });
  }
}

timePlay.addEventListener('click', () => {
  if (timePlaying) timePlaying = false;
  else playTime();
});

async function rebuild() {
  // the code is the latest: no build that was about to start, from the designer or from typing, must replace this one
  clearTimeout(debounceTimer);
  if (rafBuildId !== null) cancelAnimationFrame(rafBuildId);
  rafBuildId = null;
  try {
    showError(null);
    const program = parseDSL(getCode());
    await applyProgramToScene(program, { syncVisual: true });
  } catch (err) {
    showError(err.message || String(err));
    setStatus(t('statusSyntaxError'));
  }
}

// LocalStorage Save / Load / Delete
btnSave.addEventListener('click', () => {
  const saves = listSavedModels();
  const currentSave = activeSavedId ? saves.find((s) => s.id === activeSavedId) : null;
  const defaultName = currentSave?.name || tr(`${currentProgram?.base || tr('Polyèdre')} perso`);
  const name = window.prompt(tr('Nom du modèle à sauvegarder :'), defaultName);
  if (!name || !name.trim()) return;

  const updateSame = currentSave && name.trim().toLowerCase() === currentSave.name.toLowerCase();
  const saved = saveModel({
    id: updateSame ? currentSave.id : null,
    name: name.trim(),
    code: getCode(),
  });
  refreshSavedSelect(saved.id);
  activeDocName = saved.name;
  cleanCodeSnapshot = saved.code;
  updateDocTitle();
  setStatus(`Modèle « ${saved.name} » sauvegardé dans le navigateur`);
});

savedSelect.addEventListener('change', () => {
  const id = savedSelect.value;
  activeSavedId = id || null;
  btnDeleteSave.disabled = !activeSavedId;
  if (!id) return;
  const found = listSavedModels().find((s) => s.id === id);
  if (found) {
    presetSelect.value = '';
    setCode(found.code);
    saveDraft(found.code);
    activeDocName = found.name;
    cleanCodeSnapshot = getCode();
    updateDocTitle();
    rebuild();
    setStatus(`Modèle « ${found.name} » chargé`);
  }
});

btnDeleteSave.addEventListener('click', () => {
  if (!activeSavedId) return;
  const found = listSavedModels().find((s) => s.id === activeSavedId);
  if (!found) return;
  if (!window.confirm(tr(`Supprimer la sauvegarde « ${found.name} » ?`))) return;
  deleteSavedModel(activeSavedId);
  refreshSavedSelect(null);
  activeDocName = null;
  cleanCodeSnapshot = '';
  updateDocTitle();
  setStatus(`Sauvegarde « ${found.name} » supprimée`);
});

// Presets & Polyhedra selection
presetSelect.addEventListener('change', () => {
  const preset = PRESETS.find((p) => p.id === presetSelect.value);
  if (preset) {
    activeSavedId = null;
    savedSelect.value = '';
    btnDeleteSave.disabled = true;
    const code =
      presetKeepCheck.checked && currentProgram
        ? withPolyhedron(preset.code, { base: currentProgram.base, dual: currentProgram.dual })
        : preset.code;
    setCode(code);
    saveDraft(code);
    activeDocName = tr(preset.label);
    cleanCodeSnapshot = getCode();
    updateDocTitle();
    rebuild();
  }
});

presetKeepCheck.checked = localStorage.getItem(PRESET_KEEP_KEY) === '1';
presetKeepCheck.addEventListener('change', () => {
  localStorage.setItem(PRESET_KEEP_KEY, presetKeepCheck.checked ? '1' : '0');
});

mccooeyFile.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = parseMcCooey(text);
    const id = file.name.replace(/\.(txt|html)$/i, '').replace(/\s+/g, '_');
    customPolyhedra.set(id, parsed);
    polyPicker.addCustomPolyhedron(id, parsed);
    polyPicker.setSelected(id);
    selectBasePolyhedron(id);
  } catch (err) {
    showError(`Erreur import McCooey : ${err.message}`);
  } finally {
    mccooeyFile.value = '';
  }
});

dslFile.addEventListener('change', async (e) => {
  // A script can come along with its SVG motifs
  const files = [...(e.target.files || [])];
  const isSvg = (f) => /\.svg$/i.test(f.name);
  const file = files.find((f) => !isSvg(f));
  try {
    for (const f of files.filter(isSvg)) registerCustomSvgMotif(f.name, await f.text());
    if (!file) {
      if (files.length) await rebuild();
      return;
    }
    const text = await file.text();
    parseDSL(text); // validate syntax before loading
    activeSavedId = null;
    savedSelect.value = '';
    presetSelect.value = '';
    btnDeleteSave.disabled = true;
    setCode(text);
    saveDraft(text);
    activeDocName = file.name.replace(/\.(hedra|plstd|dsl|txt)$/i, '');
    cleanCodeSnapshot = getCode();
    updateDocTitle();
    await rebuild();
    setStatus(`Script Hedra « ${file.name} » importé`);
  } catch (err) {
    showError(`Erreur import .hedra : ${err.message}`);
  } finally {
    dslFile.value = '';
  }
});

for (const editor of [codeEditor, codeReserveEditor]) {
  editor.addEventListener('input', (e) => {
    hideUndoLook();
    if (editor === codeEditor) {
      const isUndo = e.inputType === 'historyUndo' || e.inputType === 'historyRedo';
      if (!isUndo && isProgramReplaced(lastMainCode, codeEditor.value)) dropReserve();
      lastMainCode = codeEditor.value;
    }
    saveDraft(getCode());
    updateDocTitle();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(rebuild, 260);
  });
  editor.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(debounceTimer);
      rebuild();
    }
  });
  // Editing finished (focus left the pane): sort the rules again.
  editor.addEventListener('change', distributeRules);
}

// "Select all" in the main pane means the whole program, reserve included:
// copying takes everything, replacing (typing, pasting, deleting) drops everything.
function isWholeCodeSelected() {
  return (
    codeEditor.value.length > 0 &&
    codeEditor.selectionStart === 0 &&
    codeEditor.selectionEnd === codeEditor.value.length
  );
}

codeEditor.addEventListener('copy', (e) => {
  if (!codeReserveEditor.value || !isWholeCodeSelected()) return;
  e.clipboardData.setData('text/plain', getCode());
  e.preventDefault();
});

// Pasting a complete program replaces the current one, even if the selection missed a line or two.
codeEditor.addEventListener('paste', (e) => {
  if (isWholeProgram(e.clipboardData?.getData('text/plain') || '')) dropReserve();
});

codeEditor.addEventListener('beforeinput', (e) => {
  if (e.inputType === 'historyUndo') {
    if (droppedReserve && !codeReserveEditor.value) setReserve(droppedReserve);
    droppedReserve = '';
  } else if (isWholeCodeSelected()) dropReserve();
});

toggleVertices.addEventListener('change', () => viewer.setVerticesVisible(toggleVertices.checked));
toggleWire.addEventListener('change', () => viewer.setWireframe(toggleWire.checked));

function applyFaceModeSelection(mode) {
  toggleFaces.checked = mode === 'flat';
  toggleSmooth.checked = mode === 'smooth';
  const needsRebuild = viewer.setFaceMode(mode);
  if (needsRebuild && currentMeshData && currentProgram) {
    viewer.setModel(currentMeshData, currentProgram);
  }
}

toggleFaces.addEventListener('change', () => {
  applyFaceModeSelection(toggleFaces.checked ? 'flat' : 'none');
});

toggleSmooth.addEventListener('change', () => {
  applyFaceModeSelection(toggleSmooth.checked ? 'smooth' : 'none');
});

toggleAxes.addEventListener('change', () => viewer.setAxesVisible(toggleAxes.checked));
toggleRenderColors.addEventListener('change', () => viewer.setRenderColors(toggleRenderColors.checked));
toggleNight.addEventListener('change', () => viewer.setNight(toggleNight.checked));
toggleRotate.addEventListener('change', () => viewer.setAutoRotate(toggleRotate.checked));
toggleRenderFrame.addEventListener('change', () => placeFilmFrame(currentProgram));
toggleFreeRotate.addEventListener('change', () => viewer.setFreeRotation(toggleFreeRotate.checked));
document.getElementById('btn-recenter').addEventListener('click', () => {
  recenterView();
  visualEditor.viewMoved();
});
viewer.onPlaceError = (place) => showError(`Image du lieu « ${place} » introuvable : le studio reste`);
viewer.onFreeRotationChange = (on) => {
  toggleFreeRotate.checked = on;
};

poseFreeRadio.addEventListener('change', () => {
  if (poseFreeRadio.checked) {
    clearPoseToFree();
    setStatus('Vue libre');
    schedulePrintabilityCheck({ delayMs: 250 });
  }
});
poseHangingRadio.addEventListener('change', () => {
  if (poseHangingRadio.checked) hangModel();
});
btnPoseRecalc.addEventListener('click', () => {
  if (poseMode === 'hanging') hangModel();
});
poseRingCheck.addEventListener('change', () => {
  if (poseMode === 'hanging') {
    if (activePoseData && !poseStale) {
      viewer.setPose(activePoseData, getPoseOptions());
      schedulePrintabilityCheck({ delayMs: 250 });
    } else {
      hangModel();
    }
  }
});

btnDSL.addEventListener('click', () => {
  const safeBase = (activeDocName || currentProgram?.base || 'polyhedron')
    .replace(/[^a-zA-Z0-9À-ÿ_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const filename = `${safeBase || 'polyhedron'}.hedra`;
  downloadBlob(new Blob([getCode()], { type: 'text/plain;charset=utf-8' }), filename);
  setStatus(`Script Hedra exporté : ${filename}`);
});

btnSTL.addEventListener('click', async () => {
  if (!currentMeshData || !currentProgram) return;
  btnSTL.disabled = true;
  setStatus('Calcul booléen Manifold-3D (WASM) en cours…');
  try {
    const diameterMM = Math.max(5, Number(currentProgram?.stl?.size) || 80);
    const poseData = !poseStale ? activePoseData : null;
    const poseOptions = poseData ? getPoseOptions() : null;
    const t0 = performance.now();
    const res = await buildWatertightManifoldAsync(currentMeshData, currentProgram, {
      diameterMM,
      poseData,
      poseOptions,
    });
    const dt = (performance.now() - t0).toFixed(0);
    const volCM3 = (res.volumeMM3 / 1000).toFixed(2);
    const suffix = poseData ? (poseData.mode === 'resting' ? '_pose' : '_suspendu') : '';
    exportManifoldToSTL(res, `${currentProgram.base}${suffix}_manifold.stl`);
    const poseText = poseData ? `, ${t(poseData.mode === 'resting' ? 'poseResting' : 'poseHanging').toLowerCase()}` : '';
    setStatus(
      res.looseTriangles
        ? `STL exporté (Ø ${diameterMM} mm${poseText}), mais pas en un volume fermé : ${res.looseTriangles.toLocaleString(getLang())} triangles n’ont pas pu être fusionnés et y sont tels quels. Réparez le STL avant d’imprimer (MeshLab, Blender).`
        : `STL exporté (Ø ${diameterMM} mm${poseText}) : ${res.numTri.toLocaleString(getLang())} triangles · ${volCM3} cm³ · ${dt} ms. Maillage brut : vérifiez-le dans votre slicer avant d’imprimer.`
    );
  } catch (err) {
    showError(`Export STL Manifold : ${err.message}`);
    setStatus('Échec export STL');
  } finally {
    btnSTL.disabled = false;
  }
});

/** What the GLB button exports: the model as seen, its camera and its lights, and the file's name. */
function glbExport() {
  const diameterMM = Math.max(5, Number(currentProgram?.stl?.size) || 80);
  const poseData = !poseStale ? activePoseData : null;
  const suffix = poseData ? (poseData.mode === 'resting' ? '_pose' : '_suspendu') : '';
  return {
    group: viewer.getExportGroup({ includeHangingCord: true }),
    filename: `${currentProgram.base}${suffix}.glb`,
    diameterMM,
    options: {
      diameterMM,
      referenceMaxRadius: viewer.getExportScaleRadius(),
      cameraState: viewer.getCameraState(),
      lights: lightsAtTime(currentProgram?.lights, viewTime),
      stage: stageFor(stageAtTime(currentProgram, viewTime), poseData),
    },
  };
}

btnGLB.addEventListener('click', async () => {
  if (!currentProgram) return;
  btnGLB.disabled = true;
  try {
    const { group, filename, diameterMM, options } = glbExport();
    await exportGroupToGLB(group, filename, options);
    setStatus(`Exporté ${filename} (Ø ${diameterMM} mm, matériaux conservés pour Blender)`);
  } catch (err) {
    showError(`Export GLB : ${err.message}`);
  } finally {
    btnGLB.disabled = false;
  }
});

btnOBJ.addEventListener('click', () => {
  if (!currentProgram) return;
  const diameterMM = Math.max(5, Number(currentProgram?.stl?.size) || 80);
  const poseData = !poseStale ? activePoseData : null;
  const suffix = poseData ? (poseData.mode === 'resting' ? '_pose' : '_suspendu') : '';
  exportGroupToOBJ(viewer.getExportGroup({ includeTable: false }), `${currentProgram.base}${suffix}.obj`, {
    diameterMM,
    referenceMaxRadius: viewer.getExportScaleRadius(),
  });
  setStatus(`Exporté ${currentProgram.base}${suffix}.obj (Ø ${diameterMM} mm)`);
});

btnPNG.addEventListener('click', async () => {
  if (!currentProgram) return;
  btnPNG.disabled = true;
  try {
    const poseData = !poseStale ? activePoseData : null;
    const suffix = poseData ? (poseData.mode === 'resting' ? '_pose' : '_suspendu') : '';
    const filename = `${currentProgram.base}${suffix}.png`;
    const { blob, width, height } = await viewer.capturePNGBlob();
    downloadBlob(blob, filename);
    setStatus(`Exporté ${filename} (${width}×${height} px)`);
  } catch (err) {
    showError(`Export PNG : ${err.message}`);
  } finally {
    btnPNG.disabled = false;
  }
});

// The photo: the light traced ray by ray on the graphics card (photoRender.js, loaded on the first click)
btnPhoto.addEventListener('click', async () => {
  if (!currentProgram || btnPhoto.disabled) return;
  timePlaying = false;
  btnPhoto.disabled = true;
  try {
    const { openPhoto } = await import('./photoRender.js');
    const name = currentProgram.base;
    await openPhoto({
      viewer,
      picture: photoPicture(currentProgram),
      samples: currentProgram.photo?.samples,
      title: name,
      onDownload: (blob) => {
        downloadBlob(blob, `${name}_photo.png`);
        setStatus(tr(`Photo exportée : ${name}_photo.png`));
      },
      onError: (err) => showError(tr(`Photo : ${tr(err.message)}`)),
      onClose: () => { btnPhoto.disabled = false; },
    });
  } catch (err) {
    showError(tr(`Photo : ${tr(err.message)}`));
    btnPhoto.disabled = false;
  }
});

// The film: computed by the browser with the 3D view, shown by a small player, encoded as MP4 on demand (film.js)
btnFilm.addEventListener('click', async () => {
  if (!currentProgram || !currentBasePoly || btnFilm.disabled) return;
  timePlaying = false;
  btnFilm.disabled = true;
  let program = currentProgram;
  let mp4 = null;
  let computing = false;
  let closed = false;
  // the shape and size chosen in the player go to the code once the view is free again
  const leave = () => {
    if (!closed || computing || program === currentProgram) return;
    let code = getCode();
    // the format is written in camera(…), the size in FILM::size
    if (program.film.format !== currentProgram.film?.format) code = writeCameraInCode(code, { ...currentProgram, film: program.film });
    if (program.film.size !== currentProgram.film?.size) code = writeFilmLine(code, 'size', program.film.size);
    setCode(code);
    saveDraft(code);
    updateDocTitle();
    rebuild();
  };
  // the model's name (an example, a save), else its polyhedron's
  const shown = document.getElementById('doc-title')?.textContent.replace(/\s*•\s*$/, '').trim();
  const name = (shown && shown !== t('draft') ? shown : program.base).replace(/[\\/:*?"<>|]+/g, '_');
  const abort = new AbortController();
  const player = openFilmPlayer({
    title: name,
    film: program.film,
    onFormat: ({ format, size }) => {
      const film = { ...program.film, format, size };
      if (format === 'square') delete film.format;
      if (size === DEFAULT_FILM_SIZE) delete film.size;
      program = { ...program, film };
      compute(false);
    },
    onClose: () => {
      closed = true;
      leave();
    },
    onCancel: () => abort.abort(),
    onPhoto: () => compute(true),
    // the standard film written in the model's code, every value an expression of t: Undo gives the code back
    onCode: filmPlan(program).own ? null : () => {
      const before = getCode();
      const header = (before.match(/^(?:[ \t]*(?:#.*)?\n)*/) || [''])[0].trim();
      const note = `# ${tr('Le film standard, écrit en code : chaque valeur va de son début à sa fin avec ease_in_out(…), t allant de 0 à 1.')}`;
      setCode(filmCode(program, [header, note].filter(Boolean).join('\n')));
      saveDraft(getCode());
      updateDocTitle();
      rebuild();
      undoLookCode = before;
      document.getElementById('undo-toast-text').textContent = tr('Le code du modèle est devenu celui de son film.');
      undoToast.classList.remove('hidden');
    },
    onDownload: () => {
      try {
        const blob = mp4({ title: name });
        downloadBlob(blob, `${name}.mp4`);
        setStatus(tr(`Film exporté : ${name}.mp4`));
      } catch (err) {
        showError(tr(`Film : ${err.message}`));
      }
    },
  });
  // the film with the 3D view, or traced ray by ray as the photo is; the second replaces the first when it is whole
  const compute = async (traced) => {
    let tracer = null;
    let begun = 0;
    const [width, height] = filmSize(program.film);
    computing = true;
    btnFilm.disabled = true;
    player.setBusy(true);
    if (traced) {
      player.setProgress(tr('Préparation de la photo… (une vingtaine de secondes la première fois)'));
    }
    const progress = (k, n) => {
      if (!traced) return tr(`Calcul de l'image ${k} sur ${n}…`);
      if (k === 2) begun = performance.now(); // the first image also pays for the preparation
      if (k === 1) return null;
      if (k < 4) return tr(`Image ${k} sur ${n}, en qualité photo…`);
      const seconds = ((performance.now() - begun) / (k - 2)) * (n - k + 1) / 1000;
      const left = seconds < 90 ? `${Math.ceil(seconds / 5) * 5} s` : `${Math.round(seconds / 60)} min`;
      return tr(`Image ${k} sur ${n}, en qualité photo : encore ${left} environ`);
    };
    try {
      if (traced) {
        const { createFilmTracer } = await import('./photoRender.js');
        tracer = await createFilmTracer(viewer, { width, height, samples: program.film?.samples });
      }
      const film = await renderFilm({
        viewer,
        basePoly: currentBasePoly,
        program,
        width,
        height,
        tracer,
        // as in the view, a hung model is framed by its pose
        followCamera: poseMode === 'free',
        signal: abort.signal,
        onProgress: (k, n) => {
          const text = progress(k, n);
          if (text) player.setProgress(text);
        },
        onImage: (image) => player.showImage(image),
      });
      player.setProgress('');
      mp4 = film.mp4;
      player.setImages(film.images, film.fps, { traced });
    } catch (err) {
      const message = tr(`Film : ${tr(err.message)}`);
      if (traced && err.name !== 'AbortError') {
        // the film there was stays, the reason under it
        player.setBusy(false);
        player.setProgress(message);
      } else {
        player.close();
        if (err.name !== 'AbortError') showError(message);
      }
    } finally {
      tracer?.dispose();
      // the view gets its model back
      if (currentMeshData) {
        viewer.setModel(currentMeshData, currentProgram);
        viewer.placeModel(activePoseData, getPoseOptions());
      }
      btnFilm.disabled = false;
      computing = false;
      leave();
    }
  };
  compute(false);
});

// Boot
async function init() {
  applyTheme(currentTheme, false);
  applyStaticI18n();
  refreshSavedSelect(null);
  try {
    fullCatalog = await loadCatalog();
    catalogCount.textContent = `(${fullCatalog.totalCount})`;
    polyPicker.setCatalog(fullCatalog);
    const link = document.getElementById('mccooey-link');
    if (link) {
      link.href = 'https://dmccooey.com/polyhedra/';
      link.textContent = 'McCooey ↗';
    }
  } catch (err) {
    showError(`Catalogue local : ${err.message}`);
  }

  const draft = loadDraft();
  if (draft) {
    setCode(draft);
    activeDocName = null;
    cleanCodeSnapshot = '';
  } else {
    const first = PRESETS.find((p) => p.id === WELCOME_PRESET) || PRESETS[0];
    setCode(first.code);
    presetSelect.value = first.id;
    activeDocName = tr(first.label);
    cleanCodeSnapshot = first.code;
  }
  updateDocTitle();
  updatePoseUI();
  setCodeDrawerOpen(codeDrawerOpen);
  await rebuild();
  viewer.resize();

  initMcpBridge({
    get_state: () => ({
      documentName: activeDocName,
      base: currentProgram?.base || null,
      dual: Boolean(currentProgram?.dual),
      poseMode,
      printability: lastPrintabilityResult,
      camera: viewer.getCameraState(),
      code: getCode(),
      summary: currentSummary
        ? {
            vertices: currentSummary.vertexCount,
            edges: currentSummary.edgeCount,
            faces: currentSummary.faceCount,
            faceTypes: currentSummary.faceTypes,
          }
        : null,
    }),
    list_models: () => listSavedModels().map(({ name, code, updatedAt }) => ({ name, code, updatedAt })),
    set_hedra: async ({ code, saveAs, motifs }) => {
      for (const [name, shapes] of Object.entries(motifs || {})) registerMotifShapes(name, shapes);
      if (typeof code !== 'string' || !code.trim()) {
        throw new Error('Code Hedra vide.');
      }
      let cleanCode = code;
      let targetSaveName = typeof saveAs === 'string' && saveAs.trim() ? saveAs.trim() : null;
      const saveHeader = cleanCode.match(/^\s*(?:#|\/\/)\s*@save:\s*(.+?)\s*(?:\r?\n|$)/i);
      if (saveHeader) {
        if (!targetSaveName) targetSaveName = saveHeader[1].trim();
        cleanCode = cleanCode.slice(saveHeader[0].length);
      }
      setCode(cleanCode);
      saveDraft(cleanCode);
      let savedRecord = null;
      if (targetSaveName) {
        savedRecord = saveModel({ name: targetSaveName, code: cleanCode });
        refreshSavedSelect(savedRecord.id);
        activeDocName = savedRecord.name;
        cleanCodeSnapshot = getCode();
      }
      updateDocTitle();
      await rebuild();
      const errText = errorBox.classList.contains('hidden') ? null : errorBox.textContent;
      return {
        ok: !errText,
        error: errText,
        base: currentProgram?.base || null,
        status: statusBar.textContent,
        savedAs: savedRecord ? savedRecord.name : null,
      };
    },
    set_view: async (opts) => {
      if (opts.azimuth !== undefined || opts.elevation !== undefined || opts.distance !== undefined) {
        viewer.setCameraSpherical(opts.azimuth, opts.elevation, opts.distance);
      }
      // an exact camera, as live_status gives it: after the angles, so that it wins
      if (opts.position || opts.target || opts.up) {
        viewer.setCameraView({ position: opts.position, target: opts.target, up: opts.up });
      }
      if (opts.wireframe !== undefined) {
        toggleWire.checked = Boolean(opts.wireframe);
        viewer.setWireframe(toggleWire.checked);
      }
      if (opts.smooth !== undefined) {
        applyFaceModeSelection(opts.smooth ? 'smooth' : 'flat');
      }
      if (opts.axes !== undefined) {
        toggleAxes.checked = Boolean(opts.axes);
        viewer.setAxesVisible(toggleAxes.checked);
      }
      if (opts.renderColors !== undefined) {
        toggleRenderColors.checked = Boolean(opts.renderColors);
        viewer.setRenderColors(toggleRenderColors.checked);
      }
      if (opts.night !== undefined) {
        toggleNight.checked = Boolean(opts.night);
        viewer.setNight(toggleNight.checked);
      }
      if (opts.autoRotate !== undefined) {
        toggleRotate.checked = Boolean(opts.autoRotate);
        viewer.setAutoRotate(toggleRotate.checked);
      }
      if (opts.withRing !== undefined) poseRingCheck.checked = Boolean(opts.withRing);
      if (opts.pose === 'free') clearPoseToFree();
      else if (opts.pose === 'hanging') hangModel();
      return { ok: true, camera: viewer.getCameraState() };
    },
    screenshot: async ({ azimuth, elevation, distance }) => {
      await viewer.placeReady;
      if (azimuth !== undefined || elevation !== undefined || distance !== undefined) {
        viewer.setCameraSpherical(azimuth, elevation, distance);
      }
      const shot = viewer.capturePNG();
      return { ...shot, base: currentProgram?.base || null };
    },
    export_glb: async () => {
      if (!currentProgram) throw new Error('Aucun modèle à exporter.');
      const { group, filename, diameterMM, options } = glbExport();
      const bytes = new Uint8Array(await encodeGroupToGLB(group, options));
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { filename, diameterMM, theme: currentTheme, bytes: bytes.length, base64: btoa(binary) };
    },
  });
}

init();
