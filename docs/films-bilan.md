# Ce qui est animé dans chaque film

122 films sur 122 modèles (91 exemples, 31 sauvegardes).
Écrit par `node src/bilan.mjs`, dans `~/polyedre-animes`, où sont les films (`<nom>.mp4`) et les scripts.
Les modifications que ce lot demande à l'outil : [films-notes-outil.md](films-notes-outil.md).

## Le principe, commun à tous

- 96 images à 24 images par seconde (4 s), 720 × 720, 16 échantillons Cycles, thème du modèle.
- **Rotation** : le polyèdre tourne d'un quart de tour sur lui-même (de −90° à 0°, ralenti à la fin, arrêté à 85 % du film).
- **Teintes** : toutes les couleurs (opérations, paramètres, tirages, palettes, socle) partent à −180° sur le cercle des
  teintes et reviennent à la leur à 85 % du film. Une couleur presque grise ne change donc presque pas.
- **Croissance** : les longueurs (hauteur, profondeur, épaisseur, débord, rayon…) partent de 2 %, les échelles de 1.
  Les règles de faces poussent de 0 à 40 % du film, celles d'arêtes de 20 à 55 %, celles de sommets de 35 à 70 %.
- **Biseaux et arrondis** (bevel, fillet, roundSize) : de 0, juste après la croissance de leur règle.
- **Vrilles** (twist, roll…) : de 0, en même temps que la croissance, un peu plus longtemps.
- **Textures** (veines, grain, nœuds, tissage, vernis, usure) : de 0, entre 15 et 75 % ; la rugosité descend de 0,8 à la
  sienne (le poli arrive).
- **Lueur** (emissive) : s'allume entre 55 et 90 %.
- Les ratios (pyramide, cadre, creux), les places des scatter et les pas de gravure ne bougent pas : ils changent la forme
  plutôt que sa taille. Les images de texture (svg, png) restent telles quelles.
- La dernière image est le modèle exact.
- Un modèle à faces planes (sans extrusion, biseau ni vrille) ne change que de teinte et de texture. Pour ceux-là, il
  vaudrait mieux partir de faces détachées et extrudées qui se referment à plat : voir [films-notes-outil.md](films-notes-outil.md), point 12.

## Les films

