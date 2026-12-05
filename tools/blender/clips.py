# R5.6, the figure in 3D (plan.md): the motion. Cuts the clips the figure uses out of Quaternius's Universal Animation
# Library (CC0; art/source/3d/ual, not committed, README beside this file) into one small glb of its skeleton and
# those clips, which the game retargets onto a figure's own bones (src/ui/realtime/fig3d/clips.ts).
#   blender -b --factory-startup -P tools/blender/clips.py
import bpy, os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
UAL = os.path.join(ROOT, 'art', 'source', '3d', 'ual', 'Universal Animation Library[Standard]', 'Unreal-Godot',
                   'UAL1_Standard.glb')
OUT = os.path.join(ROOT, 'public', 'fig3d', 'clips.glb')
KEEP = ['A_TPose', 'Idle_Loop', 'Walk_Loop', 'Walk_Formal_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Sword_Idle',
        'Sword_Attack', 'Punch_Jab', 'Punch_Cross', 'Spell_Simple_Enter', 'Spell_Simple_Idle_Loop',
        'Spell_Simple_Shoot', 'Spell_Simple_Exit', 'Roll', 'Hit_Chest', 'Hit_Head', 'Death01', 'Jump_Start',
        'Jump_Loop', 'Jump_Land']

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=UAL)
for o in list(bpy.data.objects):
    if o.type != 'ARMATURE':
        bpy.data.objects.remove(o, do_unlink=True)
for a in list(bpy.data.actions):
    if a.name not in KEEP:
        bpy.data.actions.remove(a)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=True,
                          export_animation_mode='ACTIONS', export_force_sampling=True, export_optimize_animation_size=True,
                          export_skins=True, export_def_bones=False, export_yup=True)
print('CLIPS', sorted(a.name for a in bpy.data.actions), os.path.getsize(OUT))
