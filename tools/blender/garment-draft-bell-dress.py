# A draft of Jan's bell-sleeve dress (blueprint 2026-12-06: four ghost-mannequin views; white floor-length gathered
# skirt from under the bust, a dark ribbed corset band, a square-necked bodice, an open over-layer with a stand collar
# and dark trim down its keyhole opening, sleeves fitted at the shoulder that open into long bells whose underside
# hangs to the knee), built on a base body at its rest (the T-pose) from the body's own shape, as clean rings of
# quads for Jan to tidy by hand before rigging. No cloth sim: what flutters (bells, skirt) gets spring-bone chains.
#   blender -b <body.blend> -P tools/blender/garment-draft-bell-dress.py -- <out.blend> [<pictures dir>]
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-draft-bell-dress.py -- \
#     art/source/3d/garments/bell-dress/bell-dress-draft.blend art/source/3d/garments/bell-dress
#
# How each piece is made (lengths in metres, the body faces -Y, her left is +X):
#   - the body's cross-section at each height (the trunk's skin only, never the arms'), rays from a spine axis, its
#     convex hull: cloth bridges the cleavage, the small of the back and the armpit (the hull spans the hole the arm
#     leaves, which makes the armhole wall), then pushed out by each layer's margin;
#   - Overlay: those rings from 1.14 to the neck, each column resampled by its length so rows climbing the shoulder
#     keep even quads; each row cut open at the front by the keyhole (W below) and resampled; the collar is three
#     more rows standing up from the top row; the edge strips and the collar take the Trim material;
#   - Bodice: the front of the rings from 1.14 to the square neckline (NECKLINE), under the overlay's edges;
#   - Corset: a closed band over everything at the waist;
#   - Skirt: from under the corset to the floor, an A-line out to an elliptic hem (a little train behind), never
#     closer to the body than a margin, with gathered folds that deepen toward the hem;
#   - SleeveL/R: rings about the arm line, the arm's own skin plus a margin to above the elbow, then a bell whose
#     length grows round the arm from the wrist (on top) to LP past it underneath, a little behind; folds deepen
#     toward the rim.
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]
PICS = os.path.abspath(argv[1]) if len(argv) > 1 else None

# --- the blueprint's measures, on basebody-f
NECKLINE = 1.285           # the bodice's square top (its trim bar 16 cm below the collar top, as the blueprint)
ZLOW = 1.14                # overlay and bodice go down under the corset to here
CORSET = (1.05, 1.168)     # 28-40 cm below the collar top, as the blueprint's
SKIRT_TOP = 1.13
W = ((1.14, .080), (1.19, .085), (1.24, .095), (1.30, .105), (1.34, .102), (1.37, .090), (1.40, .068), (1.43, .055))  # keyhole half-width by height
COLLAR = 0.035
HEM = dict(rx=0.295, ry_front=0.25, ry_back=0.28, z=0.02)
FLARE_P = 1.3             # how late the skirt flares: 1 is a straight A-line, more keeps it closer until low down
GATHER = 0.015            # the skirt puffs out this far under the corset's edge, then falls in a straight line
FOLDS = 20
T_FLARE = 0.10             # along the arm from the shoulder joint, where the bell starts opening (elbow at ~0.21)
LP = 0.34                  # the bell's underside hangs this far past the wrist
BELL_P = 1.4              # how the bell opens along its length (1 a straight cone, more opens late)
R_END = (0.13, 0.06)       # the rim's radius on the short side, and how much more at the long point
BELL_EVEN = 0.35          # the short side's length past the wrist, as a share of LP (0: opening slants from the wrist)
BELL_POINT = 0.35         # radians from underneath the arm (T-pose) toward the back, where the bell is longest
TRIM = 0.016
ARMS_OUT = {'UpperArm': 18, 'LowerArm': 16, 'Hand': 14}   # the preview's arms-down pose, degrees out from straight down (the blueprint's mannequin)
NT = 240

arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
if arm.animation_data: arm.animation_data.action = None
for b in arm.pose.bones: b.matrix_basis.identity()
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
bme = body.evaluated_get(dg).to_mesh()
BV = [body.matrix_world @ v.co for v in bme.vertices]
gn = {g.index: g.name for g in body.vertex_groups}
dom = [max(((x.weight, gn[x.group]) for x in v.groups), default=(0, ''))[1] for v in body.data.vertices]
ARMB = ('Arm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')
isarm = [any(k in n for k in ARMB) for n in dom]


def skin(keep):
    tris = []
    for p in bme.polygons:
        vs = list(p.vertices)
        if sum(keep(i) for i in vs) * 2 > len(vs):
            tris += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
    return BVHTree.FromPolygons(BV, tris), tris


TRUNK = skin(lambda i: not isarm[i])
# the cross-sections also take the arms' roots (the back and front of the armpit), so the armhole wall covers them
WALL = skin(lambda i: not isarm[i] or abs(BV[i].x) < 0.18)
ARMS = {s: skin(lambda i, s=s: isarm[i] and dom[i][6] == s) for s in 'LR'}
# the sleeves' shape also takes the top of the shoulder (the clavicle bone's skin), so the sleeve head covers it
SHAPE = {s: skin(lambda i, s=s: (isarm[i] and dom[i][6] == s) or dom[i] == f'J_Bip_{s}_Shoulder') for s in 'LR'}
H = lambda n: arm.matrix_world @ arm.pose.bones[n].head


def far(tree, o, d, maxd=1.2):
    best = None; p = o
    for _ in range(10):
        loc = tree.ray_cast(p, d, maxd)[0]
        if loc is None: break
        best = (loc - o).length; p = loc + d * 1e-4
    return best


def hull2d(P):
    P = sorted(set(map(tuple, P)))
    if len(P) < 3: return P
    cr = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in P:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(P):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def hull_r(pts, c, D):
    """Distance from c along each direction in D to the convex hull of pts (2D)."""
    if len(pts) < 3: return np.full(len(D), np.nan)
    Hh = np.array(hull2d(pts)); E0 = Hh; e = np.roll(Hh, -1, 0) - Hh; w = E0 - np.asarray(c)
    d0, d1 = D[:, 0:1], D[:, 1:2]
    det = -d0 * e[None, :, 1] + e[None, :, 0] * d1
    det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    s = (-w[None, :, 0] * e[None, :, 1] + e[None, :, 0] * w[None, :, 1]) / det
    u = (d0 * w[None, :, 1] - d1 * w[None, :, 0]) / det
    s = np.where((u >= -1e-9) & (u <= 1 + 1e-9) & (s > 0), s, np.nan)
    return np.nanmax(s, 1)


def smooth_wrap(a, n, axis):
    for _ in range(n): a = 0.5 * a + 0.25 * (np.roll(a, 1, axis) + np.roll(a, -1, axis))
    return a


def smooth_edge(a, n, axis):
    for _ in range(n):
        p = np.concatenate([a.take([0], axis), a, a.take([-1], axis)], axis)
        L = a.shape[axis]
        a = 0.5 * a + 0.25 * (p.take(range(0, L), axis) + p.take(range(2, L + 2), axis))
    return a


def fill_nan(a, axis=0):
    a = np.moveaxis(a.copy(), axis, 0)
    for j in np.ndindex(a.shape[1:]):
        col = a[(slice(None),) + j]; ok = ~np.isnan(col)
        if ok.any() and not ok.all():
            col[~ok] = np.interp(np.flatnonzero(~ok), np.flatnonzero(ok), col[ok])
    return np.moveaxis(a, 0, axis)


