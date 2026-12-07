import './style.css';
import { FEATURED_IDS, loadCatalog, loadLocalPolyhedron, parseMcCooey } from './mccooey.js';
import { analyzeRuleActivity, buildPolyhedronMesh, computeDual, summarizePolyhedron } from './polyEngine.js';
import { PRESETS, parseDSL } from './dsl.js';
import { PolyViewer } from './viewer.js';
import { DesignSubView } from './designSubView.js';
import { computeGeometrySignature, computePose } from './poseSolver.js';
import { buildWatertightManifold } from './manifoldBuilder.js';
import { downloadBlob, exportGroupToGLB, exportGroupToOBJ, exportManifoldToSTL } from './exporters.js';
import { deleteSavedModel, listSavedModels, loadDraft, saveDraft, saveModel } from './storage.js';
import { VisualEditor } from './visualEditor.js';
import { serializeProgramToDSL } from './visualSchema.js';

const workspaceEl = document.querySelector('.workspace');
const docTitleEl = document.getElementById('doc-title');
const savedSelect = document.getElementById('saved-select');
const btnSave = document.getElementById('btn-save');
const btnDeleteSave = document.getElementById('btn-delete-save');
const btnToggleCode = document.getElementById('btn-toggle-code');
const codeToggleGroupEl = document.getElementById('code-toggle-group');
const btnCloseCode = document.getElementById('btn-close-code');
const codeDrawerEl = document.getElementById('code-drawer');
const codeBlocksViewEl = document.getElementById('code-blocks-view');
const btnCodeMode = document.getElementById('btn-code-mode');
const presetSelect = document.getElementById('preset-select');
const polySearch = document.getElementById('poly-search');
const polySelect = document.getElementById('poly-select');
const catalogCount = document.getElementById('catalog-count');
const mccooeyFile = document.getElementById('mccooey-file');
const dslFile = document.getElementById('dsl-file');
const polyInfo = document.getElementById('poly-info');
const visualEditorLeftEl = document.getElementById('visual-editor-left');
const visualEditorRightEl = document.getElementById('visual-editor-right');
const codeEditor = document.getElementById('code-editor');
const errorBox = document.getElementById('error-box');
const toggleVertices = document.getElementById('toggle-vertices');
const toggleWire = document.getElementById('toggle-wire');
const toggleFaces = document.getElementById('toggle-faces');
const toggleSmooth = document.getElementById('toggle-smooth');
const toggleRotate = document.getElementById('toggle-rotate');
const poseGroupEl = document.getElementById('pose-group');
const poseFreeRadio = document.getElementById('pose-free');
const poseRestingRadio = document.getElementById('pose-resting');
const poseHangingRadio = document.getElementById('pose-hanging');
const poseSocleLabel = document.getElementById('pose-socle-label');
const poseSocleCheck = document.getElementById('pose-socle');
const poseRingLabel = document.getElementById('pose-ring-label');
const poseRingCheck = document.getElementById('pose-ring');
const btnPoseRecalc = document.getElementById('btn-pose-recalc');
const stlScaleInput = document.getElementById('stl-scale');
const btnDSL = document.getElementById('btn-dsl');
const btnSTL = document.getElementById('btn-stl');
const btnGLB = document.getElementById('btn-glb');
const btnOBJ = document.getElementById('btn-obj');
const statusBar = document.getElementById('status-bar');

const viewer = new PolyViewer(document.getElementById('viewport'));

const customPolyhedra = new Map();
let fullCatalog = [];
let currentMeshData = null;
let currentProgram = null;
let currentSummary = null;
let currentBasePoly = null;
let activeSavedId = null;
let activeDocName = 'Brouillon';
let cleanCodeSnapshot = '';
let debounceTimer = null;
let rafBuildId = null;
let codeDrawerOpen = localStorage.getItem('polyhedra_studio_code_drawer_v1') === '1';
let codeEditMode = false;

function setCodeEditMode(editing) {
  codeEditMode = Boolean(editing);
  codeEditor.classList.toggle('hidden', !codeEditMode);
  codeBlocksViewEl.classList.toggle('hidden', codeEditMode);
  btnCodeMode.textContent = codeEditMode ? 'Blocs' : 'Éditer';
  btnCodeMode.classList.toggle('is-active', codeEditMode);
  if (codeEditMode) {
    codeEditor.focus();
  } else {
    renderCodeBlocksView();
  }
}

btnCodeMode.addEventListener('click', () => setCodeEditMode(!codeEditMode));

