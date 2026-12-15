/**
 * Reads the `svg:<name>` motifs of a program from disk, for the CLI and the MCP server
 * (the studio keeps them in the browser localStorage, which Node does not have).
 */

import fs from 'node:fs';
import path from 'node:path';
import { Document, DOMParser, Element } from '@xmldom/xmldom';
import { findUnknownMotifs, registerCustomSvgMotif } from '../src/engraveMotifs.js';

if (typeof globalThis.DOMParser === 'undefined') globalThis.DOMParser = DOMParser;

// three.js's SVGLoader looks for gradients with querySelectorAll, which xmldom does not have: lists of tag names are enough
for (const { prototype } of [Document, Element]) {
  prototype.querySelectorAll ??= function querySelectorAll(selector) {
    return selector.split(',').flatMap((name) => Array.from(this.getElementsByTagName(name.trim())));
  };
}

/** Where to look for the SVG files of a script: an explicit folder first, then next to the script. */
export function svgSearchDirs(scriptFile, explicitDir = null) {
  const base = scriptFile && scriptFile !== '-' ? path.dirname(path.resolve(scriptFile)) : process.cwd();
  const dirs = [explicitDir && path.resolve(explicitDir), path.join(base, 'svg'), path.join(base, '..', 'svg'), base];
  return [...new Set(dirs.filter(Boolean))];
}

/** Loads every motif the program needs. Throws, naming the missing ones, rather than drawing something else. */
export function loadProgramMotifs(program, dirs) {
  for (const motif of findUnknownMotifs(program)) {
    const name = motif.replace(/^svg:/, '');
    if (!/^[\w-]+$/.test(name)) continue;
    const file = dirs.map((d) => path.join(d, `${name}.svg`)).find((f) => fs.existsSync(f));
    if (!file) continue;
    try {
      registerCustomSvgMotif(name, fs.readFileSync(file, 'utf8'));
    } catch (err) {
      throw new Error(`Motif SVG illisible : ${file} (${err.message})`);
    }
  }
  const missing = findUnknownMotifs(program);
  if (missing.length) {
    const s = missing.length > 1 ? 's' : '';
    throw new Error(`Motif${s} inconnu${s} : ${missing.join(', ')}. SVG cherchés dans : ${dirs.join(', ')}`);
  }
}
