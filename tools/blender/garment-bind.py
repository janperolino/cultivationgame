# R5.12, the garment bind: a garment Jan fitted to the body by hand (a Tripo model, or a scripted draft) made ready
# for the game in one command, so nobody weight-paints or rigs. Chaos Clothing's Blender half: what Unreal does in a
# Cloth Asset's graph (Transfer Skin Weights, a painted max-distance map, a coarse simulation mesh) done here.
#   blender -b <fitted.blend> -P tools/blender/garment-bind.py -- <out.blend> <Name> [settings.json]
#   blender -b art/source/3d/garments/robe2/robe2-fitted.blend -P tools/blender/garment-bind.py -- \
#     art/source/3d/garments/robe2/robe2.blend Robe2
# then, as for every garment:
#   blender -b art/source/3d/garments/robe2/robe2.blend -P tools/blender/garment-export.py -- \
#     art/source/3d/garments/robe2/robe2-export.glb
#   python tools/fig3d-vrm.py art/source/3d/garments/robe2/robe2-export.glb art/source/3d/vroid/female.vrm \
#     public/fig3d/robe2.vrm robe2
#
# The fitted file: the base body's file (`Armature` and `Body`, from base-import.py) with the garment's meshes added
# and fitted over her by hand (Sculpt Mode's Elastic Grab, or Edit Mode), in whatever pose her armature is in when
# it is saved: the T-pose rest, or a pose matching the garment (arms down, from base-clip.py). That pose is the
# fitting pose; everything is worked out in it and the garment brought back to the T-pose rest at the end. Every mesh
# but `Body` is the garment. A mesh's name may say what it is (SleeveL / SleeveR: on that arm; anything else is
# worked out per vertex from the skin nearest it); its parts are joined into one mesh named <Name>.
#
# 1. Push-out: every garment vertex inside her skin or nearer it than MARGIN moves out along the normal of a heavily
#    smoothed copy of the body (so cloth bridges the cleavage and the seat instead of following them in), the move
#    smoothed over the garment's edges so a fold moves as one; three rounds. Reports what is left inside.
# 2. Weights: the body's own at the nearest point of the right skin (the archived white dress's rules, `archive/garment-rig.py`): the trunk's skin for the
#    trunk, the same arm's for a sleeve (its loose flare mostly on the upper arm), and below the hips blended from the
#    trunk into both thighs (the nearer leg more) and a little calf below the knee, except, with `tight`, cloth lying on
#    her legs (leggings), which keeps the skin's own weights; with `cuffs`, fitted sleeves whose cuffs reach past the
#    wrist: there the forearm and some hand, never the fingers, and loose cloth on the bone it hangs beside. Smoothed,
#    4 bones a vertex. `trunk` (a list of part names): parts weighted from the trunk's skin even where they hang
#    nearer a hand (a train beside hung bells).
# 3. The swing map, vertex group and attribute `cloth`: 0 follows the skin, 1 swings freely, Chaos's max-distance map.
#    Pinned (0) where the cloth lies within ANCHOR_GAP of her skin above the hips (shoulders, chest, the waistband,
#    a sleeve's top round the upper arm); freer the farther along the cloth from those spots, free (1) at FREE_AT
#    (smoothstep on the distance walked over the garment's edges; parts not joined to any pinned spot go by the
#    straight-line distance), and freer too the farther it hangs off her skin, free at OFF_FREE_AT (so a bell
#    sleeve's hanging part swings though its top lies along the arm). Jan touches it up in Weight Paint when it looks wrong (Jan's call, 2026-12-06).
#    `trunkmats` (material name fragments, #16): as `trunk`, for faces of those materials in a part with sleeves.
#    `legs` (loose trousers, #53): below the hips the weights of the trunk's and its own leg's skin nearest it, no blend
#    of both thighs. `under` (a list of part names): a garment fitted under this one, left out (#52 over #53).
# 4. The coarse copy for the solver, `<Name>_SIM`: the garment welded and decimated to about SIM_VERTS points, with
#    its own weights and swing map, left unparented (garment-export.py writes it beside the glb as <out>.sim.json,
#    not into the VRM; the game binds the fine mesh to it when it loads, R5.13).
# Content is data: the numbers below are defaults; a settings JSON beside the garment overrides any of them, and its
# `maxDistanceCm` (how far a fully free point may swing from where the skin carries it) goes into the export.
import bpy, bmesh, sys, json, heapq, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import intersect_point_line
from mathutils.interpolate import poly_3d_calc