def resample(P, n, closed=False):
    P = np.asarray(P, float)
    if closed: P = np.vstack([P, P[:1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    t = np.linspace(0, s[-1], n + 1 if closed else n)
    out = np.stack([np.interp(t, s, P[:, k]) for k in range(P.shape[1])], 1)
    return out[:-1] if closed else out


def outer_profile(z, r):
    """r(z) replaced by its outer convex hull in the (z, r) plane: cloth falls straight over bulges (hips, ribs)."""
    o = np.argsort(z); Z, Rr = np.asarray(z)[o], np.asarray(r)[o]; h = []
    for p in zip(Z, Rr):
        while len(h) >= 2 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) >= 0:
            h.pop()
        h.append(p)
    out = np.empty(len(Z)); out[o] = np.interp(Z, [a for a, _ in h], [b for _, b in h])
    return out


TH = np.linspace(0, 2 * math.pi, NT, endpoint=False)   # 0 = her left (+X), 90 = back (+Y), 270 = front (-Y)
D2 = np.stack([np.cos(TH), np.sin(TH)], 1)
CX = 0.003
# the spine axis: the middle of the trunk's skin front to back at each height, smoothed
ZT = np.arange(0.0, 1.4501, 0.005)
TV = np.array([BV[i][:] for i in range(len(BV)) if not isarm[i]])
cy = np.array([(lambda s: (s[:, 1].min() + s[:, 1].max()) / 2 if len(s) else np.nan)(TV[np.abs(TV[:, 2] - z) < 0.006])
               for z in ZT])
cy = smooth_edge(fill_nan(cy[:, None]), 12, 0)[:, 0]
CY = lambda z: float(np.interp(z, ZT, cy))
SECT = []
for z in ZT:
    o = Vector((CX, CY(z), z)); pts = []
    for d in D2:
        r = far(WALL[0], o, Vector((d[0], d[1], 0)))
        if r: pts.append((CX + d[0] * r, CY(z) + d[1] * r))
    SECT.append(pts)


def rings(z0, z1, margin, axis=None):
    """Hull radii (rows by height, columns by TH) from z0 to z1, about the spine axis or a fixed one."""
    ks = [k for k, z in enumerate(ZT) if z0 - 1e-6 <= z <= z1 + 1e-6]
    R = np.array([hull_r(SECT[k], axis or (CX, CY(ZT[k])), D2) for k in ks]) + margin
    return ZT[ks], fill_nan(R, 0)


def ring_pts(z, r, axis=None):
    c = axis or (CX, CY(z))
    return np.stack([c[0] + r * D2[:, 0], c[1] + r * D2[:, 1], np.full(NT, z)], 1)


wz = lambda z: float(np.interp(z, [a for a, _ in W], [b for _, b in W]))
JF = NT * 3 // 4  # front centre


def crossings(Q, wf):
    """Where a ring crosses the keyhole's edge on each side of the front: the first point out from the front centre
    whose |x| passes wf at that point's own height (rows climbing the shoulder aren't level)."""
    x = Q[:, 0] - CX
    half = NT // 2
    mx = max(x[(JF + k) % NT] for k in range(half)); mn = min(x[(JF - k) % NT] for k in range(half))

    def scan(step, lim):
        for k in range(1, half):
            a, b = (JF + (k - 1) * step) % NT, (JF + k * step) % NT
            ww = min(wf(Q[b][2]), lim)
            if abs(x[b]) >= ww and x[b] * step > 0:
                xa, xb = abs(x[a]), abs(x[b]); f = (ww - xa) / max(xb - xa, 1e-9) if x[a] * step > 0 else 0.0
                return b, Q[a] + (Q[b] - Q[a]) * min(max(f, 0), 1)
        raise RuntimeError('no crossing')
    kL, pL = scan(1, 0.85 * mx)
    kR, pR = scan(-1, -0.85 * mn)
    return kL, pL, kR, pR


def arc(Q, a, b):  # indices a..b going forward, wrapping
    return [Q[k % NT] for k in range(a, b + 1 if b >= a else b + NT + 1)]


# --- materials
def material(name, col):
    m = bpy.data.materials.new(name); m.use_nodes = True
    next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (*col, 1)
    m.diffuse_color = (*col, 1); return m


MATS = {'Cloth': material('BellDress_Cloth', (0.93, 0.92, 0.88)),
        'Trim': material('BellDress_Trim', (0.20, 0.20, 0.22)),
        'Corset': material('BellDress_Corset', (0.30, 0.30, 0.32))}


def grid(name, P, wrap, mats, fmat=None, outward=None):
    n, m, _ = P.shape
    faces, fm = [], []
    for i in range(n - 1):
        for j in range(m if wrap else m - 1):
            j2 = (j + 1) % m
            faces.append((i * m + j, i * m + j2, (i + 1) * m + j2, (i + 1) * m + j))
            fm.append(0 if fmat is None else fmat(i, j))
    me = bpy.data.meshes.new(name); me.from_pydata(P.reshape(-1, 3).tolist(), [], faces); me.update()
    for k in mats: me.materials.append(MATS[k])
    for p, k in zip(me.polygons, fm): p.material_index = k; p.use_smooth = True
    if outward:
        s = sum(p.normal.dot(p.center - outward(p.center)) * p.area for p in me.polygons)
        if s < 0:
            bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    print(f'{name}: {len(me.vertices)} vertices, {len(me.polygons)} faces')
    return ob


spine = lambda c: Vector((CX, CY(c.z), c.z))

# --- Overlay
zs, R = rings(ZLOW, 1.40, 0.0)
R = np.maximum(R, smooth_edge(smooth_wrap(R, 2, 1), 2, 0))   # smoothing never pulls cloth in over a corner
# the margin along each column's normal in the (r, z) plane, not just outward: on top of the shoulder, where the
# body is nearly level, the cloth then rides above the skin instead of skimming it
dR = np.gradient(R, zs, axis=0); nl = np.sqrt(1 + dR ** 2)
up = dR < 0                                                     # only where the body narrows going up (shoulders)
RO = R + np.where(up, np.maximum(0.011 / nl, 0.004), 0.011); ZO = zs[:, None] + np.where(up, 0.011 * (-dR) / nl, 0)
ZO = np.maximum.accumulate(np.maximum(ZO, zs[:, None] - 0.002), axis=0)
P = np.stack([np.stack([CX + RO[i] * D2[:, 0], np.array([CY(z) for z in ZO[i]]) + RO[i] * D2[:, 1], ZO[i]], 1)
              for i in range(len(zs))])                           # rows by height, columns by TH
NRO, NCO = 34, 64
P = np.stack([resample(P[:, j], NRO) for j in range(NT)], 1)    # each column even along its length
rows = []
for i in range(NRO):
    Q = P[i]; kL, pL, kR, pR = crossings(Q, wz)
    rows.append(resample([pL] + arc(Q, kL, kR) + [pR], NCO))
O = np.array(rows)
top = O[-1]; nc = (CX, CY(1.40))                              # the collar stands from the top row in to the neck
ang = np.arctan2(top[:, 1] - nc[1], top[:, 0] - nc[0]); dirs = np.stack([np.cos(ang), np.sin(ang)], 1)
r0 = np.linalg.norm(top[:, :2] - np.array(nc), axis=1)
rn = hull_r(SECT[int(round(1.42 / 0.005))], nc, dirs) + 0.010
col = []
cum = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(top, axis=0), axis=1))])
e = np.clip(np.minimum(cum, cum[-1] - cum) / 0.07, 0, 1); taper = 0.2 + 0.8 * e * e * (3 - 2 * e)  # rounds into the trim
for k in (1, 2, 3):
    f = (k / 3) ** 0.7 * taper; r = r0 + (np.minimum(rn, r0) - r0) * f
    col.append(np.stack([nc[0] + r * dirs[:, 0], nc[1] + r * dirs[:, 1], top[:, 2] + COLLAR * taper * k / 3], 1)[None])
