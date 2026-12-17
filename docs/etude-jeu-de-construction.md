# Étude : un jeu de construction à partir des polyèdres convexes

Guide du 2026-12-17, pour l'assistant qui codera le jeu. Son espace est prêt ([jeu.html](../jeu.html), [src/jeu/](../src/jeu/)), et
la géométrie des pièces est faite ; il n'y a encore rien à voir ni à jouer. Ce guide dit ce qu'est le jeu, la géométrie à utiliser,
ce qui se reprend de Polyhedra Studio et dans quel ordre avancer. Ce qui est marqué *mesuré* a été calculé sur les données du
catalogue par un script jetable ; le reste est une proposition.

**Conclusion.**

- **Le principe tient.** Avec une coupe qui part du centre, une pièce posée sur un siège compatible ne heurte jamais ses voisines,
  même si elle dépasse beaucoup. Il n'y a pas de collision à calculer au repos.
- **Le catalogue suffit.** *Mesuré* : 386 des 431 polyèdres convexes de 400 faces ou moins n'ont que des pièces échangeables.
- **Je conseille une deuxième page dans ce dépôt**, pas un onglet du studio ni un nouveau dépôt (voir plus bas).

## Le jeu

1. On choisit un polyèdre convexe, le **noyau**, et une forme qui l'entoure, la **coque** : un ellipsoïde, un œuf…
2. Les arêtes du noyau, projetées sur la coque depuis le centre, la découpent en **pièces**, une par face.
3. On échange les pièces entre faces du même type et on les fait tourner sur leur face. Comme la coque n'est pas ronde, une pièce
   déplacée dépasse ou se creuse : c'est ainsi que naissent des oreilles, des ailes, des pattes.
4. On enfiche des **yeux** dans le trou qui est au milieu de chaque pièce. Le regard fait le personnage.
5. Un **langage** garde la disposition et permet de la partager. Un **film** montre la construction.

L'inspiration est le jouet Geomag Kor. Le jeu doit avoir son propre nom et ses propres personnages : ne reprendre ni la marque, ni
les modèles, ni les photos du jouet.

| Mot | Sens |
|---|---|
| noyau | le polyèdre convexe, centré sur l'origine |
| coque | la surface qui entoure le noyau |
| siège | une face du noyau, là où se pose une pièce ; il ne bouge pas |
| pièce | un morceau de coque, numéroté comme le siège d'où il vient |
| trou | au milieu du dessus de chaque pièce, pour y enficher un œil |
| tour | de combien de crans la pièce est tournée sur son siège |

## La géométrie

### La coque est une fonction

Décrire toute coque par une seule fonction : `r(d)`, la distance du centre à la surface dans la direction unitaire `d`. Pour un
ellipsoïde de demi-axes `a, b, c` : `r(d) = 1 / √((dx/a)² + (dy/b)² + (dz/c)²)`. Un œuf, un coussin ou une capsule n'ajoutent qu'une
fonction, et rien d'autre ne change.

Deux conditions, à vérifier avec un message clair :

- la coque entoure le noyau : `r(d) > |v|` pour chaque sommet `v`, et de même le long des arêtes et sur les faces, avec une marge ;
- chaque direction ne rencontre la surface qu'une fois : c'est acquis puisque `r` est une fonction.

L'orientation de la coque par rapport au noyau est un réglage important : le même noyau donne d'autres pièces si l'ellipsoïde est
penché. **Sur une sphère, échanger deux pièces ne se voit pas** : la coque de départ doit être allongée.

### La pièce

La pièce de la face `F` est la part de coque vue du centre à travers `F` :

- **dessous** : la face `F`, plane ;
- **côtés** : un par arête, dans le plan qui passe par l'arête et le centre ;
- **dessus** : la face découpée en petits triangles, chaque point `p` étant envoyé sur `r(p/|p|) · p/|p|`.

Découper les arêtes en un même nombre de segments des deux côtés, pour que les joints coïncident. Lisser le dessus, garder les
bords vifs. Un léger retrait des côtés et un petit chanfrein rendent les joints visibles ; sans eux, le modèle neuf ressemble à
un œuf lisse. Chaque pièce est un solide fermé.

