#!/usr/bin/env bash
# Planches des presets « Plateau » : l'original en haut, le preset en bas.
# Usage : PYTHON=<python avec bpy> outils/plateaux.sh [série…]
set -euo pipefail
cd "$(dirname "$0")"
PYTHON=${PYTHON:-python3}
ORIGINAUX=${ORIGINAUX:-../../../../poly-ia-test/creation/etoile/render}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
declare -A scenes=(
  [metal_stars]=etoile [crossed_duals]=versi_quasi_regular_duals [frosted]=lesdepolis [stained_glass]=polyvitrail
  [crossed_plastic]=polyplastocinter [truncated_stars]=polytronques [catalan_glossy]=polycatalans [catalan_matte]=polycatalans_mat
  [catalan_facets]=polycatalans_facettes [catalan_relief]=polycatalans_relief [catalan_jewels]=polybijoux
)
series=("$@")
[ $# -gt 0 ] || series=("${!scenes[@]}")
node plateaux.mjs "$tmp"
for f in "${series[@]}"; do
  o=${scenes[$f]}
  MANIFESTE="$tmp/manifeste.json" "$PYTHON" scene.py "$f" "$ORIGINAUX/$o.blend" "$tmp" "$tmp/$f.png" 1600 128
  magick "$ORIGINAUX/${o}_ecran_rapide.jpg" -resize 1600x900 "$tmp/$f.png" -append -strip -quality 88 "../rendus/plateau_$f.jpg"
done