argv = sys.argv[sys.argv.index('--') + 1:]
out, NAME = argv[0], argv[1]
S = dict(margin=0.006, anchorGap=0.025, freeAt=0.25, offFreeAt=0.12, simVerts=400, maxDistanceCm=20.0, tight=0.0, cuffs=0, trunk=[], legs=0, under=[])
if len(argv) > 2:
    S.update(json.load(open(argv[2])))
MARGIN, ANCHOR_GAP, FREE_AT = S['margin'], S['anchorGap'], S['freeAt']

arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
if arm.animation_data:   # the pose as saved is the fitting pose; an action would replay over it
    arm.animation_data.action = None
parts = [o for o in bpy.data.objects if o.type == 'MESH' and o is not body]
for o in [o for o in parts if o.name in S['under']]:   # (`under`: a garment fitted under it, #53 under #52: not this one)
    bpy.data.objects.remove(o)
parts = [o for o in bpy.data.objects if o.type == 'MESH' and o is not body]
if not parts:
    sys.exit('garment-bind: no garment meshes besides Body')
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()


def side_of(name):
    # (`trunk`: parts that are never on an arm, however near a hand they hang: the sleeve dress's train and streamers)
    if name in S['trunk']: return 'T'
    return name[-1] if name.startswith('Sleeve') and name[-1] in 'LR' else None


# --- the garment as one mesh in world space, each vertex remembering its part's sleeve side
for o in parts:   # bake modifiers (a hand fit may sit in a modifier) and the object's transform
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    me.transform(o.matrix_world)
    at = me.attributes.new('_side', 'INT', 'POINT')   # survives the join, unlike the parts' names
    at.data.foreach_set('value', [' LRT'.index(side_of(o.name) or ' ')] * len(me.vertices))
    o.modifiers.clear(); o.data = me; o.matrix_world.identity(); o.parent = None
objs = parts
with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs,
                               selected_editable_objects=objs):
    bpy.ops.object.join()
g = objs[0]; g.name = NAME; g.data.name = NAME
g.vertex_groups.clear()
me = g.data
N = len(me.vertices)
_sv = [0] * N; me.attributes['_side'].data.foreach_get('value', _sv)
hint = [' LRT'[k].strip() for k in _sv]
me.attributes.remove(me.attributes['_side'])
# (`trunkmats`, a list of material name fragments, off by default; the open robe, #16: its long panels and body are
# one mesh with its sleeves, and the panels hang beside his hands, whose skin is nearest them there: vertices whose
# faces are all of those materials are weighted from the trunk's skin, as `trunk` parts are)
if S.get('trunkmats'):
    tm = [bool(m) and any(f in m.name for f in S['trunkmats']) for m in me.materials]
    allt = [True] * N
    for p in me.polygons:
        if not tm[p.material_index]:
            for v in p.vertices: allt[v] = False
    used = {v for p in me.polygons for v in p.vertices}
    for i in range(N):
        if allt[i] and i in used and not hint[i]: hint[i] = 'T'
    print(f'trunkmats: {sum(h == "T" for h in hint)} vertices on the trunk by material')
nb = [[] for _ in range(N)]
for e in me.edges:
    a, b = e.vertices; nb[a].append(b); nb[b].append(a)
print(f'{NAME}: {N} vertices from {len(parts)} part(s)')

# --- the body in the fitting pose, its weights and a smoothed copy for push-out normals
bme = body.evaluated_get(dg).to_mesh()
BV = [body.matrix_world @ v.co for v in bme.vertices]
BT = [tuple(p.vertices) for p in bme.polygons]
BTREE = BVHTree.FromPolygons(BV, BT)
sm = body.copy(); sm.data = body.data.copy(); bpy.context.collection.objects.link(sm)
mod = sm.modifiers.new('smooth', 'SMOOTH'); mod.factor = 1.0; mod.iterations = 60
bpy.context.view_layer.update()
sme = sm.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
SV = [sm.matrix_world @ v.co for v in sme.vertices]
SN = [(sm.matrix_world.to_3x3() @ v.normal).normalized() for v in sme.vertices]
gnames = {gr.index: gr.name for gr in body.vertex_groups}
deform = {b.name for b in arm.data.bones if b.use_deform}
W = [{gnames[x.group]: x.weight for x in v.groups if gnames[x.group] in deform and x.weight > 0}
     for v in body.data.vertices]
