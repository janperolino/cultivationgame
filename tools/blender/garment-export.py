# A rigged garment (garment-rig.py's or garment-rig-<name>.py's file) exported without the body: the skeleton and the
# garment's mesh at rest, turned to face as VRM 0 does, as base-export.py does a body, for tools/fig3d-vrm.py to make
# a VRM the wardrobe reads (R5.8's wardrobe.ts binds a piece's meshes to the wearer's bones of the same names and
# picks a piece by fragments of its materials' names: <Name>_<Part>_CLOTH).
# A garment with spring bones (its armature's 'springs': chains and colliders, from garment-rig-<name>.py) also gets
# <out>.springs.json beside the glb, in glTF's terms, which fig3d-vrm.py writes into the VRM's secondaryAnimation.
#   blender -b <garment.blend> -P tools/blender/garment-export.py -- <out.glb> [body]
# (`body`: the body wearing it, one file, to look at and to try in the game with its springs running)
#   python tools/fig3d-vrm.py <out.glb> art/source/3d/vroid/female.vrm public/fig3d/<garment>.vrm <garment>
import bpy, sys, math, json, os
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
out = os.path.abspath(argv[0]); with_body = 'body' in argv[1:]
arm = bpy.data.objects['Armature']
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
springs = json.loads(arm['springs']) if 'springs' in arm.keys() else None
if not with_body: bpy.data.objects.remove(bpy.data.objects['Body'])
worn = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent is arm]
for o in worn:  # parented with the armature's inverse: keep where they are, then turn all together
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
turn = Matrix.Rotation(math.pi, 4, 'Z')
for o in [arm] + worn:
    o.matrix_world = turn @ o.matrix_world
objs = [arm] + worn
with bpy.context.temp_override(object=arm, active_object=arm, selected_objects=objs, selected_editable_objects=objs):
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
for o in worn:
    o.parent = arm; o.matrix_parent_inverse.identity()
for o in bpy.data.objects:
    o.select_set(o in objs)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_skins=True,
                          export_morph=True, export_yup=True, export_cameras=False, export_lights=False,
                          use_selection=True)
sp_path = out.rsplit('.', 1)[0] + '.springs.json'
if springs:
    gl = lambda v: [v.x, v.z, -v.y]                    # Blender's world (turned) to glTF's: +Y up, -Z forward
    cols = []
    for c in springs['colliders']:
        h = arm.matrix_world @ arm.data.bones[c['bone']].head_local   # the node's place; bones rest unturned
        cols.append({**{k: v for k, v in c.items() if k != 'center'},
                     'offset': [round(x, 5) for x in gl(turn @ Vector(c['center']) - h)]})
    json.dump({'springs': springs['springs'], 'colliders': cols}, open(sp_path, 'w'), indent=1)
elif os.path.exists(sp_path):
    os.remove(sp_path)
print('exported', out, [o.name for o in worn], f'and {sp_path}' if springs else '(no spring bones)')
