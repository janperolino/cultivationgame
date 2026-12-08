# A draft of Jan's bell-sleeve dress (blueprint v2, 2026-12-06: drawn by the image model on basebody-f's own underlays,
# so it shares their camera: blueprint/{front,back,left,right}.png). A white floor-length gathered skirt from a dark
# ribbed band at her waist, a high-necked white bodice with a dark bar across the chest, an open over-layer whose
# dark-trimmed edges run from the stand collar out round the bust and in to the band, and sleeves fitted down the upper
# arm that open into long bells, flat when they hang, longest at the back. Built on the base body from its own shape
# and its landmarks (base-silhouettes.py's landmarks.json), as clean rings of quads for Jan to tidy by hand.
# No cloth sim: what flutters (bells, skirt) gets spring-bone chains when rigged (garment-rig-bell-dress.py).
#   blender -b <body.blend> -P tools/blender/archive/garment-draft-bell-dress.py -- <out.blend> [<pictures dir> [<landmarks.json>]]
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/archive/garment-draft-bell-dress.py -- \
#     art/source/3d/garments/archive/bell-dress/bell-dress-draft.blend art/source/3d/garments/archive/bell-dress
# Writes <out.blend> at rest (the T-pose, every part weighted and on the armature) and <out>-posed.blend, the same with
# the arms posed like the blueprint (the armature modifier shows in edit mode, so edits there land at rest).
#
# How each piece is made (lengths in metres, the body faces -Y, her left is +X):
#   - trunk parts at rest: the body's cross-section at each height (the trunk's skin only, plus the arm roots), rays
#     from a spine axis, its convex hull (cloth bridges the cleavage, the small of the back, the armpit), plus a margin;
#   - Overlay: those rings from under the band to the neck, cut open at the front along the blueprint's trim lines (W),
#     its edge strips the Trim material;
#   - Bodice: the front of the rings from under the band to the collar, closing the overlay's opening, with the dark
#     bar across the chest (NECKLINE);
#   - Corset: a band at her waist line, from the underbust down as far again past the waist, following her shape;
#   - Skirt: from under the band to the floor, its profile's outer hull (falls straight over hips and seat) or its own
#     late flare to an elliptic hem, whichever is further out, with folds deepening toward the hem;
#   - SleeveL/R: built with the arms posed like the blueprint (ARMS_OUT), never in the T-pose: rings about the posed
#     arm line from the arm's skin plus a margin, the head tucked under the overlay, then a bell that hangs toward the
#     ground, flat (deep front to back, narrow side to side) and longest behind and toward the body, kept off the
#     skirt; weighted from the posed arm's skin (the loose bell mostly on the upper arm), then carried back to the rest
#     by the inverse of each vertex's blend of the bones' turns, so posing the arms again gives the fitted sleeve.
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0])
PICS = os.path.abspath(argv[1]) if len(argv) > 1 else None
LMJ = argv[2] if len(argv) > 2 else os.path.join(os.path.dirname(bpy.data.filepath), '..', '..', 'garments',
                                                  'silhouettes-f', 'landmarks.json')
LMK = json.load(open(LMJ)); LM = LMK['height_z']
print('landmarks', LMJ, LM)

# --- the blueprint's camera (base-silhouettes.py's underlays): rows of its pictures to heights
BP_SCALE, BP_RES, BP_Z = 1.95, (1024, 1536), 0.84
PX = BP_SCALE / BP_RES[1]
zrow = lambda y: BP_Z + (BP_RES[1] / 2 - y) * PX

# --- measures, from her landmarks
NECK, SHOULDER, BUST, UB, WAIST = LM['neck'], LM['shoulder'], LM['bust'], LM['underbust'], LM['waist']
CORSET = (WAIST - 1.35 * (UB - WAIST), UB + 0.002)   # blueprint y490-553: from the underbust, about her waist
# Jan's original reference (2026-12-06; the blueprint had covered its open front by accident): no collar, the
# over-robe's lapels lie round the back of the neck and sweep wide round the bust down to the band, and the strapless
# bodice's dark top edge runs just over the bust's fullest line, the top half of her bust bare above it
NECKLINE = (BUST + 0.12 * (SHOULDER - BUST), 0.009)   # the bodice's dark top edge, just over the bust's fullest line: only its top half shows (Jan); width
ZLOW = CORSET[0] + 0.02                     # overlay and bodice go down under the band to here
SKIRT_TOP = CORSET[0] + 0.012
# the overlay's opening: half-width at each height (from the reference, scaled by her shoulders): round the neck,
# out past the collarbones, widest round the outside of the bust, in again to the band
W = [(CORSET[0], 0.075), (WAIST, 0.078), (UB, 0.092), ((UB + BUST) / 2, 0.118), (BUST, 0.128),
     ((BUST + SHOULDER) / 2, 0.100), (SHOULDER, 0.072), (NECK, 0.058), (NECK + 0.04, 0.055)]
