# Étude : refaire les modèles de poly-ia-test en Hedra

**Conclusion.** 6 des 8 familles sont refaites presque à l'identique, 1 est très proche (fleurs) et 1 n'est qu'une évocation
(briques). Quinze manques ont été relevés en chemin. Neuf (1, 3, 4, 5, 8, 11, 12, 13 et 14) ont depuis été ajoutés à Hedra et les modèles
refaits avec : **les 72 sont maintenant imprimables** (45 avant), en 1 102 lignes au lieu de 1 198. Les plus utiles de ceux
qui restent : la découpe d'un élément par un autre (15) et la répétition (6).

Les 72 modèles (9 par famille) sont dans [exemples/poly-ia-test](../exemples/poly-ia-test/).

## Ce que les ajouts ont changé

| Ajout | Effet |
|---|---|
| **1. Motif sur toute la face** : `fit: face`, `scale` jusqu'à 3, textures standard | plus de collerette ni de voile gris dans le studio ; une seule règle `face(*)` pour la vannerie et les briques |
| **3. Haut et bas** : `edges(up)`, `direction: down`, `spikes(…)`, `POLYHEDRA::stand` | neige sur les 8 boules qui en ont (4 avant), stalactites sur toutes celles de l'original (aucune avant) ; plus de graine à chercher pour la neige |
| **4. `spread(…)`** : voisins toujours différents | plus de graine à chercher pour les couleurs |
| **5. Cotes relatives** : `0.2e` (arête), `0.8a` (apothème) | les cotes en clair au lieu de nombres calculés, les mêmes sur tous les polyèdres ; une règle `face(*)` pour les cages et l'essentiel du preset « Printemps » |
| **8. SVG hors du navigateur** | la ligne de commande et le MCP lisent `svg/` à côté du script, et refusent un motif inconnu |
| **11. `stepColor`** : une couleur par étape | stries et dégradés en une opération : un `frame` par type de face au lieu de six |
| **12. `cornerColor`** : une couleur par sommet | une couleur par fleur, sur toutes les faces qui l'entourent |
| **13. `begin(subtract)`** : retrancher une forme aux précédentes | le trou droit des fleurs, qui en détache les pétales |
| **14. `stepped: true`** : des marches au lieu d'une pente | les crans des fleurs, en relief comme dans l'original |
| **Motifs standard** : 26, dans une galerie du concepteur | plus aucun fichier SVG, au lieu de 147 (les fleurs s'en passent depuis qu'elles sont vrillées) |

| Famille | Lignes Hedra | SVG | Imprimables | À l'œil |
|---|---|---|---|---|
| Vannerie | 198 → 126 | 26 → 0 | 0 → 9 | identique, sans voile dans le studio |
| Briques | 174 → 90 | 56 → 0 | 0 → 9 | équivalent, toujours loin de l'original |
| Fleurs | 182 → 177 | 57 → 0 | 0 → 9 | vraies vrilles entrecroisées, une couleur par fleur, crans en relief, pétales détachés ; plus de SVG ni de dual |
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
| Fleurs | [voir](../exemples/poly-ia-test/rendus/fleurs.jpg) | très proche | les stries du dessus des pétales, le puits autour des cœurs | 9/9 |
| Briques | [voir](../exemples/poly-ia-test/rendus/briques.jpg) | faible | l'empilement horizontal en gradins et les tenons | 9/9 |

« Imprimable » est le verdict du studio : étanche et d'un seul bloc.

## Les fleurs, refaites comme l'original

La première version partait du dual et gravait des motifs SVG. C'était une erreur : l'original ne travaille que sur les faces, et Hedra sait
le faire. Chaque face porte une extrusion vrillée qui déborde sur ses voisines, percée d'un trou droit. Il n'en reste que les coins, qui
s'entrecroisent autour des sommets et font les pétales : **la fleur naît au sommet sans qu'on y ait touché**.

| Réglage | Rôle |
|---|---|
| `scale` et `baseScale` (`+0.035e` et `+0.085e`) | le débordement, donc la largeur des pétales |
| `roll` et `twist` | le départ de la vrille, puis la vrille elle-même |
| `begin(subtract)` | le trou droit, à peine plus petit que la face : il détache les pétales |
| `cornerColor: cycle(spread(vives), spread(claires))` | une couleur par fleur, striée de sa version claire à chaque étape |
| `steps: 6, stepped: true` | six crans en relief : chaque tranche est droite, et tournée d'un coup |

