#!/usr/bin/env python3
"""Measure with MeshLab (pymeshlab) the STL written by etude-stl.mjs, and compare with what the studio says.

    python3 scripts/etude-stl-meshlab.py <output folder of etude-stl.mjs>

Writes <folder>/meshlab.json and <folder>/comparaison.csv.
"""
import csv
import json
import os
import sys

import pymeshlab

folder = sys.argv[1]
WELD_MM = float(os.environ.get('WELD_MM', 0))
SUFFIX = f'-soude{WELD_MM:g}' if WELD_MM else ''
studio = [r for r in json.load(open(os.path.join(folder, 'studio.json'))) if 'error' not in r]
measures = {}
for r in studio:
    ms = pymeshlab.MeshSet()
    ms.load_new_mesh(os.path.join(folder, r['name'] + '.stl'))  # MeshLab joins the corners that coincide
    if WELD_MM:  # and, as slicers do, those closer than WELD_MM
        ms.meshing_merge_close_vertices(threshold=pymeshlab.PureValue(WELD_MM))
        ms.meshing_remove_null_faces()
    m = ms.current_mesh()
    topo = ms.get_topological_measures()
    geo = ms.get_geometric_measures()
    # faces that cross another face of the mesh
    ms.compute_selection_by_self_intersections_per_face()
    self_crossing = ms.current_mesh().selected_face_number()
    ms.set_selection_none()
    # each closed shell: a solid (volume > 0) or a cavity inside one (volume < 0)
    shells = []
    if topo['boundary_edges'] == 0 and topo['connected_components_number'] > 1:
        ms.generate_splitting_by_connected_components(delete_source_mesh=True)
        for k in range(ms.mesh_number() + 1):
            if ms.mesh_id_exists(k):
                ms.set_current_mesh(k)
                shells.append(ms.get_geometric_measures().get('mesh_volume'))
    elif topo['boundary_edges'] == 0:
        shells.append(geo.get('mesh_volume'))
    total = sum(abs(v) for v in shells if v is not None) or 1
    measures[r['name']] = {
        'self_crossing_faces': self_crossing,
        'solid_shells': sum(1 for v in shells if v is not None and v > max(1e-2, total * 1e-5)),
        'cavity_shells': sum(1 for v in shells if v is not None and v < -max(1e-2, total * 1e-5)),
        'vertices': m.vertex_number(),
        'faces': m.face_number(),
        'components': topo['connected_components_number'],
        'boundary_edges': topo['boundary_edges'],
        'non_manifold_edges': topo['non_two_manifold_edges'],
        'non_manifold_vertices': topo['non_two_manifold_vertices'],
        'holes': topo['number_holes'],
        'genus': topo.get('genus'),
        'two_manifold': topo['is_mesh_two_manifold'],
        'volume': geo.get('mesh_volume'),
    }
json.dump(measures, open(os.path.join(folder, f'meshlab{SUFFIX}.json'), 'w'), indent=1)

with open(os.path.join(folder, f'comparaison{SUFFIX}.csv'), 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['cas', 'famille', 'mode', 'studio_etanche', 'studio_morceaux', 'studio_imprimable', 'triangles_non_fusionnes',
                'meshlab_composantes', 'meshlab_2manifold', 'meshlab_aretes_bord', 'meshlab_aretes_non_manifold',
                'meshlab_sommets_non_manifold', 'meshlab_trous', 'meshlab_volume_mm3', 'meshlab_faces_qui_se_croisent',
                'meshlab_coques_pleines', 'meshlab_cavites', 'raison_studio'])
    for r in studio:
        m = measures[r['name']]
        b = r['badge']
        w.writerow([r['name'], r['family'], r['mode'], b['watertight'], b['componentCount'], b['printable'], r['stl']['looseTriangles'],
                    m['components'], m['two_manifold'], m['boundary_edges'], m['non_manifold_edges'], m['non_manifold_vertices'],
                    m['holes'], round(m['volume']) if m['volume'] is not None else '', m['self_crossing_faces'],
                    m['solid_shells'], m['cavity_shells'], b['reason']])
print(len(studio), 'STL mesurés')
