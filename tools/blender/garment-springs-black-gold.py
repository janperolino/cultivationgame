# The black-and-gold robe's own spring rig, kept as it was built (c-/black-gold-robe-48d4fa, merged 2026-12-06): bells split
# at the elbow, the front slit's chains a group of their own, the legs|colliders running variants. New garments use the
# general garment-springs.py (slit=, legroot=, shin=, ride=); unify the two when the robe moves to VRM 1.0.
# Rigs a drafted garment (garment-draft-<name>.py, painted by garment-texture.py) for the wardrobe: what flutters
# (the skirt, the bells of the sleeves) hangs on chains of extra bones that the game moves as VRM 0 spring bones,
# kept off the body by collider spheres on its bones (VRoid's way for skirts; no cloth sim). The draft already carries
# the body's weights (carried from the nearest skin in the blueprint's pose, then back to the rest pose); here the
# loose cloth moves onto the chains:
#   - the skirt: NSK chains round it under the waistband, each NB bones from the hips to the hem, the slit between the
#     first and the last chain (a chain never spans it); from just under the waistband down the skirt is the chains'
#     alone, each vertex between the two chains either side of it and the two bones above and below it;
#   - each bell: NSL chains round the sleeve, hung from the upper arm, from the elbow to the rim, the bell's front slit
#     (garment-draft's seam, open from the elbow down) between the first and the last chain; from the elbow down the
#     sleeve is theirs and the upper arm's alone, never the forearm's, so a forearm bent forward leaves it hanging and
#     comes out through the slit, its big spheres parting the slit's edges (a chain never spans the slit).
# The colliders: spheres fitted to the body at rest (her hips and seat, thighs, knees and calves; chest and spine for
# the bells; the arms). The chains and colliders are stored on the armature as `springs` (json, Blender's terms);
# garment-export.py writes them beside the glb in glTF's terms, for fig3d-vrm.py.
# The parts are joined into one mesh <Name> with materials <Name>_<Part>_CLOTH (the wardrobe picks a piece by them).
#   blender -b <textured.blend> -P tools/blender/garment-springs.py -- <out.blend> <Name>
#   blender -b art/source/3d/garments/black-gold-robe/black-gold-robe-textured.blend -P tools/blender/garment-springs.py -- \
#     art/source/3d/garments/black-gold-robe/black-gold-robe.blend BlackGoldRobe
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector
from mathutils.geometry import intersect_point_line
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, NAME = os.path.abspath(argv[0]), argv[1]
# Variants for a skirt the legs come through at a run (Jan, 2026-12-06: "try all of them and let me see each one"):
#   (none)     springs and big leg spheres (VRMSkirtTool's way);
#   legs       VRoid's own long skirts: from the hips down the skirt is weighted to the nearer leg (thigh, and shin below
#              the knee, more behind the calf), only the hem's last third left to the springs;
#   colliders  the VRM community's: the skirt's joints keep 7 cm off the legs (hit radius) and each leg gets a second
#              row of spheres on its inner side (a leg rising inward)
VARIANT = argv[2] if len(argv) > 2 else ''
NSK, NB = 16, 6                    # skirt: chains, bones a chain (12 left the back centre between two: a leg went through; 24 changed little running)
SK_TOP, SK_FREE = 1.00, 1.07       # the skirt chains start here; above SK_FREE the skirt keeps the body's weights
LEG_SHARE = 0.0                    # how much of the skirt, from mid-thigh down, follows the nearer leg (0.4 tried: the sprint and walk clipped more, the thigh drags the cloth into the leg)
NSL, NBS = 4, 3                    # a bell: chains, bones a chain
SL_V = 0.25                        # the bell chains start this far down the sleeve (a share of its length)
# (the skirt's chains splay out to its flare: gravity stronger than the stiffness lets them fall straight and the skirt
# closes round the legs, its hem under the floor; 0.8/0.3 did)
# (the two chains either side of the front slit are a group of their own, kept off the hips and thighs only: the leg
# steps out through the slit, and the big foot and calf spheres flung its edges up in front, seen in the game)
SPRINGS = {'skirt': dict(stiffness=2.0, gravity=0.05, drag=0.4, hit=0.04),
           'slit': dict(stiffness=2.0, gravity=0.05, drag=0.4, hit=0.04),
           'sleeves': dict(stiffness=1.0, gravity=0.2, drag=0.5, hit=0.03)}

arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
gl.rest_pose(arm)
W = arm.matrix_world; Wi = W.inverted()
parts = {o.name: o for o in bpy.data.objects if o.type == 'MESH' and o is not body}
H = lambda n: W @ arm.data.bones[n].head_local
T = lambda n: W @ arm.data.bones[n].tail_local


def grid_of(o):
    """The part's vertices as its rows and columns (garment_lib.grid's order), from its texture coordinates."""
    uv = {}
    for l in o.data.loops: uv[l.vertex_index] = o.data.uv_layers.active.data[l.index].uv[:]
    vs = np.array([uv[i][1] for i in range(len(o.data.vertices))]); us = np.array([uv[i][0] for i in range(len(o.data.vertices))])
    return us, vs


def ncols(us, wrap):
    return len(np.unique(np.round(us % 1.0 if wrap else us, 5)))   # (a wrapped part's seam column has u 0 and 1)


# --- the chains, placed on the cloth at rest
chains = []        # (group, root parent, [joint positions], name prefix)
sk = parts['Skirt']; P = np.array([(sk.matrix_world @ v.co)[:] for v in sk.data.vertices])
us, vs = grid_of(sk)
ncol = ncols(us, False); nrow = len(P) // ncol
G = P.reshape(nrow, ncol, 3); U = us.reshape(nrow, ncol)
axis = np.array([H('J_Bip_C_Hips').x, H('J_Bip_C_Hips').y])
hem_row = nrow - 2                                                 # the last row is the hem rolled under
zj = [SK_TOP, 0.82, 0.64, 0.46, 0.30, 0.15]     # a joint every 15-18 cm: springs test only the joints (the feet)
for k in range(NSK):
    j = int(round((k + 0.5) / NSK * (ncol - 1)))
    col = G[:hem_row + 1, j]
    pts = []
    for z in zj:
        i = int(np.argmin(np.abs(col[:, 2] - z))); pts.append(col[i])
    pts.append(col[hem_row])
    pts = [Vector((p[0] - 0.015 * (p[0] - axis[0]) / max(np.hypot(p[0] - axis[0], p[1] - axis[1]), 1e-6),
                   p[1] - 0.015 * (p[1] - axis[1]) / max(np.hypot(p[0] - axis[0], p[1] - axis[1]), 1e-6), p[2]))
           for p in pts]                                            # 1.5 cm inside the cloth
    chains.append(('slit' if k in (0, NSK - 1) else 'skirt', 'J_Bip_C_Hips', pts, f'J_Sec_{NAME}_Skirt{k + 1:02d}', ('skirt', k)))
SLV = {}
for s in 'LR':
    o = parts[f'Sleeve{s}']; P = np.array([(o.matrix_world @ v.co)[:] for v in o.data.vertices])
    us, vs = grid_of(o); ncol = ncols(us, False); nrow = len(P) // ncol
    G = P.reshape(nrow, ncol, 3); SLV[s] = (G, ncol, nrow)
    a0, a1 = np.array(H(f'J_Bip_{s}_UpperArm')[:]), np.array(H(f'J_Bip_{s}_Hand')[:])
    ad = (a1 - a0) / np.linalg.norm(a1 - a0)
    rim = nrow - 2                                                  # the last row is the cuff rolled inside
    for c in range(NSL):
        j = int(round((c + 0.5) / NSL * (ncol - 1)))                  # between the slit's edges (columns 0 and last)
        rows = [int(round(r)) for r in np.linspace(SL_V * rim, rim, NBS + 1)]
        pts = []
        for i in rows:
            p = G[i, j]; q = a0 + ad * ((p - a0) @ ad)                 # toward the arm's line, 30 %
            pts.append(Vector(p + (q - p) * 0.1))                       # on the cloth: the forearm's spheres stay clear at rest
        chains.append(('sleeves', f'J_Bip_{s}_UpperArm', pts, f'J_Sec_{NAME}_Sleeve{s}{c + 1}', ('sleeve', s, c)))

