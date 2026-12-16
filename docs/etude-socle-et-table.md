# Étude : le socle et la table

**État au 2026-12-16 : l'étape 1 est faite**, avec les trois réponses recommandées au paragraphe 10. La partie « Ce qui existe »
décrit le studio d'avant. En plus de ce qui est proposé ici, `socle(…)` a un réglage `height`, l'épaisseur du plateau de départ ;
la table est déjà dans la vue, la photo et Blender, mais la vue n'a pas encore d'ombre.

**Conclusion.**

- **Le socle peut être une règle comme une autre**, avec toutes les opérations des faces. Un plateau mince, dont la face du
  dessus reçoit les opérations, suffit : 13 socles essayés avec le moteur actuel, **sans y toucher**, donnent tous un volume
  fermé, d'une seule pièce. Les six de l'image se construisent en moins de 10 ms chacun.
- **La table n'a que sa couleur et sa matière.** Les textures du studio (bois, marbre, granit, tissu, papier) suffisent pour une
  quinzaine de tables toutes faites.
- **Les quatre situations viennent de deux choix indépendants**, socle ou non, table ou non, **écrits dans le code**. Aujourd'hui,
  la pose et le socle sont des cases de la vue : ils ne sont ni dans le code, ni dans le modèle sauvé.
- **Le vrai manque est l'ombre.** La vue n'en calcule aucune : sans elle, un modèle posé sur une table a l'air de flotter. C'est
  la partie la plus neuve du travail.

![Six socles sur une table en bois](etude-socle-et-table.jpg)

*Essai du 2026-12-16 : six socles faits par le moteur actuel, sur une table, rendus par Blender. Derrière, de gauche à droite :
plastique noir, plateau rond à bords arrondis, marches. Devant : socle galbé, colonne, hexagone de granit.*

## 1. Ce qui existe

| | Aujourd'hui |
|---|---|
| Pose | Cases `Libre`, `Posé`, `Suspendu` de la vue ; `--pose` en ligne de commande. Rien dans le code |
| Socle | Case `+ Socle`. Une seule forme (disque biseauté de 48 côtés), une couleur, une matière : `SOCLE::color`, `material`, `diameter`, `thickness` |
| Table | Un disque translucide avec une grille, dans la vue seulement : ni dans la photo, ni dans Blender |
| Ombres | Aucune dans la vue ; justes dans ◉ Photo et dans Blender |

Deux défauts à régler au passage :

- **`Posé` ignore `POLYHEDRA::stand`.** Il cherche toujours la position la plus stable. Mesuré : un cube avec `stand = vertex`,
  debout sur sa pointe, est recouché sur une face (tourné de 54,7°) ; avec `stand = edge`, de 45°. Or c'est justement sur une pointe
  ou une arête qu'un socle est utile.
- **L'accessoire n'a qu'une matière.** La vue et l'export prennent celle de sa première face. Un socle fait par des règles en a
  plusieurs : il doit passer par le même chemin que le modèle.

## 2. Les quatre situations

| | Sans table | Avec table |
|---|---|---|
| **Sans socle** | rien : comme aujourd'hui | le polyèdre sur la table |
| **Avec socle** | le polyèdre sur son socle | le polyèdre sur son socle, sur la table |

Dès qu'il y a un socle ou une table, le polyèdre est posé :

- `POLYHEDRA::stand` est respecté s'il est écrit ;
- sinon, la face la plus stable est choisie, comme aujourd'hui.

La case `Posé` et la case `+ Socle` n'ont alors plus de raison d'être. `Suspendu` reste, et pourrait un jour se combiner avec une
table placée dessous.

## 3. Dans le langage

```
socle(round, size: 1.2) {
  color(#f1efe9)
  material(default, marble: 0.6, roughness: 0.15)
  extrude(height: 0.12a, bevel: 0.05a)
}

table {
  color(#c8995f)
  material(default, wood: 0.7, figure: 0.45)
}
```

- **Un bloc présent = un socle ou une table présents.** Retirer le bloc retire l'objet ; l'œil du concepteur le masque
  (`hide()`), comme pour une règle.
- **Le contour** : `round`, `square`, `hexagon`, `octagon`, un nombre de côtés (`socle(5)`), ou `face`, qui reprend le contour de la
  face posée. `face` est ce qui varie le plus avec le polyèdre.
- **`size`** : la largeur par rapport à l'appui du polyèdre. Sans elle, la règle actuelle : un peu plus que l'appui, avec un
  minimum pour qu'une pointe ne repose pas sur un confetti.
- **Les longueurs en `a`** (du centre du socle à ses côtés) : un socle tout fait garde ses proportions quel que soit le
  polyèdre. L'unité existe déjà pour les faces.
- **La table n'accepte que `color` et `material`.** Une autre opération est une erreur qui le dit.

Toutes les opérations des faces marchent donc sur le socle. Essayées, et fermées : marches, gorge, torsade, gravure, perles aux
coins, semis de dômes, cuvette, et un **berceau** (`dome` de hauteur négative) où une pointe vient se loger.

`SOCLE::color`, `material`, `diameter` et `thickness` disparaissent. Aucun exemple du studio ne les emploie ; un modèle qui en
a recevrait un message donnant le bloc `socle` équivalent.

## 4. Les socles tout faits

