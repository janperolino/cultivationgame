# Fits a tight Tripo garment (a bodysuit, leggings, a fitted top, with loose parts hanging off it) to her body by
# script, for when a hand fit is too fiddly. On a fit file from garment-tripo-start.py (her body, her armature, the
# garment beside them: every other mesh, one piece or Tripo's segmented parts):
#   blender -b <fit.blend> -P tools/blender/garment-shrinkfit.py -- <out fit.blend> <Name> [key=value ...]
# Parts smaller than `follow` vertices (the segmented garment's ornaments: rings, vines, collar studs) aren't pulled:
# each vertex takes the move of the nearest cloth of a bigger part, so they ride on what they sit on.
# 1. Centre: the garment moved front to back to her chest's middle (the sleeves hang from there; the waist was 7 cm off
#    on the bodysuit coat, whose mannequin carried its chest differently from her).
# 2. Arms: each of her arms aimed straight along its sleeve's centre line (the sleeve's vertices above `armz`, out
#    past `armx`, their main direction through their middle), so the projection below finds the arm, not the trunk.
# 3. Pull: every vertex inside her (posed) skin or within `tight` of it gets a move to `gap` off it along her normal; the moves are
#    smoothed over the garment's edges (`rounds`, the raw moves held as anchors where the cloth is tightest), so the
#    relief on the cloth (seams, embroidery) keeps its shape and the loose parts (coat tails, a pointed cuff) are
#    carried by the cloth they hang from. garment-bind.py's push-out then cleans what is left inside.
# `over=<part>,<part>`: parts worn over the rest (the bodysuit coat's panels over its leggings) pulled to `overgap`
# off her instead of `gap`, so the two layers don't fight where both lie on her; their own layers (a fold, a turned
# band) kept apart by half what parted them.
# Prints what is inside her before and after. Content is data: the numbers below are defaults.
import bpy, bmesh, sys, os, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, NAME = os.path.abspath(argv[0]), argv[1]
O = dict(tight=0.07, gap=0.004, rounds=60, armz=1.0, armx=0.22, chest=(1.15, 1.32), faces=0, follow=400, edge=0.025, overgap=0.012)
OVER = []
for kv in argv[2:]:
    k, v = kv.split('=', 1)
    if k == 'over': OVER = v.split(','); continue
    O[k] = tuple(float(x) for x in v.split(',')) if ',' in v else float(v)

arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
parts = [o for o in bpy.data.objects if o.type == 'MESH' and o is not body and not o.name.endswith('_SIM')]
if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')


def skin():
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get(); e = body.evaluated_get(dg); me = e.to_mesh()
    P = [body.matrix_world @ v.co for v in me.vertices]; F = [tuple(p.vertices) for p in me.polygons]
    e.to_mesh_clear(); return np.array([p[:] for p in P]), BVHTree.FromPolygons(P, F)


def inside(G, tree):
    n = 0
    for p in G:
        q, nrm, _, d = tree.find_nearest(Vector(p))
        if q is not None and (Vector(p) - q).dot(nrm) < 0: n += 1
    return n


B, tree = skin()
# 0. Cut: Tripo's smart mesh is coarse, and a long flat face between corners that clear her skin cuts through a round
#    part (her seat, her inner thighs: 1.5-3.5 cm in on the bodysuit coat). Every edge of a big part longer than
#    `edge` with an end within `tight` of her skin is cut in two, flat, until none is; the pull below then lays the new
#    points on her round like the rest.
small = {o.name for o in parts if len(o.data.vertices) < O['follow']}
for o in parts:
    o.data.transform(o.matrix_world); o.matrix_world.identity()
    if o.name in small or not O['edge']: continue
    bm = bmesh.new(); bm.from_mesh(o.data); n0 = len(bm.verts)
    near = lambda v: (tree.find_nearest(v.co)[3] or 9) < O['tight']
    for _ in range(4):
        long = [e for e in bm.edges if e.calc_length() > O['edge'] and (near(e.verts[0]) or near(e.verts[1]))]
        if not long: break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(o.data); o.data.update()
    if len(bm.verts) > n0: print(f'{o.name}: long edges near her cut, {n0} -> {len(bm.verts)} vertices')
    bm.free()
G = np.concatenate([np.array([v.co[:] for v in o.data.vertices]) for o in parts])
start = np.cumsum([0] + [len(o.data.vertices) for o in parts])
FOL = np.zeros(len(G), bool)
GAP = np.full(len(G), O['gap'])           # `over`: parts worn over the others (a coat's panels on the leggings)
for o, a, b in zip(parts, start[:-1], start[1:]):
    FOL[a:b] = o.name in small
    if o.name in OVER: GAP[a:b] = O['overgap']
print(f'{NAME}: {len(parts)} part(s), {len(G)} vertices ({int(FOL.sum())} riding on others); '
      f'inside her skin at the start: {inside(G, tree)}')

