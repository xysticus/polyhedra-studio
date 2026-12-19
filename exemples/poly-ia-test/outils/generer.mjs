#!/usr/bin/env node
// Écrit les .hedra de exemples/poly-ia-test, d'après les cotes et les scènes de poly-ia-test.
// Les .hedra sont autonomes : ce script n'a fait que convertir les cotes (unité : arête moyenne = 2).
import fs from 'node:fs';
import path from 'node:path';
import * as G from './geometrie.mjs';
import { seededUnitFloat } from '../../../src/rng.js';

const ICI = path.resolve(import.meta.dirname, '..');
const manifeste = {};
const r4 = (x) => String(Math.round(x * 1e4) / 1e4);
// longueur de poly-ia-test (arête moyenne = 2) en fraction de l'arête, et débord, signé
const e = (l) => `${r4(l / 2)}e`;
const bord = (l) => `${l < 0 ? '' : '+'}${e(l)}`;

function ecrire(scene, i, nom, base, texte, { s, pose, options = {} } = {}) {
  const p = G.charger(pose || base);
  const fichier = `${scene}/${nom}.hedra`;
  (manifeste[scene] ||= []).push({ ordre: i, nom, fichier, unite: s ?? G.unite(p), rotation: G.rotationPose(p).matrice, ...options });
  fs.mkdirSync(path.join(ICI, scene), { recursive: true });
  fs.writeFileSync(path.join(ICI, fichier), texte.trim() + '\n');
}

// ---------- Choix de graines : pick() est aveugle, on cherche la graine dont le tirage convient ----------

const tirage = (seed, kind, elemIdx, opIdx, key, n) =>
  Math.min(n - 1, Math.floor(seededUnitFloat({ seed, kind, elemIdx, opIdx, key }) * n));

/** Graine pour laquelle pick(a, b) donne a exactement aux éléments voulus (null si introuvable). */
function graineExacte(kind, voulu, opIdx, key, essais) {
  for (let g = 1; g <= essais; g++) {
    let ok = true;
    for (let e = 0; e < voulu.length; e++) {
      if (voulu[e] !== null && (tirage(g, kind, e, opIdx, key, 2) === 0) !== voulu[e]) { ok = false; break; }
    }
    if (ok) return g;
  }
  return null;
}

// ---------- Métaux et matières (images 2, 8, 9) ----------

const cage = (mat, prof) => `face(*) {\n  ${mat}\n  frame(thickness: ${e(prof)}, anchor: in, ratio: 0.1e)\n}`;

function atomium(p, gros, petit, tube) {
  // une grosse boule sur deux autour de chaque carré, comme dans poly-ia-test
  const grosses = new Set();
  for (const f of p.faces) if (f.length === 4) { grosses.add(f[0]); grosses.add(f[2]); }
  const voulu = p.vertices.map((_, i) => grosses.has(i));
  const g = graineExacte('vertex', voulu, 1, 'radius', 4e6) ?? 1;
  const exact = p.vertices.filter((_, i) => (tirage(g, 'vertex', i, 1, 'radius', 2) === 0) === voulu[i]).length;
  return { g, exact, texte: `
face(*) {
  hide()
}

edges {
  ${tube}
  tube(radius: 0.05e, segments: 16)
}

# Grosse boule ou petite : la seconde, toujours là, reste cachée dans la première.
# La graine a été choisie pour que le tirage alterne autour des carrés.
vertices {
  ${gros[0]}
  sphere(radius: pick(0.18e, 0.025e), segments: 28, color: ${gros[1]})
  sphere(radius: 0.135e, segments: 28, color: ${petit})
}` };
}

