# Étude : les couleurs en teinte, saturation, luminosité (TSL), pour allumer et éteindre

**Conclusion.**

- **Oui, passer en TSL est une bonne idée, et il faut copier CFDG à la lettre.** Ses réglages relatifs répondent exactement
  au besoin : avec un seul nombre `t` entre 0 et 1, `bright: +t` **allume** une couleur (elle monte vers la luminosité 1) et
  `bright: -t` l'**éteint** (elle descend vers 0). `t = 0` ne change rien, `t = ±1` va au bout. Une teinte qui tourne de
  360° revient à son point de départ : une animation en boucle.
- **Il faut du TSL « HSB », pas du « HSL » que Three.js offre déjà.** En HSL, monter la luminosité tire la couleur vers le
  blanc. En HSB, elle reste vive. Il faut donc écrire la conversion nous-mêmes : une vingtaine de lignes, sans perte (0 erreur
  sur 2 millions de couleurs, aller et retour).
- **Rien ne change en aval.** Le moteur transforme les réglages en une couleur hexadécimale au moment de construire le
  modèle. Le studio, le GLB, Blender et les exports reçoivent la même chaîne `#rrggbb` qu'aujourd'hui.
- **Pour « allumer » pour de bon, la luminosité ne suffit pas** : c'est de la peinture, pas de la lumière. Il faut aussi
  animer l'émission (`emissive`), qui existe déjà.
