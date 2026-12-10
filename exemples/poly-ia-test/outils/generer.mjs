#!/usr/bin/env node
// Écrit les .hedra et les .svg de exemples/poly-ia-test, d'après les cotes et les scènes de poly-ia-test.
// Les .hedra sont autonomes : ce script n'a fait que convertir les cotes (unité : arête moyenne = 2).
import fs from 'node:fs';
import path from 'node:path';
import * as G from './geometrie.mjs';
import { CrossSection, section, svg, coeur, disque } from './motifs.mjs';
import { seededUnitFloat } from '../../../src/rng.js';

const ICI = path.resolve(import.meta.dirname, '..');
const manifeste = {};
const svgs = new Map();
const r4 = (x) => String(Math.round(x * 1e4) / 1e4);

function motif(nom, texte) { svgs.set(nom, texte); return `svg:${nom}`; }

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

const cage = (p, s, mat, prof) => G.typesDeFaces(p).map((t) =>
  `face(${t.cotes}) {\n  ${mat}\n  frame(thickness: ${r4(prof)}, anchor: in, holeScale: ${r4((t.inscrit - 0.2 * s) / t.inscrit)})\n}`).join('\n\n');

function atomium(p, s, gros, petit, tube) {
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
  tube(radius: ${r4(0.1 * s)}, segments: 16)
}

