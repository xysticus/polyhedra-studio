#!/usr/bin/env python3
"""
Makes the files of public/backgrounds/ from the 4K HDRs of Poly Haven (src/backgrounds.js says what each file is for):
  blender -b --factory-startup -P scripts/convert_places.py -- <folder of the *_4k.hdr> public/backgrounds
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from places import convert  # noqa: E402

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
# name, image, how much brighter, and where its middle goes, as a share of its width
for item in ('meadow:meadow_2:1:.30', 'chapel:small_cathedral:1:.373', 'cave:small_cave:2:.36', 'greenhouse:abandoned_greenhouse:1:.5', 'snow:snowy_forest_path_01:0.8:.385'):
    name, asset, gain, middle = item.split(':')
    convert(f'{src}/{asset}_4k.hdr', f'{out}/{name}', float(gain), float(middle))
