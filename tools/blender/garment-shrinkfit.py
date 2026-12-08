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
# `loose=<part>,...`: parts that hang off her (hung bells, streamers) pulled only where they are inside her, and not
# smoothed; `below=<z>`: under that height every part likewise (a short skirt's hem, a train past her legs: pulled
# onto her thighs within `tight`, they would wrap them like shorts); `arms=0`: her arms left as they are posed (sleeves hung by
# garment-sleeve-hang.py, which a line through them would aim straight down); `centre=0`: not moved front to back (a
# strapless bodice is no guide to her chest, and garment-tripo-start.py centred the garment on her waist already).
# `flare=<part>,...`: a skirt, widened (or narrowed) about her hips' vertical line instead of pulled, by one scale a
# height, until the innermost of its cloth clears her trunk and legs by `flaregap`: it keeps its pleats and its fall
# (pulled, a pleated skirt narrower than her hips crumpled where each vertex went its own way); `<part>:<bone>` scales
# it about that bone's vertical line instead, and `<part>:<bone>:<gap>` clears her by that gap (a stand collar about
# her neck, over the straps under it: pulled, its top went onto her chin and
# face; the head's skin isn't measured). Under `below` a flared part is only widened, never narrowed (its hem). `ride=<part>,...` and
# `pull=<part>,...` override the `follow` size rule (a raised plate of ornament pulled flat onto her; a collar small
# enough to ride, left inside her neck). `ridesmooth=<rounds>`: a riding part's moves smoothed over its own edges, so
# it keeps its shape on cloth that moved unevenly (the sleeve dress's corset; 0, the default, as the bodysuit coat).
# `front=<z0>,<z1>` (with `frontx`, `frontn`): a top made on a flatter mannequin moved straight forward onto her
# front's outer hull instead of to her nearest skin (step 3b); `gaps=<part>:<m>,...`: a part's own gap (both from the
# tattered coat, #50; off by default).
# For a man's outfit in layers (the trousers, #53, and the long robe over them, #52; all off by default):
# `legs=<z0>,<z1>` (loose trouser legs centred on his legs below z1, all of it under z0), `armfree=1` (sleeves left as
# modelled, only pushed out of him), `under=<part>` (a garment already fitted under this one: left alone, the over
# parts kept `undergap` outside it, `underrounds`), `overorder=1` (the over parts layered in the order listed, every
# layer under one along the ray counted), `radial=<z>` (below z, loose layers pushed out past every layer under them
# along the line out from the hips, `radialrounds`), `cutall=<part>,...` (every long edge cut, not only near him).
# For the open robe (#16; all off by default): `relax=<rounds>` (with `relaxsmooth`, passes a round) the over parts'
# moves smoothed and pushed back out, in turn, so a loose outer layer isn't crumpled by the pushes (step 5e);
# `cutsmooth=<x>` long edges cut on the curve, not flat (step 0); `radialgrid=1` step 5d's pushes on a smooth grid.
# Prints what is inside her before and after. Content is data: the numbers below are defaults.
import bpy, bmesh, sys, os, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, NAME = os.path.abspath(argv[0]), argv[1]
O = dict(tight=0.07, gap=0.004, rounds=60, armz=1.0, armx=0.22, chest=(1.15, 1.32), faces=0, follow=400, edge=0.025, overgap=0.012, arms=1, below=-1.0, flaregap=0.003, ridesmooth=0, centre=1)
OVER = []; LOOSE = []; FLARE = []; RIDE = []; PULL = []; GAPS = {}; UNDER = []; CUTALL = []
for kv in argv[2:]:
    k, v = kv.split('=', 1)
    if k == 'over': OVER = v.split(','); continue
    if k == 'under': UNDER = v.split(','); continue
    if k == 'cutall': CUTALL = v.split(','); continue
    if k == 'seams': continue                       # (step 7, read there)
    if k == 'gaps': GAPS = {x.split(':')[0]: float(x.split(':')[1]) for x in v.split(',')}; continue
    if k == 'loose': LOOSE = v.split(','); continue
    if k in ('flare', 'ride', 'pull'): {'flare': FLARE, 'ride': RIDE, 'pull': PULL}[k][:] = v.split(','); continue
    O[k] = tuple(float(x) for x in v.split(',')) if ',' in v else float(v)
AXIS = {x.split(':')[0]: ((x.split(':') + [''])[1] or 'J_Bip_C_Hips', float((x.split(':') + ['', ''])[2] or O['flaregap']))
        for x in FLARE}; FLARE = list(AXIS)

arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
parts = [o for o in bpy.data.objects if o.type == 'MESH' and o is not body and not o.name.endswith('_SIM')]
# `under=<part>,...` (off by default): another garment already fitted, worn under this one (the long robe, #52, over
# the trousers, #53): left as it is, and the `over` parts kept `gap` outside its cloth, near her skin (5b) and away
# from it (5c: a robe's panels over loose trouser legs)
underp = [o for o in parts if o.name in UNDER]; parts = [o for o in parts if o.name not in UNDER]
for o in underp: o.data.transform(o.matrix_world); o.matrix_world.identity()
UV = [o.matrix_world @ v.co for o in underp for v in o.data.vertices]
UF, _k = [], 0
for o in underp:
    UF += [[_k + i for i in f.vertices] for f in o.data.polygons]; _k += len(o.data.vertices)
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
small = {o.name for o in parts if len(o.data.vertices) < O['follow'] and o.name not in PULL} | set(RIDE)
for o in parts:
    o.data.transform(o.matrix_world); o.matrix_world.identity()
    if o.name in small or o.name in LOOSE or o.name in FLARE or not O['edge']: continue
    bm = bmesh.new(); bm.from_mesh(o.data); n0 = len(bm.verts)
    near = lambda v: (tree.find_nearest(v.co)[3] or 9) < O['tight']
    if o.name in CUTALL: near = lambda v: True     # (`cutall=<part>,...`: every long edge, near her or not: the long
    #  robe's panels over loose trousers, #52, whose coarse faces let the trousers' folds through between vertices)
    for _ in range(4):
        long = [e for e in bm.edges if e.calc_length() > O['edge'] and (near(e.verts[0]) or near(e.verts[1]))]
        if not long: break
        # (`cutsmooth=<x>`, off by default; the open robe, #16: cut flat, the new points lie on the coarse faces'
        # planes, and a loose robe cut all over came out dimpled face by face where it hangs off him; x of Blender's
        # smooth subdivision lays them on the curve through the corners' normals instead)
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True, smooth=O.get('cutsmooth', 0.0))
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(o.data); o.data.update()
    if len(bm.verts) > n0: print(f'{o.name}: long edges near her cut, {n0} -> {len(bm.verts)} vertices')
    bm.free()
G = np.concatenate([np.array([v.co[:] for v in o.data.vertices]) for o in parts])
start = np.cumsum([0] + [len(o.data.vertices) for o in parts])
FOL = np.zeros(len(G), bool)
GAP = np.full(len(G), O['gap'])           # `over`: parts worn over the others (a coat's panels on the leggings)
FREE = G[:, 2] < O['below']             # `loose` parts, and everything under `below`: pulled only out of her
# (`tightbelow=<z>`, off by default: under it pulled again, a loose trouser leg's gathered ankle cuff, #53)
FREE &= G[:, 2] > O.get('tightbelow', -1.0)
for o, a, b in zip(parts, start[:-1], start[1:]):
    FOL[a:b] = o.name in small
    if o.name in LOOSE or o.name in FLARE: FREE[a:b] = True
    if o.name in OVER: GAP[a:b] = O['overgap']
print(f'{NAME}: {len(parts)} part(s), {len(G)} vertices ({int(FOL.sum())} riding on others); '
      f'inside her skin at the start: {inside(G, tree)}')

# 1. front to back on her chest
z0, z1 = O['chest']
band = lambda P: P[(P[:, 2] > z0) & (P[:, 2] < z1) & (np.abs(P[:, 0]) < 0.13)]
bb, gb = band(B), band(G)
dy = ((bb[:, 1].min() + bb[:, 1].max()) / 2 - (gb[:, 1].min() + gb[:, 1].max()) / 2) if O['centre'] else 0.0
KEEP = np.zeros(len(G), bool)                   # the skirt and the hung sleeves aren't moved (they sit on her waist and arms)
for o, a, b in zip(parts, start[:-1], start[1:]): KEEP[a:b] = o.name in FLARE or o.name in LOOSE
if KEEP.any() and FOL.any():                    # an ornament goes as the part it sits on
    from mathutils.kdtree import KDTree
    big = np.nonzero(~FOL)[0]; kd = KDTree(len(big))
    for k, i in enumerate(big): kd.insert(Vector(G[i]), k)
    kd.balance()
    for i in np.nonzero(FOL)[0]: KEEP[i] = KEEP[big[kd.find(Vector(G[i]))[1]]]
G[~KEEP, 1] += dy
print(f'centred: {dy * 100:+.1f} cm front to back')

