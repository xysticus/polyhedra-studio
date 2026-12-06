# Étude : Édition graphique pour Polyhedra Studio

> **Question** : Peut-on tout piloter graphiquement dans Polyhedra Studio, et quel paradigme choisir entre une **interface classique (sliders / pile)**, des **blocs à la Scratch** ou un **graphe nodal à la Blender Geometry Nodes** ?

---

## 1. Nature réelle du modèle actuel

Aujourd'hui, un script Polyhedra Studio décrit un **pipeline déclaratif à 3 niveaux** :

1. **Base** : choix du polyèdre McCooey + options globales (`dual`, `smooth`, `hide_body`).
2. **Règles par type de face** (`face(3)`, `face(4)`, `face(5)`, `face(*)`…) : chacune est une **chaîne linéaire d'opérations** (`color`, `inset`, `extrude`, `hollow`, `frame`, `pyramid`, `open`) avec **beaucoup de paramètres numériques continus** (`thickness`, `outset`, `backScale`, `scale`, `holeScale`, `round`, `bevel`, `bevelSteps`, `twist`, `steps`, `holeSides`, `holeTwist`).
3. **Décorations structurelles** : `edges { tube(...) }` et `vertices { sphere(...) }`.

Cette structure a une conséquence clé : **80 % du travail artistique consiste à faire varier finement des curseurs continus en regardant le rendu 3D à 60 FPS** (ex. ajuster `bevel`, `twist`, `scale` et `thickness` ensemble jusqu'à ce que les pétales se touchent joliment).

---

## 2. Comparaison des 3 paradigmes

### Option A — Interface « Pile de modificateurs » (façon *Blender Modifiers Stack*)

**Principe** :
- Panneau gauche structuré en sections générées automatiquement à partir du polyèdre actif :
  - **Base** : sélecteur de polyèdre, cases `Dual`, `Lissage (smooth)`.
  - **Un bloc par type de face présent** (ex. pour le Cuboctaèdre : `Triangles (8)` et `Carrés (6)`, avec un interrupteur *Afficher / Masquer* qui correspond à la présence ou non de `face(N)`).
  - Dans chaque type de face : une **pile réordonnable** d'opérations (`+ Frame`, `+ Extrude`, `+ Hollow`, `+ Inset`, `+ Pyramid`, `+ Open`), chaque carte exposant ses **sliders** et **sélecteurs de couleur** en direct.
  - **Arêtes** (switch + sliders `radius`, `segments`, couleur) et **Sommets** (switch + sliders `radius`, `segments`, couleur).
- Un onglet ou tiroir **Code DSL** reste disponible à tout moment et se synchronise **en bidirectionnel** avec l'interface.

| Points forts | Limites |
| :--- | :--- |
| Prise en main immédiate, zéro friction. | Reste **linéaire** : une pile par type de face, pas de branchements arbitraires. |
| **Idéal pour le réglage artistique temps réel** : glisser `twist` ou `bevel` et voir le modèle évoluer à 60 FPS. | Ne permet pas facilement de partager une variable/formule entre deux faces (ex. `bevel = thickness * 0.4`). |
| **100 % compatible smartphone** (sliders tactiles, cartes empilées). | Peu adapté si plus tard on veut composer plusieurs polyèdres ou faire des booléens CSG libres entre branches. |
| **Synchronisation bidirectionnelle exacte** avec le DSL texte actuel (même AST). | |
| Coût d'implémentation faible (~300–500 lignes JS pur, zéro dépendance). | |

---

### Option B — Programmation par blocs à la Scratch (type *Blockly*)

**Principe** :
- Blocs emboîtables verticalement (`Sur face(5)` contenant `Couleur`, `Frame`, `Extrude`…).
- Implémentable via **Google Blockly** ou un moteur de blocs maison.

| Points forts | Limites |
| :--- | :--- |
| Zéro erreur de syntaxe, familier pour les utilisateurs de Scratch / `cfdg-blocs`. | **Très mal adapté aux opérations à 8–10 paramètres** : un bloc `frame(...)` avec tous ses champs devient gigantesque en largeur ou illisible. |
| Permet d'ajouter facilement des `si / sinon`, `répéter`, variables et maths. | **Mauvaise ergonomie pour les sliders continus** : ajuster `bevel` ou `twist` en live dans Blockly est laborieux. |
| | Encombrant et pénible sur smartphone. |
| | Dépendance lourde (Blockly) pour un modèle qui n'est pas vraiment impératif. |

---

### Option C — Programmation nodale à la *Blender Geometry Nodes*

**Principe** :
- Un canevas 2D infini où l'on relie des boîtes par des câbles :
  - `Polyèdre (Cuboctaèdre)` → `Sélection faces (3 côtés)` → `Frame (twist, bevel, round)` → `Union` → `Sortie 3D`
  - Un nœud `Valeur / Slider` peut alimenter plusieurs nœuds à la fois (ex. même `thickness` et même `twist` pour les triangles et les carrés, ou `twist` inversé `-twist`).
  - Possibilité d'ajouter des nœuds `Dual`, `Transformation (rotation/échelle)`, `Booléen Manifold (Union / Différence / Intersection)` entre **plusieurs polyèdres**, ou un nœud `Formule mathématique`.
- Bibliothèques JS possibles : **LiteGraph.js** (léger, utilisé par ComfyUI), **Rete.js**, **BaklavaJS**, ou un **graphe SVG/Canvas maison** (~500 lignes, 100 % maîtrisé).

| Points forts | Limites |
| :--- | :--- |
| **Puissance créative maximale** : composés de polyèdres, booléens libres, symétries, paramètres partagés, formules. | Courbe d'apprentissage plus élevée (câblage, types de ports : *Mesh*, *Selection*, *Number*, *Color*). |
| **Aperçu intermédiaire** possible sur n'importe quel nœud (comme le *Viewer Node* de Blender). | Demande un **grand écran PC** : très difficile à utiliser confortablement sur smartphone. |
| Visualisation très claire des flux parallèles (corps + arêtes + sommets + 2e polyèdre). | **Synchronisation avec le DSL texte délicate** : un graphe stocke des positions `(x, y)` de nœuds et des branchements non-linéaires (format natif = JSON, pas texte DSL). |
| | Coût d'implémentation moyen à élevé (pan/zoom, sélection multiple, câbles, validation de types, undo/redo). |

---

## 3. Tableau comparatif synthétique

| Critère | A. Interface Pile + Sliders | B. Blocs Scratch / Blockly | C. Graphe Nodal (Geometry Nodes) |
| :--- | :---: | :---: | :---: |
| **Réglage artistique en direct (60 FPS)** | ⭐⭐⭐⭐⭐ | ⭐⭐ | ⭐⭐⭐⭐ |
| **Clarté pour 8–10 paramètres (`frame`)** | ⭐⭐⭐⭐⭐ | ⭐ | ⭐⭐⭐⭐ |
| **Puissance (compositions, booléens, formules)** | ⭐⭐ | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ |
| **Synchro bidirectionnelle avec le DSL texte** | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ | ⭐⭐ |
| **Utilisable sur smartphone** | ⭐⭐⭐⭐⭐ | ⭐⭐ | ⭐ |
| **Simplicité d'implémentation** | ⭐⭐⭐⭐⭐ | ⭐⭐⭐ | ⭐⭐ |

---

## 4. Recommandation pour Polyhedra Studio

**Ne pas choisir Scratch/Blockly** : le langage 3D est dominé par des opérations paramétriques riches (bevel, twist, scale, outset, round…) plutôt que par du contrôle de flux impératif.

L'architecture optimale est une **approche hybride en 2 étapes** autour d'un **modèle de données (AST JSON) unique** :

### Étape 1 — Interface « Pile de modificateurs + Sliders » synchronisée avec le DSL *(gain immédiat)*
- Couvre **100 % des fonctionnalités actuelles** sans aucune perte.
- Permet d'explorer visuellement en temps réel (bouger un slider `bevel`, `twist`, `round`, `scale` ou un color picker et voir la fleur se déformer en direct).
- Génère automatiquement les sections correspondant aux types de faces du polyèdre choisi (ex. `face(3)` et `face(4)` pour un Cuboctaèdre, avec case à cocher pour activer/désactiver chaque type de face).
- Garde un **basculeur `Visuel ↔ Code DSL`** (ou vue côte à côte) 100 % bidirectionnel.
- Fonctionne aussi bien sur **Firefox PC** que sur **smartphone**.

### Étape 2 — Mode « Graphe Nodal » *(quand on voudra dépasser le polyèdre unique)*
- Utile dès qu'on voudra introduire :
  - des **composés de plusieurs polyèdres** (ex. 2 dodécaèdres croisés, primal + dual),
  - des **opérations booléennes Manifold** entre branches (`Union`, `Différence`, `Intersection`),
  - des **paramètres partagés / liés par formule** (ex. un seul slider `ouverture` qui pilote à la fois `holeScale` et `twist`),
  - des **sélections avancées de faces** (par aire, orientation, alternance/damier).
- Dans ce mode, le format sauvegardé est un JSON de graphe (et une pile de l'étape 1 peut être convertie en 1 clic en graphe nodal).
- Pour garder le projet léger et sans framework lourd, un **éditeur nodal SVG/HTML maison** (ou **LiteGraph.js**) s'intègre très bien avec Vite + Three.js.

---

## 5. Résumé en une phrase

- **Tout** ce que fait Polyhedra Studio aujourd'hui peut se faire **entièrement graphiquement** avec une **interface « Pile de modificateurs + sliders »** (bien plus agréable que Scratch pour de la 3D paramétrique et 100 % synchro avec le code DSL).
- Le **graphe nodal à la Geometry Nodes** devient le meilleur choix dès qu'on veut **combiner plusieurs polyèdres, partager des paramètres ou faire des booléens complexes**.
