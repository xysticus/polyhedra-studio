# Étude — Évolutions du langage Hedra & Undo/Redo du studio

Notes du 2026-12-18 pour préparer les prochaines améliorations autour du langage **Hedra** et de l'édition dans le studio (sans rien casser sur l'existant).

---

## 1. État actuel & découpage de `src/dsl.js`

Le langage est déjà isolé dans deux modules principaux :
- [src/dsl.js](../src/dsl.js) (**2 805 lignes**) : parseur texte → AST **et** catalogue des 91 `PRESETS`.
  - Plus de la moitié du fichier (**~1 420 lignes**, lignes 20–1440) est uniquement le tableau `PRESETS`. Le parseur lui-même ne fait qu'environ **1 360 lignes**.
- [src/visualSchema.js](../src/visualSchema.js) (**1 492 lignes**) : schémas des opérations (sliders, valeurs par défaut) et sérialisation sans perte AST → texte.

### Découpages opportunistes recommandés
1. **Extraire `PRESETS` dans `src/presets.js`** (et le ré-exporter depuis `src/dsl.js` pour conserver la compatibilité de tous les imports et tests). Gain immédiat : `dsl.js` est divisé par deux en quelques minutes.
2. **Extraire les directives de décor** (`CAMERA::`, `LIGHT::`, `BACKGROUND::`, `ANIM::`, `FILM::`, `table`, `socle`) dans un petit module commun (ex. `src/sceneDirectives.js`) afin de pouvoir les réutiliser dans le jeu de construction (`src/jeu/`) sans importer le reste de Hedra (voir [etude-jeu-de-construction.md](etude-jeu-de-construction.md)).

---

## 2. L'ambiguïté du `#` (commentaires vs couleurs hexadécimales)

### Constat
Dans `src/dsl.js` (lignes 1459–1468), les commentaires sont retirés par une passe regex ligne par ligne avant l'analyse :

```js
.replace(/(^|\s)#(?![0-9a-fA-F]{3,8}\b).*$/, '')
.replace(/(?<!https?:)\/\/.*$/i, '')
```

