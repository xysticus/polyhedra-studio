"""Rendu d'une famille dans la scène d'origine de poly-ia-test : le .blend est ouvert (jamais réécrit), ses boules
sont remplacées par les modèles compilés par compiler.mjs, mêmes places, mêmes tailles, mêmes orientations.

python scene.py <famille> <scène.blend> <dossier compilé> <image.png> [largeur] [échantillons]
"""
import json
import math
import os
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

famille, blend, donnees, image = sys.argv[1:5]
largeur = int(sys.argv[5]) if len(sys.argv) > 5 else 1600
echantillons = int(sys.argv[6]) if len(sys.argv) > 6 else 64
ici = Path(__file__).resolve().parent
manifeste = json.loads(Path(os.environ.get("MANIFESTE", ici / "manifeste.json")).read_text())[famille]

bpy.ops.wm.open_mainfile(filepath=str(Path(blend).resolve()))
scene = bpy.context.scene
noeuds = sorted((o for o in scene.objects if o.type == "EMPTY" and o.parent is None), key=lambda o: o.name)
assert len(noeuds) == len(manifeste), (len(noeuds), len(manifeste))


def bas_exact(objets):
    return min((o.matrix_world @ v.co).z for o in objets for v in o.data.vertices)


def ombre_teintee(m):
    """le verre laisse passer la lumière, teintée, vers les ombres : pour les rayons d'ombre, une simple transparence"""
    types = {n.type for n in m.node_tree.nodes} if m and m.node_tree else set()
    return {"BSDF_PRINCIPLED", "LIGHT_PATH", "BSDF_TRANSPARENT"} <= types


# comme le verre de l'original
teintees = any(ombre_teintee(s.material) for n in noeuds for c in n.children_recursive if c.type == "MESH" for s in c.material_slots)

places = []
for n in noeuds:
    enfants = [c for c in n.children_recursive if c.type == "MESH"]
    places.append((n.matrix_world.copy(), bas_exact(enfants)))
    for c in enfants + [n]:
        bpy.data.objects.remove(c, do_unlink=True)

