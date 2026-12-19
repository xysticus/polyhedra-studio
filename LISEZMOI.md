# Polyhedra Studio

[English version](README.md)

Studio web en JavaScript (`Three.js` + `manifold-3d` WASM) pour concevoir et sculpter des polyèdres artistiques à partir des coordonnées géométriques de [David I. McCooey](https://dmccooey.com/polyhedra/), avec le langage déclaratif **Hedra** (`.hedra`), un éditeur visuel interactif et des exports prêts pour **Blender** (`.glb`, `.obj`), l'**impression 3D** (`.stl` fusionné par Manifold-3D : un maillage brut à vérifier dans votre slicer avant d'imprimer) et la **capture d'image** (`.png`).

> **Note** : Ce logiciel est **vibe-codé avec Google Gemini, puis Claude**.

---

## Documentation

- **Tutoriel** : [public/tutorial.html](public/tutorial.html) (premiers pas avec Hedra, sur un exemple ; accessible depuis l'interface via `🌼 Tutoriel ↗` et sur GitHub Pages : `tutorial.html`)
- **Manuel de l'utilisateur** : [public/user-manual.html](public/user-manual.html) (accessible directement depuis l'interface via `📖 Manuel ↗` et sur GitHub Pages : `user-manual.html`)
- **Référence du langage Hedra** : [public/hedra-reference.html](public/hedra-reference.html) (accessible dans le volet Code à côté de l'Aide-mémoire via `Référence ↗` et sur GitHub Pages : `hedra-reference.html`)
- **Règles de conception** (pour faire évoluer le studio) : [docs/regles-de-conception.md](docs/regles-de-conception.md)

---

## Fonctionnalités principales

- **Catalogue hiérarchique Visual Polyhedra (792 polyèdres)** : respecte la hiérarchie et l'ordre exact des 43 catégories de `dmccooey.com/polyhedra/`, avec **792 vignettes précalculées**, recherche instantanée et conservation des attributions/références d'auteurs. Import de polyèdres custom `.txt` / `.html` (y compris irréguliers).
- **Habillages tout prêts** : des boutons dans le titre des sections Faces (faces colorées, ou plaques de plastique mat extrudées), Arêtes (tubes) et Sommets (boules), une couleur par type d'élément. Chacun ne remplace que les règles de sa section, et se défait d'un clic. Un polyèdre sans règle pour ses faces les désigne en grisant le reste de l'interface.
- **Plus de cent exemples** dans une fenêtre de vignettes rangées par groupe (bois, pierre, tissu, papier, plateaux de polyèdres…), avec une recherche. `node scripts/render-example-thumbs.mjs` refait les vignettes.
- **Éditeur visuel bidirectionnel ↔ Langage Hedra (`.hedra`)** :
  - **Faces** (`face(n)`, `face(8/3)` pour les étoiles, `face(*)`, `dual`) : `frame`, `extrude`, `twist`, `pyramid`, `dome` (dôme ou creux qui suit le contour de la face, de la calotte sphérique à l’ellipsoïde aplati ou pointu, jusqu’au chapeau de champignon), `hollow`, `inset`, `engrave` (gravure vectorielle 3D en relief, en creux ou percée de part en part, aussi sur les arêtes et les sommets, galerie de motifs et textures standard, import / export `.svg`, pavage selon les 17 symétries du papier peint), `corners`, `scatter` (sphères, cônes, cylindres ou dômes semés au hasard sans se chevaucher : forêts, verrues, cratères), `open`, arrondis et chanfreins, une échelle du sommet par axe de la face (`scaleX`, `scaleY` : nageoires, ailes, lames).
  - **Arêtes** (`edges`, `edges(a, b)`, `edges(len: k)`, `edges(all)`) : `prism`, `tube`, `beads`, `rings`, `chain`, `spikes` (piquants ou stalactites), `none`.
  - **Sommets** (`vertices`, `vertices(d)`, `vertices(a, b, c…)`) : `sphere`, `frame`, `extrude`, `pyramid`.
  - **Haut, bas et côtés** (`face(up)`, `edges(down)`, `vertices(side)`…) : règles limitées aux éléments tournés dans un sens, par exemple pour la neige ou les stalactites. `POLYHEDRA::stand` pose le polyèdre sur une face, une arête ou un sommet.
  - **Morphisme** (`POLYHEDRA::morph = Octahedron, 0.5`) : le polyèdre en chemin vers un autre, convexe lui aussi : son dual (en coupant ses sommets : cube, cuboctaèdre, octaèdre) ou n’importe quel autre (en mélangeant les deux). Les faces restent planes, les règles s’appliquent à chaque instant, et `ease_in_out(0, 1)` à la place du nombre anime le changement.
  - **Dépliage** (`POLYHEDRA::unfold = 0.5`) : le polyèdre ouvert par le haut jusqu’à être à plat, en patron, de 0 (fermé) à 1 (à plat). Chaque face emporte sa décoration et devient une plaque fermée, qui peut s’imprimer ; `ease_in_out(0, 1)` à la place du nombre anime l’ouverture, avec un morphisme en même temps si on veut.
  - **Étirement** (`POLYHEDRA::scale = 1, 0.7, 2.5`) : le polyèdre étiré selon x, y et z, pour les sujets allongés (animaux, véhicules, vases). Les faces restent planes, et les règles orientées les suivent.
  - **Une seule face** (`face(5/2, n: 3)`) : une règle pour des faces numérotées, qui l’emporte sur toutes les autres. Un clic sur une face dans la vue 3D donne son numéro, et un bouton crée sa règle.
  - **Hasard à graine** : `rand`, `pick`, et `spread`, qui répartit les couleurs pour que deux voisins diffèrent toujours, si la liste en compte assez. Un sélecteur écrit plusieurs fois (`face(4)` deux fois, avec un `weight` au besoin) donne plusieurs façons d’habiller un élément, tirées au hasard.
  - **Formes réutilisables** : `shape bourgeon { … }` donne un nom à une suite d’opérations, que `bourgeon()` réutilise dans n’importe quelle règle.
  - **Longueurs relatives** : `0.2e` (une fraction de l’arête) ou `0.8a` (de l’apothème de la face) gardent les proportions d’un modèle quand on change de polyèdre.
  - **Percer et combiner des formes** : `begin(subtract)` repart de la face et retranche les formes suivantes aux précédentes, à l’écran comme dans les exports. Avec `from: all`, elles sont retranchées à tout le modèle, par exemple pour percer les sommets.
  - **Plusieurs couleurs sur une opération** : rayures, dégradés ou strates au hasard le long des étapes (`stepColor`), ou une couleur par sommet, commune à toutes les faces qui l’entourent (`cornerColor`).
  - **Textures de surface** : billes de polystyrène (`grain`), peinture écaillée ou rouillée (`chips`, `rust`), bois (`wood`, avec ses nœuds, ses fentes et ses trous de vers), pierre (`marble`, `granite`), tissu (`weave`, `twill`, `sheen`) et papier (`paper`) sur n’importe quelle matière. Elles sont gardées dans le `.glb` et dans Blender.
  - **Directives globales & d'export** (syntaxe CFDG3 `NAMESPACE::clé = valeur`) : `POLYHEDRA::base`, `POLYHEDRA::dual`, `VIEW::hide_body/hide_edges/hide_vertices`, `STL::size = 80` (diamètre cible en mm), `BLENDER::smooth = true` (normales lissées). La **caméra** est un élément du langage, une par modèle : `camera(azimuth: 35, elevation: 28, distance: 4.1, roll: -20, focal: 35)` est le cadrage, inclinaison et focale (en mm, comme dans Blender) comprises, que la vue prend au chargement du modèle et que le film, la photo et l'export gardent ; `position: [x, y, z]` remplace les angles et la distance ; `target: auto` vise le milieu de ce qui a été construit, d'assez loin pour tout voir. Les anciennes lignes `CAMERA::*` sont encore lues.
  - **Régler une couleur**, par rapport à elle-même comme dans CFDG : `color(#e8a33d, hue: 30, sat: -0.2, bright: -0.4)`, et `chroma` (la saturation à clarté constante, en OKLCH, pour aller du gris à la couleur sans l’éclaircir). Sans couleur, les réglages s’appliquent à la couleur courante. Ils règlent aussi un paramètre de couleur (`innerColor: color(bright: -0.5)`), les couleurs des rayures et des coins (`stepColor: cycle(color(bright: -0.4), color(sat: -0.5))`) et toute une palette (`PALETTE::chaud = #e63946, #f4a261, hue: 30`). Une couleur s’écrit aussi en teinte, saturation et luminosité, `hsb(220, 0.7, 0.84)`, et un dégradé se mélange de même, `gradient(#e63946, #2f6bd6, space: hsb)`, pour ne pas passer par le gris. Dans l’éditeur visuel, le bouton *TSL* à côté d’une couleur, d’une palette ou d’une liste de couleurs ouvre des curseurs de teinte, de saturation et de luminosité.
  - **Animation** : la variable `t` va de 0 à 1 au fil de l’animation, dans n’importe quel paramètre d’opération (`height: 0.1e + 0.3e * t`, `linear(…)`, `ease_in(…)`, `ease_out(…)`, `ease_in_out(…)`, `pingpong(…)`, `wave(…)`, couleurs comprises), et `ANIM::turn` fait tourner le polyèdre entier sur lui-même, `ANIM::hue` la teinte de toutes ses couleurs (son socle et sa table gardent les leurs). `POLYHEDRA::scale = 1, ease_in_out(0.3, 1), 1` le déplie selon un axe. La caméra bouge aussi : `camera(azimuth: 35 + 360 * t)` fait le tour du modèle, `camera(distance: ease_in_out(6, 3))` s’en approche. Les lumières aussi, en direction, en intensité et en couleur (`studio { light(key, azimuth: 360 * t) }`). Un tirage peut entrer dans le calcul (`rand(1.2e, 2.8e) * ease_in_out(0.02, 1)`), et les réglages des matières s’animent aussi. Dans le lecteur du film, *✎ Code du film* écrit le film standard dans le code du modèle, pour le modifier à la main. Un curseur de temps sous la vue montre le modèle à n'importe quel instant et joue l'animation dans la vue. Dessous, chaque réglage animé de la sélection a sa **piste** : on tire son début, sa fin ou ses valeurs, et le code suit ; *⏱* anime un réglage fixe d'un clic. `hedra build modele.hedra --render film.mp4` recalcule le modèle à chaque image et les rend toutes dans un seul Blender (`ANIM::frames`, `ANIM::fps`).
  - **Règles inactives** : mises « En réserve » automatiquement quand on change de polyèdre de base (repliées à la fin de leur section dans le concepteur, sous l'éditeur dans le volet Code), puis réactivées dès qu'elles redeviennent pertinentes. Les exemples couvrent toutes les faces et s'appliquent, au choix, en gardant le polyèdre courant.
- **Le plan à gauche, les réglages à droite** : la colonne de gauche liste les règles et leurs opérations, une par ligne. Un clic sur l’une d’elles, ou sur une pièce du modèle, montre ses réglages dans la colonne de droite.
- **Surlignage bidirectionnel & multi-fenêtres de réglage 3D** :
  - **Mode Loupe bidirectionnel** (Concepteur ↔ Vue 3D) : clic sur la loupe d'une règle ou activation de la loupe dans la vue 3D (survol du modèle, clic simple pour verrouiller/déverrouiller, clic-glisser pour tourner).
  - Ouverture de **plusieurs fenêtres de réglage isolées et déplaçables** (`◫`) avec **poignées 3D manipulables à la souris** (gizmos) + sliders complémentaires.
- **Vue 3D façon MeshLab & poses physiques** :
  - Couches `Sommets`, `Fil de fer`, `Faces` / `Faces lissées` (ou rien), `Tons doux (AgX)` (adoucit les couleurs vives dans la vue, la photo et le film, comme le rendu Blender le fait toujours), `Nuit` (éclairé comme le rendu Blender de nuit : les lampes baissées, les matières émissives éclairent le modèle), `Repère XYZ` orthogonal, `Rotation`, `Rotation libre` (tourne le modèle dans tous les sens, roulis compris, pour amener un détail où l’on veut ; le `.glb` garde ce cadrage), `Cadre de rendu` (montre ce que prendront le film et la photo, au format de la caméra), `⌖ Recentrer` (vise le milieu du modèle, d’assez loin pour le voir en entier).
  - **Socle et table**, écrits dans le code (`socle { … }`, `table { … }`) : le modèle y repose, sur son côté le plus stable (enveloppe convexe 3D et centre de gravité) ou comme le dit `POLYHEDRA::stand`, et y fait son ombre. Le concepteur propose dix socles et seize tables tout faits. Le socle accepte toutes les opérations des faces et il est fusionné dans le STL ; la table est dans les images, le GLB et Blender.
  - **Le studio**, réglé dans le concepteur ou écrit dans le code : `studio(bright) { light(key, temperature: 5600) reflections(0.7) background(#eef2f7) }`. Deux studios tout faits, `classic` (l'habituel) et `bright` (celui du jeu de construction, bien plus lumineux par ses reflets) ; trois lampes, `key`, `fill` et `rim`, réglées par leur direction, leur distance, leur intensité (1 est celle de `classic`), leur température en kelvins ou une couleur, et la taille de leur panneau (des ombres plus douces dans ◉ Photo et Blender) ; la lumière qui vient de partout (`ambient`), ce que reflètent les métaux et les plastiques (`reflections`) et la couleur derrière le modèle (`background`). Un modèle qui écrit son studio a le même aspect quel que soit le thème de l'interface.
  - **Une boîte de studio**, posée dans le concepteur ou écrite dans le code (`studio { box(color: #d9cfc0, walls: 3) }`) : le fond des photographes, un sol et un mur reliés par une courbe, sans arête, qui se fondent dans le fond vers leurs bords. Le modèle y fait son ombre, les métaux la reflètent, et la vue, le film, ◉ Photo et Blender la montrent. Sa taille, la hauteur de son mur, sa courbe, sa matière et ses côtés se règlent en rayons du modèle ; son œil, dans le concepteur, la cache sans les perdre.
  - **De vrais lieux**, choisis en images dans le concepteur ou écrits dans le code (`studio { place(meadow) }`) : un pré, une chapelle, une grotte, une serre ou un chemin de neige autour du modèle, ou n'importe quel panorama de [Poly Haven](https://polyhaven.com/hdris) par son adresse, qui l'éclairent et s'y reflètent, dans la vue, le film, ◉ Photo et Blender. `place(meadow, turn: 90, light: 1.5, blur: 0.1)` les règle, au fil du temps aussi. La table y est ronde, sur un pied qui touche le sol, ou prend toute la largeur de l'image, à bord arrondi (`table(wide)`) ou droit (`table(straight, edge: 3)`), aussi loin derrière le modèle que voulu. Le modèle fait son ombre sur sa table, ou sur le sol du lieu sous un socle.
  - Mode **`Suspendu`** (avec option **`+ Anneau`**), intégré aux exports STL / GLB / OBJ / PNG.
  - **Export `⬇ STL` pour l'impression 3D** : un maillage brut, pas un fichier prêt à imprimer. Manifold-3D fusionne les pièces mais ne répare pas une pièce qui se traverse elle-même (corps d'un polyèdre étoilé, plaques sur des faces étoilées), et la ligne de faits sous la vue 3D compte ces croisements. Vérifiez le fichier dans votre slicer, ou réparez-le (MeshLab, Blender), avant d'imprimer : voir le manuel.
  - **Export image `⬇ PNG`** : capture instantanée en PNG haute résolution du rendu WebGL courant (respecte l'angle de caméra, le thème, les couches actives et la pose).
  - **`◉ Photo`** : la carte graphique suit la lumière rayon par rayon dans le navigateur (three-gpu-pathtracer) : ombres douces, reflets d'une pièce dans l'autre, verre vu à travers du verre. L'image s'affine en quelques dizaines de secondes, puis Open Image Denoise enlève le grain qui reste (`PHOTO::samples = 64`, dans le code, règle les échantillons par pixel), et elle s'enregistre en PNG à tout moment. Il faut une carte graphique, même intégrée, et un navigateur où WebGPU est actif (Chrome sous Linux peut demander `chrome://flags/#enable-unsafe-webgpu` et `#enable-vulkan` ; dans Firefox, s'il est inactif, mettre `dom.webgpu.enabled` à `true` dans `about:config`). Le verre n'a pas exactement l'aspect du rendu Blender.
  - **Caméra**, une partie du concepteur : `Garder cette vue` écrit la vue dans le code (`camera(…)`), et le film, la photo, Blender et la réouverture du modèle la reprennent ; des curseurs règlent son angle, sa hauteur, son éloignement, le point visé, sa focale et son inclinaison, tous animables, et `Format` règle la forme du film et de la photo ; `Cadre de rendu`, dans la barre de la vue, montre ce qu'ils prendront.
  - **`▶ Film`** : le navigateur fait un petit film du modèle avec la vue 3D, en quelques secondes et sans Blender, le joue dans un petit lecteur et l'enregistre en MP4 (H.264 ou AV1, encodé par le navigateur). Un modèle animé donne son animation ; tout autre, le film standard : le polyèdre de base nu pousse jusqu'au modèle pendant que ses couleurs font le tour du cercle des teintes, et un modèle presque plat s'assemble à partir de faces détachées. Dans le lecteur, `◉ Qualité photo` refait ensuite le même film avec la lumière de `◉ Photo`, toujours sans Blender : une à quelques secondes par image avec une carte graphique (`FILM::samples = 32` règle les échantillons par pixel). Le film est carré, large (16:9) ou vertical (9:16), en 720 ou 1080 px (`camera(format: wide)`, `FILM::size = 1080`).
- **Multilingue & Thèmes** :
  - Interface, manuel et référence traduits en **10 langues** (français, anglais, espagnol, catalan, portugais, italien, russe, ukrainien, chinois, japonais) avec détection automatique du navigateur.
  - **Thème Sombre / Clair** avec respect du thème système/OS par défaut et commutateur manuel.

---

## Démarrage

```bash
npm install
npm run dev
```

Build de production :

```bash
npm run build
```

### Compilateur CLI (`hedra`)

Un compilateur autonome en Node.js ([bin/hedra.js](bin/hedra.js)) permet de valider un fichier `.hedra` (étanchéité Manifold-3D) et de générer les exports `.stl`, `.glb`, `.obj` ou `.hedra` en ligne de commande (sans navigateur) :

```bash
# Vérifier un script (syntaxe + Manifold-3D, code retour 0/1)
npx hedra check modele.hedra --json

# Compiler vers un ou plusieurs formats (dont .blend + rendu Cycles sur GPU AMD (HIP) ou Intel Arc (oneAPI))
npx hedra build modele.hedra -o sortie.stl
npx hedra build modele.hedra -o scene.blend --render apercu.png --samples 32
npx hedra build modele.hedra --out-dir ./build --stl --glb --obj --blend --smooth

# Rendre l'animation (t, ANIM::*) en vidéo : .mp4, .webm ou .gif (Blender et ffmpeg)
npx hedra build modele.hedra --render film.mp4 --frames 96 --fps 24

# Reformater un .hedra ou chercher dans les 792 polyèdres
npx hedra fmt modele.hedra -w
npx hedra list snub
```

La scène Blender est éclairée par deux lampes surfaciques et trois boîtes à lumière, invisibles à la caméra, que reflètent le verre et le métal poli. La vue 3D du studio reflète les mêmes boîtes à lumière et le même ciel : les métaux y ont l'air qu'ils auront au rendu. L'image est posée sur le fond du thème du studio, ou celui de `studio(…)`, à la couleur près. Avec `--lighting night`, les lampes deviennent un faible clair de lune et les boîtes à lumière baissent : ce que le modèle émet (fenêtres allumées, lampes, néons) l'éclaire.

### Tests & couverture

```bash
npm test                   # Tests Node (parser, règles, sliders, 792 polyèdres, exports, MCP, CLI, traductions)
npm run test:e2e           # Tests E2E Playwright (DOM, WebGL, drag 3D des poignées, téléchargements réels)
npm run test:coverage:all  # Couverture V8 combinée Node + Playwright (~93 % sur src/*.js ; avec -- --uncovered, liste les lignes non couvertes)
```

Les tests E2E calculent la 3D sur le processeur. Deux variables d'environnement changent cela : `E2E_ANGLE` prend la carte graphique, plus rapide (`d3d11` sous Windows, `metal` sous macOS, `gl` sous Linux), et `E2E_CHANNEL` lance un navigateur installé (`msedge`, `chrome`) au lieu du Chromium de Playwright.

### Serveur MCP (pilotage par un agent IA)

Polyhedra Studio inclut un serveur **MCP** (`stdio` + pont WebSocket live sur `ws://127.0.0.1:5180`) dans [mcp/server.js](mcp/server.js) permettant à un agent IA (Antigravity, Claude Desktop, Cursor…) d'explorer les 792 polyèdres, valider l'étanchéité Manifold, exporter des STL, **envoyer du code Hedra en direct dans l'onglet navigateur**, **capturer des rendus PNG 3D** pour itérer visuellement, lire la caméra de la vue et en remettre une exacte, inclinaison comprise, exporter le modèle de l'onglet en `.glb`, exactement comme son bouton GLB, pour le rendre dans Blender, et lire les modèles sauvés dans le navigateur (*Mes modèles*), pour les corriger d'un coup. Plusieurs serveurs MCP peuvent tourner en même temps (un par session d'agent) : le premier tient le pont avec le navigateur, les autres passent par lui, et l'un d'eux le reprend quand il s'arrête.

```json
{
  "mcpServers": {
    "polyhedra-studio": {
      "command": "node",
      "args": ["/chemin/vers/polyhedra-studio/mcp/server.js"]
    }
  }
}
```

Lancement manuel : `npm run mcp`.

### Regénération du dataset JSON & vignettes (optionnel)

Si tu possèdes un miroir local de `dmccooey.com/polyhedra/` dans `public/dmccooey/polyhedra/` (gardé hors Git), tu peux regénérer `public/polyhedra-data/` avec :

```bash
node scripts/build-catalog.mjs
```

---

## Crédits & données géométriques

Les coordonnées géométriques des 792 polyèdres inclus dans `public/polyhedra-data/` proviennent du site [Visual Polyhedra](https://dmccooey.com/polyhedra/) de **David I. McCooey**, utilisées avec son aimable autorisation. Les références aux auteurs tiers sont affichées dans l'interface pour chaque polyèdre concerné, avec leurs liens, et toutes réunies sur une [page de crédits](public/credits.html).

Les photographies des lieux (`public/backgrounds/`) viennent de [Poly Haven](https://polyhaven.com/hdris), dans le domaine public (CC0) : Meadow 2 et Small Cathedral de Sergej Majboroda, Small Cave et Abandoned Greenhouse d'Andreas Mischok, Snowy Forest Path 01 d'Oliksiy Yakovlyev.