TRIM = 0.012               # the trim lines' width (blueprint ~10 px)
MARGIN = dict(overlay=0.011, bodice=0.006, corset=0.022, collar=0.012)
HEM = dict(rx=0.333, ry_front=0.26, ry_back=0.30, z=0.01)   # blueprint: 68 cm across, 26 cm forward, 30 cm back
FLARE_P = (1.3, 0.85)      # how late the skirt flares (front and sides, back): 1 a straight A-line, more keeps it close until low
GATHER = 0.012            # the skirt puffs out this far under the band's edge, then falls
FOLDS = 20
# slits (Jan, 2026-12-06, after the run checks: a floor-length skirt can't close round a running stride): one at the
# front and one at the back, from SLIT_TOP of the way from her knees up to her hips down to the hem, cut but closed at
# rest. Below them the skirt is a left and a right half, each riding its own leg: a running knee carries its half
# forward, the trailing leg its half back (side slits didn't help: the knee went through the front)
SLIT_TOP = 1.0            # (at her hips: a sprinting thigh lifts nearly level, its knee above a lower slit)
SLITS = (270.0, 90.0)       # degrees round from her left (+X): her front, her back
# sleeves, posed (lengths along the arm from the shoulder joint; TE is the elbow's distance, TW the wrist's)
ARMS_OUT = {'UpperArm': 18, 'LowerArm': 16, 'Hand': 14}   # degrees out from straight down, as the underlays
ARMS_STAND = {'UpperArm': (8, 3), 'LowerArm': (6, 13), 'Hand': (4, 13)}   # base-clip.py's Stand: (out, forward)
SLEEVE_MARGIN = 0.009
SLEEVE_TOP = 0.02          # the sleeve's top seam, along the arm from the shoulder joint (halfway down the shoulder)
T_FLARE = 1.35             # where the bell (a flounce) is sewn on, as a share of the way to the elbow
BELL_LEN = (0.39, 0.58)    # the flounce's length from the elbow: its short side (outside) and its long point
BELL_POINT = 0.7           # radians from the inside of the arm (toward the body) round to the back: the long point
BELL_SPREAD = 0.6          # how soon the length grows going round from the outside (lower: sooner, a rounder hem)
BELL_FLARE = 18            # degrees out from straight down that the flounce falls (blueprint: 36.7 cm out, 35 deep)
BELL_EASE = 0.5            # how far, as a share of its length, it first follows the forearm before falling
CLEAR = 0.012              # the bell kept this far off the skirt and the trunk
HAND_CLEAR = 0.015         # and this far off the skin of her hand
NT = 240

arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
if arm.animation_data: arm.animation_data.action = None
pb = arm.pose.bones
for b in pb: b.matrix_basis.identity()
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
bme = body.evaluated_get(dg).to_mesh()
BV = [body.matrix_world @ v.co for v in bme.vertices]
gn = {g.index: g.name for g in body.vertex_groups}
dom = [max(((x.weight, gn[x.group]) for x in v.groups), default=(0, ''))[1] for v in body.data.vertices]
ARMB = ('Arm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')
isarm = [any(k in n for k in ARMB) for n in dom]
deform = {b.name for b in arm.data.bones if b.use_deform}
WB = [{gn[x.group]: x.weight for x in v.groups if gn[x.group] in deform and x.weight > 0} for v in body.data.vertices]


def skin(keep, P=None):
    tris = []
    for p in bme.polygons:
        vs = list(p.vertices)
        if sum(keep(i) for i in vs) * 2 > len(vs):
            tris += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
    return BVHTree.FromPolygons(P or BV, tris), tris


TRUNK = skin(lambda i: not isarm[i])
# the cross-sections also take the arms' roots (the back and front of the armpit), so the armhole wall covers them
WALL = skin(lambda i: not isarm[i] or abs(BV[i].x) < 0.18)
ARMS = {s: skin(lambda i, s=s: isarm[i] and dom[i][6] == s) for s in 'LR'}
# the sleeves' shape also takes the top of the shoulder (the clavicle bone's skin), so the sleeve head covers it
SHAPE = {s: skin(lambda i, s=s: (isarm[i] and dom[i][6] == s) or dom[i] == f'J_Bip_{s}_Shoulder') for s in 'LR'}
H = lambda n: arm.matrix_world @ pb[n].head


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


SECT_T = {}


def sect_trunk(k):
    """The cross-section at ZT[k] of the trunk's own skin, never the arm roots (they stand out sideways at rest)."""
    if k not in SECT_T:
        o = Vector((CX, CY(ZT[k]), ZT[k])); pts = []
        for d in D2:
            r = far(TRUNK[0], o, Vector((d[0], d[1], 0)))
            if r: pts.append((CX + d[0] * r, CY(ZT[k]) + d[1] * r))
        SECT_T[k] = pts
    return SECT_T[k]


def rings(z0, z1, margin, axis=None):
    """Hull radii (rows by height, columns by TH) from z0 to z1, about the spine axis or a fixed one."""
    ks = [k for k, z in enumerate(ZT) if z0 - 1e-6 <= z <= z1 + 1e-6]
    R = np.array([hull_r(SECT[k], axis or (CX, CY(ZT[k])), D2) for k in ks]) + margin
    return ZT[ks], fill_nan(R, 0)


def stretch_front(zs, R):
    """Above the bust, the front's profile replaced by its outer hull in the (z, r) plane: the cloth spans from the
    collar to the bust in a straight line instead of following the hollow of her upper chest (the blueprint's side
    view). Blended in round the front (none at the sides and back, where it would lift off the shoulders)."""
    R = R.copy(); k = zs >= BUST - 0.01
    if k.sum() < 3: return zs, R
    for j in range(NT):
        f = min(max((-math.sin(TH[j]) - 0.35) / 0.3, 0), 1)
        if f > 0: R[k, j] += f * (outer_profile(zs[k], R[k, j]) - R[k, j])
    return zs, R


def ring_pts(z, r, axis=None):
    c = axis or (CX, CY(z))
    return np.stack([c[0] + r * D2[:, 0], c[1] + r * D2[:, 1], np.full(NT, z)], 1)


wz = lambda z: float(np.interp(z, [a for a, _ in W], [b for _, b in W]))
JF = NT * 3 // 4  # front centre