# 2. her arms along the sleeves
for s, sg in ((('L', 1), ('R', -1)) if O['arms'] else ()):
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
# 2a. `legs=<z0>,<z1>` (off by default): loose trouser legs made on a mannequin standing wider than him (the
#     trousers, #53: the ankle cuffs 6 cm out and 3 cm behind his ankles, the feet cutting through their fronts). Each
#     leg's cloth (by the side of her middle it is on) moved sideways and front to back by the offset of its middle
#     from the middle of her leg's skin at that height (2 cm bands, smoothed), all of it under z0, none over z1,
#     smoothstepped between: the cuffs centred on the ankles, the loose thighs kept as they hang.
if 'legs' in O:
    lz0, lz1 = O['legs']; hx = (arm.matrix_world @ arm.pose.bones['J_Bip_C_Hips'].head).x
    _gn = {g_.index: g_.name for g_ in body.vertex_groups}
    _leg = np.array([bool(v.groups) and any(k in _gn[max(v.groups, key=lambda x: x.weight).group] for k in
                                            ('UpperLeg', 'LowerLeg', 'Foot')) for v in body.data.vertices])
    zb = np.arange(0.0, lz1 + 0.02, 0.02)
    for sg in (1, -1):
        off_ = np.full((len(zb), 2), np.nan)
        for k, z in enumerate(zb):
            b = B[_leg & (np.abs(B[:, 2] - z) < 0.01) & (sg * (B[:, 0] - hx) > 0)]
            c = G[(np.abs(G[:, 2] - z) < 0.01) & (sg * (G[:, 0] - hx) > 0) & ~FOL]
            if len(b) > 3 and len(c) > 3:
                off_[k] = (c[:, :2].min(0) + c[:, :2].max(0)) / 2 - (b[:, :2].min(0) + b[:, :2].max(0)) / 2
        for j in range(2): off_[:, j] = np.interp(zb, zb[~np.isnan(off_[:, j])], off_[~np.isnan(off_[:, j]), j])
        for _ in range(3): off_[1:-1] = (off_[:-2] + off_[1:-1] + off_[2:]) / 3
        sel = (sg * (G[:, 0] - hx) > 0) & (G[:, 2] < lz1)
        t = np.clip((lz1 - G[sel, 2]) / (lz1 - lz0), 0, 1); t = t * t * (3 - 2 * t)
        mv = np.stack([np.interp(G[sel, 2], zb, off_[:, j]) for j in range(2)], 1) * t[:, None]
        G[sel, :2] -= mv
        print(f'legs ({"L" if sg > 0 else "R"}): cloth moved by up to {np.abs(mv).max(0).round(3)} m onto the leg')
# `armfree=1` (off by default): cloth whose nearest skin is an arm's (upper arm down to the fingers) pulled only out of
# her, like `loose`: a straight sleeve modelled round lowered arms keeps its own width instead of being pulled into a
# tight tube (the long robe, #52, whose sleeves are one mesh with its body)
if O.get('armfree'):
    _gn = {g_.index: g_.name for g_ in body.vertex_groups}
    _arm = [bool(v.groups) and any(k in _gn[max(v.groups, key=lambda x: x.weight).group] for k in
                                   ('UpperArm', 'LowerArm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little'))
            for v in body.data.vertices]
    _af = [sum(_arm[i] for i in p.vertices) * 2 > len(p.vertices) for p in body.data.polygons]
    _n = 0
    for i, p in enumerate(G):
        fi = tree.find_nearest(Vector(p))[2]
        if fi is not None and _af[fi] and not FREE[i]: FREE[i] = True; _n += 1
    print(f'armfree: {_n} vertices nearest an arm left loose')
G0 = G.copy()                                  # where each vertex is before it is fitted (the riders follow from here)