### Quels sièges sont compatibles

Une pièce de `A` va sur `B` avec le tour `k` s'il existe une **rotation autour du centre** qui envoie les sommets de `A` sur ceux de
`B`, décalés de `k`. « Même nombre de côtés » ne suffit pas : il faut les mêmes longueurs et la même place par rapport au centre. Les
symétries en miroir sont exclues, une vraie pièce ne se retourne pas.

Test direct, pour deux faces de `n` sommets et chaque `k` de `0` à `n − 1` : comparer avec une tolérance, pour tout `i`,

- la distance au centre du sommet `i` ;
- la longueur du côté de `i` à `i + 1` ;
- le produit scalaire des sommets `i` et `i + 2`.

Tolérance de `2e-5`, car les coordonnées sont arrondies à 7 décimales. Les `k` qui conviennent de `A` vers `A` donnent les tours
possibles sur place.

*Mesuré*, sur les 431 polyèdres convexes de 400 faces ou moins :

| | Nombre |
|---|---|
| Toutes les pièces ont au moins une autre place | 386 |
| Certaines pièces ne peuvent pas être échangées | 44 |
| Aucun échange possible (`AugmentedSphenocorona`) | 1 |
| 62 faces ou moins | 272 |
| **De 8 à 62 faces, tout échangeable, 3 types de pièces au plus** : un bon premier choix | 178 |

