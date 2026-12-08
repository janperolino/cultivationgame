# Flat colours for an untextured garment (Tripo's smart mesh has no UVs or texture): each part one material, by a
# colours file beside the garment. MToon's two-tone shade and outline (tools/fig3d-vrm.py) do the rest, as for the
# flat-coloured parts of the pink robe. On a fit file, before garment-fill.py (the fill takes the colour of the cloth
# round it) and garment-bind.py (the parts are joined there, each keeping its material):
#   blender -b <fit.blend> -P tools/blender/garment-colours.py -- <out fit.blend> <colours.json>
# colours.json: {"colours": {"Suit": [r, g, b], ...} in sRGB 0-255, "parts": {"<part name>": "Suit", ...},
#                "default": "<colour for every part not listed>",
#                "below": {"<part>": [<z>, "<colour>"], ...}}   (optional: that part's faces under height z, in the
#                fitting pose, take another colour: the sleeve dress's dark corset under its white bodice, one piece)
# The material is named after its colour; the export names it <Garment>_<colour>_CLOTH.
# The colour is stored as linear**(1/2.2): tools/fig3d-vrm.py raises every base colour to 2.2 (VRoid's gamma
# colours, as its VRM 0 files had them), while Blender's glTF already writes linear ones, so a plain linear colour
# came out far too dark in the game (the bodysuit's ink went black; the pink robe's flat parts are darker than its
# palette for the same reason). In Blender's viewport these look paler than in the game.
import bpy, sys, json
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, SPEC = argv[0], json.load(open(argv[1]))
body = bpy.data.objects['Body']
parts = [o for o in bpy.data.objects if o.type == 'MESH' and o is not body and not o.name.endswith('_SIM')]