bpy.context.view_layer.objects.active = arm
for o in bpy.context.selected_objects: o.select_set(False)
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for grp, parent, pts, pre, _ in chains:
    prev = eb[parent]
    for k in range(len(pts) - 1):
        b = eb.new(f'{pre}_{k + 1:02d}'); b.head = Wi @ pts[k]; b.tail = Wi @ pts[k + 1]
        b.parent = prev; b.use_connect = k > 0; b.use_deform = True; prev = b
bpy.ops.object.mode_set(mode='OBJECT')


def tent(x, n):
    """Weights over n bones for a coordinate x along a chain (0 the first bone's head, n the last's tail)."""
    c = min(max(x - 0.5, 0), n - 1); i = int(math.floor(c)); f = c - i
    return {i: 1 - f, min(i + 1, n - 1): f} if f > 1e-6 else {i: 1.0}


def read_w(o):
    gn = {g.index: g.name for g in o.vertex_groups}
    return [{gn[x.group]: x.weight for x in v.groups} for v in o.data.vertices]


def write_w(o, ws):
    o.vertex_groups.clear()
    for k in sorted({k for w in ws for k in w}): o.vertex_groups.new(name=k)
    for i, w in enumerate(ws):
        t = sum(w.values()) or 1
        for k, x in w.items():
            if x / t > 0.005: o.vertex_groups[k].add([i], x / t, 'REPLACE')


# --- the skirt onto its chains
hz = H('J_Bip_C_Hips')


def leg_d(sd, c):   # across, from the leg's line
    a, b = H(f'J_Bip_{sd}_UpperLeg'), H(f'J_Bip_{sd}_Foot')
    t = min(max(intersect_point_line(c, a, b)[1], 0), 1); return max((c - a.lerp(b, t)).to_2d().length, 1e-4)


ws = read_w(sk); us, vs = grid_of(sk)
skirt_j = [[(sk.matrix_world.inverted() @ p) for p in c[2]] for c in chains if c[0] == 'skirt']
for i, v in enumerate(sk.data.vertices):
    z = (sk.matrix_world @ v.co).z
    f = float(gl.smoothstep((SK_FREE - z) / (SK_FREE - SK_TOP)))
    if f <= 0: continue
    cpos = min(max(us[i] * NSK - 0.5, 0), NSK - 1); k0 = int(math.floor(cpos)); fk = cpos - k0
    acc = {}
    for k, wk in ((k0, 1 - fk), (min(k0 + 1, NSK - 1), fk)):
        if wk <= 0: continue
        zz = [p.z for p in chains[k][2]]
        x = float(np.interp(-z, [-q for q in zz], range(len(zz))))    # 0 at the chain's top joint, NB at the hem
        for b, wb in tent(x, NB).items():
            nm = f'{chains[k][3]}_{b + 1:02d}'; acc[nm] = acc.get(nm, 0) + wk * wb
    keep = {g: x for g, x in ws[i].items() if not any(p in g for p in ('Leg', 'Foot', 'Toe'))} or {'J_Bip_C_Hips': 1.0}
    t = sum(keep.values())
    w = {**{g: x / t * (1 - f) for g, x in keep.items()}, **{g: x * f for g, x in acc.items()}}
    # part of the skirt follows the legs (a sprint outruns the springs: the knee came through the front, the kicked heel
    # through the back): below the hips each vertex leans to its nearer leg, the thigh above the knee, the shin for the
    # cloth behind the calf (the heel kick)
    c = sk.matrix_world @ v.co
    share = LEG_SHARE * float(gl.smoothstep((hz.z - 0.03 - c.z) / 0.35))
    if VARIANT == 'legs':   # all of it on the legs by mid-thigh, the springs keeping a third of the hem's last 40 cm
        share = float(gl.smoothstep((hz.z - 0.03 - c.z) / 0.30)) * (1 - 0.35 * float(gl.smoothstep((0.40 - c.z) / 0.30)))
    if share > 0:
        dL, dR = leg_d('L', c), leg_d('R', c); sL = dR ** 4 / (dL ** 4 + dR ** 4)
        behind = c.y > H('J_Bip_L_LowerLeg').y
        low = (0.6 if behind else 0.15) * float(gl.smoothstep((H('J_Bip_L_LowerLeg').z - c.z) / 0.25))
        w = {g: x * (1 - share) for g, x in w.items()}
        for sd, fs in (('L', sL), ('R', 1 - sL)):
            for bn, x in ((f'J_Bip_{sd}_UpperLeg', 1 - low), (f'J_Bip_{sd}_LowerLeg', low)):
                if x * fs > 0: w[bn] = w.get(bn, 0) + share * fs * x
    ws[i] = w
