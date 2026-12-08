# Rigs a Marvelous Designer garment brought in by garment-md-import.py (draped on the body at rest, the T-pose) for
# the wardrobe, the way garment-springs.py rigs a scripted draft, but on any mesh (MD's triangles have no rows and
# columns): everything goes by position, angle round the hips or the arm, and the faces' side of the body.
#   blender -b <import.blend> -P tools/blender/garment-md-rig.py -- <out.blend> <Name> [key=value ...]
#   blender -b art/source/3d/garments/archive/robe1/robe1-import.blend -P tools/blender/garment-md-rig.py -- \
#     art/source/3d/garments/archive/robe1/robe1.blend Robe1 parts=Top1:Bodice,Top2:Sleeve,Skirt:Underskirt+Cuff,Skirt2:Wrap
# The pieces (parts=<MD material>:<role>[+<role of its small islands>],...), by role:
#   Bodice      on the trunk: the body's weights from the nearest trunk skin (and the arm roots);
#   Sleeve      one per island, L/R by side: the nearest skin of the same arm and shoulder; near the bodice the bodice's
#               weights (the armhole seam never opens); the loose cloth (over 5 cm off the arm's line) on spring
#               chains round the arm, hung from the upper arm, from part way down the sleeve to its rim;
#   Cuff        on the nearest sleeve vertex's weights (rides its sleeve);
#   Underskirt  no springs: skinned to the legs like a hakama: the waist on the trunk, below it each side on its own
#               thigh, below the knee partly on the shin; slits (uslit=) let each half follow its leg;
#   Wrap        spring chains round the hips under the waistband (none across an opening or a slit), each side's
#               cloth shared with its own leg (legshare=, shin=) so it goes the underskirt's way and the springs sway it.
# Options:
#   tris=<n>               the game budget for the whole garment (collapse decimation, each piece the same share; small
#                          pieces keep at least half)
#   uslit=<deg:z,...>      underskirt slits from the hem up to z (270 the front, 90 the back); wslit= the wrap's
#   legshare=<s> shin=<s>  the wrap's share on its leg; below the knee, that share of the leg part on the shin
#   ushin=<s>              the underskirt's share on the shin below the knee
#   layer=<m>              the wrap takes the underskirt's weights within 1.5 cm + m of it (0: off)
#   utop=<z0:z1>           the underskirt goes from the trunk (above z0) to the legs (below z1)
#   uleg=<s>               the underskirt's share on the legs at all (the rest stays on the hips)
#   wrap=<k:v,...>, sleeves=<k:v,...>   spring settings (stiffness, gravity, drag, hit)
#   chains=<wrap per side>x<bones>, bells=<chains>x<bones>
# The chains and colliders are stored on the armature as `springs` (garment-springs.py's format) for
# garment-spring-check.py and garment-export.py. The pieces are joined into one mesh <Name>, materials
# <Name>_<Role>_CLOTH, both sides drawn.
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector
from mathutils.geometry import intersect_point_line
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, NAME = os.path.abspath(argv[0]), argv[1]
OPT = dict(a.split('=', 1) for a in argv[2:])
PARTS = dict(x.split(':') for x in OPT.get('parts', 'Top1:Bodice,Top2:Sleeve,Skirt:Underskirt+Cuff,Skirt2:Wrap').split(','))
TRIS = int(OPT.get('tris', 8000))
UTOP = tuple(map(float, OPT.get('utop', '1.07:0.80').split(':')))
ULEG = float(OPT.get('uleg', 1.0))      # the underskirt's share on the legs (the rest on the hips)
sl = lambda k: [tuple(map(float, x.split(':'))) for x in OPT.get(k, '').split(',') if x]
USLIT, WSLIT = sl('uslit'), sl('wslit')
LEGSHARE, SHIN, USHIN = float(OPT.get('legshare', 0.5)), float(OPT.get('shin', 0.5)), float(OPT.get('ushin', 0.85))
NSK, NB = map(int, OPT.get('chains', '7x6').split('x'))      # the wrap: chains per side, bones a chain
NSL, NBS = map(int, OPT.get('bells', '6x4').split('x'))
SK_TOP, SK_FREE = 1.00, 1.07
SPRINGS = {'wrap': dict(stiffness=2.0, gravity=0.05, drag=0.4, hit=0.04),
           'sleeves': dict(stiffness=0.5, gravity=0.5, drag=0.5, hit=0.03)}
