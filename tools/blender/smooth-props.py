# R5.10.13: Jan's Tripo pieces smoothed into the look of the stone made by rule (make-rocks.py) and the free packs'
# rocks (Jan: "can you smoothen the tripo textures too?"). Tripo's surfaces come crumpled, hundreds of small facets
# folded every way, which decimating only coarsens. So each is remeshed into one clean mass, its crumples relaxed
# away while its big forms stay, near-flat patches dissolved into planes, cut to about TARGET triangles, and shaded
# with normals weighted by face area, sharp only past HARD degrees: big planes that turn softly.
#
# Reads public/kit/tripo/<name>.gltf (the full generations), writes public/kit/dress/T_<name>.gltf (geometry only:
# positions, normals, indices; same units and pivot), in place of decimate-props.py's plain light copies.
#
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/blender/smooth-props.py
#   ... -- --out <dir>     (write there instead, to compare)
import bpy, math, os, sys

TARGET = 1500
NAMES = ['terrace_l', 'butte_step', 'butte_peak']
VOXEL = 1 / 90     # the remesh's voxel, of the piece's largest side
RELAX = 14         # smoothing passes: the crumples go, the forms stay
# (fewer for a piece whose bedding is its look: the L terrace's layers melt at 14; Jan: "the L rock is kinda too smooth")
RELAX_OF = {'terrace_l': 5, 'terrace_short': 5, 'terrace_long': 5}
DISSOLVE = 9.0     # degrees: faces flatter than this together become one plane
HARD = 42.0        # degrees: edges sharper than this stay sharp
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = ARGS[ARGS.index('--out') + 1] if '--out' in ARGS else os.path.join(ROOT, 'public', 'kit', 'dress')
# (or any other pieces: --names a,b from --from <dir>, written under their own names, each kept to its own count)
if '--names' in ARGS:
    NAMES = ARGS[ARGS.index('--names') + 1].split(',')
SRC = ARGS[ARGS.index('--from') + 1] if '--from' in ARGS else os.path.join(ROOT, 'public', 'kit', 'tripo')
PREFIX = '' if '--from' in ARGS else 'T_'


def apply(ob, kind, **kw):
    m = ob.modifiers.new(kind, kind)
    for k, v in kw.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


for name in NAMES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, name + '.gltf'))
    ob = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    before = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    # (the import's own transform applied first, so the voxel is in the piece's units and the pivot stays)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    size = max(ob.dimensions)
    low = min(v.co.z for v in ob.data.vertices)
    apply(ob, 'REMESH', mode='VOXEL', voxel_size=size * VOXEL)
    # (Laplacian keeps the volume; its foot held where it stands, so it doesn't lift off the ground)
    apply(ob, 'LAPLACIANSMOOTH', iterations=RELAX_OF.get(name, RELAX), lambda_factor=0.8, use_volume_preserve=True, use_normalized=True)
    for v in ob.data.vertices:
        if v.co.z < low:
            v.co.z = low
    apply(ob, 'DECIMATE', decimate_type='DISSOLVE', angle_limit=math.radians(DISSOLVE))
    apply(ob, 'TRIANGULATE')
    tris = len(ob.data.polygons)
    budget = TARGET if not PREFIX == '' else max(300, before)
    if tris > budget:
        apply(ob, 'DECIMATE', decimate_type='COLLAPSE', ratio=budget / tris)
    for p in ob.data.polygons:
        p.use_smooth = True
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.mesh.edges_select_sharp(sharpness=math.radians(HARD))
    bpy.ops.mesh.mark_sharp()
    bpy.ops.object.mode_set(mode='OBJECT')
    wn = ob.modifiers.new('normals', 'WEIGHTED_NORMAL')
    wn.mode, wn.keep_sharp = 'FACE_AREA', True
    ob.data.materials.clear()
    out = os.path.join(OUT, PREFIX + name + '.gltf')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLTF_SEPARATE', use_selection=True, export_materials='NONE',
                              export_texcoords=False, export_yup=True, export_apply=True)
    after = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    print('smoothed', name, before, '->', after)
