# Plays one of the game's clips (public/fig3d/clips.glb, Quaternius's library) on a base body made by base-import.py,
# baked into an action on its armature, to see the body move in Blender before the game gets it. Both skeletons
# rest in a T-pose facing -Y, so each bone takes the library bone's turn from rest, in world space, as
# src/ui/realtime/fig3d/clips.ts does it in the game (the same bone map, by VRoid's J_Bip_* names).
#   blender -b <body.blend> -P tools/blender/base-clip.py -- <clips.glb> <clip, Walk_Loop> [out.blend] [posture]
# The clip `Stand` is no clip: the body standing, its arms hanging down at its sides.
# A posture (one of POSTURES) is laid over the clip: each bone turned a little in world space, the turn carried to the
# bones under it, so the body stands as the posture says whatever the clip does.
import bpy, sys
import math
from mathutils import Matrix, Quaternion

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

# Postures: degrees about the world's axes (the body faces -Y; about X, less than 0 leans back; about Z, a shoulder
# drawn back is + on the left and - on the right).
POSTURES = {
    # Upright, the chest lifted and out, the head level and high.
    'elegant': {'J_Bip_C_Spine': ('X', -4), 'J_Bip_C_Chest': ('X', -5), 'J_Bip_C_UpperChest': ('X', -4),
                'J_Bip_C_Neck': ('X', 9), 'J_Bip_C_Head': ('X', 4)},  # the head ends level
    # (the shoulders drawn back were tried: they pinch the back with the generator's weights)
    # Straight and easy, the chest barely lifted (Jan, of elegant: "they are puffing their chests too much").
    'natural': {'J_Bip_C_Spine': ('X', -1), 'J_Bip_C_Chest': ('X', -1.5), 'J_Bip_C_UpperChest': ('X', -1),
                'J_Bip_C_Neck': ('X', 2.5), 'J_Bip_C_Head': ('X', 1)},
}
def bake(tgt, clips, clip, name, own={}):
    """Bakes the library's `clip` (from the glb `clips`) onto the armature `tgt` as the action `name`, each bone taking
    the library bone's turn from rest in world space, `own` (bone -> world turn) laid over it and carried down.
    Returns the action and its first and last frame."""
    before = set(bpy.data.objects)
    # (the import moves what was there into its hidden glTF_not_exported collection and hides it: all put back after)
    homes = {o.name: (list(o.users_collection), o.hide_get()) for o in bpy.data.objects}
    # (and with a mesh active, Blender 5.3's import adds its bone-shape icosphere into that mesh)
    active = bpy.context.view_layer.objects.active
    # (a body saved in edit mode shows none of its armature's pose)
    if active and active.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
    for o in bpy.context.selected_objects: o.select_set(False)
    bpy.context.view_layer.objects.active = None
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
    act = bpy.data.actions.new(name)
    tgt.animation_data.action = act
    f0, f1 = (int(x) for x in action.frame_range)
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = f0, f1
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        posed = {}  # target bone -> its armature-space matrix this frame
        off = {}  # target bone -> the posture's turn, its own and those above it
        for b in order:
            off[b.name] = (off[b.parent.name] if b.parent else Quaternion()) @ own.get(b.name, Quaternion())
            rest = b.matrix_local
            rel = (b.parent.matrix_local.inverted() @ rest) if b.parent else rest
            P = posed[b.parent.name] if b.parent else Matrix.Identity(4)
            M = P @ rel
            sname = inv.get(b.name)
            if sname:
                sb, spb = src.data.bones[sname], src.pose.bones[sname]
                r = ((srcw @ spb.matrix).to_quaternion() @ (srcw @ sb.matrix_local).to_quaternion().inverted()
                     @ (tgtw @ rest).to_quaternion())
                r = off[b.name] @ r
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
    for name, (cols, hidden) in homes.items():
        o = bpy.data.objects[name]
        for c in list(o.users_collection):
            if c not in cols: c.objects.unlink(o)
        for c in cols:
            if o.name not in c.objects: c.objects.link(o)
        o.hide_set(hidden)
    bpy.context.view_layer.objects.active = active
    sc.frame_set(f0)
    return act, f0, f1


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:]
    clips, clip = argv[0], argv[1]
    out = argv[2] if len(argv) > 2 and argv[2] != '-' else bpy.data.filepath
    posture = argv[3] if len(argv) > 3 else None

    tgt0 = bpy.data.objects['Armature']
    if posture == 'straight':
        # The spine stood up straight (Jan: "like literally straighten the posture. Not leaning back"): Tripo's rigs lean
        # back (hips to neck ~6 degrees on both bodies), so the lean is measured on this body and turned forward over
        # the spine, and the neck turned back as much, so the head is held as it was.
        h = lambda n: tgt0.matrix_world @ tgt0.data.bones[n].head_local
        d = h('J_Bip_C_Neck') - h('J_Bip_C_Hips')
        lean = -math.degrees(math.atan2(-d.y, d.z))  # degrees back
        POSTURES['straight'] = {'J_Bip_C_Spine': ('X', lean * 0.35), 'J_Bip_C_Chest': ('X', lean * 0.35),
                                'J_Bip_C_UpperChest': ('X', lean * 0.3), 'J_Bip_C_Neck': ('X', -lean)}
        print(f'straight: the spine leaned {lean:.1f} degrees back, turned upright')
    own = {n: Quaternion({'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1)}[a], math.radians(d))
           for n, (a, d) in (POSTURES[posture] if posture else {}).items()}

    tgt = bpy.data.objects['Armature']
    if clip == 'Stand':
        from mathutils import Vector
        for pb in tgt.pose.bones: pb.rotation_mode = 'QUATERNION'
        tgt.animation_data_create()
        act = bpy.data.actions.new(f'Stand{" (" + posture + ")" if posture else ""}')
        tgt.animation_data.action = act
        pbs, w = tgt.pose.bones, tgt.matrix_world
        def aim(name, to):
            bpy.context.view_layer.update()
            b = pbs[name]
            child = {'UpperArm': 'LowerArm', 'LowerArm': 'Hand', 'Hand': 'Middle1'}[name.split('_')[-1]]
            a, c = w @ b.head, w @ pbs[name.rsplit('_', 1)[0] + '_' + child].head
            q = (c - a).normalized().rotation_difference(Vector(to))
            m = b.matrix
            p = m.translation.copy()
            b.matrix = Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ m
        # the posture first, as world turns carried down the chain; the arms are aimed after it, in the world
        for b in tgt.data.bones:
            if b.name in own:
                bpy.context.view_layer.update()
                pb = pbs[b.name]
                m = pb.matrix
                p = m.translation.copy()
                pb.matrix = Matrix.Translation(p) @ own[b.name].to_matrix().to_4x4() @ Matrix.Translation(-p) @ m
        # The arms hanging down at the sides, a little out, the elbows soft (Jan picked it from a test of the arms down,
        # as is and with the collarbones dropped 6 and 12 degrees: "lets do 2. tbh it looks good"). The generator's own
        # arms (base-import.py keeps them, `stand`) are its A-pose: "i dont want their idle pose to be like an A pose".
        import math as _m
        def down(o, f, x):
            o, f = _m.radians(o), _m.radians(f)
            return Vector((x * _m.sin(o), -_m.sin(f), -_m.cos(o) * _m.cos(f))).normalized()
        for s_, x in (('L', 1), ('R', -1)):
            aim(f'J_Bip_{s_}_UpperArm', down(8, 3, x))
            aim(f'J_Bip_{s_}_LowerArm', down(6, 13, x))
            aim(f'J_Bip_{s_}_Hand', down(4, 13, x))
        bpy.context.view_layer.update()
        for pb in pbs:
            pb.keyframe_insert('rotation_quaternion', frame=0)
        bpy.context.scene.frame_start = bpy.context.scene.frame_end = 0
        bpy.ops.wm.save_as_mainfile(filepath=out)
        print(f'Stand{" " + posture if posture else ""}: saved {out}')
        raise SystemExit
    act, f0, f1 = bake(tgt, clips, clip, f'{clip} (retargeted{", " + posture if posture else ""})', own)
    bpy.ops.wm.save_as_mainfile(filepath=out)
    print(f'{clip}: frames {f0}-{f1} baked into "{act.name}", saved {out}')
