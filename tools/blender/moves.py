# R5.17: the clips made in Blender, into the game. Exports the J_Bip armature of the opened blend (a base body's, as
# anim-<clip>.py left it) with every authored clip, from it and from any other blends given, to
# public/fig3d/moves.glb: the bench's counterpart to clips.py's clips.glb, which src/ui/realtime/fig3d/clips.ts loads
# beside it and retargets the same way (each bone's turn from rest, the VRM humanoid's names for VRoid's).
#   blender -b art/source/3d/base/anim/rush-f.blend -P tools/blender/moves.py -- public/fig3d/moves.glb [more.blend ...]
# An authored clip is an action named as the game calls it; the bench's own copies, `<clip> (scripted)` and
# `<clip> (retargeted)`, stay behind. Only the J_Bip bones a clip keys are written (never hair, J_Sec_* or skirts).
import bpy, sys, os

argv = sys.argv[sys.argv.index('--') + 1:]
out, more = argv[0], argv[1:]


def authored(name):
    return '(' not in name and not name.startswith('Stand')


for path in more:
    with bpy.data.libraries.load(path) as (src, dst):
        dst.actions = [a for a in src.actions if authored(a) and a not in bpy.data.actions]
arm = bpy.data.objects['Armature']
if bpy.context.object and bpy.context.object.mode != 'OBJECT':
    bpy.ops.object.mode_set(mode='OBJECT')
for o in list(bpy.data.objects):
    if o is not arm: bpy.data.objects.remove(o)
for a in list(bpy.data.actions):
    if not authored(a.name):
        bpy.data.actions.remove(a)
    else:
        a.use_fake_user = True
        # (only the bones' turns and the hips' place: nothing else rides along)
        for layer in a.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for fc in list(bag.fcurves):
                        if not fc.data_path.startswith('pose.bones["J_Bip_'): bag.fcurves.remove(fc)
names = sorted(a.name for a in bpy.data.actions)
arm.animation_data_create()
arm.animation_data.action = None
for o in bpy.context.selected_objects: o.select_set(False)
arm.hide_set(False)
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animations=True,
                          export_animation_mode='ACTIONS', export_force_sampling=True,
                          export_optimize_animation_size=True, export_skins=True, export_def_bones=False,
                          export_yup=True)
print('MOVES', names, os.path.getsize(out))