# 2b. flare: each `flare` part scaled about her hips' vertical line by a scale that varies with height (2 cm bands) and
#     angle round her (16): in each cell the most any of its vertices there needs to clear her trunk and legs by
#     `flaregap` along the ray out from the line, then smoothed over the neighbouring cells (never below a cell's own
#     need) and read bilinearly, so the pleats keep their depth. One scale a height ballooned the skirt: her waist is
#     deeper front to back than Tripo's round one, so what her belly needed stood the sides and back out.
if FLARE:
    gn = {g_.index: g_.name for g_ in body.vertex_groups}
    armish = [bool(v.groups) and any(k in gn[max(v.groups, key=lambda x: x.weight).group] for k in
                                     ('Arm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little', 'Shoulder',
                                      'Head', 'Eye', 'Face', 'Hair'))
              for v in body.data.vertices]
    tris = [tuple(p.vertices) for p in body.data.polygons if sum(armish[i] for i in p.vertices) * 2 < len(p.vertices)]
    TRUNK = BVHTree.FromPolygons([Vector(p) for p in B], tris)
    dom = [gn[max(v.groups, key=lambda x: x.weight).group] if v.groups else '' for v in body.data.vertices]
    for fp, (bone, fgap) in AXIS.items():
        hp = arm.matrix_world @ arm.pose.bones[bone].head; TT = TRUNK
        if bone != 'J_Bip_C_Hips':                  # about another bone, only the skin it carries (her neck's, not her shoulders')
            TT = BVHTree.FromPolygons([Vector(p) for p in B], [tuple(p.vertices) for p in body.data.polygons
                                                               if sum(dom[i] == bone for i in p.vertices) * 2 > len(p.vertices)])
            own_ = B[[i for i, d_ in enumerate(dom) if d_ == bone]]      # the line through the middle of that skin
            hp = Vector((*((own_[:, :2].min(0) + own_[:, :2].max(0)) / 2), hp.z))
        idx = np.array([i for o, a, b in zip(parts, start[:-1], start[1:]) if o.name == fp for i in range(a, b)])
        NA, DZ = 16, 0.02
        z_lo = G[idx, 2].min(); NZ = int((G[idx, 2].max() - z_lo) / DZ) + 1
        cell = np.full((NZ, NA), np.nan)
        ph = np.arctan2(G[idx, 1] - hp.y, G[idx, 0] - hp.x)
        for i, a_ in zip(idx, ph):
            d2 = G[i, :2] - (hp.x, hp.y); r = float(np.linalg.norm(d2))
            if r < 1e-3: continue
            u = Vector((d2[0] / r, d2[1] / r, 0)); o_ = Vector((hp.x, hp.y, G[i, 2]))
            hit = TT.ray_cast(o_ + u, -u, 1.0)          # from outside in: her outermost skin that way
            if hit[0] is None: continue
            zi = min(int((G[i, 2] - z_lo) / DZ), NZ - 1); ai = int(((a_ + math.pi) / (2 * math.pi)) * NA) % NA
            x = ((hit[0] - o_).length + fgap) / r
            cell[zi, ai] = x if np.isnan(cell[zi, ai]) else max(cell[zi, ai], x)
        own = cell.copy()
        for _ in range(3):                              # empty cells from their neighbours
            f = cell.copy()
            for zi in range(NZ):
                for ai in range(NA):
                    if np.isnan(cell[zi, ai]):
                        nb_ = [cell[z2, a2 % NA] for z2 in (zi - 1, zi, zi + 1) for a2 in (ai - 1, ai, ai + 1) if 0 <= z2 < NZ]
                        nb_ = [x for x in nb_ if not np.isnan(x)]
                        if nb_: f[zi, ai] = np.mean(nb_)
            cell = f
        cell = np.nan_to_num(cell, nan=1.0)
        low = (z_lo + (np.arange(NZ) + 0.5) * DZ < O['below'])[:, None]   # a hem only widened
        own = np.where(low & ~np.isnan(own), np.maximum(own, 1.0), own); cell = np.where(low, np.maximum(cell, 1.0), cell)
        for _ in range(4):                              # smoothed, never below what a cell's own cloth needs
            sm = np.array([[np.mean([cell[z2, a2 % NA] for z2 in (zi - 1, zi, zi + 1) for a2 in (ai - 1, ai, ai + 1)
                                     if 0 <= z2 < NZ]) for ai in range(NA)] for zi in range(NZ)])
            cell = np.where(np.isnan(own), sm, np.maximum(sm, np.nan_to_num(own, nan=0)))
        for i, a_ in zip(idx, ph):
            zf = min(max((G[i, 2] - z_lo) / DZ - 0.5, 0), NZ - 1); af = ((a_ + math.pi) / (2 * math.pi)) * NA - 0.5
            z0_, a0_ = int(math.floor(zf)), int(math.floor(af)); fz, fa = zf - z0_, af - a0_
            z1_ = min(z0_ + 1, NZ - 1)
            f = sum(cell[zz, aa % NA] * wz * wa for zz, wz in ((z0_, 1 - fz), (z1_, fz)) for aa, wa in ((a0_, 1 - fa), (a0_ + 1, fa)))
            G[i, :2] = (hp.x, hp.y) + (G[i, :2] - (hp.x, hp.y)) * f
        print(f'flared {fp}: scaled {cell.min():.2f}-{cell.max():.2f} about the vertical line through {bone} '
              f'({NZ} heights x {NA} angles from {z_lo:.2f} m)')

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
# `gaps=<part>:<m>,...` (off by default): a part pulled to its own gap off her, between `gap` and `overgap`, and kept
# outside the cloth under it as the over parts are (the tattered coat's black top over its white coat's front, under
# its corset: at one gap the two fought in specks)
for o, a, b in zip(parts, start[:-1], start[1:]):
    if o.name in GAPS: GAP[a:b] = GAPS[o.name]
raw = np.zeros_like(G); wgt = np.zeros(len(G))
for i, p in enumerate(G):
    if FOL[i]: continue
    q, nrm, _, dist = tree.find_nearest(Vector(p))
    if q is None: continue
    sunk = (Vector(p) - q).dot(nrm) < 0           # inside her, however deep (centring can sink a part past `tight`)
    if (dist > O['tight'] or FREE[i]) and not sunk: continue
    raw[i] = np.array((q + nrm * GAP[i])[:]) - p
    wgt[i] = 1.0 if sunk else 1 - (dist / O['tight']) ** 2   # the tighter, the more it holds its own move
