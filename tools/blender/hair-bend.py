# Bends a hair chunk's chain back at rest (Jan: "maybe give it an inherent bend backwards?"): each bone of
# J_Sec_Hair<n> turned back about the body's left-right axis (its first by `a`, each after by `b` more, in degrees),
# the hair baked in the bent shape and the bent bones made its rest, so the spring bones hold the hair streamed back
# and swing it from there. Run after hair-chunks.py; run hair-clear.py after if a bend brings hair to the body.
#   blender -b <body-hair.blend> -P tools/blender/hair-bend.py -- [a, 25] [b, 20] [chain, 1]
import bpy, sys, math
from mathutils import Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
A = float(argv[0]) if argv else 25
Bd = float(argv[1]) if len(argv) > 1 else 20
CH = argv[2] if len(argv) > 2 else '1'

arm, hair = bpy.data.objects['Armature'], bpy.data.objects['Hair']
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
names = sorted(b.name for b in arm.data.bones if b.name.startswith(f'J_Sec_Hair{CH}_'))
assert names, f'no chain J_Sec_Hair{CH}'
W = arm.matrix_world
# turn each bone back in the world (+Y is behind the body), about its own head, its children carried with it
for k, n in enumerate(names):
    bpy.context.view_layer.update()
    pb = arm.pose.bones[n]
    M = W @ pb.matrix
    p = M.translation.copy()
    turn = Matrix.Rotation(math.radians(A if k == 0 else Bd), 4, 'X')
    pb.matrix = W.inverted() @ (Matrix.Translation(p) @ turn @ Matrix.Translation(-p) @ M)
bpy.context.view_layer.update()
posed = {n: (arm.pose.bones[n].head.copy(), arm.pose.bones[n].tail.copy()) for n in names}
# the hair as it is now, baked
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(hair.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
# (the evaluated mesh is in the hair's own space, its armature's deformation in it)
old = hair.data
mats = list(old.materials)
hair.data = me
me.name = 'Hair'
for i, m in enumerate(mats):
    if i < len(me.materials):
        me.materials[i] = m
bpy.data.meshes.remove(old)
# the bent bones made the rest
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
win = bpy.context.window_manager.windows[0] if bpy.context.window_manager.windows else None
for o in bpy.context.view_layer.objects:
    o.select_set(o == arm)
bpy.context.view_layer.objects.active = arm
with bpy.context.temp_override(window=win, object=arm, active_object=arm):
    bpy.ops.object.mode_set(mode='EDIT')
    for n in names:
        eb = arm.data.edit_bones[n]
        eb.head, eb.tail = posed[n]
    bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.wm.save_mainfile()
g = hair.vertex_groups.get(names[0])
held = sum(1 for v in me.vertices for e in v.groups if g and e.group == g.index)
assert held, 'the bake lost the weights'
print(f'J_Sec_Hair{CH} bent back {A:g} then {Bd:g} degrees a bone, baked into the hair and its rest')
