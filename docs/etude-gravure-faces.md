# Étude : Graver le plat des faces avec des motifs (SVG, cartes de gris, procédural)

> **Objectif** : Permettre de graver en creux (ou de sculpter en bas-relief) des motifs sur le dessus plat des faces d'un polyèdre — que ce soit sur une face pleine, au bout d'un `extrude`, ou sur la couronne d'un `frame` — avec export propre vers **Blender** et **impression 3D**.

---

## 1. Les 3 approches techniques possibles

### Approche A — Motifs vectoriels **SVG** + `Manifold.CrossSection` *(gravure nette / joaillerie)*

**Principe** :
1. On charge un motif SVG (fichier importé, bibliothèque intégrée de rosaces/entrelacs, ou chemin vectoriel).
2. On échantillonne les `<path>` SVG en polygones 2D (polylignes fermées, avec gestion des trous).
3. On utilise **`Manifold.CrossSection`** (fourni nativement par `manifold-3d` !) pour :
   - **découper (`intersect`)** le motif proprement à l'intérieur du contour de la face (avec une marge de sécurité `margin`),
   - **extruder (`extrude(depth)`)** le motif en solide 3D,
   - l'orienter dans le repère `(U, W, N)` de chaque face,
   - puis le **soustraire (`difference`)** pour graver en creux, ou l'**additionner (`union`)** pour un relief !

| Forces | Limites |
| :--- | :--- |
| **Précision chirurgicale** : bords nets, verticaux ou biseautés, parfait pour l'impression 3D (résine et FDM) et la découpe. | Profondeur **uniforme** (2,5D : gravure binaire creux/plein), pas de pentes douces organiques (sauf empilement de 2–3 niveaux de calques SVG). |
| **Nombre de triangles très raisonnable** (quelques centaines par face). | La soustraction booléenne sur 30–60 faces passe par Manifold WASM : peut prendre 0,5 à 3 secondes (donc plutôt en aperçu différé ou sur clic, pas à chaque milliseconde de slider). |
| `Manifold.CrossSection` gère déjà les **trous imbriqués, auto-intersections et opérations booléennes 2D** sans aucun bug ! | |

---

### Approche B — **Carte de niveaux de gris (*Heightmap / Displacement*)** *(bas-relief organique)*

**Principe** :
1. Une image en niveaux de gris (PNG importé, dégradé, bruit, ou `<canvas>` 2D généré en JS) code l'altitude :
   - Noir (`0`) = gravé au plus profond (`-depth`)
   - Gris (`128`) = mi-hauteur
   - Blanc (`255`) = surface d'origine (`0`) ou relief (`+height`)
2. On **subdivise finement** la face en une grille triangulaire dense (ex. grille polaire adaptée au $n$-gone ou grille cartésienne découpée dans le polygone).
3. Chaque sommet intérieur de la face est déplacé le long de la normale `N` selon la valeur du pixel correspondant (`z = (lum - 1) * depth`), tout en **verrouillant les bords du polygone** (`z = 0` sur le contour) pour garantir que la face reste parfaitement soudée au reste du polyèdre !

| Forces | Limites |
| :--- | :--- |
| Permet de vrais **bas-reliefs doux** : courbes, pétales gravés, ombrages, textures organiques, photos, fractales, motifs CFDG rendus sur canvas ! | **Explosion du nombre de triangles** : une grille 64×64 par face sur un icosaèdre tronqué (32 faces) = ~260 000 triangles ; en 128×128 = ~1 000 000 triangles. |
| **Génération directe de maillage** (pas de booléen CSG lourd) si les bords restent collés au contour de la face. | **Effet d'escalier / crénelage** sur les bords nets d'un dessin si la résolution de grille n'est pas très élevée. |
| **Astuce temps réel géniale** : pendant l'édition dans Three.js, on peut afficher la carte de gris en **Bump Map / Normal Map sur GPU** (instantané, 60 FPS, 0 triangle ajouté !), et ne lancer la vraie subdivision 3D qu'à l'export STL/GLB ou sur bouton « Appliquer gravure 3D ». | |

