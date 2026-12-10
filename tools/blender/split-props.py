# The L terrace cut at its bend into two straight blocks (Jan, 2026-12-09: "cutting off the L pieces cuz it looks too
# weird and obvious that they are corners"): a row of L's along a step showed a corner every few metres. The bar
# across its back and the long arm down its side each keep the bedding; the cut is capped, and smooth-props.py's
# remesh and relax round the cap's edge into the rock.
#
# Reads public/kit/tripo/terrace_l.gltf (the full generation), writes public/kit/tripo/terrace_short.gltf (the bar,
# with its lower ledge) and terrace_long.gltf (the arm, with the bar's end on top of it); then
#
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/blender/split-props.py
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/blender/smooth-props.py -- --names terrace_short,terrace_long
#   node tools/prop-footprints.mjs
import bpy, math, mathutils, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'public', 'kit', 'tripo')
# (where the bar meets the arm, in the piece's own x: its footprint's column 17 of 32, from realtimeFootprints.ts)
CUT_X = 0.52
# (each half: the side of the cut it keeps, +1 past CUT_X or -1 before it, and its turn about the vertical in degrees:
# the arm runs front to back, so it is turned to run along a step as the bar does, its ledge side to the front, +z)
HALVES = {'terrace_short': (-1, 0), 'terrace_long': (1, 90)}

for name, (side, turn) in HALVES.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, 'terrace_l.gltf'))
    ob = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
    for o in list(bpy.context.scene.objects):
        o.select_set(o == ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # (Tripo's mesh is open shells, so a cut's rim makes no loop to cap: remeshed into one closed mass first, at
    # smooth-props.py's voxel, which it remeshes at again anyway)
    m = ob.modifiers.new('remesh', 'REMESH')
    m.mode, m.voxel_size = 'VOXEL', max(ob.dimensions) / 90
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    # (the side the normal points to is "outer": cleared for the short half, kept for the long)
    bpy.ops.mesh.bisect(
        plane_co=(CUT_X, 0, 0),
        plane_no=(1, 0, 0),
        use_fill=True,
        clear_outer=side < 0,
        clear_inner=side > 0,
    )
    bpy.ops.object.mode_set(mode='OBJECT')
    # (turned in the mesh itself: the glTF import leaves the object in quaternions, so an Euler turn would do nothing)
    if turn:
        ob.data.transform(mathutils.Matrix.Rotation(math.radians(turn), 4, 'Z'))
    # (its pivot moved to its own middle across, its foot where it was: the L's pivot sits at a half's corner, and the
    # layout reads a model's reach from its pivot)
    vs = [v.co for v in ob.data.vertices]
    mid = mathutils.Vector(((min(v.x for v in vs) + max(v.x for v in vs)) / 2,
                            (min(v.y for v in vs) + max(v.y for v in vs)) / 2, 0))
    ob.data.transform(mathutils.Matrix.Translation(-mid))
    out = os.path.join(SRC, name + '.gltf')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLTF_SEPARATE', use_selection=True, export_materials='NONE',
                              export_texcoords=False, export_yup=True, export_apply=True)
    xs = [v.co.x for v in ob.data.vertices]
    print('split', name, len(ob.data.polygons), 'faces, x', round(min(xs), 2), 'to', round(max(xs), 2))