for g in SPRINGS:
    SPRINGS[g].update({k: float(v) for k, v in (x.split(':') for x in OPT.get(g, '').split(',') if x)})

arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
gl.rest_pose(arm)
W = arm.matrix_world; Wi = W.inverted()
H = lambda n: W @ arm.data.bones[n].head_local
T = lambda n: W @ arm.data.bones[n].tail_local
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o is not body and o.name not in PARTS: bpy.data.objects.remove(o)   # MD's avatar
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.data.objects:
    if o.type == 'MESH' and o is not body: o.select_set(True)
bpy.context.view_layer.objects.active = next(o for o in bpy.data.objects if o.select_get())
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


# --- pieces: islands split off, named by role (and side)
def islands(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); lab = [-1] * len(bm.verts); k = 0
    for v in bm.verts:
        if lab[v.index] >= 0: continue
        st = [v]
        while st:
            w = st.pop()
            if lab[w.index] >= 0: continue
            lab[w.index] = k; st += [e.other_vert(w) for e in w.link_edges if lab[e.other_vert(w).index] < 0]
        k += 1
    bm.free(); return np.array(lab), k


def split(o, keep_ids, name):
    """A copy of o with only the vertices whose island is in keep_ids."""
    c = o.copy(); c.data = o.data.copy(); c.name = name; bpy.context.collection.objects.link(c)
    lab, _ = islands(c)
    bm = bmesh.new(); bm.from_mesh(c.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if lab[v.index] not in keep_ids], context='VERTS')
    bm.to_mesh(c.data); bm.free(); return c


parts = {}
for md, role in PARTS.items():
    o = bpy.data.objects[md]; main, _, small = role.partition('+')
    lab, n = islands(o); sizes = np.bincount(lab)
    cx = [np.mean([o.data.vertices[i].co.x for i in np.flatnonzero(lab == k)]) for k in range(n)]
    big = [k for k in range(n) if sizes[k] > 0.1 * sizes.max()]
    if main == 'Sleeve':                                     # one island a side
        for k in big: parts['Sleeve' + ('L' if cx[k] > 0 else 'R')] = split(o, {k}, 'Sleeve' + ('L' if cx[k] > 0 else 'R'))
    else:
        parts[main] = split(o, set(big), main)
    if small:
        for k in set(range(n)) - set(big):
            nm = small + ('L' if cx[k] > 0 else 'R') if abs(cx[k]) > 0.1 else small + str(k)
            parts[nm] = split(o, {k}, nm)
    bpy.data.objects.remove(o)
print('PIECES', {k: len(o.data.vertices) for k, o in parts.items()})

# --- the budget: collapse decimation, the same share for every piece (small ones keep at least half)
tot = sum(len(o.data.polygons) for o in parts.values())
for nm, o in parts.items():
    r = min(1.0, TRIS / tot)
    if len(o.data.polygons) < 0.05 * tot: r = max(r, 0.5)
    if r < 1:
        m = o.modifiers.new('Dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = r; m.use_collapse_triangulate = True
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.ops.object.modifier_apply(modifier=m.name)
    for p in o.data.polygons: p.use_smooth = True
print('DECIMATED', tot, '->', sum(len(o.data.polygons) for o in parts.values()), 'tris',
      {k: len(o.data.polygons) for k, o in parts.items()})

hips = H('J_Bip_C_Hips'); axis = np.array([hips.x, hips.y])
KNEEZ = H('J_Bip_L_LowerLeg').z


def ang(c): return math.atan2(c[1] - axis[1], c[0] - axis[0])


# --- slits: a vertical half-plane at an angle round the hips, from the hem up to z, cut into the mesh (bisected, then
# its edges on the plane split). The edges meet at rest, so standing it looks closed.
def cut(o, slits):
    for deg, zt in slits:
        ph = math.radians(deg); dvec = Vector((math.cos(ph), math.sin(ph), 0)); nrm = Vector((-math.sin(ph), math.cos(ph), 0))
        ctr = Vector((axis[0], axis[1], 0))
        bm = bmesh.new(); bm.from_mesh(o.data)
        fs = [f for f in bm.faces if all((v.co - ctr).dot(dvec) > 0.02 and v.co.z < zt for v in f.verts)]
        geom = list({x for f in fs for x in (*f.verts, *f.edges)}) + fs
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=ctr, plane_no=nrm, dist=1e-5)
        # slivers the cut leaves next to vertices already near the plane: snap those onto it
        for v in bm.verts:
            dd = (v.co - ctr).dot(nrm)
            if abs(dd) < 0.004 and (v.co - ctr).dot(dvec) > 0.02 and v.co.z < zt: v.co -= nrm * dd
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        es = [e for e in bm.edges if all(abs((v.co - ctr).dot(nrm)) < 2e-5 and (v.co - ctr).dot(dvec) > 0.02 and v.co.z < zt
                                         for v in e.verts)]
        bmesh.ops.split_edges(bm, edges=es)
        bm.to_mesh(o.data); bm.free(); o.data.update()
        print(f'  {o.name}: slit at {deg:.0f} degrees up to z {zt}, {len(es)} edges')


