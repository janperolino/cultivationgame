# A base body (base-import.py's file) exported as a plain glb at rest (the T-pose), no motion, for tools/fig3d-vrm.py
# to make the game's VRM. Turned to face +Y first (glTF's -Z), as VRM 0 and VRoid's models face: the game turns a
# VRM 0 round to face it, so one exported facing Blender's front stood with its back to the eye and its left and right
# swapped (the arms went up on the idle).
#   blender -b <body.blend> -P tools/blender/base-export.py -- <out.glb>
import bpy, sys
out = sys.argv[sys.argv.index('--') + 1]
arm = bpy.data.objects['Armature']
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
import math
body = bpy.data.objects['Body']
from mathutils import Matrix
arm.matrix_world = Matrix.Rotation(math.pi, 4, "Z") @ arm.matrix_world
for o in bpy.data.objects: o.select_set(o in (arm, body))
bpy.context.view_layer.objects.active = arm
with bpy.context.temp_override(window=bpy.context.window_manager.windows[0], object=arm, active_object=arm,
                               selected_objects=[arm, body], selected_editable_objects=[arm, body]):
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_skins=True,
                          export_morph=True, export_yup=True, export_cameras=False, export_lights=False)
print('exported', out)