# 3b. `front=<z0>,<z1>` (off by default): a top made on a flatter mannequin (the tattered coat, #50: its chest 10 cm
#     inside her bust) pulled to her nearest skin lands on her ribs round her breasts and leaves them bare. Between
#     those heights, within `frontx` of her middle, cloth facing forward is moved straight forward instead, onto her
#     front's outer hull: her skin seen from in front, falling straight down from the fullest point of her bust and
#     easing back onto her skin by `z0` (a fitted top bridges under the bust instead of clinging to it).
if 'front' in O:
    fz0, fz1 = O['front']; FX = O.get('frontx', 0.16); st = 0.005
    xs = np.arange(-FX, FX + st, st); zs = np.arange(fz0, fz1 + st, st)
    Fy = np.full((len(xs), len(zs)), np.nan); By = Fy.copy()
    for a_, x in enumerate(xs):
        for b_, z in enumerate(zs):
            h = tree.ray_cast(Vector((x, -1.0, z)), Vector((0, 1, 0)), 2.0)
            k = tree.ray_cast(Vector((x, 1.0, z)), Vector((0, -1, 0)), 2.0)
            if h[0] is not None and k[0] is not None: Fy[a_, b_] = h[0].y; By[a_, b_] = k[0].y
    Hy = Fy.copy()
    for a_ in range(len(xs)):
        col = Fy[a_]
        if np.all(np.isnan(col)): continue
        hull = np.fmin.accumulate(np.nan_to_num(col, nan=9)[::-1])[::-1]       # the fullest point at or above each z
        top = int(np.nanargmin(col)); zt = zs[top]
        w = np.clip((zs - fz0) / max(zt - fz0, 1e-3), 0, 1); w = w * w * (3 - 2 * w)
        Hy[a_] = np.where(zs <= zt, col + w * (hull - col), col)
    GN = np.concatenate([np.array([(o.matrix_world.to_3x3() @ v.normal)[:] for v in o.data.vertices]) for o in parts])
    nf = 0
    for i, p in enumerate(G):
        if FOL[i] or FREE[i] or not (fz0 < p[2] < fz1) or abs(p[0]) > FX or GN[i][1] > O.get('frontn', -0.3): continue
        a_ = int(round((p[0] + FX) / st)); b_ = int(round((p[2] - fz0) / st))
        if a_ >= len(xs) or b_ >= len(zs) or np.isnan(Hy[a_, b_]): continue
        ty = Hy[a_, b_] - GAP[i]
        if p[1] <= ty or p[1] > (Fy[a_, b_] + By[a_, b_]) / 2: continue      # (only cloth in front of her middle)
        raw[i] = np.array((0.0, ty - p[1], 0.0)); wgt[i] = 1.0; nf += 1
    print(f'front: {nf} forward-facing vertices between {fz0:.2f} and {fz1:.2f} m moved straight forward onto her front')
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
            out.append(a if ok and not (FREE[i] and wgt[i] == 0) else p)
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
    # (`overorder=1`, off by default: the over parts layered in the order `over` lists them, each kept outside the
    # ones before it as well, every layer under it along the ray counted, not only the first: the long robe's back
    # panel over its skirt over the trousers, #52)
    ORD = O.get('overorder', 0)
    PART = np.zeros(len(G2), int)
    for k_, (a_, b_) in enumerate(zip(start[:-1], start[1:])): PART[a_:b_] = k_
    for r in range(3):
        und = [(o, a) for o, a in zip(parts, start[:-1]) if o.name not in OVER and o.name not in small]
        base = [[a + i for i in f.vertices] for o, a in und for f in o.data.polygons] + [[len(G2) + i for i in f] for f in UF]
        VS = [Vector(p) for p in G2] + UV
        TR = {None: _BVH.FromPolygons(VS, base)} if not ORD else {}
        for o, a in zip(parts, start[:-1]):
            if not ORD or o.name not in OVER or o.name in small: continue
            pre = [(o2, a2) for o2, a2 in zip(parts, start[:-1]) if o2.name in OVER[:OVER.index(o.name)] and o2.name not in small]
            TR[o.name] = _BVH.FromPolygons(VS, base + [[a2 + i for i in f.vertices] for o2, a2 in pre for f in o2.data.polygons])
        mv = np.zeros_like(G2); n = 0
        for i in np.nonzero(OV)[0]:
            q, nrm, _, dist = tree.find_nearest(Vector(G2[i]))
            if q is None or dist > O['tight']: continue
            UT = TR.get(parts[PART[i]].name) if ORD else TR[None]
            if UT is None: continue
            h = (Vector(G2[i]) - q).dot(nrm)
            if not ORD:
                hit = UT.ray_cast(q + nrm * 0.0005, nrm, O['tight'])
                if hit[0] is None: continue
                far = hit[3]
            else:
                far, t = None, 0.0005
                while t < O['tight']:
                    hit = UT.ray_cast(q + nrm * t, nrm, O['tight'] - t)
                    if hit[0] is None or t + hit[3] > h + O['gap']: break
                    far = t + hit[3] - 0.0005; t = t + hit[3] + 0.0005
                if far is None: continue
            need = far + 0.0005 + O['gap'] - h
            if need > 0: mv[i] = np.array(nrm[:]) * need; n += 1
        for _ in range(4):        # spread over the cloth round it, never shrinking a move: no step at its edge
            avg = np.array([mv[nn].mean(0) if OV[i] and nn else mv[i] for i, nn in enumerate(nbr)])
            mv = np.where((np.linalg.norm(avg, axis=1) > np.linalg.norm(mv, axis=1))[:, None], avg, mv)
        G2 = G2 + mv
        print(f'layers round {r + 1}: {n} over-part vertices moved out past the cloth under them')
        if not n: break
