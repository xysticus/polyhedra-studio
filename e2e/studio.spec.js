import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const COV_DIR = process.env.E2E_COVERAGE_DIR || '';

if (COV_DIR) {
  fs.mkdirSync(COV_DIR, { recursive: true });
  test.beforeEach(async ({ page }) => {
    await page.coverage.startJSCoverage({ resetOnNavigation: false });
  });
  test.afterEach(async ({ page }, testInfo) => {
    const entries = await page.coverage.stopJSCoverage();
    const srcEntries = entries.filter((e) => e.url.includes('/src/') && e.url.endsWith('.js'));
    const safe = testInfo.title.replace(/[^a-z0-9]+/gi, '_');
    fs.writeFileSync(path.join(COV_DIR, `e2e_${safe}.json`), JSON.stringify(srcEntries));
  });
}

async function waitForStudioReady(page) {
  await page.goto('/');
  await expect(page.locator('#catalog-count')).toContainText('792', { timeout: 15_000 });
  await expect(page.locator('#viewport canvas')).toBeVisible();
  await expect(page.locator('#status-bar')).not.toHaveText('Chargement…', { timeout: 15_000 });
}

/** Loads an example through the examples window, as a user would. */
async function chooseExample(page, id) {
  await page.locator('#example-trigger').click();
  await page.locator('.example-modal .em-search').fill(id);
  await page.locator(`.example-card[data-example="${id}"]`).click();
  await expect(page.locator('.example-modal')).toBeHidden();
}

test('E2E 1: App boots with zero console/page errors and active WebGL canvas', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      // Ignore optional MCP WS bridge connection refused when MCP server is not running
      if (!txt.includes('127.0.0.1:5180') && !txt.includes('WebSocket')) {
        errors.push(`console.error: ${txt}`);
      }
    }
  });

  await waitForStudioReady(page);
  const box = await page.locator('#viewport canvas').boundingBox();
  expect(box && box.width > 200 && box.height > 200).toBeTruthy();
  expect(errors).toEqual([]);
});

test('E2E 2: Polyhedron catalog picker search & selection (Cube)', async ({ page }) => {
  await waitForStudioReady(page);

  await page.locator('.poly-picker-trigger').click();
  await expect(page.locator('#pm-search')).toBeVisible();
  await page.locator('#pm-search').fill('Cube');

  const cubeCard = page.locator('.poly-thumb-card', { hasText: /^Cube\b/ }).first();
  await expect(cubeCard).toBeVisible();
  await cubeCard.click();

  await expect(page.locator('#poly-trigger-name')).toContainText('Cube');
  await expect(page.locator('#status-bar')).toContainText('Cube');
});

test('E2E 3: Visual editor slider mutates Hedra code live', async ({ page }) => {
  await waitForStudioReady(page);

  // a model of its own, whatever the first visit shows; the Code drawer opens with it
  await setCode(page, 'POLYHEDRA::base = Dodecahedron\nface(5) {\n  color(#ff7800)\n  frame(thickness: 0.08, ratio: 0.24)\n}', 'Dodecahedron');
  await expect(page.locator('#code-drawer')).not.toHaveClass(/hidden/);
  const beforeCode = await page.locator('#code-editor').inputValue();

  // Select the first operation with sliders: they are in the inspector, on the right
  const opHeader = page.locator('#visual-editor-left .ve-op-card', { hasText: 'frame' }).locator('.ve-op-header').first();
  await expect(opHeader).toBeVisible();
  await opHeader.click();

  const slider = page.locator('#visual-editor-right input[type="range"]').first();
  await expect(slider).toBeVisible();
  const min = Number(await slider.getAttribute('min'));
  const max = Number(await slider.getAttribute('max'));
  const current = Number(await slider.inputValue());
  const nextVal = Math.abs(current - max) > Math.abs(current - min) ? max : min;

  await slider.fill(String(nextVal));
  await slider.dispatchEvent('input');
  await slider.dispatchEvent('change');

  await expect
    .poll(async () => page.locator('#code-editor').inputValue(), { timeout: 5_000 })
    .not.toBe(beforeCode);
});

test('E2E 4: Isolated 3D design sub-view (◫) & Focus lock (◎)', async ({ page }) => {
  await waitForStudioReady(page);

  // Toggle Focus button on first rule
  const focusBtn = page.locator('#visual-editor-left .ve-focus-btn').first();
  await expect(focusBtn).toBeVisible();
  await focusBtn.click();
  await expect(focusBtn).toHaveClass(/is-active/);
  await focusBtn.click();
  await expect(focusBtn).not.toHaveClass(/is-active/);

  // Open floating sub-view window
  const subBtn = page.locator('#visual-editor-left .ve-subview-btn').first();
  await expect(subBtn).toBeVisible();
  await subBtn.click();

  const subWin = page.locator('.subview-panel:not(.hidden)').first();
  await expect(subWin).toBeVisible();
  await expect(subWin.locator('canvas')).toBeVisible();
});

