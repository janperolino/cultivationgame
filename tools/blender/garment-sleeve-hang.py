# Hangs a Tripo garment's loose sleeves (bells, hanging sleeves modelled on a T-pose mannequin) from her arms lowered,
# so they hang toward the ground as cloth does, before the fit and the bind (the README's rule: build or fit loose
# sleeves with the arms down, or their drape swings round into her body when the arms come down). On a fit file from
# garment-tripo-start.py, whose arms are posed to the sleeves' slope:
#   blender -b <fit.blend> -P tools/blender/garment-sleeve-hang.py -- <out fit.blend> [key=value ...]
# Each sleeve vertex is taken as hung from the point of the arm's line it lies beside (`t`, metres from the shoulder
# joint, along the arm) at an offset across it (its distance off the line, `r`). Her arms are posed `angle` degrees
# from straight down (straight, a touch forward, as garment_lib.pose_arms); each vertex goes to the same point of the
# lowered arm's line, its offset turned with the arm near the arm (closer than `near`: the sleeve's top, round the arm,
# keeps its shape on it) and not turned at all past `far` (the drape keeps hanging straight down), slerped between.
# `sleeves=<part>,...` (default SleeveL,SleeveR) are hung so; `ride=<part>,...` (ornaments on the sleeves) go with the
# sleeve on their side the same way. Her left is +X.
# `lining=<m>`: each sleeve gets a lining, named SleeveLining<L|R> (so garment-bind.py puts it on that arm), coloured
# apart by garment-colours.py: the sleeve's faces turned to face out (away from the arm), the lining a copy facing in,
# that far inside. Give both colours names with `OneSided` in them: tools/fig3d-vrm.py then draws them one-sided, so
# from outside only the sleeve shows and from inside only the lining. (Two-sided, the pink robe's way, a lining 3 mm
# inside Tripo's coarse, folded bell came through the white in dark specks wherever a fold turned.)
# Each hung vertex keeps where it hung from as the point attributes `_hang_t` and `_hang_r` (0 elsewhere), for
# garment-sleeve-chains.py, which hangs the bells on spring chains by them and then removes them.
import bpy, bmesh, sys, os, math, numpy as np
from mathutils import Vector, Quaternion
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0])
O = dict(angle=45.0, near=0.06, far=0.2, lining=0.0)
LISTS = dict(sleeves='SleeveL,SleeveR', ride='')
for kv in argv[1:]:
    k, v = kv.split('=', 1)
    if k in LISTS: LISTS[k] = v
    else: O[k] = float(v)
SLEEVES = [x for x in LISTS['sleeves'].split(',') if x]; RIDE = [x for x in LISTS['ride'].split(',') if x]
if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
arm = bpy.data.objects['Armature']; W = arm.matrix_world
H = lambda n: W @ arm.pose.bones[n].head


def line(s):
    bpy.context.view_layer.update()
    a0, a1 = H(f'J_Bip_{s}_UpperArm'), H(f'J_Bip_{s}_Hand')
    return a0, (a1 - a0).normalized()


side = lambda o: 'L' if sum((o.matrix_world @ v.co).x for v in o.data.vertices) > 0 else 'R'
before = {s: line(s) for s in 'LR'}
gl.pose_arms(arm, {'UpperArm': O['angle'], 'LowerArm': O['angle'], 'Hand': O['angle']})
after = {s: line(s) for s in 'LR'}


def ss(x):
    x = min(max(x, 0.0), 1.0); return x * x * (3 - 2 * x)


linings = []
for nm in SLEEVES + RIDE:
    o = bpy.data.objects[nm]; s = side(o)
    o.data.transform(o.matrix_world); o.matrix_world.identity()
    (a0, d0), (b0, d1) = before[s], after[s]
    q = d0.rotation_difference(d1); I = Quaternion()
    me = o.data; ts, rs = [], []
    if nm in SLEEVES and O['lining']:      # the sleeve facing out, its lining facing in (from the sleeve unhung)
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.normal_update()
        out_ = 0.0
        for v in bm.verts:
            t = (v.co - a0).dot(d0); o_ = v.co - (a0 + d0 * t)
            if o_.length < 0.12: out_ += v.normal.dot(o_.normalized())
        if out_ < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.normal_update()
        bm.to_mesh(me)                       # the sleeve, facing away from the arm
        bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.normal_update()
        for v in bm.verts: v.co = v.co + v.normal * O['lining']     # (normals now point in)
        lm = bpy.data.meshes.new(f'SleeveLining{s}'); bm.to_mesh(lm); bm.free()
        for m in me.materials: lm.materials.append(m)
        lo = bpy.data.objects.new(f'SleeveLining{s}', lm); bpy.context.collection.objects.link(lo)
        linings.append((lo, s)); print(f'{nm}: lining {O["lining"] * 1000:.0f} mm inside ({len(lm.vertices)} vertices)')
    for v in me.vertices:
        t = (v.co - a0).dot(d0); off = v.co - (a0 + d0 * t); r = off.length
        w = ss((r - O['near']) / (O['far'] - O['near']))
        v.co = b0 + d1 * t + I.slerp(q, 1 - w) @ off
        ts.append(t); rs.append(r)
    me.update()
    for k, vals in (('_hang_t', ts), ('_hang_r', rs)):
        at = me.attributes.get(k) or me.attributes.new(k, 'FLOAT', 'POINT'); at.data.foreach_set('value', vals)
    print(f'{nm} ({s}): {len(ts)} vertices hung from {min(ts):.2f}-{max(ts):.2f} m along the arm, '
          f'up to {max(rs):.2f} m off it')
for lo, s in linings:                       # hung like its sleeve (it was copied before the sleeve moved)
    (a0, d0), (b0, d1) = before[s], after[s]
    q = d0.rotation_difference(d1); I = Quaternion(); me = lo.data; ts, rs = [], []
    for v in me.vertices:
        t = (v.co - a0).dot(d0); off = v.co - (a0 + d0 * t); r = off.length
        w = ss((r - O['near']) / (O['far'] - O['near']))
        v.co = b0 + d1 * t + I.slerp(q, 1 - w) @ off; ts.append(t); rs.append(r)
    me.update()
    for k, vals in (('_hang_t', ts), ('_hang_r', rs)):
        at = me.attributes.get(k) or me.attributes.new(k, 'FLOAT', 'POINT'); at.data.foreach_set('value', vals)
print(f'arms {O["angle"]:.0f} deg from straight down')
bpy.ops.wm.save_as_mainfile(filepath=OUT); print('saved', OUT)