| Socle | Contour | Comment | Matière |
|---|---|---|---|
| **Plastique noir** | carré | capuchon renversé : une extrusion d'échelle 0,8 | noir satiné |
| **Plateau rond** | rond | extrusion à bords arrondis (`bevel`) | marbre blanc |
| **Marches** | rond | trois plateaux de plus en plus étroits | bois verni |
| **Galbé** | rond | une gorge entre deux plateaux | acajou |
| **Colonne** | rond | pied, fût, chapiteau | marbre ou plâtre |
| **Plaque de pierre** | hexagone | plaque biseautée | granit |
| **Empreinte** | celui de la face posée | plateau à peine plus large que la face | bois clair |
| **Berceau** | rond | un creux pour une pointe ou une arête | bois ou noir |
| **Bloc de verre** | carré | bloc épais à arêtes biseautées | verre |
| **Disque de métal** | rond | plaque mince | laiton ou métal brossé |

Les six premiers sont essayés, mais la colonne et le plateau rond de l'essai sont à affiner. Les quatre derniers sont des
propositions.

## 5. Les tables toutes faites

| Famille | Tables |
|---|---|
| Bois | chêne ciré, noyer, acajou verni, pin noueux, vieux chêne |
| Pierre | marbre blanc, marbre noir, granit gris, basalte |
| Tissu | nappe de lin, velours noir (pour un bijou), jean |
| Autres | papier kraft, blanc mat (photo de produit), noir laqué (reflets), métal brossé |

Les bois, les pierres, les tissus et le kraft reprennent les réglages des exemples du studio.

**À soigner : l'échelle et la répétition.** Une texture se répète toutes les `textureScale` unités, et une table est bien plus grande
que le modèle. Sur l'essai, les veines de bois sont trop grosses, et le motif se voit revenir au loin. Il faudra des veines plus
fines, et décaler ou mélanger les répétitions.

**Sa taille.** La table est un grand disque, sans bord visible de près. Dans la vue, son bord se fond dans la couleur du fond ; dans
Blender et dans la photo, on verrait un horizon, comme sur l'essai. Les vrais fonds, plus tard, s'y raccorderont.

## 6. Dans le concepteur

Une troisième partie du plan, **« Support »**, sous les règles :

- **Socle** : un menu, « Aucun » puis les socles tout faits, avec leurs vignettes. En choisir un écrit son bloc ; ses opérations
  s'affichent alors comme celles d'une règle, et tout se règle. Puis le contour et la taille.
- **Table** : un menu, « Aucune » puis les tables toutes faites. Puis la couleur et la matière.

Les blocs tout faits portent leurs réglages de matière en eux (`material(default, marble: 0.6)`), sans créer de définition : changer de
socle ne laisse rien derrière lui dans les matières.

## 7. L'ombre dans la vue

| Solution | Pour | Contre |
|---|---|---|
| **Carte d'ombres** de la lampe principale (three.js) | suit la lampe, le modèle, l'animation | à régler contre les défauts de bord ; un passage de rendu en plus |
| **Ombre de contact** : une tache floue sous le modèle | simple, douce | fausse avec un socle, des pointes ou une lampe rasante |

Je propose la carte d'ombres, calculée seulement s'il y a un socle ou une table. La photo et Blender ont déjà les vraies ombres.

## 8. Ce que chaque sortie contient

| | Socle | Table |
|---|---|---|
| Vue, PNG, film, ◉ Photo, rendu Blender | oui | oui |
| STL | oui, fusionné comme aujourd'hui | **jamais** |
| GLB, OBJ | oui, objet `Socle` à part | GLB : oui, objet `Table` à part ; OBJ : non |

- **Le diamètre `STL::size` reste celui du polyèdre**, socle non compris, comme aujourd'hui.
- **`CAMERA::target = auto`** cadre le polyèdre et son socle, pas la table.
- **`ANIM::turn`** ferait tourner le polyèdre et son socle ; la table resterait immobile.
- **La caméra ne passe pas sous la table.** Avec un socle seul, on peut regarder dessous.

## 9. Dans quel ordre

1. **Le langage et la géométrie** : blocs `socle` et `table`, contours, pose qui respecte `stand`, STL, GLB, ligne de commande et
   serveur MCP. Les cases `Posé` et `+ Socle` disparaissent.
2. **La vue** : la table, l'ombre, le cadrage, puis la photo et Blender.
3. **Le concepteur** : la partie « Support », les socles et les tables tout faits, avec leurs vignettes.
4. **Plus tard** : une table sous un modèle suspendu, et les vrais fonds.

Chaque étape se termine avec sa documentation, ses infobulles et ses traductions.

## 10. À décider

1. **Les cases `Posé` et `+ Socle`** disparaissent-elles au profit du code ? Je le recommande : sinon, deux réglages diraient la
   même chose, et le modèle sauvé perdrait son support.
2. **Le socle dans le STL** : fusionné au polyèdre (comme aujourd'hui), ou en pièce séparée, pour l'imprimer dans une autre
   couleur ? Je recommande de garder la fusion, puis d'ajouter la pièce séparée en option.
3. **La rotation** : le socle tourne-t-il avec le polyèdre (présentoir tournant), ou reste-t-il avec la table ? Je recommande qu'il
   tourne : le polyèdre et son socle forment un seul objet.