def crossings(Q, wf, lim_f=0.85):
    """Where a ring crosses the opening's edge on each side of the front: the first point out from the front centre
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
    kL, pL = scan(1, lim_f * mx)
    kR, pR = scan(-1, -lim_f * mn)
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
ZTOP = NECK + 0.008                                             # the overlay's top: round her neck, just up it (the lapels go round the back of the neck)

# --- Overlay
zs, R = stretch_front(*rings(ZLOW, ZTOP, 0.0))
R = np.maximum(R, smooth_edge(smooth_wrap(R, 2, 1), 2, 0))   # smoothing never pulls cloth in over a corner
# the margin along each column's normal in the (r, z) plane, not just outward: on top of the shoulder, where the
# body is nearly level, the cloth then rides above the skin instead of skimming it
dR = np.gradient(R, zs, axis=0); nl = np.sqrt(1 + dR ** 2)
up = dR < 0                                                     # only where the body narrows going up (shoulders)
m_ = MARGIN['overlay']
RO = R + np.where(up, np.maximum(m_ / nl, 0.004), m_); ZO = zs[:, None] + np.where(up, m_ * (-dR) / nl, 0)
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
spacing = [np.linalg.norm(np.diff(O[i], axis=0), axis=1).sum() / (NCO - 1) for i in range(len(O))]
OVER = grid('Overlay', O, False, ('Cloth', 'Trim'),
            lambda i, j: 1 if j * spacing[i] < TRIM or (NCO - 2 - j) * spacing[i] < TRIM or i == NRO - 2 else 0, spine)
# (its top row trimmed too: the lapels' edge runs on round the back of her neck; no collar, as the reference)

# --- Bodice: the front from under the band up to the dark bar across her chest, its top; above it the neckline is
# open between the overlay's lapels (Jan: "the front should be open", as the reference)
NECK_TOP = NECKLINE[0] + NECKLINE[1] / 2
zs, R = stretch_front(*rings(ZLOW, NECK_TOP, MARGIN["bodice"]))
R = np.maximum(R, smooth_edge(smooth_wrap(R, 2, 1), 1, 0))
zb = sorted(set(np.round(np.r_[zs, NECKLINE[0] - NECKLINE[1] / 2,
                               NECKLINE[0] + NECKLINE[1] / 2], 5)))
rows = []
for z in zb:
    r = np.array([np.interp(z, zs, R[:, j]) for j in range(NT)])
    Q = ring_pts(z, r); kL, pL, kR, pR = crossings(Q, lambda zz: wz(zz) + 0.035, 0.97)   # well under the lapels
    rows.append(resample([pR] + arc(Q, kR + 1, kL - 1) + [pL], 32))
bar = lambda i: abs((zb[i] + zb[i + 1]) / 2 - NECKLINE[0]) < NECKLINE[1] / 2
grid('Bodice', np.array(rows), False, ('Cloth', 'Trim'), lambda i, j: 1 if bar(i) else 0, spine)

# --- Corset: a band following her shape at the waist (her hourglass), never inside the layers under it
zs, R = rings(*CORSET, MARGIN['corset'])
R = smooth_edge(smooth_wrap(R, 3, 1), 3, 0)
R = np.maximum(R, rings(*CORSET, MARGIN['overlay'] + 0.008)[1])
idx = np.linspace(0, len(zs) - 1, 14).round().astype(int)
grid('Corset', np.stack([ring_pts(zs[k], R[k])[::2] for k in idx]), True, ('Corset',), None, spine)

# --- Skirt: about a fixed axis under the waist
AX = (CX, CY(WAIST - 0.08))
zs, HR = rings(0.0, 1.43, 0.0, AX)
HR = smooth_edge(smooth_wrap(HR, 2, 1), 2, 0)
hr = lambda z: np.array([np.interp(z, zs, HR[:, j]) for j in range(NT)])
NCS, NRS = NT // 2, 48
TS = TH[::2]
rx, ryf, ryb = HEM['rx'], HEM['ry_front'], HEM['ry_back']
ry = ryf + (ryb - ryf) * np.maximum(0, np.sin(TS))
RHEM = 1 / np.sqrt(np.cos(TS) ** 2 / rx ** 2 + np.sin(TS) ** 2 / ry ** 2)
fp = FLARE_P[0] + (FLARE_P[1] - FLARE_P[0]) * np.maximum(0, np.sin(TS)) ** 2   # fuller behind, over her seat
rng = np.random.default_rng(7)
ph = rng.uniform(0, 2 * math.pi, 3)
fold = lambda u: 0.62 * np.cos(FOLDS * TS + ph[0]) + 0.38 * np.cos(13 * TS + ph[1] + 3 * u)
hem = np.maximum(HEM['z'] - 0.012 * np.maximum(0, np.sin(TS)) + 0.006 * fold(1.0), 0.004)
z_c = CORSET[0]
RTOP = hr(z_c)[::2] + MARGIN['corset'] - 0.004 + GATHER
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
    # ... or the skirt's own fall, close under the band and flaring low down, whichever is further out
    u = np.clip((z_c - ZS[:, j]) / (z_c - hem[j]), 0, 1)
    ENV[:, j] = np.where(low, RTOP[j] + (RHEM[j] - RTOP[j]) * u ** fp[j], 0)
RB = np.maximum(RB, ENV)
S = np.zeros((NRS, NCS, 3))
for i in range(NRS):
    z = ZS[i]
    u = np.clip((z_c - z) / (z_c - hem), 0, 1)
    r = RB[i] + 0.024 * u ** 1.2 * fold(u)
    S[i] = np.stack([AX[0] + r * np.cos(TS), AX[1] + r * np.sin(TS), z], 1)
SKIRT = grid('Skirt', S, True, ('Cloth',), None, lambda c: Vector((AX[0], AX[1], c.z)))
SKIRT['grid'] = (NRS, NCS)                  # rows from the band down, columns round from her left (for the rig)
# the slits: the vertical edges at each slit's column, below the slit's top, split (each panel keeps its own copy of
# the edge's vertices, in the same place: closed at rest). Every vertex keeps its grid index for the rig ('grid' attribute)
SLIT_Z = LM['knee'] + SLIT_TOP * (LM['hips'] - LM['knee'])
bm = bmesh.new(); bm.from_mesh(SKIRT.data)
gl = bm.verts.layers.int.new('grid')
for v in bm.verts: v[gl] = v.index
bm.verts.ensure_lookup_table()
cut = []
for deg in SLITS:
    js = int(round(deg / 360 * NCS)) % NCS
    for i in range(NRS - 1):
        a, b = bm.verts[i * NCS + js], bm.verts[(i + 1) * NCS + js]
        if a.co.z < SLIT_Z and b.co.z < SLIT_Z:
            cut += [e for e in a.link_edges if e.other_vert(a) is b]
bmesh.ops.split_edges(bm, edges=cut)
bm.to_mesh(SKIRT.data); bm.free(); SKIRT.data.update()
SKIRT['slits'] = [int(round(d / 360 * NCS)) % NCS for d in SLITS]; SKIRT['slit_z'] = SLIT_Z
print(f'Skirt: side slits from z {SLIT_Z:.3f} down, {len(cut)} edges cut, {len(SKIRT.data.vertices)} vertices')
SR = np.linalg.norm(S[:, :, :2] - np.array(AX), axis=2)         # the skirt's radius by row and column


def trunk_r(z, th):
    """How far out from the trunk's axis the dress is at height z, angle th (for keeping the bells off it)."""
    if z <= SKIRT_TOP:
        j = int(round((th % (2 * math.pi)) / (2 * math.pi) * NCS)) % NCS
        return float(np.interp(z, ZS[::-1, j], SR[::-1, j])), AX
    k = int(round(min(max(z, 0), 1.445) / 0.005)); c = (CX, CY(z))
    return float(hull_r(sect_trunk(k), c, np.array([[math.cos(th), math.sin(th)]]))[0]) + MARGIN['corset'], c


