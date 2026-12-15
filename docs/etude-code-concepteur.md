# Étude : le code et le concepteur, sans rien perdre

Étude du 2026-12-15. Rien n'est commencé. L'idée : on passe du code au concepteur (éditeur visuel, fenêtres de réglage, pistes
d'animation) et retour, aussi souvent qu'on veut. Ce va-et-vient doit préserver l'AST, l'arbre qui décrit le code, et cet
arbre doit contenir les commentaires.

**Conclusion.**

- **Il manque un étage.** Nous avons un texte et un *programme* (l'objet que lit le moteur), mais pas d'arbre du code. Le
  programme ne peut pas en tenir lieu : il est fait pour construire un modèle, pas pour redonner un texte.
- **Je propose un arbre complet** : il contient tout le texte, commentaires, espaces et ordre compris. Réécrit sans
  changement, il redonne le code à l'octet près.
- **Le concepteur change l'arbre, pas le texte entier.** Seul ce qu'on a touché est réécrit.
- **Le programme reste tel quel** pour le moteur : il se calcule à partir de l'arbre. Le rendu, les exports et les modèles
  existants ne changent pas.
- **En quatre étapes.** Les deux premières suffisent pour que les curseurs et les pistes respectent le code.

## Ce qui se passe aujourd'hui

```
code ──parseDSL──▶ programme ──le concepteur le change──▶ programme ──serializeProgramToDSL──▶ code neuf
```

`parseDSL` ([src/dsl.js](../src/dsl.js)) efface les commentaires avant d'analyser. `serializeProgramToDSL`
([src/visualSchema.js](../src/visualSchema.js)) écrit ensuite un code entièrement neuf, dans un ordre et une mise en forme fixes.

| Perdu au premier geste | Pourquoi |
|---|---|
| Les commentaires | effacés à la lecture |
| Les lignes vides, les retraits, plusieurs opérations sur une ligne | le programme ne les connaît pas |
| L'ordre des familles : formes, puis faces, arêtes, sommets | une liste par famille |
| La façon d'écrire : arguments sans nom, autres noms (`nodes` pour `corners`, `motif` pour `engrave`) | ramenés à une seule forme |
| Un paramètre écrit à sa valeur habituelle (`bevel: 0`) | omis, car sans effet |
| Un paramètre sans effet (`ratio` à côté de `holeScale`) | omis de même |
| Un nombre hors limites | ramené à la limite, et réécrit ainsi |

### Mesuré sur les 91 exemples

Chaque exemple, lu puis réécrit sans rien changer, par un script jetable.

| Mesure | Résultat |
|---|---|
| Exemples avec au moins un commentaire | 91 (128 lignes commentées en tout) |
| Code rendu à l'identique | 0 |
| Identique, commentaires et espaces mis à part | 20 |
| Même programme une fois relu | 90 ; le dernier (`overhanging_frames`) ne perd qu'un `ratio` sans effet |
| Seconde réécriture identique à la première | 91 |

**Le modèle est donc préservé, mais pas le code.** Ce n'est pas une erreur de calcul à corriger : il manque une information.

### Qui réécrit le code

- L'éditeur visuel et les pistes (`changeProgram`, dans [src/main.js](../src/main.js)).
- Les fenêtres de réglage ([src/designSubView.js](../src/designSubView.js)).
- **✎ Code du film** ([src/standardFilm.js](../src/standardFilm.js)), qui ne remet que l'en-tête.
- `hedra fmt` et l'export `.hedra` de la ligne de commande ([bin/hedra.js](../bin/hedra.js)). **`hedra fmt --write` efface donc
  les commentaires du fichier**, sans le dire.

La réserve de règles ([src/ruleReserve.js](../src/ruleReserve.js)) travaille, elle, sur le texte : elle garde les commentaires
collés au-dessus d'une règle et les déplace avec elle. C'est déjà la règle d'attache proposée plus bas.

## L'arbre proposé

```
code ◀──texte──▶ arbre ──programme──▶ moteur
                   ▲
                   └── changements du concepteur
```

Un document est une suite de nœuds : directive, forme, règle, opération, argument, valeur, commentaire, ligne vide. Chaque nœud
garde **le texte exact** de ce qu'il couvre, et sait produire sa part du programme.

```
règle  face(4)
├── commentaire  « # les six hublots »          attaché au-dessus
├── opération    color(#e63946)
│   └── commentaire  « # rouge d'origine »      attaché en fin de ligne
└── opération    extrude(height: 0.4e, scale: 0.8)
    ├── argument height  « 0.4e »
    └── argument scale   « 0.8 »
```

Trois propriétés, à vérifier sur tous les exemples :

1. **Fidélité** : écrire l'arbre qu'on vient de lire redonne le même texte, à l'octet près.
2. **Même modèle** : le programme tiré de l'arbre est celui que donne `parseDSL` aujourd'hui.
3. **Localité** : après un changement, tout ce qui est hors du nœud touché reste identique à l'octet près.

### Pourquoi pas plus simple

| Piste | Avis |
|---|---|
| Garder les commentaires à côté, par numéro de ligne | Non : les lignes bougent dès qu'on ajoute une opération |
| Ajouter les commentaires au programme actuel | Non : on les garderait, mais ni la mise en page, ni l'ordre, ni la façon d'écrire |
| Retenir seulement la position de chaque valeur, et remplacer ce morceau | Bon pour un curseur, insuffisant pour ajouter, supprimer ou déplacer une opération |
| **Un arbre complet** | **Oui** : il couvre tous les gestes avec un seul mécanisme |
| Une bibliothèque d'analyse (Lezer, tree-sitter…) | À écarter d'abord : le langage est petit. À revoir si l'éditeur de code gagne la coloration |

## Les gestes du concepteur

| Geste | Dans l'arbre |
|---|---|
| Curseur, couleur, bord d'une piste | remplacer le texte d'un argument |
| Activer un réglage absent, ⏱ sur une valeur non écrite | insérer un argument à la fin de l'opération, ou une directive après ses voisines |
| Désactiver un réglage, ✕ sur une directive `ANIM::` | retirer l'argument ou la directive |
| Ajouter une opération | insérer une ligne, avec le retrait de ses voisines |
| Déplacer une opération | déplacer le nœud avec ses commentaires |
| Supprimer une opération ou une règle | retirer le nœud ; ses commentaires, voir les questions |
| Renommer une palette, une matière, une forme | changer sa définition et tous ses emplois |
| Changer tout l'aspect (*Colorées*, *Extrudées*, film standard) | remplacer les règles concernées, garder le reste |

### À quoi s'attache un commentaire

- En fin de ligne : à ce qui est écrit sur cette ligne.
- Seul sur sa ligne, juste au-dessus d'un élément : à cet élément.
- Suivi d'une ligne vide : à personne ; il garde sa place entre ses deux voisins.
- Tout en haut du fichier : au document (c'est l'en-tête).
- Seul avant l'accolade fermante : à la règle, à sa fin.

### Comment le concepteur désigne un nœud

Aujourd'hui, l'éditeur visuel change directement le programme, à de nombreux endroits, puis l'envoie entier. Deux façons de
passer à l'arbre :

1. **Des gestes explicites** : chaque bouton dit ce qu'il fait (`changer cet argument`, `déplacer cette opération`). C'est
   propre, mais il faut reprendre tout l'éditeur visuel d'un coup.
2. **Une comparaison** : l'éditeur continue de changer le programme. On compare l'ancien et le nouveau, et on applique les
   différences à l'arbre. Rien à reprendre dans l'éditeur.

**Je propose la comparaison d'abord.** Elle protège tous les gestes en même temps. Sa limite : reconnaître une opération
déplacée parmi plusieurs semblables. Donner à chaque règle et à chaque opération un identifiant, que le programme transporte
sans le montrer, lève le doute. Les gestes explicites peuvent venir ensuite, un par un. Les pistes désignent déjà leur réglage
par un chemin ([src/timeTrack.js](../src/timeTrack.js)) : elles seraient les premières à y passer.

**Un filet de sécurité** : après chaque changement, relire le texte obtenu et vérifier qu'il donne le programme voulu. Sinon,
revenir à la réécriture complète d'aujourd'hui, en le disant.

## Les points à surveiller

- **Deux analyseurs à tenir d'accord.** L'arbre ne doit pas devenir une seconde lecture du langage. Il faut que `parseDSL`
  passe par lui, et non à côté.
- **Le `#`** sert aux commentaires et aux couleurs. La règle actuelle prend `# fade` pour un commentaire, mais `#fade` pour une
  couleur : la garder telle quelle, pour ne changer aucun modèle.
- **Les valeurs corrigées en silence** (hors limites, arrondies) : l'arbre garde ce qui est écrit, le programme la valeur
  corrigée. La comparaison ne doit pas prendre cet écart pour un geste.
- **Un code faux** : le concepteur garde le dernier programme valable. Il ne faut pas qu'un geste écrase alors ce que
  l'utilisateur est en train de taper.
- **La vitesse** : un curseur change le code à chaque mouvement. Il faudra mesurer la comparaison et la relecture sur le plus
  gros exemple.
- **Le curseur de texte et l'annulation** dans le volet Code : remplacer un morceau, et non tout le texte, permettrait aussi de
  garder la position du curseur et le défilement.

## Ordre proposé

| Étape | Effort | Ce qu'on y gagne |
|---|---|---|
| 1. L'arbre, et `parseDSL` qui passe par lui ; tests de fidélité et de même modèle sur tous les exemples | grand | Rien de visible, mais tout le reste en dépend |
| 2. Changer, insérer et retirer un argument ou une directive, par comparaison | moyen | Curseurs, couleurs et pistes ne touchent plus au reste du code |
| 3. Ajouter, déplacer et supprimer des opérations et des règles, avec leurs commentaires | moyen | Tout l'éditeur visuel respecte le code |
| 4. `hedra fmt`, l'export `.hedra` et ✎ Code du film | petit | Une mise en forme qui garde les commentaires |

En attendant l'étape 4, `hedra fmt --write` devrait au moins prévenir qu'il va effacer des commentaires.

## Questions ouvertes

1. **Supprimer une opération supprime-t-il son commentaire ?** Je propose que oui pour celui de sa ligne et celui collé
   au-dessus : il parlait d'elle.
2. **Montrer les commentaires dans le concepteur ?** Par exemple en infobulle d'une règle, ou en texte modifiable. L'arbre le
   permettrait ; ce n'est pas nécessaire pour les préserver.
3. **Un code écrit tout serré** (plusieurs opérations sur une ligne) : une opération ajoutée va-t-elle sur la même ligne, ou sur
   une nouvelle ? Je propose d'imiter ses voisines.
