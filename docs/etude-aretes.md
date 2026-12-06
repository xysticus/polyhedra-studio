# Étude : Sculpter les arêtes (sections, twist, profils et arcs)

> **Objectif** : Dépasser le simple cylindre rond (`tube`) sur les arêtes pour transformer chaque arête d'un polyèdre en véritable élément architectural ou joaillier : prismes polygonaux, barreaux torsadés, sections étoiles/cannelées, fuseaux ou arches courbes.

---

## 1. Ce qui existe aujourd'hui

Actuellement, une règle `edges { tube(radius, segments, color) }` génère un **cylindre droit uniforme** entre les sommets `A` et `B` de chaque arête :
- Dans `viewer.js` : un `THREE.CylinderGeometry`.
- Dans `manifoldBuilder.js` : un `Manifold.cylinder` aligné sur le vecteur `AB`.

C'est rapide et étanche, mais géométriquement limité : pas de twist, pas de profil de section non-circulaire maîtrisé, pas de variation d'épaisseur le long de l'arête, et pas d'orientation cohérente par rapport aux faces adjacentes.

---

## 2. Les 4 axes d'enrichissement des arêtes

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

---

## 3. Intégration moteur & Manifold-3D

**Excellente nouvelle** : un barreau à `steps` anneaux fermé aux deux bouts (`cap` sur `A` et `B`) est un **solide fermé 100 % étanche** (exactement la même mécanique que `buildThickPiercedFace`, mais encore plus simple puisqu'il n'y a pas de trou intérieur !).

- **Dans `polyEngine.js`** : une fonction unique `buildEdgeSolid(a, b, opts)` génère `{ vertices, faces }` pour chaque arête.
- **Dans `viewer.js`** : on regroupe toutes les arêtes dans une seule `BufferGeometry` (1 seul *draw call* GPU au lieu de 90 `CylinderGeometry` séparés → encore plus fluide !).
- **Dans `manifoldBuilder.js`** : chaque arête fermée est convertie en `Manifold(mMesh)` puis fusionnée par `Manifold.union(parts)` avec le corps et les sphères de sommets.
  - *Astuce étanchéité* : prolonger chaque extrémité d'un minuscule `epsilon` (ex. `+0.5 * radius` si pas de sphère, ou `extend`) garantit un recouvrement franc aux sommets sans arête tangente non-manifold.

---

## 4. Proposition de syntaxe DSL

Totalement rétrocompatible avec `tube(...)` existant :

```txt
edges {
  # Exemple 1 : barreaux carrés torsadés en sablier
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
```

---

## 5. Complexité & risques

- **Effort d'implémentation** : **Faible** (~120 lignes dans `polyEngine.js` + 20 lignes dans `dsl.js` / `manifoldBuilder.js` / `viewer.js`).
- **Risques** :
  - Si `arc` ou `twist` est très fort avec `steps` trop petit → facettes visibles (facile à éviter avec `steps` auto-adapté au `twist` et à `arc`).
  - Sur un gros polyèdre (180 arêtes × 16 steps × 12 côtés ≈ 70 000 triangles), l'aperçu Three.js reste à 60 FPS ; seul l'export STL Manifold prendra 1–3 secondes au lieu de 0,3 s.
