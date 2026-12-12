# Étude : l'export STL et ce que le studio en dit

**Conclusion.**

- **L'export STL ne perd plus rien.** Avant, il échouait si le corps du polyèdre ne fermait pas un volume. Pire, il **omettait
  sans le dire** une pièce qui ne fermait pas, et un corps ouvert. Désormais, ce qui ne peut pas être fusionné est ajouté au STL
  tel quel, et un message donne le nombre de triangles concernés.
- **Sur le nombre de pièces, le studio et MeshLab sont d'accord**, une fois qu'on sait ce que chacun compte. MeshLab compte
  les *surfaces* fermées, et une cavité fermée à l'intérieur du modèle en est une. Nous comptons les *volumes pleins*. En
  séparant les surfaces selon le signe de leur volume, les deux comptes coïncident dans les 118 cas où MeshLab peut le faire.
- **Le badge « imprimable » se trompe souvent.** Il l'affirme pour 143 des 149 cas. MeshLab trouve pourtant des faces qui
  se traversent dans 49 d'entre eux, et ces croisements résistent au soudage des sommets presque confondus. Manifold-3D, qui
  fait nos fusions, suppose que chaque pièce qu'on lui donne est un volume propre. Quand une pièce se traverse elle-même (la
  surface d'un polyèdre étoilé, la plaque d'une face étoilée), il la garde telle quelle et la dit « manifold ».
- **Il dit aussi « 1 bloc » quand le modèle contient des cavités fermées** (33 cas propres sur 95). C'est juste pour le
  plastique fondu, mais pas pour la résine, qui reste piégée dans une cavité.
- **Proposition : retirer le mot « imprimable ».** Le badge donnerait des faits vérifiables : volume fermé ou non, nombre de
  pièces, nombre de cavités, faces qui se croisent. L'impression dépend aussi de l'épaisseur des parois, des surplombs et de la
  matière : c'est l'affaire de l'utilisateur et de son slicer.

## Ce qui a été changé pour l'étude

`buildWatertightManifold()` ([src/manifoldBuilder.js](../src/manifoldBuilder.js)) fusionne comme avant le corps, les pièces
des faces, des arêtes et des sommets. Ce qui ne ferme pas un volume (corps ouvert, corps ou pièce que Manifold refuse) n'est
plus perdu : ses triangles sont ajoutés au STL au même endroit et à la même échelle. Le résultat dit combien (`looseTriangles`)
et d'où ils viennent (`loose`). Le studio l'annonce après l'export, et `hedra build --stl` l'écrit dans son rapport. Avant,
un corps qui ne fermait pas arrêtait l'export (« Le corps du polyèdre n'est pas fermé/manifold »).

## Méthode

