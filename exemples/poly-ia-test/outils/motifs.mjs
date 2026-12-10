// Motifs SVG : construits en 2D avec CrossSection (manifold-3d), dans le repère d'engrave()
// (x vers le premier sommet de la face, y à gauche vu de dehors).
import Module from 'manifold-3d';

const wasm = await Module();
wasm.setup();
export const { CrossSection } = wasm;

const TAU = 2 * Math.PI;
export const polaire = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
export const disque = (r, n = 40) => Array.from({ length: n }, (_, i) => polaire(r, (TAU * i) / n));
export const section = (polys) => CrossSection.ofPolygons(polys, 'NonZero');

/**
 * Texte SVG d'une liste de sections (une <path> chacune). Avec `rayon`, le cadre du motif est ce cercle et non
 * l'étendue du dessin : le studio n'a pas à recentrer.
 */
export function svg(sections, rayon = null) {
  const K = 1000 / (rayon ?? 1);
  const f = (v) => (Math.round(v * K * 1000) / 1000).toString();
  const trace = (poly) => `M${poly.map(([x, y]) => `${f(x)} ${f(-y)}`).join('L')}Z`;
  const chemins = sections.map((s) => s.toPolygons()).filter((l) => l.length).map((l) => `<path d="${l.map(trace).join('')}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1000 -1000 2000 2000"${rayon ? ' data-hedra-frame="viewbox"' : ''}>\n${chemins.join('\n')}\n</svg>\n`;
}

/** Cœur de fleur : un disque à rayons. */
export function coeur(rayons = 10) {
  return svg([section([Array.from({ length: rayons * 8 }, (_, i) =>
    polaire(i % 8 < 5 ? 1 : 0.86, (TAU * i) / (rayons * 8)))])]);
}
