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
    if o.name in SPEC.get('below', {}):
        z, c2 = SPEC['below'][o.name]; o.data.materials.append(mats[c2]); n = 0
        for p in o.data.polygons:
            if (o.matrix_world @ p.center).z < z: p.material_index = 1; n += 1
        print(f'{o.name}: {n} faces under {z} m in {c2}')
print('colours:', ', '.join(f'{c} on {n} part(s)' for c, n in count.items()))
for m in [m for m in bpy.data.materials if m.users == 0]: bpy.data.materials.remove(m)
bpy.ops.wm.save_as_mainfile(filepath=OUT); print('saved', OUT)
