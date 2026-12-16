# Étude : animer les modèles et les rendre sous Blender

**Conclusion.**

- **Le MCP de Blender : non.** Il sert à piloter un Blender ouvert à la main. Notre rendu tourne sans fenêtre, par un script,
  et il est reproductible. Le MCP n'y apporterait rien et ajouterait un risque (voir [plus bas](#1-le-mcp-de-blender)).
- **L'USD à la place du glTF : non, pas comme format de base.** Le glTF porte déjà toutes nos matières (verre, velours, bois…),
  et Three.js l'écrit. L'USD n'a pas d'écrivain côté Node, et il perd le lustre du tissu (`sheen`). On pourra l'ajouter plus
  tard **comme sortie supplémentaire**, pour livrer un fichier animé.
- **Pour animer : calculer chaque image avec le moteur Hedra, puis les rendre en boucle dans un seul Blender.** Cela marche
  pour les quatre animations voulues (position, couleur, hauteur d'extrusion, vrille), même quand le nombre de triangles
  change d'une image à l'autre. Une vidéo de 4 s (96 images) prend de 4 à 11 minutes selon le modèle.
- **Décidé (2026-12-14)** : on livre une vidéo, pour le rendu seulement ; le temps est une variable `t` ; « position » veut
  dire les paramètres d'une pièce (`outset`, `scale`, `height`), et aussi le polyèdre entier qui tourne sur lui-même face
  à la caméra. Voir les [décisions](#décisions).

Toutes les mesures ci-dessous ont été faites avec Blender 5.2.1 (Cycles, GPU) et le moteur actuel.

## Ce qu'il faut animer, et ce que ça demande

| Animation | Ce qui change | Difficulté |
|---|---|---|
| Rotation du polyèdre entier sur lui-même | une transformation d'objet | faible : le modèle n'est calculé qu'une fois |
| Position, échelle d'une pièce (`outset`, `scale`) | les sommets de la pièce bougent | comme la hauteur : on recalcule le modèle |
| Couleur | la matière d'un groupe de faces | faible, mais pas dans l'exporteur glTF de Three.js (voir ci-dessous) |
| Vrille (`twist`) | les sommets bougent, **les triangles restent les mêmes** | moyenne : l'interpolation linéaire déforme |
| Hauteur d'extrusion | les sommets bougent ; avec perçages ou gravures, **le nombre de triangles change** | la plus forte |

## Ce que j'ai mesuré

**Le glTF animé est bien importé par Blender 5.2.1.** J'ai fait un fichier de test à la main, avec quatre animations
(`translation`, `rotation`, `weights` pour les formes, et `KHR_animation_pointer` pour la couleur de matière). Les quatre
arrivent dans Blender, avec des valeurs justes aux images 1, 13, 25, 37 et 49. Blender range les formes en « shape keys ».
Une matière sans nom fait échouer l'import de la couleur animée, mais les nôtres en ont un.

**L'exporteur glTF de Three.js n'écrit pas la couleur animée.** Il ne sait animer que `scale`, `position`, `quaternion` et
les poids de formes (`PATH_PROPERTIES` dans `GLTFExporter.js`). Pour la couleur, il faudrait compléter le fichier à la
main, ou poser les clés dans le script Blender.

**La topologie n'est pas toujours stable.**

| Changement | Nombre de triangles |
|---|---|
| Cube, `extrude(height)` de 0,1e à 0,5e | 60, toujours |
| Cube, `extrude` avec `bevel` | 504, toujours |
| Cube, vrille de 0° à 50° | 300, toujours |
| Gravure `relief` ou `carve`, profondeur variable | 204, toujours |
| Fleurs, `twist` de 0° à 45° | 82 710, toujours |
| **Fleurs, `height` de 0,10e à 0,26e** | **de 71 058 à 82 710** |
| Jean, `height` de 0,10e à 0,25e | de 8 982 à 9 488 |

Les perçages (`begin(subtract)`) et les gravures traversantes sont calculés par Manifold *après* le moteur : c'est là que le
nombre de triangles peut changer. Les formes (morph targets) du glTF exigent un nombre de sommets constant.

**L'interpolation linéaire déforme une vrille.** Entre deux images clés, chaque sommet va tout droit de sa position de
départ à celle d'arrivée, alors qu'il devrait tourner. Écart maximal avec la vraie vrille, en pourcentage de la taille du
modèle :

| Vrille entre deux images clés | Écart maximal |
|---|---|
| 30° | 2,2 % |
| 90° | 18,8 % |
| 180° | 64,3 % |

Pour une vrille qui tourne beaucoup, il faut donc une forme par image, ce qui revient à calculer chaque image.

**L'USD gère la topologie variable.** Un fichier USD à la main, passant de 8 sommets et 6 faces à 6 sommets et 8 faces, est
importé par Blender avec un modificateur « Mesh Sequence Cache » créé tout seul : l'image 3 a bien 6 sommets.

**L'USD perd des matières.** J'ai importé trois GLB dans Blender, exporté chacun en USD par l'exporteur de Blender, puis
réimporté :

| Matière | Dans le GLB | Après l'USD |
|---|---|---|
| Verre (`transmission: 1`) | 1,0 | 1,0 |
| Bois (texture et relief) | oui | oui |
| **Velours (`sheen: 1`)** | **1,0** | **0,0** |

Et ce n'est que l'exporteur de Blender. Nous n'avons aucun écrivain USD en Node : il faudrait écrire le nôtre, avec
`UsdPreviewSurface`, qui n'a ni `sheen` ni `transmission`.

**Les coûts.**

| Étape | Temps par image |
|---|---|
| Moteur + Manifold, jean (9 000 triangles) | 0,07 s |
| Moteur + Manifold, fleurs (83 000 triangles) | 2 s |
| Moteur + Manifold, vitrail au plomb (188 000 triangles) | 4,5 s |
| Rendu Cycles, 1024², 32 échantillons, démarrage de Blender compris | 2,5 s |

Pour 96 images : 4 minutes (jean), 7 minutes (fleurs), 11 minutes (vitrail). Le rendu a été mesuré sur deux modèles simples (granit
et velours) : un modèle de 188 000 triangles sera plus long à rendre.

Blender sait écrire la vidéo lui-même (`FFMPEG` est compilé dedans), et `ffmpeg` est installé sur cette machine.

## 1. Le MCP de Blender

Il en existe plusieurs, dont [ahujasid/blender-mcp](https://github.com/ahujasid/blender-mcp). Le principe est le même :
un module dans Blender ouvre un port local, et un serveur MCP relaie les demandes d'un agent. L'outil central,
`execute_blender_code`, exécute du Python quelconque dans Blender. Leurs propres notices préviennent que c'est puissant et
risqué, et conseillent de sauvegarder avant.

**Pourquoi on n'en a pas besoin :**

- Notre rendu se lance sans fenêtre : `hedra build x.hedra --render x.png`. Il est reproductible et on peut le mettre dans
  un test ou un script.
- Le MCP demande un Blender **ouvert**, avec son état, ses fenêtres et son module à activer. Une animation de 96 images n'a
  rien à y gagner.
- Pour regarder le résultat, un rendu PNG suffit : c'est ce qu'on fait déjà.

**Ce qui pourrait servir plus tard :** laisser l'agent déclencher un rendu ou une animation. Il vaudrait mieux ajouter un
outil à notre propre serveur ([mcp/server.js](../mcp/server.js)), qui lance le même rendu sans fenêtre.

## 2. USD ou glTF ?

La question est en partie mal posée : les deux formats ne servent pas à la même chose.

- Le **glTF** décrit une scène avec ses matières. C'est ce qu'on envoie à Blender aujourd'hui.
- L'**USD** (et l'Alembic) sait surtout transporter une géométrie qui change au fil du temps.

| | glTF (GLB) | USD |
|---|---|---|
| Matières PBR : `sheen`, `transmission`, `volume`, `clearcoat`, `ior` | toutes écrites par Three.js et lues par Blender | `sheen` perdu ; pas d'écrivain en Node |
| Position, rotation | oui | oui |
| Couleur animée | oui, mais à compléter à la main (pointeur) | oui |
| Formes animées | oui, **nombre de sommets constant** | oui, **topologie libre** |
| Outils pour l'écrire | Three.js, déjà en place | à écrire |
| Autres logiciels | navigateurs, visionneuses, moteurs de jeu | Blender, Houdini, Omniverse, Apple |

**Verdict.** On garde le glTF pour la scène et les matières. L'USD n'a d'intérêt que si on veut **livrer** un fichier animé
à d'autres logiciels : on l'ajoutera alors comme une sortie de plus, pas comme le format de travail.

## 3. Ce que je propose

### Étape 1, la plus petite qui serve : le temps dans le langage, et un rendu image par image

**Faite le 2026-12-14.** Ce qui a été livré, et ce qui diffère de la proposition ci-dessous :

- `t` s'écrit dans un calcul (`0.1e + 0.3e * t`, avec `sin`, `cos`, `pi`…) ou dans les fonctions `linear`, `ease_in_out` (avec
  une fenêtre de temps facultative), `pingpong` et `wave`, couleurs comprises ([src/timeExpr.js](../src/timeExpr.js)).
- `ANIM::frames`, `ANIM::fps`, `ANIM::turn` (le tour sur soi, fait par Blender sans recalcul) et `ANIM::loop`.
- Blender écrit les images en PNG, et `ffmpeg` en fait la vidéo (.mp4, .webm, .gif) : le fond du thème est posé sur
  chaque image, ce que la sortie vidéo de Blender ne permet pas. Le `ffmpeg` de Fedora n'a pas x264 : OpenH264 le
  remplace.
- `--time` construit un STL, un GLB ou une image à un temps donné ; `--frames` et `--fps` remplacent `ANIM::*`.
- Mesuré : 1,3 s par image pour un cube (1024², 32 échantillons, GPU).
- Le studio montre `t = 0` ; l'éditeur visuel affiche une valeur animée telle qu'elle est écrite, sans la modifier.

- Une directive `ANIM::frames` et `ANIM::fps`, et une variable de temps (par exemple `t`, de 0 à 1) utilisable dans les
  paramètres : `height`, `twist`, `outset`, `scale`, `color`… Quelques fonctions simples : rampe, aller-retour, accélération.
  Les tirages au hasard (`rand`, `pick`, `spread`) dépendent de la graine, de la face et de l'opération, pas de la valeur
  des paramètres : vérifié, un `pick` ou un `spread` donne les mêmes couleurs quelle que soit la hauteur. Rien ne clignote
  d'une image à l'autre.
- `hedra build x.hedra --render x.mp4` : Node calcule le modèle de chaque image, l'écrit en GLB, et **un seul Blender**
  les importe, les rend et les efface à tour de rôle, puis écrit la vidéo. Peu importe que le nombre de triangles change.
- Position, couleur, hauteur et vrille sont alors traitées de la même façon : on recalcule le modèle.
- La rotation du polyèdre sur lui-même (par exemple un tour complet autour de la verticale, face à la caméra) est à part :
  Blender tourne l'objet image par image, sous un éclairage et une caméra fixes. Si rien d'autre ne bouge, le modèle n'est
  calculé et importé qu'une fois, et seul le rendu compte (environ 2,5 s par image).

Limites : pas de flou de mouvement (chaque image est un modèle fixe) et pas de `.blend` animé à rouvrir.

### Étape 2 : voir avant de rendre

Un curseur de temps dans le studio, avec le même calcul. Quand la topologie est stable, on peut ne mettre à jour que les
sommets.

**Faite le 2026-12-14, allégée.** Le bouton ▶ Film (voir [films-notes-outil.md](films-notes-outil.md)) calcule déjà tout
le film dans le navigateur en quelques secondes. Il restait :

- **un curseur de temps** sous la vue, pour un modèle animé seulement. Il garde son instant quand le code change, et la
  vue, les statistiques et les exports suivent cet instant. Il revient à 0 pour le modèle animé suivant ;
- **son bouton ▶**, qui joue l'animation dans la vraie vue 3D, à sa vitesse (`ANIM::frames`, `ANIM::fps`), avec
  `ANIM::turn`, en boucle avec `ANIM::loop`. Chaque image se calcule à la volée, et un modèle lourd en saute. On peut
  tourner autour du modèle pendant la lecture. Mesuré : une animation de 5 s se joue en 5,7 s en rendu logiciel.

Pas fait : la mise à jour des seuls sommets quand la topologie ne change pas. Le recalcul complet suffit pour l'instant.
Le studio montre toujours `t = 0` au chargement, comme la ligne de commande et le MCP.

### Étape 3, pas prévue : un fichier animé à livrer

On livre une vidéo (voir les [décisions](#décisions)) ; cette étape reste notée au cas où.

Un `.blend` avec de vraies clés : transformations et couleurs en clés, et la géométrie en formes (une par image) quand la
topologie est stable. Sinon, un USD en séquence de maillages. C'est là, et là seulement, que l'USD devient utile.

### Étape 4 : animer les lumières (faite le 2026-12-15)

Leur direction, leur intensité (0 les éteint) et leur couleur : voir « La suite », plus bas.

## Décisions

Prises le 2026-12-14, en réponse aux questions ouvertes.

1. **« Position » veut dire les paramètres d'une pièce** : l'`outset` d'une face, son échelle (`scale`), sa hauteur
   (`height`). On recalcule le modèle à chaque image, et il n'y a pas à garder des pièces à part de la fusion par
   Manifold. **Et le polyèdre entier doit pouvoir tourner sur lui-même face à la caméra** : c'est le seul déplacement
   d'objet, fait par Blender, sans recalcul ; la lumière et la caméra restent fixes, ce qui le distingue d'une caméra qui
   tourne autour (`CAMERA::azimuth` animé).
2. **Le temps est une variable `t`** (de 0 à 1). Les images clés viendront plus tard, si le besoin s'en fait sentir.
3. **On livre une vidéo.** L'étape 1 suffit ; le fichier animé à retoucher (étape 3) n'est pas prévu.
4. **L'animation sert au rendu.** Un modèle non étanche sur une image ne gêne pas ; l'export STL et l'impression ne
   concernent pas l'animation. Les messages le diront.
5. **La taille des fichiers temporaires n'a pas d'importance** (environ 135 Mo pour 96 images, effacés à la fin) : on ne
   cherche pas à la réduire.

## Le lot du 2026-12-14 : un film pour chaque modèle

Les 122 exemples et sauvegardes ont été rendus en film, hors du dépôt, par un script qui anime le programme analysé
(prototype d'un « film standard » sans rien écrire). Ce que chaque film anime : [films-bilan.md](films-bilan.md). Ce que
ce lot demande à l'outil, et la recette pour le film standard : [films-notes-outil.md](films-notes-outil.md).

## Le film standard écrit en code (2026-12-14)

La recette du film standard ([src/standardFilm.js](../src/standardFilm.js)) n'anime plus le programme analysé image par
image : elle écrit un programme Hedra animé, que le bouton ▶ Film joue et que **✎ Code du film**, dans le lecteur, met
dans le code du modèle pour le modifier à la main (le bandeau Annuler le défait). Il a fallu, dans le langage :

- un tirage dans une expression de temps : `rand(1.2e, 2.8e) * ease_in_out(0.02, 1, 0, 0.4)`, tiré comme il le serait seul
  (le film finit donc exactement sur le modèle), le même tirage écrit deux fois donnant le même nombre ;
- `ANIM::hue`, qui tourne la teinte de toutes les couleurs, comme `ANIM::turn` tourne le modèle ;
- le temps dans les matières (`MATERIAL::x = wood: ease_in_out(0, 1, 0.15, 0.75)`) ;
- une extrusion réduite à rien (hauteur, débord et biseau nuls) qui ne construit rien : le prisme d'assemblage des
  modèles plats se referme ainsi sans laisser de trace.

Vérifié sur les 91 exemples sans animation propre : relu, le code du film finit sur le modèle exact et donne à chaque
instant la même image que le bouton. Au passage, la pyramide ne perd plus son `steps` à la réécriture du code.

## La suite : la caméra, les lumières et l'étirement du polyèdre (prévu le 2026-12-15)

Les échelles d'une extrusion selon les deux axes de la face (`scaleX`, `scaleY`) prennent déjà une expression de `t`.
Ne prenaient encore qu'un nombre fixe, parce que leur ligne était lue jusqu'au premier espace :

1. **La caméra** : `CAMERA::azimuth`, `elevation`, `distance`, `roll` et `target`, pour une caméra qui tourne autour du
   modèle ou s'en approche (à distinguer d'`ANIM::turn`, où le modèle tourne et la lumière reste fixe).
   **Faite le 2026-12-15**, `fov` compris. La vue (curseur et ▶), ▶ Film et le rendu Blender la suivent. Avec
   `CAMERA::target = auto`, le milieu du modèle n'est mesuré qu'une fois : sur la première image dans Blender, sur la
   première et la dernière dans ▶ Film, à l'instant affiché dans la vue. Un modèle posé ou suspendu garde le cadrage de
   sa pose dans le studio.
2. **Les lumières** (`LIGHT::*`) : intensité, direction, couleur. **Faites le 2026-12-15**, pour les deux lampes. Quand
   la lampe principale tourne, son reflet dans les métaux et le verre tourne avec elle : la vue recalcule alors le
   décor réfléchi à chaque image. Ce décor ne s'éteint pas avec les lampes ; pour une vraie nuit, c'est
   `--lighting night`.
3. **L'étirement du polyèdre entier** : `POLYHEDRA::scale = 1, ease_in_out(0.3, 1), 1`, pour un polyèdre qui se déplie selon un
   axe de la scène. **Fait le 2026-12-15.** Chaque nombre reste entre 0,05 et 20. Une règle orientée (`up`, `side`) suit
   les faces étirées : une face inclinée peut changer de règle en cours d'animation.

Pistes à voir ensuite : l'opacité des matières, le socle (hauteur, couleur), l'arrière-plan.

Comment : lire la ligne jusqu'au bout, comme `ANIM::turn`, et résoudre l'expression dans `programAtTime`
([src/timeExpr.js](../src/timeExpr.js)) ; la caméra et les lumières doivent aussi suivre le temps dans la vue 3D (curseur
du temps, ▶) et dans le rendu en ligne de commande. Puis la référence, l'aide-mémoire, le guide MCP, le manuel, les
infobulles et les 10 langues.

Ensuite, **un rendu par tracé de chemins dans le navigateur**, avec
[three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) (WebGL 2, sur three-mesh-bvh) : il lit les
`MeshStandardMaterial` et `MeshPhysicalMaterial` du studio tels quels, et rend juste le verre vu à travers du verre
(que `createVeilMaterial`, dans [src/materials.js](../src/materials.js), ne fait qu'imiter), les reflets entre pièces et
les ombres douces. Essai dans une branche : une image fixe d'abord (un bouton « Rendu photo » qui s'affine sous les yeux),
puis les films, en option, car il faut quelques secondes par image sur une bonne carte graphique (et il est inutilisable
sans carte graphique, donc dans les tests headless). Le projet est en version 0.0.x : son interface peut changer.

**L'image fixe est faite le 2026-12-15** : bouton **◉ Photo** ([src/photoRender.js](../src/photoRender.js)), chargé au premier
clic. Mesuré sur une puce intégrée (Intel Arc Pro 140T), en 698 × 1280 : une vingtaine de secondes de préparation la
première fois (compilation des shaders), 0,4 s ensuite ; 300 échantillons en moins de 20 s pour un modèle opaque, environ
une minute pour du verre empilé. Ce qu'il a fallu :

- rester en **0.0.23**, la dernière version pour three 0.172 (ce n'est plus le cas, voir plus bas) ;
- donner au décor du studio la forme d'un panorama, avec la lumière d'ambiance dedans, et aux lampes celle de panneaux ;
- changer deux lignes du shader pour le fond vu à travers le verre, et teinter le verre comme Blender (racine carrée de la
  couleur à chaque traversée).

**Passage à WebGPU le 2026-12-15** : three 0.187, three-gpu-pathtracer 0.0.31 et three-mesh-bvh 0.10.1. Le traceur n'existe plus
en WebGL : la photo demande WebGPU, la vue reste en WebGL. La photo et le rendu Blender n'ont plus à donner le même verre ;
les deux retouches du shader et la racine carrée ci-dessus ont donc disparu, et le verre montre le studio derrière lui, teinté
par sa couleur. Les mesures ci-dessus datent de la version WebGL.

Le même jour, un débruiteur (Open Image Denoise, [public/denoise/](../public/denoise/)) : 64 échantillons suffisent alors, au lieu
de 300. `PHOTO::samples` les règle ; les films auront leur propre espace, `FILM::`, car ils en voudront sans doute moins par image.

**Les films sont faits le 2026-12-16** : bouton **◉ Qualité photo** du lecteur de film (`createFilmTracer`, dans
[src/photoRender.js](../src/photoRender.js)). Un seul traceur reçoit une scène nouvelle à chaque image. Mesuré avec 32 échantillons,
en 720 × 720, un cube de verre dans la chapelle : 1,3 à 2 s par image, débruitage compris. Le traceur garde le même grain d'une
image à l'autre : une table immobile varie de 0,2 %, sans scintillement visible. `FILM::samples` règle les échantillons.
