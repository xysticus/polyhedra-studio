# Pistes à suivre — Feuille de route Polyhedra Studio

Ce document synthétise et ordonne les **3 grandes pistes d'évolution** étudiées pour Polyhedra Studio :

1. **Programmation / édition graphique** → [etude-edition-graphique.md](etude-edition-graphique.md)
2. **Sculpture avancée des arêtes** (sections, twist, fuseaux, arches) → [etude-aretes.md](etude-aretes.md)
3. **Gravure de motifs sur les faces** (SVG vectoriel & cartes de gris) → [etude-gravure-faces.md](etude-gravure-faces.md)
4. **Focus des règles & sous-vue de manipulation directe (gizmos)** → [etude-focus-et-manipulation-directe.md](etude-focus-et-manipulation-directe.md)

---

## 1. Matrice Valeur / Effort / Dépendances

| Piste | Gain artistique | Effort | Dépendances techniques |
| :--- | :---: | :---: | :--- |
| **2. Arêtes sculptées** (`prism`, `twist`, `star`, `arc`, `midScale`) | ⭐⭐⭐⭐ | **Faible** (1 session) | Aucune — réutilise directement `polyEngine.js` et `manifoldBuilder.js`. |
| **1a. Interface Pile + Sliders** (synchro bidirectionnelle DSL) | ⭐⭐⭐⭐⭐ | **Moyen** (1–2 sessions) | Gagne à connaître le schéma stabilisé des ops (`frame`, `prism`…) pour les générer automatiquement. |
| **3a. Gravure SVG / motifs vectoriels** (`CrossSection` Manifold) | ⭐⭐⭐⭐⭐ | **Moyen** (1–2 sessions) | Utilise `Manifold.CrossSection` déjà présent dans `manifold-3d`. |
| **3b. Gravure Carte de gris** (*bump map* GPU + déplacement 3D) | ⭐⭐⭐⭐ | **Moyen+** (2 sessions) | Subdiviseur de polygones + gestion d'images (import / `localStorage` ou IndexedDB). |
| **1b. Éditeur Nodal** (façon *Blender Geometry Nodes*) | ⭐⭐⭐⭐⭐ | **Élevé** (3+ sessions) | Nouveau moteur de graphe (compositions multi-polyèdres, booléens libres, ports typés). |

---

## 2. Ordonnancement recommandé

### Phase 1 — **Arêtes sculptées** ([etude-aretes.md](etude-aretes.md))
*Pourquoi en premier ?*
- C'est le **meilleur ratio effet visuel / temps** : en ~150 lignes, on passe de simples tubes ronds à des prismes torsadés, cannelés, fuselés ou en arches, 100 % étanches dans Manifold-3D.
- Ça complète immédiatement la boîte à outils géométrique de base (faces + arêtes + sommets) **avant** de construire l'interface graphique, ce qui évite de devoir retoucher l'UI juste après.
- Bonus perf : regrouper toutes les arêtes dans une seule `BufferGeometry` dans `viewer.js`.

### Phase 2 — **Interface graphique « Pile de modificateurs + Sliders »** ([etude-edition-graphique.md](etude-edition-graphique.md))
*Pourquoi juste après ?*
- À ce stade, les opérations ont déjà beaucoup de paramètres fins (`frame` en a une dizaine, `prism` en aura 6–7). Les régler à la main dans du texte devient le principal frein créatif.
- Une interface **data-driven** (générée depuis un schéma descriptif des opérations) exposera automatiquement les sliders de `frame`, `extrude`, `hollow`, `prism`, `sphere` — **et exposera presque gratuitement les futures opérations de gravure de la Phase 3 !**
- Synchro bidirectionnelle `Visuel ↔ DSL texte` + utilisable sur smartphone.

### Phase 3 — **Gravure vectorielle (SVG & rosaces procédurales)** ([etude-gravure-faces.md](etude-gravure-faces.md))
*Pourquoi avant la carte de gris ?*
- `manifold-3d` embarque déjà `CrossSection` (extrusion 2D + booléens 2D/3D) : aucune dépendance lourde à ajouter.
- Résultat immédiatement net, léger en triangles et **parfait pour l'impression 3D** comme pour Blender.
- Permet d'intégrer quelques **motifs procéduraux symétriques** (rosaces d'ordre $n$, étoiles, spirales) + **import de fichiers `.svg`** (y compris des motifs issus de `cfdg-blocs`).

