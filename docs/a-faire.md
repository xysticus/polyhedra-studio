# À faire : plus de liberté créative

Relevé le 2026-12-13, en modélisant des sujets variés (Lune et module lunaire, ville de nuit, forêt et clairière, forêt en
automne, rascasse) : ce qui a manqué, ce qui a échoué sans message, ce qu'il a fallu contourner. Par ordre d'importance.

Chaque point se termine avec sa documentation, ses infobulles et ses traductions (voir
[regles-de-conception.md](regles-de-conception.md)).

## 1. Déformer le solide de départ

- [x] Une directive pour étirer le polyèdre selon chaque axe, par exemple `POLYHEDRA::scale = 1, 0.7, 2.5`.

Aujourd'hui, un sujet allongé oblige à trouver un solide qui l'est déjà. La rascasse est partie de la pyramide
pentagonale allongée (J9), et l'avant de son corps reste une boîte à pans. Étirer ouvrirait les animaux, les véhicules,
les bâtiments, les vases, les œufs.

Fait le 2026-12-13. L'étirement suit les axes de la scène, après `stand` : la face posée reste à plat. Les règles
orientées suivent les faces étirées ; `e` et les classes de longueur (`len`) restent celles du solide non étiré, `a`
suit la face étirée. Le STL garde son diamètre de sphère englobante. Le cadrage suit avec `CAMERA::target = auto` (point 6).

## 2. Des erreurs qui ne disent rien

Trois opérations échouent sans message. Il faut les corriger, ou au moins le dire.

- [x] Deux `engrave` à la suite sur une face (relief, puis creux) : seul le premier s'applique. Il faudrait les deux, par
  exemple pour un cratère avec son rebord. Fait le 2026-12-13 : le creux entaille aussi le relief posé avant lui.
- [x] Après un `extrude(outset: …)`, les opérations suivantes de la règle disparaissent. Il faudrait qu'elles continuent
  sur le dessus de l'extrusion, ou un message. Fait le 2026-12-13 : après toute extrusion détachée (`outset`, `anchor`,
  `bevel`, `round`, `baseScale`…), la suite continue sur son dessus, sans toucher à la face. Dans un `begin()`, rien ne
  change : chaque opération repart de la face. L'exemple des plaques à tenons et les modèles `tenons_technic` ont perdu
  leur `outset` de rattrapage.
- [x] `corners(stretch: …)` étire les sphères à plat, le long de la face, et non selon la normale. Pour des pieds ou des
  piquets, il faudrait étirer selon la normale ; documenter le sens dans tous les cas. Vérifié le 2026-12-13 : l'étirement
  suit déjà la normale de chaque face ; l'impression contraire vient des sphères des faces voisines, qui partagent le coin.
  Le sens est maintenant documenté, avec l'`outset` qui sort la sphère à moitié enfoncée.

## 3. Gonfler les faces : du dôme à la calotte d'ellipsoïde

- [x] Une opération qui bombe une face, en épousant son contour.

`round` sur une pyramide n'arrondit que ses arêtes : les chapeaux de champignons, les houppiers et la tête du poisson
restent des pyramides à pans.

Au-delà du dôme, aller jusqu'à la calotte d'ellipsoïde, pour faire « gonfler » une face avec beaucoup de liberté :