Cette règle heuristique pose trois problèmes concrets :
1. **Faux négatifs (commentaires pris pour des couleurs)** : `#add face`, `#cafe`, `#facade`, `#dead`, `#123` ou `#abc` correspondent à `[0-9a-fA-F]{3,8}\b` → ils ne sont **pas** supprimés et provoquent une erreur de syntaxe.
2. **Faux positifs en cours de frappe** : `color(#38)` ou `color( #ab)` (couleur hex incomplète) est avalé comme un commentaire, coupant toute la fin de la ligne — y compris la parenthèse fermante.
3. **Chaînes et URLs** : un `#` (ancre d'URL) ou un `//` à l'intérieur d'une chaîne entre guillemets peut être tronqué à tort.

### Pistes de résolution

| Option | Principe | Avantages | Inconvénients |
|---|---|---|---|
| **A. `//` uniquement (recommandé à terme)** | Faire de `//` la seule syntaxe officielle de commentaire. Mettre à jour presets, aide-mémoire (`index.html`), référence (`hedra-reference.html`) et tests. | Zéro ambiguïté avec `#rrggbb` ; syntaxe familière. | Casse les anciens fichiers `.hedra` contenant `#` (sauf migration automatique). |
| **B. Transition douce (recommandé en premier)** | Passer toute la doc et les presets à `//`, et remplacer la regex ligne par ligne par un saut de commentaire **dans `skipWS()`** du parseur : `//` partout (hors chaînes/URLs), `#` toléré **uniquement en début de ligne** (et hors `color(…)` / `=` / `PALETTE::`) — en conservant la détection de l'en-tête `@save:`. | Aucune régression sur les modèles déjà sauvegardés ; `color(#38)` en cours de frappe ne casse plus la ligne. | Garde encore deux syntaxes pendant la transition. |

### À ne pas oublier lors du changement
- L'en-tête optionnel `@save: <nom>` (dans `src/main.js` / pont MCP) qui accepte aujourd'hui `#` et `//`.
- Le mode « Blocs » du volet Code et la coloration syntaxique éventuelle.
- L'aide-mémoire dans `index.html`, la référence `public/hedra-reference.html` (et ses traductions), le guide `hedra_syntax_guide` dans `mcp/server.js`, et le test `1.4` dans `tests/01-dsl-parser.test.js`.

---

## 3. Undo / Redo global dans le studio

### Constat
Dans [src/main.js](../src/main.js), il n'existe pas encore d'historique unifié pour les actions du concepteur visuel :
- l'éditeur texte repose uniquement sur l'annulation native du `<textarea>` (`historyUndo` / `historyRedo`),
- un undo ponctuel `undoLookCode` existe uniquement pour annuler l'application d'un look ou d'un film.

Modifier un slider, ajouter/supprimer une règle, basculer un œil ou manipuler une poignée 3D dans une mini-vue ne s'annule donc pas de façon cohérente avec `Ctrl+Z` / `Ctrl+Y`.

### Solution proposée
Comme **tout l'état du modèle tient dans le texte `.hedra`**, l'historique peut simplement stocker des snapshots de cette chaîne :

1. **Promouvoir `src/jeu/history.js` en module commun `src/history.js`** (40 lignes pures, déjà testées dans `tests/69-game-play.test.js` : `createHistory`, `pushHistory`, `undoHistory`, `redoHistory`, `canUndo`, `canRedo`, pile bornée à 200 entrées). `src/jeu/` l'importera à son tour (conforme à `src/jeu/CLAUDE.md`).
2. **Regrouper les glissements de sliders (coalescing)** :
   - Un glissement de slider (`pointerdown` → N événements `input` → `pointerup`) ou un drag de poignée 3D dans une mini-vue ne doit créer qu'**une seule entrée** dans l'historique (mémoriser le code au `pointerdown`, pousser une fois au `pointerup` / `commit` si le texte a changé).
   - Pour les frappes clavier dans le `<textarea>`, pousser après une courte pause (~500 ms) ou à la perte de focus, et laisser l'historique global prendre le relais sur `Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z` (pour rester synchronisé avec le concepteur visuel).
   - Pour les actions discrètes (ajout/suppression/déplacement de règle, œil, preset, import, look/film), pousser immédiatement.
   - Optionnel : un changement de palette/matière ou l'ouverture du jeu d'undo peut aussi remplacer `undoLookCode` pour unifier le mécanisme.
3. **Interface** : deux petits boutons `↶` / `↷` (Annuler / Rétablir) discrets dans la barre supérieure, avec infobulles traduites dans les 10 langues (`src/i18n.js` / `src/i18n-ui.js`), désactivés quand `!canUndo` / `!canRedo`.
4. **Tests** : vérifier dans un test Node la fusion de glissements successifs, l'annulation/rétablissement sur plusieurs gestes, l'effacement du futur après branchement, et le chargement d'un nouveau preset/modèle (qui réinitialise la pile sur le nouveau code).

---

## 4. Contexte architecture noté en parallèle (pour mémoire)

- **Surfacique vs solides détachés** (mesuré sur les 91 presets) : 29 sont 100 % surfacique fermé, 10 sont mixtes (coque fermée + solides posés), 45 sont 100 % solides détachés, 7 arêtes/sommets seuls, et 1 seule coque ouverte volontaire (*Cage ouverte*). Garder le surfacique fermé dans le studio reste pertinent (zéro CSG sur les polyèdres nus, `hollow` instantané, `shape` détaillés, verre sans cloisons internes).
- **Typage** : plutôt qu'une migration `.ts` complète (qui alourdirait `node --test`, le CLI et les MCP), préférer un typage progressif léger `// @ts-check` + un fichier `src/types.d.ts` (`Program`, `Op`, `MeshData`, `RandomExpr`) quand on refactorise un gros module.
