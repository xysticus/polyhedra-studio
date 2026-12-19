#!/usr/bin/env python3
"""
Polyhedra Studio — Blender (.blend) scene generator & GPU renderer (AMD HIP, Intel oneAPI).
Works both via `python scripts/export_blend.py ...` (e.g. conda cad-env with bpy)
and via `blender --background --python scripts/export_blend.py -- ...`.
"""

import argparse
import json
import math
import os
import struct
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from places import place_files  # noqa: E402

# Background of the studio's 3D view, by theme (src/viewer.js). The render is made on a transparent film and then laid on
# this exact colour: the AgX view transform would grey any colour given to the world, the light theme most of all.
STUDIO_BACKGROUND = {"dark": "0f172a", "light": "e6edf6"}


def parse_cli_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = argv[1:]

    p = argparse.ArgumentParser(description="Build a .blend scene from a Hedra GLB export")
    p.add_argument("--glb", required=True, help="Input GLB path")
    p.add_argument("--out", default=None, help="Output .blend path")
    p.add_argument("--render", default=None, help="Optional PNG render output path")
    p.add_argument("--meta", default=None, help="Optional JSON metadata (camera, diameterMM, theme)")
    p.add_argument(
        "--frames",
        default=None,
        help="Animation: JSON list of {glb, t, turn, camera, lights, background}, one per image (turn: degrees about the vertical; camera, lights and background, only when they change: as in --meta); the scene is set up on --glb, the first one",
    )
    p.add_argument("--frames-dir", default=None, help="Animation: folder for the images, frame_0000.png...")
    p.add_argument("--samples", type=int, default=32, help="Cycles render samples")
    p.add_argument("--width", type=int, default=1024, help="Render width in px")
    p.add_argument("--height", type=int, default=1024, help="Render height in px")
    p.add_argument("--engine", default="cycles", choices=["cycles", "eevee"], help="Render engine")
    p.add_argument("--device", default="auto", choices=["auto", "hip", "oneapi", "cpu"], help="Cycles compute device")
    p.add_argument("--theme", default=None, choices=["dark", "light"], help="World background theme")
    p.add_argument(
        "--lighting",
        default="studio",
        choices=["studio", "night"],
        help="studio, or night: lamps, soft boxes and sky turned down, so that what the model emits lights it",
    )
    return p.parse_args(argv)


def three_to_blender(v):
    """Convert Three.js Y-up (x, y, z) to Blender Z-up (x, -z, y)."""
    return Vector((float(v[0]), -float(v[2]), float(v[1])))


def hex_to_linear_rgb(hex_str, fallback=(1.0, 1.0, 1.0)):
    if not hex_str or not isinstance(hex_str, str):
        return fallback
    h = hex_str.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        return fallback
    try:
        srgb = [int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
        return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)
    except ValueError:
        return fallback


