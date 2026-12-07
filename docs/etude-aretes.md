# Étude : Sculpter les arêtes (sections, twist, profils, perles/tores et types d'arêtes)

> **Objectif** : Dépasser le simple cylindre rond (`tube`) uniforme sur toutes les arêtes pour transformer chaque type d'arête d'un polyèdre en véritable élément architectural ou joaillier : prismes polygonaux, barreaux torsadés, sections étoiles/cannelées, fuseaux ou arches courbes, **enfilades de perles ou de tores/maillons**, le tout **différenciable selon le type d'arête**.

---

## 1. Ce qui existe aujourd'hui

Actuellement, une règle `edges { tube(radius, segments, color) }` génère un **cylindre droit uniforme** entre les sommets `A` et `B` de chaque arête :
- Dans `viewer.js` : un `THREE.CylinderGeometry`.
- Dans `manifoldBuilder.js` : un `Manifold.cylinder` aligné sur le vecteur `AB`.

C'est rapide et étanche, mais géométriquement limité : pas de twist, pas de profil de section non-circulaire maîtrisé, pas de variation d'épaisseur le long de l'arête, pas d'orientation cohérente par rapport aux faces adjacentes, pas de motifs répétés (perles/tores), et **une seule règle globale `edges`** pour toutes les arêtes sans distinction de type.

---

## 2. Les 6 axes d'enrichissement des arêtes

### A. Section transversale au choix (`section` / `sides`)
Au lieu d'un cercle fixe, on génère un contour 2D fermé $P_0, \dots, P_{m-1}$ dans le plan perpendiculaire à l'arête :
- **Prisme régulier** (`sides: 3` triangle, `4` carré, `5` pentagone, `6` hexagone…).
- **Section aplatie / ruban** (`aspect: 0.4` → ellipse ou rectangle plat qui suit la tangente du polyèdre).
- **Section étoilée / cannelée** (`star: 0.6` ou `flutes: 8` → rayon alterné entre `r` et `r * star`, parfait pour des colonnettes sculptées ou des câbles torsadés).
- **Coins arrondis** (`round: 2` → même subdivision de Chaikin que sur `frame`, pour des sections triangulaires ou carrées douces).

### B. Orientation canonique par rapport au polyèdre (point clé !)
Avec un cylindre rond, la rotation autour de l'axe `AB` est invisible. Dès qu'on passe à un **prisme carré, triangulaire ou aplati**, l'orientation autour de `AB` devient cruciale :
- **Mauvaise approche** : un repère arbitraire (`up = [0,1,0]`) → les faces des prismes tournent dans tous les sens de façon asymétrique.
- **Bonne approche** : utiliser la **normale radiale** au milieu de l'arête $M = \frac{A+B}{2}$ (ou la moyenne des normales des deux faces adjacentes) comme axe `U` du repère local `(U, W, T)` où $T = \widehat{AB}$ !
  - Ainsi, un ruban plat (`aspect: 0.3`) ou un prisme triangulaire est **parfaitement symétrique sur tout le polyèdre**, avec un angle de départ optionnel (`roll: 45`).

### C. Vrille hélicoïdale (`twist` + `steps`)
En empilant `steps + 1` sections le long de l'arête ($t \in [0, 1]$), on fait tourner chaque section de $\theta(t) = \text{twist} \cdot t$ autour de l'axe `AB` :
- Un prisme carré vrillé de `180°` ou `360°` devient un **barreau torsadé** (façon fer forgé ou colonne salomonique).
- Une section étoilée à 3 ou 4 branches vrillée de `360°` ressemble à une **corde / torsade**.
- **Symétrie** : on peut choisir un twist absolu (`twist: 180`, toujours dans le même sens) ou miroir.

### D. Profil longitudinal (`pinch` / `bulge` et `arc`)
Toujours grâce aux `steps + 1` anneaux le long de l'arête, on peut moduler :
- **Le rayon le long de l'arête** :
  - `midScale: 0.5` → **sablier / taille de guêpe** au milieu de l'arête (très élégant avec des sphères aux sommets).
  - `midScale: 1.5` → **fuseau / renflement** au centre.
  - Courbe douce $s(t) = 1 + (\text{midScale} - 1) \cdot \sin(\pi t)$.
- **La courbure (`arc`)** :
  - Déplacer le centre de chaque anneau le long de la normale radiale $U$ de $\text{arc} \cdot \sin(\pi t)$ :
  - `arc > 0` → arêtes bombées en **arches / coupoles** vers l'extérieur (polyèdre sphérisé ou cage organique).
  - `arc < 0` → arêtes **creusées vers l'intérieur** (effet toile tendue / hyperboloïde).
- **Dépassement (`extend`)** : prolonger légèrement chaque barreau au-delà de `A` et `B` pour qu'il s'emboîte bien dans les sommets ou dépasse en pointes !

