# Étude : la caméra et le studio, éléments du langage

**État au 2026-12-18 : étude, rien n'est fait. Les six questions du paragraphe 9 sont tranchées, toutes comme recommandé. La mesure du paragraphe 5 est faite. L'étape 2, `camera(…)`, est faite le 2026-12-18 ; l'étape 3, `studio(…)` sans boîte, l'étape 4, la boîte, et l'étape 5, le jeu, le 2026-12-19.**

**Conclusion.**

- **La caméra devient un élément `camera(…)`**, comme `table(…)` ou `socle(…)`. Sur les huit réglages demandés, **six suffisent** :
  `target`, `azimuth`, `elevation`, `distance`, `roll`, `focal`. `position` reste permis, mais à la place d'`azimuth`,
  `elevation` et `distance`, jamais avec eux. Le tangage et le lacet font double emploi avec la cible : ils ne sont pas retenus.
- **Le studio devient un élément `studio(…) { … }`** qui contient les lumières (`light(key, …)`, `light(fill, …)`, `light(rim, …)`),
  la lumière d'ambiance, les reflets, le fond, et au choix **une boîte** (`box(…)`) ou **un lieu** (`place(…)`, l'actuel
  `BACKGROUND::`). Les trois familles de directives `CAMERA::`, `LIGHT::` et `BACKGROUND::` disparaissent.
- **Une lumière se règle par sa position, son intensité et sa température** (en kelvins), ou par une couleur quand la teinte ne
  vient pas d'un corps chauffé : le bleu de remplissage actuel (`#93c5fd`) n'a pas de température.
- **Le studio du jeu se reconstitue par un preset, `studio(bright)`.** Le jeu **n'a pas de boîte**. Mesuré (paragraphe 5) : il est
  plus lumineux **presque seulement parce que ses reflets sont 2,4 fois plus forts** (1 contre 0,42) : +7,6 de clarté perçue,
  ombres débouchées, au prix de couleurs 16 % moins saturées. La lampe principale ajoute un peu ; le remplissage, l'ambiance et
  le fond ne changent rien au modèle. La boîte reste une bonne idée, mais c'est une nouveauté, pas une copie du jeu.
- **Un défaut à corriger au passage** : aujourd'hui, l'aspect d'un modèle dépend du **thème de l'interface** (fond, force du dégradé
  des reflets, fond de la photo). Le studio doit le dire dans le code, pour qu'un modèle ait le même rendu chez tout le monde.

## 1. Ce qui existe

### La caméra

| Directive | Rôle | Limites |
|---|---|---|
| `CAMERA::azimuth` | angle autour de la verticale, en degrés | 35 par défaut |
| `CAMERA::elevation` | hauteur, en degrés | −85 à 85, 28 par défaut |
| `CAMERA::distance` | recul, en rayons du modèle | > 0,2, 4,1 par défaut |
| `CAMERA::target` | point visé : `x, y, z` ou `auto` (centre de ce qui est construit) | l'origine par défaut |
| `CAMERA::roll` | roulis, en degrés | −180 à 180 |
| `CAMERA::fov` | champ vertical, en degrés | 10 à 120, 42 par défaut |

Chaque valeur peut dépendre de `t` (`CAMERA::azimuth = 35 + 360 * t`). Le bouton de la vue qui garde le cadrage trouvé à la souris
écrit ces lignes ([visualSchema.js](../src/visualSchema.js), `framingFromCamera` dans [cameraFraming.js](../src/cameraFraming.js)).
Blender reçoit position, cible, vecteur haut et champ, avec un capteur de 24 mm en hauteur ([export_blend.py](../scripts/export_blend.py)).

### Les lumières

| | Vue du studio ([viewer.js](../src/viewer.js)) | Vue du jeu ([jeu/scene.js](../src/jeu/scene.js)) |
|---|---|---|
| Principale (`key`) | blanche, 1,6, en (4, 6, 5) | **#fff7ed (chaude), 2,1**, en (5, 7, 6) |
| Remplissage (`fill`) | #93c5fd, 0,65, en (−5, 2, −3) | #bae6fd, **0,85**, en (−5, 3, −4) |
| Contre-jour (`rim`) | #fde68a, 0,55, par-dessous et derrière | aucun |
| Ambiance (hémisphère) | ciel #e0f2fe, sol **#1e293b**, 0,85 | ciel #f8fafc, sol **#334155** (plus clair), 0,85 |
| Reflets (studio précalculé) | **0,42** | **1** (valeur par défaut de three.js) |
| Exposition (ACES) | 1,1 | 1,05 |
| Fond | #0f172a, ou #e6edf6 en thème clair | #0f172a, ou **#eef2f7** en thème clair |
| Champ de la caméra | 42° | 38° |
| Ombres | oui | non |