function renderCodeBlocksView() {
  if (!codeBlocksViewEl) return;
  const text = codeEditor.value || '';
  const { inactiveKeys } = analyzeRuleActivity(currentProgram, currentSummary);

  const lines = text.split('\n');
  const segments = [];
  let activeBuf = [];
  let edgeIdx = 0;
  let vertIdx = 0;

  const flushActive = () => {
    if (activeBuf.length === 0) return;
    segments.push({ dead: false, text: activeBuf.join('\n') });
    activeBuf = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const blockMatch = trimmed.match(/^(?:(?:hidden|off)\s+)?(face|edges|vertices)\b([^{]*)\{/i);
    if (blockMatch) {
      const kind = blockMatch[1].toLowerCase();
      const args = blockMatch[2].trim();
      let ruleKey = null;
      if (kind === 'face') {
        const m = args.match(/\(\s*(\*|\d+)\s*\)/);
        if (m) ruleKey = `face:${m[1]}`;
      } else if (kind === 'edges') {
        ruleKey = `edge:${edgeIdx++}`;
      } else if (kind === 'vertices') {
        ruleKey = `vertex:${vertIdx++}`;
      }

      // Collect full brace-balanced block
      let depth = (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
      const blockLines = [line];
      while (depth > 0 && i + 1 < lines.length) {
        i++;
        const nextLine = lines[i];
        blockLines.push(nextLine);
        depth += (nextLine.match(/\{/g) || []).length - (nextLine.match(/\}/g) || []).length;
      }

      if (ruleKey && inactiveKeys.has(ruleKey)) {
        flushActive();
        segments.push({
          dead: true,
          header: trimmed.replace(/\{.*$/, '{ … }'),
          text: blockLines.join('\n'),
        });
      } else {
        activeBuf.push(...blockLines);
      }
    } else {
      activeBuf.push(line);
    }
  }
  flushActive();

  codeBlocksViewEl.innerHTML = '';
  for (const seg of segments) {
    if (seg.dead) {
      const det = document.createElement('details');
      det.className = 'code-dead-block';
      const sum = document.createElement('summary');
      sum.textContent = seg.header;
      const tag = document.createElement('span');
      tag.className = 'code-dead-tag';
      tag.textContent = '# inactif';
      sum.appendChild(tag);
      const pre = document.createElement('pre');
      pre.textContent = seg.text;
      det.append(sum, pre);
      codeBlocksViewEl.appendChild(det);
    } else if (seg.text.trim() !== '') {
      const pre = document.createElement('pre');
      pre.className = 'code-active-block';
      pre.textContent = seg.text;
      pre.addEventListener('dblclick', () => setCodeEditMode(true));
      codeBlocksViewEl.appendChild(pre);
    }
  }
}

// Temporary calculated pose state ('free' | 'resting' | 'hanging')
let poseMode = 'free';
let poseStale = false;
let activePoseData = null;
let poseGeoSignature = '';

function getPoseOptions() {
  return {
    withSocle: Boolean(poseSocleCheck.checked),
    withRing: Boolean(poseRingCheck.checked),
  };
}

function updatePoseUI() {
  poseFreeRadio.checked = poseMode === 'free';
  poseRestingRadio.checked = poseMode === 'resting';
  poseHangingRadio.checked = poseMode === 'hanging';

  poseGroupEl.classList.toggle('is-stale', poseStale && poseMode !== 'free');
  poseSocleLabel.classList.toggle('hidden', poseMode !== 'resting');
  poseRingLabel.classList.toggle('hidden', poseMode !== 'hanging');
  poseSocleCheck.disabled = poseStale;
  poseRingCheck.disabled = poseStale;
  btnPoseRecalc.classList.toggle('hidden', !(poseStale && poseMode !== 'free'));
}

function clearPoseToFree() {
  poseMode = 'free';
  poseStale = false;
  activePoseData = null;
  poseGeoSignature = '';
  viewer.setPose(null);
  updatePoseUI();
}

function runPoseCalculation(targetMode) {
  if (!currentMeshData || !currentProgram) return;
  poseMode = targetMode;
  setStatus(targetMode === 'resting' ? 'Calcul de la pose stable en cours…' : 'Calcul de la suspension en cours…');

  // Defer one frame so the status bar updates before convex hull computation
  requestAnimationFrame(() => {
    try {
      const pose = computePose(currentMeshData, currentProgram, targetMode);
      activePoseData = pose;
      poseStale = false;
      poseGeoSignature = computeGeometrySignature(currentProgram);
      viewer.setPose(activePoseData, getPoseOptions());
      updatePoseUI();

      const dt = pose.computeMs.toFixed(1);
      if (targetMode === 'resting') {
        setStatus(
          `Vue posée calculée (${pose.supportVerticesCount} pts d'appui) · ${dt} ms — utilisée pour les exports`
        );
      } else {
        setStatus(`Vue suspendue calculée · ${dt} ms — utilisée pour les exports`);
      }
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

function updateDocTitle() {
  const isDirty = cleanCodeSnapshot !== '' && codeEditor.value.trim() !== cleanCodeSnapshot.trim();
  const label = isDirty ? `${activeDocName} •` : activeDocName;
  docTitleEl.textContent = label;
  docTitleEl.classList.toggle('is-dirty', isDirty);
  docTitleEl.title = isDirty
    ? `${activeDocName} (modifications non sauvegardées)`
    : `${activeDocName} (à jour)`;
  document.title = `${label} — Polyhedra Studio`;
}

let lockedFocusRuleKey = null;
let hoverFocusRuleKey = null;

function syncViewerFocus() {
  viewer.setFocusRule(lockedFocusRuleKey || hoverFocusRuleKey);
}

const designSubView = new DesignSubView(document.querySelector('.viewport-wrap'), {
  onParamChange(updatedProgram, { commit }) {
    const dsl = serializeProgramToDSL(updatedProgram);
    codeEditor.value = dsl;
    saveDraft(dsl);
    updateDocTitle();

    if (rafBuildId !== null) cancelAnimationFrame(rafBuildId);
    rafBuildId = requestAnimationFrame(() => {
      rafBuildId = null;
      applyProgramToScene(updatedProgram, { syncVisual: Boolean(commit) });
    });
  },
});

const visualEditor = new VisualEditor(visualEditorLeftEl, visualEditorRightEl, {
  onProgramChange(updatedProgram, { structureChanged }) {
    const dsl = serializeProgramToDSL(updatedProgram);
    codeEditor.value = dsl;
    saveDraft(dsl);
    updateDocTitle();

    if (rafBuildId !== null) cancelAnimationFrame(rafBuildId);
    rafBuildId = requestAnimationFrame(() => {
      rafBuildId = null;
      applyProgramToScene(updatedProgram, { syncVisual: structureChanged });
    });
  },
  onRuleHover(ruleKey) {
    hoverFocusRuleKey = ruleKey;
    syncViewerFocus();
  },
  onRuleFocus(ruleKey) {
    lockedFocusRuleKey = ruleKey;
    syncViewerFocus();
  },
  onOpInteract(target) {
    if (!currentBasePoly || !currentProgram) return;
    if (target?.openSubView) {
      designSubView.open(currentBasePoly, currentProgram, target);
    }
  },
});

// Populate presets
for (const p of PRESETS) {
  const opt = document.createElement('option');
  opt.value = p.id;
  opt.textContent = p.label;
  presetSelect.appendChild(opt);
}

function refreshSavedSelect(selectedId = activeSavedId) {
  const saves = listSavedModels();
  savedSelect.innerHTML = '';

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent =
    saves.length > 0 ? `— Mes modèles (${saves.length}) —` : '— Aucune sauvegarde —';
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

function populatePolySelect(filter = '', keepValue = null) {
  const q = filter.trim().toLowerCase();
  const prev = keepValue || polySelect.value;
  polySelect.innerHTML = '';

  const matches = q
    ? fullCatalog.filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          e.id.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q)
      )
    : fullCatalog;

  catalogCount.textContent = q
    ? `(${matches.length} / ${fullCatalog.length})`
    : `(${fullCatalog.length})`;

  // Featured group first when no filter
  if (!q) {
    const featGroup = document.createElement('optgroup');
    featGroup.label = '★ Classiques recommandés';
    for (const fid of FEATURED_IDS) {
      const entry = fullCatalog.find((e) => e.id === fid);
      if (!entry) continue;
      featGroup.appendChild(makePolyOption(entry));
    }
    polySelect.appendChild(featGroup);
  }

  // Group remaining by category
  const byCat = new Map();
  for (const entry of matches) {
    if (!byCat.has(entry.category)) byCat.set(entry.category, []);
    byCat.get(entry.category).push(entry);
  }

  for (const [cat, items] of byCat.entries()) {
    const group = document.createElement('optgroup');
    group.label = `${cat} (${items.length})`;
    for (const entry of items) {
      group.appendChild(makePolyOption(entry));
    }
    polySelect.appendChild(group);
  }

  // Re-add any custom imported polyhedra
  if (customPolyhedra.size > 0) {
    const customGroup = document.createElement('optgroup');
    customGroup.label = 'Importés';
    for (const [id, parsed] of customPolyhedra.entries()) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = `${parsed.name} (importé)`;
      customGroup.appendChild(opt);
    }
    polySelect.appendChild(customGroup);
  }

  if (prev && [...polySelect.options].some((o) => o.value === prev)) {
    polySelect.value = prev;
  }
}

function makePolyOption(entry) {
  const opt = document.createElement('option');
  opt.value = entry.id;
  const sidesTxt = entry.sides?.length ? ` (${entry.sides.join(', ')})` : '';
  opt.textContent = `${entry.name}${sidesTxt}`;
  return opt;
}

function showError(msg) {
  if (!msg) {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  } else {
    errorBox.classList.remove('hidden');
    errorBox.textContent = msg;
  }
}

function setStatus(msg) {
  statusBar.textContent = msg;
}

async function resolvePolyhedron(id) {
  if (customPolyhedra.has(id)) return customPolyhedra.get(id);
  return loadLocalPolyhedron(id);
}

async function applyProgramToScene(program, { syncVisual = true } = {}) {
  const t0 = performance.now();
  try {
    showError(null);
    const basePoly =
      currentBasePoly && currentProgram?.base === program.base
        ? currentBasePoly
        : await resolvePolyhedron(program.base);
    currentBasePoly = basePoly;

    const workingForSummary = program.dual ? computeDual(basePoly) : basePoly;
    const summary = summarizePolyhedron(workingForSummary);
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
      (edgeBadges ? `<br/>${edgeBadges}` : ` · ${summary.edgeCount} arêtes`) +
      (vertexBadges ? `<br/>${vertexBadges}` : ` · ${summary.vertexCount} sommets`);

    if ([...polySelect.options].some((o) => o.value === program.base)) {
      polySelect.value = program.base;
    }

    const meshData = buildPolyhedronMesh(basePoly, program);
    if (viewer.faceMode !== 'none') {
      const isSmooth = Boolean(program.smooth);
      toggleFaces.checked = !isSmooth;
      toggleSmooth.checked = isSmooth;
      viewer.faceMode = isSmooth ? 'smooth' : 'flat';
      viewer.setSmooth(null);
    }
    viewer.setModel(meshData, program);

    currentMeshData = meshData;
    currentProgram = program;

    // Preserve calculated pose on color-only edits; mark stale (greyed out) on geometry changes
    if (poseMode !== 'free') {
      const newGeoSig = computeGeometrySignature(program);
      if (!poseStale && activePoseData && newGeoSig === poseGeoSignature) {
        viewer.setPose(activePoseData, getPoseOptions());
      } else {
        poseStale = true;
        activePoseData = null;
        viewer.setPose(null);
      }
      updatePoseUI();
    }

    if (syncVisual) {
      visualEditor.render(program, summary);
    }
    if (!codeEditMode) {
      renderCodeBlocksView();
    }
    if (designSubView.isOpen && !designSubView.dragState) {
      designSubView.updateData(basePoly, program);
    }

    const totalFaces =
      meshData.faces.length +
      (meshData.solids ? meshData.solids.reduce((acc, s) => acc + s.faces.length, 0) : 0) +
      (meshData.edgeSolids ? meshData.edgeSolids.reduce((acc, s) => acc + s.faces.length, 0) : 0) +
      (meshData.vertexSolids ? meshData.vertexSolids.reduce((acc, s) => acc + s.faces.length, 0) : 0);
    const dt = (performance.now() - t0).toFixed(1);
    const extraParts = [];
    if (meshData.solids?.length) extraParts.push(`${meshData.solids.length} cadres`);
    if (meshData.edgeSolids?.length) extraParts.push(`${meshData.edgeSolids.length} arêtes`);
    if (meshData.vertexSolids?.length) extraParts.push(`${meshData.vertexSolids.length} sommets`);
    setStatus(
      `${meshData.name} — ${totalFaces} faces` +
        (extraParts.length ? ` (${extraParts.join(', ')})` : '') +
        ` · ${dt} ms`
    );
  } catch (err) {
    showError(err.message || String(err));
    setStatus('Erreur de construction');
  }
}

async function rebuild() {
  try {
    showError(null);
    const program = parseDSL(codeEditor.value);
    await applyProgramToScene(program, { syncVisual: true });
  } catch (err) {
    showError(err.message || String(err));
    setStatus('Erreur de syntaxe Hedra');
  }
}

// LocalStorage Save / Load / Delete
btnSave.addEventListener('click', () => {
  const saves = listSavedModels();
  const currentSave = activeSavedId ? saves.find((s) => s.id === activeSavedId) : null;
  const defaultName = currentSave?.name || `${currentProgram?.base || 'Polyèdre'} perso`;
  const name = window.prompt('Nom du modèle à sauvegarder :', defaultName);
  if (!name || !name.trim()) return;

  const updateSame = currentSave && name.trim().toLowerCase() === currentSave.name.toLowerCase();
  const saved = saveModel({
    id: updateSame ? currentSave.id : null,
    name: name.trim(),
    code: codeEditor.value,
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
    codeEditor.value = found.code;
    saveDraft(found.code);
    activeDocName = found.name;
    cleanCodeSnapshot = found.code;
    updateDocTitle();
    rebuild();
    setStatus(`Modèle « ${found.name} » chargé`);
  }
});

btnDeleteSave.addEventListener('click', () => {
  if (!activeSavedId) return;
  const found = listSavedModels().find((s) => s.id === activeSavedId);
  if (!found) return;
  if (!window.confirm(`Supprimer la sauvegarde « ${found.name} » ?`)) return;
  deleteSavedModel(activeSavedId);
  refreshSavedSelect(null);
  activeDocName = 'Brouillon';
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
    codeEditor.value = preset.code;
    saveDraft(preset.code);
    activeDocName = preset.label;
    cleanCodeSnapshot = preset.code;
    updateDocTitle();
    rebuild();
  }
});

polySearch.addEventListener('input', () => {
  populatePolySelect(polySearch.value, currentProgram?.base);
});

polySelect.addEventListener('change', () => {
  const id = polySelect.value;
  if (!id) return;
  if (/^\s*base\s*:/im.test(codeEditor.value)) {
    codeEditor.value = codeEditor.value.replace(/^(\s*base\s*:\s*)[^\s\n;]+/im, `$1${id}`);
  } else {
    codeEditor.value = `base: ${id}\n\n${codeEditor.value}`;
  }
  saveDraft(codeEditor.value);
  rebuild();
});

mccooeyFile.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = parseMcCooey(text);
    const id = file.name.replace(/\.(txt|html)$/i, '').replace(/\s+/g, '_');
    customPolyhedra.set(id, parsed);
    populatePolySelect(polySearch.value, id);
    polySelect.value = id;
    polySelect.dispatchEvent(new Event('change'));
  } catch (err) {
    showError(`Erreur import McCooey : ${err.message}`);
  } finally {
    mccooeyFile.value = '';
  }
});

dslFile.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    parseDSL(text); // validate syntax before loading
    activeSavedId = null;
    savedSelect.value = '';
    presetSelect.value = '';
    btnDeleteSave.disabled = true;
    codeEditor.value = text;
    saveDraft(text);
    activeDocName = file.name.replace(/\.(hedra|plstd|dsl|txt)$/i, '');
    cleanCodeSnapshot = text;
    updateDocTitle();
    await rebuild();
    setStatus(`Script Hedra « ${file.name} » importé`);
  } catch (err) {
    showError(`Erreur import .hedra : ${err.message}`);
  } finally {
    dslFile.value = '';
  }
});

