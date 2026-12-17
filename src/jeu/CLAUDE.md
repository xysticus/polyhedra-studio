# Le jeu de construction

Lire d'abord [l'étude](../../docs/etude-jeu-de-construction.md) : le principe, la géométrie, les règles décidées et l'ordre des
étapes. Pour les données, lire [le guide des polyèdres](../../public/polyhedra-data/README.md).

- **Séparation** : ce dossier peut importer les modules communs de `src/`, jamais l'inverse. Il n'importe pas directement
  `polyEngine.js`, `dsl.js`, `visualEditor.js` ni `visualSchema.js`, propres au studio.
- **Modules communs** : les assouplir est permis, sans changer le comportement du studio. Ses tests passent avant et après.
- **Textes** : en français dans `tr('…')`, avec leur ligne en 10 langues dans [i18n-ui.js](../i18n-ui.js), partie « Jeu ».
- **Stockage** : une clé de `localStorage` ne commence jamais par `polyhedra_studio_` : le site entier partage le même stockage.
- **Géométrie** : dans des modules sans affichage, testés avec `node --test`, comme ceux du studio.
- **Nom** : `jeu` est provisoire, pour la page, le dossier et les clés.

`npm run dev`, puis `/jeu.html`. [tests/67-game-space.test.js](../../tests/67-game-space.test.js) vérifie les trois premières règles
qui peuvent l'être, et qu'aucun fichier suivi par Git ne contient de chemin personnel ni d'adresse.