cut(parts['Underskirt'], USLIT)
cut(parts['Wrap'], WSLIT)


def side_x(o):
    """Each vertex's side of the body by the faces round it (a slit's two edges, at one place, get their own sides)."""
    acc = np.zeros(len(o.data.vertices)); cnt = np.zeros(len(o.data.vertices))
    for p in o.data.polygons:
        for vi in p.vertices: acc[vi] += p.center.x; cnt[vi] += 1
    return acc / np.maximum(cnt, 1)


def wfor(o, fn):
    return [fn(i, v.co) for i, v in enumerate(o.data.vertices)]


B = gl.Body(arm, body)
NOLEG = lambda w: {g: x for g, x in w.items() if not any(k in g for k in ('Leg', 'Foot', 'Toe'))} or {'J_Bip_C_Hips': 1.0}


def norm(w): t = sum(w.values()) or 1; return {k: x / t for k, x in w.items()}


def legw(s, z, shin):
    """A side's leg: the thigh, below the knee partly the shin."""
    g = shin * float(gl.smoothstep((KNEEZ + 0.08 - z) / 0.18))
    return {f'J_Bip_{s}_UpperLeg': 1 - g, f'J_Bip_{s}_LowerLeg': g} if g > 0 else {f'J_Bip_{s}_UpperLeg': 1.0}


def side_share(x, z, slits):
    """The share of the left leg: by the side the faces are on below a slit's top (each half its own leg), blended over
    the middle above it (the closed cloth over the crotch follows both)."""
    top = max([zt for _, zt in slits], default=0)
    if z < top - 0.03: return 1.0 if x > axis[0] else 0.0
    return float(gl.smoothstep((x - axis[0] + 0.10) / 0.20))


def mix(*pairs):
    acc = {}
    for w, f in pairs:
        if f <= 0: continue
        for k, x in w.items(): acc[k] = acc.get(k, 0) + x * f
    return acc


WS = {}
# bodice: the trunk and arm roots
WS['Bodice'] = wfor(parts['Bodice'], lambda i, c: B.carried(B.WALL, c))
# underskirt: trunk at the waist, the legs below
xs = side_x(parts['Underskirt'])


def under(i, c):
    f = float(gl.smoothstep((UTOP[0] - c.z) / (UTOP[0] - UTOP[1])))   # trunk above UTOP[0], legs below UTOP[1]
    sL = side_share(xs[i], c.z, USLIT)
    leg = mix((legw('L', c.z, USHIN), sL), (legw('R', c.z, USHIN), 1 - sL))
    f *= ULEG          # the legs carry only part of it: a raised thigh lifts the half part way (helper bones that
                       # follow the thigh part way, in VRM 0 as a weight share with the hips)
    return mix((norm(NOLEG(B.carried(B.TRUNK, c))), 1 - f), (leg, f))


WS['Underskirt'] = wfor(parts['Underskirt'], under)