def lineaire(hexa):
    c = [int(hexa.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]


def materiau(g):
    """le Principled BSDF d'une matière PBR du studio"""
    m, p = bpy.data.materials.new("hedra"), g["props"]
    m.use_nodes = True
    e = m.node_tree.nodes["Principled BSDF"].inputs
    e["Base Color"].default_value = lineaire(g["couleur"])
    e["Metallic"].default_value = p["metalness"]
    e["Roughness"].default_value = p["roughness"]
    e["IOR"].default_value = p.get("ior", 1.5)
    e["Transmission Weight"].default_value = p.get("transmission", 0)
    e["Coat Weight"].default_value = p.get("clearcoat", 0)
    e["Coat Roughness"].default_value = p.get("clearcoatRoughness", 0.1)
    if g["images"]:
        creer, lier = m.node_tree.nodes.new, m.node_tree.links.new

        def image(role):
            noeud = creer("ShaderNodeTexImage")
            noeud.image = bpy.data.images.load(g["images"][role], check_existing=True)
            if role != "map":
                noeud.image.colorspace_settings.name = "Non-Color"
            return noeud.outputs["Color"]

        relief = creer("ShaderNodeNormalMap")
        lier(image("normalMap"), relief.inputs["Color"])
        lier(relief.outputs["Normal"], e["Normal"])
        if "roughnessMap" in g["images"]:
            lier(image("map"), e["Base Color"])
            parts = creer("ShaderNodeSeparateColor")
            lier(image("roughnessMap"), parts.inputs["Color"])
            lier(parts.outputs["Green"], e["Roughness"])
            lier(parts.outputs["Blue"], e["Metallic"])
        else:
            produit = creer("ShaderNodeMix")
            produit.data_type, produit.blend_type = "RGBA", "MULTIPLY"
            entrees = {p.identifier: p for p in produit.inputs}
            entrees["Factor_Float"].default_value = 1
            entrees["A_Color"].default_value = lineaire(g["couleur"])
            lier(image("map"), entrees["B_Color"])
            lier(next(s for s in produit.outputs if s.identifier == "Result_Color"), e["Base Color"])
    if teintees and p.get("transmission", 0) > 0:
        noeuds, lier = m.node_tree.nodes, m.node_tree.links.new
        transparent, melange = noeuds.new("ShaderNodeBsdfTransparent"), noeuds.new("ShaderNodeMixShader")
        transparent.inputs["Color"].default_value = lineaire(g["couleur"])
        lier(noeuds.new("ShaderNodeLightPath").outputs["Is Shadow Ray"], melange.inputs["Fac"])
        lier(noeuds["Principled BSDF"].outputs["BSDF"], melange.inputs[1])
        lier(transparent.outputs["BSDF"], melange.inputs[2])
        lier(melange.outputs["Shader"], noeuds["Material Output"].inputs["Surface"])
    return m


for boule, (monde, sol) in zip(manifeste, places):
    base = Path(donnees) / boule["fichier"].removesuffix(".hedra")
    groupes = json.loads(base.with_suffix(".json").read_text())
    donnees_brutes = np.fromfile(base.with_suffix(".bin"), dtype=np.float32)
    # coordonnées du studio -> posé -> place de la boule d'origine
    taille = monde.to_scale().x * 0.0025 / boule["unite"]
    tr, q, _ = monde.decompose()
    lacet = q.to_matrix().to_4x4() @ Matrix.Rotation(math.radians(90), 4, "X")
    M = Matrix.Translation(tr) @ lacet @ Matrix.Scale(taille, 4) @ Matrix(boule["rotation"]).to_4x4()
    reunis, debut = [], 0
    for g in groupes:
        n = g["n"]
        pts = donnees_brutes[debut:debut + 3 * n].reshape(-1, 3)
        debut += 3 * n
        uv = None
        if g["images"]:
            uv = donnees_brutes[debut:debut + 2 * n].reshape(-1, 2)
            debut += 2 * n
        # sommets soudés, triangles plats retirés
        uniques, inverse = np.unique(np.round(pts, 6), axis=0, return_inverse=True)
        tri = inverse.reshape(-1, 3)
        garde = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 2] != tri[:, 0])
        tri = tri[garde]
        mesh = bpy.data.meshes.new(boule["nom"])
        mesh.from_pydata(uniques.tolist(), [], tri.tolist())
        if uv is not None:
            coins = uv.reshape(-1, 3, 2)[garde].reshape(-1, 2).copy()
            coins[:, 1] = 1 - coins[:, 1]  # l'image du studio se lit de haut en bas
            mesh.uv_layers.new().data.foreach_set("uv", coins.ravel())
        mesh.transform(M)
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.set_sharp_from_angle(angle=math.radians(20))
        mesh.materials.append(materiau(g))
        ob = bpy.data.objects.new(boule["nom"], mesh)
        scene.collection.objects.link(ob)
        reunis.append(ob)
    bpy.context.view_layer.update()
    if not boule.get("enterre"):
        dz = sol - bas_exact(reunis)
        for ob in reunis:
            ob.location.z += dz

r = scene.render
r.resolution_y = round(largeur * r.resolution_y / r.resolution_x)
r.resolution_x = largeur
r.resolution_percentage = 100
r.image_settings.file_format = "PNG"
r.filepath = str(Path(image).resolve())
scene.cycles.samples = echantillons
scene.cycles.use_denoising = True
scene.cycles.device = "CPU"
pref = bpy.context.preferences.addons["cycles"].preferences
for moteur in ("HIP", "ONEAPI"):
    try:
        pref.compute_device_type = moteur
        pref.get_devices()
        gpus = [d for d in pref.devices if d.type == moteur]
        if gpus:
            for d in pref.devices:
                d.use = d.type == moteur and "ryzen" not in d.name.lower()
            scene.cycles.device = "GPU"
            break
    except TypeError:
        continue
print("appareil", scene.cycles.device)
bpy.ops.render.render(write_still=True)