function metaux(scene, bases, poly) {
  const blanc = '#F4F4EF';
  const entete = (titre, base, plus = '') =>
    `# ${titre}\nPOLYHEDRA::base = ${base}\nBLENDER::smooth = false\n${poly ? 'MATERIAL::polystyrene = roughness: 0.85, metalness: 0, grain: 0.35\n' : ''}${plus}`;
  const mat = (m, c) => (poly ? `material(polystyrene)\n  color(${blanc})` : `${m ? `material(${m})\n  ` : ''}color(${c})`);
  const nom = (n) => n;
  bases.forEach((base, i) => {
    const p = G.charger(base), s = G.unite(p), types = G.typesDeFaces(p);
    const parFace = (f) => types.map((t) => `face(${t.cotes}) {\n  ${f(t)}\n}`).join('\n\n');
    let t;
    if (i === 0) {
      t = entete('Facettes : chaque face en plaque, un creux en V le long des arêtes', base, poly ? '' :
`PALETTE::cuirs = #D9A441, #A8643A, #8B5A2B, #C68E17, #B07A2A
MATERIAL::mat = roughness: 0.8, metalness: 0
MATERIAL::doux = roughness: 0.45, metalness: 0
MATERIAL::lisse = roughness: 0.2, metalness: 0
MATERIAL::verni = roughness: 0.3, metalness: 0, clearcoat: 1
`) + `\nface(*) {\n  ${poly ? mat() : 'material(pick(mat, doux, lisse, verni))\n  color(spread(cuirs))'}\n  extrude(height: 0.03e)\n}`;
    } else if (i === 1) {
      const m = mat('inox', '#D4D4D1');
      t = entete('Arêtes en tubes, coupés en onglet là où ils se rejoignent', base, poly ? '' : 'MATERIAL::inox = metalness: 1, roughness: 0.4\n') +
`\nface(*) {\n  hide()\n}\n\nedges {\n  ${m}\n  tube(radius: 0.1e, segments: 32, joint: miter)\n}`;
    } else if (i === 2 || i === 4) {
      const prof = (0.9 * 0.2) / Math.sin((G.plis(p).max * Math.PI) / 180);
      t = entete(`Cage : chaque face réduite à un cadre (${i === 2 ? 'or blanc' : 'or jaune'})`, base) + '\n' + cage(mat(i === 2 ? 'white_gold' : 'yellow_gold', i === 2 ? '#ebe6dc' : '#ffd166'), prof);
    } else if (i === 3) {
      t = entete('Oursin : une pyramide sur chaque face', base, poly ? '' : 'MATERIAL::lisse = roughness: 0.2, metalness: 0\n') + '\n' +
        parFace((f) => `${mat('lisse', '#A8643A')}\n  pyramid(height: ${r4(0.83 * f.premier)})`);
    } else if (i === 5) {
      t = entete('Polyèdre plein en verre dépoli', base) + `\nface(*) {\n  ${mat('frosted', '#F9FCFF')}\n}`;
    } else if (i === 6) {
      t = entete('Oursin creux : chaque face creusée d’une pyramide, marge plate le long des arêtes', base, poly ? '' : 'MATERIAL::lisse = roughness: 0.2, metalness: 0\n') + '\n' +
        parFace((f) => { const k = (f.premier - 0.1 * s) / f.premier; return `${mat('lisse', '#8B5A2B')}\n  inset(${r4(1 - k)})\n  pyramid(height: ${r4(-0.83 * f.premier * k)})`; });
    } else if (i === 7) {
      const a = atomium(p, poly ? ['material(polystyrene)', blanc] : ['material(boule)', '#C68E17'], poly ? blanc : '#F2E8D5', 'material(tige)\n  color(#272727)');
      console.log(`  atomium ${base} : ${a.exact}/${p.vertices.length} boules comme l'original`);
      t = entete('Atomium : tiges fines, grosses et petites boules', base, `POLYHEDRA::seed = ${a.g}\nMATERIAL::tige = roughness: 0.3, metalness: 0\nMATERIAL::boule = roughness: 0.25, metalness: 0\n`) + a.texte;
    } else {
      t = entete('Polyèdre plein en verre coloré, une teinte par face', base, poly ? '' : `PALETTE::vitrail = #B83A26, #E07B1F, #E8C030, #7F9A2E, #8A2438\nMATERIAL::verre = metalness: 0, roughness: 0.25, transmission: 0.85, ior: 1.45\n`) +
        `\nface(*) {\n  ${poly ? mat() : 'material(verre)\n  color(spread(vitrail))'}\n}`;
    }
    const n = ['facettes', 'tubes', 'cage_or_blanc', 'oursin', 'cage_or_jaune', 'verre_depoli', 'oursin_creux', 'atomium', 'verre_colore'][i];
    ecrire(scene, i, nom(n), base, t);
  });
}

