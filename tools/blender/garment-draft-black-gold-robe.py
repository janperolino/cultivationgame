# A draft of Jan's black-and-gold robe (blueprint 2026-12-06, drawn on basebody-f's own underlays: four views that
# share base-silhouettes.py's camera): a black robe with an off-shoulder neckline under a wide gold band that runs
# straight across the back, over the upper arms and down the front as two crossed lapels; a gold-embroidered
# waistband on her waist; wide bell sleeves hanging past the hands with gold cuffs; a full gathered floor-length
# skirt, open in a narrow slit down the front from the knee (her legs show through it, no underskirt), with a gold hem.
# Embroidery, peonies and the lattice panels are texture (later); the gold band, lapels, waistband, cuff and hem trims
# and the slit are geometry.
#   blender -b <body.blend> -P tools/blender/garment-draft-black-gold-robe.py -- <out.blend> [<pictures dir>]
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-draft-black-gold-robe.py -- \
#     art/source/3d/garments/black-gold-robe/black-gold-robe-draft.blend art/source/3d/garments/black-gold-robe
#
# Everything is built in the blueprint's own pose (the arms 18/16/14 degrees out from straight down, as the
# underlays), on the posed body, so the loose sleeves hang as drawn; then each vertex gets the body's weights
# (carried from the nearest skin) and is carried back to the rest pose (the T-pose) through the inverse of its blend
# of the bones: posing the arms down again gives exactly the shape built here. Pictures and checks render through
# the blueprint's camera, so garment-compare.py lays them on the blueprint pixel for pixel.
#
# Parts (separate meshes, clean rings of quads for Jan to tidy):
#   Bodice   fitted to her trunk (convex hull of each cross-section plus a margin, so it keeps her waist) from under
#            the waistband to the neckline: straight across the chest in front, the band's line elsewhere;
#   Band     the gold band's back and sides, its top edge rolled over;  LapelL/LapelR  its front, two crossed lapels
#            laid on the bodice (her left over her right), ending under the waistband;
#   Waist    a straight band over her waist, its edges rolled;
#   Skirt    gathered under the waistband, falling straight over the hips and flaring to an elliptic hem, folds
#            deepening toward the hem, open at the slit (closed and lapped above SLIT top), gold along the hem;
#   SleeveL/R  rings about the posed arm line: fitted to the arm's skin at the top, opening into an elliptic bell
#            whose rim slants down toward the body and the back; gold cuff; never inside the skirt; split at the front
#            from the elbow down (closed at rest) for the forearm to come out.
import bpy, sys, os, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import intersect_point_line
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0])
PICS = os.path.abspath(argv[1]) if len(argv) > 1 else None

# --- the blueprint's measures (heights from its pixels: z = 0.84 + (768 - y) * 1.95 / 1536)
NECK_BACK, NECK_SIDE = 1.338, 1.362    # the band's top edge: centre back, over the arms
BAND_H = 0.036                         # the band's height on the back and arms
BODICE_FRONT = 1.330                   # the bodice's straight top across the chest, between the lapels
BODICE_LOW = 1.10
LAPEL = dict(top=(-0.122, 1.358), end=(0.037, 1.165), w=0.044)   # her right lapel's fold edge, front view; mirrored
WAIST = (1.117, 1.190)                 # blueprint rows 492-550
SKIRT_TOP = 1.15
HEM = dict(rx=0.39, ry_front=0.265, ry_back=0.285, z=0.008)
FLARE_P = 0.85                         # 1 a straight line from the gather to the hem; less flares at once
GATHER = 0.020
FOLDS = 26
# the front slit, from the blueprint's own mask of the opening (blueprint/front-open.png): (z, centre x, width), the
# edges lapped 1.2 cm above it, parting over the last 6 cm
SLIT = dict(rows=((0.81, -0.079, 0.0), (0.73, -0.080, 0.011), (0.65, -0.082, 0.020), (0.58, -0.083, 0.028),
                  (0.50, -0.087, 0.032), (0.42, -0.088, 0.037), (0.35, -0.091, 0.036), (0.27, -0.093, 0.033),
                  (0.20, -0.099, 0.030), (0.12, -0.101, 0.023), (0.0, -0.104, 0.018)), lap=0.012, part=0.06)