# --- weights from the body's skin (trunk parts at rest): the arm's root only for cloth right round the shoulder joint
def carried(tree_tris, c, P=None):
    tree, tris = tree_tris
    p, _, fi, _ = tree.find_nearest(c); tri = tris[fi]; acc = {}
    for vi, bw in zip(tri, poly_3d_calc([(P or BV)[x] for x in tri], p)):
        for g, w in WB[vi].items(): acc[g] = acc.get(g, 0) + w * bw
    return acc


def smooth_weights(o, ws, n):
    nb = [[] for _ in o.data.vertices]
    for e in o.data.edges: x, y = e.vertices; nb[x].append(y); nb[y].append(x)
    for _ in range(n):
        new = []
        for k, w in enumerate(ws):
            if not nb[k]: new.append(w); continue
            acc = {g: x * 0.5 for g, x in w.items()}
            for q in nb[k]:
                for g, x in ws[q].items(): acc[g] = acc.get(g, 0) + x * 0.5 / len(nb[k])
            new.append(acc)
        ws = new
    out = []
    for w in ws:
        top = sorted(w.items(), key=lambda kv: -kv[1])[:4]; t = sum(x for _, x in top) or 1
        top = [(g, x / t) for g, x in top if x / t > 0.01]; t = sum(x for _, x in top)
        out.append({g: x / t for g, x in top})      # summing to 1 again: Blender divides by the sum, so must the
    return out                                      # inverse that carries a posed part back to the rest


def attach(o, ws):
    o.vertex_groups.clear()
    for g in sorted({g for w in ws for g in w}): o.vertex_groups.new(name=g)
    for k, w in enumerate(ws):
        for g, x in w.items(): o.vertex_groups[g].add([k], x, 'REPLACE')
    o.parent = arm
    md = o.modifiers.new('Armature', 'ARMATURE'); md.object = arm; md.show_in_editmode = True; md.show_on_cage = True


TRUNKPARTS = [o for o in bpy.data.objects if o.type == 'MESH' and o is not body]
XA = abs(H('J_Bip_L_UpperArm').x)                               # the shoulder joint, out from the middle
trunk_only = lambda acc: {g: w for g, w in acc.items() if not any(k in g for k in ARMB)} or {'J_Bip_C_Chest': 1.0}
for o in TRUNKPARTS:
    ws = []
    for vtx in o.data.vertices:
        acc = carried(WALL if o.name == 'Overlay' else TRUNK, vtx.co)
        # only the overlay's shoulders follow the arms, from the shoulder joint outward (blended over 5 cm); toward
        # the neck it stays on the trunk, or lowering the arm drags it off the top of her shoulder; below the
        # armpits it keeps to the trunk too
        f = 0.0
        if o.name == 'Overlay' and vtx.co.z >= UB + 0.01 and \
                min((vtx.co - H(f'J_Bip_{x}_UpperArm')).length for x in 'LR') <= 0.15:
            f = 1.0      # (with no collar to stay joined to, the shoulders follow her skin all the way in)
        if f < 1:
            tr = trunk_only(acc); t = sum(acc.values()) or 1
            acc = {g: f * acc.get(g, 0) / t + (1 - f) * tr.get(g, 0) / sum(tr.values()) for g in set(acc) | set(tr)}
        ws.append(acc)
    attach(o, smooth_weights(o, ws, 8))


