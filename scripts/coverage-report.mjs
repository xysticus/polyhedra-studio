#!/usr/bin/env node
/**
 * Combined V8 line coverage report: Node.js unit/integration tests + Playwright E2E browser tests.
 * With --uncovered, also lists the lines that no test runs.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'polyhedra-cov-'));
const nodeCovDir = path.join(tmpRoot, 'node');
const e2eCovDir = path.join(tmpRoot, 'e2e');
fs.mkdirSync(nodeCovDir, { recursive: true });
fs.mkdirSync(e2eCovDir, { recursive: true });

try {
  console.log('1/2 Running Node.js test suite with V8 coverage...');
  const r1 = spawnSync(process.execPath, ['--test', 'tests/*.test.js'], {
    cwd: ROOT,
    env: { ...process.env, NODE_V8_COVERAGE: nodeCovDir },
    stdio: 'pipe',
    shell: true,
  });
  if (r1.status !== 0) {
    process.stderr.write(r1.stdout);
    process.stderr.write(r1.stderr);
    process.exit(r1.status || 1);
  }

  console.log('2/2 Running Playwright E2E suite with Chromium V8 coverage...');
  const r2 = spawnSync('npx', ['playwright', 'test'], {
    cwd: ROOT,
    env: { ...process.env, E2E_COVERAGE_DIR: e2eCovDir },
    stdio: 'pipe',
  });
  if (r2.status !== 0) {
    process.stderr.write(r2.stdout);
    process.stderr.write(r2.stderr);
    process.exit(r2.status || 1);
  }

  // Build line-offset tables for every src/*.js file
  const srcFiles = fs
    .readdirSync(SRC_DIR)
    .filter((f) => f.endsWith('.js'))
    .sort();

  const fileInfo = new Map();
  for (const f of srcFiles) {
    const abs = path.join(SRC_DIR, f);
    const source = fs.readFileSync(abs, 'utf8');
    const lines = source.split('\n');
    const offsets = [];
    let off = 0;
    for (const line of lines) {
      offsets.push({ start: off, end: off + line.length, text: line });
      off += line.length + 1;
    }
    fileInfo.set(f, {
      abs,
      url: pathToFileURL(abs).href,
      source,
      offsets,
      nodeCovered: new Set(),
      e2eCovered: new Set(),
      executableLines: new Set(),
    });
    // Mark non-blank, non-pure-comment lines as candidate executable lines
    let inBlock = false;
    lines.forEach((line, idx) => {
      const tr = line.trim();
      if (!tr) return;
      if (inBlock) {
        if (tr.includes('*/')) inBlock = false;
        return;
      }
      if (tr.startsWith('/*')) {
        if (!tr.includes('*/')) inBlock = true;
        return;
      }
      if (tr.startsWith('//') || tr === '{' || tr === '}' || tr === '};' || tr === '});' || tr === ']);' || tr === ');') {
        return;
      }
      fileInfo.get(f).executableLines.add(idx);
    });
  }

  function applyV8Functions(info, functions, targetSet) {
    if (!Array.isArray(functions)) return;
    // Build per-byte execution count from nested V8 ranges
    const len = info.source.length;
    const byteHit = new Uint8Array(len);
    for (const fn of functions) {
      for (const r of fn.ranges || []) {
        const s = Math.max(0, Math.min(len, r.startOffset));
        const e = Math.max(0, Math.min(len, r.endOffset));
        const val = r.count > 0 ? 1 : 0;
        byteHit.fill(val, s, e);
      }
    }
    for (const lineIdx of info.executableLines) {
      const { start, end } = info.offsets[lineIdx];
      for (let i = start; i < end; i++) {
        if (byteHit[i] > 0) {
          targetSet.add(lineIdx);
          break;
        }
      }
    }
  }

  // Merge Node V8 coverage
  for (const file of fs.readdirSync(nodeCovDir)) {
    if (!file.endsWith('.json')) continue;
    const data = JSON.parse(fs.readFileSync(path.join(nodeCovDir, file), 'utf8'));
    for (const script of data.result || []) {
      for (const [name, info] of fileInfo.entries()) {
        if (script.url === info.url) {
          applyV8Functions(info, script.functions, info.nodeCovered);
        }
      }
    }
  }

  // Merge Playwright Chromium V8 coverage
  for (const file of fs.readdirSync(e2eCovDir)) {
    if (!file.endsWith('.json')) continue;
    const entries = JSON.parse(fs.readFileSync(path.join(e2eCovDir, file), 'utf8'));
    for (const entry of entries) {
      const m = entry.url.match(/\/src\/([^/?#]+\.js)$/);
      if (!m) continue;
      const info = fileInfo.get(m[1]);
      if (!info) continue;
      // Note: Vite serves raw ESM source for plain .js files (same line count)
      const useSource = entry.source || info.source;
      if (useSource.length === info.source.length) {
        applyV8Functions(info, entry.functions, info.e2eCovered);
      } else {
        // Vite may rewrite bare imports (e.g. 'three' -> '/node_modules/.vite/deps/three.js?...'),
        // shifting byte offsets slightly — map by line text/offset on served source
        const servedLines = useSource.split('\n');
        const servedOffsets = [];
        let off = 0;
        for (const l of servedLines) {
          servedOffsets.push({ start: off, end: off + l.length });
          off += l.length + 1;
        }
        const byteHit = new Uint8Array(useSource.length);
        for (const fn of entry.functions || []) {
          for (const r of fn.ranges || []) {
            const s = Math.max(0, Math.min(useSource.length, r.startOffset));
            const e = Math.max(0, Math.min(useSource.length, r.endOffset));
            byteHit.fill(r.count > 0 ? 1 : 0, s, e);
          }
        }
        for (const lineIdx of info.executableLines) {
          if (lineIdx >= servedOffsets.length) continue;
          const { start, end } = servedOffsets[lineIdx];
          for (let i = start; i < end; i++) {
            if (byteHit[i] > 0) {
              info.e2eCovered.add(lineIdx);
              break;
            }
          }
        }
      }
    }
  }

  // Print table
  console.log('\nCombined V8 Line Coverage (Node + Playwright E2E):');
  console.log('-------------------------------------------------------------------');
  console.log('File                     |   Node % |    E2E % | Combined % | Lines');
  console.log('-------------------------------------------------------------------');

  let totExec = 0;
  let totNode = 0;
  let totE2e = 0;
  let totComb = 0;

  for (const [name, info] of fileInfo.entries()) {
    const exec = info.executableLines.size;
    const nHit = info.nodeCovered.size;
    const eHit = info.e2eCovered.size;
    const combined = new Set([...info.nodeCovered, ...info.e2eCovered]);
    const cHit = combined.size;

    totExec += exec;
    totNode += nHit;
    totE2e += eHit;
    totComb += cHit;

    const pct = (h) => (exec ? ((h / exec) * 100).toFixed(1).padStart(7) + '%' : '    n/a ');
    console.log(
      `${name.padEnd(24)} | ${pct(nHit)} | ${pct(eHit)} | ${pct(cHit).padStart(10)} | ${String(cHit).padStart(4)}/${exec}`
    );
  }

  console.log('-------------------------------------------------------------------');
  const pctTot = (h) => ((h / totExec) * 100).toFixed(1).padStart(7) + '%';
  console.log(
    `${`ALL src/*.js (${fileInfo.size} files)`.padEnd(24)} | ${pctTot(totNode)} | ${pctTot(totE2e)} | ${pctTot(totComb).padStart(10)} | ${String(totComb).padStart(4)}/${totExec}`
  );
  console.log('-------------------------------------------------------------------');

  // --uncovered: the lines that no test runs, in runs of consecutive lines, for each file
  if (process.argv.includes('--uncovered')) {
    for (const [name, info] of fileInfo.entries()) {
      const hit = new Set([...info.nodeCovered, ...info.e2eCovered]);
      const missed = [...info.executableLines].filter((i) => !hit.has(i)).sort((a, b) => a - b);
      if (!missed.length) continue;
      console.log(`\n${name}`);
      for (let k = 0; k < missed.length;) {
        let e = k;
        while (e + 1 < missed.length && missed[e + 1] <= missed[e] + 3) e++;
        console.log(`  ${missed[k] + 1}-${missed[e] + 1}: ${info.offsets[missed[k]].text.trim().slice(0, 100)}`);
        k = e + 1;
      }
    }
  }
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
