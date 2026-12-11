/**
 * Presets that come in series: one look, worn by several polyhedra. Each series is a group of the preset menu.
 * After the scenes of balls on a round table of poly-ia-test.
 */

const face = (sides, ops) => `face(${sides}) {\n${ops.trim().replace(/^/gm, '  ')}\n}`;

/** The rules of a set of colours: { 4: '#…', 5: ['#…', '#…'], '*': … }, several colours being spread(). */
const colorRules = (colors, ops) => Object.entries(colors)
  .sort(([a], [b]) => (a === '*') - (b === '*') || a - b)
  .map(([sides, c]) => face(sides, `color(${Array.isArray(c) ? `spread(${c.join(', ')})` : c})\n${ops}`))
  .join('\n\n');

const code = (comment, base, head, body) => `# ${comment}\nPOLYHEDRA::base = ${base}\n${head}\n\n${body}`;

// ---------- Plates and tubes ----------

// a thin plate astride the plane of each face, its edges softened: the faces go through one another
const PLATE = 'extrude(anchor: center, height: 0.05e, scale: +0.01e, baseScale: +0.01e, bevel: 0.02e)';
function plates(comment, base, material, colors, cut) {
  return code(comment, base, `MATERIAL::matiere = ${material}`, `shape plaque {
  material(matiere)
  ${PLATE}
}

${colorRules(colors, 'plaque()')}${cut ? `

# les pointes, coupées
vertices${cut.at} {
  material(matiere)
  color(${cut.color})
  begin(subtract, from: all)
  ${cut.round ? `sphere(radius: ${cut.depth}e, segments: 24)` : `extrude(sides: 24, radius: 0.3e, outset: -${cut.depth}e, height: 1e)`}
}` : ''}`);
}

function tubes(comment, base, material, colors) {
  const color = colors.length > 1 ? `spread(${colors.join(', ')})` : colors[0];
  return code(comment, base, `MATERIAL::matiere = ${material}`, `face(*) {
  hide()
}

edges {
  material(matiere)
  color(${color})
  tube(radius: 0.06e, segments: 16)
}

vertices {
  material(matiere)
  color(${color})
  sphere(radius: 0.06e, segments: 16)
}`);
}

// ---------- Polyhedra ----------

const TRUNCATED_QUASI_REGULAR = [
  ['GreatTruncatedIcosidodecahedron', 'Great Truncated Icosidodecahedron'],
  ['GreatTruncatedCuboctahedron', 'Great Truncated Cuboctahedron'],
  ['CubitruncatedCuboctahedron', 'Cubitruncated Cuboctahedron'],
  ['TruncatedDodecadodecahedron', 'Truncated Dodecadodecahedron'],
  ['IcositruncatedDodecadodecahedron', 'Icositruncated Dodecadodecahedron'],
];

const TRUNCATED_REGULAR = [
  ['SmallStellatedTruncatedDodecahedron', 'Small Stellated Truncated Dodecahedron'],
  ['StellatedTruncatedHexahedron', 'Stellated Truncated Hexahedron'],
  ['TruncatedGreatDodecahedron', 'Truncated Great Dodecahedron'],
  ['TruncatedGreatIcosahedron', 'Truncated Great Icosahedron'],
  ['GreatStellatedTruncatedDodecahedron', 'Great Stellated Truncated Dodecahedron'],
];

const AUTUMN = ['orange', 'rouge', 'prune'];
const FRESH = ['jaune', 'vertPomme', 'turquoise'];
const TRUNCATED_CATALAN = [
  { base: '45TruncatedDeltoidalHexecontahedron1', label: '4-5-Truncated Deltoidal Hexecontahedron',
    colors: { 4: 'bleu', 5: 'orange', 7: ['violet', 'turquoise', 'vertPomme'] }, metal: 'yellow_gold', big: true },
  { base: 'TruncatedDisdyakisDodecahedron2', label: 'Truncated Disdyakis Dodecahedron',
    colors: { 4: 'bleu', 6: FRESH, 8: 'framboise' }, metal: 'white_gold' },
  { base: '10TruncatedTriakisIcosahedron2', label: '10-Truncated Triakis Icosahedron',
    colors: { 5: AUTUMN, 10: 'vert' }, metal: 'rose_gold' },
  { base: '8TruncatedTriakisOctahedron2', label: '8-Truncated Triakis Octahedron',
    colors: { 5: AUTUMN, 8: 'framboise' }, metal: 'yellow_gold' },
  { base: '6TruncatedTriakisTetrahedron2', label: '6-Truncated Triakis Tetrahedron',
    colors: { 5: AUTUMN, 6: 'jaune' }, metal: 'white_gold' },
];

// ---------- Colours ----------

