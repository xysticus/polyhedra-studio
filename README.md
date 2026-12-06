# Polyhedra Studio

Studio web en JavaScript (`Three.js` + `manifold-3d` WASM) pour concevoir des constructions géométriques à partir des polyèdres de [David McCooey](https://dmccooey.com/polyhedra/), avec un mini-langage par type de face et export vers **Blender** (`.glb`, `.obj`) ou l'**impression 3D** (`.stl` étanche garanti par Manifold-3D).

## Fonctionnalités

- **Support McCooey (`.html` et `.txt`)** : parseur natif, normalisation du rayon et orientation sortante automatique.
- **Opérations par type de face** (`face(3)`, `face(4)`, `face(5)`, `face(*)`, `dual`) :
  - `inset(ratio)`
  - `extrude(height, scale, twist, steps)` / `twist(...)`
  - `hollow(ratio, depth, scale, twist)`
  - `frame(thickness, ratio, outset, scale, holeScale, holeTwist, innerColor)` (face épaisse percée par elle-même, éventuellement débordante avec `scale > 1`)
  - `pyramid(height)` / `stellate(height)`
  - `open()`
- **Décorations structurelles** : `edges { tube(...) }` et `vertices { sphere(...) }`.
- **Sauvegarde locale** : persistance des modèles et brouillon automatique dans `localStorage`.
- **Exports** : `.stl` (union booléenne étanche via `manifold-3d`), `.glb` et `.obj` (matériaux par type de face pour Blender).

## Démarrage

```bash
npm install
npm run dev
```

### Miroir local McCooey (optionnel)

Si tu possèdes un miroir local de `dmccooey.com/polyhedra/`, place-le dans `public/dmccooey/polyhedra/` puis lance :

```bash
node scripts/build-catalog.mjs
```