O = np.concatenate([O] + col)
spacing = [np.linalg.norm(np.diff(O[i], axis=0), axis=1).sum() / (NCO - 1) for i in range(len(O))]
OVER = grid('Overlay', O, False, ('Cloth', 'Trim'),
     lambda i, j: 1 if i == len(O) - 2 or j * spacing[i] < TRIM or (NCO - 2 - j) * spacing[i] < TRIM else 0, spine)

# --- Bodice
zs, R = rings(ZLOW, NECKLINE, 0.007)
R = np.maximum(R, smooth_edge(smooth_wrap(R, 2, 1), 1, 0))
rows = []
idx = np.linspace(0, len(zs) - 1, 14).round().astype(int)
for k in idx:
    Q = ring_pts(zs[k], R[k]); kL, pL, kR, pR = crossings(Q, lambda z: wz(z) + 0.035)
    rows.append(resample([pR] + arc(Q, kR + 1, kL - 1) + [pL], 32))
grid('Bodice', np.array(rows), False, ('Cloth', 'Trim'), lambda i, j: 1 if i == 12 else 0, spine)

# --- Corset
zs, R = rings(*CORSET, 0.024)
R = np.maximum(R, smooth_wrap(R, 3, 1))
f = ((zs - zs[0]) / (zs[-1] - zs[0]))[:, None]                 # a straight band like the blueprint's: each column's
lin = R[0] + (R[-1] - R[0]) * f                                # line from bottom to top, pushed out by how far the
R = lin + np.max(R - lin, axis=0)                              # body bulges past it (the ribs), never inside
idx = np.linspace(0, len(zs) - 1, 14).round().astype(int)
grid('Corset', np.stack([ring_pts(zs[k], R[k])[::2] for k in idx]), True, ('Corset',), None, spine)

