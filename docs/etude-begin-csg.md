# Étude : Règle `begin(...)` — Réinitialisation de branche et opérations CSG par face

> **Fait (décembre 2026).** `begin()` et `begin(subtract)` existent dans Hedra : voir la [référence](../public/hedra-reference.html#begin).
> Cette étude est gardée pour mémoire. Le résultat s'en écarte sur trois points :
>
> - **Portée (§ 4.1)** : on ne retranche qu'aux formes de la même face, ou au corps du polyèdre si elles y sont soudées ; à tout le modèle
>   avec `from: all`. `begin` vaut aussi pour les arêtes et les sommets.
> - **Aperçu (§ 4.2)** : l'écran montre le vrai trou, calculé par Manifold. Le volume fantôme ne sert que dans la fenêtre de réglage.
> - **Exemple (§ 2)** : `extrude(-0.30)` y creuse sous la face de base, donc sans percer ce qui est au-dessus. Pour traverser,
>   `extrude(outset: -0.1, height: 0.5)`.

## 1. Objectif

Dans une règle `face(N) { ... }`, les opérations s'enchaînent séquentiellement sur une même face active (`currentRing`) : chaque opération transforme l'anneau ou ferme la chaîne en un solide. Il est actuellement impossible de construire **plusieurs éléments géométriques indépendants** à partir de la même face de base (par exemple : une pyramide extrudée **plus** un évidement ou un second volume centré sur la face d'origine), puis de les unir ou de les soustraire entre eux.

La règle `begin(...)` permet de **démarrer une nouvelle branche** à partir de la face de base (`origFace`) et d'indiquer comment le solide produit par cette branche doit être combiné (union ou soustraction CSG) avec le reste du modèle.

---

## 2. Syntaxe Hedra

| Forme | Alias / Variante | Signification |
| --- | --- | --- |
| `begin()` | `begin(mode: union)` / `begin(union)` | Clôture la branche en cours, repart de la face d'origine (`origFace`) et unit le résultat au modèle. |
| `begin(subtract)` | `begin(mode: subtract)` / `begin(carve)` | Clôture la branche en cours, repart de la face d'origine (`origFace`) et **soustrait** (CSG) les solides produits dans cette branche. |

### Paramètres

- `mode` (positionnel ou nommé, défaut : `union`) :
  - `union` : les solides générés par la branche sont ajoutés (union booléenne / maillage normal).
  - `subtract` (alias `carve`) : les solides générés par la branche sont marqués `booleanOp: 'subtract'` pour être retranchés lors de l'assemblage Manifold / export STL.
- `hidden: 1` : supporté pour la sérialisation standard (permet de désactiver une branche entière sans la supprimer, si nécessaire, ou de la masquer dans l'éditeur visuel).

### Exemple

```hedra
face(3) {
  color(#d4af37)
  material(or_jaune)
  extrude(0.25)
  chamfer(0.05)

  begin(subtract)
  inset(0.25)
  extrude(-0.30)
}
```

Dans cet exemple :
1. La première branche extrude les triangles et les chanfreine pour former un solide fermé positif.
2. `begin(subtract)` clôt la première branche, repart de la face triangulaire d'origine (`origFace`), réduit l'anneau de 25 % (`inset(0.25)`), puis extrude vers l'intérieur (`extrude(-0.30)`).
3. Le prisme négatif ainsi créé est soustrait du solide principal.

---

## 3. Sémantique d'exécution (`src/polyEngine.js`)

Dans la boucle d'exécution des règles de faces (`face(N)` / `face(*)`), les opérations sont désormais découpées en **branches** séparées par `begin(...)` :

### 3.1 Finalisation de la branche précédente

Avant de basculer sur la nouvelle branche déclenchée par `begin(...)` :
1. Si la branche précédente possède un anneau actif non fermé (`!closed` et `!explicitlyOpened`) :
   - Si des opérations de surface ont été effectuées (`hasSurfaceOp`) et que la coque globale reste ouverte (`shellWillBeOpen`), on ferme automatiquement la chaîne en un solide fermé dans `solids` (avec le `booleanOp` de la branche qui se termine) afin qu'elle constitue un volume complet.
   - Sinon, le capuchon est fermé selon les règles habituelles.
2. L'état géométrique de la face active est réinitialisé.

### 3.2 Réinitialisation à la rencontre de `begin(mode)`

- `currentRing = [...origFace]` (retour exact aux sommets et à l'orientation de la face de base).
- `closed = false`
- `explicitlyOpened = false`
- `hasSurfaceOp = false`
- `hasDetachedSolid = false`
- `currentColor` et `currentMat` sont **conservés** (héritage de la couleur et du matériau en cours, modifiable ensuite dans la branche).
- `branchBoolOp = (mode === 'subtract' || mode === 'carve') ? 'subtract' : 'union'`.

### 3.3 Propagation de `branchBoolOp`

Tous les solides générés à l'intérieur de la branche (`frame`, `corners`, `extrude` / `pyramid` détachés ou promotion automatique de fin de branche) reçoivent `solid.booleanOp = 'subtract'` lorsque `branchBoolOp === 'subtract'`.

---

## 4. Rendu & Export (`src/viewer.js`, `src/manifoldBuilder.js`)

### 4.1 Manifold-3D (`src/manifoldBuilder.js`)

Le pipeline Manifold-3D (`⬇ STL` et le témoin d'imprimabilité / étanchéité) prend déjà en charge `solid.booleanOp === 'subtract'` via `subtractParts` et `Manifold.difference(combined, cutter)`.

- Les solides issus d'une branche `begin(union)` rejoignent `positiveParts`.
- Les solides issus d'une branche `begin(subtract)` rejoignent `subtractParts` et sont retranchés du volume positif combiné.
- L'analyse de connexité et d'étanchéité s'applique sur le résultat final après différence booléenne.

### 4.2 Aperçu Three.js & Export GLB (`src/viewer.js`)

- Branche `union` : rendu normal des maillages et matériaux PBR.
- Branche `subtract` : rendu sous forme de **volume fantôme translucide / filaire** dans la vue temps réel (cohérent avec l'affichage actuel d'`engrave(mode: carve)`), indiquant visuellement la zone qui sera évidée lors de la génération Manifold / STL.

---

## 5. Éditeur visuel (`src/visualEditor.js` & `computeFaceOpFlow`)

### 5.1 Schéma dans `FACE_OP_SCHEMAS`

Ajout de l'opération `begin` dans `FACE_OP_SCHEMAS` avec un sélecteur de mode :
- `mode` : `Union` (`union`) | `Soustraction` (`subtract`)

### 5.2 Suivi de pile dans `computeFaceOpFlow(ops)`

- `begin(union)` : réinitialise l'état de fermeture (`closed = false`, `explicitlyOpened = false`, `branchBoolOp = 'union'`) et affiche le badge **`↺ Base`**.
- `begin(subtract)` : réinitialise l'état de fermeture (`closed = false`, `explicitlyOpened = false`, `branchBoolOp = 'subtract'`) et affiche le badge **`↺ Base (−)`**.
- Les opérations suivantes dans une branche en soustraction qui produisent ou ferment un solide affichent le badge **`◆ Soustrait`** (au lieu de `◆ Solide`), permettant de lire immédiatement dans la pile quelles branches ajoutent ou retirent de la matière.
