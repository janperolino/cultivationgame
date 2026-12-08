# R5.10.13: lighter copies of Jan's Tripo pieces for the hybrid's terrace walls (a wall row sets hundreds of them).
# Each piece in public/kit/tripo is decimated to about TARGET triangles and written beside the dressing's pieces as
# public/kit/dress/T_<name>.gltf, geometry only (positions, normals, indices), same units and pivot.
#
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/blender/decimate-props.py
import bpy, os

TARGET = 1500
NAMES = ['terrace_l', 'butte_step', 'butte_peak']
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

for name in NAMES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'public', 'kit', 'tripo', name + '.gltf'))
    ob = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    mod = ob.modifiers.new('dec', 'DECIMATE')
    mod.ratio = min(1.0, TARGET / max(1, tris))
    bpy.ops.object.modifier_apply(modifier=mod.name)
    for m in list(ob.data.materials):
        ob.data.materials.clear()
        break
    out = os.path.join(ROOT, 'public', 'kit', 'dress', 'T_' + name + '.gltf')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLTF_SEPARATE', use_selection=True, export_materials='NONE',
                              export_texcoords=False, export_yup=True, export_apply=True)
    after = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    print('decimated', name, tris, '->', after)