Le code ne règle que `key` et `fill` : `LIGHT::key_color`, `_intensity`, `_azimuth`, `_elevation`, et de même pour `fill`. Le
contre-jour, l'ambiance, les reflets et le fond ne se règlent pas. Les intensités du code ne sont pas celles de la vue : la vue
multiplie par 0,67 (`key`) et 0,6 (`fill`), Blender par 18/2,4 et 8,5/1,1. Dans Blender, les deux lampes sont des panneaux
(lumières de surface), à une distance qui suit la taille du modèle.

### Le lieu

`BACKGROUND::place`, `turn`, `light`, `blur` mettent une photographie panoramique autour du modèle. Elle remplace le fond et les
reflets, et les lampes du studio s'effacent devant elle.

### Ce que la migration touche

Relevé dans le dépôt : `CAMERA::` 155 fois dans 19 fichiers, `LIGHT::` 90 fois dans 25, `BACKGROUND::` 87 fois dans 16 (exemples,
tests, référence, manuel, tutoriel, guide du serveur MCP).

## 2. La caméra : faire le tri

Les huit réglages demandés, rangés par ce qu'ils décident :

| Réglage | Décide | Verdict |
|---|---|---|
| **cible** (`target`) | ce que l'on regarde | **gardé** : c'est ce qui permet `auto` et le cadrage qui suit le modèle |
| **azimut** | d'où l'on regarde, autour de la cible | **gardé** |
| **élévation** | d'où l'on regarde, en hauteur | **gardé** |
| **distance** | d'où l'on regarde, en recul | **gardé** |
| **position** `x, y, z` | d'où l'on regarde | **redondant** avec azimut, élévation et distance : les deux écritures disent la même chose. Permis à leur place, jamais avec eux |
| **orientation** | où l'on regarde | **redondant** : c'est la cible, ou le tangage et le lacet |
| **tangage** (pitch) | regarder plus haut ou plus bas | **redondant** dès qu'il y a une cible : il vaut −élévation. Ne servirait qu'à une caméra sans cible |
| **lacet** (yaw, non demandé) | regarder à gauche ou à droite | même chose que le tangage |
| **roulis** (`roll`) | pencher l'image | **gardé** : rien d'autre ne le donne |
| **focale** | le grossissement | **gardé**, à la place de `fov` : les deux disent la même chose |

**Recommandation : pas de tangage ni de lacet.** Une caméra sans cible ne marche plus avec `target: auto`, ni avec le recentrage,
ni avec le cadrage automatique des films, et elle tourne mal dans un film (`azimuth: 360 * t` tourne autour du modèle ; un lacet
qui tourne regarde ailleurs). Si un jour on veut décaler le modèle dans l'image sans bouger la caméra, c'est un **décentrement**
(`shift`, le *lens shift* de Blender), pas un tangage.

**La focale en millimètres plutôt que le champ en degrés.** C'est le réglage des photographes et celui de Blender, et il se lit
mieux : 50 mm est « normal », 85 mm un portrait, 24 mm un grand angle. Avec le capteur de 24 mm de haut déjà utilisé par Blender,
focale = 12 / tan(champ / 2) : le champ actuel de 42° fait **31 mm**, celui du jeu (38°) **35 mm**. `fov` peut rester lu, pour
les anciens modèles.

**À ne pas confondre** : reculer (distance) et allonger la focale grossissent tous deux le modèle, mais pas de la même façon. La
distance change la perspective, la focale ne change que le cadre. Les deux restent utiles : ensemble, ils font l'effet
« vertigo » d'un film.

**Pour plus tard, sans le décider ici** : la profondeur de champ (`aperture`, `focus`), que Blender et la photo savent faire.

### L'écriture proposée