def lin(c):
    c = np.asarray(c, float) / 255.0
    return tuple(float(x) for x in np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


mats = {}
for name, col in SPEC['colours'].items():
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    c = tuple(x ** (1 / 2.2) for x in lin(col))
    bsdf.inputs['Base Color'].default_value = (*c, 1); m.diffuse_color = (*c, 1)
    m.use_backface_culling = 'OneSided' in name        # (a sleeve and its lining: fig3d-vrm.py culls them too)
    mats[name] = m
count = {}
for o in parts:
    c = SPEC['parts'].get(o.name, SPEC['default'])
    o.data.materials.clear(); o.data.materials.append(mats[c])
    for p in o.data.polygons: p.material_index = 0
    count[c] = count.get(c, 0) + 1
    # (a list of [z, colour] bands, highest first, also works: the sheer hanfu's skirt, #44, fading to grey at the hem)
    bands = SPEC.get('below', {}).get(o.name)
    for k, (z, c2) in enumerate(([bands] if bands and not isinstance(bands[0], list) else bands or [])):
        o.data.materials.append(mats[c2]); n = 0
        for p in o.data.polygons:
            if (o.matrix_world @ p.center).z < z: p.material_index = k + 1; n += 1
        print(f'{o.name}: {n} faces under {z} m in {c2}')
print('colours:', ', '.join(f'{c} on {n} part(s)' for c, n in count.items()))
# "above": {"<part>": [<z>, "<colour>"]} and "arms": {"<part>": "<colour>"} (optional; the long robe, #52): that part's
# faces over height z, or nearest an arm's skin (upper arm to fingers, in the fitting pose), in another colour (the same
# RGB is fine), so the wardrobe's `hidesNot` can name its stand collar and its loose sleeves: hiding the skin under
# them opened holes, the gap between collar and neck and the sleeve's opening seen through to the background
from mathutils.bvhtree import BVHTree
from mathutils import Vector
if SPEC.get('arms'):
    body = bpy.data.objects['Body']; dg = bpy.context.evaluated_depsgraph_get(); be = body.evaluated_get(dg); bm_ = be.to_mesh()
    BT = BVHTree.FromPolygons([body.matrix_world @ v.co for v in bm_.vertices], [tuple(p.vertices) for p in bm_.polygons])
    gn = {g.index: g.name for g in body.vertex_groups}
    isarm = [bool(v.groups) and any(k in gn[max(v.groups, key=lambda x: x.weight).group] for k in
                                    ('UpperArm', 'LowerArm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little'))
             for v in body.data.vertices]
    armf = [sum(isarm[i] for i in p.vertices) * 2 > len(p.vertices) for p in body.data.polygons]
    isup = [bool(v.groups) and 'UpperArm' in gn[max(v.groups, key=lambda x: x.weight).group] for v in body.data.vertices]
    upf = [sum(isup[i] for i in p.vertices) * 2 > len(p.vertices) for p in body.data.polygons]
# ("arms": {"<part>": ["<colour>", "joined"]}, off by default; the open robe, #16: only the faces nearest an arm that
# are joined, over faces nearest an arm, to one nearest an upper arm: the robe's long panels hang beside his hands, and
# their faces there, nearest a hand, were taken for sleeve, kept off the chains and swung out with the arms in spikes)
for key in ('above', 'arms'):
    for nm, spec in SPEC.get(key, {}).items():
        o = bpy.data.objects[nm]; c2 = spec[1] if key == 'above' else spec[0] if isinstance(spec, list) else spec
        if mats[c2].name not in [m.name for m in o.data.materials if m]: o.data.materials.append(mats[c2])
        k2 = [m.name if m else '' for m in o.data.materials].index(mats[c2].name); n = 0
        hits = [(o.matrix_world @ p.center).z > spec[0] if key == 'above' else armf[BT.find_nearest(o.matrix_world @ p.center)[2]]
                for p in o.data.polygons]
        if key == 'arms' and isinstance(spec, list) and 'joined' in spec:
            seed = [h and upf[BT.find_nearest(o.matrix_world @ p.center)[2]] for h, p in zip(hits, o.data.polygons)]
            byv = {}
            for p in o.data.polygons:
                for v in p.vertices: byv.setdefault(v, []).append(p.index)
            keep = set(); st = [i for i, s in enumerate(seed) if s]
            while st:
                i = st.pop()
                if i in keep: continue
                keep.add(i); st += [j for v in o.data.polygons[i].vertices for j in byv[v] if hits[j] and j not in keep]
            print(f'{nm}: {sum(hits) - len(keep)} faces nearest an arm but not joined to the sleeve left out')
            hits = [i in keep for i in range(len(hits))]
        for p, hit in zip(o.data.polygons, hits):
            if hit: p.material_index = k2; n += 1
        print(f'{o.name}: {n} faces {"over " + str(spec[0]) + " m" if key == "above" else "nearest an arm"} in {c2}')
# "split": {"<part>": ["<colour>", <z>]} (optional; the open robe, #16): the part's edges between faces of that colour
# and faces of any other, under height z, cut apart: Tripo fused the open robe's hanging sleeve corners to its side
# panels by his hands, so the sleeve (on his arm) and the panel (on the chains) tore each other into blades when the arm
# moved; the armpit's seam, above z, stays joined
import bmesh
for nm, (col, zc) in SPEC.get('split', {}).items():
    o = bpy.data.objects[nm]; k2 = [m.name if m else '' for m in o.data.materials].index(mats[col].name)
    bm = bmesh.new(); bm.from_mesh(o.data)
    cut = [e for e in bm.edges if len(e.link_faces) == 2 and (e.link_faces[0].material_index == k2) != (e.link_faces[1].material_index == k2)
           and (o.matrix_world @ ((e.verts[0].co + e.verts[1].co) / 2)).z < zc]
    bmesh.ops.split_edges(bm, edges=cut); bm.to_mesh(o.data); bm.free(); o.data.update()
    print(f'{nm}: {len(cut)} edges between {col} and the rest under {zc} m cut apart')
# "lining": {"<part>": ["<colour>", <m>], ...} (optional; the long robe, #52: its black panels lined dark red): the
# part's faces turned to face out (away from the vertical line through her hips) and a copy of it, `<part>Lining`,
# facing in, that far inside, in that colour. Name both colours with `OneSided` (fig3d-vrm.py culls their backs), so
# from outside only the cloth shows and from inside only the lining, as the sleeve dress's bells
# (garment-sleeve-hang.py lining=). The copy is a part like any other: the bind and the chains weigh it alike.
import bmesh
arm = bpy.data.objects['Armature']
hx, hy = (arm.matrix_world @ arm.pose.bones['J_Bip_C_Hips'].head)[:2]
for nm, (col, off, *top) in SPEC.get('lining', {}).items():     # (a third number: no lining over that height)
    o = bpy.data.objects[nm]
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.normal_update()
    out = sum(f.normal.x * (f.calc_center_median().x - hx) + f.normal.y * (f.calc_center_median().y - hy) > 0
              for f in bm.faces)
    if out * 2 < len(bm.faces): bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.normal_update()
    bm.transform(o.matrix_world.inverted()); bm.to_mesh(o.data); o.data.update()
    bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.normal_update()
    for v in bm.verts: v.co = v.co + v.normal * off         # (normals now point in)
    if top:
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if (o.matrix_world @ f.calc_center_median()).z > top[0]], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    me = bpy.data.meshes.new(f'{nm}Lining'); bm.to_mesh(me); bm.free()
    me.materials.append(mats[col])
    lo = bpy.data.objects.new(f'{nm}Lining', me); lo.matrix_world = o.matrix_world
    for c_ in o.users_collection: c_.objects.link(lo)
    print(f'{nm}: lined in {col}, {off * 1000:.1f} mm inside ({len(me.vertices)} vertices, {len(bm.faces) if False else len(me.polygons)} faces)')
for m in [m for m in bpy.data.materials if m.users == 0]: bpy.data.materials.remove(m)
bpy.ops.wm.save_as_mainfile(filepath=OUT); print('saved', OUT)