| Film | Polyèdre | Animé | Calcul |
|---|---|---|---|
| exemple__Arêtes_sculptées_torsadées_prism_arc | Dodecahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (arc, extend, midScale, outset, radius, thickness) ; vrilles (twist) | 86 s |
| exemple__Bois__Marqueterie_parquet_et_étoiles | TruncatedOctahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (depth, height) ; texture (clearcoat, figure, poli, wood) | 1761 s |
| exemple__Bois__Marqueterie_ronce_de_noyer | Octahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) ; texture (clearcoat, figure, poli, wood) | 109 s |
| exemple__Bois__Marqueterie_érable_et_palissandre | Cuboctahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) ; texture (clearcoat, figure, poli, wood) | 152 s |
| exemple__Bois__Meuble_acajou_verni | Dodecahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) ; texture (clearcoat, figure, poli, wood) | 101 s |
| exemple__Bois__Meuble_chêne_clair_ciré | Cube | rotation, teintes ; texture (clearcoat, figure, poli, wood) | 104 s |
| exemple__Bois__Rustique_pin_noueux | TruncatedTetrahedron | rotation, teintes ; texture (figure, grain, knots, wood) | 96 s |
| exemple__Bois__Rustique_vieux_chêne | RhombicDodecahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) ; texture (aged, figure, grain, knots, poli, wood) | 96 s |
| exemple__Cadres_percés_hybrides_trous_triangles_ronds | TruncatedIcosahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (outset, radius, thickness) ; vrilles (holeTwist) | 88 s |
| exemple__Cadres_épais_qui_débordent_interlocking | Dodecahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (outset, radius, scale, thickness) | 83 s |
| exemple__Cage_ouverte_arêtes_sphères | TruncatedOctahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height, radius, scale) | 96 s |
| exemple__Dodécaèdre_flèches_torsadées | Dodecahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height, radius, scale) ; vrilles (twist) | 80 s |
| exemple__Dodécaèdre_gravé_Rosaces | Dodecahedron | rotation, teintes ; croissance (depth, radius) | 75 s |
| exemple__Faces_épaisses_creusées_fenêtres | TruncatedIcosahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (outset, radius, thickness) ; vrilles (holeTwist) | 82 s |
| exemple__Fleurs_vrillées_pétales_doux_aux_sommets | Cuboctahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (outset, radius, scale, thickness) ; vrilles (twist) | 96 s |
| exemple__Géodésique_pastel_or_palettes_matières | DualGeodesicIcosahedron3 | rotation, teintes | 64 s |
| exemple__Joyau_Rhombicosidodécaèdre_3_4_5 | Rhombicosidodecahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (depth, height, radius, scale) ; vrilles (twist) | 147 s |
| exemple__Meccano_peinture_écaillée | LsnubCube | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (scale, thickness) ; texture (chips, poli, rust) | 149 s |
| exemple__Papier__Origami | Cuboctahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) ; texture (paper) | 123 s |
| exemple__Papier__Papier_japonais_washi | Dodecahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) ; texture (paper) | 72 s |
| exemple__Papier__Papier_kraft_plié | Icosahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) ; texture (paper) | 76 s |
| exemple__Perles_chaînes_par_type_d_arête_5_6_vs_6_6 | TruncatedIcosahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (arc, extend, major, midScale, minor, outset, radius, thickness) ; vrilles (altRoll) | 101 s |
| exemple__Pierre__Basalte | HexagonalPrism | rotation, teintes ; texture (granite, poli) | 80 s |
| exemple__Pierre__Granit_gris | Cube | rotation, teintes ; texture (granite, poli) | 78 s |
| exemple__Pierre__Granit_rose | TruncatedOctahedron | rotation, teintes ; texture (granite, poli) | 80 s |
| exemple__Pierre__Marbre_blanc_de_Carrare | Dodecahedron | rotation, teintes ; texture (clearcoat, marble, poli) | 69 s |
| exemple__Pierre__Marbre_noir | Octahedron | rotation, teintes ; texture (clearcoat, marble, poli) | 65 s |
| exemple__Pierre__Marbre_rose | Icosahedron | rotation, teintes ; texture (clearcoat, marble, poli) | 73 s |
| exemple__Pierre__Quartzite | RhombicDodecahedron | rotation, teintes ; texture (granite, marble, poli) | 144 s |
| exemple__Plaques_à_tenons | Cuboctahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (baseScale, depth, height, outset, scale) ; texture (poli) | 99 s |
| exemple__Plateau_Catalan_tronqués_bijoux__4-5-Truncated_Deltoidal_Hexecontahedron | 45TruncatedDeltoidalHexecontahedron1 | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 139 s |
| exemple__Plateau_Catalan_tronqués_bijoux__6-Truncated_Triakis_Tetrahedron | 6TruncatedTriakisTetrahedron2 | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 104 s |
| exemple__Plateau_Catalan_tronqués_bijoux__8-Truncated_Triakis_Octahedron | 8TruncatedTriakisOctahedron2 | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 117 s |
| exemple__Plateau_Catalan_tronqués_brillants__4-5-Truncated_Deltoidal_Hexecontahedron | 45TruncatedDeltoidalHexecontahedron1 | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 86 s |
| exemple__Plateau_Catalan_tronqués_brillants__6-Truncated_Triakis_Tetrahedron | 6TruncatedTriakisTetrahedron2 | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 73 s |
| exemple__Plateau_Catalan_tronqués_brillants__8-Truncated_Triakis_Octahedron | 8TruncatedTriakisOctahedron2 | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 82 s |
| exemple__Plateau_Catalan_tronqués_facettes__4-5-Truncated_Deltoidal_Hexecontahedron | 45TruncatedDeltoidalHexecontahedron1 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) | 77 s |
| exemple__Plateau_Catalan_tronqués_facettes__6-Truncated_Triakis_Tetrahedron | 6TruncatedTriakisTetrahedron2 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) | 69 s |
| exemple__Plateau_Catalan_tronqués_facettes__8-Truncated_Triakis_Octahedron | 8TruncatedTriakisOctahedron2 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) | 74 s |
| exemple__Plateau_Catalan_tronqués_mats__4-5-Truncated_Deltoidal_Hexecontahedron | 45TruncatedDeltoidalHexecontahedron1 | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) | 84 s |
| exemple__Plateau_Catalan_tronqués_mats__6-Truncated_Triakis_Tetrahedron | 6TruncatedTriakisTetrahedron2 | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) | 74 s |
| exemple__Plateau_Catalan_tronqués_mats__8-Truncated_Triakis_Octahedron | 8TruncatedTriakisOctahedron2 | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) | 75 s |
| exemple__Plateau_Catalan_tronqués_relief__4-5-Truncated_Deltoidal_Hexecontahedron | 45TruncatedDeltoidalHexecontahedron1 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) | 79 s |
| exemple__Plateau_Catalan_tronqués_relief__6-Truncated_Triakis_Tetrahedron | 6TruncatedTriakisTetrahedron2 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) | 81 s |
| exemple__Plateau_Catalan_tronqués_relief__8-Truncated_Triakis_Octahedron | 8TruncatedTriakisOctahedron2 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) | 82 s |
| exemple__Plateau_duaux_versi-quasi-réguliers__Great_Dodecicosacron | GreatDodecicosacron | rotation, teintes ; croissance (radius) ; texture (poli) | 87 s |
| exemple__Plateau_duaux_versi-quasi-réguliers__Great_Rhombidodecacron | GreatRhombidodecacron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 83 s |
| exemple__Plateau_duaux_versi-quasi-réguliers__Great_Rhombihexacron | GreatRhombihexacron | rotation, teintes ; croissance (radius) ; texture (poli) | 76 s |
| exemple__Plateau_duaux_versi-quasi-réguliers__Rhombicosacron | Rhombicosacron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 81 s |
| exemple__Plateau_duaux_versi-quasi-réguliers__Small_Dodecicosacron | SmallDodecicosacron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 88 s |
| exemple__Plateau_duaux_versi-quasi-réguliers__Small_Rhombidodecacron | SmallRhombidodecacron | rotation, teintes ; croissance (radius) ; texture (poli) | 79 s |
| exemple__Plateau_duaux_versi-quasi-réguliers__Small_Rhombihexacron | SmallRhombihexacron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 77 s |
| exemple__Plateau_plastique_pastel__Cubitruncated_Cuboctahedron | CubitruncatedCuboctahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 82 s |
| exemple__Plateau_plastique_pastel__Icositruncated_Dodecadodecahedron | IcositruncatedDodecadodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 94 s |
| exemple__Plateau_plastique_pastel__Truncated_Dodecadodecahedron | TruncatedDodecadodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 97 s |
| exemple__Plateau_verre_dépoli__Cubitruncated_Cuboctahedron | CubitruncatedCuboctahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 180 s |
| exemple__Plateau_verre_dépoli__Icositruncated_Dodecadodecahedron | IcositruncatedDodecadodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 243 s |
| exemple__Plateau_verre_dépoli__Truncated_Dodecadodecahedron | TruncatedDodecadodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) (rendu sans fusion des maillages) | 557 s |
| exemple__Plateau_vitrail__Cubitruncated_Cuboctahedron | CubitruncatedCuboctahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 171 s |
| exemple__Plateau_vitrail__Icositruncated_Dodecadodecahedron | IcositruncatedDodecadodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 180 s |
| exemple__Plateau_vitrail__Truncated_Dodecadodecahedron | TruncatedDodecadodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 188 s |
| exemple__Plateau_étoiles_en_métal__Ditrigonal_Dodecadodecahedron | DitrigonalDodecadodecahedron | rotation, teintes ; croissance (radius) ; texture (poli) | 78 s |
| exemple__Plateau_étoiles_en_métal__Great_Dodecahedron | GreatDodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 71 s |
| exemple__Plateau_étoiles_en_métal__Great_Icosahedron | GreatIcosahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 77 s |
| exemple__Plateau_étoiles_en_métal__Great_Icosidodecahedron | GreatIcosidodecahedron | rotation, teintes ; croissance (radius) ; texture (poli) | 95 s |
| exemple__Plateau_étoiles_en_métal__Great_Stellated_Dodecahedron | GreatStellatedDodecahedron | rotation, teintes ; croissance (radius) ; texture (poli) | 82 s |
| exemple__Plateau_étoiles_en_métal__Octahemioctahedron | Octahemioctahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 72 s |
| exemple__Plateau_étoiles_en_métal__Small_Stellated_Dodecahedron | SmallStellatedDodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 77 s |
| exemple__Plateau_étoilés_tronqués__Great_Stellated_Truncated_Dodecahedron | GreatStellatedTruncatedDodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 91 s |
| exemple__Plateau_étoilés_tronqués__Small_Stellated_Truncated_Dodecahedron | SmallStellatedTruncatedDodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 87 s |
| exemple__Plateau_étoilés_tronqués__Stellated_Truncated_Hexahedron | StellatedTruncatedHexahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 79 s |
| exemple__Plateau_étoilés_tronqués__Truncated_Great_Dodecahedron | TruncatedGreatDodecahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 82 s |
| exemple__Plateau_étoilés_tronqués__Truncated_Great_Icosahedron | TruncatedGreatIcosahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) ; texture (poli) | 90 s |
| exemple__Polystyrène_facettes | LsnubCube | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height) ; texture (grain) | 73 s |
| exemple__Poutres_percées_et_axes | LsnubCube | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (depth, height, radius, thickness) ; texture (poli) | 128 s |
| exemple__Printemps_cœurs_en_creux | LsnubCube | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (baseScale, height, outset, radius, scale) ; texture (clearcoat, poli) ; vrilles (roll, twist) | 144 s |
| exemple__Printemps_cœurs_en_relief | LsnubCube | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (baseScale, height, outset, radius, scale) ; texture (clearcoat, poli) ; vrilles (roll, twist) | 110 s |
| exemple__Printemps_pétales_lisses | LsnubCube | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (baseScale, height, outset, radius, scale) ; texture (clearcoat, poli) ; vrilles (roll, twist) | 100 s |
| exemple__Scènes__Corail | DualGeodesicIcosahedron3 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (depth, height, radius, scale) ; texture (grain, poli) ; vrilles (twist) | 356 s |
| exemple__Scènes__Forêt_et_clairière | DualGeodesicIcosahedron10 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height, outset, radius, scale) ; texture (grain, poli) | 391 s |
| exemple__Scènes__Lune | DualGeodesicIcosahedron14 | rotation, teintes ; croissance (height, radius) ; texture (grain) | 127 s |
| exemple__Scènes__Mini-planète_ville | DualGeodesicIcosahedron10 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height, outset, radius, scale) ; texture (grain, poli) ; vrilles (twist) | 1261 s |
| exemple__Scènes__Rascasse | ElongatedPentagonalPyramid | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (depth, height, outset, radius, scale, scaleX, scaleY) ; texture (clearcoat, grain, poli) | 84 s |
| exemple__Snub_Dodécaèdre_organique | LsnubDodecahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (depth, height, radius, scale) ; vrilles (twist) | 89 s |
| exemple__Tissu__Coussins_de_lin | Cube | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height) ; texture (sheen, weave) | 83 s |
| exemple__Tissu__Coussins_en_jean | TruncatedOctahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height) ; texture (twill) | 89 s |
| exemple__Tissu__Satin_de_soie | Icosidodecahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height) ; texture (poli, sheen, weave) | 131 s |
| exemple__Tissu__Velours | Rhombicuboctahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height) ; texture (sheen, weave) | 102 s |
| exemple__Vannerie_natte_bambou | LsnubCube | rotation, teintes ; croissance (depth, extend, major, minor, radius) ; texture (poli) | 118 s |
| exemple__Verroterie_verre_coloré_or_ajourée | GreatDitrigonalDodecicosidodecahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (depth, height, radius, scale, thickness) | 150 s |
| exemple__Vitrail_verre_et_plomb | TruncatedIcosahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (baseScale, depth, height, radius, scale, thickness) ; lueur (emissive) ; texture (poli) | 190 s |
| sauvegarde__Corail | DualGeodesicIcosahedron3 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (depth, height, radius, scale) ; texture (grain, poli) ; vrilles (twist) | 361 s |
| sauvegarde__Forêt_en_automne | DualGeodesicIcosahedron10 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height, radius, scale) ; texture (grain, poli) | 1360 s |
| sauvegarde__Forêt_et_clairière | DualGeodesicIcosahedron10 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height, outset, radius, scale) ; texture (grain, poli) | 387 s |
| sauvegarde__Lune | DualGeodesicIcosahedron14 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height, radius, scale) ; texture (grain, poli) | 131 s |
| sauvegarde__Mini-planète_ville | DualGeodesicIcosahedron10 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height, outset, radius, scale) ; texture (grain, poli) ; vrilles (twist) | 1225 s |
| sauvegarde__Mini-planète_ville_de_nuit | DualGeodesicIcosahedron10 | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height, outset, radius, scale) ; lueur (emissive) ; texture (grain, poli) ; vrilles (twist) | 1140 s |
| sauvegarde__Métal_poli | TruncatedIcosahedron | rotation, teintes ; biseaux et arrondis (bevel, fillet, roundSize) ; croissance (baseScale, height, outset, scale) | 77 s |
| sauvegarde__Rascasse | ElongatedPentagonalPyramid | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (depth, height, outset, radius, scale, scaleX, scaleY) ; texture (clearcoat, grain, poli) | 90 s |
| sauvegarde__etoile_2_01_filaire_orange | SmallStellatedDodecahedron | rotation, teintes ; croissance (radius) | 73 s |
| sauvegarde__etoile_2_02_filaire_jaune | GreatStellatedDodecahedron | rotation, teintes ; croissance (radius) | 75 s |
| sauvegarde__etoile_2_03_stella_octangula | Octahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (height, radius) | 82 s |
| sauvegarde__etoile_2_04_oursin_primaire | GreatStellatedDodecahedron | rotation, teintes ; croissance (radius) | 79 s |
| sauvegarde__etoile_2_05_squelette_tricolore | GreatIcosahedron | rotation, teintes ; croissance (radius) | 82 s |
| sauvegarde__etoile_photo_01_rose_or | CubeOctahedronCompound1 | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height, scale) | 69 s |
| sauvegarde__etoile_photo_02_octagramme | GreatTruncatedCuboctahedron | rotation, teintes | 70 s |
| sauvegarde__etoile_photo_03_centre | GreatTruncatedIcosidodecahedron | rotation, teintes | 75 s |
| sauvegarde__etoile_photo_04_decagramme | TruncatedGreatDodecahedron | rotation, teintes | 69 s |
| sauvegarde__etoile_photo_05_menthe_or | DodecahedronIcosahedronCompound1 | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height, scale) | 78 s |
| sauvegarde__magie_de_noel_01 | Icosidodecahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (depth, height, midScale, radius, scale) ; vrilles (twist) | 134 s |
| sauvegarde__magie_de_noel_02 | TruncatedCuboctahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (depth, height, midScale, outset, radius, scale, thickness) ; vrilles (twist) | 212 s |
| sauvegarde__magie_de_noel_03 | Rhombicosidodecahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (depth, height, major, minor, outset, radius, scale) ; vrilles (altRoll) | 120 s |
| sauvegarde__magie_de_noel_04 | TruncatedDodecahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (arc, height, midScale, outset, radius, scale, thickness) ; vrilles (holeTwist, twist) | 148 s |
| sauvegarde__magie_de_noel_05 | SmallStellatedDodecahedron | rotation, teintes ; croissance (midScale, radius) | 106 s |
| sauvegarde__pastel_doux_01_small_stellated | SmallStellatedDodecahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height, scale) | 87 s |
| sauvegarde__pinkpoly | Dodecahedron | rotation, teintes ; biseaux et arrondis (roundSize) ; croissance (outset, scale, thickness) ; texture (figure, wood) | 141 s |
| sauvegarde__sitqr_01_cubitrunc_cubocta | CubitruncatedCuboctahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height, scale) | 100 s |
| sauvegarde__sitqr_02_great_trunc_cubocta | GreatTruncatedCuboctahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height, scale) | 102 s |
| sauvegarde__sitqr_03_great_trunc_icosidodeca | GreatTruncatedIcosidodecahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height, scale) | 147 s |
| sauvegarde__sitqr_04_icositrunc_dodecadodeca | IcositruncatedDodecadodecahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height, scale) | 117 s |
| sauvegarde__sitqr_05_trunc_dodecadodeca | TruncatedDodecadodecahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (height, scale) | 118 s |
| sauvegarde__verroterie | SmallDodecicosidodecahedron | rotation, teintes ; biseaux et arrondis (bevel, roundSize) ; croissance (depth, height, outset, radius, scale, thickness) ; vrilles (twist) | 133 s |

## Pas rendus

Aucun.