write_w(sk, ws)

# --- the bells onto theirs
for s in 'LR':
    o = parts[f'Sleeve{s}']; ws = read_w(o); G, ncol, nrow = SLV[s]
    a0, h1, a1 = H(f'J_Bip_{s}_UpperArm'), H(f'J_Bip_{s}_LowerArm'), H(f'J_Bip_{s}_Hand')
    rim = nrow - 2
    sch = [c for c in chains if c[4][:2] == ('sleeve', s)]
    for idx, v in enumerate(o.data.vertices):
        i, j = divmod(idx, ncol); vv = min(i / rim, 1.0)
        if vv < SL_V - 0.08: continue
        c = (o.matrix_world @ v.co)
        d = min((c - intersect_point_line(c, a0, h1)[0]).length if 0 <= intersect_point_line(c, a0, h1)[1] <= 1 else 9,
                (c - intersect_point_line(c, h1, a1)[0]).length if 0 <= intersect_point_line(c, h1, a1)[1] <= 1 else 9,
                (c - a1).length)
        down = float(gl.smoothstep((vv - (SL_V - 0.08)) / 0.08))      # from the elbow down: never on the forearm
        loose = max(float(gl.smoothstep((d - 0.05) / 0.05)), down) * down
        if loose <= 0: continue
        fw = sum(x_ for g, x_ in ws[idx].items() if any(k in g for k in ('LowerArm', 'Hand')))
        ws[idx] = {g: x_ for g, x_ in ws[idx].items() if not any(k in g for k in ('LowerArm', 'Hand'))}
        if fw: ws[idx][f'J_Bip_{s}_UpperArm'] = ws[idx].get(f'J_Bip_{s}_UpperArm', 0) + fw
        cp = min(max(j / (ncol - 1) * NSL - 0.5, 0), NSL - 1); k0 = int(math.floor(cp)); fk = cp - k0
        acc = {}
        x = (vv - SL_V) / (1 - SL_V) * NBS
        for k, wk in ((k0, 1 - fk), (min(k0 + 1, NSL - 1), fk)):
            for b, wb in tent(max(x, 0), NBS).items():
                nm = f'{sch[k][3]}_{b + 1:02d}'; acc[nm] = acc.get(nm, 0) + wk * wb
        ws[idx] = {**{g: x_ * (1 - loose) for g, x_ in ws[idx].items()}, **{g: x_ * loose for g, x_ in acc.items()}}
    write_w(o, ws)

# --- colliders, fitted to the body at rest
dg = bpy.context.evaluated_depsgraph_get(); be = body.evaluated_get(dg); me = be.to_mesh()
bvh = BVHTree.FromPolygons([be.matrix_world @ v.co for v in me.vertices], [p.vertices[:] for p in me.polygons])


def inside_r(c, cap):
    """The biggest sphere about c that stays inside the skin (nearest skin), at most cap."""
    p = bvh.find_nearest(c)[0]; return min((p - c).length, cap)


cols = []
for n in ('J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest'):
    c = H(n).lerp(T(n), 0.5); cols.append((n, c, inside_r(c, 0.10)))
hz = H('J_Bip_C_Hips')
for sx in (0.07, -0.07):
    for dy in (0.0, 0.03):
        c = Vector((hz.x + sx, hz.y + dy, hz.z - 0.07)); cols.append(('J_Bip_C_Hips', c, inside_r(c, 0.10)))