# --- the arms posed like the blueprint
def turn(name, q):
    bpy.context.view_layer.update()
    m = pb[name].matrix; p = m.translation.copy()
    pb[name].matrix = Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ m


def pose_arms(spec=None):
    """The arms posed: degrees out from straight down (the blueprint's, ARMS_OUT), or (out, forward) pairs."""
    for s in 'LR':
        for x, y in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand'), ('Hand', 'Middle1')):
            bpy.context.view_layer.update()
            d = (H(f'J_Bip_{s}_{y}') - H(f'J_Bip_{s}_{x}')).normalized()
            sg = 1 if s == 'L' else -1; a_ = (spec or ARMS_OUT)[x]
            if isinstance(a_, tuple):
                o, f = map(math.radians, a_); to = Vector((sg * math.sin(o), -math.sin(f), -math.cos(o) * math.cos(f)))
            else:
                o = math.radians(a_); to = Vector((sg * math.sin(o), -0.06, -math.cos(o)))
            turn(f'J_Bip_{s}_{x}', d.rotation_difference(to.normalized()))
    bpy.context.view_layer.update()


def rest_pose():
    for b in pb: b.matrix_basis.identity()
    bpy.context.view_layer.update()


def skinning():
    """Each bone's turn from the rest to the pose, in world space."""
    return {b.name: np.array(arm.matrix_world @ pb[b.name].matrix @ b.matrix_local.inverted() @ arm.matrix_world.inverted())
            for b in arm.data.bones}


def evaluated(o):
    d = bpy.context.evaluated_depsgraph_get(); m = o.evaluated_get(d).to_mesh()
    return [o.matrix_world @ v.co for v in m.vertices], [tuple(p.vertices) for p in m.polygons]


pose_arms()
MP = skinning()
BVP = evaluated(body)[0]
ARMSP = {s: (BVHTree.FromPolygons(BVP, ARMS[s][1]), ARMS[s][1]) for s in 'LR'}
SHAPEP = {s: BVHTree.FromPolygons(BVP, SHAPE[s][1]) for s in 'LR'}
BODYP = BVHTree.FromPolygons(BVP, [t for p in body.data.polygons for t in
                                   ((p.vertices[0], p.vertices[k], p.vertices[k + 1]) for k in range(1, len(p.vertices) - 1))])
to_rest = lambda w, p: Vector((np.linalg.inv(sum(MP[g] * x for g, x in w.items()) / sum(w.values()))
                               @ np.array([*p, 1.0]))[:3])


def clear_posed(o, gap, n=3):
    """Pushes a part off the posed skin (the skin and the cloth follow the arms by different weights, so a part
    that clears her at rest can sink into her shoulders when the arms come down), then carries it back to the rest."""
    P, _ = evaluated(o)
    push = np.zeros((len(P), 3))
    for k, p in enumerate(P):
        loc, nrm, _, _ = BODYP.find_nearest(p)
        d = (p - loc).dot(nrm)
        if d < gap: push[k] = np.array(nrm[:]) * (gap - d)
    nb = [[] for _ in P]
    for e in o.data.edges: x, y = e.vertices; nb[x].append(y); nb[y].append(x)
    for _ in range(n):            # spread each push to its neighbours, never weakening one
        sm = np.array([push[k] * 0.5 + 0.5 * np.mean(push[nb[k]], 0) if nb[k] else push[k] for k in range(len(P))])
        push = np.where(np.linalg.norm(sm, axis=1, keepdims=True) > np.linalg.norm(push, axis=1, keepdims=True), sm, push)
    moved = np.flatnonzero(np.linalg.norm(push, axis=1) > 1e-5)
    for k in moved:
        w = {o.vertex_groups[g.group].name: g.weight for g in o.data.vertices[k].groups}
        o.data.vertices[k].co = to_rest(w, P[k] + Vector(push[k]))
    print(f'{o.name}: {len(moved)} vertices pushed off her posed skin (most {np.linalg.norm(push, axis=1).max() * 1000:.1f} mm)')


rest_pose()
# at rest first: nothing else covers the top of her shoulders by the neck (her trapezius bumps up under the
# overlay's flat top rows)
MP = skinning(); BVP = BV
BODYP = BVHTree.FromPolygons(BVP, [t for p in body.data.polygons for t in
                                   ((p.vertices[0], p.vertices[k], p.vertices[k + 1]) for k in range(1, len(p.vertices) - 1))])
for name, gap in (('Overlay', 0.008), ('Bodice', 0.005)):
    clear_posed(bpy.data.objects[name], gap)

pose_arms(); MP = skinning(); BVP = evaluated(body)[0]
BODYP = BVHTree.FromPolygons(BVP, [t for p in body.data.polygons for t in
                                   ((p.vertices[0], p.vertices[k], p.vertices[k + 1]) for k in range(1, len(p.vertices) - 1))])
for name, gap in (('Overlay', 0.007), ('Bodice', 0.005)):
    clear_posed(bpy.data.objects[name], gap)
bpy.context.view_layer.update()
OVP, OVF = evaluated(OVER)
OVT = BVHTree.FromPolygons(OVP, OVF)