_sz = [r[0] for r in SLIT['rows']][::-1]
slit_x = lambda z: float(np.interp(z, _sz, [r[1] for r in SLIT['rows']][::-1]))
slit_g = lambda z: float(np.interp(z, _sz + [_sz[-1] + SLIT['part']], [r[2] for r in SLIT['rows']][::-1] + [-SLIT['lap']]))
T0 = 0.035                             # the sleeve starts this far down the arm from the shoulder joint, under the band
RIM = dict(z0=0.675, zc=0.045, zs=0.025, ax=0.085, ay=0.150, c=(-0.012, 0.022))   # rim height z0 + zc cos + zs sin
BELL_P = 1.5                           # how the bell opens along its length (1 a straight cone)
TRIM = 0.014                           # gold at the cuffs and the hem
NT = 240

arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
gl.rest_pose(arm); gl.pose_arms(arm)
B = gl.Body(arm, body)
H = B.H
BV = B.V

TH = np.linspace(0, 2 * math.pi, NT, endpoint=False)   # 0 = her left (+X), 90 = back (+Y), 270 = front (-Y)
D2 = np.stack([np.cos(TH), np.sin(TH)], 1)
CX = 0.003
ZT = np.arange(0.0, 1.4501, 0.005)
TV = np.array([BV[i][:] for i in range(len(BV)) if not B.isarm[i]])
cy = np.array([(lambda s: (s[:, 1].min() + s[:, 1].max()) / 2 if len(s) else np.nan)(TV[np.abs(TV[:, 2] - z) < 0.006])
               for z in ZT])
cy = gl.smooth_edge(gl.fill_nan(cy[:, None]), 12, 0)[:, 0]
CY = lambda z: float(np.interp(z, ZT, cy))
spine = lambda c: Vector((CX, CY(c.z), c.z))


def sections(tree, axis=None):
    out = []
    for z in ZT:
        c = axis or (CX, CY(z)); o = Vector((c[0], c[1], z)); pts = []
        for d in D2:
            r = gl.far(tree, o, Vector((d[0], d[1], 0)))
            if r: pts.append((c[0] + d[0] * r, c[1] + d[1] * r))
        out.append(pts)
    return out


SECT = sections(B.WALL[0])
SECT_ALL = sections(B.ALL[0])


def rings(z0, z1, margin, axis=None, sect=SECT):
    ks = [k for k, z in enumerate(ZT) if z0 - 1e-6 <= z <= z1 + 1e-6]
    R = np.array([gl.hull_r(sect[k], axis or (CX, CY(ZT[k])), D2) for k in ks]) + margin
    return ZT[ks], gl.fill_nan(R, 0)


MATS = {'Cloth': gl.material('Robe_Cloth', (0.035, 0.034, 0.038)),
        'Gold': gl.material('Robe_Gold', (0.80, 0.60, 0.26)),
        'Waist': gl.material('Robe_Waist', (0.06, 0.055, 0.06))}

# --- Bodice
def neck_top(th):
    c2 = np.cos(th) ** 2
    return np.where(np.sin(th) > 0, NECK_BACK + (NECK_SIDE - NECK_BACK) * c2,
                    BODICE_FRONT + (NECK_SIDE - BODICE_FRONT) * c2 ** 3)


zs, R = rings(BODICE_LOW - 0.01, 1.41, 0.0)
# off the shoulder: from the armpits up the bodice takes the upper arms in too (the band runs over them)
_, RA = rings(BODICE_LOW - 0.01, 1.41, 0.0, sect=SECT_ALL)
R = R + (np.maximum(RA, R) - R) * gl.smoothstep((zs[:, None] - 1.255) / 0.04)
R = np.maximum(R, gl.smooth_edge(gl.smooth_wrap(R, 2, 1), 2, 0))     # smoothing never pulls cloth in over a corner
dR = np.gradient(R, zs, axis=0); nl = np.sqrt(1 + dR ** 2)
up = dR < 0                                                         # the margin along the profile's normal where the
RO = R + np.where(up, np.maximum(0.010 / nl, 0.004), 0.010)         # body narrows going up (the shoulders)
ZO = zs[:, None] + np.where(up, 0.010 * (-dR) / nl, 0)
ZO = np.maximum.accumulate(np.maximum(ZO, zs[:, None] - 0.002), axis=0)
NCB, NRB = 120, 34
THB = TH[::2]
ztop = neck_top(THB)
P = np.zeros((NRB, NCB, 3))
for j in range(NCB):
    jj = 2 * j
    for i in range(NRB):
        z = BODICE_LOW + (ztop[j] - BODICE_LOW) * i / (NRB - 1)
        r = float(np.interp(z, ZO[:, jj], RO[:, jj]))
        P[i, j] = (CX + r * D2[jj, 0], CY(z) + r * D2[jj, 1], z)
