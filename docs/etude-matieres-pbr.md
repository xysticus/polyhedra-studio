# Étude — Matières PBR & Finitions (Three.js, GLB & Blender Cycles)

## 1. Constat & besoin

Aujourd'hui, Polyhedra Studio gère finement les **couleurs** (`color(#hex)`, palettes `PALETTE::*`, `pick(...)`), mais **pas encore les matières physiques** :
- Le parser accepte déjà `material(nom)`, mais ce n'est qu'un nom de groupe sans propriétés optiques.
- Dans `src/viewer.js`, `roughness` (`0.38`) et `metalness` (`0.12`) sont codés en dur pour toutes les faces.
- Or sur un même polyèdre (ex. le **Géodésique pastel & or**), on veut immédiatement pouvoir combiner :
  - des hexagones en **plastique mat** (`color(pick(pastel))` + `material(matte)`),
  - des pentagones en **métal doré brillant** (`color(pick(or))` + `material(metal)`),
  - un socle en **bois / ardoise mat** (`SOCLE::material = matte`),
  - ou des gravures en **verre / céramique / néon**.

**Principe fondamental — Séparer Couleur et Matière :**
Une matière définit la **finition physique** (`metalness`, `roughness`, `clearcoat`, `transmission`, `ior`, `emissive`), tandis que la couleur courante (`color(#hex)` ou `pick(palette)`) fournit la `Base Color`. Ainsi, une seule matière `matte` s'applique aux 5 nuances pastel sans dupliquer de définitions.

---

## 2. Syntaxe proposée dans le langage Hedra (`.hedra`)

### Niveau 1 — Presets intégrés (zéro configuration)
```hedra
POLYHEDRA::base = DualGeodesicIcosahedron3
POLYHEDRA::seed = 42
PALETTE::pastel = #fbcfe8, #ddd6fe, #bae6fd, #a7f3d0, #fef08a
PALETTE::or = #fbbf24, #f59e0b, #d97706, #fde68a

face(6) {
  material(matte)
  color(pick(pastel))
}

face(*) {
  material(metal)
  color(pick(or))
}
```

#### Catalogue de presets PBR intégrés

| Identifiant | Rendu visuel | `metalness` | `roughness` | `clearcoat` | `transmission` | `ior` | `emissive` |
|---|---|---:|---:|---:|---:|---:|---:|
| `default` | Finition studio actuelle | 0.12 | 0.38 | 0 | 0 | 1.5 | 0 |
| `matte` / `plastic` | Plastique mat / craie | 0.00 | 0.84 | 0 | 0 | 1.46 | 0 |
| `satin` | Plastique satiné doux | 0.05 | 0.44 | 0.15 | 0 | 1.48 | 0 |
| `ceramic` / `glossy` | Céramique / laque brillante | 0.00 | 0.12 | 1.0 | 0 | 1.52 | 0 |
| `metal` / `chrome` | Métal poli miroir (or, chrome, cuivre) | 0.96 | 0.12 | 0 | 0 | 1.5 | 0 |
| `brushed` | Métal brossé satiné | 0.90 | 0.32 | 0 | 0 | 1.5 | 0 |
| `glass` | Verre / cristal transparent | 0.00 | 0.05 | 0.2 | 0.92 | 1.52 | 0 |
| `frosted` | Verre dépoli translucide | 0.00 | 0.32 | 0 | 0.80 | 1.48 | 0 |
| `emissive` / `neon` | Auto-éclairant (lumineux en Cycles) | 0.00 | 0.35 | 0 | 0 | 1.5 | 2.5 |

### Niveau 2 — Matières nommées personnalisées (même esprit que `PALETTE::*`)
```hedra
MATERIAL::or_satine = metalness: 0.94, roughness: 0.22, clearcoat: 0.25
MATERIAL::verre_lagon = transmission: 0.88, roughness: 0.08, ior: 1.52

face(5) {
  material(or_satine)
  color(#fbbf24)
}
```