// ---------- Meccano (image 5) ----------

function meccano() {
  const liste = [
    ['cube_adouci', 'LsnubCube', '#9E2B25'], ['cuboctaedre', 'Cuboctahedron', '#26477A'],
    ['dodecaedre_rhombique', 'RhombicDodecahedron', '#B08D3C', { debord: 0.4 }], ['icosidodecaedre', 'Icosidodecahedron', '#D9CBA3'],
    ['octaedre_tronque', 'TruncatedOctahedron', '#2E5B3C', { bande: 0.45 }], ['dodecaedre', 'Dodecahedron', '#2B2A28', { epaisseur: 0.16 }],
    ['rhombicuboctaedre', 'Rhombicuboctahedron', '#26477A', { debord: 0.12, coins: 0.25 }], ['octaedre', 'Octahedron', '#B08D3C', { bande: 0.2, epaisseur: 0.05 }],
    ['icosaedre_tronque', 'TruncatedIcosahedron', '#9E2B25'],
  ];
  liste.forEach(([nom, base, couleur, o = {}], i) => {
    const { debord = 0.25, bande = 0.3, epaisseur = 0.08, coins = 0.15 } = o;
    const p = G.charger(base), s = G.unite(p);
    const faces = G.typesDeFaces(p).map((t) => {
      const int = t.inscrit - bande * s;
      // arrondi : roundSize est une fraction du demi-côté, on vise l'évidement
      const cot = t.plan.map((a, k) => { const b = t.plan[(k + 1) % t.cotes], z = t.plan.at(k - 1); const x = G.norm(G.sub(z, a)), y = G.norm(G.sub(b, a)); return 1 / Math.tan(Math.acos(G.dot(x, y)) / 2); });
      const tangente = (cot.reduce((a, b) => a + b) / cot.length) * coins * s;
      const taille = Math.min(0.98, tangente / ((t.arete * int) / t.inscrit) / 0.49);
      return `face(${t.cotes}) {\n  color(${couleur})\n  material(peinture)\n  frame(thickness: ${e(epaisseur)}, anchor: center, scale: ${bord(debord)}, holeScale: ${bord(-bande)}, round: 3, roundSize: ${r4(taille)})\n}`;
    }).join('\n\n');
    ecrire('meccano', i, nom, base, `# Meccano : plaques évidées qui débordent et se croisent le long des arêtes\nPOLYHEDRA::base = ${base}\nMATERIAL::peinture = ${couleur === '#D9CBA3' ? 'metalness: 0, roughness: 0.45, chips: 0.26, rust: 0.6' : 'metalness: 0, roughness: 0.3, chips: 0.04'}\n\n${faces}`);
  });
}

// ---------- Hiver (images 1 et 6) ----------

