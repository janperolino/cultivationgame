# Rigs a drafted garment (garment-draft-<name>.py, painted by garment-texture.py) for the wardrobe: what flutters
# (the skirt, the bells of the sleeves) hangs on chains of extra bones that the game moves as VRM 0 spring bones,
# kept off the body by collider spheres on its bones (VRoid's way for skirts; no cloth sim). The draft already carries
# the body's weights (carried from the nearest skin in the blueprint's pose, then back to the rest pose); here the
# loose cloth moves onto the chains:
#   - the skirt: NSK chains round it under the waistband, each NB bones from the hips to the hem, the slit between the
#     first and the last chain (a chain never spans it); from just under the waistband down the skirt is the chains'
#     alone, each vertex between the two chains either side of it and the two bones above and below it;
#   - each bell: NSL chains round the sleeve (out, front, in, back), hung from the upper arm (so the bell keeps hanging
#     when the forearm lifts), from below the elbow to the rim; the cloth as loose as garment-draft made it (its
#     distance off the arm's line) goes onto them, the fitted part stays on the arm.
# The colliders: spheres fitted to the body at rest (her hips and seat, thighs, knees and calves; chest and spine for
# the bells; the arms). The chains and colliders are stored on the armature as `springs` (json, Blender's terms);
# garment-export.py writes them beside the glb in glTF's terms, for fig3d-vrm.py.
# The parts are joined into one mesh <Name> with materials <Name>_<Part>_CLOTH (the wardrobe picks a piece by them).
#   blender -b <textured.blend> -P tools/blender/garment-springs.py -- <out.blend> <Name> [key=value ...]
#   blender -b art/source/3d/garments/black-gold-robe/black-gold-robe-textured.blend -P tools/blender/garment-springs.py -- \
#     art/source/3d/garments/black-gold-robe/black-gold-robe.blend BlackGoldRobe
# Options (the pink robe's: ride=Coat copy=LiningL:SleeveL,LiningR:SleeveR bells=6x4 ...):
#   ride=<Part,...>       parts hung on the skirt's chains too, by their angle round the hips (an open coat over the
#                         skirt): the layers swing together and never pass through each other;
#   copy=<Dst:Src,...>    a part that takes another's weights vertex for vertex (a lining built on its sleeve's grid);
#   bells=<chains>x<bones>  the bells' chains (default 4x3).
#   big=<Bone:r,...>      the giant leg colliders' radii (default UpperLeg 0.085, LowerLeg, Foot 0.09, ToeBase 0.08)
#   skirt=<key:value,...>, sleeves=<key:value,...>  a spring group's settings (stiffness, gravity, drag, hit)
#   slit=<deg:top z,...>  cuts in the skirt and the parts riding it, from the hem up (270 the front, 90 the back)
#   shin=<share>          behind the legs, below the knee, that share of the cloth on the shin (with legroot and slits)
#   legroot=<share>       the skirt's chains in front and behind (not the sides) get twins on both thighs, sharing
#                         their cloth (share on the twins, leaning to the nearer leg): the panels follow the legs part way
# A skirt closed all round (no slit) gets its chains evenly round it, one at the back centre.
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector
from mathutils.geometry import intersect_point_line
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, NAME = os.path.abspath(argv[0]), argv[1]
OPT = dict(a.split('=', 1) for a in argv[2:])
RIDE = [p for p in OPT.get('ride', '').split(',') if p]
COPY = dict(x.split(':') for x in OPT.get('copy', '').split(',') if x)
NSK, NB = 16, 6                    # skirt: chains, bones a chain (12 left the back centre between two: a leg went through)
SK_TOP, SK_FREE = 1.00, 1.07       # the skirt chains start here; above SK_FREE the skirt keeps the body's weights
NSL, NBS = map(int, OPT.get('bells', '4x3').split('x'))   # a bell: chains, bones a chain
SL_V = 0.25                        # the bell chains start this far down the sleeve (a share of its length)
# (the skirt's chains splay out to its flare: gravity stronger than the stiffness lets them fall straight and the skirt
# closes round the legs, its hem under the floor; 0.8/0.3 did)
SPRINGS = {'skirt': dict(stiffness=2.0, gravity=0.05, drag=0.4, hit=0.04),
           'sleeves': dict(stiffness=1.0, gravity=0.2, drag=0.5, hit=0.03)}
