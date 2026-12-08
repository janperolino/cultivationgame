# Spring chains for a bound garment's loose coat (garment-bind.py's output): the cloth below the hips that hangs off
# her (more than `off` from her skin: coat tails and panels, not the leggings under them) loses its leg weights and
# hangs from her hips on chains of spring bones, so it trails back at a run instead of following her legs (Jan, the
# bodysuit coat: "the coat parts should trail back, not follow the legs").
#   blender -b <garment.blend> -P tools/blender/garment-coat-chains.py -- <out.blend> <Name> [key=value ...]
# Chains: `chains` of `bones`, at the coat's angles round her hips (its cloth's angles, by quantile, so an open-fronted
# coat gets none across the opening), from `top` (m above the hips' joint) to the hem, each joint 1.5 cm inside the
# cloth. Each coat vertex: the two chains either side of it by angle, along the chain by height, blended in over the
# `blend` metres below the top so the waist stays on her. Colliders as garment-springs.py's: the legs' giant spheres.
# Writes arm['springs'] for garment-export.py (added to any spring groups already there). Settings: stiffness, gravity,
# drag, hit (spring group `coat`). `mats=<fragment>,...`: only cloth whose material's name holds one of them (the sleeve
# dress's teal train and streamers on chains, not its white mini skirt, which stays on her hips and thighs). `closed=1`
# (off by default): a coat closed at the front (the long robe's front panel, #52): chains evenly round from the front
# centre, the cloth between the last and the first blended across them. `legscale=<x>` (1): the legs' spheres that much
# bigger (loose trousers under the coat, #52 over #53: their calves came through the robe's back in the wide idle).
import bpy, sys, os, math, json, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, NAME = os.path.abspath(argv[0]), argv[1]
O = dict(off=0.025, chains=10, bones=5, top=0.0, blend=0.08, stiffness=1.0, gravity=0.15, drag=0.4, hit=0.03)
MATS = []
for kv in argv[2:]:
    k, v = kv.split('=', 1)
    if k == 'mats': MATS = v.split(','); continue
    O[k] = float(v)
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']; g = bpy.data.objects[NAME]
for b in arm.pose.bones: b.matrix_basis.identity()
if arm.animation_data: arm.animation_data.action = None
bpy.context.view_layer.update()
W = arm.matrix_world; Wi = W.inverted()
H = lambda n: W @ arm.data.bones[n].head_local
T = lambda n: W @ arm.data.bones[n].tail_local
dg = bpy.context.evaluated_depsgraph_get(); be = body.evaluated_get(dg); bm_ = be.to_mesh()
bvh = BVHTree.FromPolygons([be.matrix_world @ v.co for v in bm_.vertices], [p.vertices[:] for p in bm_.polygons])
be.to_mesh_clear()

hips = H('J_Bip_C_Hips'); axis = np.array([hips.x, hips.y]); z0 = hips.z + O['top']
P = np.array([(g.matrix_world @ v.co)[:] for v in g.data.vertices])
off = np.array([bvh.find_nearest(Vector(p))[3] or 9 for p in P])
coat = (P[:, 2] < z0) & (off > O['off'])
if MATS:
    ok = np.zeros(len(P), bool)
    for f in g.data.polygons:
        m = g.data.materials[f.material_index]
        if m and any(x in m.name for x in MATS): ok[list(f.vertices)] = True
    coat &= ok
# grow the coat a ring or two along the cloth, so the blend into the waist has no step
nbr = [[] for _ in P]
for e in g.data.edges:
    a, b = e.vertices; nbr[a].append(b); nbr[b].append(a)
for _ in range(2):
    coat = coat | np.array([any(coat[j] for j in n) and P[i, 2] < z0 for i, n in enumerate(nbr)])
phi = np.arctan2(P[:, 1] - axis[1], P[:, 0] - axis[0])
rad = np.hypot(P[:, 0] - axis[0], P[:, 1] - axis[1])
cp = phi[coat]
# angles measured from the front (-Y, an open coat's opening): sorted round from her left to her right behind
front = -math.pi / 2
ang = lambda a: (a - front) % (2 * math.pi)
ca = np.sort(ang(cp))
NC, NB = int(O['chains']), int(O['bones'])
angles = [float(np.quantile(ca, (k + 0.5) / NC)) for k in range(NC)]
if O.get('closed'): angles = [2 * math.pi * k / NC for k in range(NC)]     # (`closed=1`: evenly round, one at the front)
hem = float(P[coat, 2].min())
zj = [z0 - (z0 - hem) * k / NB for k in range(NB + 1)]
chains = []
for k, a in enumerate(angles):
    sel = coat & (np.abs(((ang(phi) - a + math.pi) % (2 * math.pi)) - math.pi) < 0.25)
    pts = []
    for z in zj:
        near = sel & (np.abs(P[:, 2] - z) < 0.06)
        r = float(np.median(rad[near])) if near.any() else float(np.median(rad[sel])) if sel.any() else 0.15
        th = a + front
        pts.append(Vector((axis[0] + (r - 0.015) * math.cos(th), axis[1] + (r - 0.015) * math.sin(th), z)))
    chains.append((f'J_Sec_{NAME}_Coat{k + 1:02d}', pts))
print(f'{NAME}: {int(coat.sum())} coat vertices below {z0:.2f} m, {NC} chains of {NB} from {math.degrees(angles[0]):.0f} '
      f'to {math.degrees(angles[-1]):.0f} deg round from the front, hem at {hem:.2f} m')