```
camera(target: auto, azimuth: 36, elevation: 28, distance: 5.1, roll: -20, focal: 35)
```

Comme pour `table(…)`, un seul `camera(…)` par modèle ; tout réglage omis prend sa valeur par défaut. Chaque valeur peut dépendre
de `t`, comme aujourd'hui :

```
camera(target: auto, azimuth: 35 + 360 * t, elevation: 28)
```

Avec une position :

```
camera(position: [3, 2, 4], target: [0, 0.2, 0])
```

Point à vérifier en premier : les arguments nommés (`parseArgs` dans [dsl.js](../src/dsl.js)) lisent des nombres ; il faut
qu'ils lisent des expressions de `t` et des listes `x, y, z`, comme le font aujourd'hui les directives lues jusqu'au bout de la
ligne. Une liste s'écrit entre crochets (décidé, paragraphe 9) : sans eux, `position: 3, 2, 4, target: …` serait ambigu.

## 3. Le studio

### Ce qu'il contient

```
studio(bright) {
  light(key, azimuth: 38, elevation: 43, intensity: 1.2, temperature: 5600)
  light(fill, azimuth: -121, elevation: 20, intensity: 0.8, color: #bae6fd)
  light(rim, off)
  ambient(sky: #f8fafc, ground: #334155, intensity: 1)
  reflections(1)
  background(#eef2f7)
  box(color: #f1f5f9, size: 6)
}
```