| Noyau | Pièces | Types de pièces (tours possibles) |
|---|---|---|
| `Cube` | 6 | 6 carrées (4) |
| `Dodecahedron` | 12 | 12 pentagonales (5) |
| `RhombicDodecahedron` | 12 | 12 losanges (2) |
| `Cuboctahedron` | 14 | 6 carrées (4), 8 triangulaires (3) |
| `DeltoidalIcositetrahedron` | 24 | 24 en cerf-volant (1 : s'échangent, mais ne tournent pas) |
| `Rhombicuboctahedron` | 26 | 18 carrées (4), 8 triangulaires (3) |
| `TruncatedIcosahedron` | 32 | 20 hexagonales (6), 12 pentagonales (5) |

Attention au `Rhombicuboctahedron` : ses 18 carrés sont interchangeables, alors que la symétrie du solide en distingue 6 et 12.
C'est bien la compatibilité des sièges qu'il faut calculer, pas le groupe de symétrie.

### Pourquoi les pièces ne se heurtent pas

Les côtés d'une pièce sont dans des plans qui passent par le centre. La pièce tient donc dans le cône de son siège, vu du centre,
quelle que soit sa hauteur. Ces cônes se partagent l'espace sans se chevaucher, et la rotation envoie un cône exactement sur l'autre.

*Mesuré* sur cinq noyaux, avec toutes les places et tous les tours possibles : sur 210 450 points tirés au hasard, aucun ne sort du
cône de son nouveau siège.

Conséquences :

- **La surface d'une pièce posée se calcule directement** : si `R` est sa rotation, sa hauteur dans la direction `d` est `r(R⁻¹ d)`.
  Cela sert pour l'appui sur la table et les clics, sans interroger le maillage.
- **Sortir une pièce tout droit est sûr** : un déplacement vers l'extérieur, dans une direction de son propre cône, la laisse dans
  ce cône.
- **Pendant un trajet ou une rotation, rien n'est garanti** : éloigner d'abord la pièce au-delà du point le plus haut du modèle.

### Physiquement plausible

Décidé le 2026-12-17 : on doit pouvoir croire que le jouet existe.

- **Une pièce ne s'accroche que par son fond**, posé à plat sur une face du noyau, comme tenu par un aimant. Jamais à une autre pièce,
  ni par un côté, ni par la pointe. Pas de pièce en l'air, sauf pendant un geste.
- **Rien ne se traverse**, au repos comme en mouvement. Une pièce sort tout droit, et **ne tourne pas dans son logement** : ses côtés
  heurteraient les voisines. Il faut la sortir, la tourner, puis la reposer.
- **Un échange demande une place libre** : on sort les deux pièces avant de reposer la première.
- **Un œil s'enfiche dans un trou**, au milieu du dessus d'une pièce. Il tient à cette pièce et se déplace avec elle. Un œil par trou au
  plus, et pas d'œil ailleurs.
- **Le personnage tient debout** : son centre de masse est au-dessus de son appui sur la table. Sinon, le dire et proposer une pose
  stable ou un socle, plutôt que de le montrer en équilibre impossible.

### Les yeux

Chaque pièce a un trou au milieu de son dessus, où l'on enfiche un œil (décidé le 2026-12-17). Une fois enfiché, il est
solidaire de la pièce, mais on peut l'enlever et le remettre dans un autre trou :

- **nombre** : libre, de zéro à un par pièce. Un cyclope en a un, une araignée huit. Ne jamais supposer qu'il y en a deux, ni dans
  le code, ni dans l'interface, ni dans le regard ;
- **boîte de jeu** : une réserve d'yeux, de plusieurs tailles et couleurs, où l'on pioche et où l'on range ;
- **déplacer un œil** : le glisser d'un trou à l'autre ; il garde ses réglages. Sur un trou occupé, les deux yeux s'échangent ;

- **place** : dans le repère de la pièce, la direction `d` du centre de sa face, à la hauteur `r(d)`. Rien à recalculer quand la pièce
  change de siège : l'œil suit la même rotation et le même déplacement ;
- **axe** : la normale de la coque à cet endroit, et non la direction du centre ; sur un ellipsoïde, les deux diffèrent ;
- **trou** : un petit creux cylindrique, visible quand il est vide. Il fait partie du dessin du jouet, et montre où l'on peut mettre un
  œil. Sa taille est la même sur toutes les pièces, réduite si une pièce est trop petite ;
- **pièce étroite** : l'œil ne doit pas déborder sur les pièces voisines au point de les bloquer. Limiter sa taille d'après la
  distance du trou au bord de la pièce.

Réglages : taille, enfoncement, couleur de l'iris, taille de la pupille, paupières, direction du regard. Le regard mérite le plus de
soin :

- par défaut, tous les yeux d'un personnage **visent le même point**, sinon il louche ou semble absent. C'est d'autant plus utile que deux
  pièces voisines ne regardent pas dans la même direction : la pupille se décale dans l'œil, qui reste dans son trou ;
- un œil placé à l'arrière ne peut pas viser un point devant : borner le décalage de la pupille, et la laisser au plus près ;
- ce point se déplace en glissant la souris, ou suit la caméra ;
- un petit reflet blanc dans l'œil, qui ne tourne pas avec la pupille, le rend vivant ;
- plus tard, avec `t` : cligner, suivre quelque chose du regard.

## Où mettre le code

| | Onglet du studio | **Deuxième page, même dépôt** | Nouveau dépôt |
|---|---|---|---|
| Support, lieux, caméra, photo, film | partagés | **partagés** | copiés, puis divergents |
| Une correction sert aux deux | oui | **oui** | non, à refaire à la main |
| Risque pour le studio | élevé : `main.js` et le concepteur grossissent encore | **faible** | nul |
| Adresse et nom propres au jeu | non | **oui** | oui |
| Tests, traductions, publication | déjà là | **déjà là** | à remettre en place |
| Identité Git à régler de nouveau | non | **non** | oui, sur chaque poste |

**Conseil : la deuxième page**, par exemple `jeu.html` et `src/jeu/`, avec son propre langage et sa propre interface. Le jeu et le
studio n'ont pas le même geste (déplacer des pièces ou décorer des faces), mais ils ont le même théâtre autour. Si le jeu doit un
jour vivre seul, un dossier bien séparé se détache facilement ; réunir deux copies qui ont divergé est bien plus long.

Règle à tenir : `src/jeu/` peut importer les modules communs, **jamais l'inverse**.

Fait le 2026-12-17 : les deux pages sont déclarées dans [vite.config.js](../vite.config.js), et un test vérifie cette règle.

## Ce qui se reprend

### Tel quel

| Besoin | Module | Remarque |
|---|---|---|
| Catalogue et géométrie | [public/polyhedra-data/](../public/polyhedra-data/), `loadCatalog` et `loadLocalPolyhedron` de [mccooey.js](../src/mccooey.js) | lire d'abord le [guide des données](../public/polyhedra-data/README.md) ; ne proposer que `convex: true` |
| Choix du polyèdre | [polyPicker.js](../src/polyPicker.js) | à filtrer sur les noyaux jouables |
| Matières | [materials.js](../src/materials.js), [surfaceTextures.js](../src/surfaceTextures.js) | |
| Lieux et ombres | [backgrounds.js](../src/backgrounds.js), [polyhaven.js](../src/polyhaven.js), [placeShadow.js](../src/placeShadow.js), [keyShadow.js](../src/keyShadow.js), [studioEnvironment.js](../src/studioEnvironment.js) | |
| Table | [tableMesh.js](../src/tableMesh.js) | |
| Caméra | [cameraFraming.js](../src/cameraFraming.js) | |
| Valeurs animées (`t`, `ease_in_out`…) | [timeExpr.js](../src/timeExpr.js) | |
| Format du film, MP4 | [filmFormat.js](../src/filmFormat.js), [mp4.js](../src/mp4.js) | |
| Exports | [exporters.js](../src/exporters.js) | les pièces sont des solides fermés, donc imprimables en principe |
| Traductions | `tr`, `t` de [i18n.js](../src/i18n.js), [i18n-ui.js](../src/i18n-ui.js) | 10 langues |

### À assouplir d'abord

Ces modules font ce qu'il faut, mais supposent que le modèle sort de `buildPolyhedronMesh` avec un programme Hedra :

| Module | Ce qui coince |
|---|---|
| [viewer.js](../src/viewer.js) | `setModel` refait tous les maillages à chaque appel. Les pièces du jeu sont rigides : il faut pouvoir donner des objets une fois, puis ne changer que leur position |
| [support.js](../src/support.js) | `restAtEnd`, `buildSocle` et `buildTable` appellent le moteur Hedra |
| [film.js](../src/film.js) | `filmPlan` et `showModel` reconstruisent le modèle Hedra à chaque image ; le lecteur et l'encodeur sont déjà généraux |
| [photoRender.js](../src/photoRender.js) | passe par `viewer.getExportGroup()`, donc suit si la vue est assouplie |

Proposition : leur passer un petit objet « modèle » (ce qu'il montre à l'instant `t`, sa pose, son étendue) que le studio et le jeu
fournissent chacun à leur façon. Faire ce travail **sans changer le comportement du studio** : ses tests doivent passer avant et
après.

### À ne pas reprendre

[polyEngine.js](../src/polyEngine.js), [visualEditor.js](../src/visualEditor.js), [visualSchema.js](../src/visualSchema.js) et
[dsl.js](../src/dsl.js) décrivent des décorations de faces. Le jeu n'en a pas besoin. Seule la lecture des directives de décor
(`CAMERA::`, `LIGHT::`, `BACKGROUND::`, `ANIM::`, `FILM::`, `table`, `socle`) mériterait d'être sortie de `dsl.js` pour être commune.

## Le langage

Texte court, lisible, dans le style de Hedra. Ébauche, rien n'est décidé :

```
POLYHEDRA::base = Cuboctahedron
SHELL::shape = ellipsoid
SHELL::size = 1.25, 1.75, 1.1
SHELL::tilt = 0, 0, 15

place(3, on: 5, turn: 1)      # la pièce 3 sur le siège 5, tournée d’un cran
place(5, on: 3)

color(*, #1e9bd7)
eye(7, size: 0.18)            # dans le trou de la pièce 7, où qu’elle soit
eye(8, size: 0.18)
look(at: camera)

table { material(wood) }
```

Règles proposées :

- **Le code décrit la disposition finale**, pas la suite des gestes : deux joueurs arrivés au même personnage ont le même code.
- **Les numéros vont de 1 à n**, comme `face(n: 3)` dans Hedra ; les indices des fichiers partent de 0.
- **Un œil cite sa pièce**, pas le siège : déplacer la pièce ne change pas sa ligne.
- **Une pièce non citée est à sa place.** La disposition doit rester une permutation : deux pièces sur un siège, un siège vide ou un
  siège incompatible sont des erreurs, avec un message qui nomme les pièces.
- **Le tour `k`** se définit une fois pour toutes : la rotation qui envoie le sommet `i` de la pièce sur le sommet `i + k` du siège.
  Deux faces compatibles n'ont pas forcément un premier sommet équivalent : `turn: 0` peut donc être impossible. Le plus sûr est de
  numéroter les positions possibles, de 0 à leur nombre moins un.
- **Lire puis réécrire** un code redonne la même disposition : c'est le premier test à écrire.

Les numéros dépendent de l'ordre des faces dans `geom/<id>.json`. Si ces fichiers sont un jour refaits dans un autre ordre, les
modèles partagés deviennent faux : mettre un **numéro de version** dans le code ou dans le lien, et figer l'ordre par un test.

**Partage** : un lien qui contient le code, sans compte ni serveur. L'étude est déjà notée dans [a-faire.md](a-faire.md) (« Partager un
polyèdre et son film par un lien ») ; la faire commune aux deux pages.