- la hauteur de la calotte (`height`, en `e` ou `a`) ;
- le profil, de la calotte sphérique à l'ellipsoïde plus ou moins aplati ou pointu ;
- éventuellement un renflement qui déborde du contour (le chapeau d'un champignon), ou un creux (une hauteur négative) ;
- la finesse du maillage (`steps`) ;
- `color`, `stepColor`, et la suite des opérations sur le sommet, comme pour `extrude`.

À étudier : la subdivision d'un contour quelconque (concave, étoilé), le raccord étanche avec la face d'origine pour
Manifold, et le rendu lissé.

Fait le 2026-12-13 : `dome(height, profile, overhang, circle, top, steps, color, stepColor)`. Le dôme est un solide fermé
à part, posé sur la face, lissé à l'affichage. Ses anneaux sont le contour (côtés découpés en points) réduit vers le
centre selon une superellipse (`profile` : 2 = ellipsoïde, moins = pointu, plus = aplati) et rapproché d'un cercle en
montant (`circle`). `overhang` le fait déborder (chapeau de champignon, à poser sur une extrusion), `top` laisse un plateau
sur lequel la suite continue ; en pointe, rien ne suit. Une hauteur négative creuse la face : le creux s'arrête à 2 % des
côtés, pour ne pas laisser de rebord d'épaisseur nulle ; sur des faces voisines, des creux profonds détachent les arêtes
(un `inset` d'abord). Sur une face étoilée, le dôme suit le contour rempli de l'étoile, comme `extrude`. `slope` donne l'angle au bord (90 = droit) :
le dôme n'est alors que le haut de la superellipse, pour une face à peine gonflée, comme sous pression ; une grande hauteur
ne permet pas une pente très faible (un dôme bombé ne descend pas sous environ atan(2·hauteur/rayon)). Reste : un creux
rendu à facettes (Manifold perd le lissage), et un contour très concave qui ne serait pas étoilé autour de son centre.

## 4. Semer des éléments sur une face

- [x] Une opération `scatter(count: 7, radius: …)` qui pose des sphères, des cônes ou des petites extrusions à des
  positions tirées au hasard avec la `seed`, sans qu'ils se chevauchent.

`corners()` place toujours six objets, aux coins. Semer donnerait des forêts plus denses, des fleurs éparses, des
cratérettes, des fenêtres, des verrues.

Fait le 2026-12-13 : `scatter(form, count, radius, height, sides, stretch, scale, outset, seed, color)`, avec quatre
formes (`sphere`, `cone`, `cylinder`, `dome`). Chaque place est tirée n'importe où sur la face et gardée si elle n'est
trop près ni des autres ni du bord ; l'écart minimal baisse quand la face est trop pleine : toujours `count` pièces, sans
chevauchement tant que la face a la place, et sans motif régulier (le « meilleur candidat » du début, avec sa
relaxation, donnait les mêmes figures symétriques sur chaque face). Chaque pièce tire ses propres `rand()` et `pick()`. Les places ne dépendent que de la face, de
`count` et de `seed` : deux `scatter` pareils sur ces points font des troncs puis des houppiers. Une hauteur négative
creuse (cratères, fenêtres). Reste : semer une forme `shape` de l'utilisateur plutôt qu'une forme simple, et le contrôle
des triangles qui se croisent, qui voit parfois deux aiguilles minuscules laissées par Manifold au bord d'un trou.

## 5. Des formes plates : nageoires, ailes, pétales

- [x] Une mise à l'échelle différente selon les deux axes de la face sur `extrude` (par exemple `scaleX`, `scaleY`).

`extrude` rétrécit pareil dans toutes les directions : la queue de la rascasse est un cône évasé, pas une nageoire plate.
Une mise à l'échelle par axe suffirait pour une vraie nageoire, une aile ou une lame.

Fait le 2026-12-13 : `scaleX` et `scaleY` sur `extrude` et `twist` (règles de faces), à la place de `scale` sur chaque
axe. x est l'horizontale de la face (l'axe x de la scène sur une face à plat), y monte le long de la face. Les axes
tournent avec `roll` et avec la vrille, qui tord une lame d'un bloc. Sur la peau comme pour les extrusions à part, en
marches et pour le dessus où la suite continue. Les longueurs relatives (`0.1e`) se comptent sur l'apothème, comme pour
`scale`.

## 6. Le cadrage automatique

- [x] Un bouton « Recentrer », ou `CAMERA::target = auto`, qui vise le centre de la boîte englobante de ce qui a été
  construit, et non l'origine du solide.

La caméra vise l'origine du polyèdre. Quand une règle construit loin d'elle (la queue de la rascasse), le modèle sort du
cadre, dans la vue comme au rendu.

Fait le 2026-12-13 : les deux. `CAMERA::target = auto` vise le centre de la boîte englobante de ce qui est affiché (pose
et socle compris, pas le fil de suspension) et, sans `CAMERA::distance`, recule juste assez pour que la sphère qui
contient le modèle tienne dans le champ (10 % de marge, le champ horizontal compte pour une image haute). La vue le
prend au chargement, et la commande `hedra` pour le GLB et le rendu Blender. Le bouton `⌖ Recentrer`, dans la barre de
la vue, fait de même en gardant l'angle de vue.

## Plus petit

- [x] Le guide du serveur MCP (`hedra_syntax_guide`, dans [mcp/server.js](../mcp/server.js)) ne mentionne pas le
  sélecteur `face(n: 5)`, qui vise une face par son numéro. Il aurait réglé le placement du module lunaire. Fait le
  2026-12-13 : le guide le mentionnait déjà, mais un agent n'avait aucun moyen de trouver le numéro voulu.
  `get_polyhedron_topology` donne maintenant, avec `faces: true`, chaque face avec son numéro, son type, son centre et
  sa normale (filtre `kind`), et prend le code pour les placer comme dans sa scène (`stand`, `scale`) ; le guide le dit.
- [x] Les couleurs du studio et celles du rendu diffèrent : la transformation AgX de Blender rend pastel les tons très
  saturés (les rouges d'une forêt d'automne). Un aperçu « couleurs du rendu » dans la vue éviterait la surprise. Fait le
  2026-12-13 : la case « Couleurs du rendu » de la vue passe du tone mapping ACES Filmic à l'AgX de three.js (celui de
  Blender, d'après Filament), exposition 1,3. Mesuré sur un nuancier : #D62828 sort #c5051e en ACES, #bf4d44 en AgX,
  #d64e41 au rendu. La lumière de la vue reste celle du studio : les teintes suivent, pas tous les reflets. Renommée
  « Tons doux (AgX) » le 2026-12-15 : elle vaut aussi pour la photo et le film, et n'annonce pas l'aspect du verre.
- [x] L'éclairage de nuit (`--lighting night`) n'existe qu'au rendu Blender. Un aperçu de nuit dans la vue permettrait de
  régler les matières émissives sans faire de rendu. Fait le 2026-12-13 : la case « Nuit » de la vue baisse les lampes
  comme le rendu (4 %, en clair de lune), le ciel et les reflets (8 %). La lumière des matières émissives, que la vue ne
  trace pas, passe par au plus 12 lampes ponctuelles placées devant les groupes de surfaces qui brillent (k-means,
  [nightLights.js](../src/nightLights.js)), de leur couleur, d'une puissance qui suit leur aire et leur `emissive`
  (gain réglé sur un rendu de nuit de la ville). Pas d'ombres : les teintes et l'ambiance, pas tous les détails.

# À reprendre : idées du 2026-12-16

Notées en fin de séance, sans ordre décidé. On ne continue pas forcément par les animations.

## Le concepteur

- [x] **Mettre en réserve les règles sans effet**, comme le volet Code le fait déjà
  ([ruleReserve.js](../src/ruleReserve.js)) : celles qui ne visent aucun élément du polyèdre courant. Fait le 2026-12-16 :
  un bloc replié « En réserve (n) » à la fin des sections Faces, Arêtes et Sommets, à la place du badge « inactif » ; le
  nombre de règles d'une section ne compte plus que celles qui agissent.
- [x] **Clarifier la règle couleur.** On voit un carré et un code RVB (`#rrggbb`), mais pas le code teinte, saturation,
  luminosité, et le sélecteur du navigateur est en RVB. À savoir avant de commencer : le langage et les curseurs emploient
  HSB (`hsb(…)`, le HSV de Blender), pas HSL. Les curseurs HSB existent, derrière un bouton. Fait le 2026-12-16 : le code
  `hsb(…)` s'affiche sous le code RVB, et le carré ouvre un disque HSB avec sa barre, comme dans Blender, et trois curseurs (le sélecteur du navigateur est un bouton dessous).
  Les réglages relatifs, qui portaient les mêmes noms que les curseurs, sont dans un groupe à part, « Décaler cette
  couleur », avec la couleur avant et après. « TSL », qui veut plutôt dire HSL en français, s'écrit maintenant « HSB ».
- [x] **Expliquer `chroma`** à l'utilisateur, et sa différence avec `sat` ([colorAdjust.js](../src/colorAdjust.js)). Voir ensuite
  si l'interface doit mieux le dire. Fait le 2026-12-16 : dans l'infobulle et dans le manuel.
- [x] **Distinguer les définitions communes** (palettes, matières, formes) des règles de faces, d'arêtes et de sommets placées
  dessous : un fond différent, ou autre chose. Fait le 2026-12-16 : le plan a deux parties titrées, « Définitions » sur fond
  violet et « Règles » ; chaque définition dit quelles règles l'utilisent ([definitions.js](../src/definitions.js)).
- [x] **Les matières semblent se régler en deux fois.** À regarder ensemble : sans doute la matière nommée, dans les
  définitions communes, et l'opération matière d'une règle. Fait le 2026-12-16 : c'était bien cela. Les deux restent, car
  leur portée diffère, et l'interface le dit : la définition change la matière partout, « Modifier pour cette utilisation » ne
  change que l'opération, en partant des valeurs héritées de la matière. Un bouton mène de la règle à la définition, et un menu de la définition donne la matière à une règle.

## De plus gros sujets

- [x] **Le morphisme et le patron** (déplier le polyèdre) : étudiés dans
  [etude-morphisme-et-squelette.md](etude-morphisme-et-squelette.md).
  - [x] Le morphisme, le 2026-12-16 : `POLYHEDRA::morph = Octahedron, t`, par troncature vers le dual ou par mélange de deux
    polyèdres convexes ([morph.js](../src/morph.js)), avec son menu dans le concepteur.
  - [x] Le patron, le 2026-12-16 : `POLYHEDRA::unfold = t` ouvre le polyèdre à plat, chaque face emportant sa décoration
    ([unfold.js](../src/unfold.js)), avec sa case « Déplier » dans le concepteur.
- [x] **Le socle et la table** (le sol) : le socle comme une règle, avec les mêmes possibilités qu'une face, la table avec sa
  matière, et des modèles tout faits pour les deux. Étudié le 2026-12-16 dans
  [etude-socle-et-table.md](etude-socle-et-table.md).
  - [x] Le langage et la géométrie, le 2026-12-16 : blocs `socle(…) { … }` et `table { … }`, dans la vue et tous les exports.
  - [x] La vue, le 2026-12-16 : l'ombre, le bord de la table fondu dans le décor, le bois en planches aux veines plus fines ; la
    table est la même dans ◉ Photo et Blender.
  - [x] Le concepteur, le 2026-12-16 : la partie « Support », avec dix socles et seize tables tout faits, en vignettes.
- [ ] **De vrais fonds**, au-delà du jour et de la nuit : nuit étoilée, clairière, fond marin, cathédrale, cave, serre, véranda…
  Ce sont des *skybox*, ou images panoramiques HDRI, qui éclairent aussi le modèle et s'y reflètent. À étudier : les licences
  des images, leur poids, des fonds calculés plutôt que photographiés, et la même image dans la vue, ◉ Photo et Blender.
  Étudié le 2026-12-16 dans [etude-fonds.md](etude-fonds.md).
  - [x] Cinq lieux photographiés, le 2026-12-16 : `BACKGROUND::place`, `turn`, `light` et `blur`
    ([backgrounds.js](../src/backgrounds.js)), dans la vue, le film, ◉ Photo et Blender ; la table y est ronde, à bord net.
  - [x] L'ombre, le 2026-12-16 ([placeShadow.js](../src/placeShadow.js)) : dans la vue, le soleil du lieu devient une lampe, et
    l'ombre de la table se calcule en suivant la lumière depuis 128 directions ; sur un socle sans table, l'ombre est sur le
    sol du lieu, dans la vue, ◉ Photo et Blender.
  - [x] N'importe quel panorama de Poly Haven par son adresse : téléchargé à la demande, la force de sa lumière estimée
    ([polyhaven.js](../src/polyhaven.js) dans la vue, [places.py](../scripts/places.py) dans Blender).
  - [x] Des tables qui ne flottent plus : ronde sur un pied, dont l'ombre est au sol, ou `table(wide)`, sur toute la largeur, ou `table(straight)`, à bord droit ; `edge` éloigne le bord.
  - [ ] Les fonds calculés : nuit étoilée, mer. Poly Haven a des ciels de nuit : voir d'abord s'ils suffisent.
  - [x] Le concepteur, le 2026-12-16 : la partie « Décor », avec les lieux en vignettes, et leurs réglages à droite.
- [ ] **Les animations** (la suite choisie le 2026-12-17, à faire en premier) : les images clés (`keys(moment: valeur, …)`, proposées le 2026-12-16, pas encore décidées), la vue de
  toutes les pistes, un début et une fin pour `wave` et `pingpong`.
- [ ] **Partager un polyèdre et son film par un lien** (idée du 2026-12-17) : tout le programme est dans l'adresse, sans compte ni
  serveur ; celui qui ouvre le lien voit le modèle dans le studio et peut lancer son film, recalculé chez lui.
  À étudier :
  - le programme compressé (`CompressionStream`, puis base64 pour adresses), placé après le `#` : le navigateur n'envoie pas cette
    partie au serveur ;
  - la longueur du lien : mesurée sur les 72 exemples `.hedra` du dépôt, le programme compressé fait de 175 à 846 caractères, la
    moitié sous 420 ; un lien court, donc. À essayer dans les messageries ;
  - ce que le programme ne contient pas (réglages de la vue, thème) : le mettre dans le lien ou l'écrire dans le code ;
  - à l'ouverture, ne pas écraser le travail en cours de celui qui reçoit le lien ; un lien abîmé ou d'une version plus récente
    donne un message clair ; un numéro de version au début du lien ;
  - un bouton « Copier le lien », et peut-être une ouverture directe sur le film ;
  - le lien mène au studio publié sur GitHub Pages, même quand on le copie depuis un studio local.
