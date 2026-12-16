"""
The images of a place: what one sees (through AgX, in 8 bits) and what lights the model (a small HDR). Those of
public/backgrounds/ are made once (convert_places.py); those of Poly Haven when a render asks for them, and kept in the
cache folder of the user. The studio does the same in src/polyhaven.js.
"""
import math
import os
import re
import urllib.error
import urllib.request

import bpy
import numpy as np

PLACES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "backgrounds")
FIRST_VIEW = 0.1374  # where the first view of the studio looks behind the model, as a share of the width
USUAL_LIGHT = (0.7, 1.7)
CORRECTION = 0.6


def write_hdr(path, rgb):
    """Blender clips what it saves as .hdr: the sun would be lost."""
    top = np.maximum(rgb.max(axis=2), 1e-30)
    e = np.ceil(np.log2(top) + 1e-6)
    out = np.empty((*top.shape, 4), np.uint8)
    out[:, :, :3] = np.clip(rgb * np.exp2(8 - e)[:, :, None], 0, 255)
    out[:, :, 3] = e + 128
    with open(path, "wb") as f:
        f.write(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n" % top.shape)
        f.write(out[::-1].tobytes())


def usual_gain(small):
    """How much brighter to make a panorama (rows from the bottom), from the light it gives a level surface."""
    h = small.shape[0]
    elevation = ((np.arange(h) + 0.5) / h - 0.5) * math.pi
    weight = np.maximum(np.sin(elevation), 0.0) * np.cos(elevation) * (math.pi / h) ** 2 / math.pi
    light = float(((small[:, :, :3] @ np.array((0.2126, 0.7152, 0.0722))) * weight[:, None]).sum())
    return (min(USUAL_LIGHT[1], max(USUAL_LIGHT[0], light)) / max(light, 1e-3)) ** CORRECTION


def convert(source, target, gain=None, middle=0.5):
    """Writes target.webp and target.hdr from a panorama: `gain`, how much brighter (None: the usual light), and
    `middle`, what goes behind the model in the first view, as a share of the width."""
    im = bpy.data.images.load(source)
    px = np.empty(len(im.pixels), np.float32)
    im.pixels.foreach_get(px)
    w, h = im.size
    px = np.roll(px.reshape(h, w, 4), -8 * round((middle - FIRST_VIEW) * w / 8), axis=1)
    k = w // 512
    small = px.reshape(h // k, k, 512, k, 4).mean(axis=(1, 3))
    if gain is None:
        gain = usual_gain(small)
    px[:, :, :3] *= gain
    im.pixels.foreach_set(px.ravel())
    im.update()
    scene = bpy.data.scenes.new("PlaceImages")
    scene.view_settings.view_transform = "AgX"
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 80
    im.save_render(target + ".webp", scene=scene)
    bpy.data.scenes.remove(scene)
    bpy.data.images.remove(im)
    write_hdr(target + ".hdr", small[:, :, :3] * gain)


def place_files(place):
    """The path, without extension, of the images of a place: a name of public/backgrounds/, or an address."""
    address = re.fullmatch(r"https://polyhaven\.com/a/([\w-]+)", place)
    if not address:
        files = os.path.join(PLACES_DIR, place)
        if not re.fullmatch(r"\w+", place) or not os.path.exists(files + ".webp"):
            raise SystemExit("Place not found: %s" % place)
        return os.path.abspath(files)
    asset = address.group(1)
    cache = os.path.join(os.environ.get("XDG_CACHE_HOME") or os.path.join(os.path.expanduser("~"), ".cache"), "polyhedra-studio", "places")
    files = os.path.join(cache, asset)
    if os.path.exists(files + ".webp") and os.path.exists(files + ".hdr"):
        return files
    os.makedirs(cache, exist_ok=True)
    url = "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/%s_4k.hdr" % asset
    # under other names until they are whole: a render stopped here leaves nothing that looks finished
    part = os.path.join(cache, "%s.%d" % (asset, os.getpid()))
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "polyhedra-studio"})
        with urllib.request.urlopen(request, timeout=60) as answer, open(part + ".src.hdr", "wb") as f:
            f.write(answer.read())
        convert(part + ".src.hdr", part)
        for ext in (".hdr", ".webp"):
            os.replace(part + ext, files + ext)
    except (urllib.error.URLError, OSError) as err:
        raise SystemExit("Place not found: %s (%s)" % (place, err)) from err
    finally:
        for ext in (".src.hdr", ".hdr", ".webp"):
            if os.path.exists(part + ext):
                os.remove(part + ext)
    return files