### Niveau 3 — Surcharges PBR inline & hasard continu par élément
Toute opération `material(...)` (sur `face`, `edges` ou `vertices`) accepte en plus des paramètres PBR nommés (`metalness`, `roughness`, `clearcoat`, `clearcoatRoughness`, `transmission`, `ior`, `emissive`), en valeur fixe **ou** aléatoire (`rand(min, max)`, `jitter(base, delta)`) évaluée par élément :
```hedra
POLYHEDRA::base = Dodecahedron
POLYHEDRA::seed = 77

face(5) {
  color(#fbbf24)
  material(emissive, emissive: rand(0.4, 3.5), roughness: 0.2)
}
```
Chaque panneau de la lanterne reçoit ainsi sa propre intensité lumineuse (quantifiée à 2 décimales pour dédupliquer proprement les matériaux dans Three.js et dans l'export `.glb` / Blender). Les surcharges s'empilent aussi au-dessus d'une matière personnalisée `MATERIAL::*` (ex. `material(or_satine, roughness: jitter(0.25, 0.1))`).

### Extension naturelle aux autres éléments
- Paramètre optionnel `material: metal` directement sur une opération (`engrave(..., material: metal)`, `tube(..., material: brushed)`, `sphere(..., material: glass)`).
- Directive `SOCLE::material = matte` (ou `ceramic`, `metal`…) pour le socle.
- Compatibilité immédiate avec le hasard à graine : `material(pick(matte, metal))` !

---

## 3. Pipeline de rendu : Three.js ↔ GLB ↔ Blender Cycles

### A. Aperçu fidèle dans Three.js (`src/viewer.js`)
Un matériau très métallique (`metalness: 0.96`) ou vitreux (`transmission: 0.92`) paraît **noir** dans Three.js sans carte d'environnement (IBL).
- **Solution légère et zéro asset externe** : utiliser `RoomEnvironment` + `PMREMGenerator` (déjà inclus dans `three/examples/jsm/environments/RoomEnvironment.js` !).
- En 4 lignes (`scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture`), l'or brillant reflète immédiatement la lumière studio, le plastique mat reste doux, et le verre réfracte proprement dans le navigateur.
- Utilisation de `THREE.MeshPhysicalMaterial` (qui étend `MeshStandardMaterial` avec `clearcoat`, `transmission`, `ior`, `thickness`).
- **Batching dans `viewer.js`** : la clé de regroupement des triangles (`byMat`) inclut déjà `t.material` et `t.color` → chaque couple `(matière, couleur)` obtient automatiquement son propre `MeshPhysicalMaterial` !

### B. Export glTF 2.0 (`.glb`) (`src/exporters.js` & `bin/hedra.js`)
- `THREE.GLTFExporter` exporte **nativement** les propriétés de `MeshPhysicalMaterial` via les extensions officielles glTF 2.0 :
  - `metallicFactor`, `roughnessFactor` (core glTF 2.0),
  - `KHR_materials_clearcoat`, `KHR_materials_transmission`, `KHR_materials_ior`, `KHR_materials_emissive_strength`.
- **Blender 5.2** importe toutes ces extensions directement sur le nœud **Principled BSDF**, sans aucun script supplémentaire !

### C. Enrichissement Cycles dans `scripts/export_blend.py`
- Les propriétés PBR importées du `.glb` sont préservées telles quelles sur le `Principled BSDF`.
- Pour sublimer les métaux brillants (`metal`) et le verre (`glass`) dans Cycles, ajouter une légère lumière de contour (**Rim Light** douce ou un fond dégradé studio dans le World) pour créer de beaux reflets spéculaires sur les arêtes et les faces dorées.
- *(Phase 3 optionnelle)* : reconnaître des noms de matières procédurales Blender dédiées (`wood`, `marble`, `hammered`) pour injecter des graphes de nœuds Cycles (`Noise Texture` → `Bump` / `ColorRamp`) tout en gardant un aperçu PBR propre dans Three.js.

### D. Impact sur l'export STL
- Aucun impact : le STL reste purement géométrique (Manifold-3D), et `computeGeometrySignature` ignore `material` (changer une matière ne ré-invalide pas une pose `Posé` / `Suspendu`).

---

## 4. Interface utilisateur (Concepteur visuel)

1. **Section repliable `✨ Matières`** (à gauche, sous `🎨 Palettes`) :
   - Crée et édite des matières nommées `MATERIAL::<nom>` (à partir d'un nom libre ou de presets de départ : *Or satiné*, *Cuivre brossé*, *Verre lagon*, *Céramique laquée*, *Lanterne douce*) avec les 7 sliders PBR (`metalness`, `roughness`, `clearcoat`, `clearcoatRoughness`, `transmission`, `ior`, `emissive`) éditables au clavier.
   - Les matières créées apparaissent automatiquement dans un groupe `✨ Personnalisées` dans tous les menus déroulants (`material`, `innerMaterial`, `sideMaterial`).
2. **Opération `material(...)`** dans le menu `+ Ajouter opération…` (faces, arêtes, sommets) :
   - Sélecteur déroulant listant les presets + les matières personnalisées `MATERIAL::*`, avec bouton `🎲` pour basculer en `pick(...)`.
   - Sous-panneau repliable `🎛 Réglages PBR (surcharge / hasard)` avec les 7 sliders PBR optionnels (pré-remplis depuis la matière de base sélectionnée) et leur bouton `🎲` pour `rand(...)` / `jitter(...)` par élément.

---

## 5. État d'avancement

| Phase | Contenu | État |
|---|---|---|
| **Phase 1** | `src/materials.js` (9 presets PBR) + `RoomEnvironment` dans `viewer.js` + `MeshPhysicalMaterial` dans `viewer.js`, `exporters.js`, `bin/hedra.js` + `SOCLE::material` + sélecteur UI `material(...)` + tests | ✅ Implémenté |
| **Phase 2** | Directives `MATERIAL::<nom> = ...`, surcharges PBR inline `material(base, emissive: rand(...))`, sérialisation lossless, section UI `✨ Matières`, sous-panneau `🎛 Réglages PBR`, support `pick(...)`/`rand(...)`/`jitter(...)` sur matières, tests (`tests/12-materials-pbr.test.js`) | ✅ Implémenté |
| **Phase 3** | Shaders procéduraux Cycles (`wood`, `marble`, `hammered`) dans `scripts/export_blend.py` | ⏳ Optionnel |
