# Ce qu'il faudrait changer dans Polyhedra Studio, vu en animant tous les modèles

Rendu des 122 modèles (91 exemples, 31 sauvegardes) le 2026-12-14, avec des scripts tenus hors du dépôt
(`~/polyedre-animes/src/`), comme les films. Ce que chaque film anime : [films-bilan.md](films-bilan.md). Pour ne pas toucher à
l'outil, `src/animer.mjs` transforme le programme analysé à chaque instant, et `src/rendu.mjs` est une copie de
`bin/hedra.js` qui demande à ce script le programme de chaque image. Les points ci-dessous sont ce que la copie et le script
contournent : à reprendre dans l'outil.

## Le langage

1. **`t` dans les tirages.** `rand(0.1e, 0.3e)`, `pick(…)`, `0.2e +- 0.05e` ne peuvent pas contenir `t` : une tour de
   hauteur `rand(1.2e, 2.8e)` ne peut pas pousser. Le script multiplie les bornes du tirage. Il faudrait accepter
   `rand(…) * ease_in_out(0, 1)`, ou un facteur de croissance (voir 3).
2. **Les palettes et les couleurs des paramètres ne tournent pas.** *(Fait le 2026-12-14 : `innerColor: color(#hex, hue: …)`
   et `PALETTE::x = #a, #b, hue: …`.)* `PALETTE::x` est une directive, et `hue:` ne s'emploie
   que dans `color(…)`. Le script tourne toutes les couleurs hexadécimales du programme. Il faudrait `hue` (et `sat`,
   `bright`, `chroma`) sur un paramètre de couleur (`innerColor: #f00 hue …`, ou `bright(…)` comme le propose
   l'étude), et une animation des palettes, par exemple `PALETTE::x = …` suivi d'un réglage global `ANIM::hue = ease_in_out(-180, 0)`.
3. **Un réglage global de croissance.** Écrire `ease_in_out(…)` dans chaque paramètre est long : 30 paramètres pour un modèle
   moyen. Une directive comme `ANIM::grow = faces 0..0.4, edges 0.2..0.55, vertices 0.35..0.7` ferait croître toutes
   les longueurs, les échelles, les biseaux et les vrilles, comme le fait le script (voir `WINDOWS` dans `animer.mjs`).
4. **`emissive` des matières nommées.** `MATERIAL::x = emissive: 3` est une directive : elle ne s'anime pas. Le script
   allume les matières à la fin (de 0,55 à 0,9).

## Le rendu

5. **L'échelle et la caméra doivent venir de la dernière image (la cible), pas de la première.** Quand le modèle pousse,
   la première image est petite : avec `CAMERA::target = auto`, la cible sort du cadre. La copie prend `t = 1`.
6. **Fusionner les maillages de même matière avant l'export.** Un modèle à perles et cadres donne 274 objets par
   image ; Blender met alors 7 s par image à les importer et à les préparer, même à 64 px, et le temps grandit au fil
   des images. Fusionnés par matière (11 objets), c'est 0,9 s. La copie le fait (`mergeByMaterial`) ; c'est utile aussi
   pour le GLB et le `.blend` du studio.
7. **Un rendu bloqué.** Une fois, Blender a fini ses 24 images puis ne s'est pas arrêté (10 minutes à 150 % du
   processeur). Pas reproduit ensuite. La copie a un délai de garde (`timeout 1500` dans `un.sh`) ; l'outil n'en a pas
   pour une vidéo.
8. **`BLENDER::samples = 64`** d'un modèle l'emporte sur rien en vidéo : la CLI le prend, et une vidéo de 120 images à
   64 échantillons prend 10 minutes. Il faudrait un `ANIM::samples`, ou que `--samples` soit le défaut pour une vidéo.
9. **Le délai de calcul.** 2 s par image en 1024², 24 échantillons, pour un modèle moyen. Pour tout rendre en une soirée,
   le lot est en 720², 16 échantillons, 96 images (4 s). Pour une vidéo soignée, refaire celles qu'on garde en 1024².
10. **Plantage du GPU.** Une fois (verre dépoli, `transmission`), Blender s'est arrêté sur `GPU coredump: handler exited
    with error` (HIP, Radeon RX 9060 XT). La seconde tentative est passée. Une vidéo de l'outil devrait reprendre une
    fois en cas d'échec de Blender, en reprenant à la dernière image rendue, sans tout refaire.
11. **Les gravures alourdissent Blender.** La marqueterie « parquet et étoiles » se construit en 2,6 s par image, mais
    Blender met environ 35 s à importer et rendre chaque image : la géométrie des `engrave` est très dense. À 96 images,
    elle a dépassé deux fois le délai de 25 minutes ; elle est rendue en 48 images à 12 i/s (29 minutes). Quand seule la
    couleur change d'une image à l'autre, l'outil pourrait réimporter seulement les matières, pas la géométrie.

Les films rendus avant l'animation des textures (six pierres et bois) ont été refaits ; l'ancienne version est dans
`anciens/`.

## Pour le futur « film standard » (un film sans rien écrire, à partir d'un modèle)

Le lot de ce jour est le prototype de cette fonctionnalité : `src/animer.mjs` est la recette, `src/rendu.mjs` le rendu.
À reprendre dans l'outil, avec ce qui manque à la recette :

12. **Les modèles à faces planes.** Quand le modèle cible n'a ni extrusion, ni biseau, ni vrille, la recette ne fait que
    tourner les teintes et faire apparaître la texture : la forme ne change pas. Treize films sont dans ce cas : les neuf
    pierres et bois sans relief, la géodésique pastel, et trois étoiles photo (octagramme, centre, décagramme).
    **Recette proposée** : partir de faces qui débordent et sont extrudées, puis les ramener à plat.
    Par exemple, au départ, chaque face est un prisme détaché du polyèdre (`outset` de 0,15e environ, `extrude` de
    hauteur 0,1e, petit biseau) ; au fil du film, le débord, la hauteur et le biseau descendent à 0, et les faces se
    referment sur le polyèdre au moment où les couleurs arrivent. Le sens est alors l'inverse de la croissance : le film
    montre un assemblage plutôt qu'une pousse.
13. **Ce que doit garder le film standard.** Les choix ci-dessous ont donné des films convaincants ; on peut les garder
    tels quels :
    - 96 images à 24 i/s ;
    - les faces poussent, puis les arêtes, puis les sommets ;
    - les biseaux arrivent après la croissance ;
    - quart de tour, ralenti, arrêté à 85 % ;
    - demi-tour des teintes, arrêté à 85 % ;
    - textures entre 15 et 75 % ;
    - lueur à la fin ;
    - cadrage sur le modèle fini.

    Le studio pourrait proposer un bouton « Film » qui fait tout cela, avec deux réglages au plus : durée et qualité.

**Fait le 2026-12-14** : les points 12 et 13 sont dans le studio. Le bouton ▶ Film calcule le film dans le navigateur
avec la vue 3D, sans Blender (`src/film.js`), et la recette est `src/standardFilm.js`. Un modèle presque plat
s'assemble : ses arêtes et ses sommets ne portent que couleur et matière, et rien sur ses faces ne dépasse 0,05. Ses
faces partent en prismes détachés qui portent leur couleur et leur matière, et se referment à plat avant 60 % du film.
Avec ce critère, 19 des 122 modèles s'assemblent, marqueteries comprises.
