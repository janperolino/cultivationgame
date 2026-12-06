# Model sheets (docs/mockups/model-sheets.md): fits Tripo terrain models into the game.
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/look-study/fit-tripo.py -- <folder of glbs> public/kit/tripo <preview folder>
# The jobs below name each source GLB, its piece name and its height in metres (a tier is 4 m).
# What it does: weld, decimate, scale to tier height, foot on z=0, pivot at the footprint's
# middle, no materials, smooth normals with sharp creases, exported as glTF to public/kit/tripo/, plus a preview render.
import bpy, sys, os, math
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
src, dst, prev = args[0], args[1], args[2]
JOBS = [('t16.glb', 'terrace_l', 8.0), ('t17.glb', 'butte_step', 12.0), ('t20.glb', 'butte_peak', 12.0)]
TARGET = 12000
os.makedirs(dst, exist_ok=True)
for f, name, height in JOBS:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(src, f))
    o = [x for x in bpy.context.scene.objects if x.type == 'MESH'][0]
    for x in list(bpy.context.scene.objects):
        if x is not o: bpy.data.objects.remove(x, do_unlink=True)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    o.data.materials.clear()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.0005); bpy.ops.object.mode_set(mode='OBJECT')
    n0 = len(o.data.polygons)
    # a voxel remesh first (clean, even topology: the generator's dense soup collapses into fans otherwise), then a
    # collapse to the target
    zs = [v.co.z for v in o.data.vertices]
    r = o.modifiers.new('rem', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = (max(zs) - min(zs)) / 140
    bpy.ops.object.modifier_apply(modifier=r.name)
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = min(1.0, TARGET / max(1, len(o.data.polygons) * 2))
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=m.name)
    lo = Vector([min(v.co[i] for v in o.data.vertices) for i in range(3)])
    hi = Vector([max(v.co[i] for v in o.data.vertices) for i in range(3)])
    s = height / (hi.z - lo.z)
    mid = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    for v in o.data.vertices: v.co = (v.co - mid) * s
    # smooth, sharp where faces turn hard
    for p in o.data.polygons: p.use_smooth = True
    try: bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    except Exception as e: print('smooth-by-angle', e)
    size = (hi - lo) * s
    print(name, n0, '->', len(o.data.polygons), 'tris; size m', [round(c, 2) for c in size])
    bpy.ops.export_scene.gltf(filepath=os.path.join(dst, name + '.gltf'), export_format='GLTF_SEPARATE',
                              use_selection=True, export_materials='NONE', export_normals=True, export_yup=True)
    # preview at 40 degrees
    sc = bpy.context.scene
    for e in ('BLENDER_WORKBENCH', 'BLENDER_WORKBENCH_NEXT'):
        try: sc.render.engine = e; break
        except TypeError: pass
    sc.display.shading.light = 'STUDIO'; sc.render.resolution_x = 1200; sc.render.resolution_y = 800
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(size.x, size.y * 1.2, size.z * 1.6) * 1.35
    a = math.radians(40); c = Vector((0, 0, size.z / 2))
    cam.location = c + Vector((0, -math.cos(a) * 100, math.sin(a) * 100)); cam.rotation_euler = (math.radians(50), 0, 0)
    sc.render.filepath = os.path.join(prev, name + '-fit.png'); bpy.ops.render.render(write_still=True)
