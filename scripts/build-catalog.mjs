import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const polyDir = path.join(rootDir, 'public/dmccooey/polyhedra');
const outFile = path.join(rootDir, 'public/dmccooey/catalog.json');

const files = fs.readdirSync(polyDir).filter((f) => f.endsWith('.html')).sort();
const entries = [];

for (const file of files) {
  const html = fs.readFileSync(path.join(polyDir, file), 'utf8');
  // Only include actual polyhedron pages with embedded Vertices & Faces
  const vertsMatch = html.match(/<INPUT[^>]*class=Vertices[^>]*value="([^"]*)"/i);
  const facesMatch = html.match(/<INPUT[^>]*class=Faces[^>]*value="([^"]*)"/i);
  if (!vertsMatch || !facesMatch) continue;

  const id = file.replace(/\.html$/i, '');
  const titleMatch = html.match(/<TITLE>([^<]+)<\/TITLE>/i);
  const name = titleMatch ? titleMatch[1].trim() : id;

  // Category from top nav link: <A href="Archimedean.html"><B>Archimedean Solids</B></A>
  const catMatch = html.match(/<TD[^>]*align=center[^>]*><A[^>]*><B>([^<]+)<\/B><\/A><\/TD>/i);
  const category = catMatch ? catMatch[1].trim() : 'Other';

  const countsMatch = html.match(/<INPUT[^>]*class=Counts[^>]*value="([^"]*)"/i);
  let vertexCount = 0;
  let faceCount = 0;
  if (countsMatch) {
    const parts = countsMatch[1].trim().split(/\s+/).map(Number);
    if (parts.length >= 3) {
      vertexCount = parts[1];
      faceCount = parts[2];
    }
  }

  // Extract distinct face side counts
  const sidesSet = new Set();
  const faceChunks = facesMatch[1].split(',');
  for (const chunk of faceChunks) {
    const tokens = chunk.trim().split(/\s+/).filter((t) => /^\d+$/.test(t));
    if (tokens.length >= 3) sidesSet.add(tokens.length);
  }
  const sides = [...sidesSet].sort((a, b) => a - b);

  entries.push({ id, name, category, vertexCount, faceCount, sides });
}

fs.writeFileSync(outFile, JSON.stringify(entries), 'utf8');
console.log(`Indexed ${entries.length} polyhedra into ${outFile}`);