[scripts/etude-stl.mjs](../scripts/etude-stl.mjs) écrit le STL de 149 cas, et ce que le studio dit de chacun (le badge, comme
dans l'interface) :

| Famille | Polyèdres | Habillages |
|---|---|---|
| Convexes | Tetrahedron, Cube, Dodecahedron, TruncatedIcosahedron, Rhombicosidodecahedron, LsnubDodecahedron, RhombicTriacontahedron, SnubDisphenoid, Bilunabirotunda, ElongatedPentagonalGyrobirotunda | faces simples, extrusion légère |
| Auto-intersectants | SmallStellatedDodecahedron, GreatStellatedDodecahedron, GreatDodecahedron, GreatIcosahedron, SmallDitrigonalIcosidodecahedron, CubitruncatedCuboctahedron, Tetrahemihexahedron, SmallCubicuboctahedron | faces simples, extrusion légère |
| Faces non convexes | Szilassi1, Csaszar1, KleinBasic, HeptagonalDodecahedronA_C3_1, RegularHexagonalToroid13A | faces simples, extrusion légère |
| Exemples | les 103 exemples du studio | tels quels |

« Faces simples » et « extrusion légère » sont les habillages *Colorées* et *Extrudées* (plaques de 0,02 centrées).

[scripts/etude-stl-meshlab.py](../scripts/etude-stl-meshlab.py) mesure ces fichiers avec **pymeshlab**, la bibliothèque de
MeshLab (mêmes filtres que l'application) : composantes connexes, arêtes de bord, arêtes et sommets non manifold, faces qui se
croisent, volume de chaque surface fermée. Avec `WELD_MM=0.0001`, il soude d'abord les sommets distants de moins de
0,0001 mm, comme le font les slicers.

```sh
node scripts/etude-stl.mjs /tmp/etude-stl
python3 -m venv /tmp/venv && /tmp/venv/bin/pip install pymeshlab
/tmp/venv/bin/python scripts/etude-stl-meshlab.py /tmp/etude-stl
WELD_MM=0.0001 /tmp/venv/bin/python scripts/etude-stl-meshlab.py /tmp/etude-stl
```

## Résultats

Classement selon MeshLab, après soudure à 0,0001 mm :

| | Cas | Badge du studio |
|---|---|---|
| Non fusionné (corps qui ne ferme pas) | 5 | non étanche : **juste** |
| Propre | 62 | imprimable : juste |
| Propre, avec cavité(s) fermée(s) | 33 | imprimable, 1 bloc : à préciser |
| Des faces se croisent | 49 | imprimable : **faux** |

Par famille :

| Famille / habillage | Propre | Propre avec cavités | Se croise | Non fusionné |
|---|---|---|---|---|
| Convexes, faces simples | 10 | | | |
| Convexes, extrusion légère | | 8 | 2 | |
| Auto-intersectants, faces simples | | | 4 | 4 |
| Auto-intersectants, extrusion légère | | 5 | 3 | |
| Faces non convexes, faces simples | 5 | | | |
| Faces non convexes, extrusion légère | | | 5 | |
| Exemples | 47 | 20 | 35 | 1 |

### Composantes connexes : un désaccord apparent

Sans précaution, MeshLab et le studio ne donnent le même nombre de composantes que dans 80 cas sur 149. Pour les plaques
d'un cube, MeshLab compte 2 composantes et le studio 1 bloc. Les plaques, soudées aux arêtes, enferment un vide : la surface
extérieure et celle du vide sont deux composantes pour MeshLab. Le studio, lui, ne compte que les volumes positifs (les
cavités ont un volume négatif). En séparant les surfaces de MeshLab selon le signe de leur volume, les deux comptes coïncident
dans les **118 cas sur 118** où MeshLab le permet. Dans les 26 autres, des arêtes non manifold l'en empêchent.

Les cavités sont nombreuses dans les polyèdres étoilés : 13 dans le petit dodécaèdre étoilé en plaques, plus de 600 dans le
grand icosidodécaèdre tronqué en vitrail.

### Faces qui se croisent : deux causes

MeshLab trouve des faces qui se croisent dans 66 des 144 cas fusionnés. Il y en a de deux sortes :

1. **Des sommets presque confondus.** Après une union, Manifold rend parfois deux sommets distincts à moins de 0,0001 mm
   l'un de l'autre, et des triangles d'aire nulle. Le STL les garde, et MeshLab y voit des croisements et des arêtes
   non manifold. Une soudure à 0,0001 mm en fait disparaître une partie, par exemple tous ceux de l'icosaèdre tronqué en plaques
   (84 faces « croisées », de hauteur médiane nulle). `simplify()` de Manifold, essayé à 0,001 mm, n'y change presque rien.
2. **De vrais croisements**, qui résistent à la soudure. Sur le petit dodécaèdre étoilé en faces simples, ce sont 120 triangles
   d'environ 140 mm². Le corps d'un polyèdre étoilé est une surface qui se traverse : Manifold l'accepte (chaque arête y borde
   deux triangles) mais ne la répare pas, et l'ancien badge la disait « étanche, 1 bloc, imprimable ». Il en va de même des plaques
   bâties sur des faces étoilées ou croisées, et des exemples qui en sont faits (étoiles en métal, duaux croisés, vitraux).

Restent à expliquer : les plaques du snub disphénoïde et du snub dodécaèdre (convexes), et celles des polyèdres à faces non
convexes, qui se croisent encore après soudure.

### Ce qui ne ferme pas

Les 5 cas non fusionnés sont quatre polyèdres auto-intersectants en faces simples, dont le corps ne forme pas un volume (des
faces étoilées qui ne suivent pas les arêtes de leurs voisines, ou une surface à une seule face comme le tétrahémihexaèdre),
et l'exemple *cage* (faces ouvertes). Le
studio et MeshLab sont d'accord : bords ouverts ou arêtes non manifold.

## Ce que le badge est devenu

Une ligne de faits, chacun vérifiable dans MeshLab ou un slicer, sans verdict :

- **Volume fermé** ou **N triangles hors volume** (non fusionnés, exportés tels quels) ;
- **N pièces** (volumes pleins séparés) ;
- **N cavités** (volumes négatifs que `decompose()` donnait déjà et qu'on jetait) : gênantes en résine, sans effet en
  plastique fondu ;
- **N triangles qui se croisent**, s'il y en a.

L'infobulle rappelle le reste : épaisseur des parois, surplombs, matière et réglages dépendent de l'imprimante et du slicer.
Le mot « imprimable » a quitté l'interface. L'API, la ligne de commande et le serveur MCP gardent le champ `printable`, qui
ne veut plus dire que « volume fermé, 1 pièce » ; `watertight` y ajoute « aucun croisement trouvé ».

### Comment les croisements sont cherchés

Chaque pièce est testée **avant la fusion** (corps, plaque, tube, boule), triangle contre triangle
([src/selfCrossing.js](../src/selfCrossing.js)) :

- chaque triangle est rétréci de 1e-5 vers son centre, pour que deux voisins qui partagent une arête ou un sommet ne se
  touchent plus ;
- un segment est testé contre un triangle (Möller–Trumbore), avec un seuil de parallélisme relatif : sans lui, deux
  triangles voisins coplanaires se « croisaient » ;
- un balayage selon x écarte les paires éloignées.

Sur les 149 cas, ce test ne donne **aucun faux positif**, et il retrouve exactement les comptes de MeshLab là où il les
mesure : 120 triangles sur le petit dodécaèdre étoilé en faces simples, 34 sur les plaques du Szilassi, 290 sur la gravure en
étoile. Ces deux derniers cas sont donc de vrais croisements : une plaque du Szilassi, polyèdre à faces non convexes, traverse
sa voisine, et une gravure dont le motif dépasse la face perce la plaque d'à côté.

Ce qu'il ne voit pas : les croisements **nés de l'union** elle-même, entre pièces chacune propre. Le même test sur le maillage
final en trouve davantage, mais n'est d'accord avec MeshLab que dans 120 cas sur 144 environ et prend jusqu'à 10 s sur
188 000 triangles. Il n'est donc pas dans le badge, et l'infobulle le dit.

## Pistes, dans l'ordre

1. **Réparer ce qui peut l'être.** Une surface étoilée qui se traverse a un intérieur bien défini (règle de l'enroulement).
   Manifold sait reconstruire ce volume à partir d'un contour 2D (`CrossSection`), pas d'une surface 3D. Une piste est de bâtir
   ces corps autrement : union de pyramides depuis le centre, une par face.
2. **Souder les sommets presque confondus à l'export**, puis vérifier avec MeshLab que les croisements de la première sorte
   disparaissent tous.
3. **Comprendre les croisements nés de l'union** (snub disphénoïde, snub dodécaèdre en plaques) : sommets presque confondus,
   ou vrai défaut de Manifold ?
4. **Faire de cette étude un test** : les 149 cas, avec le compte attendu de pièces, de cavités et de croisements, pour
   qu'une régression se voie.
