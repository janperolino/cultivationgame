# A draft of Jan's pink robe (blueprint 2026-12-06, drawn on basebody-f's own underlays: four views sharing
# base-silhouettes.py's camera), a high-waisted ruqun-style ensemble in layers, inside out:
#   Inner    a pink layer from the chest wrap's top to the neck (the blueprint's pink between the collar's fronts);
#   Wrap     a cream chest wrap over the bust, its top edged in raspberry (peony embroidery: texture, later);
#   Sash     a straight band at her underbust and waist: grey-teal, a raspberry stripe, grey-teal;
#   Skirt    a full gathered raspberry skirt from under the sash to the floor (its diamond motifs: texture);
#   Coat     an open pink coat to the floor over everything (the sash too, Jan: the coat hangs freely over it),
#            fitted at the shoulders and back, flaring to an elliptic hem, closed and plain at the back (Jan), its
#            fronts and a low stand collar edged in grey-teal;
#   SleeveL/R  huge petal-shaped hanging sleeves on the coat: a grey-teal band round the upper arm, then a bell
#            hanging from the posed arm toward the ground, its rim high on the outer side (where it opens) and long
#            in front and behind, with cascading flutes;  LiningL/R  their dark plum lining, a second shell 3 mm
#            inside (two-sided cloth: the plum shows wherever the sleeve opens or turns).
# Geometry: the layers, the trims as material strips, the sash. Texture (later): peonies, diamonds.
#   blender -b <body.blend> -P tools/blender/garment-draft-pink-robe.py -- <out.blend> [<pictures dir>]
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-draft-pink-robe.py -- \
#     art/source/3d/garments/pink-robe/pink-robe-draft.blend art/source/3d/garments/pink-robe
#
# Built like the black-and-gold robe: every part on the body posed as the blueprint (arms 18/16/14 degrees out from
# straight down), weighted from the posed skin, then carried back to the T-pose rest through the inverse of each
# vertex's blend of bones (posing the arms again gives exactly this shape). Heights come from landmarks.json and the
# blueprint's pixels (z = 0.84 + (768 - y) * 1.95 / 1536, x = (px - 512) * 1.95 / 1536 + 0.003).
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import intersect_point_line
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0])
PICS = os.path.abspath(argv[1]) if len(argv) > 1 else None
LMK = os.path.join(os.path.dirname(OUT), '..', 'silhouettes-f', 'landmarks.json')
LM = json.load(open(LMK))['height_z'] if os.path.exists(LMK) else {'underbust': 1.19, 'waist': 1.156, 'neck': 1.402}

# --- the blueprint's measures
WRAP_TOP = 1.310                       # blueprint row 401 (the wrap's raspberry top edge, front)
WRAP_TRIM = 0.016
WRAP_LOW = 1.10                        # the wrap goes on down under the sash
INNER = (1.285, 1.418)                 # the pink under the collar's V, from inside the wrap up to the neck
SASH = (1.118, LM['underbust'] + 0.002)   # rows 492-550: from her underbust down over her waist
SASH_STRIPE = (1.146, 1.168)           # the raspberry stripe across its middle (rows 510-527)
SKIRT_TOP = 1.15
SKIRT_HEM = dict(rx=0.31, ry_front=0.335, ry_back=0.295, z=0.006)
SK_FLARE_P = dict(front=0.55, back=0.9)  # the front puffs out at once under the sash (a straight line to the hem)
SK_GATHER, SK_FOLDS, SK_FOLD_AMP = 0.010, 24, 0.018
SASH_M = 0.018                         # the sash's margin off her trunk (over the wrap and the skirt's gather)
COAT_WAIST = 1.13                      # the coat is fitted down to here, then flares
COAT_TOP = 1.385                       # its body's top row; the collar stands from it
COAT_HEM = dict(rx=0.40, ry_front=0.33, ry_back=0.33, z=0.012)
COAT_FLARE_P, COAT_FOLDS = 0.95, 16
COAT_M = (0.006, 0.010)                # the coat's margin over what's under it: at and above its waist, below
COLLAR = 0.032
# the coat's front edge, the inner side of its grey-teal strip, by height (front view): x from the middle
EDGE = ((0.0, 0.242), (0.12, 0.228), (0.24, 0.214), (0.37, 0.198), (0.50, 0.180), (0.62, 0.165), (0.75, 0.148),
        (0.87, 0.130), (1.00, 0.112), (1.15, 0.108), (1.26, 0.108), (1.30, 0.100), (1.34, 0.083), (1.38, 0.062),
        (1.45, 0.040))