# Grosse boule ou petite : la seconde, toujours là, reste cachée dans la première.
# La graine a été choisie pour que le tirage alterne autour des carrés.
vertices {
  ${gros[0]}
  sphere(radius: pick(${r4(0.36 * s)}, ${r4(0.05 * s)}), segments: 28, color: ${gros[1]})
  sphere(radius: ${r4(0.27 * s)}, segments: 28, color: ${petit})
}` };
}

function metaux(scene, bases, poly) {
  const blanc = '#F4F4EF';
  const entete = (titre, base, plus = '') =>
    `# ${titre}\nPOLYHEDRA::base = ${base}\nBLENDER::smooth = false\n${poly ? 'MATERIAL::polystyrene = roughness: 0.85, metalness: 0\n' : ''}${plus}`;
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
`) + `\nface(*) {\n  ${poly ? mat() : 'material(pick(mat, doux, lisse, verni))\n  color(spread(cuirs))'}\n  extrude(height: ${r4(0.06 * s)})\n}`;
    } else if (i === 1) {
      const m = mat('inox', '#D4D4D1');
      t = entete('Arêtes en tubes ; une sphère de même rayon remplace les onglets', base, poly ? '' : 'MATERIAL::inox = metalness: 1, roughness: 0.4\n') +
`\nface(*) {\n  hide()\n}\n\nedges {\n  ${m}\n  tube(radius: ${r4(0.2 * s)}, segments: 32)\n}\n\nvertices {\n  ${m}\n  sphere(radius: ${r4(0.2 * s)}, segments: 32)\n}`;
    } else if (i === 2 || i === 4) {
      const prof = (0.9 * 0.2 * s) / Math.sin((G.plis(p).max * Math.PI) / 180);
      t = entete(`Cage : chaque face réduite à un cadre (${i === 2 ? 'or blanc' : 'or jaune'})`, base) + '\n' + cage(p, s, mat(i === 2 ? 'white_gold' : 'yellow_gold', i === 2 ? '#ebe6dc' : '#ffd166'), prof);
    } else if (i === 3) {
      t = entete('Oursin : une pyramide sur chaque face', base, poly ? '' : 'MATERIAL::lisse = roughness: 0.2, metalness: 0\n') + '\n' +
        parFace((f) => `${mat('lisse', '#A8643A')}\n  pyramid(height: ${r4(0.83 * f.premier)})`);
    } else if (i === 5) {
      t = entete('Polyèdre plein en verre dépoli', base) + `\nface(*) {\n  ${mat('frosted', '#F9FCFF')}\n}`;
    } else if (i === 6) {
      t = entete('Oursin creux : chaque face creusée d’une pyramide, marge plate le long des arêtes', base, poly ? '' : 'MATERIAL::lisse = roughness: 0.2, metalness: 0\n') + '\n' +
        parFace((f) => { const k = (f.premier - 0.1 * s) / f.premier; return `${mat('lisse', '#8B5A2B')}\n  inset(${r4(1 - k)})\n  pyramid(height: ${r4(-0.83 * f.premier * k)})`; });
    } else if (i === 7) {
      const a = atomium(p, s, poly ? ['material(polystyrene)', blanc] : ['material(boule)', '#C68E17'], poly ? blanc : '#F2E8D5', 'material(tige)\n  color(#272727)');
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
      const ext = t.inscrit + debord * s, int = t.inscrit - bande * s;
      // arrondi : roundSize est une fraction du demi-côté, on vise l'évidement
      const cot = t.plan.map((a, k) => { const b = t.plan[(k + 1) % t.cotes], z = t.plan.at(k - 1); const x = G.norm(G.sub(z, a)), y = G.norm(G.sub(b, a)); return 1 / Math.tan(Math.acos(G.dot(x, y)) / 2); });
      const tangente = (cot.reduce((a, b) => a + b) / cot.length) * coins * s;
      const taille = Math.min(0.98, tangente / ((t.arete * int) / t.inscrit) / 0.49);
      return `face(${t.cotes}) {\n  color(${couleur})\n  material(peinture)\n  frame(thickness: ${r4(epaisseur * s)}, anchor: center, scale: ${r4(ext / t.inscrit)}, holeScale: ${r4(int / ext)}, round: 3, roundSize: ${r4(taille)})\n}`;
    }).join('\n\n');
    ecrire('meccano', i, nom, base, `# Meccano : plaques évidées qui débordent et se croisent le long des arêtes\nPOLYHEDRA::base = ${base}\nMATERIAL::peinture = metalness: 0, roughness: 0.3\n\n${faces}`);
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
    // Neige sur les arêtes du haut : Hedra n'a pas de sélecteur d'orientation. Sur les petits polyèdres,
    // une graine peut tirer pile les bonnes arêtes ; au-delà de 24, la recherche n'aboutit plus.
    const { tourner } = G.rotationPose(p);
    const vus = new Map();
    p.faces.forEach((f) => f.forEach((a, k) => { const b = f[(k + 1) % f.length]; vus.set([a, b].sort((x, y) => x - y).join('_'), [a, b]); }));
    const haut = [...vus.values()].map(([a, b]) => tourner(G.norm(G.mul(G.add(p.vertices[a], p.vertices[b]), 0.5)))[2] > 0.15);
    const g = neige && haut.length <= 24 ? graineExacte('edge', haut, 3, 'radius', 3e7) : null;
    console.log(`  hiver ${base} : ${haut.length} arêtes, graine ${g}`);
    const couleurs = part > 0.8 ? 'spread(#D6ECF7, #D6ECF7, #D6ECF7, #FFFFFF)' : part < 0.2 ? '#FFFFFF' : 'spread(#FFFFFF, #D6ECF7)';
    const faces = G.typesDeFaces(p).map((t) => {
      const ech = Math.min(1.1, (plein * (t.inscrit - rayon * s)) / t.rayonMotif / 0.92);
      return `face(${t.cotes}) {
  # le flocon prend la matière en cours : mat d'abord, verre ensuite
  material(satin)
  engrave(motif: spread(snowflake_1, snowflake_2, snowflake_3, snowflake_4, snowflake_5, snowflake_6), mode: relief, depth: ${r4(Math.max(0.004, 0.035 * s))}, scale: ${r4(ech)}, rotate: rand(0, 60), color: ${couleurs})
  ${vitres ? `material(vitre)\n  color(${vitre})\n  extrude(height: ${r4(0.02 * s)}, anchor: center)` : 'open()'}
}`;
    }).join('\n\n');
    ecrire('hiver', i, nom, base, `# Hiver : vitres et barreaux de glace, un flocon par face${g ? ', neige sur les arêtes du haut' : ''}
POLYHEDRA::base = ${base}
POLYHEDRA::seed = ${g ?? i + 2}
MATERIAL::vitre = metalness: 0, roughness: 0.03, transmission: 1, ior: 1.31
MATERIAL::glace = metalness: 0, roughness: 0.05, transmission: 1, ior: 1.31
MATERIAL::neige = metalness: 0, roughness: 0.9
LIGHT::key_color = #ffffff

${faces}

edges {
  material(glace)
  tube(radius: ${r4(rayon * s)}, segments: 12, color: ${glace})
${g ? `  # bourrelet de neige, ou fil caché dans la glace : la graine est choisie pour n'enneiger que le haut\n  material(neige)\n  tube(radius: pick(${r4(0.095 * s)}, ${r4(0.02 * s)}), segments: 16, color: #F4F7FA)\n` : ''}}

vertices {
  material(glace)
  sphere(radius: ${r4(rayon * s)}, segments: 12, color: ${glace})
}`);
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
    const p = G.charger(base), s = G.unite(p), pas = (2 * s) / brins, ep = Math.max(0.004, 0.2 * pas);
    ecrire('vannerie', i, nom, base, `# Vannerie : natte de paille, chaîne et trame (motifs standard), arêtes en bambou
POLYHEDRA::base = ${base}
MATERIAL::paille = metalness: 0, roughness: 0.6
MATERIAL::bambou = metalness: 0, roughness: 0.35

face(*) {
  color(#5a4526)
  material(paille)
  engrave(motif: weave_warp, mode: relief, depth: ${r4(ep)}, scale: ${r4(5 / brins)}, color: ${chaine})
  engrave(motif: weave_weft, mode: relief, depth: ${r4(ep)}, scale: ${r4(5 / brins)}, color: ${trame})
}

edges {
  material(bambou)
  tube(radius: ${r4(rb * s)}, segments: 24, extend: ${r4(depasse * s)}, color: ${bambou})
  rings(count: ${noeuds}, margin: ${r4(1 / (noeuds + 1))}, major: ${r4(rb * s * 0.99)}, minor: ${r4(rb * s * 0.16)}, segments: 24, color: ${noeud})
}`, { options: { enterre: true } });
  });
}

// ---------- Fleurs (images 7 et 10) ----------

const eclaircir = (hex) => `#${[1, 3, 5].map((k) => { const v = parseInt(hex.slice(k, k + 2), 16); return Math.round(v + (255 - v) * 0.35).toString(16).padStart(2, '0'); }).join('')}`;

function fleurs() {
  const printemps = { teintes: '#E76C99, #A77BD1, #F08A5D, #5DA9E9, #F4F1EA, #C2327A', coeur: '#F9C450' };
  const vif = { teintes: '#D7263D, #F46036, #F9C80E, #662E9B, #1B98E0, #E4418C', coeur: '#2E1B10' };
  const pastel = { teintes: '#F7C6D9, #C9E4F5, #FFF1B5, #D8C8F0, #C8EBD0, #FFD8BE', coeur: '#D88A33' };
  const vertes = { teintes: '#2FBF9B, #8CBF5A, #35C3D6, #E3A84F, #EEF3F6, #22A884', coeur: '#3F7FE0' };
  const violettes = { teintes: '#E7926C, #C77BD1, #F0D05D, #7A5DE9, #F4F1EA, #D98A5A', coeur: '#B6E03A' };
  const lilas = { teintes: '#C9C0F2, #F2C6E4, #C6E8D2, #F3EDC0, #BFD9F5, #D9B8F0', coeur: '#4A3FD0' };
  const outremer = { teintes: '#2FB7AE, #3F8FD8, #E0A23C, #7C9A3C, #36C2C9', coeur: '#22343C' };
  // [nom, polyèdre, son dual au catalogue, couleurs, réglages]
  const liste = [
    ['printemps', 'LsnubCube', 'RpentagonalIcositetrahedron', printemps],
    ['cuboctaedre', 'Cuboctahedron', 'RhombicDodecahedron', vif],
    ['vrille_lisse', 'LsnubCube', 'RpentagonalIcositetrahedron', pastel, { crans: 8 }],
    ['icosidodecaedre', 'Icosidodecahedron', 'RhombicTriacontahedron', outremer],
    ['snub_dodecaedre', 'LsnubDodecahedron', 'RpentagonalHexecontahedron', violettes],
    ['rhombicuboctaedre', 'Rhombicuboctahedron', 'DeltoidalIcositetrahedron', pastel, { marge: 0.14 }],
    ['tres_vrillee', 'LsnubCube', 'RpentagonalIcositetrahedron', vif, { angles: { 3: 60, 4: 50 } }],
    ['epaisse', 'LsnubCube', 'RpentagonalIcositetrahedron', vertes, { epaisseur: 0.7 }],
    ['rhombicosidodecaedre', 'Rhombicosidodecahedron', 'DeltoidalHexecontahedron', lilas, { base: 0.22 }],
  ];
  const mCoeur = motif('coeur', coeur());
  liste.forEach(([nom, primal, dual, pal, o = {}], i) => {
    const { crans = 6, marge = 0.2, angles = { 4: 35, 3: 45 }, epaisseur = 0.48, base: lb = 0.17 } = o;
    const P = G.charger(primal), D = G.charger(dual);
    const milieu = (q) => { const e = G.aretes(q)[0]; const a = q.vertices[e.a], d = G.norm(G.sub(q.vertices[e.b], a)); return G.len(G.sub(a, G.mul(d, G.dot(a, d)))); };
    const k = milieu(D) / milieu(P); // arêtes des deux solides tangentes à la même sphère
    P.vertices = P.vertices.map((v) => G.mul(v, k));
    const s = G.unite(P);
    const t = G.repere(D, D.faces[0]);
    const sommet = P.vertices.map((v, vi) => [G.dot(G.norm(v), t.n), vi]).sort((a, b) => b[0] - a[0])[0];
    if (sommet[0] < 0.999) console.warn(`  ${nom} : le dual du catalogue n'a pas la même orientation (${sommet[0].toFixed(4)})`);
    const vi = sommet[1];
    const etendue = 1.6, limite = etendue * 0.92 * t.rayonMotif; // les pointes des pétales dépassent la face
    const rc = lb * s * 1.0;
    const couches = Array.from({ length: crans }, () => []);
    for (const f of P.faces.filter((x) => x.includes(vi))) {
      const r = G.repere(P, f), n = f.length, kv = f.indexOf(vi), q = r.plan;
      const angle = (angles[n] ?? 30), depart = angle * 0.25, reste = angle - depart;
      const contour = section([q]);
      const trou = contour.offset(-(marge - lb) * s, 'Miter', 2);
      const coin = q[kv], avant = q.at(kv - 1), apres = q[(kv + 1) % n];
      const loin = (a, b) => [(a[0] + b[0]) * 1.5, (a[1] + b[1]) * 1.5];
      const secteur = section([[[0, 0], loin(avant, coin), [coin[0] * 3, coin[1] * 3], loin(coin, apres)]]);
      for (let c = 0; c < crans; c++) {
        const ro = depart + (reste * (c + 0.5)) / crans, retrait = (0.5 * marge * c) / Math.max(crans - 1, 1);
        const anneau = contour.offset((lb - retrait) * s, 'Round', 2, 24).rotate(ro).subtract(trou);
        const m = anneau.intersect(secteur.rotate(ro));
        const h = ((epaisseur * 0.75 * c) / crans) * s;
        for (const poly of m.toPolygons()) {
          couches[c].push(poly.map(([x, y]) => {
            const d3 = G.sub(G.add(G.add(r.c, G.mul(r.n, h)), G.add(G.mul(r.u, x), G.mul(r.w, y))), t.c);
            return [G.dot(d3, t.u), G.dot(d3, t.w)];
          }));
        }
      }
    }
    const rond = section([disque(limite * 0.998, 72)]), puits = section([disque(rc * 0.75, 40)]);
    const h = ((epaisseur * 0.75) / crans) * s;
    const ops = couches.map((polys, c) => {
      const m = motif(`fleur_${nom}_${c + 1}`, svg([CrossSection.union(polys.map((x) => section([x]))).intersect(rond).subtract(puits)], limite));
      return `  engrave(motif: ${m}, mode: relief, depth: ${r4(Math.max(0.005, h))}, scale: ${etendue}${c ? `, outset: ${r4(c * h)}` : ''}${c % 2 ? ', color: spread(claires)' : ''})`;
    });
    const eCoeur = (x) => r4(Math.max(0.1, x / (0.92 * t.rayonMotif)));
    ecrire('fleurs', i, nom, dual, `# Fleurs : ${primal} vu par son dual, dont chaque face porte la fleur d'un sommet.
# Un motif par cran de la vrille, empilés du polyèdre vers l'extérieur.
POLYHEDRA::base = ${dual}
PALETTE::fleurs = ${pal.teintes}
PALETTE::claires = ${pal.teintes.split(', ').map(eclaircir).join(', ')}
MATERIAL::petale = metalness: 0, roughness: 0.45, clearcoat: 1

face(*) {
  material(petale)
  color(spread(fleurs))
${ops.join('\n')}
  engrave(motif: ${mCoeur}, mode: relief, depth: ${r4(0.28 * s)}, scale: ${eCoeur(rc * 0.95)}, color: ${pal.coeur})
  # la face elle-même disparaît : la boule est ajourée
  open()
}`, { s, pose: primal });
  });
}

// ---------- Briques (image 3) : repli en murs de briques ----------

function briques() {
  const bac = '#C91A09, #0055BF, #F2CD37, #237841, #F4F4F4, #1B2A34', primaires = '#C91A09, #0055BF, #F2CD37';
  const chaud = '#C91A09, #FE8A18, #F2CD37, #582A12', froid = '#0055BF, #5A93DB, #F4F4F4, #A0A5A9', meca = '#A0A5A9, #1B2A34, #F2CD37';
  const liste = [
    ['cube_adouci', 'LsnubCube', bac, 5], ['cuboctaedre', 'Cuboctahedron', chaud, 7], ['dodecaedre_rhombique', 'RhombicDodecahedron', '#C91A09', 6],
    ['icosaedre', 'Icosahedron', froid, 7], ['icosaedre_tronque', 'TruncatedIcosahedron', bac, 4], ['dodecaedre', 'Dodecahedron', meca, 5],
    ['rhombicuboctaedre', 'Rhombicuboctahedron', froid, 5], ['octaedre', 'Octahedron', primaires, 9], ['tetraedre', 'Tetrahedron', '#F2CD37', 9],
  ];
  liste.forEach(([nom, base, teintes, nb], i) => {
    const pas = (2 * G.unite(G.charger(base))) / nb;
    const couleurs = teintes.split(', ');
    // Quatre motifs. Au-delà de quatre teintes, chaque face en montre quatre, et spread() les fait tourner.
    const lignes = ['a', 'b', 'c', 'd'].map((lot, j) => {
      const tourne = [...couleurs.slice(j), ...couleurs.slice(0, j)].join(', ');
      const couleur = couleurs.length > 4 ? `spread(${tourne})` : couleurs[j % couleurs.length];
      return `  engrave(motif: bricks_${lot}, mode: relief, depth: ${r4((0.4 + [0.15, 0.65, 0.4, 0.9][j]) * pas)}, scale: ${r4(5 / nb)}, outset: ${r4(-0.4 * pas)}, color: ${couleur})`;
    });
    ecrire('briques', i, nom, base, `# Murs de briques : repli, car Hedra ne sait pas découper le volume en briques empilées
POLYHEDRA::base = ${base}
MATERIAL::abs = metalness: 0, roughness: 0.15

face(*) {
  color(#2a2a2a)
  material(abs)
${lignes.join('\n')}
}`);
  });
}

// ---------- Tout écrire ----------

const demandes = process.argv.slice(2);
const familles = {
  snub_cube: () => metaux('snub_cube', Array(9).fill('LsnubCube'), false),
  archimede_catalan: () => metaux('archimede_catalan', ['DeltoidalIcositetrahedron', 'Icosidodecahedron', 'RhombicTriacontahedron', 'TruncatedIcosahedron', 'Rhombicuboctahedron', 'LpentagonalIcositetrahedron', 'TriakisIcosahedron', 'Cuboctahedron', 'TruncatedCuboctahedron'], false),
  polystyrene: () => metaux('polystyrene', Array(9).fill('LsnubCube'), true),
  meccano, hiver, vannerie, fleurs, briques,
};
const fManifeste = path.join(ICI, 'outils/manifeste.json');
const ancien = fs.existsSync(fManifeste) ? JSON.parse(fs.readFileSync(fManifeste, 'utf8')) : {};
for (const [nom, f] of Object.entries(familles)) {
  if (demandes.length && !demandes.includes(nom)) continue;
  console.log(nom);
  f();
}
fs.writeFileSync(fManifeste, JSON.stringify({ ...ancien, ...manifeste }));
fs.mkdirSync(path.join(ICI, 'svg'), { recursive: true });
for (const [nom, texte] of svgs) fs.writeFileSync(path.join(ICI, 'svg', `${nom}.svg`), texte);
console.log(`${Object.values(manifeste).flat().length} modèles, ${svgs.size} motifs`);