dom = [max(w, key=w.get) if w else '' for w in W]
ARMB = ('UpperArm', 'LowerArm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')
arm_side = lambda n: n[6] if n.startswith('J_Bip_') and any(k in n for k in ARMB) else None
pb = arm.pose.bones
H = lambda n: arm.matrix_world @ pb[n].head
hipz = H('J_Bip_C_Hips').z
kneez = (H('J_Bip_L_LowerLeg').z + H('J_Bip_R_LowerLeg').z) / 2


def depth(c):
    """Signed distance from the skin (negative inside), the nearest skin point and its face."""
    p, n, fi, d = BTREE.find_nearest(c)
    return (d if (c - p).dot(n) >= 0 else -d), p, fi


def smooth_normal(p, fi):
    vs = BT[fi]
    acc = Vector()
    for i, w in zip(vs, poly_3d_calc([BV[i] for i in vs], p)):
        acc += SN[i] * w
    return acc.normalized()


def smooth_field(vals, rounds, keep=0.5):
    for _ in range(rounds):
        new = []
        for i, v in enumerate(vals):
            if not nb[i]: new.append(v); continue
            new.append(v * keep + sum(vals[j] for j in nb[i]) * (1 - keep) / len(nb[i]))
        vals = new
    return vals


# --- 1. push-out
def inside_count():
    return sum(depth(v.co)[0] < 0 for v in me.vertices)


before = inside_count()
for rnd in range(3):
    moves = []
    for v in me.vertices:
        d, p, fi = depth(v.co)
        moves.append(smooth_normal(p, fi) * (MARGIN - d) if d < MARGIN else Vector())
    # spread each move to its neighbours, never shrinking a vertex's own
    xs = smooth_field([m.x for m in moves], 2); ys = smooth_field([m.y for m in moves], 2)
    zs = smooth_field([m.z for m in moves], 2)
    for v, m, x, y, z in zip(me.vertices, moves, xs, ys, zs):
        s = Vector((x, y, z))
        v.co += m if m.length > s.length else s
after = inside_count()
print(f'push-out: {before} vertices inside her skin before, {after} after ({MARGIN * 1000:.0f} mm margin)')


# --- 2. weights
def skin(keep):
    tris = []
    for p in bme.polygons:
        vs = list(p.vertices)
        if sum(keep(dom[i]) for i in vs) * 2 > len(vs):
            tris += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
    return BVHTree.FromPolygons(BV, tris), tris


TRUNK = skin(lambda n: arm_side(n) is None)
ARMS = {s: skin(lambda n, s=s: arm_side(n) == s or n == f'J_Bip_{s}_Shoulder') for s in 'LR'}
# (`legs`: loose trousers, #53. Below the hips each vertex takes the weights of the skin nearest it of the trunk and of
# its own leg only (the side of her middle it is on), not the skirt's blend of both thighs: each trouser leg swings
# with its own leg and the cloth between them stretches, as trousers do)
LEGSKIN = {s: skin(lambda n, o='R' if s == 'L' else 'L': arm_side(n) is None and not n.startswith(f'J_Bip_{o}_'))
           for s in 'LR'} if S['legs'] else {}


def carried(tree_tris, c):
    tree, tris = tree_tris
    p, _, fi, d = tree.find_nearest(c)
    acc = {}
    for i, b in zip(tris[fi], poly_3d_calc([BV[i] for i in tris[fi]], p)):
        for k, w in W[i].items(): acc[k] = acc.get(k, 0) + w * b
    return acc, d


def seg_d(c, a, b):
    t = min(max(intersect_point_line(c, a, b)[1], 0), 1); return (c - a.lerp(b, t)).length


