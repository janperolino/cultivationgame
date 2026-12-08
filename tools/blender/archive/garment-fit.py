# A garment generated on its own (Tripo, from a ghost-mannequin turnaround) fitted to a base body (base-import.py's
# file), ready for garment-rig.py. Its parts come in as the generator split them and are named here, in order.
#   blender -b <body.blend> -P tools/blender/archive/garment-fit.py -- <garment.glb> <out.blend> <part names, in order>
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/archive/garment-fit.py -- \
#     "art/source/3d/garments/archive/white-dress/white dress 3d model.glb" art/source/3d/garments/archive/white-dress/white-dress-fit.blend \
#     Skirt,SleeveR,SleeveL,Bodice,SashA,SashB,Trim
# A part's name says what it is: SleeveL / SleeveR go on the arms, Sash*, Trim* and Belt* lie over the rest (more
# clearance), anything else is on the trunk (a Skirt also gets the legs' weights in garment-rig.py).
#
# 1. The body is posed into the garment, not the garment bent to the body: the `straight` posture (base-clip.py) and
#    each arm aimed down its sleeve's own axis (the top of the sleeve, where it is a tube round the upper arm).
#    The garment is scaled so its shoulders meet the body's. Its meshes are welded (glTF splits them at UV seams).
# 2. Pushed off the body by cylinders: about the spine for the trunk's parts (below the armpits), about the arm for
#    each sleeve. At every height and angle the skin's outermost point is compared with the garment's innermost, and
#    the whole garment there (both faces of its shell, folds and all) moves out by the difference plus a margin,
#    the difference grown and smoothed first so the cloth bridges the cleavage and the seat instead of following
#    them in. (Pushing each vertex along the nearest skin's normal pulled cloth into those gaps; along the cloth's
#    own normals fails on Tripo's two-faced shells; a cloth sim with the body growing from a slim shape key pulled
#    the parts apart. All three were tried.)
# 3. The last millimetres (shoulders, the bust's top): each vertex inside or nearer the skin than a margin, by the
#    nearest-surface depth, moved along the normal of a heavily smoothed copy of the body (no clefts in it).
import bpy, sys, math, bmesh
import numpy as np
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
src, out, names = argv[0], argv[1], argv[2].split(',')
MARGIN = 0.007  # metres of clearance from the cylinders' pass
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
pb = arm.pose.bones
if arm.animation_data:
    arm.animation_data.action = None


def head(n): return arm.matrix_world @ pb[n].head


def turn(name, q):
    bpy.context.view_layer.update()
    m = pb[name].matrix; p = m.translation.copy()
    pb[name].matrix = Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ m


def aim(name, a, b, to):
    bpy.context.view_layer.update()
    turn(name, (head(b) - head(a)).normalized().rotation_difference(Vector(to)))


# --- 1. the body posed into the garment
d = head('J_Bip_C_Neck') - head('J_Bip_C_Hips'); lean = -math.degrees(math.atan2(-d.y, d.z))
for n, f in (('J_Bip_C_Spine', .35), ('J_Bip_C_Chest', .35), ('J_Bip_C_UpperChest', .3), ('J_Bip_C_Neck', -1)):
    turn(n, Quaternion((1, 0, 0), math.radians(lean * f)))
for s in 'LR':
    for a, b in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand'), ('Hand', 'Middle1')):
        aim(f'J_Bip_{s}_{a}', f'J_Bip_{s}_{a}', f'J_Bip_{s}_{b}', arm['stand'][f'J_Bip_{s}_{a}'])
bpy.context.view_layer.update()
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=src)
new = [o for o in bpy.data.objects if o not in before]
meshes = sorted([o for o in new if o.type == 'MESH'], key=lambda o: o.name)
assert len(meshes) == len(names), f'{len(meshes)} parts in the file, {len(names)} names given'
sleeves = [o for o, n in zip(meshes, names) if n.startswith('Sleeve')] or meshes  # a collar may stand higher
top = max((o.matrix_world @ v.co).z for o in sleeves for v in o.data.vertices)
k = head('J_Bip_L_UpperArm').z / top  # the top of the sleeves (the shoulders) to the body's shoulder joints
for o, n in zip(meshes, names):
    mw = o.matrix_world.copy(); o.parent = None
    me = o.data
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(me); bm.free()
    me.transform(Matrix.Scale(k, 4) @ mw); o.matrix_world = Matrix.Identity(4)
    o.name = n; me.name = n
