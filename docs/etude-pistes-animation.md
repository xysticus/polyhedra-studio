# Étude : des pistes d'animation sous le curseur de temps

Étude du 2026-12-15. L'idée : quand une face, une arête ou un sommet dont un réglage est animé est sélectionné, une piste par
réglage animé apparaît sous la piste de lecture. Elle montre le début, la fin, l'incrément et les « ressorts » qui
assouplissent le mouvement. Quand rien n'est sélectionné, on voit les pistes des éléments animés globalement.

**État au 2026-12-15 : les trois étapes sont faites**, la deuxième autrement que proposé plus bas, dans
[src/timeTrack.js](../src/timeTrack.js) (lire et écrire) et [src/timeTracks.js](../src/timeTracks.js) (afficher).

Les choix pris en route :

- Les matières et les formes partagées se montrent avec la règle, comme proposé (question 3).
- Un réglage qu'on anime finit sur sa valeur fixe : le modèle de `t = 1` ne change pas. Retirer l'animation garde cette valeur.
- Un modèle fixe n'a pas de curseur de temps : on l'anime par le bouton ⏱ d'un réglage, ou par la liste **⏱ Animer…** du panneau
  de droite quand rien n'est sélectionné.
- **L'étape 2 se réduit à un choix par bout : net ou en douceur**, avec les noms de Blender et de CSS.

| Départ | Arrivée | Code | Courbe |
|---|---|---|---|
| net | net | `linear(de, à, début, fin)` | `u` |
| doux | net | `ease_in(…)` | `u²` |
| net | doux | `ease_out(…)` | `1 − (1 − u)²` |
| doux | doux | `ease_in_out(…)` | `3u² − 2u³` |

- `ramp` et `ease` n'existent plus : leur emploi donne une erreur qui dit le nouveau nom. Dans la suite de ce texte, le code est
  écrit avec les nouveaux noms.
- **Abandonnés** : les crans (`steps`), jugés saccadés, *Bounce* et *Elastic*. Le dépassement (*Back*) n'est pas retenu non plus.
  Aucune valeur ne sort donc de l'intervalle entre ses deux bouts.

**Conclusion.**

- **Oui, et le langage y est presque prêt.** `ease_in_out(de, à, début, fin)` contient déjà ce qu'une piste montre. Une piste est une
  autre façon de lire et d'écrire cette ligne : rien à stocker à côté du code.
- **Les valeurs animées ont très peu de formes.** Sur les 91 exemples, le film standard écrit 1 182 valeurs animées, sous deux
  formes seulement. Toutes se lisent comme une piste et se réécrivent avec les mêmes valeurs.
- **Le nombre de pistes reste raisonnable** : 5 au milieu du classement pour une règle, 7 ou moins pour neuf règles sur dix.
- **Il manque deux choses au langage** : régler l'assouplissement, et avancer par crans. Trois réglages facultatifs de `ease`
  et `ramp` suffisent. Un vrai ressort, qui oscille, serait une fonction de plus.
- **Les pistes vont sous le curseur de temps de la vue**, pas dans le lecteur de ▶ Film (voir plus bas).
- **À faire en trois étapes**, dont la première se suffit : voir les pistes et déplacer leur début et leur fin, sans toucher au
  langage.

## Ce que ça donnerait

Une face est sélectionnée :

```
 ▶  ├────────────────●───────────────────────────────┤  t = 0.35
 face(4) › Extrusion
   Hauteur    ░░░░[◖════════════◗]░░░░░░░░░░░░░░░░░░░░  0.1e → 0.5e
   Vrille     ░░░░░░░░[◖═══════════════════◗]░░░░░░░░░  0° → 60°
   Couleur    [◖▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒◗]  ■ → ■
 ✨ or (partagée : 3 règles)
   Rugosité   ░░░░░░[◖═══════════════════════◗]░░░░░░░  0.8 → 0.2
```

| Geste | Effet | Dans le code |
|---|---|---|
| Tirer le bord gauche `[` ou droit `]` | change le début ou la fin | 3ᵉ ou 4ᵉ nombre de `ease` |
| Tirer la barre | décale l'animation sans changer sa durée | les deux |
| Tirer une poignée `◖` ou `◗` | assouplit plus ou moins ce bout | `in`, `out` (nouveau) |
| Cliquer sur une valeur à droite | la change, avec le curseur habituel du réglage | 1ᵉʳ ou 2ᵉ nombre |
| Choisir des crans | la valeur avance par paliers | `steps` (nouveau) |

La barre dessine la courbe de la valeur en petit : on voit d'un coup d'œil si elle est droite, douce, si elle dépasse ou si
elle avance en escalier. La ligne verticale du temps traverse toutes les pistes.

## Quelles pistes montrer