# --- Skirt: about a fixed axis under the waist
AX = (CX, CY(1.08))
zs, HR = rings(0.0, 1.43, 0.0, AX)
HR = smooth_edge(smooth_wrap(HR, 2, 1), 2, 0)
hr = lambda z: np.array([np.interp(z, zs, HR[:, j]) for j in range(NT)])
NCS, NRS = NT // 2, 48
TS = TH[::2]
rx, ryf, ryb = HEM['rx'], HEM['ry_front'], HEM['ry_back']
ry = ryf + (ryb - ryf) * np.maximum(0, np.sin(TS))
RHEM = 1 / np.sqrt(np.cos(TS) ** 2 / rx ** 2 + np.sin(TS) ** 2 / ry ** 2)
rng = np.random.default_rng(7)
ph = rng.uniform(0, 2 * math.pi, 3)
fold = lambda u: 0.62 * np.cos(FOLDS * TS + ph[0]) + 0.38 * np.cos(13 * TS + ph[1] + 3 * u)
hem = np.maximum(HEM['z'] - 0.012 * np.maximum(0, np.sin(TS)) + 0.006 * fold(1.0), 0.006)
z_c = CORSET[0]
RTOP = hr(z_c)[::2] + GATHER
ZS = np.stack([SKIRT_TOP + (hem - SKIRT_TOP) * i / (NRS - 1) for i in range(NRS)])
RB = np.zeros((NRS, NCS))
for i in range(NRS):
    z = ZS[i]; r = RB[i]
    for j in range(NCS):
        h = np.interp(z[j], zs, HR[:, 2 * j])
        clear = 0.013 + 0.009 * min(max((z_c - z[j]) / 0.1, 0), 1)
        r[j] = h + clear
ENV = np.zeros_like(RB)
for j in range(NCS):
    # the body's clearance, its outer hull from the gather down (falls straight over the hips) ...
    low = ZS[:, j] <= z_c
    zz = np.concatenate([[z_c], ZS[low, j]]); rr = np.concatenate([[RTOP[j]], RB[low, j]])
    RB[low, j] = outer_profile(zz, rr)[1:]
    # ... or the skirt's own fall, nearly straight from the gather and flaring low down, whichever is further out
    u = np.clip((z_c - ZS[:, j]) / (z_c - hem[j]), 0, 1)
    ENV[:, j] = np.where(low, RTOP[j] + (RHEM[j] - RTOP[j]) * u ** FLARE_P, 0)
RB = np.maximum(RB, ENV)
S = np.zeros((NRS, NCS, 3))
for i in range(NRS):
    z = ZS[i]
    u = np.clip((z_c - z) / (z_c - hem), 0, 1)
    r = RB[i] + 0.024 * u ** 1.2 * fold(u)
    S[i] = np.stack([AX[0] + r * np.cos(TS), AX[1] + r * np.sin(TS), z], 1)
grid('Skirt', S, True, ('Cloth',), None, lambda c: Vector((AX[0], AX[1], c.z)))

