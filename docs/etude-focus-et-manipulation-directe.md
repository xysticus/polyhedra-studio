# Étude — Mise en évidence des règles & sous-vue de manipulation directe

> **Objectif** : rendre l'édition visuelle dans Polyhedra Studio plus lisible et plus intuitive lorsqu'on travaille sur une règle de face (`face(n)`), d'arête (`edges(...)`) ou de sommet (`vertices(...)`), sans alourdir la vue 3D ni complexifier excessivement l'architecture.

---

## 1. Constat & besoin

Sur un polyèdre complexe (ex. rhombicosidodécaèdre ou polyèdre de Catalan avec 60+ faces, plusieurs classes d'arêtes et des sommets sculptés), deux difficultés apparaissent vite :

1. **Repérage** : savoir immédiatement *quelles* faces, arêtes ou sommets sont concernés par la règle qu'on édite dans les panneaux latéraux.
2. **Précision & ressenti** : manipuler des sliders numériques (`height`, `scale`, `twist`, `outset`, `arc`, `roll`…) est efficace pour des valeurs exactes, mais peu intuitif pour sentir les proportions — surtout quand la pièce visée est petite ou partiellement masquée dans la vue globale.

Deux voies complémentaires se dégagent, qui peuvent être combinées ou déployées progressivement.

---

## 2. Voie A — Mise en évidence & Focus dans la vue 3D principale

### 2.1 Idée initiale et analyse critique

L'idée de départ : au survol d'une règle dans le concepteur, afficher la partie concernée en faces translucides + fil de fer épais, et passer le reste du polyèdre en fil de fer fin + faces grises translucides.

#### Côté technique & performances : **très léger**, mais un piège WebGL
- **Bon point** : dans `src/polyEngine.js` et `src/viewer.js`, les géométries sont déjà regroupées par matériau/règle. Ajouter un identifiant de règle (`ruleKey`) sur chaque mesh permet de basculer les apparences **sans reconstruire la géométrie** (changement instantané des propriétés `opacity`, `color`, `emissive`, `visible` à 60 fps, ~60–80 lignes de code).
- **Piège WebGL (`linewidth`)** : en WebGL (Chrome/Firefox), l'épaisseur des lignes filaires (`wireframeLinewidth`) est **bloquée à 1 px** par les pilotes OpenGL/ANGLE. Obtenir de vrais *traits épais* nécessiterait de générer des rubans 3D (`LineSegments2`) pour chaque arête, ce qui deviendrait lourd en mémoire/GPU sur des polyèdres denses.
  - **Alternative 0 coût** : laisser la partie ciblée **opaque, vive et légèrement illuminée (`emissive`)** avec le fil de fer normal (1 px), et passer le reste en **fantôme gris translucide** (`opacity: ~0.18`, `depthWrite: false`). Le contraste visuel est meilleur et gratuit en GPU.

#### Côté UX / pratique : deux risques du « tout au survol »
1. **Effet « sapin de Noël »** : traverser les panneaux latéraux pour atteindre un slider déclenche des survols en chaîne → clignotement permanent de la scène 3D.
2. **« Soupe de traits »** : si la partie survolée est *elle aussi* transparente, on voit l'arrière du polyèdre à travers l'avant et on perd la lecture des volumes. De plus, lors du réglage d'une couleur ou d'un biseau, on a besoin du rendu réel.

### 2.2 Formule recommandée pour la Voie A

Un mécanisme en **deux niveaux**, sobre et maîtrisé :

1. **Survol discret sur l'en-tête de la règle uniquement** (`face(5)`, `edges(5,6)`, `vertices(3)`…), avec un léger délai (~120 ms) :
   - La partie ciblée reste **opaque et légèrement surlignée** (+ fil de fer normal) ; le reste passe en gris fantôme translucide.
   - Dès que le curseur descend sur les sliders de la carte, la vue 3D revient au rendu normal.
2. **Bouton `◎` (Focus / Isoler) sur chaque en-tête de règle** :
   - Permet de *verrouiller* volontairement le mode fantôme/focus pendant qu'on ajuste des sliders (très utile pour des arêtes internes ou des cadres imbriqués). Un second clic restaure la vue normale.

**Bilan Voie A** : coût faible, risque faible, gain immédiat pour le repérage.

---

## 3. Voie B — Encart « Sous-vue de conception » & Manipulation directe par poignées (Gizmos)

### 3.1 Niveau B1 — Sous-vue isolée en encart (Picture-in-Picture)

Pendant qu'on édite une règle (ou qu'on manipule un de ses sliders), un **encart flottant** (ex. coin inférieur droit du viewport, redimensionnable ou repliable) affiche **uniquement un élément représentatif** de la règle en cours :