| Sélection | Pistes |
|---|---|
| Une règle de faces, d'arêtes ou de sommets | ses opérations, puis les formes (`shape`) et les matières nommées qu'elle emploie |
| Une opération de la règle | les siennes seulement |
| Une forme ou une matière | les siennes |
| Rien | `ANIM::turn`, `ANIM::hue`, `POLYHEDRA::scale`, `CAMERA::*`, `LIGHT::*` et les palettes |

**On sélectionne une règle, pas une face seule.** Un clic sur une face choisit la règle qui l'habille, comme aujourd'hui dans
l'éditeur visuel. Pour animer une seule face, il lui faut sa propre règle (`face(n: 5)`). Le titre des pistes le dira.

**Il faut montrer les formes et les matières employées.** Sans elles, une règle sur trois (129 sur 335) n'aurait aucune piste
alors qu'on la voit bouger. Avec elles, il n'en reste que 11. Mais elles sont partagées : la piste doit dire que la changer
change aussi les autres règles.

**Rien d'animé dans la sélection** : une ligne le dit et propose d'animer un réglage. Sans cette entrée, les pistes ne
serviraient qu'aux modèles déjà animés, et aucun des 91 exemples ne l'est : leur film vient de **✎ Code du film**.

## Ce que j'ai mesuré

Avec le code du film standard des 91 exemples, dans des scripts jetables.

| Mesure | Milieu | 9 sur 10 sous | Maximum |
|---|---|---|---|
| Pistes d'une règle, formes et matières comprises | 5 | 7 | 20 |
| Pistes sans sélection (matières nommées comprises) | 3 | 6 | 10 |
| Pistes d'un modèle entier | 9 | 27 | 45 |
| Fenêtres de temps différentes dans un modèle | 4 | 5 | 6 |
| Recalcul du modèle à un instant (moteur seul, dans Node) | 2 ms | 11 ms | 29 ms |

- **Montrer selon la sélection est donc le bon choix** : 45 pistes d'un coup seraient illisibles, 5 se lisent.
- **Le modèle peut suivre la souris.** 85 exemples sur 91 se recalculent en moins de 16 ms. Ce temps ne compte ni l'affichage ni
  les découpes par Manifold, qui peuvent prendre des secondes sur les modèles les plus lourds.
- **Les deux formes** sont `ease_in_out(de, à, début, fin)` et `valeur * ease_in_out(de, à, début, fin)`, où la valeur peut être un tirage
  (`rand(1.2e, 2.8e) * ease_in_out(0.02, 1, 0, 0.4)`). La seconde s'affiche « 2 % → 100 % de rand(1.2e, 2.8e) ».

Ce corpus est produit par notre propre recette : du code écrit à la main sera plus varié.

### Ce qui n'entre pas dans une piste simple

| Écriture | Piste |
|---|---|
| `linear(…)`, et `ANIM::turn = 360` (de 0° à 360°) | comme `ease`, sans assouplissement |
| `0.1e + 0.4e * t` | lue comme une rampe ; devient `linear(…)` si on la modifie |
| `wave(a, b, 3)`, `pingpong(a, b)` | sur toute la durée : ces fonctions n'ont pas de fenêtre. On règle les valeurs et le nombre de tours |
| Deux `ease` additionnés, `sin(…)`… | la courbe dessinée, en lecture seule, avec « se change dans le code » |

## L'assouplissement

*Proposition remplacée par les quatre fonctions ci-dessus ; gardée pour mémoire.*

La courbe de `ease` est aujourd'hui fixe et symétrique. Je propose deux réglages, la souplesse au départ (`in`) et à l'arrivée
(`out`) :

```
height: ease_in_out(0.1e, 0.5e, 0.2, 0.6, in: 1, out: 2)
```