UVB = np.stack(np.meshgrid(np.linspace(0, 1, NCB, endpoint=False), np.linspace(0, 1, NRB)), 2)
BOD = gl.grid('Bodice', P, True, (MATS['Cloth'],), None, spine, uv=UVB * (1, 0.25))

# --- Waist: a straight band over her waist (each column the line from bottom to top, pushed out past the ribs)
zs, R = rings(*WAIST, 0.026)
R = np.maximum(R, gl.smooth_wrap(R, 3, 1))
f = ((zs - zs[0]) / (zs[-1] - zs[0]))[:, None]
lin = R[0] + (R[-1] - R[0]) * f
R = lin + np.max(R - lin, axis=0)
idx = np.linspace(0, len(zs) - 1, 10).round().astype(int)
rr = [R[k] for k in idx]; zz = [zs[k] for k in idx]
rows = [(zz[0] + 0.004, rr[0] - 0.007)] + list(zip(zz, rr)) + [(zz[-1] - 0.004, rr[-1] - 0.007)]   # rolled edges
P = np.stack([np.stack([CX + r[::2] * D2[::2, 0], CY(z) + r[::2] * D2[::2, 1], np.full(NT // 2, z)], 1) for z, r in rows])
UVW = np.stack(np.meshgrid(np.linspace(0, 1, NT // 2, endpoint=False), np.linspace(0, 1, len(rows))), 2)
WST = gl.grid('Waist', P, True, (MATS['Waist'],), None, spine, uv=UVW * (1, 0.08))

# --- Skirt: about a fixed axis under the waist; open at the slit
AX = (CX, CY(1.08))
SK_SECT = sections(B.TRUNK[0], AX)
zs, HR = rings(0.0, 1.43, 0.0, AX, SK_SECT)
HR = gl.smooth_edge(gl.smooth_wrap(HR, 2, 1), 2, 0)
NCS, NRS = 160, 52
z_c = WAIST[0]
rx, ryf, ryb = HEM['rx'], HEM['ry_front'], HEM['ry_back']
ellr = lambda th: 1 / np.sqrt(np.cos(th) ** 2 / rx ** 2 + (np.sin(th) / (ryf + (ryb - ryf) * np.maximum(0, np.sin(th)))) ** 2)
rng = np.random.default_rng(7); ph = rng.uniform(0, 2 * math.pi, 3)
fold = lambda th, u: 0.62 * np.cos(FOLDS * th + ph[0]) + 0.38 * np.cos(15 * th + ph[1] + 3 * u)
hem_z = lambda th: np.maximum(HEM['z'] - 0.010 * np.maximum(0, np.sin(th)) + 0.005 * fold(th, 1.0), 0.004)
# the skirt's radius on a full circle of NT directions, for every row height: the body's clearance as its outer hull
# from the gather down (it falls straight over the hips), or its own flare, whichever is further out
RTOP = np.array([np.interp(z_c, zs, HR[:, j]) for j in range(NT)]) + GATHER
ZROW = lambda i, th: SKIRT_TOP + (hem_z(th) - SKIRT_TOP) * i / (NRS - 1)
HZ = hem_z(TH)
RB = np.zeros((NRS, NT)); ZS = np.stack([ZROW(i, TH) for i in range(NRS)])
for j in range(NT):
    z = ZS[:, j]
    h = np.interp(z, zs, HR[:, j]) + 0.013 + 0.009 * np.clip((z_c - z) / 0.1, 0, 1)
    low = z <= z_c
    prof = h.copy()
    prof[low] = gl.outer_profile(np.concatenate([[z_c], z[low]]), np.concatenate([[RTOP[j]], h[low]]))[1:]
    u = np.clip((z_c - z) / (z_c - HZ[j]), 0, 1)
    env = np.where(low, RTOP[j] + (ellr(TH[j]) - RTOP[j]) * u ** FLARE_P, np.interp(z, zs, HR[:, j]) + 0.012)
    RB[:, j] = np.maximum(prof, env)
per = lambda a, row: np.interp(a % (2 * math.pi), np.r_[TH, 2 * math.pi], np.r_[row, row[:1]])
S = np.zeros((NRS, NCS, 3)); UVS = np.zeros((NRS, NCS, 2))
for i in range(NRS):
    th_s = 1.5 * math.pi                                            # the slit's direction about the skirt's axis
    for _ in range(3):                                              # at this row's height, where the front is at its x
        zrow = float(per(th_s, ZS[i])); r_s = float(per(th_s, RB[i]))
        th_s = 2 * math.pi - math.acos(min(max((slit_x(zrow) - AX[0]) / r_s, -1), 1))
    g = slit_g(zrow)
    dth = g / r_s
    a = th_s + dth / 2 + np.linspace(0, 2 * math.pi - dth, NCS)
    z = per(a, ZS[i]); r = per(a, RB[i])
    u = np.clip((z_c - z) / (z_c - hem_z(a)), 0, 1)
    r = r + 0.024 * u ** 1.1 * fold(a, u)
    if dth < 0:                         # lapped above the slit: the front panel's edge lies over the other
        r = r + 0.005 * (a < th_s - dth / 2 + 0.02)
    S[i] = np.stack([AX[0] + r * np.cos(a), AX[1] + r * np.sin(a), z], 1)
    UVS[i] = np.stack([np.linspace(0, 1, NCS), np.full(NCS, 1 - i / (NRS - 1))], 1)
# the hem rolled under: one more row tucked in and up
last = S[-1]; inward = np.stack([AX[0] - last[:, 0], AX[1] - last[:, 1]], 1)
inward /= np.linalg.norm(inward, axis=1, keepdims=True)
roll = last + np.concatenate([inward * 0.008, np.full((NCS, 1), 0.012)], 1)
S = np.concatenate([S, roll[None]]); UVS = np.concatenate([UVS, UVS[-1:] - (0, 0.01)])
zrows = S[:, :, 2].mean(1)
SKT = gl.grid('Skirt', S, False, (MATS['Cloth'], MATS['Gold']),
              lambda i, j: 1 if i >= NRS - 1 or zrows[i] - zrows[NRS - 1] < TRIM else 0,
              lambda c: Vector((AX[0], AX[1], c.z)), uv=UVS)

# --- Sleeves, on the posed arms
SKT_T = BVHTree.FromPolygons([v.co.copy() for v in SKT.data.vertices], [tuple(p.vertices) for p in SKT.data.polygons])
BOD_T = BVHTree.FromPolygons([v.co.copy() for v in BOD.data.vertices], [tuple(p.vertices) for p in BOD.data.polygons])
NPH = 56
# directions round the arm: 0 out from the body, 90 front, 180 in, 270 back. The grid's seam is at the front (SLIT_PHI)
# and left open: its two edges meet, the same weights keep them together above the elbow, and below it they hang on
# different spring chains, so a forearm bent forward comes out between them (Jan: "the sleeves elbow down are open")
SLIT_PHI = math.pi / 2
NPC = NPH + 1                                                   # the seam's column twice, once at each edge
PH = SLIT_PHI + np.linspace(0, 2 * math.pi, NPC)
PH96 = np.linspace(0, 2 * math.pi, 96, endpoint=False)
SLV = {}
for s, sg in (('L', 1), ('R', -1)):
    A, E, Wr, M1 = (np.array(H(f'J_Bip_{s}_{n}')[:]) for n in ('UpperArm', 'LowerArm', 'Hand', 'Middle1'))
    poly = np.array([A, E, Wr, Wr + (M1 - Wr) / np.linalg.norm(M1 - Wr) * 0.8])
    seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(poly, axis=0), axis=1))]
    axis_at = lambda t: np.array([np.interp(t, seg, poly[:, k]) for k in range(3)])

    def frame(t):
        a = axis_at(t + 0.03) - axis_at(max(t - 0.03, 0)); a /= np.linalg.norm(a)
        X = np.array([sg, 0.0, 0.0]); eo = X - (X @ a) * a; eo /= np.linalg.norm(eo)
        ef = np.cross(a, eo); ef = ef if ef[1] < 0 else -ef
        return a, eo, ef

    def tz(z):        # how far down the axis it reaches height z
        zz = poly[:, 2]; return float(np.interp(-z, -zz, seg))

    TW = seg[3] - 0.8 + 0.10                                         # skin goes to the fingertips
    T1 = np.linspace(T0, TW, 44)
    base = []
    for t in T1:
        a, eo, ef = frame(t); o = axis_at(t); pts = []
        for p in PH96:
            d = np.cos(p) * eo + np.sin(p) * ef
            r = gl.far(B.SHAPE[s][0], Vector(o), Vector(d), 0.3)
            if r: pts.append((np.cos(p) * r, np.sin(p) * r))
        base.append(gl.hull_r(pts, (0, 0), np.stack([np.cos(PH), np.sin(PH)], 1)))
    base = gl.smooth_edge(gl.smooth_wrap(gl.fill_nan(np.array(base), 0), 2, 1), 3, 0) + 0.012
    bt = lambda t, j: float(np.interp(t, T1, base[:, j]))
    zrim = RIM['z0'] + RIM['zc'] * np.cos(PH) + RIM['zs'] * np.sin(PH)

    def ell(v, j):    # the bell's outline at a share v of its length: distance from the axis to an ellipse
        w = v ** BELL_P
        ax, ay = 0.045 + (RIM['ax'] - 0.045) * w, 0.045 + (RIM['ay'] - 0.045) * w
        cx, cyy = RIM['c'][0] * w, RIM['c'][1] * w
        dx, dy = np.cos(PH[j]), np.sin(PH[j])
        qa = (dx / ax) ** 2 + (dy / ay) ** 2; qb = -2 * (dx * cx / ax ** 2 + dy * cyy / ay ** 2)
        qc = (cx / ax) ** 2 + (cyy / ay) ** 2 - 1
        return (-qb + math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa)

    L = np.zeros(NPC)
    for j in range(NPC):              # the rim's length down the axis, so the rim point itself is at zrim
        Lj = tz(zrim[j])
        for _ in range(3):
            a, eo, ef = frame(Lj); d = np.cos(PH[j]) * eo + np.sin(PH[j]) * ef
            Lj = tz(zrim[j] - ell(1.0, j) * d[2])
        L[j] = Lj
    NRL = 40
    rows = []
    for i in range(NRL):
        v = i / (NRL - 1); row = []
        for j in range(NPC):
            t = T0 + (L[j] - T0) * v
            a, eo, ef = frame(t); d = np.cos(PH[j]) * eo + np.sin(PH[j]) * ef
            r = max(bt(t, j), ell(v, j)) + 0.018 * v ** 2 * np.cos(7 * PH[j] + 0.5)
            row.append(axis_at(t) + r * d)
        rows.append(row)
    Q = np.array(rows)
    # the cuff rolled inside: one more row, tucked in toward the axis and up
    a, eo, ef = frame(float(L.mean()))
    cen = Q[-1].mean(0); inn = cen - Q[-1]; inn /= np.linalg.norm(inn, axis=1, keepdims=True)
    Q = np.concatenate([Q, (Q[-1] + inn * 0.007 - a * 0.012)[None]])
    # never inside the skirt: push out from its axis to clear it by 1.2 cm (the bell's inner side lies on the skirt)
    # (the push smoothed over the sleeve, never less than needed, so the rim stays a clean curve)
    push = np.zeros(Q.shape[:2])
    for i in range(len(Q)):
        for j in range(NPC):
            p = Q[i, j]
            if p[2] > SKIRT_TOP: continue
            o = Vector((AX[0], AX[1], p[2])); d = Vector((p[0] - AX[0], p[1] - AX[1], 0))
            rho = d.length
            if rho < 1e-6: continue
            rs = gl.far(SKT_T, o, d / rho, 1.0)
            if rs: push[i, j] = max(rs + 0.015 - rho, 0)
    for _ in range(6): push = np.maximum(push, gl.smooth_edge(gl.smooth_wrap(push, 1, 1), 1, 0))
    for i in range(len(Q)):
        for j in range(NPC):
            if push[i, j] > 0:
                d = Q[i, j, :2] - np.array(AX); rho = np.linalg.norm(d)
                Q[i, j, :2] = np.array(AX) + d / rho * (rho + push[i, j])
    # (the head isn't tucked under the bodice: the band hides that seam, and the bodice goes under the sleeve)
    UVQ = np.stack(np.meshgrid(np.linspace(0, 1, NPC), np.linspace(1, 0, len(Q))), 2)
    Av = Vector(A); poly_v = [Vector(x) for x in poly]

    def inside(c, poly_v=poly_v):
        best = None
        for p0, p1 in zip(poly_v, poly_v[1:]):
            q, t = intersect_point_line(c, p0, p1); t = min(max(t, 0), 1); q = p0.lerp(p1, t)
            if best is None or (c - q).length < (c - best).length: best = q
        return best
    tlen = np.array([[np.linalg.norm(Q[i + 1, j] - Q[i, j]) for j in range(NPC)] for i in range(len(Q) - 1)])
    from_rim = np.cumsum(tlen[::-1], 0)[::-1]                        # length along the sleeve to the rim, per face row
    SLV[s] = gl.grid(f'Sleeve{s}', Q, False, (MATS['Cloth'], MATS['Gold']),
                     lambda i, j: 1 if i >= len(Q) - 2 or from_rim[i + 1, j] < TRIM else 0, inside, uv=UVQ)
    # past the head the bodice goes under the sleeve (shingled), never at the armpit
    for v in BOD.data.vertices:
        c = np.array(v.co[:]); q = c - A; a0 = (E - A) / np.linalg.norm(E - A); t = q @ a0
        if t < T0 or t > 0.16: continue
        rad = q - t * a0; rho = np.linalg.norm(rad)
        if rho < 1e-6: continue
        _, eo, ef = frame(t)
        if rad @ eo < -0.5 * rho: continue                            # the armpit side
        phi = math.atan2(rad @ ef, rad @ eo); j = int(round((phi - SLIT_PHI) % (2 * math.pi) / (2 * math.pi) * NPH)) % NPH
        rs = bt(t, j)
        if rho < rs + 0.012:
            f = min((t - T0) / 0.02, 1.0)
            v.co = Vector(A + t * a0 + rad / rho * (rho + (min(rho, rs - 0.006) - rho) * f))

# --- the gold band and lapels: laid over everything (the body too) with a rolled top edge; the band first, the
# lapels over its front ends; not over the waistband: the lapels go under it
def comb(objs):
    CV, CT = list(BV), [t for t in B.ALL[1]]
    for o in objs:
        b0 = len(CV); CV += [v.co.copy() for v in o.data.vertices]
        for p in o.data.polygons:
            vs = [b0 + k for k in p.vertices]; CT += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
    return BVHTree.FromPolygons(CV, CT)


PROF = [(-0.012, -0.007), (0.001, -0.005), (0.004, 0.0), (0.0, 0.005), (-0.012, 0.006), (-0.024, 0.006),
        (-BAND_H, 0.004)]              # across the band: (dz from its top edge, offset off the surface); top rolled over
COMB = comb([BOD, SLV['L'], SLV['R']])
NBB = 120
thb = np.linspace(-0.45, math.pi + 0.45, NBB)                       # from the front of her left arm round the back
zt = NECK_BACK + (NECK_SIDE - NECK_BACK) * np.cos(thb) ** 2
RBD = np.zeros((len(PROF), NBB))
for j, th in enumerate(thb):
    d = Vector((math.cos(th), math.sin(th), 0))
    for k, (dz, off) in enumerate(PROF):
        z = zt[j] + dz; RBD[k, j] = gl.far(COMB, Vector((CX, CY(z), z)), d, 0.5) or np.nan
RBD = gl.fill_nan(gl.fill_nan(RBD, 1), 0)
for _ in range(4): RBD = np.maximum(RBD, gl.smooth_edge(gl.smooth_edge(RBD, 1, 1), 1, 0))   # no steps where parts end
P = np.zeros((len(PROF), NBB, 3))
for j, th in enumerate(thb):
    d = Vector((math.cos(th), math.sin(th), 0))
    for k, (dz, off) in enumerate(PROF):
        z = zt[j] + dz; P[k, j] = (Vector((CX, CY(z), z)) + d * (RBD[k, j] + 0.004 + off))[:]
UVBand = np.stack(np.meshgrid(np.linspace(0, 1, NBB), np.linspace(0, 1, len(PROF))), 2)
BAND = gl.grid('Band', P, False, (MATS['Gold'],), None, spine, uv=UVBand)
COMB = comb([BOD, SLV['L'], SLV['R'], BAND])                         # the lapels over the band's ends
LAP = {}
for s, sg in (('R', 1), ('L', -1)):
    (x0, z0), (x1, z1) = LAPEL['top'], LAPEL['end']
    extra = 0.004 if s == 'L' else 0.0                               # her left lapel over her right
    NL = 60; P = np.zeros((len(PROF), NL, 3)); YS = np.zeros((len(PROF), NL)); OFF = np.zeros((len(PROF), NL))
    dirz = np.array([x1 - x0, z1 - z0]); dirz /= np.linalg.norm(dirz)
    for j in range(NL):
        tau = j / (NL - 1); fx, fz = x0 + (x1 - x0) * tau, z0 + (z1 - z0) * tau
        for k, (dz, off) in enumerate(PROF):
            # across the lapel: from the fold (its V edge) out by w; the roll curls in over the fold
            w = -dz / BAND_H * LAPEL['w']
            x = sg * (fx - w); z = fz
            hit = COMB.ray_cast(Vector((x, -0.6, z)), Vector((0, 1, 0)), 1.2)
            if hit[0] is None:            # past the shoulder's edge: the nearest surface
                hit = COMB.find_nearest(Vector((x, CY(z), z)))
            P[k, j] = (x, 0, z); YS[k, j] = hit[0].y; OFF[k, j] = 0.005 + off + extra
    # laid on from the front: the surface's depth smoothed, never pulled in (no steps where the parts under it end)
    for _ in range(4): YS = np.minimum(YS, gl.smooth_edge(gl.smooth_edge(YS, 1, 1), 1, 0))
    P[:, :, 1] = YS - OFF
    UVL = np.stack(np.meshgrid(np.linspace(0, 1, NL), np.linspace(0, 1, len(PROF))), 2)
    LAP[s] = gl.grid(f'Lapel{s}', P, False, (MATS['Gold'],), None, lambda c: Vector((c.x, 0.3, c.z)), uv=UVL)
PARTS = [BOD, WST, SKT, SLV['L'], SLV['R'], BAND, LAP['L'], LAP['R']]

# --- checks and pictures, in the blueprint's pose and camera
if PICS:
    sc = bpy.context.scene; sh = gl.workbench(sc); cam = gl.bp_camera(sc)
    CHK = os.path.join(PICS, 'checks')
    SKIN, RED = (0.80, 0.66, 0.58, 1), (0.9, 0.05, 0.05, 1)

    def exposed(tag):
        V, T = [], []
        for o in PARTS:
            b0 = len(V); V += [o.matrix_world @ v.co for v in o.data.vertices]
            for p in o.data.polygons:
                vs = [b0 + k for k in p.vertices]; T += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
        cloth = BVHTree.FromPolygons(V, T); out = {}; where = []
        for i, c in enumerate(BV):
            n = B.dom[i]
            if any(k in n for k in ('Head', 'Neck', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little', 'Foot', 'Toe', 'Eye')):
                continue
            if c.z > float(neck_top(np.array([math.atan2(c.y - CY(c.z), c.x - CX)]))[0]) - 0.005: continue   # above the neckline
            if c.z > 1.30 and c.y < CY(c.z) and abs(c.x) < 0.10: continue                  # inside the V
            nrm = B.N[i]
            if nrm.z < -0.7: continue      # straight down an open tube (under the bust, the armpit): not a hole
            if cloth.ray_cast(c + nrm * 1e-4, nrm, 0.6)[0] is None:
                out[n] = out.get(n, 0) + 1; where.append((n[6:], tuple(round(x, 3) for x in c)))
        print(f'EXPOSED {tag}:', sum(out.values()), dict(sorted(out.items(), key=lambda kv: -kv[1])))
        print('  at', where[:12])

    exposed('down')
    # red skin: the body red, the cloth light, every side and the shoulders close
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'BOTH'
    sh.show_specular_highlight = False; sc.world.color = (0.43, 0.43, 0.43)
    cols = {k: tuple(m.diffuse_color) for k, m in MATS.items()}
    for m in MATS.values(): m.diffuse_color = (0.75, 0.75, 0.75, 1)
    MATS['Gold'].diffuse_color = (0.95, 0.85, 0.45, 1)
    for m in body.data.materials:
        if m: m.diffuse_color = RED
    views = dict(gl.BP_VIEWS)
    views.update({'front34': ((3.5, -3.5, gl.BP_Z), (90, 0, 45)), 'back34': ((-3.5, 3.5, gl.BP_Z), (90, 0, 225))})
    gl.shots(sc, cam, CHK, 'red', views)
    gl.shots(sc, cam, CHK, 'red-close', {'collar': ((1.8, -4.3, 1.25), (90, 0, 22)),
                                         'shoulder': ((-1.8, 4.3, 1.25), (90, 0, 203))}, 0.6)
    # the look: black cloth, gold, her skin, on the blueprint's grey
    for k, m in MATS.items(): m.diffuse_color = cols[k]
    for m in body.data.materials:
        if m: m.diffuse_color = SKIN
    gl.shots(sc, cam, CHK, 'look')
    # flat: the robe alone white on black (outline), then its parts (cloth white, gold red, waistband blue) on green
    body.hide_render = True
    sh.light = 'FLAT'; sh.show_cavity = False; sh.color_type = 'SINGLE'; sh.single_color = (1, 1, 1)
    sc.world.color = (0, 0, 0)
    gl.shots(sc, cam, CHK, 'sil')
    sh.color_type = 'MATERIAL'; sc.world.color = (0, 1, 0)
    for k, c in (('Cloth', (1, 1, 1, 1)), ('Gold', (1, 0, 0, 1)), ('Waist', (0, 0, 1, 1))): MATS[k].diffuse_color = c
    gl.shots(sc, cam, CHK, 'parts')
    for k, m in MATS.items(): m.diffuse_color = cols[k]
    body.hide_render = False

# --- weights carried from the body in this pose, then back to the rest pose
hipz = H('J_Bip_C_Hips').z; kneez = (H('J_Bip_L_LowerLeg').z + H('J_Bip_R_LowerLeg').z) / 2
SH = {s: H(f'J_Bip_{s}_UpperArm') for s in 'LR'}


def leg_d(s, c):
    a, b = H(f'J_Bip_{s}_UpperLeg'), H(f'J_Bip_{s}_Foot')
    t = min(max(intersect_point_line(c, a, b)[1], 0), 1); return max((c - a.lerp(b, t)).to_2d().length, 1e-4)


def seg_d(c, a, b):
    t = min(max(intersect_point_line(c, a, b)[1], 0), 1); return (c - a.lerp(b, t)).length


for o in PARTS:
    ws = []
    for v in o.data.vertices:
        c = v.co.copy()
        if o.name.startswith('Sleeve'):
            s = o.name[-1]
            w = B.carried(B.SHAPE[s], c)
            ar = min(seg_d(c, H(f'J_Bip_{s}_UpperArm'), H(f'J_Bip_{s}_LowerArm')), seg_d(c, H(f'J_Bip_{s}_LowerArm'), H(f'J_Bip_{s}_Hand')))
            f = float(gl.smoothstep((ar - 0.055) / 0.05))
            if f > 0:     # the loose bell hangs mostly from the upper arm, so a raised forearm doesn't crush it
                w = {k: x * (1 - f) for k, x in w.items()}
                for k, x in ((f'J_Bip_{s}_UpperArm', 0.85), (f'J_Bip_{s}_LowerArm', 0.15)): w[k] = w.get(k, 0) + f * x
        else:
            near = min((c - SH[s]).length for s in 'LR')
            w = B.carried(B.ALL if (c.z > 1.24 and near < 0.12) else B.TRUNK, c)
            if c.z < 1.24 or near > 0.13:   # below the armpits the cloth keeps to the trunk
                w = {k: x for k, x in w.items() if not any(a in k for a in gl.ARMB)} or {'J_Bip_C_Chest': 1.0}
            if o.name == 'Skirt' and c.z < hipz + 0.02:   # into both thighs, each vertex leaning to its nearer leg
                u = min(max((hipz + 0.02 - c.z) / (hipz + 0.02 - kneez), 0), 1); a = min(1.0, 1.6 * u)
                dL, dR = leg_d('L', c), leg_d('R', c); sL = dR ** 4 / (dL ** 4 + dR ** 4)
                tr = {k: x for k, x in w.items() if not any(p in k for p in ('Leg', 'Foot', 'Toe'))}
                t = sum(tr.values()); tr = {k: x / t for k, x in tr.items()} if t else {'J_Bip_C_Hips': 1}
                w = {k: x * (1 - a) for k, x in tr.items()}
                for s, fs in (('L', sL), ('R', 1 - sL)): w[f'J_Bip_{s}_UpperLeg'] = w.get(f'J_Bip_{s}_UpperLeg', 0) + a * fs
        ws.append(w)
    gl.unpose(arm, o, gl.smooth_weights(o, ws, 4))
gl.rest_pose(arm)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)
if PICS:
    body.hide_render = False
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sc.world.color = (0.43, 0.43, 0.43)
    gl.shots(sc, cam, CHK, 'rest', {'front': gl.BP_VIEWS['front']}, 2.4)
    gl.pose_arms(arm)
    gl.shots(sc, cam, CHK, 'reposed', {'front': gl.BP_VIEWS['front']})
    print('pictures in', PICS)
