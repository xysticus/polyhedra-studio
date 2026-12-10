# Étude : le hasard des règles et la récursion, à la manière de CFDG 3

Deux idées, la seconde prolongeant la première :

1. **Règles tirées au hasard** : un même filtre écrit plusieurs fois donne plusieurs façons d'habiller une face ; le moteur en choisit une.
2. **Petits programmes de faces** : une règle qui s'appelle elle-même et ajoute des solides, jusqu'à ce qu'ils soient trop petits.

État : **la première est faite** (décembre 2026), voir la [référence](../public/hedra-reference.html#hasard). De la seconde, seul `shape` sans récursion
est fait ([référence](../public/hedra-reference.html#formes)) ; le reste est une proposition de syntaxe.

## 1. Règles tirées au hasard

### L'idée

```hedra
POLYHEDRA::seed = 7

face(4) {
  pyramid(height: 0.4)
}

face(4) {
  frame(thickness: 0.1, ratio: 0.3)
}

face(4, weight: 3) {
  color(pick(vives))
}
```

Chaque carré reçoit **une** de ces trois règles. La dernière a trois chances sur cinq, les deux autres une sur cinq. La même graine
redonne le même objet ; le dé du studio en donne un autre.

`pick(…)` tire déjà au hasard la *valeur d'un paramètre*. Ici on tire la *règle entière* : deux faces voisines peuvent porter des formes
sans rapport, ce que `pick` ne sait pas faire.

### Ce qui change

Avant, deux règles de même filtre **s'enchaînaient** : la face recevait les opérations de la première, puis celles de la seconde.
Les anciens fichiers qui en dépendent changent donc d'aspect. Le risque est faible : sur les 88 programmes du dépôt (modèles fournis
et exemples), aucun n'écrit deux fois le même filtre de face. Et l'enchaînement reste possible : il suffit d'écrire les opérations dans
une seule règle.

### Les règles

| Question | Réponse |
|---|---|
| Quelles règles sont en concurrence ? | Celles dont le filtre est **identique**. `face(4)` et `face(4, up)` restent deux filtres différents, et le plus précis gagne, comme aujourd'hui. |
| Et les arêtes, les sommets ? | Pareil : `edges` ou `vertices` écrits deux fois. Sinon, la règle serait difficile à retenir. |
| Poids | `weight: 3`, 1 par défaut. |
| Parfois rien | Une règle vide, `face(4) {}`, laisse la face nue ; `hide()` la supprime. |
| De quoi dépend le tirage ? | De la graine et du numéro de la face seulement. Régler un paramètre ne redistribue pas les règles. |
| Même tirage pour deux faces opposées ? | Plus tard : un tirage par famille de faces garderait une symétrie. Le hasard pur la casse. |

Dans le studio, *+ Variante* ajoute une règle de même filtre, et la case à côté de 🎲 règle son poids.

## 2. Petits programmes de faces

### L'idée

Dans CFDG 3, une forme se redessine en plus petit, encore et encore, jusqu'à devenir trop petite pour être vue. Ici, le programme ne
dessine pas : il **ajoute un solide** sur une face, puis recommence sur les faces de ce solide, jusqu'à passer **sous un certain volume**.

### La face comme point de départ

CFDG déplace un repère (`x`, `y`, `rotation`, `size`). Hedra a mieux : **une face donne déjà la position, la direction et la taille**.
Extruder une face produit un dessus et des côtés, donc de nouvelles faces sur lesquelles recommencer. Les opérations existantes suffisent
à fabriquer les solides ; il ne manque que deux mots.

```hedra
face(4) {
  branche(min_volume: 0.0005)
}

# le cas courant : un tronc, puis on recommence dessus et sur un côté
shape branche(weight: 4) {
  extrude(height: 0.3, scale: 0.7, twist: 20)
  on(top)           { branche() }
  on(sides, pick: 1) { branche() }
}

# une fois sur cinq : un bourgeon, et la branche s'arrête
shape branche(weight: 1) {
  color(#F9C450)
  pyramid(height: 0.2)
}
```

- `shape nom { … }` définit un programme. Écrit plusieurs fois, il est **tiré au hasard** : c'est la même règle que dans la partie 1.
- `on(top)`, `on(sides)` disent sur quelles faces du nouveau solide continuer. Les filtres connus pourraient s'y ajouter :
  `on(up)`, `on(4)`.

Le même programme placé après `begin(subtract)` **creuserait** la face au lieu de la faire pousser.

### S'arrêter à coup sûr

Le seuil de volume ne suffit pas : un programme qui ne rapetisse pas ne finirait jamais. Il faut trois garde-fous.

| Garde-fou | Rôle |
|---|---|
| `min_volume` | L'arrêt voulu. Un solide plus petit n'est pas ajouté, et sa branche s'arrête. |
| Nombre maximal de solides | L'arrêt forcé, avec un message. On traite toujours **le plus gros solide d'abord** : si l'on coupe, on ne perd que les détails. |
| Nombre maximal d'étapes | Pour un programme qui s'appelle sans rien ajouter. |

Le volume a un avantage sur la taille : il a un sens pour l'impression. Avec `STL::size`, on pourrait proposer un seuil en mm³.

### Le vrai problème : le nombre

Exemple : chaque solide en porte 5 autres, réduits à 60 % (donc à 22 % du volume), et l'on s'arrête au millième du volume de départ.
Cela fait 1 + 5 + 25 + 125 + 625 = **781 solides par face**, soit près de **30 000** pour les 38 faces d'un cube adouci. Trop pour
l'écran, et pour l'assemblage par Manifold. Avec 2 solides par étape au lieu de 5, il n'y en a que 31 par face, environ 1 200 en tout.

D'où le plafond, et l'intérêt de n'appliquer le programme qu'à une partie des faces : les règles tirées au hasard (partie 1) y aident.

### Autres difficultés

- **Imprimable ?** Chaque solide doit s'enfoncer un peu dans le précédent, sinon ils ne font que se toucher.
- **Branches qui se croisent** : l'union par Manifold s'en accommode. Les éviter serait un autre chantier.
- **Moteur** : l'enchaînement des opérations est écrit pour les faces du polyèdre. Il faut d'abord en faire une fonction qui accepte
  n'importe quelle face. C'est le travail le plus délicat.
- **Interface** : régler les paramètres d'un `shape` avec les curseurs, oui ; dessiner la récursion à la souris, non. Elle s'écrit en code.

## 3. Ordre proposé

| Étape | Effort | Ce qu'on y gagne déjà |
|---|---|---|
| 1. Règles tirées au hasard, avec `weight` : **fait** | Petit à moyen | De la variété sur tous les polyèdres |
| 2. `shape` sans récursion : **fait** | Moyen | Réutiliser un même habillage sur plusieurs types de faces, sans le recopier |
| 3. `on(top)`, `on(sides)` | Élevé | Décorer les côtés d'une extrusion, impossible aujourd'hui |
| 4. Récursion, `min_volume` et plafonds | Moyen, une fois les trois autres faites | Des polyèdres qui poussent : coraux, cristaux, arbres |

Chaque étape sert seule : on peut s'arrêter à n'importe laquelle. La quatrième repose sur le tirage de la première.