def paint_background(path, hex_color):
    """Lays the transparent render saved at path on an opaque colour, in display (sRGB) values, as a browser would."""
    img = bpy.data.images.load(path)
    px = np.empty(len(img.pixels), dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    bg = np.array([int(hex_color[i : i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)
    alpha = px[:, 3:4]
    px[:, :3] = px[:, :3] * alpha + bg * (1.0 - alpha)
    px[:, 3] = 1.0
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


# The image of a place went through AgX, the view transform of this render. These turn it back into light: the three
# matrices that AgX applies (after three.js and Filament; Rec. 709 to its working space, and its way out), the range of
# its logarithm, and the inverse of its curve at 33 even steps, measured on a grey ramp in Blender 5.2.
TO_REC2020 = Matrix(((0.6274, 0.3293, 0.0433), (0.0691, 0.9195, 0.0113), (0.0164, 0.0880, 0.8956)))
AGX_INSET = Matrix(
    (
        (0.856627153315983, 0.0951212405381588, 0.0482516061458583),
        (0.137318972929847, 0.761241990602591, 0.101439036467562),
        (0.11189821299995, 0.0767994186031903, 0.811302368396859),
    )
)
AGX_OUTSET = Matrix(
    (
        (1.1271005818144368, -0.11060664309660323, -0.016493938717834573),
        (-0.1413297634984383, 1.157823702216272, -0.016493938717834257),
        (-0.14132976349843826, -0.11060664309660294, 1.2519364065950405),
    )
)
AGX_LOG2 = (-12.47393, 4.026069)
AGX_INVERSE_CURVE = [
    0.0147, 0.1857, 0.2803, 0.3432, 0.3894, 0.4259, 0.4557, 0.4808, 0.5025, 0.5219, 0.5396, 0.5552, 0.5703, 0.5839,
    0.5974, 0.6102, 0.6230, 0.6363, 0.6496, 0.6638, 0.6782, 0.6939, 0.7101, 0.7274, 0.7463, 0.7666, 0.7886, 0.8131,
    0.8406, 0.8719, 0.9079, 0.9497, 1.0,
]  # fmt: skip


def stage_of_glb(path):
    """The place and the lamps that the studio wrote in a GLB that it exported, or {}."""
    with open(path, "rb") as f:
        f.read(12)
        length = struct.unpack("<I4x", f.read(8))[0]
        gltf = json.loads(f.read(length))
    scenes = gltf.get("scenes") or [{}]
    return (scenes[0].get("extras") or {}).get("hedraStage") or {}


def blurred_panorama(px, blur):
    """A panorama (rows from the bottom, values from 0 to 1) out of focus, as scene.backgroundBlurriness of three.js."""
    h, w = px.shape[:2]
    k = max(1, w // 1024)
    px = px[: h // k * k, : w // k * k].reshape(h // k, k, w // k, k, -1).mean(axis=(1, 3))
    h, w = px.shape[:2]
    sigma = math.radians(70.0) * blur * blur * w / (2.0 * math.pi)  # in pixels at the horizon
    # along each parallel, whose pixels are closer together near the poles
    shrink = np.maximum(np.cos(((np.arange(h) + 0.5) / h - 0.5) * math.pi), 1e-3)
    freq = np.fft.rfftfreq(w) * 2.0 * math.pi
    along = np.exp(-0.5 * (freq[None, :] * np.minimum(sigma / shrink, w)[:, None]) ** 2)
    px = np.fft.irfft(np.fft.rfft(px, axis=1) * along[:, :, None], n=w, axis=1)
    # along the meridians, which go on beyond a pole on the other side
    ring = np.concatenate([px, np.roll(px, w // 2, axis=1)[::-1]])
    freq = np.fft.rfftfreq(2 * h) * 2.0 * math.pi
    across = np.exp(-0.5 * (freq * sigma) ** 2)
    ring = np.fft.irfft(np.fft.rfft(ring, axis=0) * across[:, None, None], n=2 * h, axis=0)
    return np.clip(ring[:h], 0.0, 1.0).astype(np.float32)


class PlaceWorld:
    """The place around the model (studio { place(...) }): a photograph taken all around, which is seen and lights the model.

    What lights is a small HDR; what the camera sees, through glass too, and what shines in polished surfaces is a
    sharp image. set() follows an animation."""

    def __init__(self, place, nodes, links):
        self.nodes, self.links = nodes, links
        files = place_files(place)
        self.sharp = bpy.data.images.load(files + ".webp")
        light = bpy.data.images.load(files + ".hdr")
        for image in (self.sharp, light):
            image.pack()  # the .blend needs no other file
        self.blur = 0.0
        self.blurred = None

        coord = nodes.new("ShaderNodeTexCoord")
        self.turn = nodes.new("ShaderNodeMapping")
        links.new(coord.outputs["Generated"], self.turn.inputs["Vector"])
        self.seen = self.panorama(self.sharp)
        lighting = self.panorama(light)
        # reflections: the sharp image, and the HDR where it is brighter (the sun)
        sharp_light = self.seen_light(self.panorama(self.sharp).outputs["Color"])
        shine = self.vector_math("MAXIMUM", sharp_light, lighting.outputs["Color"])
        path = nodes.new("ShaderNodeLightPath")
        swap = nodes.new("ShaderNodeMix")
        swap.data_type = "VECTOR"
        sockets = {s.name: s for s in swap.inputs if s.enabled}  # the node has one of each name for every type
        links.new(path.outputs["Is Glossy Ray"], sockets["Factor"])
        links.new(lighting.outputs["Color"], sockets["A"])
        links.new(shine, sockets["B"])
        self.seen_color = self.seen_light(self.seen.outputs["Color"])
        self.light_color = next(s for s in swap.outputs if s.enabled)

    def panorama(self, image):
        node = self.nodes.new("ShaderNodeTexEnvironment")
        node.image = image
        self.links.new(self.turn.outputs["Vector"], node.inputs["Vector"])
        return node

    def vector_math(self, operation, a, b=None):
        node = self.nodes.new("ShaderNodeVectorMath")
        node.operation = operation
        for socket, value in zip(node.inputs, (a, b)):
            if value is None:
                continue
            if isinstance(value, (tuple, Vector)):
                socket.default_value = value
            else:
                self.links.new(value, socket)
        return node.outputs["Value" if operation == "DOT_PRODUCT" else "Vector"]

    def times_matrix(self, matrix, color):
        out = self.nodes.new("ShaderNodeCombineXYZ")
        for i in range(3):
            self.links.new(self.vector_math("DOT_PRODUCT", color, Vector(matrix[i])), out.inputs[i])
        return out.outputs["Vector"]

    def seen_light(self, color):
        """The light that AgX shows as this colour."""
        flat = self.vector_math("MAXIMUM", self.times_matrix(TO_REC2020, color), (0.0, 0.0, 0.0))
        display = self.vector_math("POWER", flat, (1 / 2.2,) * 3)
        curve = self.nodes.new("ShaderNodeVectorCurve")
        curve.mapping.use_clip = False
        last = len(AGX_INVERSE_CURVE) - 1
        for c in curve.mapping.curves:
            c.points[0].location = (0.0, AGX_INVERSE_CURVE[0])
            c.points[1].location = (1.0, 1.0)
            for i in range(1, last):
                c.points.new(i / last, AGX_INVERSE_CURVE[i])
        curve.mapping.update()
        self.links.new(self.times_matrix(AGX_OUTSET.inverted(), display), curve.inputs["Vector"])
        lo, hi = AGX_LOG2
        stops = self.vector_math("MULTIPLY", curve.outputs["Vector"], (hi - lo,) * 3)
        stops = self.vector_math("ADD", stops, (lo,) * 3)
        light = self.vector_math("POWER", (2.0, 2.0, 2.0), stops)
        light = self.times_matrix((TO_REC2020.inverted() @ AGX_INSET.inverted()), light)
        return self.vector_math("MAXIMUM", light, (0.0, 0.0, 0.0))

    def set(self, background):
        self.turn.inputs["Rotation"].default_value[2] = -math.radians(float(background.get("turn", 0.0)))
        blur = float(background.get("blur", 0.0))
        if blur == self.blur:
            return
        self.blur = blur
        if blur <= 0.0:
            self.seen.image = self.sharp
            return
        w, h = self.sharp.size
        px = np.empty(w * h * self.sharp.channels, dtype=np.float32)
        self.sharp.pixels.foreach_get(px)
        out = blurred_panorama(px.reshape(h, w, -1)[:, :, :3], blur)
        h, w = out.shape[:2]
        if self.blurred is None:
            self.blurred = bpy.data.images.new("PlaceBlurred", w, h)
        self.blurred.pixels.foreach_set(np.concatenate([out, np.ones((h, w, 1), np.float32)], axis=2).ravel())
        self.blurred.update()
        self.blurred.pack()
        self.seen.image = self.blurred
        self.seen.interpolation = "Cubic"


def spherical_to_three(az_deg, el_deg, dist):
    az = math.radians(az_deg)
    el = math.radians(el_deg)
    cos_el = math.cos(el)
    return [dist * cos_el * math.sin(az), dist * math.sin(el), dist * cos_el * math.cos(az)]


def look_at(obj, target_vec, up_vec=None):
    """Turn obj (camera, light) to look at target_vec; up_vec (Blender axes) leans it, as a free rotation does."""
    direction = target_vec - obj.location
    if up_vec is None:
        obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return
    forward = direction.normalized()
    right = forward.cross(up_vec)
    if right.length < 1e-9:
        obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return
    right.normalize()
    true_up = right.cross(forward)
    # a camera looks down its -Z axis, with Y up and X to the right
    rot = Matrix((right, true_up, -forward)).transposed()
    obj.rotation_euler = rot.to_euler()


def dress_cord(obj):
    """Upgrade the nylon cord of a hanging model to a clean translucent Cycles Principled BSDF shader."""
    mat = bpy.data.materials.new("NylonCord")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.85, 0.90, 0.96, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.18
        bsdf.inputs["IOR"].default_value = 1.53
        if "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = 0.65
        if "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = 0.65
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def move_camera(cam_obj, cam, scale_factor):
    """Put the camera where an image of the animation wants it: position, target, up (three.js axes) and fov."""
    cam_obj.location = three_to_blender(cam["position"]) * scale_factor
    look_at(cam_obj, three_to_blender(cam["target"]) * scale_factor, three_to_blender(cam["up"]))
    cam_obj.data.angle_y = math.radians(float(cam["fov"]))


def is_table(obj):
    """The table of the model (its `table` block): it neither turns with the model nor counts in its size."""
    return obj.name.split(".")[0] == "Table"


def is_box(obj):
    """The box of the studio (studio { box(…) }), which stays still as the table does."""
    return obj.name.split(".")[0] == "StudioBox"


def is_scenery(obj):
    """The table or the box: they neither turn with the model nor count in its size."""
    return is_table(obj) or is_box(obj)


# Where the box starts to fade and where it is gone, as a share of the way to its border (BOX_FADE in src/studioBox.js)
BOX_FADE = (0.55, 0.98)


def dress_box(obj):
    """Make the box fade towards its borders, as in the studio: its second UV map (x) says how far a point is to the border."""
    if obj.type != "MESH" or len(obj.data.uv_layers) < 2:
        return
    border_map = obj.data.uv_layers[1].name
    for mat in obj.data.materials:
        bsdf = mat and mat.node_tree and next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        uv = nodes.new("ShaderNodeUVMap")
        uv.uv_map = border_map
        split = nodes.new("ShaderNodeSeparateXYZ")
        fade = nodes.new("ShaderNodeMapRange")
        fade.interpolation_type = "SMOOTHSTEP"
        fade.inputs["From Min"].default_value = BOX_FADE[0]
        fade.inputs["From Max"].default_value = BOX_FADE[1]
        fade.inputs["To Min"].default_value = 1.0
        fade.inputs["To Max"].default_value = 0.0
        links.new(uv.outputs["UV"], split.inputs[0])
        links.new(split.outputs["X"], fade.inputs["Value"])
        links.new(fade.outputs["Result"], bsdf.inputs["Alpha"])


# Where the table starts to fade, as a share of its radius (FADE_START in src/tableMesh.js)
TABLE_FADE_START = 0.3


def dress_table(obj):
    """Make the table fade into the background towards its edge, as in the studio."""
    radius = max((math.hypot(v.co.x, v.co.y) for v in obj.data.vertices), default=0.0)
    for mat in obj.data.materials:
        bsdf = mat and mat.node_tree and next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf or radius <= 0.0:
            continue
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        place = nodes.new("ShaderNodeTexCoord")
        flat = nodes.new("ShaderNodeVectorMath")
        flat.operation = "MULTIPLY"
        flat.inputs[1].default_value = (1.0, 1.0, 0.0)
        length = nodes.new("ShaderNodeVectorMath")
        length.operation = "LENGTH"
        fade = nodes.new("ShaderNodeMapRange")
        fade.interpolation_type = "SMOOTHSTEP"
        fade.inputs["From Min"].default_value = TABLE_FADE_START * radius
        fade.inputs["From Max"].default_value = 0.98 * radius
        fade.inputs["To Min"].default_value = 1.0
        fade.inputs["To Max"].default_value = 0.0
        links.new(place.outputs["Object"], flat.inputs[0])
        links.new(flat.outputs["Vector"], length.inputs[0])
        links.new(length.outputs["Value"], fade.inputs["Value"])
        links.new(fade.outputs["Result"], bsdf.inputs["Alpha"])


def add_ground(scene, centre, height, radius):
    """The ground of a place, under a socle or a table: a plane that shows nothing but the shadow on it, over the image behind."""
    half = 40.0 * radius
    mesh = bpy.data.meshes.new("PlaceGround")
    corners = [(-half, -half, 0), (half, -half, 0), (half, half, 0), (-half, half, 0)]
    mesh.from_pydata(corners, [], [(0, 1, 2, 3)])
    ground = bpy.data.objects.new("PlaceGround", mesh)
    ground.location = (centre.x, centre.y, height)
    ground.is_shadow_catcher = True
    # it must not light the model nor show in it: the image of the place already has its ground
    ground.visible_diffuse = False
    ground.visible_glossy = False
    ground.visible_transmission = False
    scene.collection.objects.link(ground)


def render_animation(scene, args, model_names, background, scale_factor, set_lights, set_place):
    """Render the images of an animation in this one Blender: the studio (world, and the camera and the lights unless
    they change) stays, the model of each image replaces the one before when it changes, and a turntable turns it on
    itself. set_lights(settings) sets the lamps, set_place(settings) the place around the model (None in the plain studio).
    Returns the image count."""
    with open(args.frames, "r", encoding="utf-8") as f:
        frames = json.load(f)
    os.makedirs(args.frames_dir, exist_ok=True)

    turntable = bpy.data.objects.new("Turntable", None)
    scene.collection.objects.link(turntable)

    def adopt(names):
        for name in names:
            obj = bpy.data.objects.get(name)
            if obj is None or obj.type in ("CAMERA", "LIGHT"):
                continue
            if is_scenery(obj):
                # out of the node of the model, which turns
                placed = obj.matrix_world.copy()
                obj.parent = None
                obj.matrix_world = placed
            elif obj.parent is None:
                obj.parent = turntable

    def import_model(path):
        before = set(bpy.data.objects.keys())
        bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
        names = set(bpy.data.objects.keys()) - before
        for name in list(names):
            obj = bpy.data.objects[name]
            if obj.type in ("CAMERA", "LIGHT"):
                bpy.data.objects.remove(obj, do_unlink=True)
                names.discard(name)
            elif obj.type == "MESH" and "hangingcord" in name.lower():
                dress_cord(obj)
            elif obj.type == "MESH" and is_table(obj) and not set_place:
                dress_table(obj)
            elif obj.type == "MESH" and is_box(obj):
                dress_box(obj)
        return names

    # the camera and lights of the GLB were replaced by the studio's, which may have taken their names
    current = {n for n in model_names if n in bpy.data.objects and bpy.data.objects[n].type not in ("CAMERA", "LIGHT")}
    adopt(current)
    current_glb = os.path.abspath(args.glb)
    if not set_place:
        scene.render.film_transparent = True
        scene.render.image_settings.color_mode = "RGBA"

    for i, frame in enumerate(frames):
        glb = os.path.abspath(frame["glb"])
        if glb != current_glb:
            for name in current:
                obj = bpy.data.objects.get(name)
                if obj is not None:
                    bpy.data.objects.remove(obj, do_unlink=True)
            try:
                bpy.data.orphans_purge(do_recursive=True)
            except Exception:
                pass
            current = import_model(glb)
            adopt(current)
            current_glb = glb
        turntable.rotation_euler = (0.0, 0.0, math.radians(float(frame.get("turn", 0.0))))
        if frame.get("camera"):
            move_camera(scene.camera, frame["camera"], scale_factor)
        if frame.get("lights"):
            set_lights(frame["lights"])
        if set_place and frame.get("place"):
            set_place(frame["place"])
        out = os.path.join(args.frames_dir, "frame_%04d.png" % i)
        scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        if not set_place:
            paint_background(out, background)
        print("FRAME:%d/%d" % (i + 1, len(frames)), flush=True)
    return len(frames)


def configure_cycles_gpu(scene, requested_device="auto"):
    """Enable GPU acceleration in Cycles (AMD HIP or Intel oneAPI) when available, with safe CPU fallback."""
    scene.render.engine = "CYCLES"
    scene.cycles.samples = max(4, scene.cycles.samples)
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass

    active_devices = []
    used_backend = "CPU"

    scene.cycles.device = "CPU"
    # AMD (HIP) first, then Intel Arc (oneAPI): the first one that has a device renders
    backends = {"auto": ("HIP", "ONEAPI"), "hip": ("HIP",), "oneapi": ("ONEAPI",)}.get(requested_device, ())
    for backend in backends:
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.compute_device_type = backend
            prefs.get_devices()
            found = [d for d in prefs.devices if d.type == backend]
            # Prefer discrete GPU (exclude integrated CPU/APU graphics like "Ryzen ... Processor")
            discrete = [
                d
                for d in found
                if not any(tok in d.name.lower() for tok in ("ryzen", "processor", "cpu", "apu"))
            ]
            chosen = discrete if discrete else found
            gpus = []
            for dev in prefs.devices:
                dev.use = dev in chosen
                if dev.use:
                    gpus.append(dev.name)
        except Exception:
            continue  # this Blender does not know this backend
        if gpus:
            scene.cycles.device = "GPU"
            try:
                scene.cycles.denoising_use_gpu = True
            except Exception:
                pass
            active_devices = gpus
            used_backend = backend
            break

    return used_backend, active_devices


def main():
    t0 = time.perf_counter()
    args = parse_cli_args()

    meta = {}
    if args.meta and os.path.exists(args.meta):
        with open(args.meta, "r", encoding="utf-8") as f:
            meta = json.load(f)

    # What studio(...) says (studioAtTime in src/studio.js): the lamps, the reflections, the background, the place around
    # the model; from the command line, else from a GLB of the studio. Before 2026-12-19, the place was "background".
    stage = meta if args.meta else stage_of_glb(args.glb)
    place_settings = stage.get("place")
    if place_settings is None and isinstance(stage.get("background"), dict):
        place_settings = stage["background"]
    # how much more the studio reflects than the classic one (0.42 there)
    reflections = float(stage.get("reflections", 0.42)) / 0.42

    diameter_mm = float(meta.get("diameterMM", 80.0))
    radius_m = (diameter_mm / 2.0) / 1000.0
    scale_factor = float(meta.get("scaleFactor", radius_m))
    theme = args.theme or meta.get("theme", "dark")
    # studio(...) fixes the background and the gradient that metals reflect; without it, the theme decides
    backdrop = stage.get("background") if isinstance(stage.get("background"), str) else None
    gradient = stage.get("gradient") or theme
    backdrop_hex = (backdrop or "#" + STUDIO_BACKGROUND.get(theme, STUDIO_BACKGROUND["dark"])).lstrip("#")
    if len(backdrop_hex) == 3:
        backdrop_hex = "".join(c * 2 for c in backdrop_hex)
    # Night: the lamps become a faint moonlight, the soft boxes and the sky are turned down. Emissive materials (windows,
    # lamps, neon) then light the model, and the background keeps the theme's colour.
    night = (args.lighting or meta.get("lighting", "studio")) == "night"
    LAMP_DIM = 0.04 if night else 1.0
    REFLECTION_DIM = 0.08 if night else 1.0
    MOONLIGHT = (0.55, 0.66, 1.0)

    # Start from a completely clean empty scene, configured in millimeters for 3D-print scale
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "MILLIMETERS"

    # Import GLB geometry & materials
    before_import = set(bpy.data.objects.keys())
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb))
    bpy.context.view_layer.update()
    model_names = set(bpy.data.objects.keys()) - before_import

    # Compute exact world-space bounding box of imported meshes (excluding tall HangingCord helper)
    min_co = Vector((float("inf"), float("inf"), float("inf")))
    max_co = Vector((float("-inf"), float("-inf"), float("-inf")))
    has_mesh = False
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        if "hangingcord" in obj.name.lower():
            dress_cord(obj)
            continue
        if is_table(obj):
            if not place_settings:
                dress_table(obj)
            continue
        if is_box(obj):
            dress_box(obj)
            continue
        has_mesh = True
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            min_co.x = min(min_co.x, wc.x)
            min_co.y = min(min_co.y, wc.y)
            min_co.z = min(min_co.z, wc.z)
            max_co.x = max(max_co.x, wc.x)
            max_co.y = max(max_co.y, wc.y)
            max_co.z = max(max_co.z, wc.z)

    mesh_center = (min_co + max_co) * 0.5 if has_mesh else Vector((0.0, 0.0, 0.0))
    mesh_radius = max(0.005, (max_co - min_co).length * 0.5) if has_mesh else radius_m

    # Replace imported glTF lights with 2 soft studio AREA lights;
    # keep imported StudioCamera if no explicit camera override was passed via --meta.
    imported_cams = [o for o in bpy.data.objects if o.type == "CAMERA"]
    for obj in list(bpy.data.objects):
        if obj.type == "LIGHT":
            bpy.data.objects.remove(obj, do_unlink=True)

    cam_meta = meta.get("camera")
    if imported_cams and not cam_meta:
        cam_obj = imported_cams[0]
        for extra in imported_cams[1:]:
            bpy.data.objects.remove(extra, do_unlink=True)
        cam_obj.data.sensor_fit = "VERTICAL"
        cam_obj.data.display_size = mesh_radius * 0.6
        cam_obj.data.clip_start = max(0.0005, mesh_radius * 0.02)
        cam_obj.data.clip_end = max(10.0, mesh_radius * 200.0)
        scene.camera = cam_obj
        target_bl = mesh_center
    else:
        for extra in imported_cams:
            bpy.data.objects.remove(extra, do_unlink=True)
        cam_meta = cam_meta or {}
        cam_pos_three = cam_meta.get("position", [2.4, 1.9, 2.8])
        cam_tgt_three = cam_meta.get("target")
        cam_up_three = cam_meta.get("up")
        fov_deg = float(cam_meta.get("fov", 42.0))

        cam_data = bpy.data.cameras.new("StudioCamera")
        cam_data.type = "PERSP"
        cam_data.sensor_fit = "VERTICAL"
        cam_data.sensor_height = 24.0
        cam_data.angle_y = math.radians(fov_deg)
        cam_data.display_size = mesh_radius * 0.6
        cam_data.clip_start = max(0.0005, mesh_radius * 0.02)
        cam_data.clip_end = max(10.0, mesh_radius * 200.0)

        cam_obj = bpy.data.objects.new("StudioCamera", cam_data)
        scene.collection.objects.link(cam_obj)
        if cam_tgt_three is not None:
            target_bl = three_to_blender(cam_tgt_three) * scale_factor
            cam_obj.location = three_to_blender(cam_pos_three) * scale_factor
        else:
            target_bl = mesh_center
            cam_obj.location = mesh_center + three_to_blender(cam_pos_three) * scale_factor
        look_at(cam_obj, target_bl, three_to_blender(cam_up_three) if cam_up_three else None)
        scene.camera = cam_obj

    # --- 2. Two calibrated studio AREA lights (Key warm + Fill cool) ---
    # Power scales with distance^2 so exposure stays consistent across any STL::size
    def size_light(ld, size_mult):
        """The panel of a lamp, size_mult model radii wide (light(..., size: ...)): the wider, the softer the shadows."""
        ld.size = mesh_radius * size_mult
        ld.size_y = mesh_radius * size_mult * 0.75

    def add_area_light(name, size_mult):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.shape = "RECTANGLE"
        size_light(ld, size_mult)
        lo = bpy.data.objects.new(name=name, object_data=ld)
        scene.collection.objects.link(lo)
        return lo

    # the widths of LAMP_PLACE in src/studio.js
    KEY_SIZE, FILL_SIZE = 2.8, 3.6
    key_light = add_area_light("KeyLight", KEY_SIZE)
    fill_light = add_area_light("FillLight", FILL_SIZE)

    # Softboxes: bright panels seen only in reflections and through glass, as in a photo studio. Without them, glass and
    # polished metal mirror a dark, empty world and look dull. They light nothing directly: exposure stays the same.
    # src/studioEnvironment.js copies these softboxes and the reflection gradient below for the 3D view: change both.
    def add_softbox(name, pos_three, width, height, strength, color=(1.0, 1.0, 1.0)):
        w, h = mesh_radius * width / 2, mesh_radius * height / 2
        me = bpy.data.meshes.new(name)
        me.from_pydata([(-w, -h, 0), (w, -h, 0), (w, h, 0), (-w, h, 0)], [], [(0, 1, 2, 3)])
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        mnodes = mat.node_tree.nodes
        mnodes.clear()
        emit = mnodes.new("ShaderNodeEmission")
        emit.inputs["Color"].default_value = (*color, 1.0)
        emit.inputs["Strength"].default_value = strength * reflections * REFLECTION_DIM
        mout = mnodes.new("ShaderNodeOutputMaterial")
        mat.node_tree.links.new(emit.outputs["Emission"], mout.inputs["Surface"])
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        scene.collection.objects.link(ob)
        ob.location = target_bl + three_to_blender(pos_three) * mesh_radius
        look_at(ob, target_bl)
        ob.visible_camera = False
        ob.visible_shadow = False
        ob.visible_diffuse = False
        ob.visible_volume_scatter = False
        ob.hide_render = bool(place_settings)  # a place has its own reflections
        return ob

    softbox_key = add_softbox("SoftboxKey", [4.0, 6.0, 5.0], 5.0, 3.5, 6.0, (1.0, 0.97, 0.92))
    add_softbox("SoftboxStrip", spherical_to_three(150.0, 25.0, 6.0), 1.2, 6.0, 9.0)
    add_softbox("SoftboxTop", [0.0, 7.0, 0.5], 6.0, 6.0, 3.0, (0.85, 0.92, 1.0))

    def set_lights(lamps):
        """Place, colour and dim the two lamps as studio(...) says (the key light's softbox follows it): each lamp is
        { on, intensity (1 = the classic studio), color, position (three.js axes, model radii), size (model radii) },
        colour, position and size missing for those of the studio."""

        def set_lamp(lo, pos_three, color_rgb, base_energy_at_1m):
            loc = target_bl + three_to_blender(pos_three) * mesh_radius
            dist = max(0.01, (loc - target_bl).length)
            lo.data.color = MOONLIGHT if night else color_rgb
            lo.data.energy = base_energy_at_1m * (dist * dist) * LAMP_DIM
            lo.location = loc
            look_at(lo, target_bl)
            lo.hide_render = lo.data.energy <= 0.0

        key = lamps.get("key") or {}
        fill = lamps.get("fill") or {}
        key_pos = key.get("position") or [4.0, 6.0, 5.0]
        fill_pos = fill.get("position") or [-5.0, 2.5, -3.0]
        key_energy = 18.0 * float(key.get("intensity", 1.0)) if key.get("on", True) else 0.0
        fill_energy = 8.5 * float(fill.get("intensity", 1.0)) if fill.get("on", True) else 0.0
        set_lamp(key_light, key_pos, hex_to_linear_rgb(key.get("color"), (1.0, 0.97, 0.92)), key_energy)
        set_lamp(fill_light, fill_pos, hex_to_linear_rgb(fill.get("color"), (0.72, 0.86, 1.0)), fill_energy)
        size_light(key_light.data, float(key.get("size", KEY_SIZE)))
        size_light(fill_light.data, float(fill.get("size", FILL_SIZE)))
        softbox_key.location = target_bl + three_to_blender(key_pos) * mesh_radius
        look_at(softbox_key, target_bl)

    set_lights(stage.get("lights") or {})

    # --- 3. Clean studio world background + studio reflection environment for PBR metals ---
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out_world = nodes.new("ShaderNodeOutputWorld")
    mix_shader = nodes.new("ShaderNodeMixShader")
    light_path = nodes.new("ShaderNodeLightPath")

    # The background, seen by the camera and through glass: a glass plate in front of the light background shows it,
    # as in the studio. Calibrated so that AgX gives back the studio's colour (#e6edf6 comes out #e0e2e8, AgX keeps a
    # touch of grey; #0f172a comes out #0f1825). The image itself is laid on the exact colour (STUDIO_BACKGROUND).
    # Another colour (background(...) of studio(...)) takes the calibration of the theme nearest it, in proportion.
    bg_cam = nodes.new("ShaderNodeBackground")
    wanted = hex_to_linear_rgb(backdrop_hex, (0.0048, 0.0080, 0.0232))
    light_backdrop = sum(wanted) / 3.0 > 0.2
    calibration = ((0.605, 0.828, 1.127), 3.5, "e6edf6") if light_backdrop else ((0.0052, 0.0080, 0.0232), 1.5, "0f172a")
    reference = hex_to_linear_rgb(calibration[2], (1.0, 1.0, 1.0))
    bg_cam.inputs[0].default_value = (*[c * w / max(r, 1e-6) for c, w, r in zip(calibration[0], wanted, reference)], 1.0)
    bg_cam.inputs[1].default_value = calibration[1]

    # Procedural studio softbox gradient for glossy/metallic & diffuse bounce rays
    tex_coord = nodes.new("ShaderNodeTexCoord")
    sep_xyz = nodes.new("ShaderNodeSeparateXYZ")
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.10, 0.12, 0.16, 1.0)
    ramp.color_ramp.elements[1].position = 0.52
    ramp.color_ramp.elements[1].color = (0.95, 0.92, 0.86, 1.0)
    e_top = ramp.color_ramp.elements.new(0.85)
    e_top.color = (0.52, 0.62, 0.78, 1.0)

    bg_env = nodes.new("ShaderNodeBackground")
    bg_env.inputs[1].default_value = (0.85 if gradient != "light" else 1.1) * reflections * REFLECTION_DIM

    links.new(tex_coord.outputs["Generated"], sep_xyz.inputs["Vector"])
    links.new(sep_xyz.outputs["Z"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bg_env.inputs["Color"])

    sees_background = nodes.new("ShaderNodeMath")
    sees_background.operation = "MAXIMUM"
    links.new(light_path.outputs["Is Camera Ray"], sees_background.inputs[0])
    links.new(light_path.outputs["Is Transmission Ray"], sees_background.inputs[1])
    links.new(sees_background.outputs["Value"], mix_shader.inputs["Fac"])
    links.new(bg_env.outputs["Background"], mix_shader.inputs[1])
    links.new(bg_cam.outputs["Background"], mix_shader.inputs[2])
    links.new(mix_shader.outputs["Shader"], out_world.inputs["Surface"])

    set_place = None
    if place_settings:
        place = PlaceWorld(place_settings["place"], nodes, links)
        links.new(place.light_color, bg_env.inputs["Color"])
        links.new(place.seen_color, bg_cam.inputs["Color"])

        def set_place(settings):
            place.set(settings)
            bg_env.inputs["Strength"].default_value = float(settings.get("light", 1.0)) * REFLECTION_DIM
            bg_cam.inputs["Strength"].default_value = float(settings.get("light", 1.0)) * REFLECTION_DIM

        set_place(place_settings)
        if place_settings.get("ground") and has_mesh:
            # under the foot of the table, or under the socle
            tables = [obj.matrix_world @ Vector(c) for obj in bpy.data.objects if obj.type == "MESH" and is_table(obj) for c in obj.bound_box]
            add_ground(scene, mesh_center, min((c.z for c in tables), default=min_co.z), mesh_radius)

    # --- 4. Render & color management settings ---
    scene.render.resolution_x = args.width
    scene.render.resolution_y = args.height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    try:
        scene.view_settings.view_transform = "AgX"
    except Exception:
        scene.view_settings.view_transform = "Filmic"

    used_backend = "EEVEE"
    active_devices = []
    if args.engine == "cycles":
        scene.cycles.samples = args.samples
        used_backend, active_devices = configure_cycles_gpu(scene, args.device)
    else:
        for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
            try:
                scene.render.engine = eng
                break
            except Exception:
                continue

    # --- 5. Save .blend ---
    out_blend = None
    if args.out:
        out_blend = os.path.abspath(args.out)
        os.makedirs(os.path.dirname(out_blend), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=out_blend)

    # --- 6. Optional PNG render, or the images of an animation ---
    out_render = None
    frame_count = 0
    if args.frames:
        frame_count = render_animation(scene, args, model_names, backdrop_hex, scale_factor, set_lights, set_place)
    elif args.render:
        out_render = os.path.abspath(args.render)
        os.makedirs(os.path.dirname(out_render), exist_ok=True)
        scene.render.filepath = out_render
        # only for the image: the .blend, saved above, keeps its opaque world background
        if not place_settings:
            scene.render.film_transparent = True
            scene.render.image_settings.color_mode = "RGBA"
        bpy.ops.render.render(write_still=True)
        if not place_settings:
            paint_background(out_render, backdrop_hex)

    mesh_count = sum(1 for o in bpy.data.objects if o.type == "MESH")
    light_count = sum(1 for o in bpy.data.objects if o.type == "LIGHT")
    cam_count = sum(1 for o in bpy.data.objects if o.type == "CAMERA")

    result = {
        "ok": True,
        "blenderVersion": bpy.app.version_string,
        "engine": scene.render.engine,
        "backend": used_backend,
        "gpuDevices": active_devices,
        "meshes": mesh_count,
        "lights": light_count,
        "cameras": cam_count,
        "blendPath": out_blend,
        "renderPath": out_render,
        "frames": frame_count,
        "elapsedMs": round((time.perf_counter() - t0) * 1000),
    }
    print("BLEND_RESULT:" + json.dumps(result))


if __name__ == "__main__":
    main()