# 1. front to back on her chest
z0, z1 = O['chest']
band = lambda P: P[(P[:, 2] > z0) & (P[:, 2] < z1) & (np.abs(P[:, 0]) < 0.13)]
bb, gb = band(B), band(G)
dy = (bb[:, 1].min() + bb[:, 1].max()) / 2 - (gb[:, 1].min() + gb[:, 1].max()) / 2
G[:, 1] += dy
print(f'centred: {dy * 100:+.1f} cm front to back')

# 2. her arms along the sleeves
for s, sg in (('L', 1), ('R', -1)):
    S = G[(sg * G[:, 0] > O['armx']) & (G[:, 2] > O['armz'])]
    c = S.mean(0); u, w, vt = np.linalg.svd(S - c); d = Vector(vt[0])
    if d.x * sg < 0: d = -d
    for b in ('UpperArm', 'LowerArm', 'Hand'):
        bpy.context.view_layer.update()
        pb = arm.pose.bones[f'J_Bip_{s}_{b}']; nxt = {'UpperArm': 'LowerArm', 'LowerArm': 'Hand', 'Hand': 'Middle1'}[b]
        cur = (arm.matrix_world @ arm.pose.bones[f'J_Bip_{s}_{nxt}'].head - arm.matrix_world @ pb.head).normalized()
        gl.turn(arm, pb.name, cur.rotation_difference(d))
    print(f'{s} arm along its sleeve: {math.degrees(math.acos(max(-1, min(1, -d.z)))):.0f} deg from straight down')
B, tree = skin()

# 3. pull the tight cloth onto her
nbr = []
for o, a in zip(parts, start[:-1]):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    nbr += [[a + e.other_vert(v).index for e in v.link_edges] for v in bm.verts]; bm.free()
# an over part's own layers kept in order (the coat panels' tops fold over in a turned-down band): each vertex goes to
# `overgap` plus half how far it stood above the lowest of its part within 3 cm, so the band stays on the panel
if OVER:
    from mathutils.kdtree import KDTree
    ov = [i for i in range(len(G)) if GAP[i] > O['gap']]
    h0 = {}
    for i in ov:
        q, nrm, _, _ = tree.find_nearest(Vector(G[i])); h0[i] = (Vector(G[i]) - q).dot(nrm) if q is not None else 0.0
    kdo = KDTree(len(ov))
    for k, i in enumerate(ov): kdo.insert(Vector(G[i]), k)
    kdo.balance()
    for i in ov:
        lo = min(h0[ov[k]] for _, k, _ in kdo.find_range(Vector(G[i]), 0.03))
        GAP[i] = O['overgap'] + 0.5 * max(h0[i] - lo, 0.0)
    isov = GAP > O['gap']
    for _ in range(20):     # smoothed over the cloth, so neighbours don't jump between layers
        GAP = np.array([np.mean(GAP[n + [i]]) if isov[i] and n else GAP[i] for i, n in enumerate(nbr)])
        GAP[isov] = np.maximum(GAP[isov], O['overgap'])
raw = np.zeros_like(G); wgt = np.zeros(len(G))
for i, p in enumerate(G):
    if FOL[i]: continue
    q, nrm, _, dist = tree.find_nearest(Vector(p))
    if q is None: continue
    sunk = (Vector(p) - q).dot(nrm) < 0           # inside her, however deep (centring can sink a part past `tight`)
    if dist > O['tight'] and not sunk: continue
    raw[i] = np.array((q + nrm * GAP[i])[:]) - p
    wgt[i] = 1.0 if sunk else 1 - (dist / O['tight']) ** 2   # the tighter, the more it holds its own move
D = raw.copy()
for _ in range(int(O['rounds'])):
    avg = np.array([D[n].mean(0) if n else D[i] for i, n in enumerate(nbr)])
    D = wgt[:, None] * (0.5 * raw + 0.5 * avg) + (1 - wgt[:, None]) * avg
G2 = G + D
# 4. Clamp: smoothing the moves leaves round parts (her seat, her bust) a little inside, and garment-bind.py's push-out
#    tests against a heavily smoothed body, flatter exactly there. So every vertex inside her real skin, or nearer
#    than `gap`, goes to `gap` off it; then a light smoothing that may only move cloth outward; three rounds.
def clamp(P):
    n = 0
    for i, p in enumerate(P):
        if FOL[i]: continue
        q, nrm, _, dist = tree.find_nearest(Vector(p))
        if q is None or dist > O['tight']: continue
        if (Vector(p) - q).dot(nrm) < GAP[i]:
            P[i] = np.array((q + nrm * GAP[i])[:]); n += 1
    return n