## Jouer

- **Choisir une pièce** allume les sièges compatibles ; cliquer sur l'un d'eux échange les deux pièces. Un glissé peut venir après.
- **Tourner** : un clic de plus, la molette ou une touche, d'un cran à la fois. La pièce sort, tourne et rentre, d'un mouvement bref.
- **Les yeux** : les piocher dans la boîte, les glisser d'un trou à l'autre, les ranger. Les trous libres s'allument pendant le geste.
- **Annuler et rétablir** dès la première version : on joue en essayant.
- **Au hasard** : mélanger les pièces donne des idées de personnages, et montre tout de suite l'intérêt du jeu.
- **Symétrie** : en option, répéter le geste de l'autre côté. Beaucoup de personnages en ont besoin, et une pièce déplacée n'a pas
  toujours de pendant en miroir : à étudier.
- **Haut et bas** : le personnage se pose sur la table par ses pièces qui dépassent. Laisser choisir le dessous, et proposer la pose
  stable.

## Le film de la construction

Il se calcule à partir de la disposition, sans rien demander : le modèle neuf, puis les pièces à déplacer qui sortent, voyagent,
tournent et se posent, puis les yeux qui s'enfichent dans l'axe de leur trou, et enfin le regard qui s'anime.

- Une permutation se découpe en cycles ; sortir ensemble toutes les pièces d'un cycle, sinon leur siège n'est pas libre.
- Un trajet : sortir tout droit, voyager au-delà du point le plus haut, se poser tout droit. Faire tourner la pièce pendant le voyage,
  par interpolation de quaternions. Deux pièces en l'air ne se croisent pas au même endroit, et aucune ne traverse la table.
