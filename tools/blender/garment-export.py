# A rigged garment (garment-rig.py's file) exported without the body: the skeleton and the garment's mesh at rest,
# turned to face as VRM 0 does, as base-export.py does a body, for tools/fig3d-vrm.py to make a VRM the wardrobe
# reads (R5.8's wardrobe.ts binds a piece's meshes to the wearer's bones of the same names and picks a piece by
# fragments of its materials' names: <Name>_<Part>_CLOTH).
#   blender -b <garment.blend> -P tools/blender/garment-export.py -- <out.glb>
#   python tools/fig3d-vrm.py <out.glb> art/source/3d/vroid/female.vrm public/fig3d/<garment>.vrm <garment>
import bpy, sys, math
from mathutils import Matrix

out = sys.argv[sys.argv.index('--') + 1]
arm = bpy.data.objects['Armature']
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.data.objects.remove(bpy.data.objects['Body'])
worn = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent is arm]
for o in worn:  # parented with the armature's inverse: keep where they are, then turn all together
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
for o in [arm] + worn:
    o.matrix_world = Matrix.Rotation(math.pi, 4, 'Z') @ o.matrix_world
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
print('exported', out, [o.name for o in worn])
