# Étude : de vrais fonds autour du modèle

**État au 2026-12-16 : étude seule, rien n'est fait.**

**Conclusion.**

- **C'est faisable, et l'effet est fort** : le lieu éclaire le modèle, donne sa teinte aux matières et se reflète dans les métaux.
- **Des photos pour les lieux, du calcul pour le ciel étoilé et le fond marin.** Les deux photos de nuit essayées sont
  mauvaises, et la recherche « underwater » ne donne rien sur Poly Haven.
- **Poids : 0,9 à 1,5 Mo par lieu photographié**, chargé seulement quand on le choisit.
- **Licence sans obstacle** : les images de Poly Haven sont en CC0. On peut les mettre dans le dépôt.
- **Le vrai travail est de poser le modèle dans le lieu.** Un fond seul le laisse flotter.

![Douze essais de fonds](etude-fonds.jpg)

*Essais du 2026-12-16, rendus par Blender, sans aucune lampe : toute la lumière vient du fond. Le même modèle partout. En haut,
la prairie : fond seul, ombre au sol, table, table et fond flou. Au milieu : chapelle, chapelle floue, serre floue, neige avec
ombre au sol. En bas : ciel étoilé calculé, le même quatre fois plus clair, fond marin calculé, grotte.*

## 1. Ce qui existe

La vue, ◉ Photo et Blender ont une couleur unie derrière le modèle, et un studio invisible que les métaux reflètent (un dégradé
et trois panneaux lumineux). La case `Nuit` de la vue baisse ce studio. Aucun lieu.

## 2. Les images

Une image HDRI est un panorama complet (360° sur 180°) qui garde la vraie force des lumières : le soleil y est bien plus clair
que l'herbe. C'est ce qui fait de vraies ombres et de vrais reflets.