# 5c. (`under`) over-part cloth anywhere inside the under garment's cloth, or nearer its outside than `gap`, moved out
#     along that cloth's normal (within `undertight` of it), spread as in 5b
if OV.any() and underp:
    from mathutils.bvhtree import BVHTree as _BVH
    UT2 = _BVH.FromPolygons(UV, UF)
    for r in range(int(O.get('underrounds', 4))):
        mv = np.zeros_like(G2); n = 0
        for i in np.nonzero(OV & ~FOL)[0]:
            q, nrm, _, dist = UT2.find_nearest(Vector(G2[i]), O.get('undertight', 0.15))
            if q is None: continue
            need = O.get('undergap', O['gap']) - (Vector(G2[i]) - q).dot(nrm)
            if need > 0: mv[i] = np.array(nrm[:]) * need; n += 1
        for _ in range(4):
            avg = np.array([mv[nn].mean(0) if OV[i] and nn else mv[i] for i, nn in enumerate(nbr)])
            mv = np.where((np.linalg.norm(avg, axis=1) > np.linalg.norm(mv, axis=1))[:, None], avg, mv)
        G2 = G2 + mv
        print(f'under round {r + 1}: {n} over-part vertices moved out of the garment under them')
        if not n: break
# 5d. `radial=<z>` (with `overorder`, off by default): loose layers hanging off her below that height (the long robe's
#     back panel over its skirt over the loose trousers, too far from her skin for 5b): along the horizontal line out
#     from her hips' vertical line through each over vertex, every layer under it (the under garment, the over parts
#     before it) that the line crosses inside it, or within `gap` outside it, and the vertex moved out past the
#     farthest by `undergap`, spread as in 5b; `radialrounds` rounds (4)
if OV.any() and 'radial' in O:
    from mathutils.bvhtree import BVHTree as _BVH
    hp = arm.matrix_world @ arm.pose.bones['J_Bip_C_Hips'].head; ug = O.get('undergap', O['gap'])
    PART = np.zeros(len(G2), int)
    for k_, (a_, b_) in enumerate(zip(start[:-1], start[1:])): PART[a_:b_] = k_
    for r in range(int(O.get('radialrounds', 4))):
        VS = [Vector(p) for p in G2] + UV; UFo = [[len(G2) + i for i in f] for f in UF]
        TR = {}
        for o, a in zip(parts, start[:-1]):
            if o.name not in OVER or o.name in small: continue
            pre = [(o2, a2) for o2, a2 in zip(parts, start[:-1]) if o2.name in OVER[:OVER.index(o.name)] and o2.name not in small]
            TR[o.name] = _BVH.FromPolygons(VS, UFo + [[a2 + i for i in f.vertices] for o2, a2 in pre for f in o2.data.polygons])
        mv = np.zeros_like(G2); n = 0
        for i in np.nonzero(OV & ~FOL & (G2[:, 2] < O['radial']))[0]:
            UT = TR.get(parts[PART[i]].name)
            if UT is None: continue
            need, dv = 0.0, None
            for sp in [G2[i]] + [(G2[i] * 2 + G2[j]) / 3 for j in nbr[i]]:   # (and a third of the way to each
                c = Vector((hp.x, hp.y, sp[2])); d = Vector(sp) - c; rv = d.length   # neighbour: folds of the cloth under
                if rv < 0.02: continue                                              # it come through between vertices)
                d /= rv; far, t = None, 0.0
                if dv is None: dv = d
                while t < rv + ug:
                    hit = UT.ray_cast(c + d * t, d, rv + ug - t)
                    if hit[0] is None: break
                    far = t + hit[3]; t = far + 0.0005
                if far is not None: need = max(need, far + ug - rv)
            if need > 0 and dv is not None: mv[i] = np.array(dv[:]) * need; n += 1
        if O.get('radialgrid'):
            # (`radialgrid=1`, off by default; the open robe, #16): each part's pushes gathered on a grid round the
            # hips' line (2 cm heights, 48 angles), each cell the most any of its vertices needs, grown a cell and
            # blurred, and every vertex of the part below `radial` pushed straight out by the grid's value where it
            # is: one smooth push for a panel, not a vertex at a time (spread vertex by vertex, the pushes copied
            # every fold of the loose trousers into the skirt over them, and the skirt's into the robe over it)
            NA, DZ = 48, 0.02
            for k_, o in enumerate(parts):
                sel = np.nonzero((PART == k_) & OV & ~FOL & (G2[:, 2] < O['radial']))[0]
                nd = np.linalg.norm(mv[sel], axis=1)
                if not len(sel) or nd.max() <= 0: continue
                rel = G2[sel, :2] - (hp.x, hp.y); th = np.arctan2(rel[:, 1], rel[:, 0])
                zl = G2[sel, 2].min(); NZ = int((G2[sel, 2].max() - zl) / DZ) + 2
                zi = np.clip(((G2[sel, 2] - zl) / DZ).astype(int), 0, NZ - 1); ai = (((th + math.pi) / (2 * math.pi)) * NA).astype(int) % NA
                cell = np.zeros((NZ, NA))
                np.maximum.at(cell, (zi, ai), nd)
                nb_ = lambda c, f: np.array([[f([c[z2, a2 % NA] for z2 in (z - 1, z, z + 1) for a2 in (a - 1, a, a + 1)
                                                 if 0 <= z2 < NZ]) for a in range(NA)] for z in range(NZ)])
                cell = nb_(cell, max)
                for _ in range(3): cell = nb_(cell, np.mean)
                zf = np.clip((G2[sel, 2] - zl) / DZ - 0.5, 0, NZ - 1); af = ((th + math.pi) / (2 * math.pi)) * NA - 0.5
                z0_ = np.floor(zf).astype(int); a0_ = np.floor(af).astype(int); fz = zf - z0_; fa = af - a0_; z1_ = np.minimum(z0_ + 1, NZ - 1)
                val = (cell[z0_, a0_ % NA] * (1 - fz) * (1 - fa) + cell[z0_, (a0_ + 1) % NA] * (1 - fz) * fa
                       + cell[z1_, a0_ % NA] * fz * (1 - fa) + cell[z1_, (a0_ + 1) % NA] * fz * fa)
                rn = np.linalg.norm(rel, axis=1)[:, None]
                mv[sel] = np.concatenate([rel / np.maximum(rn, 1e-6), np.zeros((len(sel), 1))], 1) * val[:, None]
        else:
            for _ in range(4):
                avg = np.array([mv[nn].mean(0) if OV[i] and nn else mv[i] for i, nn in enumerate(nbr)])
                mv = np.where((np.linalg.norm(avg, axis=1) > np.linalg.norm(mv, axis=1))[:, None], avg, mv)
        G2 = G2 + mv
        print(f'radial round {r + 1}: {n} over-part vertices moved out past the layers under them')
        if not n: break