# --- Sleeves, with the arms posed
NPH = 48
PH = np.linspace(0, 2 * math.pi, NPH, endpoint=False)          # 0 the arm's top (outside, arms down), 90 front, 180 inside
PH96 = np.linspace(0, 2 * math.pi, 96, endpoint=False)
DOWN = np.array([0, 0, -1.0])
SLEEVES = []
for s, sg in (('L', 1), ('R', -1)):
    A = np.array(H(f'J_Bip_{s}_UpperArm')[:]); hand = np.array(H(f'J_Bip_{s}_Hand')[:])
    a = (hand - A) / np.linalg.norm(hand - A); TW = float(np.linalg.norm(hand - A))
    TE = float(np.linalg.norm(np.array(H(f'J_Bip_{s}_LowerArm')[:]) - A))
    Ru = MP[f'J_Bip_{s}_UpperArm'][:3, :3]                         # the T-pose's top and front, turned with the arm
    UP = Ru @ np.array([0, 0, 1.0]); UP -= (UP @ a) * a; UP /= np.linalg.norm(UP)
    FR = np.cross(a, UP) * -sg                                     # the front: -Y for both arms
    if FR[1] > 0: FR = -FR
    tf = T_FLARE * TE
    # where the overlay's armhole wall is at rest, out along the arm: start the sleeve well inside it
    zband = np.abs(O[:, :, 2] - A[2]) < 0.04
    t0 = SLEEVE_TOP                    # sewn on halfway down the shoulder; the over-robe covers the top (Jan)
    T1 = np.linspace(t0, TW, 40)
    base = []
    for t in T1:
        o = A + a * t; pts = []
        for p in PH96:
            d = np.cos(p) * UP + np.sin(p) * FR
            r = far(SHAPEP[s], Vector(o), Vector(d), 0.3)
            if r: pts.append((np.cos(p) * r, np.sin(p) * r))
        base.append(hull_r(pts, (0, 0), np.stack([np.cos(PH), np.sin(PH)], 1)))
    base = smooth_edge(smooth_wrap(fill_nan(np.array(base), 0), 2, 1), 3, 0) + SLEEVE_MARGIN
    bt = lambda t, j: float(np.interp(min(t, TW), T1, base[:, j]))
    PHP = math.pi + BELL_POINT                                  # the bell's longest point: inside, round toward the back
    wph = ((1 + np.cos(PH - PHP)) / 2) ** BELL_SPREAD
    NR1, NR2 = 8, 24
    rows = []
    tuck = np.zeros((NR1, NPH)); RR = np.zeros((NR1, NPH))
    for i in range(NR1):     # the sleeve head tucks under the overlay wherever the overlay is over it
        t = t0 + (tf - t0) * i / (NR1 - 1)
        for j, p in enumerate(PH):
            d = np.cos(p) * UP + np.sin(p) * FR; RR[i, j] = r = bt(t, j)
            hit = OVT.ray_cast(Vector(A + a * t), Vector(d), r + 0.03)
            # over it, facing out along the ray (not the armhole's wall, which the ray crosses side-on); with the arm
            # down the overlay on top of the shoulder faces along the arm, so the arm's line can't tell them apart
            if hit[0] is not None and abs(hit[1].dot(Vector(d))) > 0.4:
                # as deep as it takes to be 4 mm under the overlay (the head's hull bridges out past it over the
                # shoulder's top), but never nearer than 3 mm to her skin along the same line
                sk_ = far(SHAPEP[s], Vector(A + a * t), Vector(d), 0.3) or (r - SLEEVE_MARGIN)
                tuck[i, j] = min(max(r - (hit[3] - 0.004), 0), max(r - (sk_ + 0.003), 0))
            elif t < 0.03:   # the head's inner end, past the overlay's top: down on her skin, not a flap off it
                sk_ = far(SHAPEP[s], Vector(A + a * t), Vector(d), 0.3)
                if sk_: tuck[i, j] = max(r - (sk_ + 0.005), 0)
    tuck = smooth_edge(smooth_wrap(tuck, 3, 1), 1, 0)            # an even tuck, no saw-tooth
    print(f'  sleeve head tucked under the overlay at {int((tuck > 1e-4).sum())} of {tuck.size} points, at most {tuck.max() * 1000:.1f} mm')
    for i in range(NR1):
        t = t0 + (tf - t0) * i / (NR1 - 1)
        rows.append([A + a * t + (RR[i, j] - tuck[i, j]) * (np.cos(p) * UP + np.sin(p) * FR) for j, p in enumerate(PH)])
    # the bell: a circular flounce sewn on at the elbow, hanging like a small circle skirt. Each column of cloth
    # leaves the elbow ring along the forearm and turns to fall at BELL_FLARE out from straight down, in its own
    # direction round the arm, for its own length (short outside, long inside and behind); never inside the
    # forearm's sleeve; the skirt pushes the inside away below (next)
    P0 = np.array(rows[-1]); fl = math.radians(BELL_FLARE)

    def off_arm(B, j):
        """Never inside the forearm's sleeve, and HAND_CLEAR off the skin of her hand (its own posed skin: the thumb
        isn't on the arm's line)."""
        q = B - A; t = q @ a; rad = q - t * a; rho = np.linalg.norm(rad)
        if t <= TW and rho < bt(t, j): return A + t * a + rad / max(rho, 1e-6) * bt(t, j)
        if t > TW - 0.03:
            loc, nrm, _, dist = ARMSP[s][0].find_nearest(Vector(B))
            if loc is not None and dist < 0.08:
                d = (Vector(B) - loc).dot(nrm)
                if d < HAND_CLEAR: return B + np.array(nrm[:]) * (HAND_CLEAR - d)
        return B
    for i in range(1, NR2 + 1):
        v = i / NR2; row = []
        for j, p in enumerate(PH):
            out = np.cos(p) * UP + np.sin(p) * FR
            ho = out - (out @ DOWN) * DOWN; ho /= max(np.linalg.norm(ho), 1e-6)      # its way out, level
            ell = BELL_LEN[0] + (BELL_LEN[1] - BELL_LEN[0]) * wph[j] + 0.015 * np.cos(7 * p) * wph[j]
            E = P0[j] + ell * (np.sin(fl) * ho + np.cos(fl) * DOWN)
            C = P0[j] + a * BELL_EASE * ell
            B = (1 - v) ** 2 * P0[j] + 2 * v * (1 - v) * C + v ** 2 * E
            B = B + out * 0.022 * v ** 2 * np.cos(6 * p + 0.5) * (0.4 + 0.6 * wph[j])   # folds toward the rim
            row.append(off_arm(B, j))
        rows.append(row)
    G = np.array(rows)
    # keep the bell off the skirt and the trunk: pushed sideways, away from her, until it clears (pushed straight
    # out from the skirt's middle instead, the inside of the bell wrapped round the front and back of her hips), the
    # push smoothed
    def inside(p):
        rt, c = trunk_r(p[2], math.atan2(p[1] - (AX[1] if p[2] <= SKIRT_TOP else CY(p[2])),
                                         p[0] - (AX[0] if p[2] <= SKIRT_TOP else CX)))
        return rt + CLEAR - np.linalg.norm(p[:2] - np.array(c))
    push = np.zeros(G.shape)
    for i in range(NR1, len(G)):
        for j in range(NPH):
            p = G[i, j]
            if inside(p) <= 0: continue
            lo, hi = 0.0, 0.6
            for _ in range(14):
                mid = (lo + hi) / 2
                if inside(p + np.array([sg * mid, 0, 0])) > 0: lo = mid
                else: hi = mid
            push[i, j, 0] = sg * hi
    for _ in range(4):
        sm = smooth_edge(smooth_wrap(push, 1, 1), 1, 0)
        push = np.where(np.linalg.norm(sm, axis=2, keepdims=True) > np.linalg.norm(push, axis=2, keepdims=True), sm, push)
    G = G + push
    G[NR1:] = np.array([[off_arm(G[i, j], j) for j in range(NPH)] for i in range(NR1, len(G))])
    print(f'Sleeve{s}: elbow {TE:.3f}, wrist {TW:.3f}, flare from {tf:.3f}; {int((np.linalg.norm(push, axis=2) > 1e-4).sum())} '
          f'bell points kept off the dress (most {np.linalg.norm(push, axis=2).max() * 100:.1f} cm)')
    # weights in the pose: the posed arm's skin; the loose bell (more than ~6 cm off the arm) mostly the upper arm,
    # so a raised forearm doesn't drag it up flat
    me = bpy.data.meshes.new('tmp'); n_, m_ = G.shape[:2]
    me.from_pydata(G.reshape(-1, 3).tolist(), [], [(i * m_ + j, i * m_ + (j + 1) % m_, (i + 1) * m_ + (j + 1) % m_,
                                                    (i + 1) * m_ + j) for i in range(n_ - 1) for j in range(m_)])
    me.update(calc_edges=True); tmp = bpy.data.objects.new('tmp', me)
    E = [np.array(H(f'J_Bip_{s}_{x}')[:]) for x in ('UpperArm', 'LowerArm', 'Hand')]

    def arm_d(c):
        d = []
        for p, q in ((E[0], E[1]), (E[1], E[2])):
            t = min(max((c - p) @ (q - p) / ((q - p) @ (q - p)), 0), 1); d.append(np.linalg.norm(c - p - t * (q - p)))
        return min(d)
    ws = []
    for c in G.reshape(-1, 3):
        w = carried(ARMSP[s], Vector(c), BVP)
        f = min(max((arm_d(c) - 0.055) / 0.05, 0), 1); f = f * f * (3 - 2 * f)
        if f > 0:
            w = {k: x * (1 - f) for k, x in w.items()}
            for k, x in ((f'J_Bip_{s}_UpperArm', 0.85), (f'J_Bip_{s}_LowerArm', 0.15)): w[k] = w.get(k, 0) + f * x
        ws.append(w)
    ws = smooth_weights(tmp, ws, 3)
    bpy.data.objects.remove(tmp); bpy.data.meshes.remove(me)
    Gr = np.array([to_rest(w, p)[:] for w, p in zip(ws, G.reshape(-1, 3))]).reshape(G.shape)
    Av, av = Vector(A), Vector(a)
    o = grid(f'Sleeve{s}', G, True, ('Cloth',), None, lambda c: Av + av * (c - Av).dot(av))   # faces out, in the pose
    for v, p in zip(o.data.vertices, Gr.reshape(-1, 3)): v.co = Vector(p)                  # then at rest
    attach(o, ws)
    o['grid'] = (NR1 + NR2, NPH); o['seam_row'] = NR1 - 1; o['long_point'] = PHP   # for the rig: the bell's rows
    bpy.context.view_layer.update()
    err = np.linalg.norm(np.array([p[:] for p in evaluated(o)[0]]) - G.reshape(-1, 3), axis=1)
    print(f'  sleeve head from {t0:.3f} along the arm; posed again it lands within {err.max() * 1000:.2f} mm '
          f'of its built shape (mean {err.mean() * 1000:.2f})')
    SLEEVES.append((o, A, a, UP, FR, t0, tf, bt))
    # past the sleeve head the overlay goes under the sleeve (shingled: head under the overlay, then the overlay
    # under the sleeve), so the seam reads as the sleeve's clean top edge, not two surfaces cutting each other
    owg = [{OVER.vertex_groups[g.group].name: g.weight for g in v.groups} for v in OVER.data.vertices]
    moved = 0
    for k, v in enumerate(OVER.data.vertices):
        q = np.array(OVP[k][:]) - A; t = q @ a
        if t < t0 + 0.02 or t > tf: continue
        rad = q - t * a; rho = np.linalg.norm(rad)
        if rho < 1e-6 or (rad @ UP) < -0.5 * rho: continue        # never the armpit
        php = math.atan2(rad @ FR, rad @ UP) % (2 * math.pi); j = int(round(php / (2 * math.pi) * NPH)) % NPH
        rs = bt(t, j); f = min((t - t0 - 0.02) / 0.015, 1.0)
        if rho < rs + 0.012:
            new = rho + (max(min(rho, rs - 0.005), rho - 0.015) - rho) * f
            v.co = to_rest(owg[k], A + t * a + rad / rho * new); moved += 1
    print(f'  overlay under Sleeve{s}: {moved} vertices')