const PLASTIC = 'metalness: 0, roughness: 0.25';
// more see-through, so many sheets of glass would turn black
const GLASS = 'metalness: 0, roughness: 0.12, transmission: 0.82, emissive: 0.1';
const POLISHED = 'metalness: 1, roughness: 0.12';
const BRUSHED = 'metalness: 1, roughness: 0.3';

const METAL = {
  rubis: '#ED6168', turquoise: '#82E7E9', amethyste: '#CE99F6', cuivre: '#F9D1C1', orJaune: '#FFDA82',
  inox: '#E4E4E2', laiton: '#F6E2B3', bronze: '#C49661', violet: '#AD70D7', bleu: '#95BFF9', rouge: '#F17C76',
  bleuCiel: '#BCE1FD', vert: '#7CE4AD',
};

const PRIMARY = ['#C8102E', '#0057B8', '#FFB81C', '#F2F0EB'];
const SECONDARY = ['#00843D', '#E87722', '#6D2077', '#F2F0EB'];
const COLD = ['#00A3AD', '#0057B8', '#00843D', '#F2F0EB'];

const PALE = { 4: '#D4E4F7', 6: '#F9E9C9', 8: '#F8D5DE', 10: '#D6F0E2', '*': '#D4E4F7' };
const STAINED = { 4: '#9FC3EE', 6: '#F2CF86', 8: '#EFA2B6', 10: '#A3DDBF', '*': '#9FC3EE' };
const PASTEL = { 3: '#C7B0EC', 5: '#F5B98E', 6: '#F2CF86', 8: '#EFA2B6', 10: '#A3DDBF', '*': '#C7B0EC' };

const FRANK = {
  bleu: '#2F6FD0', orange: '#F07A1A', rouge: '#D62828', prune: '#8E3B8E', jaune: '#F4C20D', vertPomme: '#7DBB2E',
  turquoise: '#16A3B8', violet: '#7A4CC2', framboise: '#D93A6E', vert: '#1FA27A',
};
// the same, lighter: seen through glass, the others would be too dark
const STONE = {
  bleu: '#82A9E3', orange: '#F6AF76', rouge: '#E67E7E', prune: '#BB89BB', jaune: '#F8DA6E', vertPomme: '#B1D682',
  turquoise: '#73C8D4', violet: '#AF94DA', framboise: '#E889A8', vert: '#79C7AF',
};

/** Colours of a truncated Catalan solid, and what the other polyhedra get. */
const catalanColors = (colors, table) => ({
  ...Object.fromEntries(Object.entries(colors).map(([n, c]) => [n, Array.isArray(c) ? c.map((x) => table[x]) : table[c]])),
  '*': table.bleu,
});

// ---------- Series ----------

const series = (id, group, list) => list.map(([base, label, text]) => ({ id: `${id}_${base}`, group, label, code: text }));

const truncated = (id, group, comment, polyhedra, material, colors) =>
  series(id, group, polyhedra.map(([base, label]) => [base, label, plates(comment, base, material, colors)]));

const catalans = (id, group, makeCode) =>
  series(id, group, TRUNCATED_CATALAN.map((p) => [p.base, p.label, makeCode(p)]));

const catalanFacets = (comment, roughness, ops) => (p) => code(comment, p.base, `MATERIAL::matiere = metalness: 0, roughness: ${roughness}`,
  colorRules(catalanColors(p.colors, FRANK), `material(matiere)\n${typeof ops === 'function' ? ops(p) : ops}`));

const M = METAL;
const STARS = 'Étoiles en métal : une plaque par face, qui traverse les autres';
const STAR_TUBES = 'Étoiles en métal : un tube par arête';
const CROSSED = 'Faces croisées en nœud papillon : une plaque par face';
const CROSSED_TUBES = 'Faces croisées en nœud papillon : un tube par arête';
const SERIES_PLASTIC = 'Une plaque par face, une couleur par nombre de côtés ; les plaques se traversent';