Restent deux différences : l'original strie aussi le dessus des pétales, de petites marches, et creuse un puits autour de chaque cœur.

## Les contournements qui restent

- **Atomium : choisir la graine.** `pick` tire au hasard, élément par élément. Un script essaie des millions de graines jusqu'à ce que
  le tirage tombe sur les bons sommets. Au-delà d'une vingtaine, il n'en trouve plus.
- **Quelques cotes précalculées.** Presque toutes sont en fractions d'arête (`e`). Restent des nombres calculés pour leur polyèdre :
  l'épaisseur des cages (elle dépend de l'angle entre les faces), la taille des flocons, les arrondis du meccano, les pointes des oursins.
- **Briques : un mur par face.** Les textures `bricks_a` à `bricks_d` se partagent un même mur, une teinte chacune.

## Ce qu'il manque encore à Hedra

Les syntaxes sont des propositions. L'effort est une estimation, pas un chiffrage.

| # | Manque | Proposition | Débloque | Effort |
|---|---|---|---|---|
| 2 | Pavage d'un SVG | `engrave(motif: svg:x, tile: 0.1)` : répéter sa propre maille (les textures standard le font déjà) | motifs personnels, éclats de peinture | moyen |
| 6 | Répétition | `repeat(6) { … }` (le tirage partagé entre plusieurs paramètres se fait avec des règles au hasard) | éviter de recopier | moyen |
| 7 | Textures de surface | `MATERIAL::x = …, grain: 0.3, stripes: 8, chips: 0.2` | polystyrène, peinture écaillée | moyen |
| 9 | Motif posé sur un sommet | `vertices(*) { engrave(…) }` dans le plan du sommet | rien ici : les fleurs s'en passent | moyen |
| 10 | Découpage du volume | `voxelize(cell: 0.1, stud: true)` | briques | élevé |
| 15 | Découpe d'un élément par un autre | `vertices { begin(subtract, from: all) … }` | un puits autour du cœur des fleurs, des perçages aux sommets | faible |

Le 10 ne sert qu'à une famille.

### Le manque 13 : les trous droits

**Le besoin.** Le trou d'un `frame` tourne avec sa vrille, et doit rester dans l'anneau. Celui de l'original est droit et presque aussi large
que la face : il coupe le bord de la vrille et n'en laisse que les coins, qui sont les pétales.

**Le choix.** Un trou droit propre à `frame` n'aurait pas suffi : dès que le trou coupe le bord, il faut une vraie découpe. D'où
`begin(subtract)`, qui sert pour toutes les formes : les opérations qui le suivent repartent de la face de base et sont retranchées à celles
qui le précèdent, sur la même face seulement (sinon, les trous des voisines enlèveraient 28 à 70 % de la matière des pétales).

```hedra
face(4) {
  extrude(height: 0.18e, scale: +0.035e, baseScale: +0.085e, roll: 8.75, twist: 26.25, steps: 6, cornerColor: …)   # le pétale, plein
  begin(subtract)
  extrude(outset: -0.18e, height: 0.54e, scale: -0.015e, baseScale: -0.015e)                                  # le trou, droit
}
```

Le vrai trou se voit à l'écran : Manifold le calcule avant l'affichage. Dans le navigateur, reconstruire un modèle prend 70 à 85 ms pour
38 faces découpées, 180 ms pour 92.

## Défauts rencontrés en chemin

Corrigés : un motif inconnu devenait une rosace sans avertissement ; à l'export en ligne de commande, un solide à plusieurs couleurs n'en gardait
qu'une ; `hedra check` acceptait des faces ouvertes ou plusieurs morceaux, que le studio refuse. Reste :

1. **Duals du catalogue.** Le dual de `LsnubCube` s'appelle `RpentagonalIcositetrahedron` (R et non L) ; `POLYHEDRA::dual` donne des faces
   non planes.

## Utiliser les modèles

Tous s'ouvrent directement dans le studio, et se vérifient en ligne de commande : `hedra check exemples/poly-ia-test/fleurs/printemps.hedra`.

Pour tout régénérer : `exemples/poly-ia-test/outils/tout.sh` (demande poly-ia-test à côté du dépôt, et un Python avec `bpy`).