for o in new:
    if o.type != 'MESH':
        bpy.data.objects.remove(o)
parts = {o.name: o for o in meshes}
GP = {n: np.array([v.co[:] for v in o.data.vertices]) for n, o in parts.items()}
for s in 'LR':
    if f'Sleeve{s}' not in GP:
        continue
    V = GP[f'Sleeve{s}']; z1, z0 = V[:, 2].max(), V[:, 2].min(); cs = []
    for t in np.linspace(0.03, 0.30, 8):
        band = V[np.abs(V[:, 2] - (z1 - t * (z1 - z0))) < 0.01]
        if len(band): cs.append(band.mean(0))
    cs = np.array(cs); ax = np.linalg.svd(cs - cs.mean(0))[2][0]
    if ax[2] > 0: ax = -ax
    for a, b in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand'), ('Hand', 'Middle1')):
        aim(f'J_Bip_{s}_{a}', f'J_Bip_{s}_{a}', f'J_Bip_{s}_{b}', ax)
    print(f'Sleeve{s}: the arm aimed down {ax.round(3)}')
bpy.context.view_layer.update()

# --- 2. off the body by cylinders
dg = bpy.context.evaluated_depsgraph_get()
be = body.evaluated_get(dg)
BV = np.array([(body.matrix_world @ v.co)[:] for v in be.data.vertices])
gnames = {g.index: g.name for g in body.vertex_groups}
dom = np.array([max(((x.weight, gnames[x.group]) for x in v.groups), default=(0, ''))[1] for v in body.data.vertices])
ARMB = ('UpperArm', 'LowerArm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')
ARM = {s: np.array([any(f'{s}_{b}' in n for b in ARMB) for n in dom]) for s in 'LR'}
TORSO = ~(ARM['L'] | ARM['R'])
H = lambda n: np.array(head(n)[:])


def field(bodyP, garP, NT, NA, tmin, tmax):
    """Body and garment points as (t, angle, radius) -> a lookup of how far the garment must move out there."""
    ti = lambda t: np.clip(((t - tmin) / (tmax - tmin) * NT).astype(int), 0, NT - 1)
    ai = lambda a: ((a + math.pi) / (2 * math.pi) * NA).astype(int) % NA
    rb = np.full((NT, NA), -1.0); rg = np.full((NT, NA), np.inf)
    np.maximum.at(rb, (ti(bodyP[:, 0]), ai(bodyP[:, 1])), bodyP[:, 2])
    np.minimum.at(rg, (ti(garP[:, 0]), ai(garP[:, 1])), garP[:, 2])
    D = np.where((rb > 0) & np.isfinite(rg), np.maximum(0, rb + MARGIN - rg), np.nan)
    G = D.copy()  # grown: the most of each cell's neighbours (2 angles either way, 1 height)
    for dt in (-1, 0, 1):
        for da in range(-2, 3):
            S = np.roll(np.roll(D, da, 1), dt, 0)
            if dt > 0: S[:dt] = np.nan
            if dt < 0: S[dt:] = np.nan
            G = np.fmax(G, S)

    def smooth(A, it):  # averaged over the defined cells only
        for _ in range(it):
            V = np.nan_to_num(A); W = (~np.isnan(A)).astype(float); Vs, Ws = V.copy(), W.copy()
            for sh, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
                Sv = np.roll(V, sh, axis); Sw = np.roll(W, sh, axis)
                if axis == 0:
                    edge = 0 if sh > 0 else -1; Sv[edge] = 0; Sw[edge] = 0
                Vs += Sv; Ws += Sw
            A = np.where(Ws > 0, Vs / np.maximum(Ws, 1e-9), np.nan)
        return A
    D = np.nan_to_num(smooth(smooth(G, 6), 3))

    def at(P):
        ft = (P[:, 0] - tmin) / (tmax - tmin) * NT - 0.5; fa = (P[:, 1] + math.pi) / (2 * math.pi) * NA - 0.5
        t0 = np.clip(np.floor(ft).astype(int), 0, NT - 1); t1 = np.clip(t0 + 1, 0, NT - 1); wt = np.clip(ft - np.floor(ft), 0, 1)
        a0 = np.floor(fa).astype(int) % NA; a1 = (a0 + 1) % NA; wa = fa - np.floor(fa)
        return D[t0, a0] * (1 - wt) * (1 - wa) + D[t1, a0] * wt * (1 - wa) + D[t0, a1] * (1 - wt) * wa + D[t1, a1] * wt * wa
    return at, D