export const TABLE_PRESETS = [
  ...series('metal_stars', 'Plateau : étoiles en métal', [
    ['SmallStellatedDodecahedron', 'Small Stellated Dodecahedron', (b) => plates(STARS, b, BRUSHED, { '*': [M.rouge, M.bleuCiel, M.laiton, M.vert] }, { at: '', depth: 0.12, color: M.bleuCiel })],
    ['GreatStellatedDodecahedron', 'Great Stellated Dodecahedron', (b) => tubes(STAR_TUBES, b, BRUSHED, [M.laiton])],
    ['GreatDodecahedron', 'Great Dodecahedron', (b) => plates(STARS, b, BRUSHED, { '*': [M.bleu, M.inox, M.laiton, M.turquoise] })],
    ['DitrigonalDodecadodecahedron', 'Ditrigonal Dodecadodecahedron', (b) => tubes(STAR_TUBES, b, POLISHED, [M.amethyste])],
    ['GreatIcosahedron', 'Great Icosahedron', (b) => plates(STARS, b, POLISHED, { '*': [M.orJaune, M.cuivre, M.rubis, M.amethyste] })],
    ['GreatIcosidodecahedron', 'Great Icosidodecahedron', (b) => tubes(STAR_TUBES, b, POLISHED, [M.turquoise])],
    ['Octahemioctahedron', 'Octahemioctahedron', (b) => plates(STARS, b, BRUSHED, { '*': [M.bronze, M.rouge, M.bleu, M.violet] })],
  ].map(([b, l, f]) => [b, l, f(b)])),

  ...series('crossed_duals', 'Plateau : duaux versi-quasi-réguliers', [
    ['Rhombicosacron', 'Rhombicosacron', (b) => plates(CROSSED, b, PLASTIC, { '*': PRIMARY })],
    ['SmallRhombihexacron', 'Small Rhombihexacron', (b) => plates(CROSSED, b, PLASTIC, { '*': SECONDARY }, { at: '(deg: 8)', depth: 0.22, color: '#F2F0EB' })],
    ['GreatRhombihexacron', 'Great Rhombihexacron', (b) => tubes(CROSSED_TUBES, b, PLASTIC, ['#FFB81C', '#E87722'])],
    ['SmallDodecicosacron', 'Small Dodecicosacron', (b) => plates(CROSSED, b, PLASTIC, { '*': COLD }, { at: '(deg: 10)', depth: 0.2, color: '#F2F0EB' })],
    ['GreatDodecicosacron', 'Great Dodecicosacron', (b) => tubes(CROSSED_TUBES, b, PLASTIC, ['#FFB81C'])],
    ['GreatRhombidodecacron', 'Great Rhombidodecacron', (b) => plates(CROSSED, b, PLASTIC, { '*': PRIMARY }, { at: '(deg: 4)', depth: 0.16, color: '#F2F0EB', round: true })],
    ['SmallRhombidodecacron', 'Small Rhombidodecacron', (b) => tubes(CROSSED_TUBES, b, PLASTIC, COLD)],
  ].map(([b, l, f]) => [b, l, f(b)])),

  ...truncated('frosted', 'Plateau : verre dépoli', 'Verre dépoli : une plaque par face, une teinte par nombre de côtés',
    TRUNCATED_QUASI_REGULAR, GLASS, PALE),
  ...truncated('stained_glass', 'Plateau : vitrail', 'Vitrail : une plaque de verre par face, une teinte par nombre de côtés',
    TRUNCATED_QUASI_REGULAR, GLASS, STAINED),
  ...truncated('crossed_plastic', 'Plateau : plastique pastel', SERIES_PLASTIC, TRUNCATED_QUASI_REGULAR, PLASTIC, STAINED),
  ...truncated('truncated_stars', 'Plateau : étoilés tronqués', SERIES_PLASTIC, TRUNCATED_REGULAR, PLASTIC, PASTEL),

  ...catalans('catalan_glossy', 'Plateau : Catalan tronqués, brillants',
    catalanFacets('Plaques aux bords adoucis, qui se touchent : plastique brillant', 0.25, PLATE)),
  ...catalans('catalan_matte', 'Plateau : Catalan tronqués, mats',
    catalanFacets('Plaques aux bords adoucis, qui se touchent : plastique mat', 0.8, PLATE)),
  ...catalans('catalan_facets', 'Plateau : Catalan tronqués, facettes',
    catalanFacets('Faces extrudées tout droit : un fin joint en V les sépare', 0.8, 'extrude(height: 0.15e)')),
  ...catalans('catalan_relief', 'Plateau : Catalan tronqués, relief',
    catalanFacets('Faces extrudées tout droit, assez haut pour que les joints se voient', 0.8, (p) => `extrude(height: ${p.big ? 0.067 : 0.09})`)),
  ...catalans('catalan_jewels', 'Plateau : Catalan tronqués, bijoux', (p) => code(
    'Bijou : une pierre de verre taillée sur chaque face, sertie dans le métal', p.base,
    'MATERIAL::pierre = metalness: 0, roughness: 0.02, transmission: 1, ior: 1.5',
    `shape pierre {
  begin()
  # le fond clair, sous la pierre, qui la fait briller
  material(satin)
  extrude(outset: -0.01, height: 0.014, scale: -0.08e, baseScale: -0.08e, color: #B5B1A6)
  # la pierre, au bord biseauté
  material(pierre)
  extrude(outset: -0.03, height: ${p.big ? 0.07 : 0.08}, scale: -0.07e, baseScale: -0.07e, bevel: 0.02, bevelSteps: 1)
}

${colorRules(catalanColors(p.colors, STONE), 'pierre()').replaceAll('  color(', `  material(${p.metal})\n  color(`)}`)),
];