# --- the chains
chains = []        # (group, parent, [joint positions], prefix, tag)
wr = parts['Wrap']; WP = np.array([v.co[:] for v in wr.data.vertices]); WA = np.degrees(np.arctan2(WP[:, 1] - axis[1], WP[:, 0] - axis[0]))
zj = [SK_TOP, 0.82, 0.64, 0.46, 0.30, 0.15]
# where the wrap's cloth is, at every joint's height (2-degree bins): the opening and slits have none
_wbm = bmesh.new(); _wbm.from_mesh(wr.data); _WT = BVHTree.FromBMesh(_wbm)
occ = np.ones(180, bool)
for z in zj + [0.12]:
    for b in range(180):
        a = math.radians(b * 2 - 180 + 1)
        occ[b] &= _WT.ray_cast(Vector((axis[0], axis[1], z)), Vector((math.cos(a), math.sin(a), 0)), 1.0)[0] is not None
for deg, _ in WSLIT:                                         # a slit: no chain spans it
    k = int(((deg + 180) % 360 - 180 + 180) // 2) % 180; occ[k] = False
SIDE = {'L': [], 'R': []}
for s, lo, hi in (('L', -90, 90), ('R', 90, 270)):
    bins = [b for b in range(180) if occ[b] and lo <= ((b * 2 - 180 + 1) - lo) % 360 + lo <= hi]
    a = sorted(((b * 2 - 180 + 1) - lo) % 360 + lo for b in bins)
    # the longest run of covered angles on this side
    runs, cur = [], [a[0]]
    for x in a[1:]:
        if x - cur[-1] <= 2.5: cur.append(x)
        else: runs.append(cur); cur = [x]
    runs.append(cur); run = max(runs, key=len)
    a0, a1 = run[0] + 5, run[-1] - 5
    print(f'  wrap side {s}: cloth from {run[0]:.0f} to {run[-1]:.0f} degrees, chains {a0:.0f}..{a1:.0f}')
    for k, phd in enumerate(np.linspace(a0, a1, NSK)):
        dv = Vector((math.cos(math.radians(phd)), math.sin(math.radians(phd)), 0))
        pts = []
        for z in zj:                                         # on the cloth (its outermost layer), 1.5 cm inside
            r = gl.far(_WT, Vector((axis[0], axis[1], z)), dv, 1.0)
            pts.append(Vector((axis[0], axis[1], z)) + dv * (r - 0.015))
        d = (WA - phd + 180) % 360 - 180; near = np.abs(d) < 8
        hz = float(WP[near][:, 2].min()) + 0.01
        r = gl.far(_WT, Vector((axis[0], axis[1], hz)), dv, 1.0) or (pts[-1] - Vector((axis[0], axis[1], pts[-1].z))).length + 0.015
        pts.append(Vector((axis[0], axis[1], hz)) + dv * (r - 0.015))
        SIDE[s].append((len(chains), phd))
        chains.append(('wrap', 'J_Bip_C_Hips', pts, f'J_Sec_{NAME}_Wrap{s}{k + 1:02d}', ('wrap', s, k)))

SLV = {}
for s in 'LR':
    o = parts[f'Sleeve{s}']; P = np.array([v.co[:] for v in o.data.vertices])
    a0, a1 = np.array(H(f'J_Bip_{s}_UpperArm')[:]), np.array(H(f'J_Bip_{s}_Hand')[:])
    ad = (a1 - a0) / np.linalg.norm(a1 - a0); up = np.array([0, 0, 1.0]) - ad * ad[2]; up /= np.linalg.norm(up)
    sd = np.cross(ad, up)
    t = (P - a0) @ ad; R = P - a0 - np.outer(t, ad); psi = np.degrees(np.arctan2(R @ sd, R @ up))
    tmin, tmax = t.min(), t.max(); tst = tmin + 0.3 * (tmax - tmin)
    SLV[s] = dict(a0=a0, ad=ad, up=up, sd=sd, tst=tst, tmax=tmax, psi=[])
    for c in range(NSL):
        pd = (180 + c * 360 / NSL + 180) % 360 - 180
        d = np.abs((psi - pd + 180) % 360 - 180) < 20
        pts = []
        for tj in np.linspace(tst, tmax - 0.01, NBS + 1):
            m = d & (np.abs(t - tj) < 0.03)
            if not m.any(): m = d & (np.abs(t - tj) < 0.08)
            p = P[m].mean(0); q = a0 + ad * ((p - a0) @ ad)
            pts.append(Vector(p + (q - p) * 0.3))
        SLV[s]['psi'].append(pd)
        chains.append(('sleeves', f'J_Bip_{s}_UpperArm', pts, f'J_Sec_{NAME}_Sleeve{s}{c + 1}', ('sleeve', s, c)))

bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = arm; arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for grp, parent, pts, pre, _ in chains:
    prev = eb[parent]
    for k in range(len(pts) - 1):
        b = eb.new(f'{pre}_{k + 1:02d}'); b.head = Wi @ pts[k]; b.tail = Wi @ pts[k + 1]
        b.parent = prev; b.use_connect = k > 0; b.use_deform = True; prev = b
bpy.ops.object.mode_set(mode='OBJECT')


def tent(x, n):
    c = min(max(x - 0.5, 0), n - 1); i = int(math.floor(c)); f = c - i
    return {i: 1 - f, min(i + 1, n - 1): f} if f > 1e-6 else {i: 1.0}


def chain_w(k, x):
    return {f'{chains[k][3]}_{b + 1:02d}': wb for b, wb in tent(x, len(chains[k][2]) - 1).items()}


# --- the wrap: trunk at the waist, below it its side's chains shared with its own leg
xs = side_x(wr)


def wrap(i, c):
    f = float(gl.smoothstep((SK_FREE - c.z) / (SK_FREE - SK_TOP)))
    trunk = norm(NOLEG(B.carried(B.TRUNK, c)))
    if f <= 0: return trunk
    s = 'L' if xs[i] > axis[0] else 'R'
    lst = SIDE[s]; a = math.degrees(ang(c))                  # into the side's own half: never wrapped past its ends
    if s == 'L': a = min(max(a, -90), 90)
    else: a = a % 360; a = 90 if a < 90 else 270 if a > 270 else a
    phs = [p for _, p in lst]
    if a <= phs[0]: ks = [(lst[0][0], 1.0)]
    elif a >= phs[-1]: ks = [(lst[-1][0], 1.0)]
    else:
        j = int(np.searchsorted(phs, a)) - 1; fk = (a - phs[j]) / (phs[j + 1] - phs[j])
        ks = [(lst[j][0], 1 - fk), (lst[j + 1][0], fk)]
    acc = {}
    for k, wk in ks:
        zz = [p.z for p in chains[k][2]]
        x = float(np.interp(-c.z, [-q for q in zz], range(len(zz))))
        for nm, wb in chain_w(k, x).items(): acc[nm] = acc.get(nm, 0) + wk * wb
    sL = side_share(xs[i], c.z, WSLIT)
    # behind the legs the leg's share grows below the knee (shin=): a heel kicking back lifts the hem
    leg = mix((legw('L', c.z, SHIN), sL), (legw('R', c.z, SHIN), 1 - sL))
    return mix((trunk, 1 - f), (mix((acc, 1 - LEGSHARE), (leg, LEGSHARE)), f))


WS['Wrap'] = wfor(wr, wrap)
# where the wrap lies close over the underskirt it takes the underskirt's weights (an outer layer follows the layer under
# it where they touch, so the inner one never comes through), fading to its own over LAYER m
LAYER = float(OPT.get('layer', 0.04))
if LAYER > 0:
    us_ = parts['Underskirt']; ubm = bmesh.new(); ubm.from_mesh(us_.data); UT = BVHTree.FromBMesh(ubm)
    utri = [[v.index for v in f.verts] for f in ubm.faces]; uw = WS['Underskirt']; n_ = 0
    for i, v in enumerate(wr.data.vertices):
        p_, _, fi, d = UT.find_nearest(v.co)
        if p_ is None or d > 0.015 + LAYER: continue
        acc = {}
        for vi, bb in zip(utri[fi], poly_3d_calc([us_.data.vertices[k].co for k in utri[fi]], p_)):
            for k, x in uw[vi].items(): acc[k] = acc.get(k, 0) + x * bb
        fl = 1 - float(gl.smoothstep((d - 0.015) / LAYER)); n_ += fl > 0.5
        WS['Wrap'][i] = mix((norm(WS['Wrap'][i]), 1 - fl), (norm(acc), fl))
    print(f'  wrap: {n_} vertices mostly on the underskirt weights (within {0.015 + LAYER / 2:.3f} m)')

# --- sleeves: the same arm's skin, the bodice's weights at the armhole, the loose cloth on the chains
bod = parts['Bodice']; bbm = bmesh.new(); bbm.from_mesh(bod.data); BT = BVHTree.FromBMesh(bbm)
bod_w = WS['Bodice']; bod_tri = [[v.index for v in f.verts] for f in bbm.faces]
from mathutils.interpolate import poly_3d_calc


def at_bodice(c):
    p, _, fi, d = BT.find_nearest(c)
    vs = bod_tri[fi]; acc = {}
    for vi, b in zip(vs, poly_3d_calc([bod.data.vertices[k].co for k in vs], p)):
        for k, x in bod_w[vi].items(): acc[k] = acc.get(k, 0) + x * b
    return acc, d


for s in 'LR':
    o = parts[f'Sleeve{s}']; S = SLV[s]
    sch = [k for k, c in enumerate(chains) if c[4][:2] == ('sleeve', s)]
    ah, el, hd = H(f'J_Bip_{s}_UpperArm'), H(f'J_Bip_{s}_LowerArm'), H(f'J_Bip_{s}_Hand')

    def sleeve(i, c):
        w = B.carried(B.SHAPE[s], c)
        bw, d = at_bodice(c)
        fb = 1 - float(gl.smoothstep((d - 0.02) / 0.04))
        w = mix((norm(w), 1 - fb), (norm(bw), fb))
        p = np.array(c[:]); t = (p - S['a0']) @ S['ad']
        cl = []
        for a, b in ((ah, el), (el, hd)):
            q, u = intersect_point_line(c, a, b)
            cl.append((c - q).length if 0 <= u <= 1 else 9)
        dist = min(cl + [(c - hd).length])
        loose = float(gl.smoothstep((dist - 0.05) / 0.05)) * float(gl.smoothstep((t - S['tst'] + 0.04) / 0.08))
        if loose <= 0: return w
        r = p - S['a0'] - S['ad'] * t; pd = math.degrees(math.atan2(r @ S['sd'], r @ S['up']))
        dd = [((pd - q) % 360) for q in S['psi']]                    # the chain just before, going round
        k0 = int(np.argmin(dd)); fk = dd[k0] / (360 / NSL); k1 = (k0 + 1) % NSL
        x = (t - S['tst']) / (S['tmax'] - 0.01 - S['tst']) * NBS
        acc = mix((chain_w(sch[k0], max(x, 0)), 1 - fk), (chain_w(sch[k1], max(x, 0)), fk))
        return mix((w, 1 - loose), (acc, loose))

    WS[f'Sleeve{s}'] = wfor(o, sleeve)

# --- cuffs and other small pieces: the nearest vertex of the piece they sit on
for nm, o in parts.items():
    if nm in WS: continue
    host = 'Sleeve' + nm[-1]
    from mathutils.kdtree import KDTree
    hp = parts[host]; kd = KDTree(len(hp.data.vertices))
    for v in hp.data.vertices: kd.insert(v.co, v.index)
    kd.balance()
    WS[nm] = wfor(o, lambda i, c: WS[host][kd.find(c)[1]])
    print(f'  {nm} rides {host}')

for nm, o in parts.items():
    ws = gl.smooth_weights(o, WS[nm], n=2)
    o.vertex_groups.clear()
    for k in sorted({k for w in ws for k in w}): o.vertex_groups.new(name=k)
    for i, w in enumerate(ws):
        for k, x in w.items(): o.vertex_groups[k].add([i], x, 'REPLACE')

# --- colliders, at rest; the legs' spheres as big as the wrap's clearance allows (giant colliders, VRM skirt tools)
dg = bpy.context.evaluated_depsgraph_get(); be = body.evaluated_get(dg); me = be.to_mesh()
bvh = BVHTree.FromPolygons([be.matrix_world @ v.co for v in me.vertices], [p.vertices[:] for p in me.polygons])
wbm = bmesh.new(); wbm.from_mesh(wr.data); WT = BVHTree.FromBMesh(wbm)
inside_r = lambda c, cap: min((bvh.find_nearest(c)[0] - c).length, cap)
cols = []
for n in ('J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest'):
    c = H(n).lerp(T(n), 0.5); cols.append((n, c, inside_r(c, 0.10)))
for sx in (0.07, -0.07):
    for dy in (0.0, 0.03):
        c = Vector((hips.x + sx, hips.y + dy, hips.z - 0.07)); cols.append(('J_Bip_C_Hips', c, inside_r(c, 0.10)))
hit = SPRINGS['wrap']['hit']
for s in 'LR':
    for n, ts in ((f'J_Bip_{s}_UpperLeg', (0.15, 0.4, 0.65, 0.9)), (f'J_Bip_{s}_LowerLeg', (0.1, 0.35, 0.6, 0.85)),
                  (f'J_Bip_{s}_Foot', (0.0, 0.5)), (f'J_Bip_{s}_ToeBase', (0.3,))):
        for t in ts:
            c = H(n).lerp(T(n), t)
            clear = WT.find_nearest(c)[3] - hit - 0.015          # no chain touches it standing
            cols.append((n, c, max(min(clear, 0.11), inside_r(c, 0.09), 0.03)))
    for n, ts in ((f'J_Bip_{s}_UpperArm', (0.3, 0.7)), (f'J_Bip_{s}_LowerArm', (0.25, 0.75))):
        for t in ts:
            c = H(n).lerp(T(n), t); cols.append((n, c, inside_r(c, 0.06)))
    c = H(f'J_Bip_{s}_Hand').lerp(H(f'J_Bip_{s}_Middle1'), 0.5); cols.append((f'J_Bip_{s}_Hand', c, inside_r(c, 0.04)))
cols = [(n, c, round(max(r, 0.02), 4)) for n, c, r in cols]
for n, c, r in cols: print(f'  collider {n}: r {r:.3f} at {tuple(round(x, 3) for x in c)}')
spec = {'springs': [], 'colliders': [{'bone': n, 'center': list(c), 'radius': r} for n, c, r in cols]}
for grp, prm in SPRINGS.items():
    roots = [f'{c[3]}_01' for c in chains if c[0] == grp]
    spec['springs'].append({'comment': f'{NAME} {grp}', 'roots': roots, **prm,
                            'colliders': [i for i, (n, _, _) in enumerate(cols)
                                          if grp == 'wrap' and any(k in n for k in ('Leg', 'Hips', 'Foot', 'Toe', 'LowerArm', 'Hand'))
                                          or grp == 'sleeves' and not any(k in n for k in ('Leg', 'Foot', 'Toe'))]})
arm['springs'] = json.dumps(spec)

# --- one mesh, materials <Name>_<Role>_CLOTH
# robe1's colours (Jan: cool, purples), linear; colour=<Role>:r:g:b,... overrides
COL = {'Bodice': (0.20, 0.09, 0.36), 'Sleeve': (0.42, 0.33, 0.66), 'Cuff': (0.80, 0.76, 0.92),
       'Underskirt': (0.66, 0.60, 0.82), 'Wrap': (0.07, 0.05, 0.20)}
for x in OPT.get('colour', '').split(','):
    if x: r_, *c_ = x.split(':'); COL[r_] = tuple(map(float, c_))
mats = {}
for nm, o in parts.items():
    role = next(r for r in COL if nm.startswith(r))
    if role not in mats:
        mats[role] = gl.material(f'{NAME}_{role}_CLOTH', COL[role]); mats[role].use_backface_culling = False
    o.data.materials.clear(); o.data.materials.append(mats[role])
objs = list(parts.values())
with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
    bpy.ops.object.join()
g = objs[0]; g.name = NAME; g.data.name = NAME
g.parent = arm; g.matrix_parent_inverse = arm.matrix_world.inverted()
for m in list(g.modifiers): g.modifiers.remove(m)
g.modifiers.new('Armature', 'ARMATURE').object = arm
nb = sum(1 for b in arm.data.bones if b.name.startswith('J_Sec_'))
print(f'{NAME}: {len(g.data.vertices)} vertices, {len(g.data.polygons)} tris on {len(g.vertex_groups)} bones '
      f'({nb} spring bones in {len(chains)} chains), {len(g.data.materials)} materials, {len(cols)} colliders')
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)
