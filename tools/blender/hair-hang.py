# Lets a hairstyle's long hair hang in a clip (base-clip.py's file), as the game's spring bones would settle it: each
# J_Sec_Hair chain falls from where the head holds its root in the direction it hangs at rest (down the back), each
# joint pushed back off the body (the back, the hips, an arm swung behind) to a hair's thickness. No swing or lag: a still, settled hang every frame, baked into the
# clip's action. base-clip.py leaves the chains as the head holds them, so the hair swings with the head as one stiff
# piece (and with the `straight` posture, which brings the head forward, into the hips).
#   blender -b <body-hair-clip.blend> -P tools/blender/hair-hang.py -- [clearance m, 0.036]
import bpy, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
R = float(argv[0]) if argv else 0.036

sc = bpy.context.scene
arm, body = bpy.data.objects['Armature'], bpy.data.objects['Body']
W = arm.matrix_world
chains = {}
for b in arm.data.bones:
    if b.name.startswith('J_Sec_Hair'):
        chains.setdefault(b.name.rsplit('_', 1)[0], []).append(b.name)
for c in chains.values():
    c.sort()
rest = {n: ((W @ arm.data.bones[n].tail_local) - (W @ arm.data.bones[n].head_local)) for c in chains.values() for n in c}
pbs = arm.pose.bones
for c in chains.values():
    for n in c:
        pbs[n].rotation_mode = 'QUATERNION'
act = arm.animation_data.action


def push_out(bvh, p, back):
    """Pushes p along `back` (away from the body's back, or for a chain in front, away from its chest) until it is
    R clear of whatever is nearer the body (the back, the hips, an arm swung behind): hair drapes over the body,
    never sideways off a shoulder."""
    o = p + back * 0.6
    hit = bvh.ray_cast(o, -back, 0.9)[0]
    if hit is None:
        return p
    gap = (p - hit).dot(back)
    return p + back * (R - gap) if gap < R else p


hips = arm.data.bones['J_Bip_C_Hips']
ref = (W @ arm.data.bones['J_Bip_C_UpperChest'].head_local).y
behind = {c[0]: (W @ arm.data.bones[c[0]].head_local).y > ref for c in chains.values()}  # the body faces -Y


for f in range(sc.frame_start, sc.frame_end + 1):
    sc.frame_set(f)
    for c in chains.values():  # from the head's hold: the chain as it hangs at rest
        for n in c:
            pbs[n].rotation_quaternion = (1, 0, 0, 0)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    be = body.evaluated_get(dg)
    m = be.to_mesh()
    bvh = BVHTree.FromPolygons([be.matrix_world @ v.co for v in m.vertices], [p.vertices[:] for p in m.polygons])
    be.to_mesh_clear()
    # the body's back, as the hips face this frame
    turn = (W @ pbs['J_Bip_C_Hips'].matrix).to_quaternion() @ (W @ hips.matrix_local).to_quaternion().inverted()
    back = turn @ Vector((0, 1, 0))
    for c in chains.values():
        j = W @ pbs[c[0]].head
        # a chain hanging in front (locks at the face) is pushed forward, off the chest, not back
        way = back if behind[c[0]] else -back
        for n in c:
            want = push_out(bvh, j + rest[n], way)
            want = j + (want - j).normalized() * rest[n].length
            want = push_out(bvh, want, way)
            want = j + (want - j).normalized() * rest[n].length
            # turn the bone, in the world, about its head, to point at `want`
            bpy.context.view_layer.update()
            pb = pbs[n]
            h, t = W @ pb.head, W @ pb.tail
            q = (t - h).normalized().rotation_difference((want - h).normalized())
            M = W @ pb.matrix
            p = M.translation.copy()
            pb.matrix = W.inverted() @ (Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ M)
            bpy.context.view_layer.update()
            j = W @ pb.tail
            pb.keyframe_insert('rotation_quaternion', frame=f)
sc.frame_set(sc.frame_start)
bpy.ops.wm.save_mainfile()
print(f'hair hung on frames {sc.frame_start}-{sc.frame_end}: {", ".join(chains)}, {R * 1000:.0f} mm off the body')