### E. Répétitions discrètes le long de l'arête : perles (`beads`) et tores (`rings` / `chain`)
En plus des barreaux continus (`prism`), on peut distribuer $N$ éléments discrets le long de la courbe de l'arête (droite ou courbée avec `arc`), en tirant directement parti du repère canonique `(U, W, T)` :

- **Enfilade de perles (`beads`)** :
  - Place `count` perles (sphères ou ellipsoïdes allongés avec `stretch` le long de `T`) aux positions $t_i \in [\text{margin}, 1 - \text{margin}]$.
  - **Modulation de taille** : `midScale` (ex. `midScale: 1.6` → grosse perle centrale et petites perles vers les sommets, façon chapelet / collier ; `midScale: 0.6` → effet inverse).
  - **Cohérence d'impression 3D** :
    - soit les perles se **chevauchent légèrement** (`overlap` ou rayon calculé pour garantir un contact franc dans Manifold-3D),
    - soit on autorise **plusieurs opérations dans un même bloc `edges`** (ex. un `tube` fin + `beads` par-dessus) pour enfiler les perles sur un fil central !
- **Enfilade de tores / collerettes / chaîne (`rings` / `chain`)** :
  - Chaque élément est un tore fermé défini par son rayon majeur `major` (ou `radius`), son rayon de tube `minor` (épaisseur de l'anneau) et son orientation dans le repère `(U, W, T)` :
    - **Mode collerettes (`align: radial` / `axis: tangent`)** : tores perpendiculaires à l'arête `AB` (comme des rondelles ou ailettes empilées le long d'un tube).
    - **Mode chaîne (`align: chain` ou `altRoll: 90`)** : tores contenus dans un plan passant par `AB`, alternant de `0°` et `90°` (autour de `T`) d'un maillon au suivant.
    - **Mode ruban d'anneaux (`align: flat` / `roll`)** : tous les tores couchés dans le plan tangent du polyèdre (`W, T`), ou inclinés d'un angle progressif (`twist`).
  - Comme pour `beads`, les tores peuvent soit se **souder** (chevauchement / combinaison avec un `tube`), soit s'entrelacer avec un jeu (`clearance`) si l'on vise une chaîne articulée (*print-in-place*).

### F. Sélection des arêtes par type (`edges(...)`)
Sur les polyèdres semi-réguliers (archimédiens, catalans, snub, prismes…), toutes les arêtes ne jouent pas le même rôle. Tout comme `face(5)` / `face(6)` distingue les faces, on passe d'une règle unique `edgeRule` à une **liste ordonnée `edgeRules`** avec sélecteurs :

1. **Par paire de faces adjacentes (le plus intuitif et prioritaire)** :
   - Chaque arête du maillage de base connaît les deux faces qui la bordent, caractérisées par leur nombre de côtés $(n_1, n_2)$ trié ($n_1 \le n_2$).
   - Exemples :
     - Sur un **icosaèdre tronqué** : `edges(5, 6)` (arêtes entre pentagone et hexagone) vs `edges(6, 6)` (arêtes entre deux hexagones).
     - Sur un **rhombicosidodécaèdre** : `edges(3, 4)` vs `edges(4, 5)`.
     - Wildcard sur un côté : `edges(5, *)` (toute arête touchant un pentagone), ou `edges(*)` / `edges` (règle par défaut).
   - **Symétrie de l'ordre** : `edges(5, 6)` et `edges(6, 5)` désignent la même classe d'arêtes.
