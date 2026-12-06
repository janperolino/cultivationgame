# Pushes a hairpiece (`Hair`, on a base body's skeleton) out of the body at rest: every hair vertex inside the body,
# or nearer its skin than a gap, moved out along the skin's normal, the move spread to its neighbours so locks bend
# round the shoulders and chest instead of kinking. For a piece moved or scaled after hair-fit.py (which clears only
# the head). Inside is judged by ray parity, as hair-check.py does (Tripo's skin has faces turned the wrong way).
#   blender -b <body-hair.blend> -P tools/blender/hair-clear.py -- [gap mm, 4]
import bpy, bmesh, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
GAP = (float(argv[0]) if argv else 4) / 1000
arm, body, hair = bpy.data.objects['Armature'], bpy.data.objects['Body'], bpy.data.objects['Hair']
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
be = body.evaluated_get(dg)
m = be.to_mesh()
bvh = BVHTree.FromPolygons([be.matrix_world @ v.co for v in m.vertices], [p.vertices[:] for p in m.polygons])
be.to_mesh_clear()
RAYS = [Vector(d).normalized() for d in ((0.13, 0.29, 1), (0.31, -0.11, -1), (1, 0.21, 0.07), (-0.17, 1, 0.23), (-1, -0.3, 0.1))]


def enclosed(p):
    votes = 0
    for d in RAYS:
        o, k = p.copy(), 0
        while True:
            hit = bvh.ray_cast(o, d, 3.0)
            if hit[0] is None:
                break
            k += 1
            o = hit[0] + d * 1e-5
        votes += k % 2
    return votes >= 3


me = hair.data
M = hair.matrix_world
Mi = M.inverted()
bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
need = {}
tail = me.attributes.get('hair_tail')  # a ponytail on its own chain hangs clear by its bend, and is left alone
tailv = {i for i in range(len(me.vertices)) if tail and tail.data[i].value}
for v in bm.verts:
    if v.index in tailv:
        continue
    p = M @ v.co
    loc, n, i, d = bvh.find_nearest(p, 0.08)
    if loc is None:
        continue
    inside = enclosed(p)
    sd = -d if inside else d
    if sd < GAP:
        if inside and (p - loc).dot(n) > 0:
            n = -n  # a face turned the wrong way
        need[v.index] = n * (GAP - sd)
disp = {i: d.copy() for i, d in need.items()}
for _ in range(10):
    nxt = {}
    for i, d in disp.items():
        for e in bm.verts[i].link_edges:
            if e.other_vert(bm.verts[i]).index in tailv:
                continue
            nxt.setdefault(e.other_vert(bm.verts[i]).index, []).append(d)
    disp = {j: sum(ds, Vector()) / max(len(ds), 2) for j, ds in nxt.items()}
    for i, d in need.items():
        if i not in disp or disp[i].length < d.length:
            disp[i] = d
R = Mi.to_3x3()
for i, d in disp.items():
    bm.verts[i].co += R @ d
bm.to_mesh(me)
bm.free()
me.update()
bpy.ops.wm.save_mainfile()
print(f'hair cleared of the body: {len(need)} vertices inside or within {GAP * 1000:.0f} mm, {len(disp)} moved')