codeEditor.addEventListener('input', () => {
  saveDraft(codeEditor.value);
  updateDocTitle();
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(rebuild, 260);
});

codeEditor.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    clearTimeout(debounceTimer);
    rebuild();
  }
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

toggleRotate.addEventListener('change', () => viewer.setAutoRotate(toggleRotate.checked));

poseFreeRadio.addEventListener('change', () => {
  if (poseFreeRadio.checked) {
    clearPoseToFree();
    setStatus('Vue libre');
  }
});
poseRestingRadio.addEventListener('change', () => {
  if (poseRestingRadio.checked) runPoseCalculation('resting');
});
poseHangingRadio.addEventListener('change', () => {
  if (poseHangingRadio.checked) runPoseCalculation('hanging');
});
btnPoseRecalc.addEventListener('click', () => {
  if (poseMode !== 'free') runPoseCalculation(poseMode);
});
poseSocleCheck.addEventListener('change', () => {
  if (activePoseData && poseMode === 'resting' && !poseStale) {
    viewer.setPose(activePoseData, getPoseOptions());
  }
});
poseRingCheck.addEventListener('change', () => {
  if (activePoseData && poseMode === 'hanging' && !poseStale) {
    viewer.setPose(activePoseData, getPoseOptions());
  }
});

btnDSL.addEventListener('click', () => {
  const safeBase = (activeDocName || currentProgram?.base || 'polyhedron')
    .replace(/[^a-zA-Z0-9À-ÿ_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const filename = `${safeBase || 'polyhedron'}.hedra`;
  downloadBlob(new Blob([codeEditor.value], { type: 'text/plain;charset=utf-8' }), filename);
  setStatus(`Script Hedra exporté : ${filename}`);
});

btnSTL.addEventListener('click', async () => {
  if (!currentMeshData || !currentProgram) return;
  btnSTL.disabled = true;
  setStatus('Calcul booléen Manifold-3D (WASM) en cours…');
  try {
    const diameterMM = Math.max(5, Number(stlScaleInput.value) || 80);
    const poseData = !poseStale ? activePoseData : null;
    const poseOptions = poseData ? getPoseOptions() : null;
    const t0 = performance.now();
    const res = await buildWatertightManifold(currentMeshData, currentProgram, {
      diameterMM,
      poseData,
      poseOptions,
    });
    const dt = (performance.now() - t0).toFixed(0);
    const volCM3 = (res.volumeMM3 / 1000).toFixed(2);
    const suffix = poseData ? (poseData.mode === 'resting' ? '_pose' : '_suspendu') : '';
    exportManifoldToSTL(res, `${currentProgram.base}${suffix}_manifold.stl`);
    setStatus(
      `STL étanche exporté (Ø ${diameterMM} mm${poseData ? `, ${poseData.mode === 'resting' ? 'posé' : 'suspendu'}` : ''}) ! ${res.numTri.toLocaleString('fr-FR')} triangles · ${volCM3} cm³ · ${dt} ms`
    );
  } catch (err) {
    showError(`Export STL Manifold : ${err.message}`);
    setStatus('Échec export STL');
  } finally {
    btnSTL.disabled = false;
  }
});

btnGLB.addEventListener('click', async () => {
  if (!currentProgram) return;
  btnGLB.disabled = true;
  try {
    const diameterMM = Math.max(5, Number(stlScaleInput.value) || 80);
    const poseData = !poseStale ? activePoseData : null;
    const suffix = poseData ? (poseData.mode === 'resting' ? '_pose' : '_suspendu') : '';
    await exportGroupToGLB(viewer.getExportGroup(), `${currentProgram.base}${suffix}.glb`, {
      diameterMM,
      referenceMaxRadius: viewer.getExportScaleRadius(),
    });
    setStatus(`Exporté ${currentProgram.base}${suffix}.glb (Ø ${diameterMM} mm, matériaux conservés pour Blender)`);
  } catch (err) {
    showError(`Export GLB : ${err.message}`);
  } finally {
    btnGLB.disabled = false;
  }
});

btnOBJ.addEventListener('click', () => {
  if (!currentProgram) return;
  const diameterMM = Math.max(5, Number(stlScaleInput.value) || 80);
  const poseData = !poseStale ? activePoseData : null;
  const suffix = poseData ? (poseData.mode === 'resting' ? '_pose' : '_suspendu') : '';
  exportGroupToOBJ(viewer.getExportGroup(), `${currentProgram.base}${suffix}.obj`, {
    diameterMM,
    referenceMaxRadius: viewer.getExportScaleRadius(),
  });
  setStatus(`Exporté ${currentProgram.base}${suffix}.obj (Ø ${diameterMM} mm)`);
});

// Boot
async function init() {
  refreshSavedSelect(null);
  try {
    fullCatalog = await loadCatalog();
    populatePolySelect('');
    const link = document.getElementById('mccooey-link');
    if (link && fullCatalog.length <= 20) {
      link.href = 'https://dmccooey.com/polyhedra/';
      link.textContent = '📖 dmccooey.com ↗';
    }
  } catch (err) {
    showError(`Catalogue local : ${err.message}`);
  }

  const draft = loadDraft();
  if (draft) {
    codeEditor.value = draft;
    activeDocName = 'Brouillon';
    cleanCodeSnapshot = '';
  } else {
    codeEditor.value = PRESETS[0].code;
    presetSelect.value = PRESETS[0].id;
    activeDocName = PRESETS[0].label;
    cleanCodeSnapshot = PRESETS[0].code;
  }
  updateDocTitle();
  setCodeDrawerOpen(codeDrawerOpen);
  await rebuild();
  viewer.resize();
}

init();