- Faire dépendre chaque position de `t` seul, de 0 à 1, jamais de l'image précédente : le curseur de temps, le film et la qualité
  photo en ont besoin.
- Le noyau se voit pendant que les pièces sont sorties : lui donner une matière.
- La table et la caméra restent fixes, et le personnage ne doit pas glisser. Ce défaut a existé dans le dépliage (test 63.9).

## Règles du dépôt

Celles de [regles-de-conception.md](regles-de-conception.md) valent pour le jeu : documentation, infobulles, 10 langues, README et
LISEZMOI ensemble. En plus :

- **Crédit** : David I. McCooey et les références des auteurs, visibles dans le jeu. Vérifier que son accord couvre aussi ce jeu.
- **Stockage du navigateur** : tous les sites `xysticus.github.io` partagent le même `localStorage`. Préfixer les clés du jeu par son
  nom, différent de `polyhedra_studio_`.
- **Publication** : chaque envoi sur `main` publie le site, si les tests passent.

### Deux dépôts distants

Le même dépôt est envoyé à deux endroits : **GitHub**, qui publie le site, et un **serveur Git personnel**, joint par SSH.

- Le serveur personnel n'est accessible que depuis certains postes. Ailleurs, n'envoyer que sur GitHub, sans chercher à contourner
  le réseau : **GitHub est la référence**, l'autre copie se met à jour plus tard.
- Sur un poste qui joint les deux : d'abord `git pull --ff-only` depuis GitHub, puis envoyer sur les deux.
- L'adresse de ce serveur et les clés SSH ne figurent dans aucun fichier du dépôt : elles restent dans la configuration de chaque poste.

