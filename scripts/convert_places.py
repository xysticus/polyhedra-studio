#!/usr/bin/env python3
"""
Makes the files of public/backgrounds/ from the 4K HDRs of Poly Haven (src/backgrounds.js says what each file is for):
  blender -b --factory-startup -P scripts/convert_places.py -- <folder of the *_4k.hdr> public/backgrounds
"""
import sys

import bpy
import numpy as np


def write_hdr(path, rgb):
    """Blender clips what it saves as .hdr: the sun would be lost."""
    top = np.maximum(rgb.max(axis=2), 1e-30)
    e = np.ceil(np.log2(top) + 1e-6)
    out = np.empty((*top.shape, 4), np.uint8)
    out[:, :, :3] = np.clip(rgb * np.exp2(8 - e)[:, :, None], 0, 255)
    out[:, :, 3] = e + 128
    with open(path, 'wb') as f:
        f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n' % top.shape)
        f.write(out[::-1].tobytes())


src, out = sys.argv[sys.argv.index('--') + 1:][:2]
s = bpy.context.scene
s.view_settings.view_transform = 'AgX'
# name, image, how much brighter, and where its middle goes, as a share of its width
for item in ('meadow:meadow_2:1:.30', 'chapel:small_cathedral:1:.373', 'cave:small_cave:2:.36', 'greenhouse:abandoned_greenhouse:1:.5', 'snow:snowy_forest_path_01:0.8:.385'):
    name, asset, gain, middle = item.split(':')
    im = bpy.data.images.load(f'{src}/{asset}_4k.hdr')
    px = np.empty(len(im.pixels), np.float32)
    im.pixels.foreach_get(px)
    w, h = im.size
    px = px.reshape(h, w, 4)
    px[:, :, :3] *= float(gain)
    # the part of the panorama that the first view of the studio shows behind the model
    px = np.roll(px, -8 * round((float(middle) - .1374) * w / 8), axis=1)
    im.pixels.foreach_set(px.ravel())
    im.update()
    s.render.image_settings.file_format = 'WEBP'
    s.render.image_settings.quality = 80
    im.save_render(f'{out}/{name}.webp', scene=s)
    k = w // 512
    small = px.reshape(h // k, k, 512, k, 4).mean(axis=(1, 3))
    write_hdr(f'{out}/{name}.hdr', small[:, :, :3])
