# Puts one of the Blender-made clips (R5.17's Rush_Loop and Run_Loop, in anim-rush.py's blend) on a garment's file, so
# garment-spring-check.py can run the garment on the game's own runs. base-clip.py reads only the library's clips.glb.
#   blender -b <garment.blend> -P tools/blender/garment-moves-clip.py -- <clip source.blend> <action> <out.blend>
#   blender -b art/source/3d/garments/black-gold-robe/black-gold-robe.blend -P tools/blender/garment-moves-clip.py -- \
#     art/source/3d/base/anim/rush-f.blend Rush_Loop art/source/3d/garments/black-gold-robe/black-gold-robe-Rush_Loop.blend
# Both files' armatures are basebody-f's (the same J_Bip bones at the same rest), so the action plays as it is. The
# scene runs at the clip's 24 fps over the action's frames.
import bpy, sys

src, name, out = sys.argv[sys.argv.index('--') + 1:]
with bpy.data.libraries.load(src) as (_, dst):
    dst.actions = [name]
act = dst.actions[0]
arm = bpy.data.objects['Armature']
arm.animation_data_create()
arm.animation_data.action = act
if act.slots:                     # Blender 5: an action assigned by script plays only through its slot
    arm.animation_data.action_slot = act.slots[0]
f0, f1 = (int(round(x)) for x in act.frame_range)
sc = bpy.context.scene
sc.frame_start, sc.frame_end = f0, f1
sc.render.fps, sc.render.fps_base = 24, 1
sc.frame_set(f0)
print(f'{name}: frames {f0}-{f1} on {arm.name}')
bpy.ops.wm.save_as_mainfile(filepath=out)
print('saved', out)