EDGE_W = 0.026                         # the grey-teal strip's width
KE = 2                                 # columns across each edge strip
T0 = 0.030                             # the sleeve starts this far down the arm from the shoulder joint (under the coat)
BAND = (0.092, 0.124)                  # the grey-teal band round the upper arm, along the arm
SL_FIT = 0.075                         # the sleeve's radius round the arm at the band
# (degrees round the arm, height): 0 out from the body, 90 in front, 180 toward the body, 270 behind. High where it
# opens (NOTCH, out and a little to the front, the plum lining shows there), lowest out and behind
RIM_Z = ((-50, 0.30), (0, 0.50), (14, 0.70), (25, 0.80), (38, 0.66), (90, 0.43), (180, 0.55), (270, 0.36))
NOTCH = 25
# below the wrist the drape hangs down and out along the coat's flare (and a little back): x and y per metre down
DRAPE = (0.22, 0.05)
# the rim's outline round the drape's line: an ellipse whose centre sits out from the body and behind (cu, cb), its
# half-widths out, in, to the front and to the back: narrow across, wide front to back (it lies along the coat's side)
RIM = dict(cu=0.0, cb=0.03, out=0.11, inner=0.07, front=0.19, back=0.20)
NOTCH_WIDE = 0.9                       # the bell reaches this much further out at the opening (the petal's wide top)
BELL_P = 1.4                           # how late the bell opens along its length (narrow at the top, as drawn)
FLUTES = dict(n=5, amp=0.030, zamp=0.025)
LINING = 0.003
NT = 240
PAL = {'coat': (205, 150, 156), 'teal': (120, 135, 137), 'rasp': (150, 55, 80), 'cream': (232, 218, 200),
       'plum': (75, 52, 62)}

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
JF = NT * 3 // 4                                         # the front's direction


def sections(tree, axis=None, zs=ZT):
    out = []
    for z in zs:
        c = axis(z) if callable(axis) else (axis or (CX, CY(z))); o = Vector((c[0], c[1], z)); pts = []
        for d in D2:
            r = gl.far(tree, o, Vector((d[0], d[1], 0)))
            if r: pts.append((c[0] + d[0] * r, c[1] + d[1] * r))
        out.append(pts)
    return out


SECT_T = sections(B.TRUNK[0])
SECT_W = sections(B.WALL[0])


def rings(z0, z1, margin, sect, axis=None):
    ks = [k for k, z in enumerate(ZT) if z0 - 1e-6 <= z <= z1 + 1e-6]
    R = np.array([gl.hull_r(sect[k], axis or (CX, CY(ZT[k])), D2) for k in ks]) + margin
    return ZT[ks], gl.fill_nan(R, 0)