function hiver() {
  const givre = ['#D6ECF7', '#E3F1FA'], glacier = ['#9CCBE8', '#B9DDF2'], aube = ['#E3DDF2', '#F4DDE6'];
  const liste = [
    ['cube_adouci', 'LsnubCube', givre], ['cuboctaedre', 'Cuboctahedron', glacier],
    ['dodecaedre_rhombique', 'RhombicDodecahedron', givre, { vitres: false, plein: 1.15 }], ['icosaedre', 'Icosahedron', aube, { glace: 0.9 }],
    ['icosaedre_tronque', 'TruncatedIcosahedron', givre], ['dodecaedre', 'Dodecahedron', glacier],
    ['rhombicuboctaedre', 'Rhombicuboctahedron', aube, { neige: false, rayon: 0.1 }], ['octaedre', 'Octahedron', givre, { glace: 0.1 }],
    ['cube', 'Cube', glacier],
  ];
  liste.forEach(([nom, base, [glace, vitre], o = {}], i) => {
    const { vitres = true, plein = 0.9, rayon = 0.06, glace: part = 0.5, neige = true } = o;
    const p = G.charger(base), s = G.unite(p);
    const barreau = `material(glace)\n  tube(radius: ${e(rayon)}, segments: 12, color: ${glace})`;
    const couleurs = part > 0.8 ? 'spread(#D6ECF7, #D6ECF7, #D6ECF7, #FFFFFF)' : part < 0.2 ? '#FFFFFF' : 'spread(#FFFFFF, #D6ECF7)';
    const faces = G.typesDeFaces(p).map((t) => {
      const ech = Math.min(1.1, (plein * (t.inscrit - rayon * s)) / t.rayonMotif / 0.92);
      return `face(${t.cotes}) {
  # le flocon prend la matière en cours : mat d'abord, verre ensuite
  material(satin)
  engrave(motif: spread(snowflake_1, snowflake_2, snowflake_3, snowflake_4, snowflake_5, snowflake_6), mode: relief, depth: 0.0175e, scale: ${r4(ech)}, rotate: rand(0, 60), color: ${couleurs})
  ${vitres ? `material(vitre)\n  color(${vitre})\n  extrude(height: 0.01e, anchor: center)` : 'open()'}
}`;
    }).join('\n\n');
    ecrire('hiver', i, nom, base, `# Hiver : vitres et barreaux de glace, un flocon par face, stalactites${neige ? ', neige' : ''}
POLYHEDRA::base = ${base}
POLYHEDRA::stand = face
POLYHEDRA::seed = ${i + 2}
MATERIAL::vitre = metalness: 0, roughness: 0.03, transmission: 1, ior: 1.31
MATERIAL::glace = metalness: 0, roughness: 0.05, transmission: 1, ior: 1.31
MATERIAL::neige = metalness: 0, roughness: 0.9
studio { light(key, color: #ffffff) }

${faces}

edges {
  ${barreau}
}

${neige ? `edges(up) {
  ${barreau}
  material(neige)
  tube(radius: 0.045e, segments: 16, outset: ${e(rayon + 0.3 * 0.09)}, direction: up, color: #F4F7FA)
}

` : ''}edges(down) {
  ${barreau}
  spikes(count: rand(1, 3), radius: 0.06e, height: 0.5e, vary: 0.6, direction: down, color: ${glace})
}

vertices {
  material(glace)
  sphere(radius: ${e(rayon)}, segments: 12, color: ${glace})
}`, { options: { rotation: [[1, 0, 0], [0, 0, -1], [0, 1, 0]] } }); // déjà posé : il ne reste qu'à passer de Y en haut à Z en haut
  });
}

// ---------- Vannerie (image 4) ----------

function vannerie() {
  const naturel = ['#D9B86C', '#E8D29A', '#C9A35E', '#7A5A32'], rouge = ['#9C3B2E', '#E8D29A', '#C9A35E', '#7A5A32'];
  const indigo = ['#2F3E66', '#E8D29A', '#3A2E24', '#241C16'], vert = ['#5E7A3E', '#D9B86C', '#7D8F4A', '#7A5A32'];
  const liste = [
    ['cube_adouci', 'LsnubCube', naturel], ['cuboctaedre', 'Cuboctahedron', rouge], ['dodecaedre_rhombique', 'RhombicDodecahedron', indigo, { brins: 5 }],
    ['icosaedre', 'Icosahedron', vert, { bambou: 0.22 }], ['icosaedre_tronque', 'TruncatedIcosahedron', naturel, { brins: 5 }],
    ['dodecaedre', 'Dodecahedron', indigo, { depasse: 0.7 }], ['rhombicuboctaedre', 'Rhombicuboctahedron', rouge, { brins: 11 }],
    ['octaedre', 'Octahedron', vert, { noeuds: 3 }], ['cube', 'Cube', naturel, { brins: 9 }],
  ];
  liste.forEach(([nom, base, [chaine, trame, bambou, noeud], o = {}], i) => {
    const { brins = 7, bambou: rb = 0.14, depasse = 0.3, noeuds = 2 } = o;
    const ep = 0.4 / brins;
    ecrire('vannerie', i, nom, base, `# Vannerie : natte de paille, chaîne et trame (motifs standard), arêtes en bambou
POLYHEDRA::base = ${base}
MATERIAL::paille = metalness: 0, roughness: 0.6
MATERIAL::bambou = metalness: 0, roughness: 0.35

face(*) {
  color(#5a4526)
  material(paille)
  engrave(motif: weave_warp, mode: relief, depth: ${e(ep)}, scale: ${r4(5 / brins)}, color: ${chaine})
  engrave(motif: weave_weft, mode: relief, depth: ${e(ep)}, scale: ${r4(5 / brins)}, color: ${trame})
}

edges {
  material(bambou)
  tube(radius: ${e(rb)}, segments: 24, extend: ${e(depasse)}, color: ${bambou})
  rings(count: ${noeuds}, margin: ${r4(1 / (noeuds + 1))}, major: ${e(rb * 0.99)}, minor: ${e(rb * 0.16)}, segments: 24, color: ${noeud})
}`, { options: { enterre: true } });
  });
}

// ---------- Fleurs (images 7 et 10) ----------

function fleurs() {
  // Une teinte par sommet, et sa version claire (35 % de blanc, comme dans poly-ia-test) pour les stries.
  const clair = (c) => `#${[1, 3, 5].map((k) => Math.round(parseInt(c.slice(k, k + 2), 16) * 0.65 + 89.25).toString(16).padStart(2, '0')).join('')}`;
  const vif = ['#D94A3A', '#C2327A', '#E8A823', '#2F86D0', '#6A3F9E'];
  const pastel = ['#E8B4C0', '#EADFA6', '#B5D8C4', '#BFB0DC'];
  // [nom, polyèdre, réglages]
  const liste = [
    ['printemps', 'LsnubCube', { teintes: ['#C9427F', '#8A68C8', '#4A86C8', '#DD7A58', '#DCD3DC'] }],
    ['cuboctaedre', 'Cuboctahedron', { teintes: vif, coeur: '#2E1B10', crans: 4 }],
    ['degrade', 'LsnubCube', { teintes: ['#C9427F', '#2F86D0', '#6A3F9E', '#1F9E7A'], mode: 'degrade', coeur: '#F0A020' }],
    ['icosidodecaedre', 'Icosidodecahedron', { teintes: ['#1FA0B8', '#D8963A', '#7F983A', '#1FB89A'], coeur: '#22343C' }],
    ['snub_dodecaedre', 'LsnubDodecahedron', { teintes: ['#6A4FC8', '#B8805A', '#E0D050', '#B58AD0', '#E8E2EA'], coeur: '#B0D020' }],
    ['rhombicuboctaedre', 'Rhombicuboctahedron', { teintes: pastel, coeur: '#E88A20' }],
    ['tres_vrillee', 'LsnubCube', { angles: { 3: 60, 4: 50 }, teintes: vif, coeur: '#2E1B10' }],
    ['epaisse', 'LsnubCube', { epaisseur: 0.7, teintes: ['#2FB598', '#3FB8D0', '#86B45E', '#DDA245', '#CFE2E8'], coeur: '#3F7FE0' }],
    ['rhombicosidodecaedre', 'Rhombicosidodecahedron', { base: 0.22, teintes: ['#A9A0E0', '#A8D0E8', '#BFE3D0', '#D3B8E0'], coeur: '#4A3FD0' }],
  ];
  liste.forEach(([nom, base, o = {}], i) => {
    const { crans = 6, angles = { 4: 35, 3: 45 }, epaisseur = 0.48, base: lb = 0.17, teintes, coeur = '#F9C450', mode } = o;
    const P = G.charger(base), s = G.unite(P);
    // un quart de la vrille est déjà fait au départ, comme dans poly-ia-test
    const hauteur = 0.75 * epaisseur;
    const couleurs = `${mode ? 'gradient' : 'cycle'}(spread(vives), spread(claires))`;
    const regles = G.typesDeFaces(P).map((t) => {
      const angle = angles[t.cotes] ?? 30;
      // par à-coups : chaque tranche est tournée comme la vrille l'est en son milieu ; le dégradé reste une vrille lisse
      const vrille = mode
        ? `roll: ${r4(angle / 4)}, twist: ${r4(0.75 * angle)}, steps: 12`
        : `roll: ${r4(angle * (0.25 + 0.375 / crans))}, twist: ${r4(0.75 * angle * (1 - 1 / crans))}, steps: ${crans}, stepped: true`;
      // le trou, droit : le contour de la face, rentré de 0,015 arête ; il coupe la vrille et n'en laisse que les coins
      return `face(${t.cotes}) {
  material(petale)
  extrude(height: ${e(hauteur)}, scale: ${bord(lb - 0.1)}, baseScale: ${bord(lb)}, ${vrille}, cornerColor: ${couleurs})
  begin(subtract)
  extrude(outset: ${e(-hauteur)}, height: ${e(3 * hauteur)}, scale: -0.015e, baseScale: -0.015e, cornerColor: spread(vives))
}`;
    });
    ecrire('fleurs', i, nom, base, `# Fleurs : chaque face porte une extrusion vrillée${mode ? '' : ', par à-coups,'} qui déborde sur ses voisines, percée d'un trou droit.
# Il n'en reste que les coins : autour d'un sommet, ils font les pétales d'une fleur, d'une seule couleur.
POLYHEDRA::base = ${base}
PALETTE::vives = ${teintes.join(', ')}
PALETTE::claires = ${teintes.map(clair).join(', ')}
MATERIAL::petale = metalness: 0, roughness: 0.45, clearcoat: 1

${regles.join('\n\n')}

# le cœur de chaque fleur, au fond d'un puits creusé dans les pétales, de leur couleur
vertices {
  material(petale)
  begin(subtract, from: all)
  extrude(sides: 12, radius: 0.13e, outset: 0.02e, height: 1e, color: spread(vives))
  begin()
  extrude(sides: 24, radius: 0.095e, height: ${e(epaisseur * 0.17)}, color: ${coeur})
}`, { s });
  });
}

// ---------- Tenons et poutres percées ----------

function tenonsTechnic() {
  const bac = '#C91A09, #0055BF, #F2CD37, #237841, #F4F4F4, #1B2A34', primaires = '#C91A09, #0055BF, #F2CD37';
  const chaud = '#C91A09, #FE8A18, #F2CD37, #582A12', froid = '#0055BF, #5A93DB, #F4F4F4, #A0A5A9', meca = '#A0A5A9, #1B2A34, #F2CD37';
  const gris = '#A0A5A9, #6C6E68, #1B2A34', rouge = '#C91A09', noir = '#1B2A34', jaune = '#F2CD37', gris1 = '#A0A5A9';
  const poutres = { trous: 5, epaisseur: 0.9, saillie: 0.5 };
  const liste = [
    ['cube_adouci', 'LsnubCube', gris, { ...poutres, axes: rouge }],
    ['cuboctaedre', 'Cuboctahedron', chaud, { tenons: 4 }],
    ['octaedre_poutres', 'Octahedron', rouge, { ...poutres, trous: 3, axes: noir }],
    ['icosaedre', 'Icosahedron', froid, { tenons: 4 }],
    ['icosaedre_tronque', 'TruncatedIcosahedron', bac, { ...poutres, trous: 3, axes: gris1 }],
    ['dodecaedre', 'Dodecahedron', meca, { tenons: 4 }],
    ['icosidodecaedre', 'Icosidodecahedron', froid, { ...poutres, trous: 7, axes: rouge }],
    ['octaedre_plaques', 'Octahedron', primaires, { tenons: 6 }],
    ['dodecaedre_poutres', 'Dodecahedron', jaune, { ...poutres, epaisseur: 0.5, saillie: 1, axes: noir }],
  ];
  liste.forEach(([nom, base, teintes, o], i) => {
    const couleur = teintes.includes(',') ? `spread(${teintes})` : teintes;
    const entete = (titre) => `# ${titre}\nPOLYHEDRA::base = ${base}\nMATERIAL::abs = metalness: 0, roughness: 0.15\n`;
    if (o.tenons) {
      const pas = 1 / o.tenons; // écart des tenons, en arêtes
      const f = (x) => `${r4(x * pas)}e`;
      return ecrire('tenons_technic', i, nom, base, `${entete('Plaques à tenons : une plaque par face, et ses tenons ; sous la surface, les plaques se rejoignent')}
face(*) {
  material(abs)
  color(${couleur})
  extrude(outset: -${f(0.4)}, height: ${f(0.8)}, scale: -${f(0.01)}, baseScale: -${f(0.01)}, bevel: ${f(0.03)})
  engrave(motif: studs, scale: ${r4(5 / o.tenons)}, outset: ${f(0.4)}, depth: ${f(0.2125)})
}`);
    }
    const pas = 1 / (o.trous - 1); // écart des trous, en arêtes
    const f = (x) => `${r4(x * pas)}e`;
    const plat = o.epaisseur / 0.9;
    ecrire('tenons_technic', i, nom, base, `${entete('Poutres percées : une par arête, et un axe à chaque sommet')}
edges {
  material(abs)
  color(${couleur})
  prism(sides: 4, radius: ${f(0.45 * Math.SQRT2)}${plat === 1 ? '' : `, aspect: ${r4(plat)}`}, joint: round)
  # les trous : une gravure qui traverse la poutre
  engrave(motif: circle, mode: through, radius: ${f(0.31)}, count: ${o.trous - 2}, margin: ${r4(pas)})
}

vertices {
  material(abs)
  # une étoile à quatre branches, dont on coupe les pointes : une croix
  extrude(sides: 4, star: 0.15, radius: ${f(1.06)}, height: ${f(o.epaisseur + 2 * o.saillie)}, anchor: center, color: ${o.axes})
  begin(subtract)
  frame(sides: 24, radius: ${f(1.3)}, holeScale: 0.24, thickness: ${f(1.2 * (o.epaisseur + 2 * o.saillie))}, anchor: center, color: ${o.axes})
}`);
  });
}

// ---------- Tout écrire ----------

const demandes = process.argv.slice(2);
const familles = {
  snub_cube: () => metaux('snub_cube', Array(9).fill('LsnubCube'), false),
  archimede_catalan: () => metaux('archimede_catalan', ['DeltoidalIcositetrahedron', 'Icosidodecahedron', 'RhombicTriacontahedron', 'TruncatedIcosahedron', 'Rhombicuboctahedron', 'LpentagonalIcositetrahedron', 'TriakisIcosahedron', 'Cuboctahedron', 'TruncatedCuboctahedron'], false),
  polystyrene: () => metaux('polystyrene', Array(9).fill('LsnubCube'), true),
  meccano, hiver, vannerie, fleurs, tenons_technic: tenonsTechnic,
};
const fManifeste = path.join(ICI, 'outils/manifeste.json');
const ancien = fs.existsSync(fManifeste) ? JSON.parse(fs.readFileSync(fManifeste, 'utf8')) : {};
for (const [nom, f] of Object.entries(familles)) {
  if (demandes.length && !demandes.includes(nom)) continue;
  console.log(nom);
  f();
}
fs.writeFileSync(fManifeste, JSON.stringify({ ...ancien, ...manifeste }));
console.log(`${Object.values(manifeste).flat().length} modèles`);
