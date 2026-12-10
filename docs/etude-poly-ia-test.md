# Étude : refaire les modèles de poly-ia-test en Hedra

**Conclusion.** 6 des 8 familles sont refaites presque à l'identique, 1 est ressemblante (fleurs) et 1 n'est qu'une évocation
(briques). Une première version, sans toucher au langage, a montré dix manques. Quatre (1, 3, 4 et 8) ont depuis été ajoutés à Hedra
et les modèles refaits avec : **les 72 sont maintenant imprimables** (45 avant), en 1 096 lignes au lieu de 1 198.

Les 72 modèles (9 par famille) sont dans [exemples/poly-ia-test](../exemples/poly-ia-test/).

## Ce que les ajouts ont changé

| Ajout | Effet |
|---|---|
| **1. Motif sur toute la face** : `fit: face`, `scale` jusqu'à 3, textures standard | plus de collerette ni de voile gris dans le studio ; une seule règle `face(*)` pour la vannerie et les briques |
| **3. Haut et bas** : `edges(up)`, `direction: down`, `spikes(…)`, `POLYHEDRA::stand` | neige sur les 8 boules qui en ont (4 avant), stalactites sur toutes celles de l'original (aucune avant) ; plus de graine à chercher pour la neige |
| **4. `spread(…)`** : voisins toujours différents | plus de graine à chercher pour les couleurs ; pétales striés, car deux `spread` de même longueur tombent sur le même rang |
| **8. SVG hors du navigateur** | la ligne de commande et le MCP lisent `svg/` à côté du script, et refusent un motif inconnu |
| **Motifs standard** : 26, dans une galerie du concepteur | 57 fichiers SVG au lieu de 147 ; seules les fleurs en ont encore besoin |

| Famille | Lignes Hedra | SVG | Imprimables | À l'œil |
|---|---|---|---|---|
| Vannerie | 198 → 126 | 26 → 0 | 0 → 9 | identique, sans voile dans le studio |
| Briques | 174 → 90 | 56 → 0 | 0 → 9 | équivalent, toujours loin de l'original |
| Fleurs | 182 → 146 | 57 → 57 | 0 → 9 | mieux : stries, voisines de couleurs différentes |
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
| Fleurs | [voir](../exemples/poly-ia-test/rendus/fleurs.jpg) | bonne | pétales inclinés | 9/9 |
| Briques | [voir](../exemples/poly-ia-test/rendus/briques.jpg) | faible | l'empilement horizontal en gradins et les tenons | 9/9 |

« Imprimable » est le verdict du studio : étanche et d'un seul bloc.

## Les contournements qui restent

- **Fleurs : partir du dual.** Dans poly-ia-test, une fleur pousse sur chaque sommet. Hedra ne grave que les faces : le modèle part donc du
  solide de Catalan, où chaque sommet d'origine est une face. Chaque cran de la vrille est un motif SVG, empilé sur le précédent.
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
| 6 | Répétition et tirage nommé | `repeat(6) { … }` ; `let teinte = pick(…)` partagé entre plusieurs opérations | crans des fleurs, stries, taille et couleur d'une même boule | moyen |
| 7 | Textures de surface | `MATERIAL::x = …, grain: 0.3, stripes: 8, chips: 0.2` | polystyrène, pétales striés, peinture écaillée | moyen |
| 9 | Motif posé sur un sommet | `vertices(*) { engrave(…) }` dans le plan du sommet | fleurs sans passer par le dual | moyen |
| 10 | Découpage du volume | `voxelize(cell: 0.1, stud: true)` | briques | élevé |

Le prochain à faire est le 5 : il rendrait tous les modèles indépendants de leur polyèdre. Le 10 ne sert qu'à une famille : à ne faire que si les briques comptent.

## Défauts rencontrés en chemin

Corrigé : un motif inconnu devenait une rosace sans avertissement. Restent :

1. **`hedra check` trop indulgent.** Il dit « étanche » sans regarder les faces ouvertes, que le studio refuse (`analyzePrintability`).
2. **Duals du catalogue.** Le dual de `LsnubCube` s'appelle `RpentagonalIcositetrahedron` (R et non L) ; `POLYHEDRA::dual` donne des faces
   non planes.
3. **Couleurs perdues à l'export CLI.** Un solide à plusieurs couleurs (`innerColor`, `sideColor`) n'en garde qu'une.

## Utiliser les modèles

Toutes s'ouvrent directement dans le studio, sauf les fleurs : dans le volet Code, « Importer .hedra », choisir ensemble le `.hedra` et ses fichiers
`svg/fleur_<nom>_*.svg` et `svg/coeur.svg`. En ligne de commande, rien à faire : `hedra check exemples/poly-ia-test/fleurs/printemps.hedra`.

Pour tout régénérer : `exemples/poly-ia-test/outils/tout.sh` (demande poly-ia-test à côté du dépôt, et un Python avec `bpy`).