**Source.** [Poly Haven](https://polyhaven.com/hdris) a 1004 HDRI. Sa [licence](https://polyhaven.com/license) est CC0 : usage
et redistribution libres, sans obligation de citer. On citera quand même les auteurs dans la page des crédits. On copie les
images dans le dépôt, plutôt que de les demander à leur serveur à chaque visite : les conditions de leur interface (API) n'ont
pas été vérifiées, et le studio n'a alors pas besoin d'eux pour marcher.

**Ce qu'on y trouve** pour les idées de la liste :

| Idée | Image | Avis |
|---|---|---|
| Clairière | `meadow_2` | très bonne |
| Cathédrale | `small_cathedral` | une petite chapelle claire ; pas de grande nef trouvée |
| Cave, grotte | `small_cave` | bonne, à éclaircir deux fois |
| Serre | `abandoned_greenhouse` | bonne avec un fond flou (il y a des graffitis) |
| Neige | `snowy_forest_path_01` | très bonne |
| Nuit étoilée | `satara_night_no_lamps`, `rogland_clear_night` | mauvaises : du grain, peu d'étoiles |
| Fond marin | aucune | à calculer |
| Véranda | `veranda` | pas essayée |

**Le poids.** Un HDRI de 4096 pixels de large pèse 26 Mo. On n'a pas besoin de tout cela. On sépare :

- ce que l'on **voit** : une image ordinaire de 4096 pixels en WebP, **0,5 Mo** (chapelle) à **1,1 Mo** (prairie) ;
- ce qui **éclaire** : le HDRI réduit à 512 pixels, **0,4 Mo**.

La vue a un champ de 42° : sa hauteur ne montre que 480 des 2048 pixels de haut. Le fond est donc toujours un peu flou, comme
derrière un sujet photographié de près. C'est plutôt un avantage.

## 3. Les fonds calculés

- **Le ciel étoilé** : 14 000 étoiles de force et de teinte variées, une voie lactée. Il éclaire très peu : le modèle est presque
  noir. Il lui faut les lampes du studio, baissées, ou un ciel plus clair. Les étoiles de l'essai sont trop grosses.
- **Le fond marin** : un dégradé, la lumière de la surface en haut. L'or y devient vert et une ombre douce pose le modèle. L'essai
  est trop uni : il y manque des rayons, des particules, peut-être un fond de sable.

On peut les dessiner deux fois (dans la vue et dans Blender), ou les calculer en image une fois pour toutes. **Je recommande
l'image**, la même pour la vue, ◉ Photo et Blender, au même format que les photos.

## 4. Poser le modèle

| | Ce qu'on voit | Jugement |
|---|---|---|
| Ni socle, ni table | le modèle flotte | bon pour les étoiles et la mer, étrange ailleurs |
| Socle, sans table | le socle pose son ombre sur le sol du lieu | **le plus beau** dehors (prairie, neige) |
| Table | une table ronde **à bord net**, dans le lieu | **sûr partout**, surtout dedans et avec un fond flou |

Aujourd'hui la table se fond dans la couleur du fond. Devant un lieu, elle doit avoir un bord.

**La limite à connaître :** le lieu est une image infiniment loin. Quand on s'approche ou qu'on regarde de haut, le sol ne suit
pas, et l'ombre semble glisser. On peut projeter le bas de l'image sur un vrai sol (three.js a `GroundedSkybox` pour cela), au
prix d'un sol étiré sous le modèle. À essayer plus tard, seulement si le défaut gêne.

## 5. Dans le langage

Comme la caméra et les lampes, des directives :

```
BACKGROUND::place = meadow      # meadow, chapel, greenhouse, cave, snow, stars, sea
BACKGROUND::turn = 60           # tourne le lieu, en degrés : où est le soleil, ce qu'on voit derrière
BACKGROUND::light = 1           # la force de sa lumière
BACKGROUND::blur = 0.3          # le flou du fond, de 0 à 1
```

- `turn`, `light` et `blur` acceptent `t` : le soleil tourne autour du modèle.
- Sans `BACKGROUND::place`, rien ne change.
- Avec un lieu, les lampes du studio s'éteignent, sauf celles qu'une ligne `LIGHT::` règle. Sinon le modèle a deux soleils.
- Le concepteur : une partie « Décor », avec les lieux en vignettes, comme les socles et les tables (faite le 2026-12-16).

## 6. Les trois moteurs

| | Le fond | L'ombre sur le sol du lieu |
|---|---|---|
| Vue | `scene.background` et `scene.environment`, prévus par three.js, flou compris ; pas encore essayé | le soleil du lieu doit devenir une lampe : sa direction se lit dans le HDRI |
| ◉ Photo | elle lit déjà un panorama ; le fond reste à afficher | à essayer |
| Blender | essayé, 1 à 2 s par image de 600 × 450 | essayé (*shadow catcher*) |

**Fait le 2026-12-16** (étape 1) : la vue et Blender, et ◉ Photo en même temps, car elle n'a demandé que quelques lignes. Trois choses
apprises en route :

- Blender écrête les HDR qu'il enregistre : le soleil du pré y perdait toute sa force. [convert_places.py](../scripts/convert_places.py)
  les écrit lui-même.
- L'image que l'on voit est passée par AgX avant d'être mise en 8 bits. Elle garde ainsi la lumière du ciel, la vue la montre telle
  quelle, et Blender la retransforme en lumière (à quelques centièmes près, mesuré sur trois lieux).
- Chaque lieu est tourné et sa lumière réglée d'avance, pour que `turn = 0` et `light = 1` conviennent à la première vue.

## 7. Ordre proposé

1. **Les photos et le langage**, dans la vue et Blender : cinq lieux, `turn`, `light`, `blur`, la table à bord net.
2. **L'ombre** : celle du soleil dans la vue, sur la table, puis celle du modèle sur le sol du lieu. Fait le 2026-12-16.
3. **Les fonds calculés** : étoiles et mer.
4. **Le concepteur** : les vignettes.

## Pour reproduire

Scripts jetables, hors du dépôt : le modèle exporté en GLB, un monde Blender avec le HDRI en 2048 pixels, 48 échantillons.