def leg_d(s, c):
    a, b = H(f'J_Bip_{s}_UpperLeg'), H(f'J_Bip_{s}_Foot')
    t = min(max(intersect_point_line(c, a, b)[1], 0), 1); return max((c - a.lerp(b, t)).to_2d().length, 1e-4)


def arm_r(s, c):
    a, b, h = H(f'J_Bip_{s}_UpperArm'), H(f'J_Bip_{s}_LowerArm'), H(f'J_Bip_{s}_Hand')
    return min(seg_d(c, a, b), seg_d(c, b, h))


# which arm (if any) each vertex hangs from: its part's name, else the nearer of the trunk's and each arm's skin,
# settled by a vote of its neighbours so a sleeve doesn't flicker where it brushes the hip
lab = []
for i, v in enumerate(me.vertices):
    if hint[i]: lab.append(hint[i].replace('T', '')); continue
    c = v.co
    dt = TRUNK[0].find_nearest(c)[3]
    best = min(((ARMS[s][0].find_nearest(c)[3], s) for s in 'LR'), key=lambda t: t[0])
    lab.append(best[1] if best[0] < dt * 0.8 else '')
for _ in range(4):
    new = []
    for i, l in enumerate(lab):
        if hint[i] or not nb[i]: new.append(l); continue
        votes = {}
        for j in nb[i] + [i]: votes[lab[j]] = votes.get(lab[j], 0) + 1
        new.append(max(votes, key=votes.get))
    lab = new