| Élément | Rôle | Réglages |
|---|---|---|
| `studio(preset)` | point de départ : `classic` (le studio actuel) ou `bright` (celui du jeu). Les lignes du bloc le modifient | `classic` par défaut |
| `light(rôle, …)` | une lampe : `key`, `fill` ou `rim` | voir plus bas |
| `ambient(…)` | la lumière qui vient de partout (l'hémisphère) | `sky`, `ground`, `intensity` |
| `reflections(…)` | ce que reflètent les métaux et le verre (le studio précalculé) | intensité ; plus tard, le choix des panneaux |
| `background(…)` | la couleur derrière le modèle | une couleur ; **ne suit plus le thème de l'interface** |
| `box(…)` | la boîte de studio (paragraphe 4) | `color`, `size`, `material`… |
| `place(…)` | un lieu photographié, à la place de la boîte et du fond | `place(meadow, turn: 90 * t, light: 1, blur: 0.2)`, les réglages de `BACKGROUND::` |

`box` et `place` s'excluent : un message le dit si les deux sont là.

### Les lumières

```
light(key, azimuth: 38, elevation: 43, distance: 8, intensity: 1, temperature: 5600, size: 1)
```

| Réglage | Sens | Remarque |
|---|---|---|
| `azimuth`, `elevation` | d'où vient la lumière, autour du modèle | comme la caméra : un seul repère pour tout le studio |
| `distance` | à quelle distance, en rayons du modèle | sert à Blender (lampes de surface) et à la boîte (une lampe doit être dedans). Dans la vue, les lampes sont directionnelles : la distance n'y change rien |
| `position: [x, y, z]` | à la place des trois précédents | même règle que pour la caméra |
| `intensity` | force | **1 = la valeur du studio `classic`** pour chaque rôle, au lieu des unités actuelles (2,4 pour `key`, 1,1 pour `fill`) qui n'ont de sens pour personne |
| `temperature` | teinte d'un corps chauffé, en kelvins | 2700 (ampoule) à 6500 (ciel couvert) ; 1000 à 12 000 permis |
| `color` | teinte quelconque | **à la place** de `temperature` : un message si les deux sont là |
| `size` | taille du panneau, donc douceur des ombres | Blender et la photo seulement ; peut attendre |
| `off` | éteinte | |

**Pourquoi garder `color`** : la température ne donne que la ligne qui va du rouge orangé au blanc bleuté. Le remplissage du studio
(#93c5fd) et celui du jeu (#bae6fd) sont plus bleus ou plus cyan que tout corps chauffé : on ne les écrit pas en kelvins.

**La température dans les trois rendus.** On la convertit nous-mêmes en couleur (formule du corps noir, la même partout) et on
passe la couleur à la vue, à la photo et à Blender. Ainsi les trois rendus ne divergent pas selon la version de Blender.

**Trois rôles, pas de lampes libres pour commencer.** La vue, la photo ([photoRender.js](../src/photoRender.js), qui trace des
rayons) et Blender connaissent déjà `key` et `fill` ; `rim` n'existe que dans la vue. Ajouter un nombre libre de lampes
(`light(…)` sans rôle) touche la photo et le précalcul des reflets : c'est une seconde étape, si le besoin se montre.

**L'intensité 1 par rôle** est un changement d'unité : la conversion des anciens modèles est mécanique (`key_intensity = 2.4` donne
`intensity: 1`).

## 4. La boîte de studio

Le jeu n'en a pas : son fond est une couleur unie. Ce qui est proposé ici est donc neuf : **un cyclo**, le fond des studios de
photo, un sol et un mur du fond raccordés par une courbe, sans arête visible, qui s'efface dans le fond.

| Réglage | Sens | Par défaut |
|---|---|---|
| `color` | sa teinte | celle du fond |
| `material` | sa matière (`matte`, `paper`…, les matières du studio) | mate |
| `size` | sa largeur, en rayons du modèle | 6 |
| `height` | la hauteur du mur | 3 |
| `curve` | le rayon de la courbe entre sol et mur | 1 |
| `turn` | son orientation autour de la verticale | 0 : le mur face à la caméra par défaut |
| `walls` | `1` (le fond seul) ou `3` (fond et deux côtés, plus lumineux) | 1 |

**Ce qu'elle apporte** : un sol qui reçoit l'ombre (la vue sait déjà la faire, depuis l'étude du socle), et une lumière renvoyée
par le sol et le mur. Dans Blender, ce renvoi est calculé. Dans la vue, on l'imite de deux façons : la couleur `ground` de l'ambiance
prend celle du sol de la boîte, et le précalcul des reflets ([studioEnvironment.js](../src/studioEnvironment.js)) met la boîte
dans la scène qu'il cuit, pour que les métaux la reflètent.

**Avec la pose** : le modèle posé est sur le sol de la boîte, comme sur le sol d'un lieu. Une `table` est posée sur le sol de la
boîte. Le modèle suspendu ou libre flotte au-dessus, son ombre au sol.

**Avec la caméra** : une caméra très basse ou très reculée voit le bord de la boîte. Soit on borne `distance` et `elevation` quand
il y a une boîte, soit le bord se fond dans le fond (comme la table `wide`). **Je recommande le fondu** : il ne gêne aucun cadrage.

## 5. Reconstituer le studio du jeu

`studio(bright)` reprend les valeurs du tableau du paragraphe 1, colonne du jeu :

| Élément | `classic` | `bright` |
|---|---|---|
| `key` | blanche, 1 | `temperature: 6000` (≈ #fff7ed), **1,3** |
| `fill` | #93c5fd, 1 | `color: #bae6fd`, **1,3** |
| `rim` | #fde68a, 1 | `off` |
| `ambient` | ciel #e0f2fe, sol #1e293b, 0,85 | ciel #f8fafc, sol **#334155**, 0,85 |
| `reflections` | 0,42 | **1** |
| `background` | selon le thème | **#eef2f7** |
| exposition | 1,1 | 1,05 |

Un réglage reste à décider : **le champ du jeu (38°, soit 35 mm) va dans `camera(…)`, pas dans le studio**. Le preset éclaire, il
ne cadre pas.

### Mesure du 2026-12-18 : ce qui rend le jeu plus lumineux

La vue du studio, dans Edge (WebGL, carte graphique intégrée), avec chaque écart du jeu appliqué **seul**, puis tous ensemble.
Le modèle est un icosaèdre tronqué : faces de cinq couleurs en plastique, arêtes en métal. On mesure sur les seuls pixels du
modèle : la clarté perçue (L\* de CIELAB, de 0 à 100) et la saturation (écart entre la plus forte et la plus faible composante,
en %). Le thème clair sert de référence.

| Variante | L\* moyen | L\* des ombres (5 % les plus sombres) | Saturation |
|---|---|---|---|
| studio, thème sombre | 66,0 | 29,1 | |
| **studio, thème clair (référence)** | **67,3** | **32,4** | **40,3** |
| + reflets à 1 | **74,9 (+7,6)** | **42,6 (+10,2)** | 33,9 (−16 %) |
| + lampe principale du jeu | 68,7 (+1,4) | 34,7 (+2,3) | 39,6 |
| + remplissage du jeu, sans contre-jour | 67,2 (0) | 32,4 | |
| + ambiance du jeu | 67,6 (+0,3) | 33,3 | |
| + fond et exposition du jeu | 66,5 (−0,8) | 31,4 | |
| tout le jeu | 75,0 | 41,1 | |
| tout le jeu sauf les reflets | 68,1 (+0,8) | 32,3 | |
| les pièces dans la matière du jeu (plastique verni), tout le jeu | 76,2 | 41,8 | |

![Le même modèle sous six éclairages](etude-camera-et-studio.jpg)

*En haut : studio en thème sombre, studio en thème clair, avec les reflets à 1. En bas : tout le jeu sauf les reflets, tout le
jeu, tout le jeu avec la matière des pièces du jeu.*

**Les reflets font presque tout.** Seuls, ils donnent 90 % du gain de clarté, et surtout ils débouchent les ombres (+10 L\*). La
lampe principale ajoute un peu, le reste ne compte pas. La matière des pièces du jeu non plus (+1). Le fond clair n'éclaire pas
le modèle : il change l'image, pas l'objet. C'est lui qui fait l'impression d'une image claire, mais il existe déjà dans le
thème clair (#e6edf6, presque le #eef2f7 du jeu).

**Le prix : des couleurs plus pâles.** Le studio reflété est clair : à 1, il ajoute du blanc partout, et la saturation baisse de
16 %. Mesuré aux niveaux intermédiaires :

| Reflets | 0,42 (actuel) | 0,55 | 0,7 | 0,85 | 1 (jeu) |
|---|---|---|---|---|---|
| L\* moyen | 67,3 | 68,8 | 71,0 | 73,1 | 74,9 |
| Saturation | 40,3 | 39,0 | 37,2 | 35,5 | 33,9 |

**Conséquences pour le studio.**

- `studio(bright)` se réduit pour l'essentiel à **`reflections(1)` et la lampe principale du jeu**. Le remplissage, le contre-jour
  et l'ambiance du jeu peuvent rester ceux de `classic` sans perte visible ; les garder dans le preset ne coûte rien.
- **`reflections` est le réglage qui compte le plus** : c'est lui qui doit avoir le curseur et l'infobulle les plus clairs. Une
  valeur moyenne (0,7) donne déjà deux tiers du gain pour une perte de saturation moitié moindre.
- **`classic` ne change pas** : les modèles existants gardent leur aspect.
- **Blender ne reçoit pas ce réglage aujourd'hui** : ses reflets viennent de son propre monde (le dégradé et les panneaux), dont la
  force ne suit pas `reflections`. Pour que `bright` vaille aussi au rendu, il faut le transmettre au monde de Blender et au
  panorama de la photo ; à vérifier par un rendu Blender, sur une machine qui a une vraie carte graphique.

Méthode : un script Playwright ouvre la vue, injecte le modèle, change les lampes et les matières de la scène three.js, et lit
l'image ; le masque du modèle vient d'une capture sur fond magenta. Il n'est pas dans le dépôt.

**Correction du 2026-12-19** : le jeu n'avait en fait aucun reflet du studio (étape 5, paragraphe 8). Ces mesures valent
pour la vue du studio avec les réglages que le jeu croyait avoir, et `bright` en reste le résultat ; le jeu, lui, garde
son aspect sans reflets.

Une fois `bright` fait, le jeu peut lire son studio dans le même module que le studio, au lieu de ses lampes écrites à la main :
c'est l'objet « théâtre » commun prévu par [l'étude du jeu](etude-jeu-de-construction.md).

## 6. Le thème de l'interface

Aujourd'hui, le thème clair ou sombre de l'interface change : la couleur du fond de la vue, la force du dégradé des reflets
(1,1 contre 0,85), et le fond de la photo transparente. Un même modèle n'a donc pas le même aspect chez deux personnes.

**Recommandation** : le studio fixe le fond et les reflets. Sans `studio(…)` dans le code, la vue garde son comportement actuel
(le fond suit le thème), pour que les modèles existants ne changent pas. Avec `studio(…)`, le thème n'y touche plus.

## 7. Migration

1. **Lire l'ancien, écrire le nouveau.** Le lecteur accepte encore `CAMERA::`, `LIGHT::` et `BACKGROUND::`, et les range dans la
   même structure que `camera(…)` et `studio(…)`. Le bouton qui garde le cadrage, le concepteur et le serveur MCP n'écrivent plus
   que la nouvelle forme. Mélanger les deux dans un même modèle est une erreur, avec un message.
2. **Convertir le dépôt d'un coup** par un script : exemples, tests, référence, manuel, tutoriel, guide MCP (les 332 occurrences
   relevées). Les intensités sont converties à la nouvelle unité, `fov` en `focal`.
3. **Retirer l'ancienne lecture** plus tard, quand plus aucun modèle sauvé ne l'utilise ; le stockage local peut en contenir.
   Je recommande de la garder, en affichant un avertissement « ancienne écriture ».

## 8. Ordre des étapes

1. ~~**Mesure**~~ : faite le 2026-12-18 (paragraphe 5) ; ce sont les reflets.
2. ~~**`camera(…)`**~~ : faite le 2026-12-18. Langage, vue, photo, film, Blender, bouton du cadrage, concepteur (curseur et piste *Focale*), guide MCP, référence, manuel, README. Les lignes `CAMERA::` sont encore lues (`fov` devient `focal`), jamais mêlées à `camera(…)` ; un `CAMERA::fov` qui suit `t` est refusé, avec un message. Le dépôt est converti. Ajouté ensuite : `format` (square, wide, tall) dans `camera(…)`, à la place de `FILM::format` (encore lu) ; il vaut pour le film, la photo et l'image fixe de Blender. « Cadre du film » devient « Cadre de rendu », un bouton de la barre de la vue.
3. ~~**`studio(…)` sans boîte**~~ : faite le 2026-12-19. `light(key | fill | rim, …)` (azimut, élévation ou position,
   intensité, température ou couleur, `off`), `ambient`, `reflections`, `background`, `place`, presets `classic` et `bright`,
   chaque valeur pouvant suivre `t`. Le module commun est [studio.js](../src/studio.js) (`studioAtTime`), lu par la vue, la
   photo, le GLB, Blender et le film. Avec `studio(…)`, le fond, le dégradé reflété et l'exposition ne suivent plus le thème
   (`classic` écrit prend le fond sombre). Les lignes `LIGHT::` et `BACKGROUND::` sont encore lues, jamais mêlées à
   `studio(…)` ; le concepteur écrit la nouvelle forme ; le dépôt est converti. Limites : `rim` et `ambient` ne vont pas
   dans Blender (son monde éclaire déjà), et le fond de Blender ne suit pas `t`. Vérifié par des rendus Blender 5.2 :
   `bright` plus clair et plus pâle, la température de la lampe, le fond à la couleur exacte, un lieu qui tourne dans un
   film. `distance` et `size` des lampes attendent la boîte.
4. ~~**`box(…)`**~~ : faite le 2026-12-19. Le module commun est [studioBox.js](../src/studioBox.js) : la géométrie du cyclo
   (sol, courbe, mur, et avec `walls: 3` deux côtés aux coins arrondis), où il se place (`boxPlacement`) et son maillage
   `StudioBox`, le même pour la vue, ◉ Photo, le GLB et Blender. Chaque sommet porte dans sa deuxième UV sa distance au bord :
   la vue fond la boîte dans la couleur du fond, la photo et Blender la rendent transparente. Le mur fait face à la caméra
   du code au temps 0 ; le sol passe sous le socle ou sous le pied de la table, sinon à un quart de rayon sous le modèle.
   Une table y prend les formes de celle d'un lieu, et la hauteur du mur se compte au-dessus d'elle. La boîte reçoit
   l'ombre de la lampe principale ; le précalcul des reflets la met dans sa scène, assombrie de moitié. Les réglages ne
   suivent pas `t` ; une boîte exclut un lieu ; le STL et l'OBJ l'ignorent. La couleur `ground` de l'ambiance prise au sol de
   la boîte : faite le 2026-12-19 (`bounce` dans `studioAtTime`), dans la vue seulement, sauf `ambient(ground: …)` écrit ;
   la couleur pleine de la boîte (`BOX_BOUNCE` à 1), car à 0,6 elle ne se voyait pas. `distance` et `size` des lampes :
   faits le 2026-12-19, en rayons du modèle (`distance` de 1,5 à 40, `size` de 0,1 à 20, 2,8 pour `key` et 3,6 pour les
   autres par défaut). La lumière au centre du modèle reste la même quelle que soit la distance, comme le faisaient déjà
   ◉ Photo et Blender ; les deux se voient dans ◉ Photo, le film en qualité photo et Blender, pas dans la vue, sauf le
   reflet de la lampe principale, qui suit sa distance. `box(hidden: 1, …)` cache la boîte partout sans perdre ses
   réglages : l'œil de la carte *Boîte* l'écrit, comme celui du socle et de la table.
   Le 2026-12-19 aussi : un modèle posé sur une face (`POLYHEDRA::stand`) ou qui se déplie est posé sur le sol de la
   boîte, comme sur une table (`restsOnBox`, dans [hasSupport.js](../src/hasSupport.js)), et sa face du bas ne glisse
   pas pendant le dépliage. La boîte se mesure sur le modèle fini (`steadyRadius`) et un film la tient immobile : elle suivait la
   sphère du modèle à chaque image, et le film du dépliage clignotait. Dans le concepteur, la carte *Studio* règle aussi les deux couleurs de l'ambiance ; celle du bas
   montre la couleur de la boîte tant qu'aucune n'est écrite, et ↺ efface une couleur écrite. Vérifié par des rendus Blender 5.2.
   Le concepteur, le 2026-12-19 : dans le *Décor*, une carte *Studio* (studio tout fait, les trois lampes allumées ou
   non, leur intensité, leur direction et leur température, les reflets, la lumière d'ambiance, le fond) et une carte
   *Boîte* (la poser, sa couleur, sa matière, ses tailles, son orientation, ses côtés). Rien n'est écrit tant qu'aucun
   réglage ne bouge ; une boîte remplace le lieu, et un lieu la boîte.
5. ~~**Le jeu**~~ : fait le 2026-12-19. Le jeu lit son studio comme le studio lit celui d'un modèle (`studioAtTime`, puis
   `viewLamps`, les lampes de la vue désormais communes, dans [studio.js](../src/studio.js)), au lieu de ses lampes écrites à
   la main. **Découverte : le jeu n'a jamais eu les reflets du studio.** Il lisait `_env.texture`, alors que
   `createStudioEnvironment` rend la texture elle-même : son environnement restait vide (sauf après la chambre d'enfant, dont
   il gardait l'environnement). La mesure du paragraphe 5 prêtait donc au jeu des reflets à 1 qu'il n'avait pas. Décision :
   le jeu garde son aspect. Son studio ([gameStudio.js](../src/jeu/gameStudio.js)) est `studio(bright)` avec
   `reflections(0)`, ses lampes à leur place d'avant et une lumière blanche par-dessous (`rim`) pour les billes d'acier ;
   page sombre : `ambient(intensity: 0.65)` et `background(#0f172a)`. Mesuré : l'image ne change pas (au plus 4 niveaux
   sur 255). `bright` reste tel quel dans le studio. Changements visibles : revenir de la chambre d'enfant au studio ne
   garde plus ses reflets, et ◉ Photo du jeu, qui traçait le studio à pleine force, suit maintenant la vue, sans reflets.
6. À chaque étape, ce que demandent les [règles de conception](regles-de-conception.md) : référence, aide-mémoire, guide MCP,
   manuel, tutoriel et ses captures, infobulles, dix langues.

## 9. Décisions

Tranchées le 2026-12-18, toutes comme recommandé :

1. **Pas de tangage ni de lacet** : la caméra a toujours une cible.
2. **`focal`, en millimètres** : `fov` n'est plus écrit ; il reste lu dans les anciens modèles, converti en focale.
3. **Listes entre crochets** : `position: [3, 2, 4]`, `target: [0, 0.2, 0]`.
4. **Intensité : 1 = la valeur du studio `classic`** pour chaque lampe.
5. **Le lieu est dans `studio(…)`** : `place(…)`, à la place de `box(…)`.
6. **Presets `classic` et `bright`.**