# --- Sleeves
UP, FR = np.array([0, 0, 1.0]), np.array([0, -1.0, 0])
OVT = BVHTree.FromPolygons([v.co.copy() for v in OVER.data.vertices], [tuple(p.vertices) for p in OVER.data.polygons])
NPH = 48
PH = np.linspace(0, 2 * math.pi, NPH, endpoint=False)          # 0 on top, 90 in front, 180 underneath
PH96 = np.linspace(0, 2 * math.pi, 96, endpoint=False)
wall = O[:NRO, :, 0]
for s, sg in (('L', 1), ('R', -1)):
    A = np.array(H(f'J_Bip_{s}_UpperArm')[:]); hand = np.array(H(f'J_Bip_{s}_Hand')[:])
    a = (hand - A) / np.linalg.norm(hand - A); TW = float(np.linalg.norm(hand - A))
    zband = (np.abs(O[:NRO, :, 2] - A[2]) < 0.04)
    wx = (wall * sg)[zband].max() if zband.any() else abs(A[0]) + 0.02
    t0 = wx - 0.07 - abs(A[0])                                  # well inside the overlay's armhole wall
    T1 = np.linspace(t0, TW, 40)
    base = []
    for t in T1:
        o = A + a * t; pts = []
        for p in PH96:
            d = np.cos(p) * UP + np.sin(p) * FR
            r = far(SHAPE[s][0], Vector(o), Vector(d), 0.3)
            if r: pts.append((np.cos(p) * r, np.sin(p) * r))
        base.append(hull_r(pts, (0, 0), np.stack([np.cos(PH), np.sin(PH)], 1)))
    base = smooth_edge(smooth_wrap(fill_nan(np.array(base), 0), 2, 1), 3, 0) + 0.012
    bt = lambda t, j: float(np.interp(min(t, TW), T1, base[:, j]))
    PHP = math.pi + BELL_POINT                                  # the bell's longest point: underneath, a little behind
    wph = ((1 + np.cos(PH - PHP)) / 2) ** 1.3
    NR1, NR2 = 8, 24
    rows = []
    tuck = np.zeros((NR1, NPH)); RR = np.zeros((NR1, NPH))
    for i in range(NR1):     # the sleeve head tucks under the overlay wherever the overlay is over it
        t = t0 + (T_FLARE - t0) * i / (NR1 - 1)
        for j, p in enumerate(PH):
            d = np.cos(p) * UP + np.sin(p) * FR; RR[i, j] = r = bt(t, j)
            hit = OVT.ray_cast(Vector(A + a * t), Vector(d), r + 0.03)
            if hit[0] is not None and abs(hit[1].dot(Vector(a))) < 0.5:   # over it, not the armhole's wall
                tuck[i, j] = min(max(r - (hit[3] - 0.006), 0), 0.008)
    tuck = smooth_edge(smooth_wrap(tuck, 3, 1), 1, 0)            # an even tuck, no saw-tooth
    for i in range(NR1):
        t = t0 + (T_FLARE - t0) * i / (NR1 - 1)
        rows.append([A + a * t + (RR[i, j] - tuck[i, j]) * (np.cos(p) * UP + np.sin(p) * FR) for j, p in enumerate(PH)])
    for i in range(1, NR2 + 1):
        v = i / NR2; row = []
        for j, p in enumerate(PH):
            L = TW + LP * (BELL_EVEN + (1 - BELL_EVEN) * wph[j]) + 0.015 * np.cos(7 * p) * wph[j]
            t = T_FLARE + (L - T_FLARE) * v
            b = bt(t, j); rend = R_END[0] + R_END[1] * wph[j]
            r = b + (rend - b) * v ** BELL_P + 0.026 * v ** 2 * np.cos(6 * p + 0.5) * (0.4 + 0.6 * wph[j])
            row.append(A + a * t + r * (np.cos(p) * UP + np.sin(p) * FR))
        rows.append(row)
    Av, av = Vector(A), Vector(a)
    grid(f'Sleeve{s}', np.array(rows), True, ('Cloth',), None,
         lambda c, Av=Av, av=av: Av + av * (c - Av).dot(av))
    # past the sleeve head the overlay goes under the sleeve (shingled: head under the overlay, then the overlay
    # under the sleeve), so the seam reads as the sleeve's clean top edge, not two surfaces cutting each other
    for v in OVER.data.vertices:
        q = np.array(v.co[:]) - A; t = q @ a
        if t < t0 + 0.02 or t > T_FLARE: continue
        rad = q - t * a; rho = np.linalg.norm(rad)
        if rho < 1e-6 or (rad @ UP) < -0.5 * rho: continue        # never the armpit
        ph = math.atan2(rad @ FR, rad @ UP) % (2 * math.pi); j = int(round(ph / (2 * math.pi) * NPH)) % NPH
        rs = bt(t, j); f = min((t - t0 - 0.02) / 0.015, 1.0)
        if rho < rs + 0.012:
            new = rho + (max(min(rho, rs - 0.005), rho - 0.015) - rho) * f
            v.co = Vector(A + t * a + rad / rho * new)

bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)

# --- pictures: the T-pose, then the arms down (Tripo's stand), the draft carried by quick weights from the skin
if PICS:
    os.makedirs(PICS, exist_ok=True)
    sc = bpy.context.scene
    try: sc.render.engine = 'BLENDER_WORKBENCH'
    except TypeError as e: print(e)
    sh = sc.display.shading
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'BOTH'
    sh.show_specular_highlight = False
    if sc.world is None: sc.world = bpy.data.worlds.new('W')
    sc.world.color = (0.36, 0.36, 0.36)
    for m in body.data.materials:
        if m: m.diffuse_color = (0.80, 0.66, 0.58, 1)
    sc.render.resolution_x, sc.render.resolution_y = 900, 1000
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; sc.camera = cam
    VIEWS = {'front': ((0.003, -5, 0.84), (90, 0, 0)), 'left': ((5, 0, 0.84), (90, 0, 90)),
             'back': ((0.003, 5, 0.84), (90, 0, 180))}

    def shots(tag, scale, where=None):
        cam.data.ortho_scale = scale
        for v, (loc, rot) in VIEWS.items():
            cam.location = loc; cam.rotation_euler = [math.radians(x) for x in rot]
            sc.render.filepath = os.path.join(where or PICS, f'draft-{tag}-{v}.png')
            bpy.ops.render.render(write_still=True)

    CHK = os.path.join(PICS, 'checks'); os.makedirs(CHK, exist_ok=True)
    RED = (0.9, 0.05, 0.05, 1); SKIN = (0.80, 0.66, 0.58, 1)

    def exposed(tag):
        """Body vertices that should be covered whose outward normal reaches no cloth within 0.6 m; and red renders."""
        bpy.context.view_layer.update(); d = bpy.context.evaluated_depsgraph_get()
        V, T = [], []
        for o in bpy.data.objects:
            if o.type != 'MESH' or o is body: continue
            m = o.evaluated_get(d).to_mesh(); b = len(V)
            V += [o.matrix_world @ v.co for v in m.vertices]
            for p in m.polygons:
                vs = [b + i for i in p.vertices]; T += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
        cloth = BVHTree.FromPolygons(V, T)
        bm_ = body.evaluated_get(d).to_mesh(); out = {}; where = []
        for i, v in enumerate(bm_.vertices):
            n = dom[i]
            if any(k in n for k in ('Head', 'Neck', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little', 'Foot', 'Toe', 'Eye')):
                continue
            c = body.matrix_world @ v.co
            if 'LowerArm' in n: continue                               # forearms show in the bell's opening
            if c.z > 1.27 and c.y < 0.03 and abs(c.x - CX) < wz(min(c.z, 1.42)) + 0.01: continue  # the keyhole and neckline
            nrm = (body.matrix_world.to_3x3() @ v.normal).normalized()
            if cloth.ray_cast(c + nrm * 1e-4, nrm, 0.6)[0] is None:
                out[n] = out.get(n, 0) + 1; where.append((n[6:], tuple(round(x, 3) for x in c)))
        print(f'EXPOSED {tag}:', sum(out.values()), dict(sorted(out.items(), key=lambda kv: -kv[1])))
        print('  at', where[:12])
        for m in body.data.materials:
            if m: m.diffuse_color = RED
        keep = dict(VIEWS)
        VIEWS.update({'right': ((-5, 0, 0.84), (90, 0, -90)), 'front34': ((3.5, -3.5, 0.84), (90, 0, 45)),
                      'back34': ((-3.5, 3.5, 0.84), (90, 0, 225))})
        shots(tag, 2.0 if tag == 'tpose' else 1.8, CHK)
        VIEWS.clear(); VIEWS.update({'collar': ((1.8, -4.3, 1.33), (90, 0, 22)), 'shoulder': ((-1.8, 4.3, 1.30), (90, 0, 203))})
        shots(tag, 0.55, CHK)
        VIEWS.clear(); VIEWS.update(keep)
        for m in body.data.materials:
            if m: m.diffuse_color = SKIN

    shots('tpose', 2.0)
    exposed('tpose')
    deform = {b.name for b in arm.data.bones if b.use_deform}
    WB = [{gn[x.group]: x.weight for x in v.groups if gn[x.group] in deform} for v in body.data.vertices]
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o is not body]:
        ws = []
        for k, vtx in enumerate(o.data.vertices):
            if o.name.startswith('Sleeve'): tree, tris = ARMS[o.name[-1]]
            else:   # the arm's root only for cloth right round the shoulder joint; the rest from the trunk
                tree, tris = WALL if o.name == 'Overlay' else TRUNK   # the overlay follows the skin, arm roots too
            p, _, fi, _ = tree.find_nearest(vtx.co); tri = tris[fi]; acc = {}
            for vi, bw in zip(tri, poly_3d_calc([BV[x] for x in tri], p)):
                for g, w in WB[vi].items(): acc[g] = acc.get(g, 0) + w * bw
            if not o.name.startswith('Sleeve') and (vtx.co.z < (1.20 if o.name == 'Overlay' else 1.24) or
                    min((vtx.co - H(f'J_Bip_{x}_UpperArm')).length for x in 'LR') > 0.15):   # below the armpits the cloth keeps to the trunk
                acc = {g: w for g, w in acc.items() if not any(k in g for k in ARMB)} or {'J_Bip_C_Chest': 1.0}
            ws.append(acc)
        nb = [[] for _ in o.data.vertices]
        for e in o.data.edges: x, y = e.vertices; nb[x].append(y); nb[y].append(x)
        for _ in range(8):
            new = []
            for k, w in enumerate(ws):
                acc = {g: x * 0.5 for g, x in w.items()}
                for n in nb[k]:
                    for g, x in ws[n].items(): acc[g] = acc.get(g, 0) + x * 0.5 / len(nb[k])
                new.append(acc)
            ws = new
        for k, acc in enumerate(ws):
            for g, w in acc.items():
                if w > 0.01: (o.vertex_groups.get(g) or o.vertex_groups.new(name=g)).add([k], w, 'REPLACE')
        o.parent = arm; o.modifiers.new('Armature', 'ARMATURE').object = arm
    pb = arm.pose.bones

    def turn(name, q):
        bpy.context.view_layer.update()
        m = pb[name].matrix; p = m.translation.copy()
        pb[name].matrix = Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ m

    for s in 'LR':
        for x, y in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand'), ('Hand', 'Middle1')):
            bpy.context.view_layer.update()
            d = (H(f'J_Bip_{s}_{y}') - H(f'J_Bip_{s}_{x}')).normalized()
            sg = 1 if s == 'L' else -1; out = math.radians(ARMS_OUT[x])
            turn(f'J_Bip_{s}_{x}', d.rotation_difference(Vector((sg * math.sin(out), -0.06, -math.cos(out))).normalized()))
    bpy.context.view_layer.update()
    shots('down', 1.8)
    exposed('down')
    # flat silhouettes of the dress alone (white on black), for laying over the blueprint
    sh.light = 'FLAT'; sh.color_type = 'SINGLE'; sh.single_color = (1, 1, 1); sh.show_cavity = False
    sc.world.color = (0, 0, 0); body.hide_render = True
    shots('sil', 1.8, CHK)
    # flat part colours (cloth white, trim red, corset blue, on green), to check what sits inside the outline
    sh.color_type = 'MATERIAL'; sc.world.color = (0, 1, 0)
    try: sc.view_settings.view_transform = 'Standard'
    except TypeError as e: print(e)
    for k, c in (('Cloth', (1, 1, 1, 1)), ('Trim', (1, 0, 0, 1)), ('Corset', (0, 0, 1, 1))):
        MATS[k].diffuse_color = c
    shots('parts', 1.8, CHK)
    print('pictures in', PICS)