- Pour **`face(n)`** : **une seule face** de ce type, orientée bien droite face à la caméra (normale vers `+Y`, polygone centré à l'origine), avec éventuellement le contour fantôme de ses voisines immédiates pour visualiser les risques de collision.
- Pour **`edges(...)`** : **une seule arête** de ce type, centrée horizontalement, avec les deux faces adjacentes en fantôme translucide (pour juger l'angle dièdre, le `roll`, l'`arc`, l'`extend`).
- Pour **`vertices(...)`** : **un seul sommet** et sa couronne de faces/arêtes adjacentes en fantôme.

**Avantages majeurs de l'isolation :**
- **Lisibilité maximale** : gros plan permanent, jamais masqué par le reste du polyèdre.
- **Vitesse ×50 à ×100** : reconstruire 1 face / 1 arête / 1 sommet prend < 1 ms au lieu de 30–150 ms pour tout le polyèdre → fluidité parfaite pendant le drag.
- **Repère local canonique** : la normale est toujours `+Y` (face/sommet) ou l'axe est toujours `X` (arête). C'est ce qui rend la manipulation par poignées (Niveau B2) **vraiment viable et propre** !

---

### 3.2 Niveau B2 — Manipulation directe par poignées (Gizmos) dans la sous-vue

C'est la véritable valeur ajoutée de la sous-vue : remplacer (quand c'est pertinent) les sliders abstraits par des **poignées visuelles manipulables directement à la souris** sur l'élément isolé, avec **fallback systématique sur les sliders** pour les paramètres discrets ou les valeurs exactes.

#### Cartographie des poignées par opération

| Contexte | Opération | Poignées directes (Gizmos) | Paramètres laissés en sliders (fallback) |
| :--- | :--- | :--- | :--- |
| **Face** | `extrude` | • **Carré/flèche au sommet** (axe vertical) → `height`<br>• **Poignée latérale sur le bord du capuchon** (radial) → `scale`<br>• **Flèche courbe autour du sommet** → `twist`<br>• **Flèche courbe à la base** → `roll`<br>• **Poignée sous la base** (vertical) → `outset` | `steps`, `bevel`, `round`, `roundSize`, couleurs |
| **Face** | `pyramid` | • **Carré/flèche à la pointe** → `height`<br>• **Poignée à la base** (radial) → `baseScale`<br>• **Flèche courbe autour de l'axe** → `twist` / `roll`<br>• **Poignée sous la base** → `outset` | `bevel`, `bevelSteps`, `round`, `roundSize` |
| **Face** | `frame` | • **Poignée verticale** → `thickness`<br>• **Poignée sous la base** → `outset`<br>• **Poignée radiale interne** (bord du trou) → `ratio` / `holeScale`<br>• **Poignée radiale externe** → `scale`<br>• **Flèche courbe** → `twist` | `holeSides`, `round`, `roundSize`, `bevel`, `steps`, `innerColor` |
| **Face** | `hollow` | • **Poignée radiale interne** → `ratio`<br>• **Flèche vers l'intérieur** → `depth`<br>• **Poignée radiale au fond** → `scale` | — |
| **Face** | `inset` | • **Poignée radiale sur le contour** → `ratio` | — |
| **Arête** | `tube` / `prism` | • **Poignée radiale au milieu** → `radius`<br>• **Flèche perpendiculaire (haut)** → `arc`<br>• **Poignées aux extrémités** → `extend`<br>• **Flèche courbe autour de l'arête** → `roll` / `twist`<br>• **Poignée de pincement au milieu** → `midScale` | `sides`, `star`, `aspect`, `round`, `steps`, couleur |
| **Arête** | `beads` / `rings` / `chain` | • **Poignée radiale** → `radius` / `major`<br>• **Flèche d'arc** → `arc`<br>• **Poignées de marge aux bouts** → `margin` | `count`, `spacing`, `minor`, `align`, `altRoll`, `segments` |
| **Sommet** | `sphere` / `extrude` / `pyramid` / `frame` | • **Poignée radiale** → `radius`<br>• **Poignée verticale haute** → `height` / `stretch`<br>• **Poignée verticale basse** → `outset`<br>• **Flèche courbe** → `twist` | `segments`, `ratio`, `round`, `bevel`, couleur |

#### Règles d'ergonomie pour que les gizmos restent agréables (et non brouillons)
1. **Règle des 3 à 5 poignées max** : n'afficher des gizmos que pour **l'opération active / sélectionnée** dans la règle (ex. le bloc `extrude` ou `frame` actuellement focalisé), jamais pour toutes les opérations empilées en même temps.
2. **Affichage de la valeur live** : pendant le drag d'une poignée, afficher un petit tooltip chiffré à côté du curseur (ex. `height: 0.34`, `twist: 30°`) + `Shift` pour aimanter sur des crans propres (ex. pas de `0.05` ou `15°`).
3. **Synchronisation bidirectionnelle** :
   - Drag d'une poignée → met à jour instantanément la sous-vue (< 1 ms), met à jour le slider correspondant et le code Hedra, et met à jour la **vue 3D principale** soit en continu (si le polyèdre est léger, < 15 ms), soit en mode throttlé / au `pointerup` (si le polyèdre est lourd).
   - Double-clic sur une poignée → remet le paramètre à sa valeur par défaut.
4. **Rendu des poignées cohérent avec leur rôle** :
   - **Carré / losange** = translation / échelle linéaire (`height`, `scale`, `outset`, `ratio`, `radius`, `arc`).
   - **Arc avec pointes de flèche** = rotation angulaire (`twist`, `roll`).
   - **Couleur codée par axe** (ex. bleu/cyan vertical, ambre radial, violet rotation, vert débord inférieur) + grossissement au survol.

---

### 3.3 Architecture technique & points de vigilance pour la Voie B

1. **Rendu WebGL sans 2e contexte lourd (`setScissor` vs mini-canvas)** :
   - **Option 1 (recommandée) — Scissor viewport dans le même `WebGLRenderer`** : `viewer.js` rend la scène principale, puis appelle `renderer.setViewport(...)` + `renderer.setScissor(...)` pour rendre la mini-scène de la sous-vue dans un coin du canvas existant (avec sa propre `PerspectiveCamera` et sa propre `Scene` locale). **Avantage** : 0 contexte WebGL supplémentaire, partage des shaders/ressources, performances optimales.
   - **Option 2 — Mini-canvas dédié monté à la demande** : plus simple à déplacer en CSS (ex. ancré à côté du slider ou dans le panneau), acceptable tant qu'il n'y a qu'**un seul** encart à la fois (2 contextes WebGL au total, largement sous la limite navigateur).
2. **Réutilisation exacte de `polyEngine.js` (pas de duplication des maths)** :
   - Extraire une fonction `buildRepresentativeSample(basePoly, program, targetRule)` qui construit un mini-polyèdre réduit (1 face + ses arêtes, ou 1 arête + ses 2 faces voisines, ou 1 sommet + son étoile), orienté dans le repère local canonique (`+Y` = normale), puis le passe dans les **mêmes** fonctions de construction de `polyEngine.js`.
   - Garantie : ce qu'on voit dans la sous-vue correspond **au millimètre près** au résultat final sur le polyèdre complet (y compris les biseaux, vrilles, angles dièdres et collisions entre voisins !).
3. **Interaction souris (Gizmo vs OrbitControls)** :
   - Au `pointerdown` sur la sous-vue : raycast d'abord sur les poignées (avec une zone de capture légèrement plus grande que le visuel pour le confort).
   - Si une poignée est attrapée : désactiver temporairement `OrbitControls` de la sous-vue, projeter le mouvement souris sur l'axe 3D de la poignée (translation linéaire) ou sur le plan de rotation (angle pour `twist`/`roll`), puis réactiver `OrbitControls` au `pointerup`.
   - Si aucune poignée n'est touchée : `OrbitControls` tourne librement autour de l'élément isolé (ex. pour regarder le dessous et attraper la poignée `outset` !).
4. **Limites à accepter dès le départ** :
   - Certains paramètres ne sont **pas** naturels en gizmo (`steps`, `sides`, `holeSides`, `count`, `align`, couleurs, `open()`). Les sliders restent donc présents dans l'éditeur (ou en mini-barre sous la sous-vue) en **fallback permanent**.
   - Les piles de nombreuses opérations sur une même face (`inset` → `extrude` → `hollow` → `pyramid`) imposent de n'afficher les poignées que pour **l'opération actuellement sélectionnée** dans la pile.

---

## 4. Comparaison synthétique

| Critère | Voie A (Focus dans la vue principale) | Voie B1 (Encart sous-vue lecture seule) | Voie B2 (Sous-vue + Poignées / Gizmos) |
| :--- | :--- | :--- | :--- |
| **Effort d'implémentation** | Faible (~1/2 journée) | Moyen (~1 journée) | Conséquent (~2–3 jours pour un ressenti fluide) |
| **Complexité du code** | Très faible | Faible à modérée | Modérée (raycasting, projection d'axes, synchro) |
| **Coût perf / GPU** | Quasi nul | Très faible (1 seul élément) | Très faible (recalcul local < 1 ms) |
| **Aide au repérage global** | ★★★★★ | ★★☆☆☆ | ★★☆☆☆ |
| **Confort de sculpture fine** | ★★☆☆☆ | ★★★★☆ | ★★★★★ (très intuitif, style Blender/Shapr3D) |
| **Risque d'encombrement UI** | Faible (si limité à l'en-tête + bouton `◎`) | Faible (encart masquable) | Moyen (bien limiter à 3–5 poignées par op) |

---

## 5. Feuille de route recommandée (progressive, sans casser l'existant)

Les deux voies ne s'opposent pas : elles se complètent parfaitement en **3 jalons indépendants** :

1. **Jalon 1 — Voie A (Repérage & Focus)** :
   - Taguer chaque mesh avec sa `ruleKey` dans `polyEngine.js` / `viewer.js`.
   - Survol d'en-tête de règle (délai 120 ms) → surlignage + fantôme gris translucide sur le reste.
   - Bouton `◎` sur chaque règle pour verrouiller/déverrouiller le Focus.
2. **Jalon 2 — Voie B1 (Sous-vue isolée en encart)** :
   - Créer `buildRepresentativeSample()` pour isoler 1 face / 1 arête / 1 sommet dans son repère local (avec voisins immédiats en fantôme).
   - Afficher l'encart automatiquement pendant le drag d'un slider (ou épinglable via un bouton), avec orbite libre.
3. **Jalon 3 — Voie B2 (Poignées interactives / Gizmos)** :
   - Commencer par un **prototype ciblé sur 3 opérations phares** : `extrude` (`height`, `scale`, `twist`, `outset`), `pyramid` (`height`, `twist`, `outset`) et `frame` (`thickness`, `ratio`, `outset`).
   - Valider le ressenti souris (raycasting, aimantation `Shift`, tooltip valeur, synchro sliders ↔ vue globale), puis étendre aux arêtes (`prism`, `tube`, `arc`, `extend`) et aux sommets.
