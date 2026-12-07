# Swings a hairpiece's long rigid locks clear of the body, each whole (hair3's side locks, made by Tripo for a flatter
# chest, hung through hers, and hair-clear.py's push-out pressed them flat on it): a lock is the head's hair (not the
# tail) below the jaw, on one side of the face, its islands together; it turns about its top, forward and out, by the
# least angle that leaves none of it inside the body or within `GAP` of the skin. Its shape is kept, so run it before
# hair-clear.py, which then has only stray bits left to push.
#   blender -b <body-hair.blend> -P tools/blender/hair-swing.py
import bpy, bmesh, math
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

GAP = 0.004
arm, hair, body = bpy.data.objects['Armature'], bpy.data.objects['Hair'], bpy.data.objects['Body']
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
skin = BVHTree.FromObject(body, dg)
chin = (arm.matrix_world @ arm.data.bones['J_Bip_C_Head'].head_local).z + 0.01
M, Mi = hair.matrix_world, hair.matrix_world.inverted()
me = hair.data
tail = me.attributes.get('hair_tail')
bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
ws = [M @ v.co for v in bm.verts]
rig = [not (tail and tail.data[i].value) for i in range(len(ws))]

# the head's islands that hang below the jaw, by side
seen, locks = set(), {1: [], -1: []}
for v in bm.verts:
    if v.index in seen or not rig[v.index]:
        continue
    st, comp = [v], []
    seen.add(v.index)
    while st:
        x = st.pop()
        comp.append(x.index)
        for e in x.link_edges:
            o = e.other_vert(x)
            if o.index not in seen and rig[o.index]:
                seen.add(o.index)
                st.append(o)
    low = min(ws[i].z for i in comp)
    cx = sum(ws[i].x for i in comp) / len(comp)
    if low < chin - 0.05 and abs(cx) > 0.03:
        locks[1 if cx > 0 else -1].append(comp)


def bad(pts):
    n = 0
    for p in pts:
        hit, nor, _, d = skin.find_nearest(p)
        if hit is not None and (d < GAP or (p - hit).dot(nor) < 0):
            n += 1
    return n


for s, comps in locks.items():
    idx = [i for c in comps for i in c]
    if not idx:
        continue
    top = max(ws[i].z for i in idx)
    knot = [ws[i] for i in idx if ws[i].z > top - 0.03]
    pivot = sum(knot, Vector()) / len(knot)
    below = [i for i in idx if ws[i].z < pivot.z - 0.02]  # (the top sits on the scalp: it may touch)
    best = None
    for fwd in range(0, 46, 3):
        for out in range(0, 31, 3):
            R = Matrix.Rotation(math.radians(-s * out), 4, 'Y') @ Matrix.Rotation(math.radians(-fwd), 4, 'X')
            T = Matrix.Translation(pivot) @ R @ Matrix.Translation(-pivot)
            n = bad([T @ ws[i] for i in below[::3]])
            score = (n > 2, n, fwd * fwd + out * out)
            if best is None or score < best[0]:
                best = (score, fwd, out, T)
    (_, n, _), fwd, out, T = best
    for i in idx:
        bm.verts[i].co = Mi @ (T @ ws[i])
    print(f'lock on her {"left" if s > 0 else "right"}: {len(comps)} islands, {len(idx)} vertices, swung {fwd} degrees '
          f'forward and {out} out about its top; {n} of every third vertex below it still at the skin')
bm.to_mesh(me)
bm.free()
me.update()
bpy.ops.wm.save_mainfile()
