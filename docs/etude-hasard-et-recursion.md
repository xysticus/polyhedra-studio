# Étude : le hasard des règles et la récursion, à la manière de CFDG 3

Deux idées, la seconde prolongeant la première :

1. **Règles tirées au hasard** : un même filtre écrit plusieurs fois donne plusieurs façons d'habiller une face ; le moteur en choisit une.
2. **Petits programmes de faces** : une règle qui s'appelle elle-même et ajoute des solides, jusqu'à ce qu'ils soient trop petits.

État : rien n'est fait. Les exemples ci-dessous sont des propositions de syntaxe.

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

Aujourd'hui, deux règles de même filtre **s'enchaînent** : la face reçoit les opérations de la première, puis celles de la seconde.
Les anciens fichiers qui en dépendent changeraient donc d'aspect. Le risque est faible : sur les 88 programmes du dépôt (modèles fournis
et exemples), aucun n'écrit deux fois le même filtre de face. Et l'enchaînement reste possible : il suffit d'écrire les opérations dans
une seule règle.

### Règles proposées

| Question | Proposition |
|---|---|
| Quelles règles sont en concurrence ? | Celles dont le filtre est **identique**. `face(4)` et `face(4, up)` restent deux filtres différents, et le plus précis gagne, comme aujourd'hui. |
| Et les arêtes, les sommets ? | Pareil : `edges` ou `vertices` écrits deux fois. Sinon, la règle serait difficile à retenir. |
| Poids | `weight: 3`, 1 par défaut. |
| Parfois rien | Une règle vide, `face(4) {}`, laisse la face nue. |
| De quoi dépend le tirage ? | De la graine et du numéro de la face seulement. Régler un paramètre ne redistribue pas les règles. |
| Même tirage pour deux faces opposées ? | Plus tard : un tirage par famille de faces garderait une symétrie. Le hasard pur la casse. |

### Effort : petit à moyen

- **Moteur** : facile. Le choix se fait en un seul endroit, `selectMatchingFaceRules` ([src/orientation.js](../src/orientation.js)).
- **Interface** : c'est le gros du travail. Le studio identifie une règle par son filtre (`face:4`) : le clic sur une face, la sélection
  d'une carte, la réserve. Il faudra y ajouter un numéro (`face:4#2`), montrer le poids sur la carte, et un bouton « variante ».
