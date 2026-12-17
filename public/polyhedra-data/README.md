# Base de polyèdres : guide pour l'assistant de code

Ce dossier contient 792 polyèdres en JSON : coordonnées, faces, classement, références et vignettes. Il est autonome : pas de
serveur, pas de base SQL, pas de dépendance. Ce guide dit comment le lire sans se tromper. Les nombres cités ont été mesurés
sur les fichiers le 2026-12-17.

## À respecter

- **Origine** : les coordonnées, les noms et le classement viennent du site [Visual Polyhedra](https://dmccooey.com/polyhedra/)
  de **David I. McCooey**, qui en a autorisé l'usage. Ce ne sont pas des données libres de droits.
- **Afficher le crédit** dans le logiciel, là où l'utilisateur peut le voir. Texte prêt à l'emploi : champ `attribution` de
  `catalog.json`.
- **Afficher les références** (`references`) avec le polyèdre ou dans une page de crédits : elles nomment les auteurs tiers.
- **Ne pas aspirer le site** pour compléter la base. S'il manque quelque chose, le demander à l'utilisateur.

## Contenu

```
polyhedra-data/
  catalog.json       0,3 Mo   le classement et la fiche de chaque polyèdre, sans géométrie
  geom/<id>.json     9,7 Mo   la géométrie : 792 fichiers, un par polyèdre
  thumbs/<id>.png    4,6 Mo   les vignettes : 792 images de 128 × 128 px
```

Usage prévu : charger `catalog.json` au démarrage, puis `geom/<id>.json` à la demande, et le garder en mémoire. Les fichiers sont
en lecture seule : mettre les données propres au logiciel ailleurs.

## `catalog.json`

```ts
interface Catalog {
  version: 2;
  attribution: string;
  categories: Category[];          // 43, dans l'ordre du site
  entries: Record<string, Entry>;  // 792, la clé est l'id
}

interface Category {
  id: string;                // "Platonic"
  title: string;             // "Platonic Solids"
  items: string[];           // ids, dans l'ordre d'affichage
  references?: Reference[];  // valent pour toute la catégorie (12 catégories)
}

interface Entry {
  id: string;                // "TruncatedIcosahedron"
  name: string;              // nom complet, en anglais, unique
  label: string;             // nom court à afficher, PAS unique
  category: string;          // le TITRE de la catégorie, pas son id
  vertexCount: number;
  faceCount: number;
  sides: number[];           // nombres de côtés présents, croissants : [5, 6]
  thumb: string;             // "./polyhedra-data/thumbs/<id>.png"
  convex?: true;             // présent pour les 507 convexes, ABSENT sinon
  variantOf?: string;        // id du polyèdre dont c'est une variante (148)
  references?: Reference[];  // (240 polyèdres)
}

interface Reference { text: string; url?: string }  // souvent sans url
```

- **Identifiant** : toujours utiliser `id`. Il est sensible à la casse et peut contenir des chiffres et `_` (`Regular_6_4_10`).
- **Une catégorie** se parcourt par `categories[].items`, et non en filtrant les fiches sur `category` : deux polyèdres
  (`RhombicPropelloOctahedron`, `RhombicPropelloIcosahedron`) sont dans deux catégories, et leur fiche ne nomme que la première.
- **`thumb`** suppose que le dossier s'appelle `polyhedra-data`. S'il est ailleurs, reconstruire le chemin depuis l'`id`.
- **Références d'un polyèdre** : les siennes, plus celles de ses catégories, sans les doublons.

## `geom/<id>.json`

```ts
interface Geometry {
  name: string;
  vertices: [number, number, number][];
  faces: number[][];         // indices dans vertices, à partir de 0
  references?: Reference[];  // les mêmes que dans la fiche
}
```

Exemple, `geom/Cube.json` abrégé :

```json
{"name":"Cube","vertices":[[0.5773503,0.5773503,0.5773503],"…"],"faces":[[0,1,5,4],[0,4,6,2],"…"]}
```

Vrai pour les 792 fichiers :

- **Taille** : le sommet le plus éloigné de l'origine est à une distance de 1. C'est le rayon qui est normalisé, pas la longueur
  d'arête : deux polyèdres à la même échelle n'ont pas les mêmes arêtes. Multiplier par un facteur pour obtenir des millimètres.
- **Centre** : la moyenne des sommets est à l'origine. Ce n'est pas toujours le centre de masse du volume.
- **Précision** : coordonnées arrondies à 7 décimales. Comparer avec une tolérance (1e-5), jamais avec `===`.
- **Faces** : des polygones de 3 côtés ou plus, **non triangulés**. Le premier sommet n'est pas répété à la fin.
- **Arêtes** : elles ne sont pas stockées, il faut les déduire des faces. Chacune appartient à exactement deux faces.
- **Grands modèles** : 33 polyèdres ont plus de 1000 faces, le maximum étant de 13 520.

## Pièges

| Cas | Combien | Conséquence |
|---|---|---|
| Faces concaves | 132 polyèdres | Pas de triangulation en éventail : utiliser *ear clipping* (earcut) dans le plan de la face |
| Faces dont le contour se croise (pentagrammes…) | 62 polyèdres | Earcut ne suffit pas : il faut une triangulation qui gère les croisements |
| Orientation des faces non cohérente | 42 polyèdres, qui se croisent ou n'ont pas d'intérieur | Afficher les deux côtés des faces ; pas de volume ni d'impression 3D directe |
| Plusieurs morceaux séparés | 4, dont `BorromeanRings` et `StellaOctangula1` | Ne pas supposer que tout est relié |
| Sommets au même endroit | 3, dont `GreatHexagonalHexecontahedron` | Ne pas fusionner les sommets par position |
| Face non plane | `Rhombicosacron` | Écart au plan d'environ 0,06 |

Un polyèdre peut cumuler plusieurs cas. **Le plus simple est de commencer par les 507 polyèdres où `convex` vaut `true`** : leurs
faces sont planes et convexes, dans le sens inverse des aiguilles d'une montre vues de l'extérieur (repère direct), et la
triangulation en éventail suffit.

Un polyèdre non convexe n'est pas forcément un cas difficile : beaucoup de tores ont des faces simples et bien orientées. Sur un
tore, les faces autour du trou regardent vers le centre : ne pas les retourner en testant « la normale s'éloigne de l'origine ».

## Ce que la base ne contient pas

Arêtes, normales, triangles, volumes, angles, groupes de symétrie, formules exactes et lien vers le dual : tout cela est à
calculer, ou absent. Le dual figure souvent dans la base comme polyèdre à part, mais rien ne relie les deux. Les noms sont en
anglais seulement.

Quatre pages du site ont été volontairement laissées de côté (`Simplest`, `SymmetricCanonicals`, `SymmetricSelfDuals`,
`ImproperSelfDuals`) : leurs polyèdres perdent leur sens sans les explications du site.

## Code de départ

JavaScript (module ES, navigateur) :

```js
const BASE = './polyhedra-data/';

async function readJSON(path) {
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

export const loadCatalog = () => readJSON('catalog.json');

const cache = new Map();
export function loadPolyhedron(id) {
  if (!cache.has(id)) {
    const loading = readJSON(`geom/${id}.json`);
    loading.catch(() => cache.delete(id)); // un échec ne reste pas en mémoire
    cache.set(id, loading);
  }
  return cache.get(id);
}

/** Les arêtes, [i, j] avec i < j, chacune une seule fois. */
export function edgesOf(faces) {
  const edges = new Map();
  for (const f of faces) f.forEach((a, i) => {
    const b = f[(i + 1) % f.length];
    const edge = a < b ? [a, b] : [b, a];
    edges.set(edge.join('_'), edge);
  });
  return [...edges.values()];
}

/** Normale unitaire (méthode de Newell), vers l'extérieur pour un polyèdre convexe. */
export function normalOf(vertices, face) {
  const n = [0, 0, 0];
  face.forEach((vi, i) => {
    const [a, b] = [vertices[vi], vertices[face[(i + 1) % face.length]]];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  });
  const length = Math.hypot(...n) || 1;
  return n.map((x) => x / length);
}

/** Triangles d'une face CONVEXE. */
export const fan = (face) => face.slice(1, -1).map((b, i) => [face[0], b, face[i + 2]]);
```

Python :

```python
import json
from pathlib import Path

BASE = Path("polyhedra-data")

def read_json(path):
    return json.loads((BASE / path).read_text(encoding="utf-8"))

catalog = read_json("catalog.json")
convex_ids = [i for i, e in catalog["entries"].items() if e.get("convex")]
cube = read_json("geom/Cube.json")
```

## Contrôle après la copie

- 43 catégories, 792 fiches, 792 fichiers dans `geom/` et dans `thumbs/` ;
- `Cube` : 8 sommets, 6 faces, 12 arêtes ;
- `TruncatedIcosahedron` : 60 sommets, 32 faces, 90 arêtes, `sides` = `[5, 6]` ;
- 507 fiches avec `convex: true`.

## D'où viennent ces fichiers

Ils sont produits par `scripts/build-catalog.mjs` du projet
[Polyhedra Studio](https://github.com/xysticus/polyhedra-studio), à partir d'une copie locale des pages du site, qui n'est pas
publiée. Pour une correction, la faire dans ce projet puis recopier le dossier. Du code y est réutilisable :
`src/mccooey.js` (lecture, et import des fichiers `.txt` et `.html` du site), `src/triangulate.js` (faces concaves ou croisées)
et `src/faceOrientation.js` (orientation des faces).
