# Étude : refaire les modèles de poly-ia-test en Hedra

**Conclusion.** 6 des 8 familles sont refaites presque à l'identique, 1 est très proche (fleurs) et 1 n'est qu'une évocation
(briques). Douze manques ont été relevés en chemin. Six (1, 3, 4, 8, 11 et 12) ont depuis été ajoutés à Hedra et les modèles refaits
avec : **les 72 sont maintenant imprimables** (45 avant), en 1 089 lignes au lieu de 1 198. Prochaine étape conseillée :
[les trous droits](#les-trous-droits--comment-faire), par `begin(subtract)`.

Les 72 modèles (9 par famille) sont dans [exemples/poly-ia-test](../exemples/poly-ia-test/).

## Ce que les ajouts ont changé

| Ajout | Effet |
|---|---|
| **1. Motif sur toute la face** : `fit: face`, `scale` jusqu'à 3, textures standard | plus de collerette ni de voile gris dans le studio ; une seule règle `face(*)` pour la vannerie et les briques |
| **3. Haut et bas** : `edges(up)`, `direction: down`, `spikes(…)`, `POLYHEDRA::stand` | neige sur les 8 boules qui en ont (4 avant), stalactites sur toutes celles de l'original (aucune avant) ; plus de graine à chercher pour la neige |
| **4. `spread(…)`** : voisins toujours différents | plus de graine à chercher pour les couleurs |
| **8. SVG hors du navigateur** | la ligne de commande et le MCP lisent `svg/` à côté du script, et refusent un motif inconnu |
| **11. `stepColor`** : une couleur par étape | stries et dégradés en une opération : un `frame` par type de face au lieu de six |
| **12. `cornerColor`** : une couleur par sommet | une couleur par fleur, sur toutes les faces qui l'entourent |
| **Motifs standard** : 26, dans une galerie du concepteur | plus aucun fichier SVG, au lieu de 147 (les fleurs s'en passent depuis qu'elles sont vrillées) |

| Famille | Lignes Hedra | SVG | Imprimables | À l'œil |
|---|---|---|---|---|
| Vannerie | 198 → 126 | 26 → 0 | 0 → 9 | identique, sans voile dans le studio |
| Briques | 174 → 90 | 56 → 0 | 0 → 9 | équivalent, toujours loin de l'original |
| Fleurs | 182 → 139 | 57 → 0 | 0 → 9 | vraies vrilles entrecroisées, une couleur par fleur, striée ; plus de SVG ni de dual |
| Hiver | 223 → 317 | 8 → 0 | 9 → 9 | neige et stalactites comme l'original, flocons mieux variés |
| Les quatre autres | 421 → 417 | 0 | 36 → 36 | inchangé, teintes mieux réparties |

Lignes : hors vides et commentaires. L'hiver s'allonge parce qu'il montre plus, et parce qu'une règle orientée doit répéter la règle
qu'elle remplace.

## Résultat par famille

Chaque planche montre l'original en haut et la version Hedra en bas. Les deux sont rendus dans la même scène Blender : table, lumière et
caméra viennent de poly-ia-test ; formes, couleurs et matières des boules viennent de Hedra.

| Famille | Planche | Fidélité | Ce qui manque | Imprimable |
|---|---|---|---|---|
| Cube adouci | [voir](../exemples/poly-ia-test/rendus/snub_cube.jpg) | presque identique | teintes du verre coloré | 9/9 |
| Archimède et Catalan | [voir](../exemples/poly-ia-test/rendus/archimede_catalan.jpg) | presque identique | teintes du verre coloré | 9/9 |
| Polystyrène | [voir](../exemples/poly-ia-test/rendus/polystyrene.jpg) | formes identiques | le grain de surface | 9/9 |
| Meccano | [voir](../exemples/poly-ia-test/rendus/meccano.jpg) | formes identiques | la peinture écaillée | 9/9 |
| Vannerie | [voir](../exemples/poly-ia-test/rendus/vannerie.jpg) | presque identique | rien de visible | 9/9 |
| Hiver | [voir](../exemples/poly-ia-test/rendus/hiver.jpg) | presque identique | la taille des flocons et leur transparence | 9/9 |
| Fleurs | [voir](../exemples/poly-ia-test/rendus/fleurs.jpg) | très proche | le trou droit, qui détache les pétales ; les crans en relief | 9/9 |
| Briques | [voir](../exemples/poly-ia-test/rendus/briques.jpg) | faible | l'empilement horizontal en gradins et les tenons | 9/9 |

« Imprimable » est le verdict du studio : étanche et d'un seul bloc.

## Les fleurs, refaites comme l'original

La première version partait du dual et gravait des motifs SVG. C'était une erreur : l'original ne travaille que sur les faces, et Hedra sait
le faire. Chaque face porte un anneau vrillé (`frame`) qui déborde sur ses voisines. Autour d'un sommet, les vrilles s'entrecroisent et leurs
flancs font les pétales : **la fleur naît au sommet sans qu'on y ait touché**.

| Réglage | Rôle |
|---|---|
| `scale` (1,07 à 1,29) | le débordement, donc la largeur des pétales |
| `twist` | la vrille : 26 à 34° en général, plus un premier quart déjà fait par `roll` |
| `holeSides: 32` | un trou rond, qui ne tourne pas avec la vrille : les ouvertures restent nettes |
| `round: 2` | des pétales arrondis |
| `cornerColor: cycle(spread(vives), spread(claires))` | une couleur par fleur, striée de sa version claire à chaque étape (`steps: 6`) |

Une seule opération par type de face suffit donc. Restent deux différences : l'original creuse un **trou droit**, plus large, qui ne laisse
que les pétales (voir [plus bas](#les-trous-droits--comment-faire)) ; et ses six crans sont en relief, là où les nôtres ne sont que peints.

## Les contournements qui restent

- **Atomium : choisir la graine.** `pick` tire au hasard, élément par élément. Un script essaie des millions de graines jusqu'à ce que
  le tirage tombe sur les bons sommets. Au-delà d'une vingtaine, il n'en trouve plus.
- **Cotes précalculées.** poly-ia-test mesure en fractions d'arête, Hedra en fractions du rayon. Chaque fichier contient donc des nombres
  calculés pour son polyèdre ; changer la base fausse les proportions.
- **Briques : un mur par face.** Les textures `bricks_a` à `bricks_d` se partagent un même mur, une teinte chacune.

## Ce qu'il manque encore à Hedra

Les syntaxes sont des propositions. L'effort est une estimation, pas un chiffrage.

| # | Manque | Proposition | Débloque | Effort |
|---|---|---|---|---|
| 2 | Pavage d'un SVG | `engrave(motif: svg:x, tile: 0.1)` : répéter sa propre maille (les textures standard le font déjà) | motifs personnels, éclats de peinture | moyen |
| 5 | Cotes relatives | unités `0.2e` (arête) et `0.8a` (apothème) | tous les modèles deviennent indépendants de la base | moyen |
| 6 | Répétition et tirage nommé | `repeat(6) { … }` ; `let teinte = pick(…)` partagé entre plusieurs opérations | crans des fleurs, taille et couleur d'une même boule | moyen |
| 7 | Textures de surface | `MATERIAL::x = …, grain: 0.3, stripes: 8, chips: 0.2` | polystyrène, peinture écaillée | moyen |
| 9 | Motif posé sur un sommet | `vertices(*) { engrave(…) }` dans le plan du sommet | rien ici : les fleurs s'en passent | moyen |
| 10 | Découpage du volume | `voxelize(cell: 0.1, stud: true)` | briques | élevé |
| **13** | **Trous droits, et découpes en général** | `begin(subtract)` : repartir de la face de base et retrancher aux formes précédentes (voir ci-dessous) | pétales détachés des fleurs, ouvertures de toute forme | moyen |
| 14 | Crans en relief | `repeat` (manque 6), ou `stepped: 1` : des étapes en marches d'escalier au lieu d'une rampe | stries des fleurs, gradins | faible |
| 15 | Découpe d'un élément par un autre | `vertices { begin(subtract, from: all) … }` | un puits autour du cœur des fleurs, des perçages aux sommets | faible, une fois le 13 fait |

Ordre conseillé : le 13, qui achève les fleurs et sert bien au-delà, puis le 5, qui rendrait les modèles indépendants de leur polyèdre. Le 10
ne sert qu'à une famille.

### Les trous droits : comment faire

**Le besoin.** Le trou d'un `frame` tourne avec sa vrille, et doit rester dans l'anneau. Celui de l'original est droit et presque aussi large
que la face : il coupe le bord de l'anneau vrillé et n'en laisse que les coins, qui sont les pétales.

| | Trou droit propre à `frame` | `begin(subtract)`, pour toutes les formes |
|---|---|---|
| Syntaxe | `frame(…, holeStraight: 1)` | voir l'exemple ci-dessous |
| Principe | l'anneau intérieur ne tourne plus : quelques lignes | les formes suivantes repartent de la face de base et sont retranchées aux précédentes |
| Trou contenu dans l'anneau | oui (un trou rond le fait déjà : `holeSides: 32`) | oui |
| **Trou qui coupe le bord (les fleurs)** | **non** : il faudrait un vrai calcul de découpe | **oui** |
| Autres usages | aucun | percer une pyramide, entailler une extrusion, trou conique, trou en étoile… |
| Effort | faible | moyen |

**Conseil : `begin(subtract)`.** Le petit chantier ne ferait pas les pétales : dès que le trou coupe le bord, il faut la découpe générale.

```hedra
face(4) {
  extrude(height: 0.134, scale: 1.07, baseScale: 1.17, twist: 26, steps: 6, cornerColor: …)   # le pétale, plein
  begin(subtract)                                                                            # on repart de la face de base
  extrude(outset: -0.4, height: 1, scale: 0.92, baseScale: 0.92)                             # le trou, droit
}
```

**Essai.** Les neuf boules ont été découpées ainsi, hors du studio, avec Manifold (déjà utilisé pour l'export STL) :
[le résultat](../exemples/poly-ia-test/rendus/fleurs_trou_droit.jpg) est bien plus proche de l'original.

- **C'est rapide** : 11 à 81 ms par boule, pour 14 à 92 faces. On peut donc découper aussi à l'écran.
- **Les couleurs sont conservées**, stries comprises. Les parois du trou prennent la couleur de la forme retranchée.

L'essai corrige sur deux points l'[étude de `begin`](etude-begin-csg.md) :

1. **Ne retrancher qu'aux formes de la même face.** Cette étude retranche à tout le modèle. Le trou d'une face rognerait alors les pétales de
   ses voisines : sur les fleurs, il enlèverait 28 à 70 % de la matière qui doit rester.
2. **Montrer le vrai trou à l'écran**, pas un volume fantôme, qui cacherait justement ce qu'on cherche à voir.

**Étapes proposées** :

1. `begin()` seul (union) : repartir de la face de base. Il ne manque qu'après `inset`, `hollow` ou une extrusion simple : les solides à part
   (`frame`, `extrude` arrondi ou décalé…) s'empilent déjà sur la face de départ.
2. `begin(subtract)` sur les solides à part, résolu en un seul endroit, avant l'écran, l'impression, les exports et la ligne de commande.
3. Étendre aux faces soudées au corps, puis aux arêtes et aux sommets (manque 15).

## Défauts rencontrés en chemin

Corrigés : un motif inconnu devenait une rosace sans avertissement ; à l'export en ligne de commande, un solide à plusieurs couleurs n'en gardait
qu'une. Restent :

1. **`hedra check` trop indulgent.** Il dit « étanche » sans regarder les faces ouvertes, que le studio refuse (`analyzePrintability`).
2. **Duals du catalogue.** Le dual de `LsnubCube` s'appelle `RpentagonalIcositetrahedron` (R et non L) ; `POLYHEDRA::dual` donne des faces
   non planes.

## Utiliser les modèles

Tous s'ouvrent directement dans le studio, et se vérifient en ligne de commande : `hedra check exemples/poly-ia-test/fleurs/printemps.hedra`.

Pour tout régénérer : `exemples/poly-ia-test/outils/tout.sh` (demande poly-ia-test à côté du dépôt, et un Python avec `bpy`).
