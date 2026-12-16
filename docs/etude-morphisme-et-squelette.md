# Étude : morphisme entre polyèdres, squelette et mouvements articulés

**Conclusion.**

- **Le morphisme est faisable, avec trois techniques qui se complètent.** Pas besoin d'un morphisme général (c'est un problème
  de recherche, voir plus bas) : les polyèdres convexes en ont de simples et exacts.
  1. **La troncature continue** mène un polyèdre à son dual en passant par le polyèdre « rectifié » (cube, cuboctaèdre,
     octaèdre). Elle est exacte et garde un nombre de sommets constant. Je n'ai pas encore construit l'animation, mais ses points
     d'arrivée sont vérifiés sur 7 polyèdres du catalogue.
  2. **La somme de Minkowski** relie **n'importe quelles deux formes convexes**. Entre 0 et 1, la forme garde le même nombre de
     faces (26 entre le cube et l'octaèdre). Une forme se calcule en moins d'une milliseconde.
  3. **L'interpolation sommet par sommet** vaut entre les *variantes* d'un même polyèdre (276 paires dans le catalogue), mais
     les faces se gauchissent dans la moitié des cas.
- **Blender ne sait pas morpher deux maillages de tailles différentes** (ses « shape keys » exigent le même nombre de
  sommets). On garde donc la voie de [l'étude des animations](etude-animations.md) : recalculer le modèle à chaque image.
- **Le squelette existe déjà : c'est le graphe des arêtes.** Dans le GLB, chaque arête (`edge_n`), chaque sphère de sommet
  (`vertex_n`) et chaque pièce détachée (`solid_n`) est un objet à part. Des pièces rigides articulées n'ont besoin d'aucun
  « skinning » : de simples transformations d'objets suffisent.
- **Se déplier est possible pour tous les polyèdres convexes testés** (274 sur 274), mais on ne sait pas le prouver en général
  (problème de Dürer, ouvert).
- **Se déployer** (Jitterbug, Hoberman) est une autre famille : des mécanismes à un seul degré de liberté, faisables mais plus
  exigeants.

Je n'ai lu que les résumés des résultats de recherche, pas les articles en entier. Les mesures, elles, sont les miennes, faites
sur le catalogue du studio.

## 1. Le morphisme

### Le problème, et ce qui existe

Passer d'une forme à une autre demande une **correspondance** : quel sommet va où. Quand les deux polyèdres n'ont ni le même
nombre de sommets ni les mêmes faces, c'est le cœur de la difficulté. Les travaux existants :

- projeter les deux formes sur une sphère et fusionner leurs découpages de faces
  ([projet de Cornell](https://www.cs.cornell.edu/suwatch/3DMorph2.html)) ;
- ajouter des sommets et des faces aux deux modèles jusqu'à une topologie commune, ou égaliser le nombre de faces avec des
  faces dégénérées ;
- traiter le polyèdre comme un graphe de faces et interpoler des paramètres propres (angles dièdres, longueurs d'arêtes), sans
  correspondance un pour un
  ([Interpolating polyhedral models using intrinsic shape parameters](https://i.cs.hku.hk/GraphicsGroup/publications/pdf/Interpolating%20polyhedral%20models%20using%20intrinsic%20shape%20parameters.pdf)) ;
- l'état de l'art est résumé par Alexa (« Recent advances in mesh morphing »). Une thèse relève que passer d'un nombre de
  polygones à un autre, avec changement de topologie, a été peu étudié.

Rien de cela n'est simple à mettre en place, ni utile pour des polyèdres convexes, qui ont mieux.

### Les trois techniques retenues

| Technique | Marche pour | Ce qui reste constant | Coût |
|---|---|---|---|
| **A. Troncature continue** | un polyèdre et son dual | 24 sommets entre le cube et l'octaèdre | quelques lignes |
| **B. Somme de Minkowski** | **toute paire de convexes** | le nombre de faces, de 0 à 1 exclus | une enveloppe convexe (déjà dans le code) |
| **C. Sommet par sommet** | des variantes du même polyèdre | tout (même maillage) | trivial |

**A. La troncature continue.** On coupe chaque sommet à une fraction `s` de ses arêtes. À `s = 0` on a le polyèdre de départ ;
à `s = 1` chaque sommet est arrivé au point où son arête touche la sphère tangente à toutes les arêtes : c'est le polyèdre
*rectifié*. Le même polyèdre rectifié est atteint depuis le dual. On enchaîne donc deux troncatures : **cube, cuboctaèdre,
octaèdre**, et de même **dodécaèdre, icosidodécaèdre, icosaèdre**. À l'arrivée, les deux formes coïncident exactement : on
change de maillage à cet instant sans que rien ne bouge
([troncature](https://en.wikipedia.org/wiki/Truncation_(geometry)), [notation de Conway](https://www.wikipedia.org/wiki/Kis_operator)).

*Mesuré.* Pour qu'un polyèdre et son dual partagent ce point d'arrivée, il faut que toutes les arêtes touchent une même
sphère, et que le dual par polarité touche cette sphère aux mêmes points :

| Polyèdre | Écart des rayons de tangence | Écart des points de tangence, polyèdre et dual |
|---|---|---|
| Cube | 0 | 2·10⁻¹⁶ |
| Dodécaèdre | 3·10⁻⁹ | 4·10⁻⁸ |
| Icosaèdre | 4·10⁻⁹ | 7·10⁻⁹ |
| Octaèdre tronqué | 8·10⁻¹⁶ | 2·10⁻¹⁵ |
| Cuboctaèdre | 4·10⁻¹⁶ | 5·10⁻¹⁶ |
| Icosaèdre tronqué | 2·10⁻⁸ | 1·10⁻⁷ |
| Icosidodécaèdre | 2·10⁻⁹ | 2·10⁻⁸ |

Les points d'arrivée coïncident donc pour toute la famille de Platon, d'Archimède et de Catalan (les Catalan sont les duals
des Archimède). Le nombre de sommets constant (8 × 3 = 6 × 4 = 24 entre le cube et l'octaèdre) vient du raisonnement, pas d'un essai. Le dual qu'utilise déjà le studio
(`computeDual`, par polarité) convient, à un détail près : il remet le rayon à 1, ce qu'il faudra éviter pour ce calcul.

**B. La somme de Minkowski.** La forme à l'instant `t` est la combinaison `(1 − t) A ⊕ t B` : l'enveloppe convexe de tous les
points `(1 − t) a + t b`. Elle ne demande aucune correspondance. Pour des formes convexes, la topologie des formes
intermédiaires ne change pas
([Galin, Blob metamorphosis](https://perso.liris.cnrs.fr/eric.galin/Articles/1996-blob-morphing-frame.pdf) ;
[cours de Tel-Aviv](https://www.cgl.cs.tau.ac.il/wp-content/uploads/2005/01/assign3.pdf)).

*Mesuré*, avec l'enveloppe convexe de Three.js (déjà utilisée par le solveur de pose), sur 11 valeurs de `t` :

| De → à | Faces de `t = 0` à `t = 1` | Temps par forme |
|---|---|---|
| Cube → octaèdre | 6, puis **26** de 0,1 à 0,9, puis 8 | 0,5 ms |
| Dodécaèdre → icosaèdre | 12, puis **62**, puis 20 | 0,6 ms |
| Tétraèdre → cube | 4, puis **10**, puis 6 | < 0,1 ms |

Le nombre de faces saute au bord (6 puis 26) : de petites faces apparaissent dès que `t` quitte 0. La forme, elle, est
continue. Pour d'autres paires, comme icosaèdre → cube, les comptes de sommets bougent un peu : des plans presque confondus
sont fusionnés ou non selon la tolérance.

**C. Sommet par sommet.** Le catalogue contient 79 familles de variantes (par exemple
`CanonicalTruncatedTruncatedOctahedron` et `EqualEdgeTruncatedTruncatedOctahedron`). Sur 288 paires, **276 ont exactement
les mêmes faces, sommet pour sommet** : on peut les interpoler directement. Mais à mi-chemin :

| Planéité des faces (écart au plan, en part de l'arête moyenne) | Paires |
|---|---|
| ≤ 10⁻⁶ (plates) | 106 |
| ≤ 10⁻³ | 8 |
| ≤ 1 % | 32 |
| **> 1 % (gauchies)** | **130** |

Les faces gauchies se rendent bien, mais ne conviennent plus aux opérations du langage, qui supposent des faces plates
(`extrude`, `frame`…).

### Le piège des règles

Le langage choisit la règle d'une face par son nombre de côtés : `face(4)`, `face(*)`. Quand on morphe le polyèdre de base, les
faces apparaissent, disparaissent et changent de forme, donc **les règles s'appliquent à d'autres faces d'une image à l'autre**.
Deux conséquences :

- **Les petites faces.** Une face presque nulle (voir B, près de `t = 0`) reçoit la même règle qu'une grande. Une extrusion de
  `0.2e` (une longueur relative à l'arête moyenne) sur une face minuscule donnerait sans doute une pointe disproportionnée :
  à vérifier. Il faudra une façon d'ignorer les faces trop petites
  (un sélecteur, ou un seuil sur l'aire).
- **Les règles par type** (`face(4)`) deviennent instables au passage d'une topologie à l'autre. Une règle `face(*)` est la
  plus sûre.

On morphe donc **le polyèdre de base seulement**, et le moteur recalcule la décoration à chaque image. On n'essaie pas de
morpher les modèles décorés : leurs sommets n'ont aucun rapport d'une image à l'autre.

### Proposition

Une directive de base, calculée là où le moteur applique déjà `dual` ([src/polyEngine.js](../src/polyEngine.js)) :

```
POLYHEDRA::base = morph(Cube, Octahedron, t)                   # troncature continue (dual)
POLYHEDRA::base = morph(Cube, Dodecahedron, t, mode: minkowski)  # n'importe quelle paire convexe
POLYHEDRA::base = morph(CanonicalX, EqualEdgeX, t, mode: vertex) # variantes
```

Le mode par défaut serait celui qui marche : troncature si les deux polyèdres sont duaux, sinon Minkowski. Avec Minkowski, il
faut choisir l'orientation et l'échelle relatives des deux formes ; on les met au même rayon et au même centre.

### Ce qui a été fait, le 2026-12-16

La directive est à part (`POLYHEDRA::morph = Octahedron, t`), pour que la base reste un simple nom. Le calcul est dans
[src/morph.js](../src/morph.js).

- **Troncature** : comme prévu ; la forme est remise au rayon 1 à chaque instant, si bien qu'à mi-chemin on retrouve exactement
  le cuboctaèdre du catalogue.
- **Minkowski** : sans enveloppe convexe. Les faces se déduisent une fois pour toutes des normales et des arêtes des deux
  polyèdres, puis seules les positions changent. Le maillage est donc le même de 0 à 1 (exclus), sans la fusion de plans
  presque confondus que je craignais. Essayé sur 1 670 paires du catalogue, toutes fermées et convexes.
- **Petites faces** : la crainte était fondée (pointes et ailettes). Les longueurs d'une face dont le centre est à moins de
  `0.2e` d'un côté sont réduites d'autant ; elles grandissent donc avec la face.
- **L'unité `e`** va en ligne droite d'une arête moyenne à l'autre : celle de la forme elle-même saute quand naissent les
  petites faces.
- **Les règles par type** ne sautent plus : une face garde tout du long le type (et les tirages) qu'elle a dans le polyèdre d'où
  elle vient. Seules les règles de sommets peuvent encore changer, car des sommets se rejoignent aux deux bouts.
- **Non fait** : l'interpolation sommet par sommet, qui gauchit les faces.

## 2. Le squelette et les mouvements

### Ce qui existe déjà dans Hedra

J'ai construit un modèle avec des faces extrudées, des arêtes et des sphères de sommet, et lu le GLB : il contient **un objet
`body`** (le corps fermé), **un `solid_n` par pièce détachée**, **un `edge_n` par arête** et **un `vertex_n` par sphère**.
Chaque pièce est donc déjà un objet que l'on peut déplacer ou faire tourner seul. Il suffit de les lier en hiérarchie : les
arêtes sont les os, les sommets les articulations.

### Ce qui existe sur internet

- **Blender fait déjà le passage « arêtes vers os »** : le modificateur Skin sait créer une armature à partir d'un maillage de
  sommets et d'arêtes (une arête, un os), avec un sommet racine, et poser les groupes de poids
  ([manuel](https://docs.blender.org/manual/en/4.5/modeling/modifiers/generate/skin.html)). Utile si on veut un squelette
  éditable dans le fichier `.blend`.
- **Le gréage automatique (Pinocchio)** ajuste un squelette *de modèle* (humanoïde) à un maillage de personnage : il échoue
  quand la forme ne correspond pas au modèle
  ([Baran et Popović, 2007](https://people.csail.mit.edu/ibaran/papers/2007-SIGGRAPH-Pinocchio.pdf)). Ce n'est pas adapté
  à nos polyèdres.
- **Les déformations (skinning)** servent à plier une peau autour des os. Nos pièces sont rigides : on n'en a pas besoin.
- **Un polyèdre est rigide.** Un polyèdre convexe ne peut pas se déformer sans casser ses faces (théorème de Cauchy). Tout
  mouvement articulé exige donc des charnières, c'est-à-dire des faces ou des arêtes séparées.

### Quatre mouvements

**Se lever, rouler.** Le solveur de pose ([src/poseSolver.js](../src/poseSolver.js)) sait déjà poser un polyèdre sur la face la
plus stable, par son enveloppe convexe. « Rouler » d'une face à la voisine est une rotation autour de l'arête de contact, de
l'angle entre les normales des deux faces ; la face voisine devient alors celle qui touche le sol. « Se lever » est un
roulement vers un sommet ou une arête. Les robots tenségrité en forme d'icosaèdre avancent ainsi : un « pas » est un passage de face à
face, en zigzag, car la surface est faite de triangles
([Berkeley, 2017](https://best.berkeley.edu/wp-content/uploads/2017/09/KKim_IROS2017-FINAL.pdf) ;
[Frontiers, 2019](https://www.frontiersin.org/journals/robotics-and-ai/articles/10.3389/frobt.2019.00111/pdf)). *Difficulté : faible.*
Une rotation autour d'une arête, avec la hauteur du sol recalculée à chaque image.

**Marcher sur des pattes.** Il faut des pattes : les piques (`spikes`) ou les arêtes de certains sommets. Les méthodes connues
sont procédurales, sans animation enregistrée : un pas par patte (cinématique inverse à deux os), des groupes de pattes qui
alternent (la marche « tripode » : trois pattes en l'air, trois au sol), puis un corps qui suit. Les solveurs FABRIK et CCDIK
reviennent pour les pattes multiples (un brevet les compare) ([guide des marches](https://drqp.readthedocs.io/en/stable/notebooks/3_generating_gaits.html) ;
[thèse sur la locomotion procédurale de personnages à pattes](https://theses.fr/2012LYO10181/abes)). On peut calculer les
positions dans Node, image par image, et les écrire comme transformations d'objets : aucune armature nécessaire.
*Difficulté : moyenne à forte.*

**Se déplier.** Un patron est un arbre couvrant du graphe des faces : on découpe les arêtes hors de l'arbre et on pose les faces
à plat. L'animation est une suite de **rotations autour des arêtes charnières**, d'un angle égal à l'angle dièdre extérieur,
de la racine vers les feuilles. Les faces étant rigides et l'arbre connu, on n'a **pas besoin d'un simulateur** de pliage
(l'[Origami Simulator](https://apps.amandaghassaei.com/OrigamiSimulator/), écrit avec Three.js, en est un, avec les formats
SVG et FOLD).

Le piège est que le patron **peut se recouvrir lui-même**. Savoir si tout polyèdre convexe a au moins un patron sans
recouvrement est le **problème de Dürer, toujours ouvert**. Ce qu'on sait : les dépliages avec coupes hors des arêtes (étoile,
source) ne se recouvrent jamais ([dépliage en étoile](https://en.wikipedia.org/wiki/Star_unfolding)) ; mais pour chaque
polyèdre abstrait il existe une réalisation qui se recouvre ([O'Rourke](https://arxiv.org/pdf/2212.14721)).

*Mesuré :* pour les 274 polyèdres convexes du catalogue qui ont 70 faces ou moins, j'ai tiré 300 arbres couvrants au hasard
par polyèdre, déplié, et cherché les recouvrements (théorème de séparation sur des polygones convexes). **Tous les 274 ont
au moins un patron valide.** Mais la chance qu'un arbre tiré au hasard marche baisse avec le nombre de faces :

| Faces | Polyèdres | Un arbre au hasard donne un patron valide |
|---|---|---|
| 8 ou moins | 25 | 100 % |
| 9 à 14 | 49 | 100 % |
| 15 à 24 | 58 | 94 % |
| 25 à 40 | 74 | 76 % |
| 41 à 70 | 68 | 38 % |

Il faut donc **essayer plusieurs arbres et garder le premier sans recouvrement**. Au-delà de 70 faces, je n'ai pas mesuré.

*Fait, le 2026-12-16 :* `POLYHEDRA::unfold = t`, dans [src/unfold.js](../src/unfold.js). L'arbre n'est pas tiré au hasard : il
pousse depuis la face du bas (le patron s'ouvre par le haut), les places les plus proches du centre d'abord, et une face ne prend une place que si elle n'y
recouvre rien. **Les 474 polyèdres convexes du catalogue qui ont 1000 faces ou moins ont ainsi un patron sans recouvrement**,
trouvé en 25 ms au plus. Sur les 285 non convexes, 92 seulement en ont un : les autres se déplient en se recouvrant. La
décoration est faite sur le polyèdre fermé, puis suit sa face. Le corps se découpe en plaques fermées, une par face.

*Avec un morphisme animé*, un patron recalculé à chaque instant saute quand les faces changent de voisines. Le patron est donc
choisi une fois, sur neuf moments de l'animation : les faces ne s'accrochent que par des côtés communs à tous ces moments. Il y
en a toujours assez : dans une troncature, une face d'un polyèdre borde celles du dual d'un bout à l'autre ; dans un mélange,
les côtés ne changent pas. Le morphisme s'arrête à un millième de ses deux bouts, pour qu'aucune face ne disparaisse. Essayé
sur 92 morphismes (46 vers le dual, 46 vers un autre polyèdre) : aucun saut, et 89 patrons sans recouvrement ; dans les trois
autres, 2 % des faces au plus se recouvrent.

**Se déployer.** Ce sont des mécanismes à un seul degré de liberté.

- **Le Jitterbug de Fuller** : un cuboctaèdre fait de huit triangles rigides, articulés par leurs sommets, se transforme en
  icosaèdre, puis en octaèdre. Une seule rotation commande tout, et la forme reste un polyèdre régulier à plusieurs instants
  ([Wikipedia](https://www.wikipedia.org/wiki/Jitterbug_transformation) ;
  [Stachel, formules du mouvement](https://www.geometrie.tuwien.ac.at/stachel/060_Heureka.pdf)). C'est la meilleure
  candidate : il faut huit pièces détachées, qu'on sait déjà produire, et un mouvement connu pour chaque triangle.
- **La sphère de Hoberman** : une barre en ciseaux sur chaque arête d'un polyèdre, reliées aux sommets ; toutes les arêtes
  changent de longueur ensemble, d'où une mise à l'échelle uniforme. La version du commerce repose sur un icosidodécaèdre
  ([Wikipedia](https://www.wikipedia.org/wiki/Hoberman_sphere) ;
  [travaux de Columbia sur les liaisons déployables](https://www.cs.columbia.edu/cg/deployable)). Plus difficile : de
  nouvelles pièces (les ciseaux) et un calcul de leurs positions pour chaque polyèdre.

## 3. Ordre proposé

1. **Le morphisme de base** (techniques A et B) : un seul module de calcul, sans toucher aux règles. Il se branche sur le temps
   de l'étude des animations.
2. **Se déplier**, avec essais d'arbres : c'est le mouvement le plus lisible, et il réutilise les pièces et la hiérarchie
   d'objets.
3. **Rouler et se lever**, grâce au solveur de pose qui existe.
4. **Le Jitterbug**, comme exemple de mécanisme.
5. **Marcher** et **la sphère de Hoberman**, en dernier : ils demandent de nouvelles pièces et des calculs plus lourds.

## Questions ouvertes

1. **Les petites faces.** Faut-il un sélecteur `face(big)`, ou un seuil sur l'aire ? Sans cela, un morphisme de Minkowski
   fabrique des pointes près de ses extrémités.
2. **Le dépliage garde-t-il la décoration ?** Si l'extrusion d'une face la fait dépasser, le patron plat n'a plus la même
   forme : les pièces débordantes se chevaucheraient. On peut déplier le corps seul, puis recoller la décoration à chaque
   face (elle suit sa face).
3. **Quel mouvement pour « se lever » ?** Rouler de face en face jusqu'à un sommet, ou pivoter d'un coup ?
4. **Des pattes : lesquelles ?** Les piques d'un sommet sur deux ? Un nombre choisi, réparti au mieux ?
5. **Au-delà de 1000 faces**, le dépliage n'est pas mesuré.

## Pour reproduire les mesures

Les essais sont des scripts jetables, faits à partir du catalogue de [public/polyhedra-data/](../public/polyhedra-data/) :
le morphisme de Minkowski (enveloppe convexe de Three.js), la tangence des arêtes et du dual, l'interpolation des variantes,
et le dépliage par arbres couvrants aléatoires. Ils ne sont pas dans le dépôt ; ils font chacun une trentaine de lignes.