for s in 'LR':
    for n, ts in ((f'J_Bip_{s}_UpperLeg', (0.15, 0.4, 0.65, 0.9)), (f'J_Bip_{s}_LowerLeg', (0.1, 0.35, 0.6, 0.85)),
                  (f'J_Bip_{s}_Foot', (0.0, 0.5)), (f'J_Bip_{s}_ToeBase', (0.3,)),
                  (f'J_Bip_{s}_UpperArm', (0.5,)), (f'J_Bip_{s}_LowerArm', (0.3, 0.7))):
        for t in ts:
            c = H(n).lerp(T(n), t); cols.append((n, c, inside_r(c, 0.09)))
    c = H(f'J_Bip_{s}_Hand').lerp(H(f'J_Bip_{s}_Middle1'), 0.5); cols.append((f'J_Bip_{s}_Hand', c, inside_r(c, 0.04)))
    if VARIANT == 'colliders':   # the inner row: 6 cm toward the other leg, along the thigh and the shin
        inward = Vector((-0.06 if s == 'L' else 0.06, 0, 0))
        for n, ts in ((f'J_Bip_{s}_UpperLeg', (0.3, 0.6, 0.9)), (f'J_Bip_{s}_LowerLeg', (0.2, 0.5, 0.8))):
            for t in ts: cols.append((n + '#in', H(n).lerp(T(n), t) + inward, 0.07))
# The legs' spheres are much bigger than the legs (VRM skirt tools' "giant colliders", VRMSkirtTool, AutoVRMCollider-
# Group): a spring tests only its joints, so with spheres the size of the leg a stepping leg slips between two chains
# and out through the back (16 chains of 6 bones still did); a big sphere pushes every chain near it out of the way
# first. As big as the skirt's clearance at rest allows (no chain touched standing).
BIG = {'UpperLeg': 0.085, 'LowerLeg': 0.09, 'Foot': 0.09, 'ToeBase': 0.08, 'LowerArm': 0.045, 'Hand': 0.05}   # (the forearm's and hand's part the sleeve's slit)
cols = [(n.split('#')[0], c, round(r if '#' in n else next((v for k, v in BIG.items() if k in n), max(r, 0.02)), 4))
        for n, c, r in cols]
if VARIANT == 'colliders':
    for g in ('skirt', 'slit'): SPRINGS[g] = {**SPRINGS[g], 'hit': 0.07}
for n, c, r in cols: print(f'  collider {n}: r {r:.3f} at {tuple(round(x, 3) for x in c)}')
spec = {'springs': [], 'colliders': [{'bone': n, 'center': list(c), 'radius': r} for n, c, r in cols]}
for grp, prm in SPRINGS.items():
    roots = [f'{c[3]}_01' for c in chains if c[0] == grp]
    prm = SPRINGS[grp]
    spec['springs'].append({'comment': f'{NAME} {grp}', 'roots': roots, **prm,
                            'colliders': [i for i, (n, _, _) in enumerate(cols)
                                          # (not the arms: in the game the clip starts from the T-pose, and the hands'
                                          # spheres swinging down past the hips scooped the skirt's chains and kept them)
                                          if grp == 'skirt' and any(k in n for k in ('Leg', 'Hips', 'Foot', 'Toe'))
                                          or grp == 'slit' and any(k in n for k in ('Hips', 'UpperLeg'))
                                          or grp == 'sleeves' and not any(k in n for k in ('LowerLeg', 'Foot', 'Toe'))]})
arm['springs'] = json.dumps(spec)

# --- one mesh, materials named for the wardrobe, both sides drawn
for nm, o in parts.items():
    for m in o.data.materials:
        m.name = f'{NAME}_{nm}_CLOTH'; m.use_backface_culling = False
objs = list(parts.values())
with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
    bpy.ops.object.join()
g = objs[0]; g.name = NAME; g.data.name = NAME
gl.rest_pose(arm)
nb = sum(1 for b in arm.data.bones if b.name.startswith('J_Sec_'))
print(f'{NAME}: {len(g.data.vertices)} vertices on {len(g.vertex_groups)} bones ({nb} spring bones in '
      f'{len(chains)} chains), {len(g.data.materials)} materials, {len(cols)} colliders')
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)