for r in range(3):
    moved = clamp(G2)
    for _ in range(2):
        avg = np.array([G2[n].mean(0) if n else G2[i] for i, n in enumerate(nbr)])
        out = []
        for i, (p, a) in enumerate(zip(G2, avg)):
            q, nrm, _, dist = tree.find_nearest(Vector(a))
            ok = q is None or dist > O['tight'] or (Vector(a) - q).dot(nrm) >= GAP[i]
            out.append(a if ok else p)
        G2 = np.array(out)
    print(f'clamp round {r + 1}: {moved} vertices set {O["gap"] * 1000:.0f} mm off her skin')
clamp(G2)
# 5. Faces: Tripo's smart mesh is coarse, and a flat face between corners that clear her skin still cuts through a
#    round part (her seat): each face's middle and its edges' middles tested too, the face's corners pushed out by
#    what the deepest of them lacks, along her normal there; `faces=<rounds>`, off by default: on the bodysuit coat 8
#    rounds covered her seat but flared the waist ring out in flaps and closed the ankles over her feet. Hiding the
#    body under a tight garment is how games settle this instead.
faces = [[a + i for i in p.vertices] for o, a in zip(parts, start[:-1]) for p in o.data.polygons]
for r in range(int(O['faces'])):
    push = np.zeros_like(G2); cnt = np.zeros(len(G2)); bad = 0
    for f in faces:
        pts = [G2[f].mean(0)] + [(G2[f[k]] + G2[f[(k + 1) % len(f)]]) / 2 for k in range(len(f))]
        worst, wn = 0.0, None
        for p in pts:
            q, nrm, _, dist = tree.find_nearest(Vector(p))
            if q is None or dist > O['tight']: continue
            lack = O['gap'] - (Vector(p) - q).dot(nrm)
            if lack > worst: worst, wn = lack, nrm
        if wn is not None:
            bad += 1
            for i in f: push[i] += np.array(wn[:]) * worst; cnt[i] += 1
    if not bad: break
    m = cnt > 0; G2[m] += push[m] / cnt[m][:, None]
    print(f'face round {r + 1}: {bad} faces cut into her, their corners pushed out')
# 5b. Layers: an `over` part lies at least `gap` outside the cloth under it (the bodice's flare at the waist stood
#     past the coat's 12 mm and showed through it in squares): from her skin under each over vertex, out along her
#     normal, the first cloth of the other big parts; the vertex moved out past it if it isn't; three rounds, each
#     followed by a light smoothing of the moves over the over parts.
OV = np.array([GAP[i] > O['gap'] for i in range(len(G2))])
if OV.any():
    from mathutils.bvhtree import BVHTree as _BVH
    for r in range(3):
        und = [(o, a) for o, a in zip(parts, start[:-1]) if o.name not in OVER and o.name not in small]
        UT = _BVH.FromPolygons([Vector(p) for p in G2],
                               [[a + i for i in f.vertices] for o, a in und for f in o.data.polygons])
        mv = np.zeros_like(G2); n = 0
        for i in np.nonzero(OV)[0]:
            q, nrm, _, dist = tree.find_nearest(Vector(G2[i]))
            if q is None or dist > O['tight']: continue
            hit = UT.ray_cast(q + nrm * 0.0005, nrm, O['tight'])
            if hit[0] is None: continue
            need = hit[3] + 0.0005 + O['gap'] - (Vector(G2[i]) - q).dot(nrm)
            if need > 0: mv[i] = np.array(nrm[:]) * need; n += 1
        for _ in range(4):        # spread over the cloth round it, never shrinking a move: no step at its edge
            avg = np.array([mv[nn].mean(0) if OV[i] and nn else mv[i] for i, nn in enumerate(nbr)])
            mv = np.where((np.linalg.norm(avg, axis=1) > np.linalg.norm(mv, axis=1))[:, None], avg, mv)
        G2 = G2 + mv
        print(f'layers round {r + 1}: {n} over-part vertices moved out past the cloth under them')
        if not n: break
# 6. The small parts ride on the nearest cloth of the big ones (its move, from where it was).
if FOL.any() and (~FOL).any():
    from mathutils.kdtree import KDTree
    big = np.nonzero(~FOL)[0]; kd = KDTree(len(big))
    for k, i in enumerate(big): kd.insert(Vector(G[i]), k)
    kd.balance()
    for i in np.nonzero(FOL)[0]:
        j = big[kd.find(Vector(G[i]))[1]]; G2[i] = G[i] + (G2[j] - G[j])
D = G2 - G
print(f'pulled: {int((wgt > 0).sum())} vertices within {O["tight"] * 100:.0f} cm of her; moves up to '
      f'{np.linalg.norm(D, axis=1).max() * 100:.1f} cm; inside her skin after: {inside(G2, tree)}')
for o, a in zip(parts, start[:-1]):
    for v, p in zip(o.data.vertices, G2[a:]): v.co = Vector(p)
    o.data.update()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)