# 5e. `relax=<rounds>` (off by default; the open robe, #16): the pushes above go vertex by vertex, and each is spread
#     only outward (never shrinking a move), so a loose outer layer pushed over many folds under it (his wider chest
#     and shoulders, loose trousers under a skirt under a robe) came out crumpled all over. Here the over parts' moves
#     (from where they were before the fit, so their own folds stay) are smoothed over the cloth, then each vertex
#     pushed back only as far as it needs (off her skin by its gap, outside every layer under it along her normal as
#     in 5b and, below `radial`, along the line out from her hips as in 5d), round after round: the moves settle into
#     a smooth field that clears what is under it, as a relaxation solver's do.
if OV.any() and O.get('relax'):
    from mathutils.bvhtree import BVHTree as _BVH
    hp = arm.matrix_world @ arm.pose.bones['J_Bip_C_Hips'].head; ug = O.get('undergap', O['gap'])
    PART = np.zeros(len(G2), int)
    for k_, (a_, b_) in enumerate(zip(start[:-1], start[1:])): PART[a_:b_] = k_
    RX = OV & ~FOL
    for k_, o in enumerate(parts):
        if o.name in FLARE: RX[PART == k_] = False
    RZ = O.get('radial', -1.0)
    for r in range(int(O['relax'])):
        D2 = G2 - G0
        for _ in range(int(O.get("relaxsmooth", 4))):   # (`relaxsmooth`: smoothing passes a round)
            avg = np.array([D2[nn].mean(0) if RX[i] and nn else D2[i] for i, nn in enumerate(nbr)])
            D2 = np.where(RX[:, None], 0.5 * D2 + 0.5 * avg, D2)
        G2 = G0 + D2
        VS = [Vector(p) for p in G2] + UV; UFo = [[len(G2) + i for i in f] for f in UF]
        und = [[a + i for i in f.vertices] for o, a in zip(parts, start[:-1]) if o.name not in OVER and o.name not in small
               for f in o.data.polygons]
        TR = {}
        for o, a in zip(parts, start[:-1]):
            if o.name not in OVER or o.name in small: continue
            pre = [(o2, a2) for o2, a2 in zip(parts, start[:-1]) if o2.name in OVER[:OVER.index(o.name)] and o2.name not in small]
            TR[o.name] = _BVH.FromPolygons(VS, und + UFo + [[a2 + i for i in f.vertices] for o2, a2 in pre for f in o2.data.polygons])
        n = 0
        for i in np.nonzero(RX)[0]:
            UT = TR.get(parts[PART[i]].name)
            p = Vector(G2[i]); q, nrm, _, dist = tree.find_nearest(p)
            if q is not None and dist < O['tight']:             # off her skin, outside the layers along her normal
                h = (p - q).dot(nrm); far, t = None, 0.0005
                while UT is not None and t < O['tight']:
                    hit = UT.ray_cast(q + nrm * t, nrm, O['tight'] - t)
                    if hit[0] is None or t + hit[3] > h + O['gap']: break
                    far = t + hit[3] - 0.0005; t = t + hit[3] + 0.0005
                need = max(GAP[i] - h, (far + 0.0005 + O['gap'] - h) if far is not None else 0.0)
                if need > 0: p = p + nrm * need; n += 1
            if UT is not None and p.z < RZ:                     # outside the layers along the line out from her hips
                need, dv = 0.0, None                            # (and a third of the way to each neighbour, as 5d)
                for sp in [G2[i]] + [(G2[i] * 2 + G2[j]) / 3 for j in nbr[i]]:
                    c = Vector((hp.x, hp.y, sp[2])); d = Vector(sp) - c; rv = d.length
                    if rv < 0.02: continue
                    d /= rv; far, t = None, 0.0
                    if dv is None: dv = d
                    while t < rv + ug:
                        hit = UT.ray_cast(c + d * t, d, rv + ug - t)
                        if hit[0] is None: break
                        far = t + hit[3]; t = far + 0.0005
                    if far is not None: need = max(need, far + ug - rv)
                if need > 0 and dv is not None: p = p + dv * need; n += 1
            G2[i] = np.array(p[:])
        print(f'relax round {r + 1}: moves smoothed, {n} pushes back out')
