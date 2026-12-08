# Rigs a garment fitted by garment-fit.py on the body's own skeleton: weights carried over from the body, fixed
# where carrying them fails, the garment brought back to the T-pose rest and joined into one mesh on `Armature`.
#   blender -b <fit.blend> -P tools/blender/archive/garment-rig.py -- <out.blend> <Name> [Part=r,g,b;Part=r,g,b]
#   blender -b art/source/3d/garments/archive/white-dress/white-dress-fit.blend -P tools/blender/archive/garment-rig.py -- \
#     art/source/3d/garments/archive/white-dress/white-dress.blend WhiteDress "Sash=0.30,0.31,0.36"
# Each part keeps a material, <Name>_<Part>_CLOTH (VRoid's way of naming cloth, which the wardrobe's pieces pick by
# fragments), white unless a colour is given for a part (or its first letters: Sash covers SashA and SashB).
#
# The weights, in the fitting pose (garment-fit.py's: the straight posture, the arms down the sleeves):
#   - trunk parts: the body's weights at the nearest point of the trunk's skin, never the arms' (no "bat wings");
#   - sleeves: the nearest point of the same arm's skin; the loose flare (more than ~6 cm off the arm line) hangs
#     mostly from the upper arm (85 %, the forearm 15 %), so a raised forearm doesn't drag it up flat and crush it;
#   - a Skirt, below the hips: blended from the trunk at the waist into both thighs (all thighs by two thirds of the
#     way to the knee), each vertex leaning to the leg nearest it (inverse distance, power 4), so the skirt is never
#     torn between the legs and the front of each thigh carries its own panel; below the knee a little calf (30 %
#     in front, 65 % behind, for the walk's heel kick);
#   then smoothed over the garment's own edges three times, kept to 4 bones a vertex.
# The rest: every vertex put where the inverse of its blend of the bones' turns sends it (as base-import.py made the
# body's T-pose), so posing the fitting pose again gives the fitted garment exactly.
# The body's shape keys (builds) aren't made yet: when they are, a garment takes them by copying each key's offsets
# from the nearest skin (R5.8's wardrobe fit() does this in the game).
import bpy, sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import intersect_point_line
from mathutils.interpolate import poly_3d_calc

argv = sys.argv[sys.argv.index('--') + 1:]
out, NAME = argv[0], argv[1]
COLOURS = {k: tuple(float(x) for x in v.split(',')) for k, v in
           (kv.split('=') for kv in (argv[2].split(';') if len(argv) > 2 and argv[2] else []))}
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
parts = {o.name: o for o in bpy.data.objects if o.type == 'MESH' and o is not body}
dg = bpy.context.evaluated_depsgraph_get()
bme = body.evaluated_get(dg).to_mesh()
BV = [body.matrix_world @ v.co for v in bme.vertices]
gnames = {g.index: g.name for g in body.vertex_groups}
deform = {b.name for b in arm.data.bones if b.use_deform}
W = [{gnames[x.group]: x.weight for x in v.groups if gnames[x.group] in deform and x.weight > 0}
     for v in body.data.vertices]
dom = [max(w, key=w.get) if w else '' for w in W]
ARMB = ('UpperArm', 'LowerArm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')
arm_side = lambda n: n[6] if n.startswith('J_Bip_') and any(k in n for k in ARMB) else None


def skin(keep):
    """A BVH of the body's faces most of whose vertices' main bone passes `keep`, and its triangles."""
    tris = []
    for p in bme.polygons:
        vs = list(p.vertices)
        if sum(keep(dom[i]) for i in vs) * 2 > len(vs):
            tris += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
    return BVHTree.FromPolygons(BV, tris), tris


TRUNK = skin(lambda n: arm_side(n) is None)
ARMS = {s: skin(lambda n, s=s: arm_side(n) == s or n == f'J_Bip_{s}_Shoulder') for s in 'LR'}


def carried(tree_tris, c):
    tree, tris = tree_tris
    p, _, fi, _ = tree.find_nearest(c)
    tri = tris[fi]; acc = {}
    for i, b in zip(tri, poly_3d_calc([BV[i] for i in tri], p)):
        for k, w in W[i].items(): acc[k] = acc.get(k, 0) + w * b
    return acc


H = lambda n: arm.matrix_world @ arm.pose.bones[n].head
hipz = H('J_Bip_C_Hips').z; kneez = (H('J_Bip_L_LowerLeg').z + H('J_Bip_R_LowerLeg').z) / 2


def seg_d(c, a, b):
    t = min(max(intersect_point_line(c, a, b)[1], 0), 1); return (c - a.lerp(b, t)).length


def leg_d(s, c):  # across, from the leg's line
    a, b = H(f'J_Bip_{s}_UpperLeg'), H(f'J_Bip_{s}_Foot')
    t = min(max(intersect_point_line(c, a, b)[1], 0), 1); return max((c - a.lerp(b, t)).to_2d().length, 1e-4)