### Ne pas divulguer d'informations personnelles

Le dépôt et son historique sont publics, et un envoi ne se rattrape pas vraiment.

- **Identité Git** : les commits portent le pseudonyme et l'adresse `noreply` de GitHub. Ce réglage est **propre à chaque copie du
  dépôt** : une copie neuve reprend l'identité générale du poste, qui peut contenir un vrai nom. Dans tout nouveau dépôt ou nouvelle
  copie, avant le premier commit :

  ```
  git config --local user.name "<pseudonyme>"
  git config --local user.email "<adresse noreply de GitHub>"
  git log --format="%an <%ae>" | sort -u      # contrôle, avant d'envoyer
  ```

- **Fichiers** : pas de chemin absolu (il contient le nom du compte), d'adresse, de nom de machine ou d'employeur, dans le code, les
  documents, les captures d'écran et les journaux de tests.
- **Images et films** : retirer les métadonnées des photos (lieu, appareil, auteur).
- **Liens partagés** : ils ne contiennent que le modèle.
- **Requêtes vers l'extérieur** : un nom de client neutre, sans adresse.

[tests/67-game-space.test.js](../tests/67-game-space.test.js) cherche les chemins personnels et les adresses dans les fichiers texte
suivis par Git. Il ne voit ni les images, ni l'historique, ni un nom écrit en toutes lettres.

## Par où commencer

1. **La géométrie seule, avec ses tests** : `src/jeu/` avec la coque, les pièces, la compatibilité, la disposition. Sans affichage.
   *Fini quand* : les pièces sont fermées et gardent leur cône, et les types de pièces du tableau ci-dessus sont retrouvés.
   **Fait le 2026-12-17** : [shell.js](../src/jeu/shell.js), [seats.js](../src/jeu/seats.js), [pieces.js](../src/jeu/pieces.js) et
   [arrangement.js](../src/jeu/arrangement.js), avec leurs [tests](../tests/68-game-geometry.test.js).
2. **Voir si c'est amusant** : une page simple, un `Rhombicuboctahedron` dans un œuf, cliquer pour échanger et tourner, mélanger,
   annuler, enficher des yeux et les changer de trou. *Fini quand* : on obtient un personnage qui plaît en quelques minutes. Sinon, revoir les formes
   avant d'aller plus loin.
   **Fait le 2026-12-17** : [jeu.html](../jeu.html), [main.js](../src/jeu/main.js), [scene.js](../src/jeu/scene.js), [motion.js](../src/jeu/motion.js),
   [history.js](../src/jeu/history.js) (avec clic droit pour tourner sur place) et serveur MCP dédié [jeu-server.js](../mcp/jeu-server.js) (port `5181`),
   avec leurs tests ([69-game-play.test.js](../tests/69-game-play.test.js), [70-game-mcp.test.js](../tests/70-game-mcp.test.js)).
3. **Suite à faire (idées notées le 2026-12-17)** :
   - **Sauver un modèle** (sauvegarde/chargement dans le navigateur avec préfixe dédié, puis langage texte).
   - **Peindre les pièces** de couleurs variées (et pas seulement une couleur par type de face).
   - **Accessoires à enficher** (même principe que les yeux, dans le trou de chaque pièce) : nageoire, bras, pieds, pieds palmés, houpette…
   - **Changer le polyèdre cœur (noyau)** : choisir parmi les polyèdres convexes du catalogue.
   - **Changer le volume où l'on projette (coque)** : choisir la forme (`egg`, `ellipsoid`, autres…), les proportions et l'inclinaison (`tilt`).
4. **Le langage** et la sauvegarde.
5. **Le théâtre** : assouplir la vue et le support, puis table, lieux, lumière, caméra, photo.
6. **Le film** de la construction.
7. **Le partage** par un lien, les traductions, la documentation et une galerie de personnages.

L'étape 2 est la plus importante : elle dit si le jeu vaut la suite, pour peu de travail.

## À décider

- **Le nom** du jeu, de sa page et de son langage.
- **L'impression 3D** : les pièces sont prêtes en principe, mais il faudrait prévoir l'emplacement des aimants et le jeu entre pièces.