---

### Approche C — **Motifs procéduraux natifs** *(le meilleur pont entre A et B)*

En JS, on peut proposer une petite bibliothèque de générateurs paramétriques **adaptés automatiquement au nombre de côtés $n$ de la face** :
- **Rosace d'ordre $n$** (fleur à $n$ pétales gravée dans un $n$-gone),
- **Polygones concentriques / spirales** (écho de la face elle-même),
- **Soleil / rayons**, **entrelacs celtiques / islamiques**, **onde / vagues**,
- **Passerelle possible avec `cfdg-blocs`** : exporter un motif SVG ou PNG depuis `cfdg-blocs` et le graver directement sur les faces d'un polyèdre !

---

## 2. Points géométriques importants

1. **Repère local et symétrie d'ordre $n$** :
   - Chaque face possède son centre `C`, sa normale `N` et un axe `U` pointant vers son premier sommet (ou le milieu d'une arête).
   - Un motif symétrique d'ordre $n$ (ou un cercle/rosace) s'alignera parfaitement avec la symétrie du polyèdre.
   - Sur un polyèdre à plusieurs types de faces (ex. pentagones + hexagones), on peut associer **un motif différent par `face(N)`** (ex. rosace à 5 branches sur `face(5)`, étoile à 6 branches sur `face(6)`).
2. **Adaptation à la taille de la face** :
   - Le motif est normalisé dans le cercle inscrit (*inradius*) de la face, avec un paramètre `scale` et `rotate` (`angle`).
3. **Gravure sur un `frame` vs sur une face pleine** :
   - Avec l'approche A (SVG + Manifold), on peut graver **n'importe où**, même sur le dessus d'un `frame` (la couronne autour du trou) grâce au booléen `difference` !
   - Avec l'approche B (Heightmap), la gravure est naturelle sur une face pleine (ou sur le fond d'un `hollow`, ou le capuchon d'un `extrude`).

---

## 3. Proposition de syntaxe DSL

```txt
face(5) {
  color(#f59e0b)
  extrude(height: 0.12)
  # Gravure vectorielle (SVG importé ou motif intégré)
  engrave(svg: "rosace5", depth: 0.025, scale: 0.75, rotate: 18)
}

face(6) {
  color(#38bdf8)
  # Ou gravure par carte de niveaux de gris (bas-relief)
  displace(map: "vague.png", depth: 0.04, resolution: 64, mode: "carve")
}
```

---

## 4. Synthèse : SVG vs Carte de gris

| Critère | SVG (`CrossSection` Manifold) | Carte de gris (Heightmap) |
| :--- | :---: | :---: |
| **Précision des contours nets** | ⭐⭐⭐⭐⭐ | ⭐⭐ |
| **Bas-reliefs doux / dégradés** | ⭐ | ⭐⭐⭐⭐⭐ |
| **Poids du maillage (triangles)** | ⭐⭐⭐⭐⭐ (léger) | ⭐⭐ (lourd) |
| **Aperçu temps réel** | ⭐⭐⭐ (quelques 100 ms) | ⭐⭐⭐⭐⭐ (en *bump map* GPU) |
| **Impression 3D propre** | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ (si haute résolution) |
| **Complexité d'implémentation** | ⭐⭐⭐⭐ (Manifold fait le dur) | ⭐⭐⭐ (triangulation de face + UV) |

**Conclusion** : Les deux approches sont **complémentaires**. Commencer par **SVG / motifs vectoriels via `Manifold.CrossSection`** donne un résultat immédiatement net, léger et 100 % imprimable ; ajouter ensuite la **carte de gris** (avec aperçu instantané en *bump map* GPU + maillage haute résolution à l'export) ouvre la porte aux vrais bas-reliefs organiques.
