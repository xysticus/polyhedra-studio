# Étude : refaire les modèles de poly-ia-test en Hedra

**Conclusion.** 6 des 8 familles sont refaites presque à l'identique, 1 est ressemblante (fleurs) et 1 n'est qu'une évocation
(briques). Une première version, sans toucher au langage, a montré dix manques. Quatre (1, 3, 4 et 8) ont depuis été ajoutés à Hedra
et les modèles refaits avec : **les 72 sont maintenant imprimables** (45 avant), en 1 171 lignes au lieu de 1 198.

Les 72 modèles (9 par famille) sont dans [exemples/poly-ia-test](../exemples/poly-ia-test/).

## Ce que les ajouts ont changé

| Ajout | Effet |
|---|---|
| **1. Motif sur toute la face** : `fit: face`, `scale` jusqu'à 3, textures standard | plus de collerette ni de voile gris dans le studio ; une seule règle `face(*)` pour la vannerie et les briques |
| **3. Haut et bas** : `edges(up)`, `direction: down`, `spikes(…)`, `POLYHEDRA::stand` | neige sur les 8 boules qui en ont (4 avant), stalactites sur toutes celles de l'original (aucune avant) ; plus de graine à chercher pour la neige |
| **4. `spread(…)`** : voisins toujours différents | plus de graine à chercher pour les couleurs |
| **8. SVG hors du navigateur** | la ligne de commande et le MCP lisent `svg/` à côté du script, et refusent un motif inconnu |
| **Motifs standard** : 26, dans une galerie du concepteur | plus aucun fichier SVG, au lieu de 147 (les fleurs s'en passent depuis qu'elles sont vrillées) |

| Famille | Lignes Hedra | SVG | Imprimables | À l'œil |
|---|---|---|---|---|
| Vannerie | 198 → 126 | 26 → 0 | 0 → 9 | identique, sans voile dans le studio |
| Briques | 174 → 90 | 56 → 0 | 0 → 9 | équivalent, toujours loin de l'original |
| Fleurs | 182 → 221 | 57 → 0 | 0 → 9 | vraies vrilles entrecroisées, pétales striés ; plus de SVG ni de dual |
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
| Fleurs | [voir](../exemples/poly-ia-test/rendus/fleurs.jpg) | ressemblante | une couleur par fleur ; l'évidement droit, qui détache les pétales | 9/9 |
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

Le nombre d'étapes (`steps`) ne fait que lisser la vrille : à 4 ou à 12, le résultat est presque le même. Les crans de l'original sont donc
six `frame` empilés, chacun tourné un peu plus que le précédent, et de deux couleurs alternées (manque 11). La version lisse tient en une
seule opération par type de face ([vrille_lisse.hedra](../exemples/poly-ia-test/fleurs/vrille_lisse.hedra)).

Restent deux différences. L'original évide ses vrilles d'un trou droit, plus large, qui ne laisse que les pétales ; le trou de `frame` doit
rester dans l'anneau, dont le plateau se voit donc. Et l'original donne **une couleur à chaque fleur**, en partageant chaque face entre ses sommets. Hedra ne colore qu'un
solide entier. Une couleur par face a été essayée, mais les fleurs ne se voient plus : chacune est à cheval sur quatre ou cinq faces.
D'où deux couleurs par boule, comme l'autre scène de poly-ia-test (`fleurs`).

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
| **11** | **Couleur qui varie le long d'une vrille ou d'une extrusion** | `stepColor: …`, une couleur par étape (voir ci-dessous) | stries des fleurs en une opération au lieu de six | faible |
| 12 | Une couleur par sommet sur une face | `cornerColor: spread(palette)` : chaque coin de la face prend la couleur de son sommet | une couleur par fleur | moyen |

### Le manque 11 : faire varier la couleur le long d'une vrille

Aujourd'hui, une extrusion a une couleur pour son dessus et une pour ses flancs. Comme les flancs sont déjà construits étape par étape
(`steps`), chaque étape pourrait avoir la sienne :

| Variation | Syntaxe proposée | Effet |
|---|---|---|
| alternance | `stepColor: cycle(#C2327A, #F7BDD3)` | stries régulières (les fleurs) |
| hasard dans une palette | `stepColor: pick(palette)` | strates irrégulières ; `POLYHEDRA::seed` les reproduit |
| dégradé continu | `stepColor: gradient(#C2327A, #F9C450)` | fondu de la base au sommet, plus fin avec plus d'étapes ; trois couleurs ou plus possibles |

Utile partout où il y a des étapes : `extrude`, `twist`, `frame`, `pyramid`, et `prism` le long d'une arête. Avec `pick` ou `spread` dans les
bornes (`gradient(pick(a), pick(b))`), chaque face aurait son propre dégradé. À prévoir : le défaut 3 ci-dessous (couleurs perdues à
l'export en ligne de commande), qui deviendrait visible.

Le prochain à faire est le 5 : il rendrait tous les modèles indépendants de leur polyèdre. Le 11 est le plus rentable : peu d'effort, et un effet visible
au-delà de ces modèles. Le 10 ne sert qu'à une famille : à ne faire que si les briques comptent.

## Défauts rencontrés en chemin

Corrigé : un motif inconnu devenait une rosace sans avertissement. Restent :

1. **`hedra check` trop indulgent.** Il dit « étanche » sans regarder les faces ouvertes, que le studio refuse (`analyzePrintability`).
2. **Duals du catalogue.** Le dual de `LsnubCube` s'appelle `RpentagonalIcositetrahedron` (R et non L) ; `POLYHEDRA::dual` donne des faces
   non planes.
3. **Couleurs perdues à l'export CLI.** Un solide à plusieurs couleurs (`innerColor`, `sideColor`) n'en garde qu'une.

## Utiliser les modèles

Tous s'ouvrent directement dans le studio, et se vérifient en ligne de commande : `hedra check exemples/poly-ia-test/fleurs/printemps.hedra`.

Pour tout régénérer : `exemples/poly-ia-test/outils/tout.sh` (demande poly-ia-test à côté du dépôt, et un Python avec `bpy`).