def lin(c):
    c = np.asarray(c) / 255.0; return tuple(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


MATS = {'Coat': gl.material('Pink_Coat', lin(PAL['coat'])), 'Teal': gl.material('Pink_Teal', lin(PAL['teal'])),
        'Rasp': gl.material('Pink_Rasp', lin(PAL['rasp'])), 'Cream': gl.material('Pink_Cream', lin(PAL['cream'])),
        'Plum': gl.material('Pink_Plum', lin(PAL['plum']))}
CLASS = {'Coat': 'coat', 'Teal': 'teal', 'Rasp': 'rasp', 'Cream': 'cream', 'Plum': 'plum'}


def tube(name, z0, z1, margin, sect, nrow, ncol, mats, fmat, roll_top=0.0, roll_bot=0.0, smooth=2):
    """A closed tube following her trunk's hull from z0 to z1 (each row level), edges optionally rolled in."""
    zs, R = rings(z0, z1, 0.0, sect)
    R = R + (np.array([margin(z) for z in zs])[:, None] if callable(margin) else margin)   # a margin by height, or one
    R = np.maximum(R, gl.smooth_edge(gl.smooth_wrap(R, smooth, 1), smooth, 0))
    idx = np.linspace(0, len(zs) - 1, nrow).round().astype(int)
    rows = [(zs[k], R[k]) for k in idx]
    if roll_bot: rows = [(rows[0][0] + 0.004, rows[0][1] - roll_bot)] + rows
    if roll_top: rows = rows + [(rows[-1][0] - 0.004, rows[-1][1] - roll_top)]
    st = NT // ncol
    P = np.stack([np.stack([CX + r[::st] * D2[::st, 0], CY(z) + r[::st] * D2[::st, 1], np.full(ncol, z)], 1) for z, r in rows])
    zr = np.array([z for z, _ in rows])
    UV = np.stack(np.meshgrid(np.linspace(0, 1, ncol, endpoint=False), np.linspace(0, 1, len(rows))), 2)
    return gl.grid(name, P, True, [MATS[m] for m in mats], (lambda i, j: fmat(0.5 * (zr[i] + zr[i + 1]))) if fmat else None,
                   spine, uv=UV * (1, (z1 - z0) / 1.0))


# --- Inner, Wrap and Sash: fitted to her trunk (its hull bridges the cleavage), her waist kept
INN = tube('Inner', INNER[0], INNER[1], lambda z: 0.003 if z < WRAP_TOP + 0.004 else 0.008, SECT_T, 14, 120, ('Coat',), None)
WRP = tube('Wrap', WRAP_LOW, WRAP_TOP, 0.008, SECT_T, 26, 120, ('Cream', 'Rasp'),
           lambda z: 1 if z > WRAP_TOP - WRAP_TRIM else 0, roll_top=0.006)
zs, R = rings(*SASH, SASH_M, SECT_T)
R = np.maximum(R, gl.smooth_wrap(R, 3, 1))
f = ((zs - zs[0]) / (zs[-1] - zs[0]))[:, None]
ln = R[0] + (R[-1] - R[0]) * f
R = ln + np.max(R - ln, axis=0)                          # a straight band: each column a line, pushed out past the ribs
idx = np.linspace(0, len(zs) - 1, 12).round().astype(int)
rr = [R[k] for k in idx]; zz = [zs[k] for k in idx]
rows = [(zz[0] + 0.004, rr[0] - 0.007)] + list(zip(zz, rr)) + [(zz[-1] - 0.004, rr[-1] - 0.007)]   # rolled edges
P = np.stack([np.stack([CX + r[::2] * D2[::2, 0], CY(z) + r[::2] * D2[::2, 1], np.full(NT // 2, z)], 1) for z, r in rows])
zr = np.array([z for z, _ in rows])
UVW = np.stack(np.meshgrid(np.linspace(0, 1, NT // 2, endpoint=False), np.linspace(0, 1, len(rows))), 2)
SSH = gl.grid('Sash', P, True, (MATS['Teal'], MATS['Rasp']),
              lambda i, j: 1 if SASH_STRIPE[0] <= 0.5 * (zr[i] + zr[i + 1]) <= SASH_STRIPE[1] else 0, spine, uv=UVW * (1, 0.08))

# --- Skirt: about a fixed axis under the waist, gathered under the sash, straight over the hips, flaring late
AX = (CX, CY(1.08))
SK_SECT = sections(B.TRUNK[0], AX)
zs, HR = rings(0.0, 1.43, 0.0, SK_SECT, AX)
HR = gl.smooth_edge(gl.smooth_wrap(HR, 2, 1), 2, 0)


def ellipse_r(hem):
    rx, ryf, ryb = hem['rx'], hem['ry_front'], hem['ry_back']
    return lambda th: 1 / np.sqrt(np.cos(th) ** 2 / rx ** 2 + (np.sin(th) / (ryf + (ryb - ryf) * (np.sin(th) > 0))) ** 2)


rng = np.random.default_rng(7); ph = rng.uniform(0, 2 * math.pi, 6)
z_c = SASH[0]
NRS = 52
ellS = ellipse_r(SKIRT_HEM)
fold = lambda th, u: 0.62 * np.cos(SK_FOLDS * th + ph[0]) + 0.38 * np.cos(15 * th + ph[1] + 3 * u)
hemS = lambda th: np.maximum(SKIRT_HEM['z'] + 0.004 * fold(th, 1.0), 0.003)
RTOP = np.array([np.interp(z_c, zs, HR[:, j]) for j in range(NT)]) + SK_GATHER
ZS = np.stack([SKIRT_TOP + (hemS(TH) - SKIRT_TOP) * i / (NRS - 1) for i in range(NRS)])
RB = np.zeros((NRS, NT))
for j in range(NT):
    z = ZS[:, j]
    h = np.interp(z, zs, HR[:, j]) + 0.013 + 0.009 * np.clip((z_c - z) / 0.1, 0, 1)
    low = z <= z_c
    prof = h.copy()
    prof[low] = gl.outer_profile(np.concatenate([[z_c], z[low]]), np.concatenate([[RTOP[j]], h[low]]))[1:]
    u = np.clip((z_c - z) / (z_c - hemS(TH[j])), 0, 1)
    fp = SK_FLARE_P['front'] + (SK_FLARE_P['back'] - SK_FLARE_P['front']) * (1 + math.sin(TH[j])) / 2
    env = np.where(low, RTOP[j] + (ellS(TH[j]) - RTOP[j]) * u ** fp, np.interp(z, zs, HR[:, j]) + 0.012)
    RB[:, j] = np.maximum(prof, env)
S = np.zeros((NRS, NT // 2, 3)); THS = TH[::2]
SENV = np.zeros_like(S)                                  # the skirt's outer envelope (its folds' crests), for the coat
for i in range(NRS):
    z = ZS[i, ::2]; u = np.clip((z_c - z) / (z_c - hemS(THS)), 0, 1)
    r = RB[i, ::2] + SK_FOLD_AMP * u ** 1.1 * fold(THS, u)
    S[i] = np.stack([AX[0] + r * np.cos(THS), AX[1] + r * np.sin(THS), z], 1)
    r = RB[i, ::2] + SK_FOLD_AMP * u ** 1.1
    SENV[i] = np.stack([AX[0] + r * np.cos(THS), AX[1] + r * np.sin(THS), z], 1)
last = S[-1]; inward = np.stack([AX[0] - last[:, 0], AX[1] - last[:, 1]], 1); inward /= np.linalg.norm(inward, axis=1, keepdims=True)
S = np.concatenate([S, (last + np.concatenate([inward * 0.008, np.full((len(last), 1), 0.012)], 1))[None]])   # hem rolled under
UVS = np.stack(np.meshgrid(np.linspace(0, 1, NT // 2, endpoint=False), np.linspace(1, 0, len(S))), 2)
SKT = gl.grid('Skirt', S, True, (MATS['Rasp'],), None, lambda c: Vector((AX[0], AX[1], c.z)), uv=UVS)


# --- Coat: over everything, open at the front
def comb(objs, base):
    CV, CT = list(BV), list(base)
    for o in objs:
        b0 = len(CV); CV += [v.co.copy() for v in o.data.vertices]
        for p in o.data.polygons:
            vs = [b0 + k for k in p.vertices]; CT += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
    return BVHTree.FromPolygons(CV, CT)


UNDER = comb([INN, WRP, SSH], B.WALL[1])                # her trunk with the arms' roots (the armhole wall), and the layers
# the skirt by its envelope: the coat clears the folds' crests smoothly instead of copying each fold
nS, mS = SENV.shape[:2]
EV = [Vector(p) for p in SENV.reshape(-1, 3)]
ET = [t for i in range(nS - 1) for j in range(mS) for t in
      (((i * mS + j), (i * mS + (j + 1) % mS), ((i + 1) * mS + (j + 1) % mS)),
       ((i * mS + j), ((i + 1) * mS + (j + 1) % mS), ((i + 1) * mS + j)))]
SKENV = BVHTree.FromPolygons(EV, ET)
ZC = np.arange(0.0, COAT_TOP + 1e-6, 0.005)
CYC = lambda z: CY(max(z, 1.08))                         # the coat's axis: the spine's, fixed below the hips (the
CAX = lambda z: (CX, CYC(z))                             # spine's centre wobbles with her thighs and calves there)
SC = sections(UNDER, CAX, zs=ZC)
SE = sections(SKENV, CAX, zs=ZC)
RC = np.array([gl.hull_r(SC[k] + SE[k], CAX(z), D2) for k, z in enumerate(ZC)])
RC = gl.fill_nan(RC, 0)
mC = np.where(ZC[:, None] > COAT_WAIST, COAT_M[0], COAT_M[1])
RC = RC + mC
# below the waist: falls straight (the outer hull of the clearance) or flares to its own elliptic hem, further out wins
ellC = ellipse_r(COAT_HEM)
kw = int(round(COAT_WAIST / 0.005))
for j in range(NT):
    low = ZC <= COAT_WAIST
    prof = RC[:, j].copy()
    prof[low] = gl.outer_profile(ZC[low], RC[low, j])
    u = np.clip((COAT_WAIST - ZC) / (COAT_WAIST - COAT_HEM['z']), 0, 1)
    env = np.where(low, RC[kw, j] + (ellC(TH[j]) - RC[kw, j]) * u ** COAT_FLARE_P, 0)
    RC[:, j] = np.maximum(prof, env)
# in front the coat's panels fall straight from the bust (bridging under it, over the sash), at the back and sides it
# follows her waist: the front's columns from the bust down replaced by their outer hull, eased in by how frontal
kb = int(round(LM['bust'] / 0.005)) if 'bust' in LM else int(round(1.272 / 0.005))
front = np.maximum(-np.sin(TH), 0) ** 1.5
for j in range(NT):
    if front[j] <= 0: continue
    prof = gl.outer_profile(ZC[:kb + 1], RC[:kb + 1, j])
    RC[:kb + 1, j] += (prof - RC[:kb + 1, j]) * front[j]
RC = np.maximum(RC, gl.smooth_edge(gl.smooth_wrap(RC, 2, 1), 2, 0))   # smoothing never pulls cloth in over a corner
dR = np.gradient(RC, ZC, axis=0); nl = np.sqrt(1 + dR ** 2)
up = (dR < 0) & (ZC[:, None] > 1.2)                    # over the shoulders the margin along the profile's normal
RO = RC + np.where(up, np.maximum(0.004 / nl, 0.0), 0.0); ZO = ZC[:, None] + np.where(up, 0.008 * (-dR) / nl, 0)
ZO = np.maximum.accumulate(np.maximum(ZO, ZC[:, None] - 0.002), axis=0)
uC = np.clip((COAT_WAIST - ZO) / (COAT_WAIST - COAT_HEM['z']), 0, 1)
RO = RO + 0.016 * uC ** 1.2 * (0.5 + 0.3 * np.cos(COAT_FOLDS * TH + ph[2]) + 0.2 * np.cos(11 * TH + ph[3] + 2 * uC))   # folds only outward
P = np.stack([np.stack([CX + RO[i] * D2[:, 0], np.array([CYC(z) for z in ZO[i]]) + RO[i] * D2[:, 1], ZO[i]], 1)
              for i in range(len(ZC))])
P[0, :, 2] = COAT_HEM['z'] + 0.004 * np.cos(COAT_FOLDS * TH + ph[2])
NRC, NCC = 76, 120
P = np.stack([gl.resample(P[:, j], NRC) for j in range(NT)], 1)   # each column even along its length
edge_x = lambda z: float(np.interp(z, [a for a, _ in EDGE], [b for _, b in EDGE]))


def crossings(Q, wf):
    """Where a ring crosses the front opening's edge on each side: the first point out from the front's middle whose
    |x| passes wf at that point's own height (rows climbing the shoulder aren't level)."""
    x = Q[:, 0] - CX; half = NT // 2

    def scan(step):
        for k in range(1, half):
            a, b = (JF + (k - 1) * step) % NT, (JF + k * step) % NT
            ww = wf(Q[b][2])
            if abs(x[b]) >= ww and x[b] * step > 0:
                xa, xb = abs(x[a]), abs(x[b]); f = (ww - xa) / max(xb - xa, 1e-9) if x[a] * step > 0 else 0.0
                return b, Q[a] + (Q[b] - Q[a]) * min(max(f, 0), 1)
        raise RuntimeError(f'no crossing: z {Q[:, 2].min():.3f}-{Q[:, 2].max():.3f}, x {np.nanmin(x):.3f}..{np.nanmax(x):.3f}, nan {np.isnan(Q).sum()}')
    kL, pL = scan(1); kR, pR = scan(-1)
    return kL, pL, kR, pR


def arc(Q, a, b):
    return [Q[k % NT] for k in range(a, b + 1 if b >= a else b + NT + 1)]


def edge_resample(P, n, w, k):
    """A row resampled to n points: k columns across the first and the last w of its length (the edge strips, so their
    inner edges run clean), the rest even."""
    P = np.asarray(P, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.r_[np.linspace(0, w, k + 1), np.linspace(w, s[-1] - w, n - 2 * k)[1:-1], np.linspace(s[-1] - w, s[-1], k + 1)]
    return np.stack([np.interp(t, s, P[:, c]) for c in range(3)], 1)


rows = []
for i in range(NRC):
    Q = P[i]; kL, pL, kR, pR = crossings(Q, edge_x)
    rows.append(edge_resample([pL] + arc(Q, kL, kR) + [pR], NCC, EDGE_W, KE))
O = np.array(rows)
top = O[-1]; nc = (CX, CY(1.41))                         # the collar stands from the top row in toward the neck
ang = np.arctan2(top[:, 1] - nc[1], top[:, 0] - nc[0]); dirs = np.stack([np.cos(ang), np.sin(ang)], 1)
r0 = np.linalg.norm(top[:, :2] - np.array(nc), axis=1)
SNECK = sections(B.ALL[0], zs=[1.425])[0]
rn = gl.hull_r(SNECK, nc, dirs) + 0.012
cum = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(top, axis=0), axis=1))])
e = np.clip(np.minimum(cum, cum[-1] - cum) / 0.07, 0, 1); taper = 0.25 + 0.75 * e * e * (3 - 2 * e)
col = []
for k in (1, 2, 3):
    fk = (k / 3) ** 0.7 * taper; r = r0 + (np.minimum(rn, r0) - r0) * fk
    col.append(np.stack([nc[0] + r * dirs[:, 0], nc[1] + r * dirs[:, 1], top[:, 2] + COLLAR * taper * k / 3], 1)[None])
O = np.concatenate([O] + col)
UVC = np.stack(np.meshgrid(np.linspace(0, 1, NCC), np.linspace(1, 0, len(O))), 2)
COAT = gl.grid('Coat', O, False, (MATS['Coat'], MATS['Teal']),
               lambda i, j: 1 if i >= NRC - 1 or j < KE or j >= NCC - 1 - KE else 0,
               spine, uv=UVC)

# --- Sleeves and their linings, on the posed arms; the drape below the wrist hangs straight down
COAT_T = BVHTree.FromPolygons([v.co.copy() for v in COAT.data.vertices], [tuple(p.vertices) for p in COAT.data.polygons])
NPH = 64
PH = np.linspace(0, 2 * math.pi, NPH, endpoint=False)     # 0 out from the body, 90 front, 180 in, 270 back
PH96 = np.linspace(0, 2 * math.pi, 96, endpoint=False)
SLV, LIN = {}, {}
for s, sg in (('L', 1), ('R', -1)):
    A, E, Wr = (np.array(H(f'J_Bip_{s}_{n}')[:]) for n in ('UpperArm', 'LowerArm', 'Hand'))
    poly = np.array([A, E, Wr, Wr + np.array([sg * DRAPE[0], DRAPE[1], -1.0])])   # below the wrist: the drape
    seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(poly, axis=0), axis=1))]
    axis_at = lambda t: np.array([np.interp(t, seg, poly[:, k]) for k in range(3)])

    def frame(t):
        a = axis_at(t + 0.04) - axis_at(max(t - 0.04, 0)); a /= np.linalg.norm(a)
        X = np.array([sg, 0.0, 0.0]); eo = X - (X @ a) * a; eo /= np.linalg.norm(eo)
        ef = np.cross(a, eo); ef = ef if ef[1] < 0 else -ef
        return a, eo, ef

    def tz(z):
        return float(np.interp(-z, -poly[:, 2], seg))

    TW = seg[2] + 0.12
    T1 = np.linspace(T0, TW, 44)
    base = []
    for t in T1:
        a, eo, ef = frame(t); o = axis_at(t); pts = []
        for p in PH96:
            d = np.cos(p) * eo + np.sin(p) * ef
            r = gl.far(B.SHAPE[s][0], Vector(o), Vector(d), 0.3)
            if r: pts.append((np.cos(p) * r, np.sin(p) * r))
        base.append(gl.hull_r(pts, (0, 0), np.stack([np.cos(PH), np.sin(PH)], 1)))
    base = gl.smooth_edge(gl.smooth_wrap(gl.fill_nan(np.array(base), 0), 2, 1), 3, 0) + 0.014
    bt = lambda t, j: float(np.interp(t, T1, base[:, j]))
    fitr = lambda t, j: bt(t, j) + max(SL_FIT - bt(t, j), 0) * float(gl.smoothstep((t - T0) / (BAND[0] - T0)))   # eases out to the band
    # the rim's height round the arm, through RIM_Z's points (smoothed): the opening a narrow notch out and in front
    pk = sorted((d % 360, z) for d, z in RIM_Z); dg = np.radians([d for d, _ in pk]); zk = [z for _, z in pk]
    zrim = np.interp(PH, np.r_[dg - 2 * math.pi, dg, dg + 2 * math.pi], zk * 3)
    zrim = gl.smooth_wrap(zrim, 2, 0)
    notch = np.exp(-((((PH - math.radians(NOTCH)) + math.pi) % (2 * math.pi) - math.pi) / 0.45) ** 2)
    zrim = zrim + FLUTES['zamp'] * np.cos(FLUTES['n'] * PH + 0.7) * (1 - notch)

    PSI = np.linspace(0, 2 * math.pi, 721)[:-1]

    def reach(v, j):    # the bell's reach from the arm's line at a share v of its length, toward PH[j]: the distance
        w = v ** BELL_P  # to an ellipse growing from a circle round the arm (SL_FIT) to the rim's, its centre moving out
        cu, cb = RIM['cu'] * w, RIM['cb'] * w
        a = np.where(np.cos(PSI) > 0, RIM['out'], RIM['inner']); b = np.where(np.sin(PSI) > 0, RIM['front'], RIM['back'])
        a = SL_FIT + (a - SL_FIT) * w; b = SL_FIT + (b - SL_FIT) * w
        x, y = cu + a * np.cos(PSI), -cb + b * np.sin(PSI)          # (out, front) about the arm's line
        ang = np.arctan2(y, x) % (2 * math.pi); o = np.argsort(ang); rr = np.hypot(x, y)[o]; ang = ang[o]
        rr = float(np.interp(PH[j], np.r_[ang[-1] - 2 * math.pi, ang, ang[0] + 2 * math.pi], np.r_[rr[-1], rr, rr[0]]))
        return rr * (1 + NOTCH_WIDE * notch[j] * w)

    L = np.array([tz(zrim[j]) for j in range(NPH)])
    NRL = 44
    rows = []
    # rows along the arm: the head and the band at the same distance down the arm all round (clean band edges),
    # then each column on to its own rim
    THEAD = np.r_[np.linspace(T0, BAND[0], 5), np.linspace(BAND[0], BAND[1], 4)[1:]]
    TT = lambda i, j: THEAD[i] if i < len(THEAD) else BAND[1] + (L[j] - BAND[1]) * (i - len(THEAD) + 1) / (NRL - len(THEAD))
    for i in range(NRL):
        v = i / (NRL - 1); row = []
        for j in range(NPH):
            t = TT(i, j)
            a, eo, ef = frame(t); d = np.cos(PH[j]) * eo + np.sin(PH[j]) * ef
            fit = fitr(t, j)
            vv = max((t - BAND[1]) / max(L[j] - BAND[1], 1e-6), 0)
            r = max(fit, reach(vv, j)) + FLUTES['amp'] * vv ** 2 * np.cos(FLUTES['n'] * PH[j] + 0.7) * (1 - notch[j])
            row.append(axis_at(t) + r * d)
        rows.append(row)
    Q = np.array(rows)
    # never inside the coat: pushed out from the coat's axis to clear it by 1.2 cm, the push smoothed (never less)
    push = np.zeros(Q.shape[:2])
    for i in range(len(Q)):
        for j in range(NPH):
            p = Q[i, j]
            if p[2] > 1.25: continue
            o = Vector((CX, CYC(p[2]), p[2])); d = Vector((p[0] - CX, p[1] - CYC(p[2]), 0)); rho = d.length
            if rho < 1e-6: continue
            rs = gl.far(COAT_T, o, d / rho, 1.0)
            if rs: push[i, j] = max(rs + 0.012 - rho, 0)
    for _ in range(6): push = np.maximum(push, gl.smooth_edge(gl.smooth_wrap(push, 1, 1), 1, 0))
    for i in range(len(Q)):
        for j in range(NPH):
            if push[i, j] > 0:
                p = Q[i, j]; c = np.array([CX, CYC(p[2])]); d = p[:2] - c; rho = np.linalg.norm(d)
                Q[i, j, :2] = c + d / rho * (rho + push[i, j])
    # the lining: the same surface 3 mm in (toward the arm's line), joined to the outside by a rolled rim row
    inn = np.zeros_like(Q)
    for i in range(len(Q)):
        for j in range(NPH):
            t = TT(i, j); q = axis_at(t); d = Q[i, j] - q
            inn[i, j] = Q[i, j] - d / max(np.linalg.norm(d), 1e-6) * LINING
    rim_mid = 0.5 * (Q[-1] + inn[-1]) - np.array([0, 0, 0.0015])
    Qo = np.concatenate([Q, rim_mid[None]])
    tlen = np.array([[np.linalg.norm(Q[i + 1, j] - Q[i, j]) for j in range(NPH)] for i in range(len(Q) - 1)])
    along = np.r_[0, np.cumsum(tlen.mean(1))]
    tq = np.array([[TT(i, j) for j in range(NPH)] for i in range(NRL)])
    UVQ = np.stack(np.meshgrid(np.linspace(0, 1, NPH, endpoint=False), np.linspace(1, 0, len(Qo))), 2)
    poly_v = [Vector(x) for x in poly]

    def inside(c, poly_v=poly_v):
        best = None
        for p0, p1 in zip(poly_v, poly_v[1:]):
            q, t = intersect_point_line(c, p0, p1); t = min(max(t, 0), 1); q = p0.lerp(p1, t)
            if best is None or (c - q).length < (c - best).length: best = q
        return best
    band = lambda i, j: 1 if i < NRL - 1 and BAND[0] <= 0.5 * (tq[i, j] + tq[i + 1, (j + 1) % NPH]) <= BAND[1] else 0
    SLV[s] = gl.grid(f'Sleeve{s}', Qo, True, (MATS['Coat'], MATS['Teal']), band, inside, uv=UVQ)
    # (the same rows and columns as the sleeve, so it takes the sleeve's weights vertex for vertex; faces turned in)
    LIN[s] = gl.grid(f'Lining{s}', np.concatenate([inn, rim_mid[None]]), True, (MATS['Plum'],), None,
                     lambda c, f=inside: c + (c - f(c)), uv=UVQ)
    # past the head the coat goes under the sleeve (shingled), never at the armpit
    for v in COAT.data.vertices:
        c = np.array(v.co[:]); q = c - A; a0 = (E - A) / np.linalg.norm(E - A); t = q @ a0
        if t < T0 or t > 0.16: continue
        rad = q - t * a0; rho = np.linalg.norm(rad)
        if rho < 1e-6: continue
        _, eo, ef = frame(t)
        if rad @ eo < -0.5 * rho: continue
        phi = math.atan2(rad @ ef, rad @ eo) % (2 * math.pi); j = int(round(phi / (2 * math.pi) * NPH)) % NPH
        rs = fitr(t, j)
        if rho < rs + 0.012:
            fr = min((t - T0) / 0.02, 1.0)
            v.co = Vector(A + t * a0 + rad / rho * (rho + (min(rho, rs - 0.006) - rho) * fr))

PARTS = [INN, WRP, SSH, SKT, COAT, SLV['L'], SLV['R'], LIN['L'], LIN['R']]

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
            if c.z > INNER[1] - 0.005: continue                 # the neck
            nrm = B.N[i]
            if nrm.z < -0.7: continue                          # straight down an open tube (under the bust, the armpit)
            if cloth.ray_cast(c + nrm * 1e-4, nrm, 0.6)[0] is None:
                out[n] = out.get(n, 0) + 1; where.append((n[6:], tuple(round(x, 3) for x in c)))
        print(f'EXPOSED {tag}:', sum(out.values()), dict(sorted(out.items(), key=lambda kv: -kv[1])))
        print('  at', where[:12])

    exposed('down')
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'BOTH'
    sh.show_specular_highlight = False; sc.world.color = (0.43, 0.43, 0.43)
    cols = {k: tuple(m.diffuse_color) for k, m in MATS.items()}
    for m in body.data.materials:
        if m: m.diffuse_color = RED
    views = dict(gl.BP_VIEWS)
    views.update({'front34': ((3.5, -3.5, gl.BP_Z), (90, 0, 45)), 'back34': ((-3.5, 3.5, gl.BP_Z), (90, 0, 225))})
    gl.shots(sc, cam, CHK, 'red', views)
    gl.shots(sc, cam, CHK, 'red-close', {'collar': ((1.8, -4.3, 1.25), (90, 0, 22)),
                                         'shoulder': ((-1.8, 4.3, 1.25), (90, 0, 203))}, 0.6)
    for m in body.data.materials:
        if m: m.diffuse_color = SKIN
    gl.shots(sc, cam, CHK, 'look')
    # flat: the robe alone white on black (outline), then its parts in the palette's own colours on green
    body.hide_render = True
    sh.light = 'FLAT'; sh.show_cavity = False; sh.color_type = 'SINGLE'; sh.single_color = (1, 1, 1)
    sc.world.color = (0, 0, 0)
    gl.shots(sc, cam, CHK, 'sil')
    sh.color_type = 'MATERIAL'; sc.world.color = (0, 1, 0)
    gl.shots(sc, cam, CHK, 'parts')
    body.hide_render = False

# --- weights carried from the body in this pose, then back to the rest pose
hipz = H('J_Bip_C_Hips').z; kneez = (H('J_Bip_L_LowerLeg').z + H('J_Bip_R_LowerLeg').z) / 2
SH = {s: H(f'J_Bip_{s}_UpperArm') for s in 'LR'}


def leg_d(s, c):
    a, b = H(f'J_Bip_{s}_UpperLeg'), H(f'J_Bip_{s}_Foot')
    t = min(max(intersect_point_line(c, a, b)[1], 0), 1); return max((c - a.lerp(b, t)).to_2d().length, 1e-4)


def seg_d(c, a, b):
    t = min(max(intersect_point_line(c, a, b)[1], 0), 1); return (c - a.lerp(b, t)).length


WS = {}
for o in PARTS:
    if o.name.startswith('Lining'): continue                 # a lining takes its sleeve's weights, vertex for vertex
    ws = []
    for v in o.data.vertices:
        c = v.co.copy()
        if o.name.startswith('Sleeve'):
            s = o.name[-1]
            w = B.carried(B.SHAPE[s], c)
            ar = min(seg_d(c, H(f'J_Bip_{s}_UpperArm'), H(f'J_Bip_{s}_LowerArm')), seg_d(c, H(f'J_Bip_{s}_LowerArm'), H(f'J_Bip_{s}_Hand')))
            f = float(gl.smoothstep((ar - 0.055) / 0.05))
            if c.z < H(f'J_Bip_{s}_Hand').z: f = 1.0           # the drape below the wrist
            if f > 0:     # the loose bell hangs mostly from the upper arm, so a raised forearm doesn't crush it
                w = {k: x * (1 - f) for k, x in w.items() if not any(h in k for h in ('Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little'))}
                for k, x in ((f'J_Bip_{s}_UpperArm', 0.85), (f'J_Bip_{s}_LowerArm', 0.15)): w[k] = w.get(k, 0) + f * x
        else:
            near = min((c - SH[s]).length for s in 'LR')
            w = B.carried(B.ALL if (c.z > 1.24 and near < 0.12) else B.TRUNK, c)
            if c.z < 1.24 or near > 0.13:   # below the armpits the cloth keeps to the trunk
                w = {k: x for k, x in w.items() if not any(a in k for a in gl.ARMB)} or {'J_Bip_C_Chest': 1.0}
            if o.name in ('Skirt', 'Coat') and c.z < hipz + 0.02:   # into both thighs, each vertex leaning to its nearer leg
                u = min(max((hipz + 0.02 - c.z) / (hipz + 0.02 - kneez), 0), 1); a = min(1.0, 1.6 * u)
                dL, dR = leg_d('L', c), leg_d('R', c); sL = dR ** 4 / (dL ** 4 + dR ** 4)
                tr = {k: x for k, x in w.items() if not any(p in k for p in ('Leg', 'Foot', 'Toe'))}
                t = sum(tr.values()); tr = {k: x / t for k, x in tr.items()} if t else {'J_Bip_C_Hips': 1}
                w = {k: x * (1 - a) for k, x in tr.items()}
                for s, fs in (('L', sL), ('R', 1 - sL)): w[f'J_Bip_{s}_UpperLeg'] = w.get(f'J_Bip_{s}_UpperLeg', 0) + a * fs
        ws.append(w)
    WS[o.name] = gl.smooth_weights(o, ws, 4)
for s in 'LR':
    WS[f'Lining{s}'] = WS[f'Sleeve{s}']
BUILT = {o.name: [v.co.copy() for v in o.data.vertices] for o in PARTS}
if PICS: np.savez(os.path.join(PICS, "built.npz"), **{k: np.array([v[:] for v in b]) for k, b in BUILT.items()})
for o in PARTS:
    gl.unpose(arm, o, WS[o.name])
gl.rest_pose(arm)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)
if PICS:
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sc.world.color = (0.43, 0.43, 0.43)
    gl.shots(sc, cam, CHK, 'rest', {'front': gl.BP_VIEWS['front']}, 2.4)
    gl.pose_arms(arm)
    gl.shots(sc, cam, CHK, 'reposed', {'front': gl.BP_VIEWS['front']})
    dg = bpy.context.evaluated_depsgraph_get()   # posing it again must give the built shape: how far off, per part
    for o in PARTS:
        ev = o.evaluated_get(dg).to_mesh(); d = np.array([(o.matrix_world @ v.co - Vector(b)).length for v, b in zip(ev.vertices, BUILT[o.name])])
        print(f'REPOSED {o.name}: max {d.max() * 1000:.1f} mm, mean {d.mean() * 1000:.2f} mm, over 2 mm {(d > 0.002).sum()}')
    print('pictures in', PICS)