spine = [H(n) for n in ('J_Bip_C_Hips', 'J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest', 'J_Bip_C_Neck', 'J_Bip_C_Head')]
sz = np.array([p[2] for p in spine])


def polar(P):
    c = np.stack([np.interp(P[:, 2], sz, [p[0] for p in spine]), np.interp(P[:, 2], sz, [p[1] for p in spine])], 1)
    d = P[:, :2] - c; r = np.hypot(d[:, 0], d[:, 1])
    return np.stack([P[:, 2], np.arctan2(d[:, 1], d[:, 0]), r], 1), d / np.maximum(r, 1e-9)[:, None]


trunk = [n for n in GP if not n.startswith('Sleeve')]
ZARM = H('J_Bip_L_UpperArm')[2] - 0.07  # above the armpits a sideways push is wrong: pass 3 does the shoulders
at, D = field(polar(BV[TORSO])[0], np.vstack([polar(GP[n])[0] for n in trunk]), 175, 72, 0.0, 1.75)
for n in trunk:
    P, u = polar(GP[n]); dd = at(P) * np.clip((ZARM - P[:, 0]) / 0.05, 0, 1); GP[n][:, :2] += u * dd[:, None]
    print(f'{n}: moved out up to {dd.max() * 100:.1f} cm')
for s in 'LR':
    n = f'Sleeve{s}'
    if n not in GP:
        continue
    a = H(f'J_Bip_{s}_UpperArm'); b = H(f'J_Bip_{s}_Hand'); L = np.linalg.norm(b - a); ax = (b - a) / L
    r1 = np.cross(ax, [0, 1, 0]); r1 /= np.linalg.norm(r1); r2 = np.cross(ax, r1)

    def apolar(P):
        q = P - a; t = q @ ax; q = q - np.outer(t, ax); r = np.linalg.norm(q, axis=1)
        return np.stack([t, np.arctan2(q @ r2, q @ r1), r], 1), q / np.maximum(r, 1e-9)[:, None]
    gp, u = apolar(GP[n])
    atA, _ = field(apolar(BV[ARM[s]])[0], gp, 60, 48, -0.05, L + 0.05)
    dd = atA(gp); GP[n] += u * dd[:, None]
    print(f'{n}: moved out up to {dd.max() * 100:.1f} cm')
for n, o in parts.items():
    for v, c in zip(o.data.vertices, GP[n]): v.co = c

# --- 3. the last millimetres
bm = bmesh.new(); me = be.to_mesh(); me.transform(body.matrix_world); bm.from_mesh(me); bm.normal_update()
real = BVHTree.FromBMesh(bm)
sm = bm.copy()
for _ in range(60):
    bmesh.ops.smooth_vert(sm, verts=sm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
sm.normal_update(); smooth = BVHTree.FromBMesh(sm)


def shallow(o, margin, rounds=6):
    me = o.data
    nb = [[] for _ in me.vertices]
    for e in me.edges: a, b = e.vertices; nb[a].append(b); nb[b].append(a)
    for r in range(rounds + 1):
        co = np.array([v.co[:] for v in me.vertices]); N = np.zeros_like(co); S = np.zeros(len(co))
        for i, c in enumerate(co):
            q, hn, f, dist = real.find_nearest(Vector(c), 0.04)
            if q is None: continue
            side = (Vector(c) - q).dot(hn)
            if side < margin:
                S[i] = (margin - side) if side >= 0 else dist + margin
        if r == rounds or not (S > 0).any(): break
        S = np.array([max(S[i], *(S[j] for j in nb[i])) if nb[i] else S[i] for i in range(len(S))])
        for i in np.nonzero(S)[0]: N[i] = smooth.find_nearest(Vector(co[i]))[1]
        co = co + N * S[:, None]
        for v, c in zip(me.vertices, co): v.co = c
    print(f'{o.name}: {int((S > 0).sum())} vertices still within {margin * 1000:.0f} mm')


outer = lambda n: n.startswith(('Sash', 'Trim', 'Belt'))
for n, o in parts.items():
    shallow(o, 0.012 if outer(n) else 0.009 if n == 'Bodice' else 0.006)
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=out)
print('saved', out)