bpy.context.view_layer.objects.active = arm
for o in bpy.context.selected_objects: o.select_set(False)
arm.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); eb = arm.data.edit_bones
for pre, pts in chains:
    prev = eb['J_Bip_C_Hips']
    for k in range(NB):
        b = eb.new(f'{pre}_{k + 1:02d}'); b.head = Wi @ pts[k]; b.tail = Wi @ pts[k + 1]
        b.parent = prev; b.use_connect = k > 0; b.use_deform = True; prev = b
bpy.ops.object.mode_set(mode='OBJECT')

gn = {x.index: x.name for x in g.vertex_groups}
ws = [{gn[x.group]: x.weight for x in v.groups} for v in g.data.vertices]
for i in np.nonzero(coat)[0]:
    a = ang(phi[i]); z = P[i, 2]
    if O.get('closed') and (a <= angles[0] or a >= angles[-1]):   # (`closed=1`: a panel across the front, the long
        gap_ = angles[0] + 2 * math.pi - angles[-1]                 # robe's, #52: blended across between the last
        f = ((a - angles[-1]) % (2 * math.pi)) / gap_               # chain and the first, not torn down its middle)
        pair = ((NC - 1, 1 - f), (0, f))
    elif a <= angles[0]: pair = ((0, 1.0),)
    elif a >= angles[-1]: pair = ((NC - 1, 1.0),)
    else:
        k = int(np.searchsorted(angles, a)) - 1; f = (a - angles[k]) / (angles[k + 1] - angles[k])
        pair = ((k, 1 - f), (k + 1, f))
    x = (z0 - z) / (z0 - hem) * NB
    c = min(max(x - 0.5, 0), NB - 1); j = int(math.floor(c)); fj = c - j
    acc = {}
    for k, wk in pair:
        for b, wb in ((j, 1 - fj), (min(j + 1, NB - 1), fj)):
            nm = f'{chains[k][0]}_{b + 1:02d}'; acc[nm] = acc.get(nm, 0) + wk * wb
    keep = {n: w for n, w in ws[i].items() if not any(p in n for p in ('Leg', 'Foot', 'Toe'))} or {'J_Bip_C_Hips': 1.0}
    t = sum(keep.values()); f = min(max((z0 - z) / O['blend'], 0), 1); f = f * f * (3 - 2 * f)
    ws[i] = {**{n: w / t * (1 - f) for n, w in keep.items()}, **{n: w * f for n, w in acc.items()}}
for n in {n for w in ws for n in w}:
    if n not in g.vertex_groups: g.vertex_groups.new(name=n)
for vg in g.vertex_groups: vg.remove([i for i in range(len(P))])
for i, w in enumerate(ws):
    t = sum(w.values()) or 1
    for n, x in w.items():
        if x / t > 0.005: g.vertex_groups[n].add([i], x / t, 'REPLACE')


def inside_r(c, cap):
    p = bvh.find_nearest(c)[0]; return min((p - c).length, cap)


cols = []
for n in ('J_Bip_C_Spine',):
    c = H(n).lerp(T(n), 0.5); cols.append((n, c, inside_r(c, 0.10)))
for sx in (0.07, -0.07):
    for dy in (0.0, 0.03):
        c = Vector((hips.x + sx, hips.y + dy, hips.z - 0.07)); cols.append(('J_Bip_C_Hips', c, inside_r(c, 0.10)))
BIG = {'UpperLeg': 0.085, 'LowerLeg': 0.09, 'Foot': 0.09, 'ToeBase': 0.08}
for s in 'LR':
    for n, ts in ((f'J_Bip_{s}_UpperLeg', (0.15, 0.4, 0.65, 0.9)), (f'J_Bip_{s}_LowerLeg', (0.1, 0.35, 0.6, 0.85)),
                  (f'J_Bip_{s}_Foot', (0.0, 0.5)), (f'J_Bip_{s}_ToeBase', (0.3,))):
        for t in ts:
            c = H(n).lerp(T(n), t); cols.append((n, c, next((v for k, v in BIG.items() if k in n), 0.05) * O.get('legscale', 1.0)))
spec = {'springs': [{'comment': f'{NAME} coat', 'roots': [f'{p}_01' for p, _ in chains],
                     **{k: O[k] for k in ('stiffness', 'gravity', 'drag', 'hit')},
                     'colliders': list(range(len(cols)))}],
        'colliders': [{'bone': n, 'center': list(c), 'radius': round(r, 4)} for n, c, r in cols]}
if 'springs' in arm:                    # after the groups already there (a garment's sleeves), their colliders kept
    old = json.loads(arm['springs']); n0 = len(old['colliders'])
    for sp in spec['springs']: sp['colliders'] = [n0 + i for i in sp['colliders']]
    spec = {'springs': [x for x in old['springs'] if x['comment'] != f'{NAME} coat'] + spec['springs'],
            'colliders': old['colliders'] + spec['colliders']}
arm['springs'] = json.dumps(spec)
print(f'springs: {NC * NB} bones, {len(cols)} colliders; stiffness {O["stiffness"]}, gravity {O["gravity"]}, '
      f'drag {O["drag"]}, hit {O["hit"]}')
bpy.ops.wm.save_as_mainfile(filepath=OUT); print('saved', OUT)