- **« Allumer » en partant du gris, en montant la saturation, marche, mais pas avec la saturation TSL seule.** Le gris que
  donne la saturation TSL est **plus clair** que la couleur visée (un bleu part d'un gris à 67 % de clarté pour finir à
  16 %) : l'effet se lit comme une extinction. Il faut une saturation **à clarté constante** (voir
  [plus bas](#allumer-en-partant-du-gris)).

## Ce qui est fait (2026-12-14)

- `color(#hex, hue: …, sat: …, bright: …, chroma: …)`, et `color(bright: …)` sans couleur pour régler la couleur courante
  ([src/colorAdjust.js](../src/colorAdjust.js)). Règles de CFDG pour `hue`, `sat` et `bright` ; `chroma` en OKLCH (façon C).
  Ordre : teinte, saturation, luminosité, chroma. Les quatre réglages s'animent avec `t`.
- Réponses retenues aux questions ouvertes : les noms `hue`, `sat`, `bright` ; dans `color(…)`, sans nouvel opérateur ; pas
  de cible (`|`) ; `emissive` reste à part ; `chroma` en plus de `sat`.
- Fait ensuite, le même jour : les réglages sur un paramètre de couleur, écrits `color(…)` comme l'opération plutôt que
  `bright(-0.4)` : `extrude(sideColor: color(bright: -0.4))` règle la couleur courante, `color(#0369a1, hue: 30)` une
  couleur donnée. Ils valent pour toute couleur seule d'un paramètre, et dans un `pick` ; pas dans `stepColor` ni
  `cornerColor`. Les palettes se règlent en entier, après leurs couleurs : `PALETTE::chaud = #e63946, #f4a261, hue: 30`
  (une palette de motifs garde ses `svg:nom`). Tout s'anime avec `t`. L'éditeur visuel les montre tels qu'ils sont écrits.
- Fait ensuite, le 2026-12-14 : `hsb(h, s, b)` (teinte en degrés, saturation et luminosité de 0 à 1), partout où va une
  couleur, palettes comprises, ses nombres pouvant dépendre de `t` (sauf dans une palette) ; le moteur en fait du
  `#rrggbb` une fois le temps calculé. `gradient(…, space: hsb)` mélange en TSL, la teinte par le plus court chemin, ou
  `path: up` (teinte croissante) et `path: down` ; un gris prend la teinte de l'autre bout. Le film standard tourne
  aussi ces couleurs. L'éditeur visuel montre `hsb(…)` tel qu'il est écrit et garde `space` et `path`, sans les régler.
- Fait ensuite, le même jour : dans l'éditeur visuel, un bouton « TSL » à côté de chaque couleur fixe ouvre trois
  curseurs (teinte, saturation, luminosité), aux pistes colorées ; ils écrivent `hsb(h, s, b)`, le sélecteur et le champ
  écrivent `#rrggbb`. Une couleur écrite `hsb(…)` s'ouvre sur ses curseurs. Un `gradient` a un menu RGB / TSL / TSL ↑ /
  TSL ↓.
- Fait ensuite, le même jour : les mêmes curseurs sur les palettes et les listes de couleurs (`pick`, `cycle`,
  `gradient`) : des pastilles choisissent la couleur à régler. Dans une palette, la couleur s'écrit `hsb(…)` en texte.
- Fait ensuite, le 2026-12-15 : les réglages dans les listes de `stepColor` et de `cornerColor` (`cycle`, `gradient`,
  `pick`, `spread`), et `stepColor: color(bright: -0.3)` seul ; sans couleur, ils partent de la couleur courante de la
  règle. Le plan de cette étude est fait en entier.

## Ce que fait CFDG, exactement

Le code source de Context Free (`HSBColor.cpp` et `HSBColor.h`) définit les couleurs
en teinte (0 à 360°), saturation, luminosité et opacité (0 à 1). Les réglages sont **relatifs à la couleur courante** :

| Réglage | Sens |
|---|---|
| `hue h` | ajoute `h` degrés à la teinte, modulo 360 |
| `sat s`, `b s`, positif | monte la valeur vers 1 de la fraction `s` de ce qui reste : `v + (1 − v) × s` |
| `sat s`, `b s`, négatif | descend la valeur vers 0 de la fraction `|s|` : `v + v × s` |
| variante « cible » (`\|`) | même chose, mais vers une valeur cible au lieu de 0 ou de 1 |

Exemples vérifiés : `b -0.5` sur 0,8 donne 0,40 ; `b 0.5` sur 0,8 donne 0,90 ; `sat -1` donne 0 ; `hue 30` sur 350°
donne 20°. La valeur reste toujours entre 0 et 1.

Le dépôt `rosace` reprend déjà ces règles en JavaScript (`web/modele.js`) : on peut s'en servir de modèle.

## Ce que fait Hedra aujourd'hui

- Une couleur est **une chaîne de texte** : `color(#e8a33d)`. La couleur de départ d'une face est `#5b8def`.
- Les mélanges (`gradient`, `stepColor`, `cornerColor`) se font en **RGB, canal par canal** (`mixColors` dans
  [src/stepColors.js](../src/stepColors.js)). Un nom de couleur (`red`) n'est pas lu : le mélange bascule d'un coup au
  milieu.
- Les palettes, `pick`, `spread` et `cycle` tirent des couleurs dans des listes. Ils produisent aussi des chaînes.
- `emissive` donne une lueur : la couleur de la matière, multipliée par une intensité (0 à 20).
- Three.js n'a que HSL (`getHSL`). Il n'a pas de HSB.

## Ce que j'ai mesuré

**Mélanger en RGB passe par le gris.** Couleur à mi-chemin entre deux couleurs :

| De → à | En RGB | En TSL (teinte par le plus court chemin) |
|---|---|---|
| rouge → bleu | `#800080` (luminosité 0,50) | `#ff00ff` (luminosité 1,00) |
| jaune → bleu | `#908a80` (**saturation 0,11, presque gris**) | `#ff10ad` (saturation 0,94) |
| vert → violet | `#6b64a6` (saturation 0,40) | `#0052e1` (saturation 1,00) |
| rouge → vert | `#946d3e` (saturation 0,58) | `#bec33f` (saturation 0,67) |

Le jaune et le bleu sont presque opposés sur le cercle des teintes : le « plus court chemin » y est instable, et le chemin
choisi ici passe par le rose. **Pour deux couleurs opposées, il faut dire dans quel sens tourner.**

**La luminosité n'est pas de la lumière.** La luminosité TSL est codée en sRGB. La part de lumière réfléchie est bien plus
faible :

| Luminosité | 1 | 0,75 | 0,5 | 0,25 | 0,125 |
|---|---|---|---|---|---|
| Lumière réfléchie | 100 % | 52 % | 21 % | 5 % | 1,4 % |

Pour l'œil, c'est régulier. Pour une *lampe*, il faut un réglage linéaire : c'est le rôle d'`emissive`.

**La couleur n'est pas toujours cuite dans la matière.** J'ai construit le même cube avec deux couleurs :

| Matière | Où est la couleur | Refaire une texture à chaque couleur |
|---|---|---|
| Bois | un facteur (`baseColorFactor`) qui multiplie une image neutre | non |
| Marbre, granit, tissu, papier | cuite dans l'image | oui, de 0,12 s (jean, papier) à 0,5 s (marbre) |

Pour le bois, éteindre se fait donc sans rien refaire. Pour le marbre, chaque image de l'animation refait la texture, et le
fichier GLB grossit (de 0,2 à 0,3 Mo par image pour le marbre, de 0,5 à 0,7 Mo pour le granit et le tissu).

## Pourquoi CFDG colle à « allumer et éteindre »

Une couleur éteinte, c'est la même couleur, plus sombre. Une couleur allumée, c'est la même couleur, plus vive.

- **`bright: -t`** multiplie la luminosité par `1 − t`. À `t = 1`, noir. La teinte et la saturation ne bougent pas.
- **`bright: +t`** rapproche la luminosité de 1. À `t = 1`, la couleur est à pleine puissance, sans devenir blanche.
- **`sat`** fait pareil pour la saturation : une couleur qui se « charge » ou qui se décolore. Attention : le gris où elle
  aboutit n'a pas la clarté de la couleur (voir [Allumer en partant du gris](#allumer-en-partant-du-gris)).
- **`hue`** tourne la couleur ; `hue: 360 × t` fait un tour complet et boucle.

Avec le RGB, éteindre donne le même résultat (on multiplie les trois canaux), mais allumer ne le fait pas (ajouter du blanc
délave), et mélanger deux teintes passe par du gris.

## Allumer en partant du gris

Le besoin : partir d'un gris, monter la saturation jusqu'à une valeur cible, et obtenir la couleur.

**Avec CFDG, c'est possible en partant de la couleur visée.** On la désature de `1 − t` : la règle « négatif » de CFDG
multiplie la saturation par `t`. À `t = 0` c'est un gris, à `t = 1` c'est la couleur. La teinte est celle de la couleur
visée, donc le problème d'un gris sans teinte (voir les pièges) ne se pose pas.

```
color(#2f6bd6, sat: t - 1)          # t = 0 : gris ; t = 1 : le bleu
color(hsb(220, 0.7 * t, 0.84))      # la même idée, avec une valeur cible écrite en clair
```

**Le défaut : ce gris est plus clair que la couleur.** En TSL, désaturer garde la luminosité TSL, c'est-à-dire le plus grand
des trois canaux. Or deux couleurs de même luminosité TSL n'ont pas la même clarté. Clarté = luminance relative :

| Couleur visée | Gris de départ en TSL | Clarté de la couleur | Gris de même clarté |
|---|---|---|---|
| `#2f6bd6` (bleu) | `#d6d6d6` (**67 %**) | 16 % | `#6f6f6f` |
| `#0000ff` (bleu pur) | `#ffffff` (**100 %**, blanc) | 7 % | `#4c4c4c` |
| `#d2304f` (rouge) | `#d2d2d2` (**64 %**) | 16 % | `#717171` |
| `#f2a922` (jaune) | `#f2f2f2` (**89 %**) | 47 % | `#b7b7b7` |
| `#1e9e63` (vert) | `#9e9e9e` (34 %) | 26 % | `#8b8b8b` |

Pendant la montée du bleu `#2f6bd6`, la clarté descend de 67 % à 16 % : on voit la couleur **s'assombrir** en s'allumant.
Un bleu pur part même du blanc.

**Trois façons de corriger :**

| Façon | Clarté pendant la montée | Teinte | Coût |
|---|---|---|---|
| A. Compenser à la main avec `bright` | à régler | fixe | un réglage de plus pour chaque couleur |
| B. Mélanger, en lumière linéaire, avec le gris de même clarté | **constante, exacte** | dérive jusqu'à 17° (teinte TSL) | quelques lignes ; jamais hors de la gamme (0 sur 1,5 million d'essais) |
| C. Réduire la chroma dans OKLCH (`L` et teinte fixes) | constante à 2 points près (de 17 % à 16 % pour le bleu, de 49 % à 47 % pour le jaune) | **fixe** | une vingtaine de lignes ; 0,002 % des couleurs sortent de la gamme et sont ramenées |

