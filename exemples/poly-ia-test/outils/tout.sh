#!/usr/bin/env bash
# Régénère tout : .hedra, compilation, rendus dans les scènes de poly-ia-test, planches.
# Usage : PYTHON=<python avec bpy> outils/tout.sh [famille…]
set -euo pipefail
cd "$(dirname "$0")"
PYTHON=${PYTHON:-python3}
ORIGINAUX=${ORIGINAUX:-../../../../poly-ia-test/render}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
familles=("$@")
[ $# -gt 0 ] || familles=(snub_cube archimede_catalan polystyrene meccano fleurs hiver vannerie tenons_technic)
node generer.mjs "${familles[@]}"
node compiler.mjs "$tmp" "${familles[@]}"
for f in "${familles[@]}"; do
  case $f in snub_cube) o=LsnubCube;; fleurs) o=fleurs_colorees;; *) o=$f;; esac
  "$PYTHON" scene.py "$f" "$ORIGINAUX/$o.blend" "$tmp" "$tmp/$f.png" 1600 128
  magick "$ORIGINAUX/${o}_ecran_rapide.jpg" -resize 1600x900 "$tmp/$f.png" -append -strip -quality 88 "../rendus/$f.jpg"
done