def weigh(c, s):
    if s and S['cuffs']:
        # (`cuffs`: fitted sleeves with cuffs past the wrist, the bodysuit coat's pointed ones. Past the wrist: the
        # forearm, the hand taking up to 60% over the first 6 cm, never the fingers; before it: the skin's own, the
        # fingers' share on the hand, and loose cloth on the bone of the arm it hangs beside, not the upper arm)
        lo, hd = H(f'J_Bip_{s}_LowerArm'), H(f'J_Bip_{s}_Hand')
        past = (c - hd).dot((hd - lo).normalized())
        if past > 0:
            k = min(max(past / 0.06, 0), 1); k = 0.6 * k * k * (3 - 2 * k)
            return {f'J_Bip_{s}_LowerArm': 1 - k, f'J_Bip_{s}_Hand': k}
        w, _ = carried(ARMS[s], c); out = {}
        for n, x in w.items():
            n = f'J_Bip_{s}_Hand' if any(f in n for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Little')) else n
            out[n] = out.get(n, 0) + x
        f = min(max((arm_r(s, c) - 0.055) / 0.05, 0), 1); f = f * f * (3 - 2 * f)
        if f > 0:
            up, lo2 = H(f'J_Bip_{s}_UpperArm'), lo
            bone = 'LowerArm' if seg_d(c, lo2, hd) < seg_d(c, up, lo2) else 'UpperArm'
            out = {k: x * (1 - f) for k, x in out.items()}
            out[f'J_Bip_{s}_{bone}'] = out.get(f'J_Bip_{s}_{bone}', 0) + f
        return out
    if s:
        w, _ = carried(ARMS[s], c)
        f = min(max((arm_r(s, c) - 0.055) / 0.05, 0), 1); f = f * f * (3 - 2 * f)
        if f > 0:
            w = {k: x * (1 - f) for k, x in w.items()}
            for k, x in ((f'J_Bip_{s}_UpperArm', 0.85), (f'J_Bip_{s}_LowerArm', 0.15)): w[k] = w.get(k, 0) + f * x
        return w
    if S['legs'] and c.z < hipz + 0.02:
        return carried(LEGSKIN['L' if c.x > H('J_Bip_C_Hips').x else 'R'], c)[0]
    w, d = carried(TRUNK, c)
    # (`tight`: cloth below the hips lying within it of her skin keeps the skin's own weights, so a legging follows its
    # own leg; the skirt's blend below takes over by twice it. 0, the default: every garment below the hips a skirt)
    keep = 0.0 if not S['tight'] else min(max((2 * S['tight'] - d) / S['tight'], 0), 1)
    if c.z < hipz + 0.02 and keep < 1:
        own = dict(w)
        u = min(max((hipz + 0.02 - c.z) / (hipz + 0.02 - kneez), 0), 1); a = min(1.0, 1.6 * u)
        dL, dR = leg_d('L', c), leg_d('R', c); sL = dR ** 4 / (dL ** 4 + dR ** 4)
        tr = {k: x for k, x in w.items() if not any(p in k for p in ('Leg', 'Foot', 'Toe'))}
        t = sum(tr.values())
        tr = {k: x / t for k, x in tr.items()} if t else {'J_Bip_C_Hips': 1}
        w = {k: x * (1 - a) for k, x in tr.items()}
        lb = 0.0
        if c.z < kneez + 0.05:
            behind = c.y > H('J_Bip_L_LowerLeg').y  # the body faces -Y
            lb = min((kneez + 0.05 - c.z) / (kneez - 0.08), 1) * (0.65 if behind else 0.3)
        for s2, f in (('L', sL), ('R', 1 - sL)):
            w[f'J_Bip_{s2}_UpperLeg'] = w.get(f'J_Bip_{s2}_UpperLeg', 0) + a * f * (1 - lb)
            if lb: w[f'J_Bip_{s2}_LowerLeg'] = w.get(f'J_Bip_{s2}_LowerLeg', 0) + a * f * lb
        if keep:
            w = {k: x * (1 - keep) for k, x in w.items()}
            for k, x in own.items(): w[k] = w.get(k, 0) + x * keep
    return w


def finish(ws, nbrs):
    for _ in range(3):
        new = []
        for i, w in enumerate(ws):
            if not nbrs[i]: new.append(w); continue
            acc = {k: x * 0.5 for k, x in w.items()}; f = 0.5 / len(nbrs[i])
            for j in nbrs[i]:
                for k, x in ws[j].items(): acc[k] = acc.get(k, 0) + x * f
            new.append(acc)
        ws = new
    for i, w in enumerate(ws):
        top = sorted(w.items(), key=lambda kv: -kv[1])[:4]; t = sum(x for _, x in top) or 1
        ws[i] = {k: x / t for k, x in top if x / t > 0.01}
    return ws


weights = finish([weigh(v.co, lab[i]) for i, v in enumerate(me.vertices)], nb)
print(f'weights: {sum(1 for l in lab if l == "L")} on the left arm, {sum(1 for l in lab if l == "R")} on the right, '
      f'{sum(1 for l in lab if not l)} on the trunk and legs')

# --- 3. the swing map
anchor = [depth(v.co)[0] < ANCHOR_GAP and v.co.z > hipz - 0.03 for v in me.vertices]
dist = [math.inf] * N
heap = [(0.0, i) for i in range(N) if anchor[i]]
for _, i in heap: dist[i] = 0.0
heapq.heapify(heap)
while heap:
    d, i = heapq.heappop(heap)
    if d > dist[i]: continue
    for j in nb[i]:
        nd = d + (me.vertices[i].co - me.vertices[j].co).length
        if nd < dist[j]: dist[j] = nd; heapq.heappush(heap, (nd, j))
apts = [me.vertices[i].co.copy() for i in range(N) if anchor[i]]
if apts:
    from mathutils.kdtree import KDTree
    kd = KDTree(len(apts))
    for k, p in enumerate(apts): kd.insert(p, k)
    kd.balance()
    for i in range(N):
        if dist[i] == math.inf: dist[i] = kd.find(me.vertices[i].co)[2]
else:
    print('swing map: nothing touches her skin above the hips; everything left free')
    dist = [FREE_AT] * N


def ss(x):
    x = min(max(x, 0.0), 1.0); return x * x * (3 - 2 * x)


# and freer the farther it hangs off her skin (a bell sleeve's hanging part, whose top lies on the arm, swings)
off = [max(depth(v.co)[0] - ANCHOR_GAP, 0.0) for v in me.vertices]
cloth = [max(ss(d / FREE_AT), ss(o / S['offFreeAt'])) for d, o in zip(dist, off)]
print(f'swing map: {sum(anchor)} pinned, {sum(c > 0.99 for c in cloth)} free, '
      f'mean {sum(cloth) / N:.2f} (free at {FREE_AT * 100:.0f} cm along the cloth)')


# --- 4. the coarse copy for the solver, built in the fitting pose
sim = g.copy(); sim.data = g.data.copy(); sim.name = sim.data.name = f'{NAME}_SIM'
bpy.context.collection.objects.link(sim)
bm = bmesh.new(); bm.from_mesh(sim.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
bm.to_mesh(sim.data); bm.free()
if len(sim.data.vertices) > S['simVerts']:
    dec = sim.modifiers.new('dec', 'DECIMATE'); dec.ratio = S['simVerts'] / len(sim.data.vertices)
    bpy.context.view_layer.update()
    m2 = bpy.data.meshes.new_from_object(sim.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    sim.modifiers.clear(); sim.data = m2; m2.name = sim.name
bm = bmesh.new(); bm.from_mesh(sim.data); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(sim.data); bm.free()
smv = sim.data.vertices
gt = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
gfaces = [tuple(p.vertices) for p in me.polygons]
snb = [[] for _ in smv]
for e in sim.data.edges:
    a, b = e.vertices; snb[a].append(b); snb[b].append(a)
sw, sc = [], []
for v in smv:   # weights and swing from the fine garment's nearest point, so both meshes move alike
    p, _, fi, _ = gt.find_nearest(v.co)
    vs = gfaces[fi]; acc = {}; cv = 0.0
    for i, b in zip(vs, poly_3d_calc([me.vertices[i].co for i in vs], p)):
        cv += cloth[i] * b
        for k, x in weights[i].items(): acc[k] = acc.get(k, 0) + x * b
    sw.append(acc); sc.append(cv)
sw = finish(sw, [[] for _ in smv])   # renormalised only: the fine weights are already smooth
print(f'solver copy: {len(smv)} points, {len(sim.data.polygons)} triangles')

# --- back to the rest: the inverse of each vertex's blend of skinning matrices in the fitting pose
M = {b.name: np.array(arm.matrix_world @ pb[b.name].matrix @ b.matrix_local.inverted()
                      @ arm.matrix_world.inverted()) for b in arm.data.bones}


def unpose(o, ws):
    for v, w in zip(o.data.vertices, ws):
        blend = sum(M[k] * x for k, x in w.items())
        v.co = Vector((np.linalg.inv(blend) @ np.array([*v.co, 1.0]))[:3])
    o.vertex_groups.clear()
    for k in sorted({k for w in ws for k in w}): o.vertex_groups.new(name=k)
    for i, w in enumerate(ws):
        for k, x in w.items(): o.vertex_groups[k].add([i], x, 'REPLACE')


def put_cloth(o, vals):
    vg = o.vertex_groups.new(name='cloth')
    for i, x in enumerate(vals): vg.add([i], float(x), 'REPLACE')
    at = o.data.attributes.new('_CLOTH', 'FLOAT', 'POINT')   # glTF's custom attribute, read by the game
    at.data.foreach_set('value', [float(x) for x in vals])


unpose(g, weights); put_cloth(g, cloth)
unpose(sim, sw); put_cloth(sim, sc)
for o in (g,):
    o.parent = arm; o.matrix_parent_inverse = arm.matrix_world.inverted()
    o.modifiers.new('Armature', 'ARMATURE').object = arm
sim.modifiers.new('Armature', 'ARMATURE').object = arm   # to look at it posed; unparented, so not exported
sim.hide_render = True; sim.display_type = 'WIRE'
# the wardrobe picks a piece by its materials' names, <Name>_<Part>_CLOTH; Tripo's materials keep their pictures
if not me.materials:
    me.materials.append(bpy.data.materials.new('Main'))
for k, m in enumerate(me.materials):
    if m is None:
        m = me.materials[k] = bpy.data.materials.new(f'Part{k}')
    if not m.name.endswith('_CLOTH'):
        m.name = f'{NAME}_{"".join(ch for ch in m.name if ch.isalnum()) or f"Part{k}"}_CLOTH'
arm['cloth'] = json.dumps({'sim': sim.name, 'maxDistanceCm': S['maxDistanceCm'], 'freeAt': FREE_AT,
                           'anchorGap': ANCHOR_GAP})
bpy.data.objects.remove(sm)
if arm.animation_data: arm.animation_data.action = None
for p in pb: p.matrix_basis.identity()
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=out)
print('saved', out)