test('E2E: ready-made socles and tables in the designer, then their settings', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#2f6bd6)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const support = page.locator('.ve-group-support');
  const [socle, table] = [support.locator('[data-rule-key="socle"]'), support.locator('[data-rule-key="table"]')];
  await socle.locator('.ve-support-gallery > summary').click();
  await socle.locator('[data-preset="socle_stone"]').click();
  await expect(code).toHaveValue(/socle\(hexagon, size: 1\.2\) \{[^}]*granite: 0\.8/);
  await expect(socle.locator('[data-preset="socle_stone"]')).toHaveClass(/is-active/);

  // the inspector: outline, a number of sides, width; the usual width is not written
  const inspector = page.locator('.ve-inspector');
  await inspector.locator('.ve-socle-outline').selectOption('sides');
  await expect(code).toHaveValue(/socle\(5, size: 1\.2\)/);
  await inspector.locator('.ve-socle-sides').fill('7');
  await inspector.locator('.ve-socle-sides').press('Tab');
  await expect(code).toHaveValue(/socle\(7, size: 1\.2\)/);
  await inspector.locator('[data-setting="size"]').fill('1');
  await expect(code).toHaveValue(/socle\(7\) \{/);

  // another one takes its place; the table only takes a colour and a material
  await socle.locator('[data-preset="socle_round"]').click();
  await expect(code).toHaveValue(/socle \{[^}]*marble: 0\.6/);
  await expect(code).not.toHaveValue(/granite/);
  await table.locator('.ve-support-gallery > summary').click();
  await table.locator('[data-preset="table_oak"]').click();
  await expect(code).toHaveValue(/table \{[^}]*wood: 0\.7/);
  await expect(table.locator('.ve-add-select option')).toHaveCount(3);
  await table.locator('.ve-rule-header .danger').click();
  await expect(code).not.toHaveValue(/table \{/);
  await expect(code).toHaveValue(/socle \{/);
});

test('E2E: a place chosen from its picture in the designer, its settings, then the studio again', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#2f6bd6)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const place = page.locator('.ve-group-scenery [data-rule-key="place"]');
  await place.locator('.ve-support-gallery > summary').click();
  await place.locator('[data-preset="meadow"]').click();
  await expect(code).toHaveValue(/^  place\(meadow\)$/m);
  await expect(place.locator('[data-preset="meadow"]')).toHaveClass(/is-active/);

  // its settings on the right; the usual value is not written, and they stay with another place
  const inspector = page.locator('.ve-inspector');
  const turn = inspector.locator('.ve-field-row').first();
  await turn.locator('.ve-val-input').fill('-90');
  await turn.locator('.ve-val-input').press('Tab');
  await expect(code).toHaveValue(/^  place\(meadow, turn: -90\)$/m);
  await inspector.locator('[data-setting="blur"]').fill('0.2');
  await expect(code).toHaveValue(/^  place\(meadow, turn: -90, blur: 0\.2\)$/m);
  await inspector.locator('[data-setting="blur"]').fill('0');
  await expect(code).not.toHaveValue(/blur:/);
  await place.locator('[data-preset="snow"]').click();
  await expect(code).toHaveValue(/^  place\(snow, turn: -90\)$/m);

  // a table there has a shape, which another wood keeps
  const table = page.locator('.ve-group-support [data-rule-key="table"]');
  await table.locator('.ve-support-gallery > summary').click();
  await table.locator('[data-preset="table_oak"]').click();
  await inspector.locator('.ve-table-shape').selectOption('wide');
  await expect(code).toHaveValue(/^table\(wide\) \{$/m);
  await table.locator('[data-preset="table_walnut"]').click();
  await expect(code).toHaveValue(/^table\(wide\) \{\n  color\(#6b4429\)/m);
  await expect(table.locator('[data-preset="table_walnut"]')).toHaveClass(/is-active/);
  await inspector.locator('.ve-table-shape').selectOption('straight');
  await inspector.locator('[data-setting="edge"]').fill('4.5');
  await inspector.locator('[data-setting="turn"]').fill('12');
  await expect(code).toHaveValue(/^table\(straight, edge: 4\.5, turn: 12\) \{$/m);
  await inspector.locator('.ve-table-shape').selectOption('round');
  await expect(code).toHaveValue(/^table \{$/m);
  await place.locator('.ve-rule-title').click();

  // animated, then fixed again
  await turn.locator('.ve-anim-btn').click();
  await expect(code).toHaveValue(/^  place\(snow, turn: [a-z_]+\(.*-90\)\)$/m);
  await expect(page.locator('[data-track="background.turn"]')).toBeVisible();
  await turn.locator('.ve-anim-off').click();
  await expect(code).toHaveValue(/^  place\(snow, turn: -90\)$/m);

  await place.locator('.ve-rule-header .danger').click();
  await expect(code).not.toHaveValue(/studio|place\(/);
  await expect(inspector).toHaveCount(0);
});

test('E2E: the studio and its box set in the designer', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#2f6bd6)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const inspector = page.locator('.ve-inspector');
  const studio = page.locator('.ve-group-scenery [data-rule-key="studio"]');

  // nothing is written until a setting moves
  await studio.locator('.ve-rule-title').click();
  await expect(inspector.locator('.ve-studio-fields')).toBeVisible();
  await expect(code).not.toHaveValue(/studio/);
  await inspector.locator('[data-setting="reflections"]').fill('0.7');
  await expect(code).toHaveValue(/^studio \{\n  reflections\(0\.7\)\n\}$/m);
  await inspector.locator('select').first().selectOption('bright');
  await expect(code).toHaveValue(/^studio\(bright\) \{$/m);
  await expect(studio.locator('.ve-rule-title')).toContainText(/Bright|Lumineux/);
  // the rim light, out in bright, is lit again; the key light is turned
  await inspector.locator('.ve-lamp-head input').nth(2).check();
  await expect(code).toHaveValue(/^  light\(rim, intensity: 1\)$/m);
  await inspector.locator('[data-setting="azimuth"]').first().fill('90');
  await expect(code).toHaveValue(/^  light\(key, azimuth: 90\)$/m);
  // how far it stands, and the width of its panel
  await inspector.locator('[data-setting="distance"]').first().fill('4');
  await inspector.locator('[data-setting="size"]').first().fill('1.5');
  await expect(code).toHaveValue(/^  light\(key, azimuth: 90, distance: 4, size: 1\.5\)$/m);

  // a box: added, set, then taken away
  const box = page.locator('.ve-group-scenery [data-rule-key="box"]');
  await box.locator('.ve-box-add').click();
  await expect(code).toHaveValue(/^  box\(\)$/m);
  await expect(inspector.locator('.ve-box-fields')).toBeVisible();
  await inspector.locator('[data-setting="size"]').fill('8');
  await inspector.locator('.ve-box-fields select').last().selectOption('3');
  await expect(code).toHaveValue(/^  box\(size: 8, walls: 3\)$/m);
  // the eye hides it and keeps its settings, then shows it again
  await box.locator('.ve-eye-btn').click();
  await expect(code).toHaveValue(/^  box\(size: 8, walls: 3, hidden: 1\)$/m);
  await expect(box).toHaveClass(/is-hidden-item/);
  await box.locator('.ve-eye-btn').click();
  await expect(code).toHaveValue(/^  box\(size: 8, walls: 3\)$/m);
  await box.locator('.ve-rule-title').click();
  // from below, the ambient light takes the colour of the box, until one is chosen; ↺ gives it back
  await studio.locator('.ve-rule-title').click();
  const ground = inspector.locator('.ve-studio-fields .ve-hex-input').nth(1);
  await expect(ground).toHaveValue('#eef2f7');
  await ground.fill('#112233');
  await ground.press('Tab');
  await expect(code).toHaveValue(/^  ambient\(ground: #112233\)$/m);
  await ground.locator('..').locator('.ve-icon-btn').click();
  await expect(code).not.toHaveValue(/ambient\(/);
  await expect(ground).toHaveValue('#eef2f7');
  await box.locator('.ve-rule-title').click();
  await box.locator('.ve-rule-header .danger').click();
  await expect(code).not.toHaveValue(/box\(/);

  // back to the usual studio
  await studio.locator('.ve-rule-header .danger').click();
  await expect(code).not.toHaveValue(/studio|light\(/);
});

test('E2E: a panorama of Poly Haven by its address: the small file, then the sharp one; an address that fails is told', async ({ page }) => {
  await waitForStudioReady(page);
  const asked = [];
  await page.route('https://dl.polyhaven.org/**', (route) => {
    const file = route.request().url().split('/').at(-1);
    asked.push(file);
    if (file.startsWith('nowhere')) return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } });
    return route.fulfill({ path: 'public/backgrounds/meadow.hdr', headers: { 'access-control-allow-origin': '*' } });
  });
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#2f6bd6)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const place = page.locator('.ve-group-scenery [data-rule-key="place"]');
  await place.locator('.ve-support-gallery > summary').click();
  const address = place.locator('.ve-place-address input');
  await address.fill('https://example.org/a/venice_sunset');
  await address.press('Enter');
  await expect(place.locator('.ve-place-wrong')).toBeVisible();
  await expect(code).not.toHaveValue(/place\(/);

  await address.fill('https://polyhaven.com/a/venice_sunset?tab=1');
  await address.press('Enter');
  await expect(code).toHaveValue(/^  place\(https:\/\/polyhaven\.com\/a\/venice_sunset\)$/m);
  await expect(place.locator('.ve-rule-title')).toHaveText('Place — Venice Sunset');
  await expect(address).toHaveValue('https://polyhaven.com/a/venice_sunset');
  await expect(page.locator('.ve-place-page')).toHaveAttribute('href', 'https://polyhaven.com/a/venice_sunset');
  await expect.poll(() => asked).toEqual(['venice_sunset_1k.hdr', 'venice_sunset_4k.hdr']);
  await expect(page.locator('#error-box')).toBeHidden();

  await setCode(page, 'POLYHEDRA::base = Cube\nstudio { place(https://polyhaven.com/a/nowhere) }\nface(4) {\n  color(#2f6bd6)\n}', 'Cube');
  await expect(page.locator('#error-box')).toContainText('nowhere');
});

test('E2E 5: Model on a socle and a table, theme toggle & language switch', async ({ page }) => {
  await waitForStudioReady(page);

  // the socle and the table come from the code; hanging the model leaves them, and Libre brings them back
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#2f6bd6)\n}\nsocle(round) {\n  extrude(height: 0.1a)\n}\ntable {\n  color(#c8995f)\n}', 'Cube');
  const parts = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-glb').click()]);
    const glb = fs.readFileSync(await file.path());
    const names = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()).nodes.map((n) => n.name);
    return ['Socle', 'Table'].map((name) => names.includes(name));
  };
  await expect.poll(parts).toEqual([true, true]);
  await page.locator('#pose-hanging').check({ force: true });
  await expect(page.locator('#pose-ring-label')).toBeVisible();
  await expect(page.locator('#printability-badge')).toContainText('1 ', { timeout: 20_000 });
  await expect.poll(parts).toEqual([false, false]);
  await page.locator('#pose-free').check({ force: true });
  await expect.poll(parts).toEqual([true, true]);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#2f6bd6)\n}', 'Cube');
  await expect.poll(parts).toEqual([false, false]);

  // Theme toggle
  const htmlEl = page.locator('html');
  const beforeTheme = await htmlEl.getAttribute('data-theme');
  await page.locator('#btn-theme').click();
  const afterTheme = await htmlEl.getAttribute('data-theme');
  expect(afterTheme).not.toBe(beforeTheme);

  // Language switch EN -> FR
  await page.locator('#lang-select').selectOption('en');
  await expect(page.locator('[data-i18n="exportLabel"]')).toHaveText('Export:');
  await page.locator('#lang-select').selectOption('fr');
  await expect(page.locator('[data-i18n="exportLabel"]')).toHaveText('Exporter :');
});

test('E2E 6: Real browser downloads for PNG, OBJ, GLB, STL (Manifold-3D), and .hedra', async ({ page }) => {
  await waitForStudioReady(page);

  // Switch to simple Cube preset via code so STL Manifold is super fast
  await page.locator('#btn-toggle-code').click();
  const codeEditor = page.locator('#code-editor');
  await codeEditor.fill(`POLYHEDRA::base = Cube
STL::size = 60
face(4) {
  color(#1e3a5f)
  engrave(motif: star, mode: relief, depth: 0.04, scale: 0.75, color: #fbbf24)
}
edges { tube(radius: 0.025, segments: 8, color: #38bdf8) }`);
  await codeEditor.dispatchEvent('input');
  await expect(page.locator('#status-bar')).toContainText('Cube', { timeout: 10_000 });

  // 1. PNG download
  const [pngDl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-png').click()]);
  expect(pngDl.suggestedFilename()).toBe('Cube.png');
  const pngBuf = fs.readFileSync(await pngDl.path());
  expect([...pngBuf.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(pngBuf.byteLength).toBeGreaterThan(2000);

  // 2. OBJ download
  const [objDl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-obj').click()]);
  expect(objDl.suggestedFilename()).toBe('Cube.obj');
  const objText = fs.readFileSync(await objDl.path(), 'utf8');
  expect(objText).toContain('# Polyhedra Studio');
  expect(objText).toMatch(/^v /m);

  // 3. GLB download
  const [glbDl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-glb').click()]);
  expect(glbDl.suggestedFilename()).toBe('Cube.glb');
  const glbBuf = fs.readFileSync(await glbDl.path());
  expect(glbBuf.subarray(0, 4).toString('ascii')).toBe('glTF');

  // 4. STL (Manifold-3D WASM) download
  const [stlDl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-stl').click()]);
  expect(stlDl.suggestedFilename()).toBe('Cube_manifold.stl');
  const stlBuf = fs.readFileSync(await stlDl.path());
  const numTris = stlBuf.readUInt32LE(80);
  expect(numTris).toBeGreaterThan(100);
  expect(stlBuf.byteLength).toBe(84 + numTris * 50);

  // 5. .hedra download
  const [dslDl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-dsl').click()]);
  expect(dslDl.suggestedFilename()).toMatch(/\.hedra$/);
  const dslText = fs.readFileSync(await dslDl.path(), 'utf8');
  expect(dslText).toContain('POLYHEDRA::base = Cube');
});

test('E2E 7: LocalStorage draft persistence across reload & real browser SVG motif import', async ({ page }) => {
  await waitForStudioReady(page);

  // Write a custom draft and verify it survives page.reload()
  await page.locator('#btn-toggle-code').click();
  const customCode = `POLYHEDRA::base = Dodecahedron\nface(5) {\n  color(#0ea5e9)\n  engrave(motif: rosette, mode: relief, depth: 0.03, color: #fbbf24)\n}`;
  await page.locator('#code-editor').fill(customCode);
  await page.locator('#code-editor').dispatchEvent('input');
  await expect(page.locator('#status-bar')).toContainText('Dodecahedron', { timeout: 10_000 });

  await page.reload();
  await expect(page.locator('#catalog-count')).toContainText('792', { timeout: 15_000 });
  await expect(page.locator('#status-bar')).toContainText('Dodecahedron', { timeout: 10_000 });

  // Test real browser SVG motif import via DOMParser + SVGLoader
  await openOp(page, 'engrave');
  const svgInput = page.locator('#visual-editor-right input[type="file"][accept*=".svg"]').first();
  {
    const sampleSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M 50 10 L 90 90 L 10 90 Z" fill="#000"/></svg>'
    );
    await svgInput.setInputFiles({ name: 'e2e_triangle.svg', mimeType: 'image/svg+xml', buffer: sampleSvg });
    await expect(page.locator('#code-editor')).toHaveValue(/svg:e2e_triangle/, { timeout: 5_000 });
  }
});

test('E2E 8: Real mouse drag on 3D gizmo handles (linear, rotate, Shift-snap, dblclick reset)', async ({ page }) => {
  await waitForStudioReady(page);

  // Load a Cube with extrude (has both linear handles like height/scale and rotate handle twist)
  await page.locator('#btn-toggle-code').click();
  await page.locator('#code-editor').fill(`POLYHEDRA::base = Cube
face(4) {
  color(#1e3a5f)
  extrude(height: 0.28, scale: 0.72, twist: 25, steps: 6)
}`);
  await page.locator('#code-editor').dispatchEvent('input');
  await expect(page.locator('#status-bar')).toContainText('Cube', { timeout: 10_000 });

  // Open the face(4) 3D design sub-view
  await page.locator('#visual-editor-left .ve-subview-btn').first().click();
  const subWin = page.locator('.subview-panel:not(.hidden)').first();
  await expect(subWin).toBeVisible();
  await expect(subWin.locator('canvas')).toBeVisible();

  const getTargets = () =>
    subWin.evaluate((el) => el.__designSubView?.getGizmoScreenTargets() || []);

  const targets = await getTargets();
  const linearHandle = targets.find((t) => t.mode === 'linear');
  const rotateHandle = targets.find((t) => t.mode === 'rotate');
  expect(linearHandle).toBeTruthy();
  expect(rotateHandle).toBeTruthy();

  // 1. Hover linear handle -> cursor becomes 'grab'
  await page.mouse.move(linearHandle.clientX, linearHandle.clientY);
  await expect
    .poll(() => subWin.locator('canvas').evaluate((c) => c.style.cursor))
    .toBe('grab');

  // 2. Drag linear handle with real mouse -> code updates
  const codeBeforeLinear = await page.locator('#code-editor').inputValue();
  await page.mouse.down();
  await page.mouse.move(
    linearHandle.clientX + linearHandle.dragDX,
    linearHandle.clientY + linearHandle.dragDY,
    { steps: 6 }
  );
  await page.mouse.up();
  await expect
    .poll(() => page.locator('#code-editor').inputValue(), { timeout: 5_000 })
    .not.toBe(codeBeforeLinear);

  // 3. Re-query updated handle position, Shift-drag & double-click reset to default
  const afterLinearTargets = await getTargets();
  const sameLinear = afterLinearTargets.find((t) => t.key === linearHandle.key);
  expect(sameLinear).toBeTruthy();
  await page.keyboard.down('Shift');
  await page.mouse.move(sameLinear.clientX, sameLinear.clientY);
  await page.mouse.down();
  await page.mouse.move(sameLinear.clientX + sameLinear.dragDX * 0.5, sameLinear.clientY + sameLinear.dragDY * 0.5, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Shift');

  const beforeResetTargets = await getTargets();
  const resetLinear = beforeResetTargets.find((t) => t.key === linearHandle.key);
  await page.mouse.dblclick(resetLinear.clientX, resetLinear.clientY);
  await page.waitForTimeout(150);

  // 4. Drag rotate handle horizontally -> twist parameter updates in code
  const rotTargets = await getTargets();
  const rot = rotTargets.find((t) => t.mode === 'rotate');
  expect(rot).toBeTruthy();
  const codeBeforeRot = await page.locator('#code-editor').inputValue();
  await page.mouse.move(rot.clientX, rot.clientY);
  await expect
    .poll(() => subWin.locator('canvas').evaluate((c) => c.style.cursor))
    .toBe('grab');
  await page.mouse.down();
  await page.mouse.move(rot.clientX + rot.dragDX, rot.clientY + rot.dragDY, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() => page.locator('#code-editor').inputValue(), { timeout: 5_000 })
    .not.toBe(codeBeforeRot);

  // 5. Drag sub-view header left to reposition window, then close it
  const headerBox = await subWin.locator('.subview-header').boundingBox();
  await page.mouse.move(headerBox.x + 40, headerBox.y + 12);
  await page.mouse.down();
  await page.mouse.move(headerBox.x - 40, headerBox.y + 42, { steps: 4 });
  await page.mouse.up();
  const movedBox = await subWin.boundingBox();
  expect(movedBox.x).toBeLessThan(headerBox.x - 20);
});

test('E2E: rules unused by the polyhedron wait in the reserve; presets can keep the polyhedron', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#btn-toggle-code').click();
  const main = page.locator('#code-editor');
  const reserve = page.locator('#code-reserve');

  // Jewel on its own polyhedron: 3, 4, 5 shown; 6, 8, 10 and * in reserve
  await chooseExample(page, 'rhombicosi_jewel');
  await expect(main).toHaveValue(/base = Rhombicosidodecahedron/);
  await expect(main).toHaveValue(/face\(5\)/);
  await expect(main).not.toHaveValue(/face\(8\)/);
  await expect(page.locator('#code-reserve-summary')).toContainText('face(6), face(8), face(10), face(*)');
  await expect(page.locator('#doc-title')).not.toContainText('•');

  // "Keep polyhedron": only the style changes, and rules come back from the reserve
  await page.locator('#preset-keep').check();
  await chooseExample(page, 'dodeca_spire');
  await expect(main).toHaveValue(/base = Rhombicosidodecahedron/);
  await expect(main).toHaveValue(/face\(3\)[\s\S]*twist: 120/);
  await expect(page.locator('#doc-title')).not.toContainText('•');

  // Editing a reserve rule keeps it there and marks the document as modified
  await page.locator('#code-reserve-summary').click();
  await reserve.fill((await reserve.inputValue()).replace('#4f46e5', '#abcdef'));
  await expect(page.locator('#doc-title')).toContainText('•');
  await expect(reserve).toHaveValue(/#abcdef/);

  // Typing a rule for an absent face type must not make it vanish while typing
  await main.focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\nface(12) { color(#ffffff) }');
  await page.waitForTimeout(600);
  await expect(main).toHaveValue(/face\(12\)/);

  // Replacing the whole main code replaces the whole program
  await main.fill('POLYHEDRA::base = Cube\nface(4) { color(#ffffff) }');
  await expect(page.locator('#code-reserve-panel')).toBeHidden();
  await expect(page.locator('#error-box')).toBeHidden();
});

test('E2E: in the designer, rules with no effect on the polyhedron are folded in the reserve of their section', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#lang-select').selectOption('en');
  const rules = 'face(4) { color(#ffffff) }\nface(8) { color(#ff0000) }\nedges(8, 8) { prism(radius: 0.05) }\nvertices(5) { sphere(radius: 0.1) }';
  await setCode(page, `POLYHEDRA::base = Cube\n${rules}`, 'Cube');
  const left = page.locator('#visual-editor-left');
  const reserves = left.locator('.ve-reserve');
  await expect(reserves).toHaveCount(3);
  const faces = left.locator('[data-section="faces"]');
  const reserve = faces.locator('.ve-reserve');
  await expect(reserve.locator(':scope > summary')).toHaveText('In reserve (1): face(8)');
  await expect(faces.locator('.ve-badge')).toHaveText('1 rule(s)');
  const idle = reserve.locator('.ve-rule-card[data-rule-key="face:8"]');
  await expect(idle).toBeHidden();

  // opened, its rule can be selected, and the reserve stays open when the panels are built again
  await reserve.locator(':scope > summary').click();
  await idle.locator('.ve-rule-title').click();
  await expect(page.locator('#visual-editor-right .ve-inspector-title')).toContainText('8');
  await faces.locator('.ve-rule-card[data-rule-key="face:4"] .ve-eye-btn').first().click();
  await expect(reserve).toHaveAttribute('open', '');

  // folded, it says that what is being edited is inside
  await reserve.locator(':scope > summary').click();
  await expect(reserve).toHaveClass(/has-selection/);

  // a face(*) that has no face left goes to the reserve, which opens to show it
  await faces.locator('.ve-section-body > .ve-add-btn').click();
  await expect(reserve.locator('.ve-rule-card[data-rule-key="face:*"]')).toBeVisible();

  // another polyhedron: the rule is back among the others
  await setCode(page, `POLYHEDRA::base = TruncatedCube\n${rules}`, 'Truncated');
  await expect(faces.locator('.ve-section-body > .ve-rule-card[data-rule-key="face:8"]')).toBeVisible();
  await expect(reserve.locator(':scope > summary')).toHaveText('In reserve (1): face(4)');
});

test('E2E: the examples window shows groups of thumbnails, searches and loads an example', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#lang-select').selectOption('fr');
  await page.locator('#example-trigger').click();
  const modal = page.locator('.example-modal');
  await expect(modal).toBeVisible();
  // the stone group: seven cards, each with its picture
  await modal.locator('.poly-cat-btn', { hasText: 'Pierre' }).click();
  const cards = modal.locator('.example-card');
  await expect(cards).toHaveCount(7);
  await expect(modal.locator('.em-grid-header')).toContainText('Pierre (7)');
  const img = cards.first().locator('img');
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((el) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  // the search goes through every group
  await modal.locator('.em-search').fill('granit');
  await expect(cards).toHaveCount(2);
  await cards.filter({ hasText: 'Granit rose' }).click();
  await expect(modal).toBeHidden();
  await expect(page.locator('#doc-title')).toContainText('Granit rose');
  // the example chosen is marked when the window opens again; Escape closes it
  await page.locator('#example-trigger').click();
  await expect(modal.locator('.example-card.is-selected')).toContainText('Granit rose');
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
});

test('E2E: a replaced program leaves nothing of its reserve behind', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#btn-toggle-code').click();
  const main = page.locator('#code-editor');
  const panel = page.locator('#code-reserve-panel');
  const cube = 'POLYHEDRA::base = Cube\nface(4) {\n  color(#ffffff)\n}\n';
  const load = async () => {
    await chooseExample(page, 'dodeca_spire');
    await chooseExample(page, 'rhombicosi_jewel');
    await expect(main).toHaveValue(/base = Rhombicosidodecahedron/);
    await expect(panel).toBeVisible();
  };
  const paste = (from) => main.evaluate((el, { text, from }) => {
    el.focus();
    el.setSelectionRange(from, el.value.length);
    const data = new DataTransfer();
    data.setData('text/plain', text);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    document.execCommand('insertText', false, text);
  }, { text: cube, from });

  // selection missing the first character
  await load();
  await paste(1);
  await expect(panel).toBeHidden();
  // ... and undo gives the reserve back
  await page.keyboard.press('Control+z');
  await expect(main).toHaveValue(/Rhombicosidodecahedron/);
  await expect(panel).toBeVisible();

  // text replaced by a script (browser extension...)
  await load();
  await main.evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, cube);
  await expect(panel).toBeHidden();
  await expect(page.locator('#status-bar')).toContainText('Cube');

  // removing a single rule keeps the reserve
  await load();
  await main.evaluate((el) => { el.value = el.value.replace(/face\(5\)[\s\S]*?\n\}/, ''); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(500);
  await expect(panel).toBeVisible();
});

async function setCode(page, code, base) {
  if (await page.locator('#code-drawer.hidden').count()) await page.locator('#btn-toggle-code').click();
  await page.locator('#code-editor').fill(code);
  await page.locator('#code-editor').dispatchEvent('input');
  await expect(page.locator('#status-bar')).toContainText(base, { timeout: 10_000 });
}

async function openOp(page, text) {
  await page.locator('#visual-editor-left .ve-op-card', { hasText: text }).first().locator('.ve-op-header').click();
}

test('E2E 9: motif gallery, whole-face extent and SVG export in the designer', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  engrave(motif: rosette, depth: 0.03)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const editor = page.locator('#visual-editor-right');

  await openOp(page, 'engrave');
  const gallery = editor.locator('.ve-motif-gallery');
  await editor.locator('.ve-motif-gallery-btn').first().click();
  await expect(gallery).toBeVisible();
  expect(await gallery.locator('.ve-motif-thumb').count()).toBeGreaterThanOrEqual(26);
  // every thumbnail draws something
  expect(await gallery.locator('.ve-motif-thumb:not(:has(path))').count()).toBe(0);

  await gallery.locator('[data-motif="weave_warp"]').click();
  await expect(code).toHaveValue(/motif: weave_warp/);
  await expect(page.locator('#error-box')).toBeHidden();

  await editor.locator('select:has(option[value="inside"])').first().selectOption('face');
  await expect(code).toHaveValue(/fit: face/);

  const [dl] = await Promise.all([page.waitForEvent('download'), editor.locator('.ve-svg-export-btn').first().click()]);
  expect(dl.suggestedFilename()).toBe('weave_warp.svg');
  expect(fs.readFileSync(await dl.path(), 'utf8')).toContain('<path');
});

test('E2E 10: spread colours from the designer (pick ⇄ spread)', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nPALETTE::p = #aa0000, #00aa00, #0000aa\nface(4) {\n  color(pick(p))\n}', 'Cube');
  const code = page.locator('#code-editor');
  const btn = page.locator('#visual-editor-right .ve-spread-btn').first();
  await page.locator('#visual-editor-left .ve-rule-card .ve-op-header').first().click();
  await btn.click();
  await expect(code).toHaveValue(/color\(spread\(p\)\)/);
  await expect(page.locator('#visual-editor-right .ve-spread-btn').first()).toHaveClass(/is-active/);
  await page.locator('#visual-editor-right .ve-spread-btn').first().click();
  await expect(code).toHaveValue(/color\(pick\(p\)\)/);
});

test('E2E 11: an unknown motif is announced, then found once its SVG is imported with the script', async ({ page }) => {
  await waitForStudioReady(page);
  const code = 'POLYHEDRA::base = Cube\nface(4) {\n  engrave(motif: svg:e2e_bande)\n}';
  await setCode(page, code, 'Cube');
  await expect(page.locator('#error-box')).toContainText('svg:e2e_bande');

  await page.locator('#dsl-file').setInputFiles([
    { name: 'bande.hedra', mimeType: 'text/plain', buffer: Buffer.from(code) },
    { name: 'e2e_bande.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L9 0L9 3L0 3Z"/></svg>') },
  ]);
  await expect(page.locator('#doc-title')).toContainText('bande');
  await expect(page.locator('#error-box')).toBeHidden();
});

test('E2E 12: snow and icicles from the designer (up / down rules, spikes, stand)', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#aaccee)\n}\nedges {\n  tube(radius: 0.03)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const left = page.locator('#visual-editor-left');
  const right = page.locator('#visual-editor-right');

  await left.locator('.ve-stand-select').selectOption('face');
  await expect(code).toHaveValue(/POLYHEDRA::stand = face/);

  await left.locator('.ve-add-oriented-face').selectOption({ label: await left.locator('.ve-add-oriented-face option', { hasText: 'face(4, up)' }).innerText() });
  await expect(code).toHaveValue(/face\(4, up\) \{\s+color\(#aaccee\)/);

  const card = left.locator('[data-rule-key="edge:0"]');
  await card.locator('.ve-rule-title').click();
  await right.locator('.ve-zone-select').selectOption('down');
  await expect(code).toHaveValue(/edges\(down\) \{/);
  await right.locator('.ve-zone-angle').fill('60');
  await right.locator('.ve-zone-angle').press('Tab');
  await expect(code).toHaveValue(/edges\(down: 60\) \{/);

  await card.locator('select.ve-add-select').selectOption('spikes');
  await expect(code).toHaveValue(/spikes\(.*direction: down\)/);
  await expect(page.locator('#error-box')).toBeHidden();
});

test('E2E 13: the language change reaches presets, tooltips, errors, the manual and the Hedra reference', async ({ page }) => {
  await waitForStudioReady(page);
  const examples = page.locator('.example-modal');
  await page.locator('#lang-select').selectOption('en');
  await expect(page.locator('#example-trigger')).toContainText('Examples');
  await page.locator('#example-trigger').click();
  await expect(examples).toContainText('Basketry');
  await expect(examples).toContainText('All examples');
  await page.keyboard.press('Escape');
  await page.locator('#lang-select').selectOption('ja');
  await page.locator('#example-trigger').click();
  await expect(examples).toContainText('かご細工');
  await expect(examples).not.toContainText('Vannerie');
  await page.keyboard.press('Escape');

  await page.locator('#lang-select').selectOption('es');
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  engrave(motif: svg:absent)\n}', 'Cube');
  await expect(page.locator('#error-box')).toContainText('Motivo desconocido');

  for (const [file, title] of [['user-manual', 'Manual del usuario'], ['tutorial', 'Tutorial'], ['hedra-reference', 'Referencia del lenguaje Hedra']]) {
    await page.goto(`/${file}.html`);
    await expect(page.locator('h1')).toContainText(title);
    await expect(page).toHaveTitle(new RegExp(title));
    await expect(page.locator('main')).not.toContainText(/\{\d|undefined|[«»]?Règle/);
  }
  await page.locator('header select').selectOption('zh');
  await expect(page.locator('h1')).toContainText('Hedra 语言参考');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
  await page.locator('header select').selectOption('fr');
  await expect(page.locator('h1')).toContainText('Référence du langage');
});

test('E2E 14: the view toolbar stays inside the 3D view in every language', async ({ page }) => {
  await waitForStudioReady(page);
  const langs = await page.locator('#lang-select option').evaluateAll((o) => o.map((x) => x.value));
  const view = page.locator('.viewport-wrap');
  await page.locator('#pose-hanging').check();
  for (const width of [1440, 1100]) {
    await page.setViewportSize({ width, height: 900 });
    for (const lang of langs) {
      await page.locator('#lang-select').selectOption(lang);
      const limit = await view.boundingBox();
      for (const el of await page.locator('.toolbar-top .toggle:visible, .toolbar-top button:visible').all()) {
        const box = await el.boundingBox();
        expect(box.x, `${lang} ${width}`).toBeGreaterThanOrEqual(limit.x);
        expect(box.x + box.width, `${lang} ${width}`).toBeLessThanOrEqual(limit.x + limit.width);
      }
    }
    await page.screenshot({ path: test.info().outputPath(`toolbar-${width}.png`) });
    if (width === 1440) {
      await page.locator('#lang-select').selectOption('ru');
      await page.screenshot({ path: test.info().outputPath('toolbar-ru.png') });
    }
  }
});

test('E2E 15: colours per step and per corner from the designer', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nPALETTE::p = #aa0000, #00aa00, #0000aa\nface(4) {\n  extrude(height: 0.2, scale: 0.8)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const row = page.locator('#visual-editor-right .ve-field-row', { hasText: /Couleur par étape|Color per step/ }).first();
  await openOp(page, 'extrude');
  await row.locator('input[type=checkbox]').check();
  await expect(code).toHaveValue(/steps: 6, stepColor: cycle\(#c2327a, #f7bdd3\)/);

  await row.getByRole('button', { name: '+' }).click();
  await expect(row.locator('input[type=color]')).toHaveCount(3);
  await row.getByRole('button', { name: '−' }).click();
  await row.locator('select').first().selectOption('gradient');
  await expect(code).toHaveValue(/stepColor: gradient\(#c2327a, #f7bdd3\)/);

  const corner = page.locator('#visual-editor-right .ve-field-row', { hasText: /Couleur par coin|Color per corner/ }).first();
  await corner.locator('input[type=checkbox]').check();
  await corner.locator('select').last().selectOption('pal:p');
  await expect(code).toHaveValue(/cornerColor: spread\(p\)/);
  await expect(page.locator('#error-box')).toBeHidden();
});

test('E2E 16: begin(subtract) from the designer shows the real hole', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  extrude(outset: 0.01, height: 0.2)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const status = page.locator('#status-bar');
  await expect(status).toContainText(/^Cube · (pieces|pièces)[^·]+· \d+ triangles/);

  const add = page.locator('#visual-editor-left select:has(option[value="begin"])').first();
  await add.selectOption('begin');
  await expect(code).toHaveValue(/begin\(subtract\)/);
  await add.selectOption('extrude');
  await expect(page.locator('#visual-editor-left .ve-flow-pill', { hasText: /Retranché|Subtracted/ })).toHaveCount(1);

  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  extrude(outset: 0.01, height: 0.2)\n  begin(subtract)\n  extrude(outset: -0.1, height: 0.5, scale: 0.5, baseScale: 0.5)\n}', 'Cube');
  // six pierced slabs, made of triangles
  await expect(status).toContainText(/· 192 triangles ·/);
  await expect(page.locator('#error-box')).toBeHidden();
  await expect(page.locator('#printability-badge')).not.toHaveClass(/is-fail/);
});

test('E2E 17: units of a length from the designer', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  extrude(height: 0.2, scale: 0.8)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const row = page.locator('#visual-editor-right .ve-field-row', { hasText: /Hauteur|Height/ }).first();
  await openOp(page, 'extrude');
  await expect(row).toBeVisible();
  await row.locator('.ve-unit-select').selectOption('e'); // edge of the cube: 1.1547
  await expect(code).toHaveValue(/height: 0\.1732e/);
  await expect(row.locator('.ve-val-input')).toHaveValue('0.173'); // the panel is redrawn
  await row.locator('.ve-val-input').fill('0.3');
  await row.locator('.ve-val-input').press('Enter');
  await expect(code).toHaveValue(/height: 0\.3e/);
  await row.locator('.ve-val-input').fill('0.5a');
  await row.locator('.ve-val-input').press('Enter');
  await expect(code).toHaveValue(/height: 0\.5a/);
  await expect(row.locator('.ve-unit-select')).toHaveValue('a');
  await row.locator('.ve-unit-select').selectOption('');
  await expect(code).toHaveValue(/height: 0\.2887/);

  await expect(row.locator('.ve-unit-select')).toHaveValue('');
  const scale = page.locator('#visual-editor-right .ve-field-row', { hasText: /chelle|[Ss]cale/ }).first();
  await scale.locator('.ve-unit-select').selectOption('e');
  await expect(code).toHaveValue(/scale: -0\.1e/);
  await expect(page.locator('#error-box')).toBeHidden();

  // the handles of the tuning window understand it
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.locator('#visual-editor-left .ve-subview-btn, #visual-editor-left button', { hasText: '◫' }).first().click();
  await expect(page.locator('.subview-panel').first()).toBeVisible();
  await page.waitForTimeout(400);
  expect(errors).toEqual([]);
});

test('E2E 18: rule variants from the designer', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  frame(thickness: 0.1)\n}\nedges {\n  tube(radius: 0.03)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const left = page.locator('#visual-editor-left');
  const right = page.locator('#visual-editor-right');
  await left.locator('[data-rule-key="face:4"] .ve-rule-title').click();
  await right.locator('.ve-variant-btn').click();
  await expect(left.locator('.ve-rule-card[data-rule-key^="face:4"]')).toHaveCount(2);
  expect((await code.inputValue()).match(/face\(4\)/g)).toHaveLength(2);
  await expect(code).toHaveValue(/POLYHEDRA::seed = 42/);
  // the new variant is the one shown
  await expect(right.locator('.ve-variant-chance')).toContainText('50 %');

  const second = left.locator('.ve-rule-card[data-rule-key="face:4#2"]');
  await right.locator('.ve-variant-weight').fill('3');
  await right.locator('.ve-variant-weight').press('Enter');
  await expect(code).toHaveValue(/face\(4, weight: 3\)/);
  await expect(right.locator('.ve-variant-chance')).toContainText('75 %');

  await second.locator('.ve-rule-header .danger').click();
  await expect(left.locator('.ve-rule-card[data-rule-key^="face:4"]')).toHaveCount(1);
  await expect(code).toHaveValue(/face\(4\) \{/);

  await left.locator('[data-rule-key="edge:0"] .ve-rule-title').click();
  await right.locator('.ve-variant-btn').click();
  expect((await code.inputValue()).match(/^edges \{/gm)).toHaveLength(2);
  await expect(page.locator('#error-box')).toBeHidden();
});

test('E2E 19: reusable shapes from the designer', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#f9c450)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const left = page.locator('#visual-editor-left');
  const section = left.locator('[data-section="shapes"]');
  await section.locator(':scope > summary').click();
  page.once('dialog', (d) => d.accept('bourgeon doré'));
  await section.locator('.ve-add-shape').click();
  await expect(code).toHaveValue(/shape bourgeon_dore \{\n {2}extrude/);

  const face = left.locator('.ve-rule-card[data-rule-key="face:4"]');
  await face.locator('.ve-add-row .ve-add-select').selectOption('shape:bourgeon_dore');
  await expect(code).toHaveValue(/face\(4\) \{[^}]*bourgeon_dore\(\)/);
  await expect(face.locator('.ve-shape-call')).toContainText('bourgeon_dore');

  const shape = section.locator('.ve-shape-card').first();
  await expect(shape.locator('option[value="shape:bourgeon_dore"]')).toHaveCount(0);
  await shape.locator('.ve-subview-btn').click();
  await expect(page.locator('.subview-panel:not(.hidden)')).toHaveCount(1);
  // a call to the shape leads to its settings
  await face.locator('.ve-shape-call .ve-op-title').click();
  await page.locator('#visual-editor-right .ve-variant-btn').click();
  await expect(section.locator('.ve-shape-card')).toHaveCount(2);
  await expect(code).toHaveValue(/POLYHEDRA::seed = 42/);

  for (const left of [1, 0]) {
    await section.locator('.ve-shape-card').first().locator('.ve-rule-header .danger').click();
    await expect(section.locator('.ve-shape-card')).toHaveCount(left);
  }
  await expect(code).not.toHaveValue(/bourgeon/);
  await expect(page.locator('#error-box')).toBeHidden();
});

test('E2E: begin(subtract, from: all) from the designer pierces the vertices', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  extrude(outset: 0.01, height: 0.2)\n}\nvertices {\n  color(#ff0000)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const add = page.locator('#visual-editor-left select:has(option[value="sphere"])').first();
  await expect(add.locator('option[value="begin"]')).toHaveText(/Ajouter ou retrancher|Add or subtract/);
  await add.selectOption('begin');
  await expect(code).toHaveValue(/begin\(subtract, from: all\)/);
  await add.selectOption('sphere');
  await expect(page.locator('#error-box')).toBeHidden();

  const row = page.locator('.ve-field-row', { hasText: /Retrancher à|Subtract from/ }).first();
  await openOp(page, '(begin)');
  await row.locator('select').selectOption('self');
  await expect(code).toHaveValue(/begin\(subtract\)/);
  await row.locator('select').selectOption('all');
  await expect(code).toHaveValue(/begin\(subtract, from: all\)/);
  await expect(page.locator('#error-box')).toBeHidden();

  // the Spring preset: each flower has its heart in a well
  await chooseExample(page, 'spring_flowers');
  await expect(page.locator('#status-bar')).toContainText('24');
  await expect(page.locator('#error-box')).toBeHidden();
  await expect(page.locator('#printability-badge')).toHaveClass(/is-ok/, { timeout: 15000 });
});

test('E2E: the side panels can be resized, and the sliders take their whole width', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Dodecahedron\nface(5) {\n  color(#ff7800)\n  frame(thickness: 0.08, ratio: 0.24)\n}', 'Dodecahedron');
  await page.locator('#btn-close-code').click(); // the drawer closed again: the widths are those of the panels
  const width = (sel) => page.locator(sel).evaluate((el) => el.offsetWidth);
  await openOp(page, 'frame');
  const slider = page.locator('.ve-range:visible').first();
  await expect(slider).toBeVisible({ timeout: 5000 });
  expect((await slider.boundingBox()).width).toBeGreaterThan(220);

  const drag = async (side, by) => {
    const box = await page.locator(`.panel-handle[data-panel="${side}"]`).boundingBox();
    await page.mouse.move(box.x + 4, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(box.x + 4 + by, box.y + 300, { steps: 4 });
    await page.mouse.up();
  };
  const left = await width('.sidebar-left');
  const right = await width('.sidebar-right');
  await drag('left', 120);
  await drag('right', -90);
  expect(await width('.sidebar-left')).toBe(left + 120);
  expect(await width('.sidebar-right')).toBe(right + 90);
  await expect.poll(() => width('#viewport canvas')).toBe(await width('#viewport'));

  await page.reload();
  expect(await width('.sidebar-left')).toBe(left + 120);
  await drag('left', 2000);
  expect(await width('#viewport')).toBeGreaterThan(200);
  await page.locator('.panel-handle[data-panel="left"]').dblclick({ position: { x: 4, y: 300 } });
  expect(await width('.sidebar-left')).toBe(left);

  await page.locator('#btn-toggle-code').click();
  const code = await width('.sidebar-code');
  await drag('code', -50);
  expect(await width('.sidebar-code')).toBe(code + 50);
  await openOp(page, 'frame');
  await page.screenshot({ path: process.env.SHOT || 'test-results/panels.png' });
});

test('E2E: the inspector shows the model, then the rule or the operation that was chosen', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nMATERIAL::soie = roughness: 0.4\nface(4) {\n  color(#f9c450)\n  extrude(outset: 0.01, height: 0.2)\n}\nedges {\n  tube(radius: 0.03)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const left = page.locator('#visual-editor-left');
  const right = page.locator('.sidebar-right');
  const title = right.locator('.ve-inspector-title');
  const row = (key, op) => left.locator(`[data-rule-key="${key}"] .ve-op-card[data-op="${op}"]`);

  // nothing chosen: the model
  await expect(page.locator('#poly-info')).toBeVisible();
  await expect(right.locator('.ve-model-stats')).toContainText(/\d+ × \d+ × \d+ mm/);
  await expect(left.locator('input[type="range"]')).toHaveCount(0);

  // an operation, moved: the choice follows it
  await row('face:4', 1).locator('.ve-op-title').click();
  await expect(page.locator('#poly-info')).toBeHidden();
  await expect(title).toContainText('face(4)');
  await expect(title).toContainText('extrude');
  await row('face:4', 1).getByRole('button', { name: '▲' }).click();
  await expect(code).toHaveValue(/extrude[^}]*color/);
  await expect(row('face:4', 0)).toHaveClass(/is-selected/);
  await expect(title).toContainText('extrude');

  // its rule, with all its operations
  await right.locator('.ve-inspector-up').click();
  await expect(right.locator('.ve-op-card')).toHaveCount(2);

  // an operation just added is chosen, then deleted: back to its rule
  await left.locator('[data-rule-key="edge:0"] .ve-add-select').selectOption('beads');
  await expect(row('edge:0', 1)).toHaveClass(/is-selected/);
  await row('edge:0', 1).locator('.danger').click();
  await expect(title).toHaveText('edges');
  await left.locator('[data-rule-key="edge:0"] .ve-rule-header .danger').click();
  await expect(page.locator('#poly-info')).toBeVisible();

  // a material; the settings stay put while a slider moves
  await left.locator('details', { hasText: 'soie' }).locator(':scope > summary').first().click();
  await left.locator('.ve-palette-name', { hasText: 'soie' }).click();
  await right.locator('input[type="range"]').first().fill('0.5');
  await expect(code).toHaveValue(/soie = .*metalness: 0\.5/);
  await right.locator('.ve-inspector-close').click();
  await expect(page.locator('#poly-info')).toBeVisible();

  // a click on the model
  const box = await page.locator('#viewport canvas').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(title).toContainText('face(4)');
  await expect(page.locator('#error-box')).toBeHidden();
  await page.screenshot({ path: process.env.SHOT2 || 'test-results/inspector.png' });
});

test('E2E: models saved in the browser are listed, loaded again and deleted', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#lang-select').selectOption('fr');
  const answers = ['Mon cube e2e', true];
  page.on('dialog', (d) => {
    const a = answers.shift();
    if (typeof a === 'string') d.accept(a);
    else d.accept();
  });
  const saved = 'POLYHEDRA::base = Cube\nface(4) {\n  color(#123456)\n}';
  await setCode(page, saved, 'Cube');
  await page.locator('#btn-save').click();
  await expect(page.locator('#saved-select option', { hasText: 'Mon cube e2e' })).toHaveCount(1);
  await expect(page.locator('#doc-title')).toContainText('Mon cube e2e');

  await setCode(page, 'POLYHEDRA::base = Tetrahedron', 'Tetrahedron');
  const id = await page.locator('#saved-select option', { hasText: 'Mon cube e2e' }).getAttribute('value');
  await page.locator('#saved-select').selectOption(id);
  await expect(page.locator('#code-editor')).toHaveValue(/#123456/);
  await expect(page.locator('#status-bar')).toContainText('Cube');

  await page.locator('#btn-delete-save').click();
  await expect(page.locator('#saved-select option', { hasText: 'Mon cube e2e' })).toHaveCount(0);
  await expect(page.locator('#btn-delete-save')).toBeDisabled();
});

test('E2E: a polyhedron of McCooey is imported from its file', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#lang-select').selectOption('fr');
  await page.locator('#mccooey-file').setInputFiles({
    name: 'Mon Cube.html', mimeType: 'text/html', buffer: fs.readFileSync('public/dmccooey/polyhedra/Cube.html'),
  });
  await expect(page.locator('#code-editor')).toHaveValue(/POLYHEDRA::base = Mon_Cube/);
  await expect(page.locator('#status-bar')).toContainText('Cube');

  await page.locator('#mccooey-file').setInputFiles({ name: 'faux.txt', mimeType: 'text/plain', buffer: Buffer.from('rien') });
  await expect(page.locator('#error-box')).toContainText('McCooey');
});

test('E2E: hanging pose with its ring, a pose made stale by an edit, and the face layers', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#lang-select').selectOption('fr');
  await setCode(page, 'POLYHEDRA::base = Octahedron\nface(3) {\n  extrude(height: 0.1)\n}', /^Octahedron/); // the first model of the studio is an octahedron too, by its name
  await page.locator('#pose-hanging').check({ force: true });
  await expect(page.locator('#pose-ring-label')).not.toHaveClass(/hidden/);
  await page.locator('#pose-ring').check({ force: true });
  await expect(page.locator('#printability-badge')).toContainText(/Volume fermé|Closed volume/, { timeout: 20_000 });

  // a change of shape makes the pose stale: it is computed again on demand
  await setCode(page, 'POLYHEDRA::base = Octahedron\nface(3) {\n  extrude(height: 0.2)\n}', 'Octahedron');
  await expect(page.locator('#btn-pose-recalc')).toBeVisible();
  await page.locator('#btn-pose-recalc').click();
  await expect(page.locator('#btn-pose-recalc')).toBeHidden();

  await page.locator('#pose-free').check({ force: true });
  await expect(page.locator('#pose-ring-label')).toHaveClass(/hidden/);

  // flat and smooth faces exclude each other; neither leaves the wireframe
  await page.locator('#toggle-smooth').check({ force: true });
  await expect(page.locator('#toggle-faces')).not.toBeChecked();
  await page.locator('#toggle-faces').check({ force: true });
  await expect(page.locator('#toggle-smooth')).not.toBeChecked();
  await page.locator('#toggle-faces').uncheck({ force: true });
  await expect(page.locator('#toggle-faces')).not.toBeChecked();
  await expect(page.locator('#toggle-smooth')).not.toBeChecked();
});

test('E2E: palettes and materials are made, changed and removed in the designer', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#lang-select').selectOption('fr');
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#123456)\n}', 'Cube');
  const names = ['ma_pal', 'ma_mat'];
  page.on('dialog', (d) => d.accept(names.shift()));
  const code = page.locator('#code-editor');
  const left = page.locator('#visual-editor-left');

  await left.locator('summary', { hasText: 'Palettes' }).click();
  await left.locator('select', { has: page.locator('option', { hasText: 'Nouvelle palette' }) }).selectOption('__custom__');
  await expect(code).toHaveValue(/PALETTE::ma_pal = #1e3a5f, #fbbf24, #f43f5e/);
  const card = left.locator('.ve-palette-card', { hasText: 'ma_pal' });
  await card.locator('.ve-icon-btn', { hasText: '+' }).click();
  await expect(code).toHaveValue(/PALETTE::ma_pal = #1e3a5f, #fbbf24, #f43f5e, #38bdf8/);
  await card.locator('.ve-swatch-rm').first().click();
  await expect(code).toHaveValue(/PALETTE::ma_pal = #fbbf24, #f43f5e, #38bdf8/);
  await card.locator('.ve-icon-btn.danger').click();
  await expect(code).not.toHaveValue(/PALETTE::ma_pal/);

  await left.locator('summary', { hasText: 'Matières' }).click();
  await left.locator('select', { has: page.locator('option', { hasText: 'Nouvelle matière' }) }).selectOption('__custom__');
  await expect(code).toHaveValue(/MATERIAL::ma_mat = metalness: 0.2, roughness: 0.35/);

  // a new material is used by no rule yet; its inspector gives it to one
  const right = page.locator('#visual-editor-right');
  const matCard = left.locator('.ve-group-defs .ve-material-card', { hasText: 'ma_mat' });
  await expect(matCard.locator('.ve-used-by')).toHaveText('Aucune règle ne l’utilise');
  await right.locator('.ve-apply-material').selectOption('face:4');
  await expect(code).toHaveValue(/color\(#123456\)\s+material\(ma_mat\)/);
  await expect(matCard.locator('.ve-used-by')).toContainText('Utilisée par :');

  // from the definition to the rule, and back
  await matCard.locator('.ve-link-btn', { hasText: 'face(4)' }).click();
  await left.locator('.ve-group-rules .ve-op-card[data-op="1"] .ve-op-title').click();
  await expect(right.locator('.ve-inspector-op .ve-field-label').first()).toHaveText('Matière');

  // the settings start from the value of the material; moving one changes it for this use, unticking it gives it back
  await right.locator('.ve-subpanel-header', { hasText: 'Modifier pour cette utilisation' }).click();
  const rough = right.locator('.ve-field-row', { hasText: 'Rugosité' }).first();
  await expect(rough.locator('.ve-inherited-tag')).toHaveText('hérité');
  await expect(rough.locator('.ve-val-input')).toHaveValue('0.35');
  await rough.locator('.ve-val-input').focus();
  await rough.locator('.ve-val-input').blur();
  await expect(code).toHaveValue(/material\(ma_mat\)/);
  await rough.locator('.ve-slider-arrow.is-up').click();
  await expect(code).toHaveValue(/material\(ma_mat, roughness: 0\.36\)/);
  await expect(rough.locator('.ve-inherited-tag')).toHaveCount(0);
  await expect(rough.locator('input[type="checkbox"]')).toBeChecked();
  await rough.locator('input[type="checkbox"]').uncheck();
  await expect(code).toHaveValue(/material\(ma_mat\)/);
  await expect(rough.locator('.ve-val-input')).toHaveValue('0.35');

  await right.locator('.ve-edit-material').click();
  await expect(right.locator('.ve-inspector-title')).toContainText('ma_mat');
});

test('E2E: random values, hidden and moved operations from the designer', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#lang-select').selectOption('fr');
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#123456)\n  extrude(height: 0.2)\n}', 'Cube');
  const code = page.locator('#code-editor');

  await openOp(page, 'Extru');
  const height = page.locator('#visual-editor-right .ve-field-row', { hasText: 'Hauteur' }).first();
  await height.locator('.ve-rand-btn').click();
  await expect(code).toHaveValue(/height: rand\(/);
  await page.locator('#visual-editor-right .ve-field-row', { hasText: 'Hauteur' }).first().locator('.ve-rand-btn').click();
  await expect(code).not.toHaveValue(/rand\(/);

  await openOp(page, 'Couleur');
  await page.locator('#visual-editor-right .ve-field-row').first().locator('.ve-rand-btn').click();
  await expect(code).toHaveValue(/color\((pick|rand)/);

  // the colour goes below the extrusion, then is hidden
  const colorCard = page.locator('#visual-editor-left .ve-op-card', { hasText: 'Couleur' }).first();
  await colorCard.locator('button', { hasText: '▼' }).click();
  await expect(code).toHaveValue(/extrude\([^)]*\)\n\s*color\(/);
  await page.locator('#visual-editor-left .ve-op-card', { hasText: 'Couleur' }).first().locator('.ve-eye-btn, button[title*="asquer"]').first().click();
  await expect(code).toHaveValue(/hidden: 1\)/);
});

test('E2E: ready-made looks replace the rules of their section only, and can be undone', async ({ page }) => {
  await waitForStudioReady(page);
  await chooseExample(page, 'thick_pierced_faces');
  const code = page.locator('#code-editor');
  const look = (name) => page.locator(`.ve-look-btn[data-look="${name}"]`);
  await expect(page.locator('#code-reserve-panel')).not.toHaveClass(/hidden/); // the example is built
  const before = await code.inputValue();
  const reserve = await page.locator('#code-reserve').inputValue();

  await look('colored').click();
  await expect(code).toHaveValue(/face\(5\) \{\n  color\(#\w{6}\)\n\}\n\nface\(6\) \{\n  color\(#\w{6}\)\n\}/);
  await expect(code).toHaveValue(/vertices \{\n  sphere\(radius: 0\.036/); // the vertices are kept
  await expect(page.locator('#undo-toast')).toBeVisible();
  await page.locator('#btn-undo-look').click();
  await expect(page.locator('#undo-toast')).toBeHidden();
  await expect(code).toHaveValue(before);
  await expect(page.locator('#code-reserve')).toHaveValue(reserve); // the rules waiting for other faces are back too

  await look('extruded').click();
  await expect(code).toHaveValue(/face\(5\) \{\n  material\(matte\)\n  color\(#\w{6}\)\n  extrude\(height: 0\.02, scale: 1, anchor: center\)\n\}/);
  await look('tubes').click();
  await expect(code).toHaveValue(/edges\(5, 6\) \{\n  material\(matte\)\n  color\(#\w{6}\)\n  tube\(radius: 0\.04e, segments: 12\)\n\}/);
  await look('balls').click();
  await expect(code).toHaveValue(/vertices\(3\) \{\n  material\(matte\)\n  color\(#\w{6}\)\n  sphere\(radius: 0\.07e, segments: 16\)\n\}/);
  await expect(code).toHaveValue(/face\(5\) \{\n  material\(matte\)/); // the faces are kept
  await expect(page.locator('#error-box')).toBeHidden();
  await page.screenshot({ path: 'test-results/looks.png' });
});

test('E2E: a polyhedron without any rule for its faces points at the looks of the Faces section', async ({ page }) => {
  await waitForStudioReady(page);
  const veil = page.locator('#new-look-veil');
  const faces = page.locator('.ve-section[data-section="faces"]');
  const choose = async (id) => {
    await page.locator('.poly-picker-trigger').click();
    await page.locator('#pm-search').fill(id);
    await page.locator('#pm-thumb-grid .poly-thumb-card').first().click();
  };
  // the draft only has rules for the faces of a dodecahedron
  await choose('Octahedron');
  await expect(veil).toBeHidden(); // the first example has a rule for triangles
  await page.locator('.ve-look-btn[data-look="colored"]').click();

  await choose('Cube');
  await expect(veil).toBeVisible();
  await expect(faces).toHaveClass(/is-look-hinted/);
  await page.screenshot({ path: 'test-results/new-look-hint.png' });
  await veil.click({ position: { x: 700, y: 450 } });
  await expect(veil).toBeHidden();
  await expect(faces).not.toHaveClass(/is-look-hinted/);

  await choose('Octahedron');
  await choose('Cube');
  await expect(veil).toBeVisible();
  await faces.locator('.ve-rule-card.is-off button').click(); // activating face(4) is enough
  await expect(veil).toBeHidden();
  await expect(faces).not.toHaveClass(/is-look-hinted/);

  await choose('Octahedron');
  await page.locator('.ve-look-btn[data-look="colored"]').click(); // only triangles again
  await choose('Cube');
  await expect(veil).toBeVisible();
  await faces.getByRole('button', { name: /face\(\*\)/ }).click(); // and so is the generic rule
  await expect(veil).toBeHidden();

  await choose('Octahedron');
  await page.locator('.ve-look-btn[data-look="colored"]').click(); // only triangles again
  await choose('Cube');
  const code = await page.locator('#code-editor').inputValue();
  await page.locator('.ve-own-faces').click();
  await expect(veil).toBeHidden();
  expect(await page.locator('#code-editor').inputValue()).toBe(code);

  await choose('Dodecahedron');
  await expect(veil).toBeVisible();
  await page.locator('.ve-look-btn[data-look="extruded"]').click();
  await expect(veil).toBeHidden();
  await expect(faces).not.toHaveClass(/is-look-hinted/);
  await expect(page.locator('#code-editor')).toHaveValue(/face\(5\) \{\n  material\(matte\)/);
});

test('E2E: a material setting with no effect is pointed out under the designer, quietly, and goes away once fixed', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#btn-toggle-code').click();
  const editor = page.locator('#code-editor');
  const box = page.locator('#error-box');
  await editor.fill('POLYHEDRA::base = Cube\nface(4) {\n  material(default, knots: 0.5)\n  color(#C8955A)\n}');
  await editor.dispatchEvent('input');
  await expect(box).toBeVisible({ timeout: 10_000 });
  await expect(box).toHaveClass(/is-hint/);
  await expect(box).toContainText('knots');
  await expect(box).toContainText('wood');
  await editor.fill('POLYHEDRA::base = Cube\nface(4) {\n  material(default, wood: 0.5, knots: 0.5)\n  color(#C8955A)\n}');
  await editor.dispatchEvent('input');
  await expect(box).toBeHidden({ timeout: 10_000 });
});

test('E2E: sliders have arrows, and dots to click for whole numbers', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  frame(thickness: 0.1, steps: 3)\n}', 'Cube');
  await openOp(page, 'frame');
  const editor = page.locator('#visual-editor-right');
  const code = page.locator('#code-editor');

  // steps: whole numbers from 1 to 24, one dot each
  const steps = editor.locator('.ve-slider.has-dots').filter({ has: page.locator('input[min="1"][max="24"]') }).first();
  await expect(steps.locator('.ve-slider-dot')).toHaveCount(24);
  await expect(steps.locator('.ve-slider-dot.is-on')).toHaveAttribute('data-value', '3');
  await steps.locator('.ve-slider-dot[data-value="7"]').click();
  await expect(code).toHaveValue(/steps: 7/);
  await expect(steps.locator('.ve-slider-dot.is-on')).toHaveAttribute('data-value', '7');
  // each dot stands under the thumb of its value
  const range = steps.locator('input[type="range"]');
  const box = await range.boundingBox();
  for (const v of [1, 12, 24]) {
    const dot = await steps.locator(`.ve-slider-dot[data-value="${v}"]`).boundingBox();
    const at = 8 + ((v - 1) / 23) * (box.width - 16);
    expect(Math.abs(dot.x + dot.width / 2 - (box.x + at))).toBeLessThan(1.5);
  }

  // arrows: one step, Shift ten steps, and they stay within the slider
  await steps.locator('.ve-slider-arrow.is-up').click();
  await expect(code).toHaveValue(/steps: 8/);
  await steps.locator('.ve-slider-arrow.is-down').click({ modifiers: ['Shift'] });
  await expect(steps.locator('.ve-slider-dot.is-on')).toHaveAttribute('data-value', '1');
  await expect(code).not.toHaveValue(/steps:/); // 1 is the default
  await steps.locator('.ve-slider-arrow.is-down').click();
  await expect(steps.locator('input[type="range"]')).toHaveValue('1');

  // a slider of decimals has arrows but no dots
  const thickness = editor.locator('.ve-slider').filter({ has: page.locator('input[step="0.005"]') }).first();
  await expect(thickness.locator('.ve-slider-dot')).toHaveCount(0);
  await thickness.locator('.ve-slider-arrow.is-up').click();
  await expect(code).toHaveValue(/thickness: 0\.105/);
  if (process.env.SHOT) await editor.screenshot({ path: process.env.SHOT });
});

test('E2E: what the inspector edits is marked in the designer, in both themes, even in a folded section', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#ffffff)\n  frame(thickness: 0.1)\n}', 'Cube');
  const left = page.locator('#visual-editor-left');
  const rule = left.locator('.ve-rule-card[data-rule-key="face:4"]');
  const op = rule.locator('.ve-op-card[data-op="1"]');
  const accent = async () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  const toRgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
  const look = (loc) => loc.evaluate((e) => [getComputedStyle(e).borderTopColor, getComputedStyle(e).outlineStyle]);

  await op.locator('.ve-op-title').click();
  await expect(op).toHaveClass(/is-selected/);
  await expect(rule).toHaveClass(/has-selection/);
  await expect(rule).not.toHaveClass(/is-selected/);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    expect(await look(op)).toEqual([toRgb(await accent()), 'solid']);
  }

  // folded, its section carries a dot
  const faces = left.locator('[data-section="faces"]');
  await faces.locator(':scope > summary .ve-section-title').click();
  await expect(faces).not.toHaveAttribute('open', '');
  await expect(faces).toHaveClass(/has-selection/);
  const dot = await faces.locator('.ve-section-title').evaluate((e) => getComputedStyle(e, '::after').content);
  expect(dot).not.toBe('none');
  await faces.locator(':scope > summary .ve-section-title').click();

  // the whole rule
  await page.locator('#visual-editor-right .ve-inspector-up').click();
  await expect(rule).toHaveClass(/is-selected/);
  await expect(op).not.toHaveClass(/is-selected/);
});

test('E2E: a click on a face gives its number, and a rule for that face only', async ({ page }) => {
  await waitForStudioReady(page);
  await page.locator('#lang-select').selectOption('fr');
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#3366cc)\n}', 'Cube');
  await page.locator('#btn-close-code').click();
  const right = page.locator('#visual-editor-right');
  const title = right.locator('.ve-inspector-title');
  const box = await page.locator('#viewport canvas').boundingBox();
  const clickModel = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await clickModel();
  await expect(title).toHaveText('face(4)');
  const label = right.locator('.ve-picked-face-label');
  await expect(label).toHaveText(/^Face n° \d$/);
  const n = (await label.textContent()).match(/\d/)[0];

  await right.locator('.ve-own-face-btn').click();
  await expect(title).toHaveText(`face(4, n: ${n})`);
  await expect(right.locator('.ve-face-numbers')).toHaveValue(n);
  await expect(page.locator(`#visual-editor-left .ve-rule-card[data-rule-key="face:4:n${n}"]`)).toHaveClass(/is-selected/);

  // the same face now selects its own rule
  await right.locator('.ve-inspector-close').click();
  await clickModel();
  await expect(title).toHaveText(`face(4, n: ${n})`);
  await expect(right.locator('.ve-own-face-btn')).toHaveCount(0);

  await page.locator('#btn-toggle-code').click();
  await expect(page.locator('#code-editor')).toHaveValue(new RegExp(`face\\(4, n: ${n}\\) \\{\\s*color\\(#3366cc\\)`));
});

test('E2E: the ↔ boxes stretch the polyhedron and write POLYHEDRA::scale', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#aaccee)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const pill = page.locator('#visual-editor-left .ve-pill-scale');
  await expect(pill).toHaveClass(/is-unset/);

  const boxes = pill.locator('.ve-scale-input');
  await expect(boxes).toHaveCount(3);
  await boxes.nth(1).fill('2.5');
  await boxes.nth(1).press('Tab');
  await expect(code).toHaveValue(/POLYHEDRA::scale = 1, 2\.5, 1/);
  await expect(page.locator('#visual-editor-left .ve-pill-scale')).not.toHaveClass(/is-unset/);
  await expect(page.locator('#error-box')).toBeHidden();

  // back to 1, 1, 1: the directive goes away
  await page.locator('#visual-editor-left .ve-scale-input').nth(1).fill('1');
  await page.locator('#visual-editor-left .ve-scale-input').nth(1).press('Tab');
  await expect(code).not.toHaveValue(/POLYHEDRA::scale/);

  // a wrong value in the code says so
  await setCode(page, 'POLYHEDRA::base = Cube\nPOLYHEDRA::scale = 1, 0\nface(4) {\n  color(#aaccee)\n}', 'Cube');
  await expect(page.locator('#error-box')).toContainText('POLYHEDRA::scale');
});

test('E2E: a field of the designer keeps the focus and the text being typed when the panels are built again', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#aaccee)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const boxes = page.locator('#visual-editor-left .ve-scale-input');

  // Tab goes to the next box, and stays there
  await boxes.nth(0).evaluate((el) => { el.dataset.old = '1'; });
  await boxes.nth(0).fill('2');
  await boxes.nth(0).press('Tab');
  await expect(page.locator('#visual-editor-left [data-old]')).toHaveCount(0); // built again
  await expect(boxes.nth(1)).toBeFocused();

  // a number typed while the change before it is applied is not lost
  await boxes.evaluateAll((els) => {
    els[1].dataset.old = '1';
    els[0].value = '3';
    els[0].dispatchEvent(new Event('change', { bubbles: true }));
    els[1].focus();
    els[1].value = '2.5';
    els[1].dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('#visual-editor-left [data-old]')).toHaveCount(0);
  await expect(boxes.nth(1)).toBeFocused();
  await expect(boxes.nth(1)).toHaveValue('2.5');
  await expect(code).toHaveValue(/POLYHEDRA::scale = 3, 1, 1/);
  await page.keyboard.press('Tab');
  await expect(code).toHaveValue(/POLYHEDRA::scale = 3, 2\.5, 1/);
  await expect(boxes.nth(2)).toBeFocused();
});

test('E2E: ◉ Photo traces the model on a graphics card, and says so without one', async ({ page }) => {
  test.setTimeout(180_000);
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nPHOTO::samples = 20\nface(4) {\n  color(#e63946)\n}', 'Cube');
  const button = page.locator('#btn-photo');
  await button.click();
  const overlay = page.locator('.photo-overlay');
  if (!process.env.E2E_ANGLE) {
    // SwiftShader: a message rather than minutes of computing, and the button can be used again
    await expect(page.locator('#error-box')).toContainText(/graphics card|carte graphique/, { timeout: 30_000 });
    await expect(overlay).toHaveCount(0);
    await expect(button).toBeEnabled();
    return;
  }
  const png = overlay.locator('.photo-png');
  await expect(png).toBeEnabled({ timeout: 120_000 });
  // PHOTO::samples in the code, then the denoiser, which did start: its box is still ticked
  await expect(overlay.locator('.photo-progress')).toHaveAttribute('max', '20');
  await expect(overlay.locator('.photo-status')).toHaveText(/Photo terminée|Photo finished/, { timeout: 120_000 });
  await expect(overlay.locator('.photo-denoise input')).toBeChecked();
  const [download] = await Promise.all([page.waitForEvent('download'), png.click()]);
  expect(download.suggestedFilename()).toBe('Cube_photo.png');
  const image = fs.readFileSync(await download.path()).toString('base64');
  const [corner, middle] = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [img.width, img.height];
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    return [[2, 2], [img.width / 2, img.height / 2]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data]);
  }, image);
  expect([[230, 237, 246, 255], [15, 23, 42, 255]]).toContainEqual(corner); // the exact colour of the theme
  expect(middle[0]).toBeGreaterThan(middle[1] + 60); // the red cube
  await page.keyboard.press('Escape');
  await expect(overlay).toHaveCount(0);
  await expect(button).toBeEnabled();
  await expect(page.locator('#error-box')).toBeHidden();
});

test('E2E: a stretch that changes (t in POLYHEDRA::scale) is followed by the time slider, by ▶ and by the film', async ({ page }) => {
  test.setTimeout(180_000);
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nPOLYHEDRA::scale = 1, ease_in_out(0.3, 1), 1\nANIM::frames = 12\nANIM::fps = 6\nface(4) {\n  color(#e63946)\n}', 'Cube');
  // the animated number is shown as written; the two others are still boxes, which keep it
  const pill = page.locator('#visual-editor-left .ve-pill-scale');
  await expect(pill.locator('.ve-field-time')).toHaveText('ease_in_out(0.3, 1)');
  await expect(pill.locator('.ve-scale-input')).toHaveCount(2);
  await pill.locator('.ve-scale-input').nth(1).fill('1.2');
  await pill.locator('.ve-scale-input').nth(1).press('Tab');
  await expect(page.locator('#code-editor')).toHaveValue(/POLYHEDRA::scale = 1, ease_in_out\(0\.3, 1\), 1\.2/);

  const bar = page.locator('#time-bar');
  await expect(bar).toBeVisible();
  const over = page.locator('#time-bar, #status-bar, #printability-badge');
  await page.addStyleTag({ content: '#status-bar, #printability-badge { width: 160px !important; box-sizing: border-box; overflow: hidden; }' });
  const shot = () => page.locator('#viewport canvas').screenshot({ mask: [over] });
  await page.waitForTimeout(800);
  const start = await shot();
  await bar.locator('#time-slider').fill('1');
  await expect.poll(async () => shareChanged(page, start, await shot())).toBeGreaterThan(0.02);
  const end = await shot();
  await bar.locator('#time-slider').fill('0');
  await expect.poll(async () => shareChanged(page, start, await shot())).toBeLessThan(0.002);
  await bar.locator('#time-play').click();
  await expect(bar.locator('#time-play')).toHaveText('⏸');
  await expect(bar.locator('#time-play')).toHaveText('▶', { timeout: 15_000 });
  await expect.poll(async () => shareChanged(page, end, await shot())).toBeLessThan(0.002);

  await page.locator('#btn-film').click();
  const overlay = page.locator('.film-overlay');
  await expect(overlay.locator('.film-controls')).toBeVisible({ timeout: 120_000 });
  await expect(overlay.locator('.film-count')).toHaveText('12 / 12', { timeout: 10_000 });
  const film = overlay.locator('.film-canvas');
  const last = await film.screenshot();
  await overlay.locator('.film-slider').fill('0');
  expect(await shareChanged(page, last, await film.screenshot())).toBeGreaterThan(0.02);
});

test('E2E: Recentrer looks at the middle of a model built far from the origin', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  extrude(height: 4)\n}', 'Cube');
  const button = page.locator('#btn-recenter');
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute('title', /camera\(target: auto\)/);
  const before = await page.locator('#viewport canvas').screenshot();
  await button.click();
  await expect.poll(async () => Buffer.compare(before, await page.locator('#viewport canvas').screenshot())).not.toBe(0);
});


test('E2E: Tons doux (AgX) shows a saturated red as the Blender render does, softer', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(*) {\n  color(#d62828)\n}', 'Cube');
  const toggle = page.locator('#toggle-render-colors');
  await expect(toggle).not.toBeChecked();
  await expect(page.locator('label', { has: toggle })).toHaveAttribute('title', /AgX/);
  await page.waitForTimeout(800); // the camera eases in after a load
  const before = await page.locator('#viewport canvas').screenshot();
  await toggle.check();
  await expect.poll(async () => shareChanged(page, before, await page.locator('#viewport canvas').screenshot())).toBeGreaterThan(0.05);
});

/** The share of pixels that differ clearly (by more than 24 levels on a channel) between two PNG captures. */
async function shareChanged(page, a, b) {
  return page.evaluate(async ([x, y]) => {
    const load = async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      [c.width, c.height] = [img.width, img.height];
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, c.width, c.height).data;
    };
    const [p, q] = [await load(x), await load(y)];
    let changed = 0;
    for (let i = 0; i < p.length; i += 4) {
      if (Math.abs(p[i] - q[i]) > 24 || Math.abs(p[i + 1] - q[i + 1]) > 24 || Math.abs(p[i + 2] - q[i + 2]) > 24) changed++;
    }
    return changed / (p.length / 4);
  }, [a.toString('base64'), b.toString('base64')]);
}

test('E2E: Nuit darkens the view, lets what glows light the model, and gives the day back as it was', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nMATERIAL::lampe = emissive: 4\nface(4) {\n  color(#8a8a8a)\n}\nface(4, n: 1) {\n  material(lampe) color(#ffb347)\n}', 'Cube');
  const toggle = page.locator('#toggle-night');
  await expect(toggle).not.toBeChecked();
  await expect(page.locator('label', { has: toggle })).toHaveAttribute('title', /Blender/);
  const canvas = page.locator('#viewport canvas');
  await page.waitForTimeout(800); // the camera eases in after a load
  const day = await canvas.screenshot();
  await toggle.check();
  await expect.poll(async () => shareChanged(page, day, await canvas.screenshot())).toBeGreaterThan(0.05);
  await toggle.uncheck();
  await expect.poll(async () => shareChanged(page, day, await canvas.screenshot())).toBeLessThan(0.01);
});

test('E2E: ▶ Film computes the images in the browser, plays them, stops on the last one and saves an MP4', async ({ page }) => {
  test.setTimeout(180_000);
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nANIM::frames = 12\nANIM::turn = 90\nface(4) {\n  color(linear(#e63946, #457b9d))\n  extrude(height: ease_in_out(0.02, 0.3))\n}', 'Cube');
  await page.locator('#btn-film').click();
  const overlay = page.locator('.film-overlay');
  await expect(overlay).toBeVisible();
  await expect(overlay.locator('.film-controls')).toBeVisible({ timeout: 120_000 });
  // the view, hidden while the images are drawn on its canvas, is back
  await expect(page.locator('#viewport canvas')).toHaveCSS('visibility', 'visible');
  // the model's own animation: 12 images, played once, the player stays on the last one
  await expect(overlay.locator('.film-count')).toHaveText('12 / 12', { timeout: 10_000 });
  await expect(overlay.locator('.film-play')).toHaveText('▶');
  await page.keyboard.press('ArrowLeft');
  await expect(overlay.locator('.film-count')).toHaveText('11 / 12');
  // the model's own animation is already in its code
  await expect(overlay.locator('.film-code')).toHaveCount(0);
  const [download] = await Promise.all([page.waitForEvent('download'), overlay.locator('.film-mp4').click()]);
  expect(download.suggestedFilename()).toMatch(/\.mp4$/);
  const bytes = fs.readFileSync(await download.path());
  expect(bytes.subarray(4, 8).toString('latin1')).toBe('ftyp');
  expect(bytes.length).toBeGreaterThan(2000);
  await page.keyboard.press('Escape');
  await expect(overlay).toHaveCount(0);
});

test('E2E: the Camera part keeps the view, comes back to it, and the film takes it', async ({ page }) => {
  test.setTimeout(120_000);
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nANIM::frames = 3\nANIM::turn = 90\nface(4) {\n  color(#e63946)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const card = page.locator('.ve-camera-card');
  const [keep, back] = [card.locator('.ve-camera-keep'), card.locator('.ve-camera-back')];
  await expect(card).toContainText('No kept view');
  const orbit = async (dx) => {
    const box = await page.locator('#viewport canvas').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y - 20, { steps: 5 });
    await page.mouse.up();
  };
  await orbit(120);
  await page.waitForTimeout(1500);
  await keep.click();
  await expect(code).toHaveValue(/^camera\(azimuth: -?[\d.]+, elevation: [\d.]+, distance: [\d.]+\)$/m);
  await expect(card).toContainText('Kept view');
  await expect(keep).toBeDisabled();
  await expect(back).toBeDisabled();
  // the view leaves it, then comes back
  await orbit(-150);
  await expect(back).toBeEnabled({ timeout: 5000 });
  await back.click();
  await expect(back).toBeDisabled();
  // a slider moves the camera of the code, the frame takes the shape of the film
  await card.locator('.ve-rule-title').click();
  const inspector = page.locator('.ve-inspector');
  await inspector.locator('[data-setting="distance"]').fill('12');
  await expect(code).toHaveValue(/^camera\(.*distance: 12[,)]/m);
  await inspector.locator('[data-setting="1"]').fill('0.5');
  await expect(code).toHaveValue(/^camera\(target: \[0, 0\.5, 0\], /m);
  await page.locator('#toggle-render-frame').check();
  await inspector.locator('.ve-film-format').selectOption('wide');
  await expect(code).toHaveValue(/^camera\(target: \[0, 0\.5, 0\], .*, format: wide\)$/m);
  const frame = page.locator('.film-frame');
  await expect.poll(async () => { const b = await frame.boundingBox(); return b.width / b.height; }).toBeCloseTo(16 / 9, 1);
  // the film takes the kept view: from that far, the model is small
  await page.locator('#btn-film').click();
  const overlay = page.locator('.film-overlay');
  await expect(overlay.locator('.film-controls')).toBeVisible({ timeout: 60_000 });
  const red = await overlay.locator('.film-canvas').evaluate((canvas) => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > data[i + 1] + 60) n++;
    return n / (data.length / 4);
  });
  expect(red).toBeGreaterThan(0.001);
  expect(red).toBeLessThan(0.06);
  await page.keyboard.press('Escape');
  // forgotten: the view goes, the format stays
  await card.locator('.ve-icon-btn.danger').click();
  await expect(code).toHaveValue(/^camera\(format: wide\)$/m);
  // with no kept view, ⏱ keeps the view first, then animates the setting
  await card.locator('.ve-rule-title').click();
  await inspector.locator('.ve-field-row', { has: page.locator('[data-setting="azimuth"]') }).locator('.ve-anim-btn').click();
  await expect(code).toHaveValue(/^camera\(target: \[[^\]]+\], azimuth: \w+\(.*\), elevation: [\d.-]+, distance: [\d.]+, format: wide\)$/m);
  await card.locator('.ve-rule-title').click();
  await inspector.locator('.ve-field-row', { has: page.locator('[data-setting="focal"]') }).locator('.ve-anim-btn').click();
  await expect(code).toHaveValue(/^camera\(.*focal: \w+\(.*\)/m);
});

test('E2E: the camera stays still in the film of a polyhedron that unfolds on a table', async ({ page }) => {
  test.setTimeout(120_000);
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nPOLYHEDRA::unfold = linear(0, 1)\nstudio { place(chapel) }\ncamera(azimuth: 30, elevation: 20, distance: 9)\nANIM::frames = 3\nface(4) {\n  color(#e63946)\n}\ntable(straight) {\n  color(#c8995f)\n}', 'Cube');
  await page.waitForTimeout(3000);
  await page.locator('#btn-film').click();
  const overlay = page.locator('.film-overlay');
  await expect(overlay.locator('.film-controls')).toBeVisible({ timeout: 60_000 });
  // the upper band of the picture, far from the model: the place and nothing else
  const band = async (image) => {
    await overlay.locator('.film-slider').fill(String(image));
    return overlay.locator('.film-canvas').evaluate((c) => [...c.getContext('2d').getImageData(0, 0, c.width, 120).data]);
  };
  const [first, last] = [await band(0), await band(2)];
  expect(first.reduce((n, x, i) => n + (Math.abs(x - last[i]) > 8 ? 1 : 0), 0) / first.length).toBeLessThan(0.002);
});

test('E2E: the film takes another shape and size, written in the code once the player is closed', async ({ page }) => {
  test.setTimeout(180_000);
  await waitForStudioReady(page);
  await setCode(page, '# mine\nPOLYHEDRA::base = Cube\nANIM::frames = 5\nANIM::turn = 90\nface(4) {\n  color(#e63946)\n}', 'Cube');
  await page.locator('#btn-film').click();
  const overlay = page.locator('.film-overlay');
  const controls = overlay.locator('.film-controls');
  await expect(controls).toBeVisible({ timeout: 60_000 });
  const film = overlay.locator('.film-canvas');
  await expect(film).toHaveAttribute('width', '720');
  await overlay.locator('.film-format').selectOption('wide');
  await expect(film).toHaveAttribute('width', '1280', { timeout: 60_000 });
  await expect(controls).toBeVisible({ timeout: 60_000 });
  await overlay.locator('.film-size').selectOption('1080');
  await expect(controls).toBeHidden();
  await expect(controls).toBeVisible({ timeout: 60_000 });
  // the video is whole, 1920 × 1080; the player keeps smaller images
  await expect(film).toHaveAttribute('width', '1280');
  const [download] = await Promise.all([page.waitForEvent('download'), overlay.locator('.film-mp4').click()]);
  const b64 = fs.readFileSync(await download.path()).toString('base64');
  const size = await page.evaluate(async (data) => {
    const video = document.createElement('video');
    video.src = `data:video/mp4;base64,${data}`;
    await new Promise((ok, no) => { video.onloadedmetadata = ok; video.onerror = () => no(new Error('unreadable video')); });
    return [video.videoWidth, video.videoHeight];
  }, b64);
  expect(size).toEqual([1920, 1080]);
  await page.keyboard.press('Escape');
  const code = page.locator('#code-editor');
  await expect(code).toHaveValue(/^# mine\nPOLYHEDRA::base = Cube\nANIM::frames = 5\nANIM::turn = 90\nFILM::size = 1080\ncamera\(format: wide\)\nface/);
  // the next film opens that way
  await page.locator('#btn-film').click();
  await expect(controls).toBeVisible({ timeout: 60_000 });
  await expect(overlay.locator('.film-format')).toHaveValue('wide');
  await expect(overlay.locator('.film-size')).toHaveValue('1080');
});

test('E2E: ◉ Photo quality traces the film again, or says why it cannot and leaves the film there was', async ({ page }) => {
  test.setTimeout(180_000);
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nANIM::frames = 5\nANIM::turn = 90\nFILM::samples = 8\nface(4) {\n  color(#e63946)\n}', 'Cube');
  await page.locator('#btn-film').click();
  const overlay = page.locator('.film-overlay');
  const controls = overlay.locator('.film-controls');
  await expect(controls).toBeVisible({ timeout: 60_000 });
  await overlay.locator('.film-slider').fill('4');
  const film = overlay.locator('.film-canvas');
  const quick = await film.screenshot();
  const button = overlay.locator('.film-photo');
  await button.click();
  if (!process.env.E2E_ANGLE) {
    await expect(overlay.locator('.film-progress')).toContainText(/graphics card/, { timeout: 30_000 });
    await expect(controls).toBeVisible();
    await expect(button).toBeVisible();
    await expect(overlay.locator('.film-count')).toHaveText('5 / 5');
    return;
  }
  await expect(overlay.locator('.film-progress')).toContainText(/photo quality/, { timeout: 60_000 });
  await expect(controls).toBeHidden();
  await expect(controls).toBeVisible({ timeout: 120_000 });
  await expect(button).toBeHidden(); // nothing better to ask for
  await expect(overlay.locator('.film-count')).toHaveText('5 / 5', { timeout: 10_000 });
  const traced = await shareChanged(page, quick, await film.screenshot());
  expect(traced).toBeGreaterThan(0.005); // another light, the same model at the same place
  expect(traced).toBeLessThan(0.6);
  // closed while it is computed: the view is given back, and another film can be asked for
  await page.keyboard.press('Escape');
  await page.locator('#btn-film').click();
  await expect(button).toBeVisible({ timeout: 60_000 });
  await button.click();
  await expect(overlay.locator('.film-progress')).toContainText(/photo quality/, { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(overlay).toHaveCount(0);
  await expect(page.locator('#btn-film')).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator('#viewport canvas')).toHaveCSS('visibility', 'visible');
});

test('E2E: a model without animation gets the standard film, 96 images, and ✎ Film code writes it in the code', async ({ page }) => {
  test.setTimeout(240_000);
  await waitForStudioReady(page);
  await chooseExample(page, 'stone_pink_marble');
  await page.locator('#btn-film').click();
  const overlay = page.locator('.film-overlay');
  await expect(overlay.locator('.film-progress')).toContainText('96', { timeout: 30_000 });
  await expect(overlay.locator('.film-controls')).toBeVisible({ timeout: 200_000 });
  await expect(overlay.locator('.film-count')).toHaveText('96 / 96', { timeout: 15_000 });
  // ✎ Film code: the standard film written in the model's code, animated; Undo gives the code back
  const code = page.locator('#code-editor');
  const before = await code.inputValue();
  await overlay.locator('.film-code').click();
  await expect(overlay).toHaveCount(0);
  await expect(code).toHaveValue(/ANIM::hue = ease_in_out\(-180, 0, 0, 0\.85\)/);
  await expect(code).toHaveValue(/extrude\(height: ease_in_out\(0\.15, 0, 0, 0\.6\)/);
  await expect(page.locator('#time-bar')).toBeVisible();
  await expect(page.locator('#error-box')).toBeHidden();
  await page.locator('#btn-undo-look').click();
  await expect(code).toHaveValue(before);
});

test('E2E: the time slider shows an animated model at any moment, keeps it while the code changes, and ▶ plays it', async ({ page }) => {
  await waitForStudioReady(page);
  const animated = (color) => `POLYHEDRA::base = Cube\nANIM::frames = 24\nANIM::turn = 90\nface(4) {\n  color(${color})\n  extrude(height: ease_in_out(0.02, 0.4))\n}`;
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) { color(#e63946) }', 'Cube');
  await expect(page.locator('#time-bar')).toBeHidden();
  await setCode(page, animated('#e63946'), 'Cube');
  const bar = page.locator('#time-bar');
  await expect(bar).toBeVisible();
  await expect(bar.locator('#time-value')).toHaveText('t = 0.00');
  const canvas = page.locator('#viewport canvas');
  await page.waitForTimeout(800);
  const start = await canvas.screenshot();
  await bar.locator('#time-slider').fill('1');
  await expect(bar.locator('#time-value')).toHaveText('t = 1.00');
  await expect.poll(async () => shareChanged(page, start, await canvas.screenshot())).toBeGreaterThan(0.01);
  // the time stays while the code changes
  await setCode(page, animated('#457b9d'), 'Cube');
  await expect(bar.locator('#time-value')).toHaveText('t = 1.00');
  // ▶ from the end starts again, and stops on the last image
  await bar.locator('#time-play').click();
  await expect(bar.locator('#time-play')).toHaveText('⏸');
  await expect(bar.locator('#time-play')).toHaveText('▶', { timeout: 15_000 });
  await expect(bar.locator('#time-value')).toHaveText('t = 1.00');
  // a model without animation: no slider, and the next animated one starts at 0
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) { color(#e63946) }', 'Cube');
  await expect(bar).toBeHidden();
  await setCode(page, animated('#e63946'), 'Cube');
  await expect(bar.locator('#time-value')).toHaveText('t = 0.00');
});

test('E2E: the time slider turns the model (ANIM::turn), and the view keeps the turn when ▶ stops', async ({ page }) => {
  await waitForStudioReady(page);
  // one blue face: half a turn hides or shows it
  await setCode(page, 'POLYHEDRA::base = Cube\nANIM::frames = 12\nANIM::fps = 12\nANIM::turn = 180\nface(4) {\n  color(#e63946)\n}\nface(4, n: 2) {\n  color(#457b9d)\n}\nface(4, n: 1) {\n  color(#ffd166)\n  extrude(height: 0.5)\n}', 'Cube');
  const bar = page.locator('#time-bar');
  await expect(bar).toBeVisible();
  const canvas = page.locator('#viewport canvas');
  await page.waitForTimeout(800);
  const start = await canvas.screenshot();
  await bar.locator('#time-slider').fill('1');
  await expect.poll(async () => shareChanged(page, start, await canvas.screenshot())).toBeGreaterThan(0.05);
  const end = await canvas.screenshot();
  await bar.locator('#time-slider').fill('0');
  await expect.poll(async () => shareChanged(page, start, await canvas.screenshot())).toBeLessThan(0.005);
  await bar.locator('#time-play').click();
  await expect(bar.locator('#time-play')).toHaveText('⏸');
  await expect(bar.locator('#time-play')).toHaveText('▶', { timeout: 15_000 });
  await expect.poll(async () => shareChanged(page, end, await canvas.screenshot())).toBeLessThan(0.005);
  // no animation any more: no turn
  await page.locator('#time-bar .tt-off').click();
  await expect(bar.locator('.tt-line')).toHaveCount(0);
});

test('E2E: the duration of the film, in seconds, writes its number of images and keeps the rate', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#e63946)\n  extrude(height: ease_in_out(0.1, 0.4, 0.2, 0.6))\n}', 'Cube');
  const code = page.locator('#code-editor');
  const duration = page.locator('#time-duration');
  await expect(duration).toHaveValue('4 s');
  await duration.fill('8');
  await duration.press('Enter');
  await expect(code).toHaveValue(/ANIM::frames = 192\n/);
  await expect(code).toHaveValue(/ease_in_out\(0\.1, 0\.4, 0\.2, 0\.6\)/);
  await expect(code).not.toHaveValue(/ANIM::fps/);
  // not a duration: nothing changes
  await duration.fill('0');
  await duration.press('Enter');
  await expect(duration).toHaveValue('8 s');
  // the arrows: half a second, up as well as down, several clicks in a row
  const [down, up] = [page.locator('[data-duration="-1"]'), page.locator('[data-duration="1"]')];
  for (let i = 0; i < 3; i++) await up.click();
  await expect(duration).toHaveValue('9.5 s');
  await expect(code).toHaveValue(/ANIM::frames = 228\n/);
  await down.click();
  await expect(duration).toHaveValue('9 s');
  await duration.fill('4,2');
  await duration.press('Enter');
  await expect(duration).toHaveValue('4.21 s'); // 101 images
  await up.click();
  await expect(duration).toHaveValue('4.5 s');
  await expect(code).toHaveValue(/ANIM::frames = 108\n/);
  // with another rate in the code
  await setCode(page, 'POLYHEDRA::base = Cube\nANIM::fps = 60\nANIM::frames = 120\nface(4) {\n  extrude(height: linear(0.1, 0.4))\n}', 'Cube');
  await expect(duration).toHaveValue('2 s');
  await duration.fill('1.5');
  await duration.press('Enter');
  await expect(code).toHaveValue(/ANIM::frames = 90\nANIM::fps = 60/);
});

test('E2E: a camera that moves (t in camera(…)) is followed by the time slider, by ▶ and by the film', async ({ page }) => {
  test.setTimeout(180_000);
  await waitForStudioReady(page);
  // blue in front (face 2), red behind: half a turn of the camera shows the other colour
  await setCode(page, 'POLYHEDRA::base = Cube\nANIM::frames = 12\nANIM::fps = 6\ncamera(azimuth: 180 * t, elevation: 20, target: auto)\nface(4) {\n  color(#e63946)\n}\nface(4, n: 2) {\n  color(#457b9d)\n}\nface(4, n: 1) {\n  color(#ffd166)\n  extrude(height: 0.5)\n}', 'Cube');
  const bar = page.locator('#time-bar');
  await expect(bar).toBeVisible();
  await expect(page.locator('#toggle-free-rotate')).not.toBeChecked(); // without roll, the view stays upright
  const canvas = page.locator('#viewport canvas');
  await page.waitForTimeout(800);
  const start = await canvas.screenshot();
  await bar.locator('#time-slider').fill('1');
  await expect(bar.locator('#time-value')).toHaveText('t = 1.00'); // the last of 12 images: 11 steps of 1/11
  await expect.poll(async () => shareChanged(page, start, await canvas.screenshot())).toBeGreaterThan(0.01);
  const end = await canvas.screenshot();
  await bar.locator('#time-slider').fill('0');
  await expect.poll(async () => shareChanged(page, start, await canvas.screenshot())).toBeLessThan(0.005);
  await bar.locator('#time-play').click();
  await expect(bar.locator('#time-play')).toHaveText('⏸');
  await expect(bar.locator('#time-play')).toHaveText('▶', { timeout: 15_000 });
  await expect.poll(async () => shareChanged(page, end, await canvas.screenshot())).toBeLessThan(0.005);

  await page.locator('#btn-film').click();
  const overlay = page.locator('.film-overlay');
  await expect(overlay.locator('.film-controls')).toBeVisible({ timeout: 120_000 });
  await expect(overlay.locator('.film-count')).toHaveText('12 / 12', { timeout: 10_000 });
  const film = overlay.locator('.film-canvas');
  const last = await film.screenshot();
  await overlay.locator('.film-slider').fill('0');
  expect(await shareChanged(page, last, await film.screenshot())).toBeGreaterThan(0.01);
  // the view gets its own camera back
  await page.keyboard.press('Escape');
  await expect.poll(async () => shareChanged(page, end, await canvas.screenshot())).toBeLessThan(0.005);
});

test('E2E: lights that change (t in studio { light(…) }) are followed by the time slider, by ▶ and by the film', async ({ page }) => {
  test.setTimeout(180_000);
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nANIM::frames = 12\nANIM::fps = 6\nstudio {\n  light(key, azimuth: linear(38, 120), intensity: linear(0.8, 1.7), color: linear(#ffffff, #ff0000))\n}\nface(4) {\n  color(#cccccc)\n}', 'Cube');
  const bar = page.locator('#time-bar');
  await expect(bar).toBeVisible();
  // what lies over the view and changes (time, build duration, badge) is hidden: only the model is compared
  const over = page.locator('#time-bar, #status-bar, #printability-badge');
  await page.addStyleTag({ content: '#status-bar, #printability-badge { width: 160px !important; box-sizing: border-box; overflow: hidden; }' });
  const shot = () => page.locator('#viewport canvas').screenshot({ mask: [over] });
  await page.waitForTimeout(800);
  const start = await shot();
  await bar.locator('#time-slider').fill('1');
  await expect.poll(async () => shareChanged(page, start, await shot())).toBeGreaterThan(0.02);
  const end = await shot();
  await bar.locator('#time-slider').fill('0');
  await expect.poll(async () => shareChanged(page, start, await shot())).toBeLessThan(0.002);
  await bar.locator('#time-play').click();
  await expect(bar.locator('#time-play')).toHaveText('⏸');
  await expect(bar.locator('#time-play')).toHaveText('▶', { timeout: 15_000 });
  await expect.poll(async () => shareChanged(page, end, await shot())).toBeLessThan(0.002);
  await bar.locator('#time-slider').fill('0');
  await expect.poll(async () => shareChanged(page, start, await shot())).toBeLessThan(0.002);

  await page.locator('#btn-film').click();
  const overlay = page.locator('.film-overlay');
  await expect(overlay.locator('.film-controls')).toBeVisible({ timeout: 120_000 });
  await expect(overlay.locator('.film-count')).toHaveText('12 / 12', { timeout: 10_000 });
  const film = overlay.locator('.film-canvas');
  const last = await film.screenshot();
  await overlay.locator('.film-slider').fill('0');
  expect(await shareChanged(page, last, await film.screenshot())).toBeGreaterThan(0.02);
  // the view gets its own lights back, those of t = 0
  await page.keyboard.press('Escape');
  await expect.poll(async () => shareChanged(page, start, await shot())).toBeLessThan(0.002);
});

test('E2E: an adjusted colour parameter and a palette with settings are shown as written in the visual editor', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nPALETTE::chaud = #e63946, #f4a261, hue: 30\nface(4) {\n  color(pick(chaud))\n  frame(thickness: 0.1, ratio: 0.3, innerColor: color(bright: -0.5))\n}', 'Cube');
  await expect(page.locator('#error-box')).toBeHidden();
  await page.locator('#visual-editor-left details', { hasText: /Palettes/ }).first().evaluate((d) => { d.open = true; });
  await expect(page.locator('.ve-palette-head code')).toHaveText('hue: 30');
  await openOp(page, '(frame)');
  await expect(page.locator('code.ve-field-time', { hasText: 'color(bright: -0.5)' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('E2E: the HSB sliders of a colour write hsb(…), and a gradient chooses its mix', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#e63946)\n  extrude(height: 0.3, steps: 4, stepColor: gradient(#e63946, #2f6bd6))\n}', 'Cube');
  const code = page.locator('#code-editor');
  const editor = page.locator('#visual-editor-right');

  await openOp(page, 'Color');
  // its code hsb(…) is shown, and a click on the square opens the sliders
  await expect(editor.locator('.ve-hsb-code').first()).toHaveText('hsb(355, 0.75, 0.9)');
  await expect(editor.locator('.ve-hsb').first()).toBeHidden();
  await editor.locator('.ve-color-input').first().click();
  await expect(editor.locator('.ve-hsb').first()).toBeVisible();
  await editor.locator('.ve-hsb-range').first().evaluate((el) => {
    el.value = '120';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(code).toHaveValue(/color\(hsb\(120, 0\.75, 0\.9\)\)/);
  await expect(editor.locator('.ve-hex-input').first()).toHaveValue('#39e639');
  await expect(editor.locator('.ve-hsb-code').first()).toHaveText('hsb(120, 0.75, 0.9)');

  // the wheel, as in Blender: red at the bottom, yellow then green clockwise, pure at the edge; the bar: the brightness
  const wheel = editor.locator('.ve-hsb-wheel').first();
  const size = await wheel.boundingBox();
  await wheel.click({ position: { x: size.width / 2, y: size.height * 0.75 } });
  await expect(code).toHaveValue(/color\(hsb\(0, 0\.5, 0\.9\)\)/);
  await editor.locator('.ve-hsb-bar').first().click({ position: { x: 7, y: size.height / 2 } });
  await expect(code).toHaveValue(/color\(hsb\(0, 0\.5, 0\.5\)\)/);
  await wheel.hover({ position: { x: size.width / 2, y: size.height / 2 } });
  await page.mouse.down();
  await page.mouse.move(size.x - 30, size.y + size.height / 2, { steps: 3 }); // held at the edge
  await page.mouse.up();
  await expect(code).toHaveValue(/color\(hsb\(90, 1, 0\.5\)\)/);
  for (const [i, v] of [[0, '120'], [1, '0.75'], [2, '0.9']]) {
    await editor.locator('.ve-hsb-range').nth(i).evaluate((el, value) => {
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, v);
  }

  // the picker of the browser is still there, behind its button
  const opened = editor.locator('.ve-color-input').first().evaluate((el) => new Promise((done) => {
    el.addEventListener('click', (e) => {
      done(!e.defaultPrevented);
      e.preventDefault();
    });
  }));
  await editor.locator('.ve-native-picker').first().click();
  expect(await opened).toBe(true);

  // the relative settings are apart, with the colour before and after
  const shift = editor.locator('.ve-subpanel', { hasText: 'Shift this colour' });
  await expect(shift.locator('.ve-field-row').first()).toBeHidden();
  await shift.locator('summary').click();
  await shift.locator('.ve-field-row', { hasText: 'Chroma' }).locator('input[type="checkbox"]').check();
  await shift.locator('.ve-field-row', { hasText: 'Chroma' }).locator('input[type="range"]').evaluate((el) => {
    el.value = '-1';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(code).toHaveValue(/chroma: -1/);
  await expect(shift.locator('.ve-adjust-preview code')).toHaveText(/^#39e639 → #([0-9a-f]{2})\1\1$/);

  // without a colour of its own, the operation says so
  await setCode(page, (await code.inputValue()).replace('color(hsb(120, 0.75, 0.9), ', 'color('), 'Cube');
  await expect(editor.locator('.ve-field-auto', { hasText: 'current colour' })).toBeVisible();

  await openOp(page, '(extrude)');
  await editor.locator('select.ve-rand-select').last().selectOption('hsb:up');
  await expect(code).toHaveValue(/gradient\(#e63946, #2f6bd6, space: hsb, path: up\)/);
  await expect(page.locator('#error-box')).toBeHidden();
  expect(errors).toEqual([]);
});

test('E2E: the HSB sliders of a palette and of a list choose a colour by its chip and write hsb(…)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nPALETTE::chaud = #e63946, #2a9d8f\nface(4) {\n  color(pick(chaud))\n  extrude(height: 0.3, steps: 4, stepColor: gradient(#e63946, #2f6bd6))\n}', 'Cube');
  const code = page.locator('#code-editor');

  await page.locator('#visual-editor-left details', { hasText: /Palettes/ }).first().evaluate((d) => { d.open = true; });
  const pal = page.locator('#visual-editor-left .ve-palette-card').first();
  // a click on a colour opens the sliders on it
  await pal.locator('.ve-color-input').nth(1).click();
  await expect(pal.locator('.ve-hsb-chip').nth(1)).toHaveClass(/is-active/);
  await pal.locator('.ve-hsb-range').first().evaluate((el) => {
    el.value = '200';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(code).toHaveValue(/PALETTE::chaud = #e63946, hsb\(200, 0\.73, 0\.62\)/);

  await openOp(page, '(extrude)');
  const editor = page.locator('#visual-editor-right');
  await editor.locator('.ve-hsb-range').nth(2).evaluate((el) => {
    el.value = '0.5';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(code).toHaveValue(/gradient\(hsb\(355, 0\.75, 0\.5\), #2f6bd6\)/);
  await expect(page.locator('#error-box')).toBeHidden();
  expect(errors).toEqual([]);
});

// ---------------------------------------------------------------- the tracks under the time slider

const TRACKED = `POLYHEDRA::base = Cuboctahedron
ANIM::frames = 21
ANIM::turn = 90
MATERIAL::or = metalness: 1, roughness: ease_in_out(0.8, 0.2)

face(4) {
  color(#e63946)
  material(or)
  extrude(height: ease_in_out(0.1, 0.4, 0.2, 0.6), scale: 0.8, twist: 10)
}

face(3) {
  color(#457b9d)
  material(or)
  extrude(height: rand(0.2e, 0.4e) * ease_in_out(0.02, 1))
}
`;

/** Drags what is at `from` sideways by a share of the width of the track. */
async function dragBy(page, from, lane, share) {
  const [a, l] = [await from.boundingBox(), await lane.boundingBox()];
  const [x, y] = [a.x + a.width / 2, a.y + a.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + (l.width * share) / 2, y, { steps: 4 });
  await page.mouse.move(x + l.width * share, y, { steps: 4 });
  await page.mouse.up();
}

test('E2E: the tracks of the selection, under the time slider: an end, the bar and the values change the code', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await waitForStudioReady(page);
  await setCode(page, TRACKED, 'Cuboctahedron');
  const code = page.locator('#code-editor');
  const bar = page.locator('#time-bar');
  // nothing selected: the model
  await expect(bar.locator('.tt-line')).toHaveCount(1);
  await expect(bar.locator('.tt-line .tt-name')).toHaveText('Turn of the model');
  // the rule of the squares, and the material it shares with the other one
  await page.locator('#visual-editor-left .ve-rule-card', { hasText: 'face(4)' }).locator('.ve-op-card', { hasText: '(extrude)' }).locator('.ve-op-header').click();
  await page.locator('.ve-inspector-up').click();
  await expect(bar.locator('.tt-line')).toHaveCount(2);
  await expect(bar.locator('.tt-shared')).toHaveText('shared: 2 rules');
  const height = bar.locator('[data-track$="height"]');
  const lane = height.locator('.tt-lane');
  // the end, then the whole: on the images of the film, and the view goes to the end that moves
  await dragBy(page, height.locator('.tt-handle.is-end'), lane, 0.2);
  await expect(code).toHaveValue(/height: ease_in_out\(0\.1, 0\.4, 0\.2, 0\.8\)/);
  await expect(page.locator('#time-value')).toHaveText('t = 0.80');
  await dragBy(page, height.locator('.tt-bar'), lane, -0.1);
  await expect(code).toHaveValue(/height: ease_in_out\(0\.1, 0\.4, 0\.1, 0\.7\)/);
  await height.locator('.tt-handle.is-start').focus();
  await page.keyboard.press('ArrowRight');
  await expect(code).toHaveValue(/height: ease_in_out\(0\.1, 0\.4, 0\.15, 0\.7\)/);
  // each end, sharp or soft: the name of the function
  const soft = height.locator('.tt-soft');
  await expect(soft.first()).toHaveAttribute('aria-pressed', 'true');
  await soft.first().click();
  await expect(code).toHaveValue(/height: ease_out\(0\.1, 0\.4, 0\.15, 0\.7\)/);
  await soft.last().click();
  await expect(code).toHaveValue(/height: linear\(0\.1, 0\.4, 0\.15, 0\.7\)/);
  await expect(soft.last()).toHaveAttribute('aria-pressed', 'false');
  await soft.first().click();
  await soft.last().click();
  await expect(code).toHaveValue(/height: ease_in_out\(0\.1, 0\.4, 0\.15, 0\.7\)/);
  // a value typed, then its slider
  const to = height.locator('.tt-value').nth(1);
  await to.fill('0.5');
  await to.press('Enter');
  await expect(code).toHaveValue(/height: ease_in_out\(0\.1, 0\.5, 0\.15, 0\.7\)/);
  await expect(height.locator('.tt-slider')).toBeVisible();
  await height.locator('.tt-slider .is-up').click();
  await expect(code).toHaveValue(/height: ease_in_out\(0\.1, 0\.51, 0\.15, 0\.7\)/);
  // what is not a value changes nothing
  await to.fill('abc');
  await to.press('Enter');
  await expect(to).toHaveValue('0.51');
  await expect(page.locator('#error-box')).toBeHidden();
  // a slider of the visual editor, after the tracks, keeps what they wrote
  await page.locator('#visual-editor-right .ve-field-row', { hasText: 'Twist' }).locator('.is-up').click();
  await expect(code).toHaveValue(/height: ease_in_out\(0\.1, 0\.51, 0\.15, 0\.7\), scale: 0\.8, twist: 1[1-9]/);
  // folded, and kept so
  await page.locator('#time-tracks-toggle').click();
  await expect(bar.locator('.time-tracks')).toBeHidden();
  await page.reload();
  await expect(bar).toBeVisible({ timeout: 15_000 });
  await expect(bar.locator('.time-tracks')).toBeHidden();
  expect(errors).toEqual([]);
});

test('E2E: ⏱ animates a fixed setting, its end being the model as it was; ✕ takes the animation away', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(4) {\n  color(#e63946)\n  extrude(height: 0.4, scale: 0.8)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const bar = page.locator('#time-bar');
  await expect(bar).toBeHidden();
  await openOp(page, '(extrude)');
  const row = page.locator('#visual-editor-right .ve-field-row', { hasText: 'Height' }).first();
  await row.locator('.ve-anim-btn').click();
  await expect(code).toHaveValue(/extrude\(height: ease_in_out\(0\.008, 0\.4\), scale: 0\.8/);
  await expect(page.locator('#time-value')).toHaveText('t = 1.00');
  await expect(bar.locator('.tt-line')).toHaveCount(1);
  await expect(row.locator('button.ve-field-time')).toHaveText('ease_in_out(0.008, 0.4)');
  // another one from the list under the tracks
  await bar.locator('.tt-animate').selectOption({ label: 'Scale' });
  await expect(code).toHaveValue(/scale: ease_in_out\(1, 0\.8\)/);
  await expect(bar.locator('.tt-line')).toHaveCount(2);
  // and away again: the code is the one of the start
  await bar.locator('[data-track$="scale"] .tt-off').click();
  await expect(code).toHaveValue(/scale: 0\.8/);
  await row.locator('.ve-anim-off').click();
  await expect(code).toHaveValue(/extrude\(height: 0\.4, scale: 0\.8/);
  await expect(bar).toBeHidden();
  // nothing selected: the model itself
  await page.locator('.ve-inspector-close').click();
  await page.locator('#visual-editor-right .tt-animate').selectOption({ label: 'Turn of the model' });
  await expect(code).toHaveValue(/ANIM::turn = linear\(0, 360\)/);
  await expect(bar.locator('.tt-line .tt-name')).toHaveText('Turn of the model');
  expect(errors).toEqual([]);
});

test('Unfold: the tick of the designer opens the polyhedron flat, animated, and the view stands back', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(*) {\n  color(#2f6bd6)\n  inset(0.1e)\n  extrude(height: 0.15e)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const pill = page.locator('.ve-pill-unfold');
  await pill.locator('input[type=checkbox]').check();
  await expect(code).toHaveValue(/^POLYHEDRA::unfold = ease_in_out\(0, 1\)$/m);
  await expect(page.locator('.tt-name', { hasText: 'Unfolding' })).toBeVisible();
  await expect(page.locator('#status-bar')).toContainText('6');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await pill.locator('.ve-anim-off').click();
  await expect(code).toHaveValue(/^POLYHEDRA::unfold = 1$/m);
  await pill.locator('.ve-slider-arrow').first().click({ modifiers: ['Shift'] });
  await expect(code).toHaveValue(/^POLYHEDRA::unfold = 0\.5$/m);
  await expect(page.locator('#error-box')).toBeHidden();
  await pill.locator('input[type=checkbox]').uncheck();
  await expect(code).not.toHaveValue(/unfold/);
});

test('E2E: the track of the unfolding, while a rule is selected, is reversed and goes there and back', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nPOLYHEDRA::unfold = ease_in_out(0, 1)\nface(*) {\n  color(#2f6bd6)\n  extrude(height: 0.15e)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const line = page.locator('[data-track="unfold.amount"]');
  await openOp(page, '(extrude)');
  await expect(line).toHaveCount(0);
  await page.locator('.tt-model').click();
  await expect(line).toBeVisible();
  await openOp(page, '(extrude)');
  await expect(line).toHaveCount(0);
  await page.locator('.ve-pill-unfold .ve-field-time').click();
  await expect(line).toBeVisible();

  await line.locator('.tt-swap').click();
  await expect(code).toHaveValue(/^POLYHEDRA::unfold = ease_in_out\(1, 0\)$/m);
  await line.locator('.tt-back').click();
  await expect(code).toHaveValue(/^POLYHEDRA::unfold = wave\(1, 0\)$/m);
  await line.locator('.tt-swap').click();
  await expect(code).toHaveValue(/^POLYHEDRA::unfold = wave\(0, 1\)$/m);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await line.locator('.tt-back').click();
  await expect(code).toHaveValue(/^POLYHEDRA::unfold = ease_in_out\(0, 1\)$/m);
});

test('Morph: the menu of the designer takes the polyhedron to its dual or to another one, and animates it', async ({ page }) => {
  await waitForStudioReady(page);
  await setCode(page, 'POLYHEDRA::base = Cube\nface(*) {\n  color(#2f6bd6)\n  inset(0.1e)\n  extrude(height: 0.15e)\n}', 'Cube');
  const code = page.locator('#code-editor');
  const menu = page.locator('.ve-morph-select');
  const info = page.locator('#poly-info');

  await menu.selectOption('dual');
  // the first choice moves at once, its track open; ✕ makes it a number, with its arrows
  await expect(code).toHaveValue(/^POLYHEDRA::morph = dual, ease_in_out\(0, 1\)$/m);
  await expect(page.locator('.tt-name', { hasText: 'Morph' })).toBeVisible();
  await page.locator('.ve-pill-morph .ve-anim-off').click();
  await expect(code).toHaveValue(/^POLYHEDRA::morph = dual, 1$/m);
  await page.locator('.ve-pill-morph .ve-slider-arrow').first().click({ modifiers: ['Shift'] });
  await expect(code).toHaveValue(/^POLYHEDRA::morph = dual, 0\.5$/m);
  await expect(info).toContainText('6× face(4)');
  await expect(info).toContainText('8× face(3)');

  // another polyhedron: the catalogue, its convex polyhedra only, then back to the choice of the base
  await menu.selectOption('?');
  await expect(page.locator('#pm-title-text')).toHaveText('Final polyhedron (convex)');
  await page.locator('#pm-search').fill('great dodecahedron');
  await expect(page.locator('#pm-grid-header')).toBeVisible();
  await expect(page.locator('.poly-thumb-card', { hasText: /^Great Dodecahedron/ })).toHaveCount(0);
  await page.locator('#pm-search').fill('');
  await page.locator('.poly-thumb-card', { hasText: /^Dodecahedron/ }).first().click();
  await expect(code).toHaveValue(/^POLYHEDRA::base = Cube\nPOLYHEDRA::morph = Dodecahedron, 0\.5$/m);
  await expect(info).toContainText('→ Dodecahedron');
  await expect(page.locator('.poly-trigger-name')).toHaveText('Cube');

  await page.locator('.ve-pill-morph .ve-anim-btn').click();
  await expect(code).toHaveValue(/^POLYHEDRA::morph = Dodecahedron, ease_in_out\(0, 1\)$/m);
  await expect(info).toContainText('face(5)'); // the faces of every moment
  await expect(page.locator('.ve-pill-morph .ve-field-time')).toBeVisible();
  await expect(page.locator('.tt-name', { hasText: 'Morph' })).toBeVisible();
  await expect(page.locator('#status-bar')).toContainText('→ Dodecahedron');
  await expect(page.locator('#error-box')).toBeHidden();
  await page.locator('#time-slider').fill('0');
  await expect(page.locator('#status-bar')).not.toContainText('→');
  await page.locator('#time-slider').fill('0.4');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  await menu.selectOption('');
  await expect(code).not.toHaveValue(/morph/);

  // the same arrows for the stretch and the printed size
  await page.locator('.ve-pill-scale .ve-slider-arrow').nth(3).click();
  await expect(code).toHaveValue(/^POLYHEDRA::scale = 1, 1\.1, 1$/m);
  await page.locator('.ve-pill-size .ve-slider-arrow').nth(1).click();
  await expect(code).toHaveValue(/85/);
  if (process.env.SHOT) await page.locator('.ve-globals').screenshot({ path: `${process.env.SHOT}.pills.png` });
});

test('E2E: studio { place(…) } puts a photographed place around the model, and the studio comes back without it', async ({ page }) => {
  test.setTimeout(90_000);
  await waitForStudioReady(page);
  const cube = 'POLYHEDRA::base = Cube\nface(4) {\n  color(#e63946)\n}';
  const button = page.locator('#btn-png');
  /** How many colours the top row of the exported image has. */
  const topRow = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
    const image = fs.readFileSync(await download.path()).toString('base64');
    return page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      [c.width, c.height] = [img.width, img.height];
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const { data } = g.getImageData(0, 4, img.width, 1);
      return new Set(Array.from({ length: img.width }, (_, i) => data.slice(4 * i, 4 * i + 3).join())).size;
    }, image);
  };
  await setCode(page, cube, 'Cube');
  await expect.poll(topRow).toBe(1); // the plain colour of the theme
  await setCode(page, `studio { place(chapel) }\n${cube}`, 'Cube');
  await expect.poll(topRow, { timeout: 30_000 }).toBeGreaterThan(50);
  await expect(page.locator('#error-box')).toBeHidden();
  await setCode(page, cube, 'Cube');
  await expect.poll(topRow, { timeout: 30_000 }).toBe(1);
  await page.route('**/backgrounds/cave.*', (route) => route.abort());
  await setCode(page, `studio { place(cave) }\n${cube}`, 'Cube');
  await expect(page.locator('#error-box')).toContainText(/cave/);
  expect(await topRow()).toBe(1);
});

test('E2E: in the sun of a place, the model throws its shadow on its table or its socle', async ({ page }) => {
  test.setTimeout(90_000);
  await waitForStudioReady(page);
  const code = (support) => `POLYHEDRA::base = Cube\nstudio { place(meadow) }\ncamera(azimuth: 40, elevation: 25, distance: 5)\nface(4) {\n  color(#e63946)\n}\n${support}\n`;
  /** The brightness of the exported image on both sides of the foot of the model: [left, right], from 0 to 255. */
  const sides = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-png').click()]);
    const image = fs.readFileSync(await download.path()).toString('base64');
    return page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      [c.width, c.height] = [img.width, img.height];
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      return [0.16, 0.89].map((x) => {
        const { data } = g.getImageData(x * img.width - 20, 0.66 * img.height - 10, 40, 20);
        return data.reduce((s, v, i) => (i % 4 < 3 ? s + v : s), 0) / (data.length * 0.75);
      });
    }, image);
  };
  for (const support of ['table { color(#c8c8c8) }', 'socle(round) { color(#c8c8c8) }']) {
    await setCode(page, code(support), 'Cube');
    await expect.poll(async () => {
      const [left, right] = await sides();
      return left / right;
    }, { timeout: 30_000 }).toBeLessThan(0.7);
  }
});