**Je propose C**, sous le nom `chroma`, avec la même règle relative que `sat` (`chroma: t - 1` multiplie la chroma par `t`).
C'est exactement « monter la saturation » au sens de ce qu'on voit : même teinte, même clarté, de plus en plus colorée. Les
couleurs restent écrites en hexadécimal. On garde `sat` tel quel, fidèle à CFDG. B est la solution de repli si on veut le
code le plus court.

## Proposition

### Le langage

Les couleurs actuelles restent valables. On ajoute des réglages relatifs, avec les noms de CFDG :

```
color(#e8a33d)                          # comme aujourd'hui
color(bright: -0.4)                     # la couleur courante, plus sombre
color(#e8a33d, hue: 30, sat: -0.2)      # une couleur de départ, puis des réglages
extrude(height: 0.2e, color: bright(-0.4))   # sur un paramètre de couleur
color(#2f6bd6, chroma: t - 1)           # du gris à la couleur, à clarté constante
color(hsb(220, 0.7, 0.84))              # une couleur écrite en teinte, saturation, luminosité
```

Pour l'animation, ces nombres pourront dépendre du temps (`bright: linear(0, 1)`, `hue: 360 * t`) : la variable de temps est
décrite dans [etude-animations.md](etude-animations.md). Je laisse de côté l'opacité (`alpha`) : Hedra la traite dans la
matière (`transmission`).