# 6. The small parts ride on the nearest cloth of the big ones (its move, from where it was).
if FOL.any() and (~FOL).any():
    from mathutils.kdtree import KDTree
    big = np.nonzero(~FOL)[0]; kd = KDTree(len(big))
    for k, i in enumerate(big): kd.insert(Vector(G0[i]), k)
    kd.balance()
    MV = np.zeros_like(G2)
    for i in np.nonzero(FOL)[0]:
        j = big[kd.find(Vector(G0[i]))[1]]; MV[i] = G2[j] - G0[j]
    for _ in range(int(O['ridesmooth'])):       # smooth moves over a part, so a ring or a tassel keeps its shape
        MV = np.array([MV[n + [i]].mean(0) if FOL[i] and n else MV[i] for i, n in enumerate(nbr)])
    G2[FOL] = G0[FOL] + MV[FOL]
D = G2 - G0
print(f'pulled: {int((wgt > 0).sum())} vertices within {O["tight"] * 100:.0f} cm of her; moves up to '
      f'{np.linalg.norm(D, axis=1).max() * 100:.1f} cm; inside her skin after: {inside(G2, tree)}')
for o, a in zip(parts, start[:-1]):
    for v, p in zip(o.data.vertices, G2[a:]): v.co = Vector(p)
    o.data.update()
# 7. `seams=<A>:<B>,...` (off by default; the sheer hanfu, #44, Tripo's HD mesh in 20 parts): the gaps the fit opened
#    between parts that met (each pulled or pushed on its own: 6-25 mm at the back's seam, the armholes, the neckline
#    and the sash, his skin showing through them) closed by tucking A's open edge under B: every boundary vertex of A
#    within `seamgap` (5 cm) of B moved onto B's nearest point and `seamtuck` (3 mm) on toward his skin, half that move
#    on the ring of vertices inside it
if any(a.startswith('seams=') for a in argv[2:]):
    spec = next(a.split('=', 1)[1] for a in argv[2:] if a.startswith('seams='))
    for pair in spec.split(','):
        an, bn = pair.split(':'); A_, B_ = bpy.data.objects[an], bpy.data.objects[bn]
        tb = BVHTree.FromPolygons([v.co.copy() for v in B_.data.vertices], [p.vertices[:] for p in B_.data.polygons])
        bm = bmesh.new(); bm.from_mesh(A_.data); bm.verts.ensure_lookup_table()
        mv = {}
        for v in bm.verts:
            if not v.is_boundary: continue
            q, _, _, d = tb.find_nearest(v.co)
            if q is None or d > O.get('seamgap', 0.05): continue
            s_ = tree.find_nearest(q)[0]
            t_ = (s_ - q).normalized() * O.get('seamtuck', 0.003) if s_ is not None else Vector()
            mv[v.index] = q + t_ - v.co
        ring = {}
        for i, m in mv.items():
            for e in bm.verts[i].link_edges:
                j = e.other_vert(bm.verts[i]).index
                if j not in mv: ring.setdefault(j, []).append(m)
        for i, m in mv.items(): bm.verts[i].co += m
        for j, ms in ring.items(): bm.verts[j].co += sum(ms, Vector()) / len(ms) * 0.5
        bm.to_mesh(A_.data); bm.free(); A_.data.update()
        print(f'seam {an} under {bn}: {len(mv)} edge vertices moved, up to {max((m.length for m in mv.values()), default=0) * 1000:.0f} mm')
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)
