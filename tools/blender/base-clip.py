# Plays one of the game's clips (public/fig3d/clips.glb, Quaternius's library) on a base body made by base-import.py,
# baked into an action on its armature, to see the body move in Blender before the game gets it. Both skeletons
# rest in a T-pose facing -Y, so each bone takes the library bone's turn from rest, in world space, as
# src/ui/realtime/fig3d/clips.ts does it in the game (the same bone map, by VRoid's J_Bip_* names).
#   blender -b <body.blend> -P tools/blender/base-clip.py -- <clips.glb> <clip, Walk_Loop> [out.blend]
import bpy, sys
from mathutils import Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
clips, clip = argv[0], argv[1]
out = argv[2] if len(argv) > 2 else bpy.data.filepath

# clips.ts's map, library bone -> VRM humanoid, written straight to VRoid's names.
MAP = {'pelvis': 'C_Hips', 'spine_01': 'C_Spine', 'spine_02': 'C_Chest', 'spine_03': 'C_UpperChest',
       'neck_01': 'C_Neck', 'Head': 'C_Head'}
for s, S in (('l', 'L'), ('r', 'R')):
    MAP.update({f'clavicle_{s}': f'{S}_Shoulder', f'upperarm_{s}': f'{S}_UpperArm', f'lowerarm_{s}': f'{S}_LowerArm',
                f'hand_{s}': f'{S}_Hand', f'thigh_{s}': f'{S}_UpperLeg', f'calf_{s}': f'{S}_LowerLeg',
                f'foot_{s}': f'{S}_Foot', f'ball_{s}': f'{S}_ToeBase'})
    for i in (1, 2, 3):
        MAP[f'thumb_0{i}_{s}'] = f'{S}_Thumb{i}'
        for f, F in (('index', 'Index'), ('middle', 'Middle'), ('ring', 'Ring'), ('pinky', 'Little')):
            MAP[f'{f}_0{i}_{s}'] = f'{S}_{F}{i}'
MAP = {k: 'J_Bip_' + v for k, v in MAP.items()}

tgt = bpy.data.objects['Armature']
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=clips)
new = [o for o in bpy.data.objects if o not in before]
src = next(o for o in new if o.type == 'ARMATURE')
action = bpy.data.actions[clip]
src.animation_data_create(); src.animation_data.action = action
for o in new: o.hide_set(True); o.hide_render = True

inv = {v: k for k, v in MAP.items()}
order = [b for b in tgt.data.bones]  # parents come before children
for pb in tgt.pose.bones: pb.rotation_mode = 'QUATERNION'
srcw, tgtw = src.matrix_world, tgt.matrix_world
src_hips0 = (srcw @ src.data.bones['pelvis'].matrix_local).translation
tgt_hips0 = (tgtw @ tgt.data.bones['J_Bip_C_Hips'].matrix_local).translation
scale = tgt_hips0.z / src_hips0.z

tgt.animation_data_create()
act = bpy.data.actions.new(f'{clip} (retargeted)')
tgt.animation_data.action = act
f0, f1 = (int(x) for x in action.frame_range)
sc = bpy.context.scene
sc.frame_start, sc.frame_end = f0, f1
for f in range(f0, f1 + 1):
    sc.frame_set(f)
    posed = {}  # target bone -> its armature-space matrix this frame
    for b in order:
        rest = b.matrix_local
        rel = (b.parent.matrix_local.inverted() @ rest) if b.parent else rest
        P = posed[b.parent.name] if b.parent else Matrix.Identity(4)
        M = P @ rel
        sname = inv.get(b.name)
        if sname:
            sb, spb = src.data.bones[sname], src.pose.bones[sname]
            r = ((srcw @ spb.matrix).to_quaternion() @ (srcw @ sb.matrix_local).to_quaternion().inverted()
                 @ (tgtw @ rest).to_quaternion())
            loc = M.translation
            if b.name == 'J_Bip_C_Hips':
                loc = tgtw.inverted() @ (tgt_hips0 + ((srcw @ spb.matrix).translation - src_hips0) * scale)
            M = Matrix.LocRotScale(loc, (tgtw.to_quaternion().inverted() @ r), None)
        posed[b.name] = M
        pb = tgt.pose.bones[b.name]
        pb.matrix_basis = (P @ rel).inverted() @ M
        pb.keyframe_insert('rotation_quaternion', frame=f)
        if b.name == 'J_Bip_C_Hips':
            pb.keyframe_insert('location', frame=f)
for o in new:
    bpy.data.objects.remove(o)
sc.frame_set(f0)
bpy.ops.wm.save_as_mainfile(filepath=out)
print(f'{clip}: frames {f0}-{f1} baked into "{act.name}", saved {out}')