def arm_r(s, c):
    a, b, h = H(f'J_Bip_{s}_UpperArm'), H(f'J_Bip_{s}_LowerArm'), H(f'J_Bip_{s}_Hand')
    return min(seg_d(c, a, b), seg_d(c, b, h))


weights = {}
for name, o in parts.items():
    me = o.data; ws = []
    for v in me.vertices:
        c = o.matrix_world @ v.co
        if name.startswith('Sleeve'):
            s = name[-1]
            w = carried(ARMS[s], c)
            f = min(max((arm_r(s, c) - 0.055) / 0.05, 0), 1); f = f * f * (3 - 2 * f)
            if f > 0:
                w = {k: x * (1 - f) for k, x in w.items()}
                for k, x in ((f'J_Bip_{s}_UpperArm', 0.85), (f'J_Bip_{s}_LowerArm', 0.15)): w[k] = w.get(k, 0) + f * x
        else:
            w = carried(TRUNK, c)
            if name.startswith('Skirt') and c.z < hipz + 0.02:
                u = min(max((hipz + 0.02 - c.z) / (hipz + 0.02 - kneez), 0), 1); a = min(1.0, 1.6 * u)
                dL, dR = leg_d('L', c), leg_d('R', c); sL = dR ** 4 / (dL ** 4 + dR ** 4)
                tr = {k: x for k, x in w.items() if not any(p in k for p in ('Leg', 'Foot', 'Toe'))}
                t = sum(tr.values())
                tr = {k: x / t for k, x in tr.items()} if t else {'J_Bip_C_Hips': 1}
                w = {k: x * (1 - a) for k, x in tr.items()}
                lb = 0.0
                if c.z < kneez + 0.05:
                    behind = c.y > H('J_Bip_L_LowerLeg').y  # the body faces -Y
                    lb = min((kneez + 0.05 - c.z) / (kneez - 0.08), 1) * (0.65 if behind else 0.3)
                for s, f in (('L', sL), ('R', 1 - sL)):
                    w[f'J_Bip_{s}_UpperLeg'] = w.get(f'J_Bip_{s}_UpperLeg', 0) + a * f * (1 - lb)
                    if lb: w[f'J_Bip_{s}_LowerLeg'] = w.get(f'J_Bip_{s}_LowerLeg', 0) + a * f * lb
        ws.append(w)
    nb = [[] for _ in me.vertices]
    for e in me.edges: a, b = e.vertices; nb[a].append(b); nb[b].append(a)
    for _ in range(3):
        new = []
        for i, w in enumerate(ws):
            if not nb[i]: new.append(w); continue
            acc = {k: x * 0.5 for k, x in w.items()}; f = 0.5 / len(nb[i])
            for j in nb[i]:
                for k, x in ws[j].items(): acc[k] = acc.get(k, 0) + x * f
            new.append(acc)
        ws = new
    for i, w in enumerate(ws):
        top = sorted(w.items(), key=lambda kv: -kv[1])[:4]; t = sum(x for _, x in top) or 1
        ws[i] = {k: x / t for k, x in top if x / t > 0.01}
    weights[name] = ws

# back to the rest: the inverse of each vertex's blend of skinning matrices in the fitting pose
M = {b.name: np.array(arm.matrix_world @ arm.pose.bones[b.name].matrix @ b.matrix_local.inverted()
                      @ arm.matrix_world.inverted()) for b in arm.data.bones}
for name, o in parts.items():
    mw = o.matrix_world; mi = mw.inverted()
    for v, w in zip(o.data.vertices, weights[name]):
        blend = sum(M[k] * x for k, x in w.items())
        v.co = mi @ Vector((np.linalg.inv(blend) @ np.array([*(mw @ v.co), 1.0]))[:3])
    o.vertex_groups.clear()
    for k in sorted({k for w in weights[name] for k in w}): o.vertex_groups.new(name=k)
    for i, w in enumerate(weights[name]):
        for k, x in w.items(): o.vertex_groups[k].add([i], x, 'REPLACE')
    mat = bpy.data.materials.new(f'{NAME}_{name}_CLOTH'); mat.use_nodes = True
    col = next((c for k, c in COLOURS.items() if name.startswith(k)), (0.93, 0.92, 0.88))
    next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (*col, 1)
    mat.diffuse_color = (*col, 1)
    o.data.materials.clear(); o.data.materials.append(mat)
objs = list(parts.values())
with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
    bpy.ops.object.join()
g = objs[0]; g.name = NAME; g.data.name = NAME
g.parent = arm; g.matrix_parent_inverse = arm.matrix_world.inverted()
g.modifiers.new('Armature', 'ARMATURE').object = arm
if arm.animation_data: arm.animation_data.action = None
for pb in arm.pose.bones: pb.matrix_basis.identity()
bpy.context.view_layer.update()
print(f'{NAME}: {len(g.data.vertices)} vertices on {len(g.vertex_groups)} bones, {len(g.data.materials)} materials')
bpy.ops.wm.save_as_mainfile(filepath=out)
print('saved', out)