# --- the game's stand (base-clip.py's Stand: the arms straighter than the blueprint's): her shoulders' skin rises
# further there, so everything round the shoulders is pushed off her skin in that pose too (outward only)
rest_pose(); pose_arms(ARMS_STAND)
MP = skinning(); BVP = evaluated(body)[0]
BODYP = BVHTree.FromPolygons(BVP, [t for p in body.data.polygons for t in
                                   ((p.vertices[0], p.vertices[k], p.vertices[k + 1]) for k in range(1, len(p.vertices) - 1))])
for name, gap in (('Overlay', 0.007), ('Bodice', 0.005)):   # (not the sleeves: their heads stood up as flaps)
    clear_posed(bpy.data.objects[name], gap)
rest_pose(); pose_arms()

# the open neckline, for the checks (here and garment-spring-check.py): skin inside it, at rest, is meant to show
OPEN = {'z0': NECK_TOP - 0.004, 'W': [list(x) for x in W], 'cx': CX, 'cy': [[float(z), CY(z)] for z in np.arange(1.1, 1.46, 0.05)]}
arm['open_front'] = json.dumps(OPEN)


def open_front(c, o=OPEN):
    if c.z < o['z0']: return False
    cy = float(np.interp(c.z, *zip(*o['cy']))); w = float(np.interp(min(c.z, o['W'][-1][0]), *zip(*o['W'])))
    return c.y < cy and abs(c.x - o['cx']) < w + 0.01