2. **Par classe de longueur ou d'angle dièdre (complément pour Catalans / duals / Johnson)** :
   - Sur certains polyèdres (ex. duals d'archimédiens, polyèdres à faces identiques mais arêtes inégales), deux arêtes peuvent border les mêmes types de faces $(n_1, n_2)$ tout en ayant des longueurs ou des angles dièdres différents.
   - On peut regrouper automatiquement les longueurs uniques (avec une tolérance `1e-3`) en classes triées `len: 1` (la plus courte), `len: 2`, etc., ou par angle dièdre : ex. `edges(len: 1)` ou `edges(4, 4, len: 2)`.
   - L'inspecteur / bandeau d'info du polyèdre peut afficher les types d'arêtes disponibles (ex. `Arêtes : 60×(5,6) · 30×(6,6)`), exactement comme pour les faces !
3. **Composition multi-opérations dans un bloc `edges(...)`** :
   - Un bloc `edges(...)` peut contenir **plusieurs opérations cumulatives** (ex. un `tube` fin + `beads` ou `rings` par-dessus), et `edges(5, 6) { none() }` ou `open()` permet de ne rien générer sur un type d'arête donné.

---

## 3. Intégration moteur & Manifold-3D

**Excellente nouvelle** : un barreau à `steps` anneaux fermé aux deux bouts (`cap` sur `A` et `B`) est un **solide fermé 100 % étanche** (exactement la même mécanique que `buildThickPiercedFace`, mais encore plus simple puisqu'il n'y a pas de trou intérieur !).

- **Dans `polyEngine.js`** :
  - `extractBaseEdges(poly)` enrichit chaque arête avec ses métadonnées topologiques : `faceSides: [minN, maxN]`, `lengthClass`, `dihedral`, `normal` (moyenne des normales des deux faces adjacentes) — ce qui sert à la fois au **filtrage par type** et au **repère canonique `(U, W, T)`**.
  - Des générateurs dédiés produisent `{ vertices, faces }` fermés et étanches pour chaque opération d'arête :
    - `buildEdgeSolid(a, b, normal, opts)` pour `prism` / `tube`,
    - `buildEdgeBeads(a, b, normal, opts)` pour les perles (`beads`, sphères/ellipsoïdes géodésiques ou UV),
    - `buildEdgeRings(a, b, normal, opts)` pour les tores (`rings` / `chain`, tore fermé paramétrique `major × minor`).
- **Dans `viewer.js`** : on regroupe toutes les arêtes (par couleur / matériau) dans une seule `BufferGeometry` (quelques *draw calls* GPU au lieu de centaines de meshes séparés → aperçu fluide à 60 FPS).
- **Dans `manifoldBuilder.js`** : chaque solide fermé (barreau, perle ou tore) est converti en `Manifold(mMesh)` puis fusionné par `Manifold.union(parts)` avec le corps et les sphères de sommets.
  - *Astuce étanchéité* :
    - Pour `prism` : prolonger chaque extrémité d'un minuscule `epsilon` (ex. `+0.5 * radius` si pas de sphère, ou `extend`) garantit un recouvrement franc aux sommets sans arête tangente non-manifold.
    - Pour `beads` / `rings` : éviter les contacts purement tangents (un seul point de contact entre deux sphères/tores) en prévoyant soit un léger chevauchement (`overlap > 0`), soit un espace franc (`gap > 0`) si elles sont portées par un `tube` central.

---

## 4. Proposition de syntaxe DSL

Totalement rétrocompatible avec `tube(...)` existant :

```txt
edges {
  # Exemple 1 : barreaux carrés torsadés en sablier (toutes les arêtes)
  prism(sides: 4, radius: 0.032, twist: 180, steps: 14, midScale: 0.6, color: #f59e0b)
}

edges {
  # Exemple 2 : arches cannelées courbées vers l'extérieur
  prism(sides: 6, star: 0.65, radius: 0.03, arc: 0.08, twist: 90, steps: 16, color: #38bdf8)
}

edges {
  # Exemple 3 : rubans plats torsadés (section ovale)
  prism(sides: 12, aspect: 0.35, radius: 0.04, twist: 180, steps: 16, color: #f472b6)
}

# Exemple 4 : différenciation par type d'arête + perles & tores (Icosaèdre tronqué)
edges(5, 6) {
  # Fil fin + enfilade de 5 perles plus grosses au centre
  tube(radius: 0.012, segments: 8, color: #94a3b8)
  beads(count: 5, radius: 0.026, midScale: 1.45, stretch: 1.15, segments: 12, color: #fbbf24)
}

edges(6, 6) {
  # Chaînette de tores alternés à 0° / 90° le long des arêtes hexagone-hexagone
  rings(count: 6, major: 0.032, minor: 0.010, align: chain, arc: 0.04, segments: 12, color: #38bdf8)
}
```

---

## 5. Complexité & risques

- **Effort d'implémentation** : **Faible à modéré** :
  - **Lot 1 (socle + barreaux)** : enrichissement de `extractBaseEdges` (types `(n1, n2)` + normale moyenne), filtrage `edges(n1, n2)` dans `dsl.js` (~60 lignes) + `prism` dans `polyEngine.js` (~120 lignes).
  - **Lot 2 (répétitions discrètes)** : `beads` + `rings` / `chain` (~120 lignes dans `polyEngine.js`, réutilisant le même repère `(U, W, T)` et la même courbe `arc`).
- **Risques** :
  - Si `arc` ou `twist` est très fort avec `steps` trop petit → facettes visibles (facile à éviter avec `steps` auto-adapté au `twist` et à `arc`).
  - **Budget triangles & Manifold-3D** : une enfilade de `6` tores × `90` arêtes = `540` tores ! Avec `12 × 10` segments par tore, cela fait ~130 000 triangles : l'aperçu Three.js reste fluide en `BufferGeometry` fusionnée, mais l'union booléenne Manifold-3D peut prendre plusieurs secondes.
    - *Mitigations* : valeurs par défaut raisonnables (`segments: 10–12`), `Manifold.union(parts)` en batch (arbre binaire plutôt qu'union séquentielle), et alerte douce si le nombre total de primitives dépasse un seuil.
  - **Contacts tangents** sur `beads` / `rings` : documenter et appliquer par défaut un léger `overlap` (ou un `tube` support) pour garantir des exports STL solides et sans défaut de maillage.