### Où le faire

Dans le moteur ([src/polyEngine.js](../src/polyEngine.js)), là où l'opération `color` met à jour la couleur courante : on
convertit en TSL, on règle, on revient en hexadécimal. Les réglages sur un paramètre de couleur (`color:`, `sideColor:`,
`innerColor:`) passent par le même calcul. On s'appuie sur le mécanisme des expressions déjà en place pour `pick` et
`spread`, que l'éditeur visuel sait déjà afficher.

**Ne pas changer `gradient`.** Les modèles existants se mélangent en RGB. On ajoutera une option (`space: hsb`) pour mélanger
en TSL, avec le sens de rotation de la teinte.

### L'éditeur visuel

Aujourd'hui, une couleur s'y règle avec un sélecteur et un champ hexadécimal. On ajoute trois curseurs (Teinte, Saturation,
Luminosité) à côté, et un mode « réglage relatif » pour les nouveaux réglages.

### L'animation

Deux voies, qui se complètent :

1. **Recalculer le modèle à chaque image** (la voie de [l'étude précédente](etude-animations.md)) : toute animation de teinte
   et de saturation est juste, puisque la couleur est calculée en TSL à chaque image.
2. **Des clés dans Blender** pour les cas simples : éteindre un bois se fait avec une seule clé sur `baseColorFactor`. Blender
   interpole en RGB *linéaire* entre deux clés : c'est juste pour une luminosité qui baisse, mais faux pour une teinte (le
   chemin passerait par le gris). Pour une teinte, une clé par image.

Pour *allumer* pour de bon, on anime ensemble `bright` (la couleur de la peinture) et `emissive` (la lumière).

## Pièges

1. **La teinte d'une couleur grise n'existe pas.** Une couleur à saturation 0 a une teinte arbitraire : tourner sa teinte ne
   change rien. CFDG fait de même ; on le dira dans la référence. Pour partir du gris, on part donc de la *couleur visée* qu'on désature,
   et non d'un gris qu'on colorerait.
2. **Deux couleurs opposées** : le sens de rotation doit être donné (voir plus haut).
3. **Arrondi à 8 bits.** Chaque image est arrondie à `#rrggbb`. Une extinction lente sur beaucoup d'images donne des images
   identiques de suite dans les sombres. Ça ne se voit pas à l'œil, mais on peut garder des nombres décimaux dans le moteur si
   besoin.
4. **Les noms de couleurs CSS** (`red`) devront être convertis avant de régler : on les lit avec Three.js, ou on les refuse.
5. **Matières à texture cuite** : une animation de couleur coûte une texture par image (voir la table plus haut).

## Ce qu'il faudrait toucher

Selon [les règles de conception](regles-de-conception.md), une nouveauté n'est finie qu'avec sa documentation :

- le code : [src/dsl.js](../src/dsl.js) (lecture et écriture), [src/polyEngine.js](../src/polyEngine.js), un nouveau module de
  couleurs (conversion TSL et OKLCH, réglages), [src/stepColors.js](../src/stepColors.js) (`space: hsb`), l'éditeur visuel et son schéma ;
- la référence du langage, le manuel, le tutoriel, l'aide-mémoire et le guide du serveur MCP ;
- les infobulles et les traductions en 10 langues ;
- le README et le LISEZMOI ;
- des tests : aller et retour hexadécimal ↔ TSL, les exemples de CFDG ci-dessus, la teinte d'un gris, le sens de rotation, et
  la clarté constante de `chroma`.

## Questions ouvertes

1. **Les noms** : `hue`, `sat`, `bright` (anglais, courts, comme CFDG) ou `teinte`, `saturation`, `luminosité` ? Le langage est
   en anglais ailleurs (`extrude`, `height`) : je propose les trois premiers.
2. **Un réglage seul ou un nouvel opérateur ?** `color(bright: -0.4)` réutilise `color`. Un opérateur à part (`tint(...)`)
   serait plus lisible, mais ajoute un mot au langage.
3. **Faut-il aussi la cible de CFDG (`|`)** ? Elle sert à aller d'une couleur vers une autre en fraction. Pour l'animation,
   `gradient(..., space: hsb)` et les réglages relatifs sur la couleur visée font déjà le même travail.
4. **Animer `emissive` avec la luminosité** : les lier (une seule commande « allumer ») ou les laisser séparés ?
5. **`chroma` en plus de `sat`, ou à la place ?** Je propose les deux : `sat` fidèle à CFDG, `chroma` pour l'allumage.