for g in SPRINGS:                  # skirt=stiffness:2.5,hit:0.02 overrides a group's settings
    SPRINGS[g].update({k: float(v) for k, v in (x.split(':') for x in OPT.get(g, '').split(',') if x)})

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
nc_w = ncols(us, True)                                             # closed all round: its faces wrap past the seam
CLOSED = len(P) % nc_w == 0 and len(sk.data.polygons) == (len(P) // nc_w - 1) * nc_w
ncol = nc_w if CLOSED else ncols(us, False); nrow = len(P) // ncol
G = P.reshape(nrow, ncol, 3)
axis = np.array([H('J_Bip_C_Hips').x, H('J_Bip_C_Hips').y])
hem_row = nrow - 2                                                 # the last row is the hem rolled under
zj = [SK_TOP, 0.82, 0.64, 0.46, 0.30, 0.15]     # a joint every 15-18 cm: springs test only the joints (the feet)
LEGSHARE = float(OPT.get('legroot', 0)); TWIN, twins = {}, []
SHIN = float(OPT.get('shin', 0)); KNEEZ = H('J_Bip_L_LowerLeg').z
LEGXY = {s: (H(f'J_Bip_{s}_UpperLeg').x, H(f'J_Bip_{s}_UpperLeg').y) for s in 'LR'}   # the legs' lines at rest
for k in range(NSK):
    j = int(round(k / NSK * ncol)) % ncol if CLOSED else int(round((k + 0.5) / NSK * (ncol - 1)))
    col = G[:hem_row + 1, j]
    pts = []
    for z in zj:
        i = int(np.argmin(np.abs(col[:, 2] - z))); pts.append(col[i])
    pts.append(col[hem_row])
    pts = [Vector((p[0] - 0.015 * (p[0] - axis[0]) / max(np.hypot(p[0] - axis[0], p[1] - axis[1]), 1e-6),
                   p[1] - 0.015 * (p[1] - axis[1]) / max(np.hypot(p[0] - axis[0], p[1] - axis[1]), 1e-6), p[2]))
           for p in pts]                                            # 1.5 cm inside the cloth
    chains.append(('skirt', 'J_Bip_C_Hips', pts, f'J_Sec_{NAME}_Skirt{k + 1:02d}', ('skirt', k)))
    # legroot=<share>: a chain in front or behind (the centre ones too, not the sides) gets twins hanging from both
    # thighs, and the cloth is shared: <share> on the twins, each vertex leaning to its nearer leg, the rest on the hips'
    # chain. The panels in front of and behind each leg go with it part of the way (a raised thigh at a run carries the
    # skirt up instead of pushing the chains' joints under it), the centre follows the legs' average, the springs add
    # the sway. (Twins on one leg only, the centre chains left on the hips, tore the front open between the legs.)
    ph = math.atan2(pts[0].y - axis[1], pts[0].x - axis[0])
    if LEGSHARE and abs(math.sin(ph)) > 0.5:
        TWIN[k] = f'J_Sec_{NAME}_Skirt{k + 1:02d}'
        for s in 'LR':
            twins.append(('skirt', f'J_Bip_{s}_UpperLeg', [p.copy() for p in pts], TWIN[k] + s, ('twin', k, s)))
chains += twins
SLV = {}
for s in 'LR':
    o = parts[f'Sleeve{s}']; P = np.array([(o.matrix_world @ v.co)[:] for v in o.data.vertices])
    us, vs = grid_of(o); ncol = ncols(us, True); nrow = len(P) // ncol
    G = P.reshape(nrow, ncol, 3); SLV[s] = (G, ncol, nrow)
    a0, a1 = np.array(H(f'J_Bip_{s}_UpperArm')[:]), np.array(H(f'J_Bip_{s}_Hand')[:])
    ad = (a1 - a0) / np.linalg.norm(a1 - a0)
    rim = nrow - 2                                                  # the last row is the cuff rolled inside
    for c in range(NSL):
        j = int(round(c / NSL * ncol)) % ncol
        rows = [int(round(r)) for r in np.linspace(SL_V * rim, rim, NBS + 1)]
        pts = []
        for i in rows:
            p = G[i, j]; q = a0 + ad * ((p - a0) @ ad)                 # toward the arm's line, 30 %
            pts.append(Vector(p + (q - p) * 0.3))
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


# --- slits (slit=<deg>:<top z>,...): the skirt and the parts riding it cut along the column at that angle round the
# hips (270 the front, 90 the back) from the hem up to <top z>. The edges touch at rest, so standing it looks closed;
# at a run each side follows its own leg (legroot) and the slit opens instead of the leg tearing through the cloth.
SLITS = [tuple(map(float, x.split(':'))) for x in OPT.get('slit', '').split(',') if x]


def cut(o, wrap):
    if not SLITS: return
    import bmesh
    us_, _ = grid_of(o); nc = ncols(us_, wrap); n = len(o.data.vertices); nr = n // nc
    Pw = np.array([(o.matrix_world @ v.co)[:] for v in o.data.vertices]).reshape(nr, nc, 3)
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    edges = []
    for deg, zt in SLITS:
        ang = np.arctan2(Pw[..., 1] - axis[1], Pw[..., 0] - axis[0])
        dif = np.abs((ang - math.radians(deg) + math.pi) % (2 * math.pi) - math.pi)
        j = int(np.argmin(dif[nr // 2]))                           # the column at that angle (half way down)
        if dif[nr // 2, j] > 2 * math.pi / nc * 1.5: print(f'  {o.name}: no cloth at {deg:.0f} degrees'); continue
        k = 0
        for i in range(nr - 1):
            a, b = bm.verts[i * nc + j], bm.verts[(i + 1) * nc + j]
            e = next((e for e in a.link_edges if e.other_vert(a) is b), None)
            if e and (o.matrix_world @ ((a.co + b.co) / 2)).z < zt: edges.append(e); k += 1
        print(f'  {o.name}: slit at {deg:.0f} degrees, column {j}, {k} edges up to z {zt}')
    bmesh.ops.split_edges(bm, edges=edges)
    bm.to_mesh(o.data); bm.free(); o.data.update()


cut(sk, CLOSED)
for nm in RIDE: cut(parts[nm], False)


def side_x(o):
    """Each vertex's side of the body: the mean x of the faces round it (a slit's two edges, at the same place, get
    their own sides)."""
    acc = np.zeros(len(o.data.vertices)); cnt = np.zeros(len(o.data.vertices))
    for p in o.data.polygons:
        cx = (o.matrix_world @ p.center).x
        for vi in p.vertices: acc[vi] += cx; cnt[vi] += 1
    return acc / np.maximum(cnt, 1)




# --- the skirt onto its chains (and parts riding them, by their angle round the hips)
PHI = np.array([math.atan2(c[2][0].y - axis[1], c[2][0].x - axis[0]) for c in chains[:NSK]])


def between_u(u):
    """The two chains either side of a skirt column (u along the skirt), and the share of the second."""
    if CLOSED:
        cpos = (u % 1.0) * NSK; k0 = int(math.floor(cpos)) % NSK; return k0, (k0 + 1) % NSK, cpos - math.floor(cpos)
    cpos = min(max(u * NSK - 0.5, 0), NSK - 1); k0 = int(math.floor(cpos)); return k0, min(k0 + 1, NSK - 1), cpos - k0


def between_phi(c):
    """The two chains either side of a point's direction from the hips' axis."""
    p = math.atan2(c.y - axis[1], c.x - axis[0])
    d = (PHI - p + math.pi) % (2 * math.pi) - math.pi                # each chain's angle past the point's
    k1 = int(np.argmin(np.where(d >= 0, d, 9))); k0 = int(np.argmax(np.where(d < 0, d, -9)))
    if not CLOSED and (d >= 0).all(): return k1, k1, 0.0               # past the slit's ends: the end chain
    if not CLOSED and (d < 0).all(): return k0, k0, 0.0
    span = d[k1] - d[k0]; return k0, k1, float(-d[k0] / span) if span > 1e-6 else 0.0


def onto_skirt(o, where):
    xs = side_x(o)
    ws = read_w(o)
    for i, v in enumerate(o.data.vertices):
        c = o.matrix_world @ v.co; z = c.z
        f = float(gl.smoothstep((SK_FREE - z) / (SK_FREE - SK_TOP)))
        if f <= 0: continue
        k0, k1, fk = where(i, c)
        acc = {}
        for k, wk in ((k0, 1 - fk), (k1, fk)):
            if wk <= 0: continue
            zz = [p.z for p in chains[k][2]]
            x = float(np.interp(-z, [-q for q in zz], range(len(zz))))    # 0 at the chain's top joint, NB at the hem
            sh = LEGSHARE if k in TWIN else 0.0
            if sh:
                if SLITS:   # each side of a slit to its own leg, by the side its faces are on
                    sL = float(gl.smoothstep((xs[i] - axis[0] + 0.02) / 0.04))
                else:
                    dL, dR = (max(math.hypot(c.x - LEGXY[s][0], c.y - LEGXY[s][1]), 1e-4) for s in 'LR')
                    sL = dR ** 4 / (dL ** 4 + dR ** 4)
            for b, wb in tent(x, NB).items():
                for pre, sw in ((chains[k][3], 1 - sh), (TWIN.get(k, '') + 'L', sh * sL if sh else 0),
                                (TWIN.get(k, '') + 'R', sh * (1 - sL) if sh else 0)):
                    if sw > 0: nm = f'{pre}_{b + 1:02d}'; acc[nm] = acc.get(nm, 0) + wk * wb * sw
        if SHIN and LEGSHARE and math.sin(math.atan2(c.y - axis[1], c.x - axis[0])) > 0.3 and z < KNEEZ + 0.05:
            # shin=<share>: behind the legs, below the knee, the cloth follows the shin too, so a heel kicking up
            # behind at a run lifts the hem instead of coming through it
            lb = SHIN * min((KNEEZ + 0.05 - z) / (KNEEZ - 0.08), 1.0)
            sd = 'L' if float(gl.smoothstep((xs[i] - axis[0] + 0.02) / 0.04)) > 0.5 else 'R'
            acc = {g: x * (1 - lb) for g, x in acc.items()}; acc[f'J_Bip_{sd}_LowerLeg'] = acc.get(f'J_Bip_{sd}_LowerLeg', 0) + lb
        keep = {g: x for g, x in ws[i].items() if not any(p in g for p in ('Leg', 'Foot', 'Toe'))} or {'J_Bip_C_Hips': 1.0}
        t = sum(keep.values())
        ws[i] = {**{g: x / t * (1 - f) for g, x in keep.items()}, **{g: x * f for g, x in acc.items()}}
    write_w(o, ws)


us, vs = grid_of(sk)
onto_skirt(sk, lambda i, c: between_u(us[i]))
for nm in RIDE:
    onto_skirt(parts[nm], lambda i, c: between_phi(c))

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
        loose = float(gl.smoothstep((d - 0.05) / 0.05)) * float(gl.smoothstep((vv - (SL_V - 0.08)) / 0.08))
        if loose <= 0: continue
        cp = j / ncol * NSL; k0 = int(math.floor(cp)) % NSL; fk = cp - math.floor(cp)
        acc = {}
        x = (vv - SL_V) / (1 - SL_V) * NBS
        for k, wk in ((k0, 1 - fk), ((k0 + 1) % NSL, fk)):
            for b, wb in tent(max(x, 0), NBS).items():
                nm = f'{sch[k][3]}_{b + 1:02d}'; acc[nm] = acc.get(nm, 0) + wk * wb
        ws[idx] = {**{g: x_ * (1 - loose) for g, x_ in ws[idx].items()}, **{g: x_ * loose for g, x_ in acc.items()}}
    write_w(o, ws)
for dst, src in COPY.items():                                     # a lining on its sleeve's grid: the same weights
    assert len(parts[dst].data.vertices) == len(parts[src].data.vertices), (dst, src)
    write_w(parts[dst], read_w(parts[src]))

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
                  (f'J_Bip_{s}_UpperArm', (0.5,)), (f'J_Bip_{s}_LowerArm', (0.5,))):
        for t in ts:
            c = H(n).lerp(T(n), t); cols.append((n, c, inside_r(c, 0.09)))
    c = H(f'J_Bip_{s}_Hand').lerp(H(f'J_Bip_{s}_Middle1'), 0.5); cols.append((f'J_Bip_{s}_Hand', c, inside_r(c, 0.04)))
# The legs' spheres are much bigger than the legs (VRM skirt tools' "giant colliders", VRMSkirtTool, AutoVRMCollider-
# Group): a spring tests only its joints, so with spheres the size of the leg a stepping leg slips between two chains
# and out through the back (16 chains of 6 bones still did); a big sphere pushes every chain near it out of the way
# first. As big as the skirt's clearance at rest allows (no chain touched standing).
BIG = {'UpperLeg': 0.085, 'LowerLeg': 0.09, 'Foot': 0.09, 'ToeBase': 0.08}
BIG.update({k: float(v) for k, v in (x.split(':') for x in OPT.get('big', '').split(',') if x)})   # big=Foot:0.07,...
cols = [(n, c, round(next((v for k, v in BIG.items() if k in n), max(r, 0.02)), 4)) for n, c, r in cols]
for n, c, r in cols: print(f'  collider {n}: r {r:.3f} at {tuple(round(x, 3) for x in c)}')
spec = {'springs': [], 'colliders': [{'bone': n, 'center': list(c), 'radius': r} for n, c, r in cols]}
for grp, prm in SPRINGS.items():
    roots = [f'{c[3]}_01' for c in chains if c[0] == grp]
    spec['springs'].append({'comment': f'{NAME} {grp}', 'roots': roots, **prm,
                            'colliders': [i for i, (n, _, _) in enumerate(cols)
                                          if grp == 'skirt' and any(k in n for k in ('Leg', 'Hips', 'Foot', 'Toe', 'LowerArm', 'Hand'))
                                          or grp == 'sleeves' and not any(k in n for k in ('LowerLeg', 'Foot', 'Toe'))]})
arm['springs'] = json.dumps(spec)

# --- one mesh, materials named for the wardrobe, both sides drawn
# (one material per part is named for its part; a material several parts share, or one of several in a part, keeps
# its own name past the prefix: Pink_Teal -> <Name>_Teal_CLOTH)
users = {}
for nm, o in parts.items():
    for m in o.data.materials: users.setdefault(m, []).append(nm)
for m, nms in users.items():
    one = len(nms) == 1 and len(parts[nms[0]].data.materials) == 1
    m.name = f'{NAME}_{nms[0] if one else m.name.split("_", 1)[-1]}_CLOTH'; m.use_backface_culling = False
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
