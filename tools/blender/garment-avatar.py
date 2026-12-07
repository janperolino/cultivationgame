# A base body (base-import.py's file) made a Marvelous Designer avatar: posed as garments are draped on it (the
# `straight` posture, base-clip.py's, and Tripo's own arms ~28 degrees out, kept on the armature as `stand`, so cloth
# falls clean and MD's automatic arrangement points take the pose), exported as an OBJ in millimetres (MD's unit)
# with Y up, and the posed body saved beside it for the way back (garment-import.py binds MD's garment in this pose).
# Prints the body's measurements (mm) as JSON for the patterns (tools/md/).
#   blender -b <body.blend> -P tools/blender/garment-avatar.py -- <out.obj> <posed.blend> [tpose]
# With `tpose` the body stays at its rest, the T-pose (Jan's pick for sewing in MD, 2026-12-06): no posture, arms
# straight out; a garment sewn on it binds at rest with nothing to undo.
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-avatar.py -- \
#     art/source/3d/garments/md/basebody-f-avatar.obj art/source/3d/garments/md/basebody-f-avatar.blend
import bpy, sys, math, json
import numpy as np
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:]
out_obj, out_blend = argv[0], argv[1]
TPOSE = len(argv) > 2 and argv[2] == 'tpose'
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
pb = arm.pose.bones
if arm.animation_data:
    arm.animation_data.action = None
for b in pb:
    b.matrix_basis.identity()


def head(n): return arm.matrix_world @ pb[n].head


def turn(name, q):
    bpy.context.view_layer.update()
    m = pb[name].matrix; p = m.translation.copy()
    pb[name].matrix = Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ m


def aim(name, a, b, to):
    bpy.context.view_layer.update()
    turn(name, (head(b) - head(a)).normalized().rotation_difference(Vector(to)))


bpy.context.view_layer.update()
if not TPOSE:
    d = head('J_Bip_C_Neck') - head('J_Bip_C_Hips'); lean = -math.degrees(math.atan2(-d.y, d.z))
    for n, f in (('J_Bip_C_Spine', .35), ('J_Bip_C_Chest', .35), ('J_Bip_C_UpperChest', .3), ('J_Bip_C_Neck', -1)):
        turn(n, Quaternion((1, 0, 0), math.radians(lean * f)))
    for s in 'LR':
        for a, b in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand'), ('Hand', 'Middle1')):
            aim(f'J_Bip_{s}_{a}', f'J_Bip_{s}_{a}', f'J_Bip_{s}_{b}', arm['stand'][f'J_Bip_{s}_{a}'])
bpy.context.view_layer.update()
# the pose kept as an action, so the posed file holds it
for b in pb: b.rotation_mode = 'QUATERNION'
arm.animation_data_create(); arm.animation_data.action = bpy.data.actions.new('MD avatar pose')
for b in pb: b.keyframe_insert('rotation_quaternion', frame=0)

# --- measurements (mm), from the posed skin
dg = bpy.context.evaluated_depsgraph_get()
V = np.array([(body.matrix_world @ v.co)[:] for v in body.evaluated_get(dg).data.vertices])
names = {g.index: g.name for g in body.vertex_groups}
dom = np.array([max(((x.weight, names[x.group]) for x in v.groups), default=(0, ''))[1] for v in body.data.vertices])
trunk = ~np.array([any(k in n for k in ('Arm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')) for n in dom])


def girth(z, mask=trunk, half=0.006):
    P = V[mask & (np.abs(V[:, 2] - z) < half)][:, :2]
    if len(P) < 3: return 0.0
    from scipy.spatial import ConvexHull  # noqa (Blender ships scipy? fall back below)
    h = ConvexHull(P); return float(h.area)  # 2D hull: area is the perimeter


def girth_np(z, mask=trunk, half=0.006):
    P = V[mask & (np.abs(V[:, 2] - z) < half)][:, :2]
    if len(P) < 3: return 0.0
    c = P.mean(0); ang = np.arctan2(*(P - c).T[::-1]); bins = np.linspace(-math.pi, math.pi, 73)
    pts = []
    for a0, a1 in zip(bins[:-1], bins[1:]):
        sel = P[(ang >= a0) & (ang < a1)]
        if len(sel): pts.append(sel[np.argmax(np.linalg.norm(sel - c, axis=1))])
    pts = np.array(pts); return float(np.linalg.norm(np.roll(pts, -1, 0) - pts, axis=1).sum())


try:
    import scipy  # noqa
except ImportError:
    girth = girth_np
H = lambda n: np.array(head(n)[:])
L, R = 'J_Bip_L_', 'J_Bip_R_'
hips = H('J_Bip_C_Hips'); neck = H('J_Bip_C_Neck'); sh_l = H(L + 'UpperArm'); sh_r = H(R + 'UpperArm')
knee = (H(L + 'LowerLeg') + H(R + 'LowerLeg')) / 2
chest_z = float(H('J_Bip_C_UpperChest')[2]); waist_z = float(H('J_Bip_C_Spine')[2] + 0.03); hip_z = float(hips[2] - 0.06)
upper = V[np.array([n.endswith('L_UpperArm') for n in dom])]
ax = (H(L + 'LowerArm') - sh_l); ax /= np.linalg.norm(ax)
q = upper - sh_l; t = q @ ax; rad = np.linalg.norm(q - np.outer(t, ax), axis=1)
m = {
    'height': float(V[:, 2].max()) * 1000,
    'neck_z': float(neck[2]) * 1000, 'shoulder_z': float((sh_l[2] + sh_r[2]) / 2) * 1000,
    'shoulder_span': float(np.linalg.norm(sh_l - sh_r)) * 1000,
    'chest_z': chest_z * 1000, 'chest': girth(chest_z) * 1000,
    'waist_z': waist_z * 1000, 'waist': girth(waist_z) * 1000,
    'hip_z': hip_z * 1000, 'hip': girth(hip_z) * 1000,
    'knee_z': float(knee[2]) * 1000, 'mid_thigh_z': float((hip_z + knee[2]) / 2) * 1000,
    'arm_length': float(np.linalg.norm(H(L + 'LowerArm') - sh_l) + np.linalg.norm(H(L + 'Hand') - H(L + 'LowerArm'))) * 1000,
    'upper_arm_girth': float(2 * math.pi * np.percentile(rad, 90)) * 1000,
    'armpit_z': float(sh_l[2] - 0.08) * 1000,
    'arm_angle_deg': float(math.degrees(math.acos(max(-1.0, min(1.0, -ax[2]))))),
}
print('MEASURE ' + json.dumps({k: round(v, 1) for k, v in m.items()}))

# --- the OBJ: the posed skin only, mm, Y up; Blender's -Y (her front) becomes +Z, where MD's avatars face
for o in bpy.data.objects: o.select_set(o is body)
bpy.context.view_layer.objects.active = body
bpy.ops.wm.obj_export(filepath=out_obj, export_selected_objects=True, apply_modifiers=True, export_uv=True,
                      export_normals=True, export_materials=False, global_scale=1000.0,
                      forward_axis='NEGATIVE_Z', up_axis='Y')
bpy.ops.wm.save_as_mainfile(filepath=out_blend)
print('avatar', out_obj, 'posed body', out_blend)