| Souplesse | Effet à ce bout |
|---|---|
| 0 | net, vitesse constante : c'est `linear` |
| 1 | doux : c'est l'`ease_in_out` d'aujourd'hui |
| 2 | dépasse de 5 % puis revient (au départ : prend de l'élan) |
| 3 | dépasse de 16 % |

Une seule formule couvre tout (une courbe de Hermite, de pente `1 − souplesse` à chaque bout). Vérifié : elle redonne `ramp`
pour 0 et 0, et l'`ease_in_out` actuel pour 1 et 1. Les modèles existants ne changent donc pas. Les deux poignées de la piste
règlent ces deux nombres.

**Un vrai ressort**, qui oscille plusieurs fois avant de s'arrêter, demande une autre fonction, par exemple
`spring(0.1e, 0.5e, 0.2, 0.6, 3)` pour trois oscillations. Je le garderais pour plus tard : le dépassement simple donne déjà
l'essentiel de l'effet.

**Le piège du dépassement.** Une valeur peut sortir de ses limites. Une hauteur qui descend vers 0 passerait sous 0, et une
hauteur négative creuse la face au lieu de la laisser plate. Il faut borner la valeur aux limites du réglage, et arrêter à 0
une longueur dont les deux bouts sont positifs.

## L'incrément

*Non retenu.*

Le mot peut vouloir dire deux choses :

1. **Le pas** : la valeur avance par crans au lieu de glisser, par exemple en 5 marches. C'est ce que je propose avec
   `steps: 5`. Cela sert aux mouvements d'horlogerie et aux nombres entiers.
2. **L'écart** : de combien la valeur change entre le début et la fin. La piste montre déjà les deux valeurs ; l'écart peut
   s'afficher au survol, sans rien ajouter au langage.

Le début et la fin, eux, s'accrochent aux images du film : 96 images donnent un pas d'environ 0,01 sur `t`.

**Les nombres entiers** méritent attention : `steps: linear(1, 6)` sur une extrusion donne 3,5 marches au milieu. Le moteur
arrondit (il en fait 4), et le modèle saute donc déjà par crans. La piste doit le dessiner ainsi.

## Où les mettre

- **Sous le curseur de temps de la vue**, qui montre le vrai modèle et où l'on sélectionne en cliquant.
- **Pas dans le lecteur de ▶ Film** : il couvre l'écran et joue des images déjà calculées. On ne peut rien y sélectionner, et
  chaque changement demanderait de recalculer le film.

Le curseur flotte sur la vue et fait 520 px de large au plus. Pour 96 images, c'est environ 4 px par image une fois les noms
retirés : trop juste. Ouvertes, les pistes prendraient toute la largeur de la vue, sur 6 lignes au plus avant de défiler, avec
un bouton pour les replier. Sur téléphone, repliées par défaut.

Pendant qu'on tire un bord, le temps de la vue se place sur ce bord : sinon, on déplacerait souvent une animation sans rien
voir bouger.

## Comment

- **Lire et écrire** : un module `src/timeTrack.js`, sans interface, qui change une expression en piste et inversement. Il
  s'appuie sur l'arbre que [src/timeExpr.js](../src/timeExpr.js) calcule déjà. C'est la partie à tester le plus.
- **Savoir quoi montrer** : `programRules`, dans [src/inspector.js](../src/inspector.js), donne les règles, les formes et les
  matières avec leurs clés ; la sélection vient de `VisualEditor.select`. Il faut l'avertir d'un changement de sélection, ce
  qu'il ne fait pas aujourd'hui.
- **Enregistrer** : par le même chemin que les curseurs de l'éditeur visuel (`onProgramChange`).
- **L'affichage** : un module `src/timeTracks.js`, en HTML et SVG, sans bibliothèque.

**Trois points à surveiller.**

- **Les commentaires.** Toute modification par l'éditeur visuel réécrit le code entier et perd les commentaires. Les pistes
  feraient de même. Ce n'est pas nouveau, mais on tirera les pistes bien plus souvent.
  Voir l'étude [le code et le concepteur, sans rien perdre](etude-code-concepteur.md).
- **Un nom de réglage inconnu ne se voit pas.** Aujourd'hui, `ease_in_out(0.1e, 0.5e, 0.2, 0.6, out: 2)` dans une hauteur ne donne aucune
  erreur : la hauteur prend sa valeur par défaut, 0,2. Il faut apprendre `in`, `out` et `steps` à l'analyseur, et refuser les
  autres noms avec un message.
- **L'éditeur visuel dit « se change dans le code »** pour une valeur animée. Ce texte devra mener à la piste, dans les
  10 langues.

## Ordre proposé

| Étape | Effort | Ce qu'on y gagne |
|---|---|---|
| 1. Voir les pistes selon la sélection, déplacer début et fin, changer les valeurs | moyen | Régler le rythme d'un film à la souris, sans nouveau mot dans le langage |
| 2. `in`, `out` et `steps`, avec leurs poignées | moyen | L'assouplissement, le dépassement, les crans |
| 3. Animer un réglage fixe d'un clic, et retirer une animation | petit | Créer une animation sans écrire de code |
| Plus tard : `spring`, une fenêtre pour `wave` et `pingpong`, une vue de toutes les pistes | moyen | Les cas plus rares |

L'étape 3 peut passer avant la 2 si l'on préfère créer des animations avant de les affiner.

Plusieurs mouvements à la suite sur un même réglage (monter, attendre, redescendre) demandent de vraies images clés. Une piste
n'a ici qu'un début et une fin. Les [décisions de l'étude des animations](etude-animations.md#décisions) les gardaient pour plus
tard, et rien ici ne les empêche.

## Questions ouvertes

*Toutes tranchées : voir l'état, en tête.*

1. **L'incrément** : est-ce bien le pas, avec une valeur qui avance par crans ?
2. **Les ressorts** : un dépassement réglable suffit-il pour commencer, ou faut-il tout de suite un ressort qui oscille ?
3. **Les matières partagées** : les montrer avec la règle sélectionnée, comme proposé, ou seulement quand on les choisit ?