# --- the posed copy, then the rest
bpy.context.view_layer.update()
POSED = OUT.rsplit('.', 1)[0] + '-posed.blend'
bpy.ops.wm.save_as_mainfile(filepath=POSED, copy=True)
rest_pose()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT, 'and', POSED)

# --- pictures: the T-pose, then the arms posed like the blueprint, through the blueprint's camera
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
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; sc.camera = cam
    VIEWS = {'front': ((0.003, -5, BP_Z), (90, 0, 0)), 'left': ((5, 0, BP_Z), (90, 0, 90)),
             'back': ((0.003, 5, BP_Z), (90, 0, 180))}

    def shots(tag, scale, where=None, res=(900, 1000)):
        cam.data.ortho_scale = scale; sc.render.resolution_x, sc.render.resolution_y = res
        for v, (loc, rot) in VIEWS.items():
            cam.location = loc; cam.rotation_euler = [math.radians(x) for x in rot]
            sc.render.filepath = os.path.join(where or PICS, f'draft-{tag}-{v}.png')
            bpy.ops.render.render(write_still=True)

    bp_shots = lambda tag, where=None: shots(tag, BP_SCALE, where, BP_RES)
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
            if open_front(BV[i]): continue                             # the open neckline shows her skin
            nrm = (body.matrix_world.to_3x3() @ v.normal).normalized()
            if cloth.ray_cast(c + nrm * 1e-4, nrm, 0.6)[0] is None:
                out[n] = out.get(n, 0) + 1; where.append((n[6:], tuple(round(x, 3) for x in c)))
        print(f'EXPOSED {tag}:', sum(out.values()), dict(sorted(out.items(), key=lambda kv: -kv[1])))
        print('  at', where[:12])
        for m in body.data.materials:
            if m: m.diffuse_color = RED
        keep = dict(VIEWS)
        VIEWS.update({'right': ((-5, 0, BP_Z), (90, 0, -90)), 'front34': ((3.5, -3.5, BP_Z), (90, 0, 45)),
                      'back34': ((-3.5, 3.5, BP_Z), (90, 0, 225))})
        shots(tag, 2.0 if tag == 'tpose' else 1.8, CHK)
        VIEWS.clear(); VIEWS.update({'collar': ((1.8, -4.3, 1.33), (90, 0, 22)), 'shoulder': ((-1.8, 4.3, 1.30), (90, 0, 203)),
                                     'armpit': ((4.6, -1.2, 1.15), (90, 0, 75))})
        shots(tag, 0.55, CHK)
        VIEWS.clear(); VIEWS.update(keep)
        for m in body.data.materials:
            if m: m.diffuse_color = SKIN

    shots('tpose', 2.0)
    exposed('tpose')
    pose_arms()
    bp_shots('down')
    exposed('down')
    # flat silhouettes of the dress alone (white on black), for laying over the blueprint
    sh.light = 'FLAT'; sh.color_type = 'SINGLE'; sh.single_color = (1, 1, 1); sh.show_cavity = False
    sc.world.color = (0, 0, 0); body.hide_render = True
    try: sc.view_settings.view_transform = 'Standard'
    except TypeError as e: print(e)
    bp_shots('sil', CHK)
    # flat part colours (cloth white, trim red, corset blue, on green), to check what sits inside the outline
    sh.color_type = 'MATERIAL'; sc.world.color = (0, 1, 0)
    for k, c in (('Cloth', (1, 1, 1, 1)), ('Trim', (1, 0, 0, 1)), ('Corset', (0, 0, 1, 1))):
        MATS[k].diffuse_color = c
    bp_shots('parts', CHK)
    print('pictures in', PICS)