### Phase 4 — **Gravure par carte de niveaux de gris (bas-reliefs)** ([etude-gravure-faces.md](etude-gravure-faces.md))
*Pourquoi en 4e ?*
- Plus exigeant en triangles et en mémoire (nécessite une prévisualisation rapide en *bump/normal map* WebGL et un calcul de maillage haute densité à la demande pour l'export STL/GLB).
- Vient naturellement compléter la Phase 3 pour les reliefs organiques, pentes douces et textures.

### Phase 5 *(optionnelle / long terme)* — **Mode Nodal à la Geometry Nodes** ([etude-edition-graphique.md](etude-edition-graphique.md))
*Quand la déclencher ?*
- Uniquement le jour où la pile linéaire par type de face ne suffit plus — par exemple si tu veux :
  - combiner **plusieurs polyèdres** dans une même scène (composés, emboîtements),
  - chaîner des **booléens Manifold libres** entre formes,
  - piloter plusieurs paramètres par des **formules ou variables partagées**.

---

## 3. Vue d'ensemble du chemin critique

```text
Phase 1 : Arêtes sculptées (prism, twist, arc, star)
   │
   ▼
Phase 2 : UI graphique Pile + Sliders (schéma générique ↔ DSL)
   │
   ├──▶ Phase 3 : Gravure vectorielle (SVG + rosaces via Manifold.CrossSection)
   │       │
   │       ▼
   │    Phase 4 : Gravure heightmap (bump map temps réel + maillage 3D export)
   │
   └──▶ Phase 5 (si besoin) : Éditeur Nodal (multi-polyèdres, booléens, formules)
```

---

## 4. Chantiers UI transverses à retravailler

### Sélecteur de polyèdre de base (catalogue McCooey) — *fait*
- Sélecteur hiérarchique 2 colonnes (ordre exact de `dmccooey.com/polyhedra/`, 52 catégories) + 922 polyèdres en JSON pur avec attributions + 922 vignettes SVG précalculées (`public/polyhedra-data/`).

### Passe de tooltips pédagogiques dans l'UI
- **`Dual`** : expliquer que le dual est calculé dynamiquement par centroïdes (pratique sur tout polyèdre, y compris custom), mais que pour les solides d'Archimède il vaut mieux choisir le solide de Catalan exact dans le catalogue (faces rigoureusement planes).
- **Paramètres de vue** (`Sommets`, `Fil de fer`, `Faces` / `Faces lissées`, `Libre` / `Posé` / `Suspendu`, `+ Socle`, `+ Anneau`).
- **Paramètres Hedra** dans le concepteur visuel (`outset`, `ratio`, `holeScale`, `midScale`, `arc`, `roll`, `twist`, `roundSize`, `bevel`, `spacing`…).
- **Boutons d'action des règles** (`◎` Focus, `◫` Sous-vue poignées 3D, `👁` Masquer, badge `inactif`).

### Import de polyèdres custom supplémentaires & classes de faces
- **Import `.obj` / `.off`** : permettre d'importer n'importe quel maillage low-poly irrégulier créé dans Blender ou Python.
- **Classes d'équivalence de faces** (inspiré de McCooey) : pouvoir distinguer deux familles de faces ayant le même nombre de côtés (ex. les deux types de carrés du `Rhombicuboctahedron`) via `face(4, class: 1)`.

### Internationalisation (site multilingue — i18n)
- Rendre toute l'interface (menus, éditeur visuel, tooltips, barre de statut, aide-mémoire) multilingue avec sélecteur de langue et détection automatique du navigateur :
  - **Français** (actuel), **Anglais**, **Espagnol**, **Italien**, **Russe**, **Chinois**, **Japonais**.
- Garder la syntaxe du langage **Hedra** (mots-clés anglais `face`, `extrude`, `frame`…) universelle afin que les fichiers `.hedra` restent portables entre toutes les langues.
