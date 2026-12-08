# Spring chains for a bound garment's hanging sleeves (bells hung by garment-sleeve-hang.py, then garment-bind.py):
# the cloth that hung more than `near` off the arm's line loses its arm weights to chains of spring bones hung from the
# arm, so it swings, hangs down whatever the arm does, and trails back in the running wind (layer.ts COAT_WIND), with
# no slit in the sleeve.
#   blender -b <garment.blend> -P tools/blender/garment-sleeve-chains.py -- <out.blend> <Name> [key=value ...]
# It reads where each vertex hung from (the point attributes `_hang_t`, metres along the arm from the shoulder joint,
# and `_hang_r`, metres off the arm's line, written by garment-sleeve-hang.py) and removes them when done, so they
# don't go into the glb. Each sleeve: `chains` chains at the bell's own spread along the arm (by quantile), each from
# the point of the arm's line it hangs from out through the middle of its cloth in `bones` bones to the rim, every
# chain parented to the upper arm, even past the elbow (the pink robe's way: the
# bell keeps hanging when the forearm lifts, rather than being thrown up over it at a jog; `upper=0` hangs the ones
# past the elbow from the forearm). Each bell vertex: the two chains either side of it along the
# arm, along the chain by how far off the arm it hung, blended in from `near` over `blend` metres so the sleeve's top
# stays on the arm. Colliders: her hips, spine and chest, her thighs and calves and her arms at their own size (the
# bells hang beside her, not round her legs). Added to the armature's `springs` (group `<Name> sleeves`) for
# garment-export.py. Settings: stiffness, gravity, drag, hit.
import bpy, sys, os, math, json, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, NAME = os.path.abspath(argv[0]), argv[1]
O = dict(near=0.06, blend=0.06, chains=4, bones=4, stiffness=0.5, gravity=0.4, drag=0.5, hit=0.03, upper=1)
for kv in argv[2:]:
    k, v = kv.split('=', 1); O[k] = v if k == 'measure' else float(v)   # (`along` below)
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']; g = bpy.data.objects[NAME]
for b in arm.pose.bones: b.matrix_basis.identity()
if arm.animation_data: arm.animation_data.action = None
bpy.context.view_layer.update()
W = arm.matrix_world; Wi = W.inverted()
H = lambda n: W @ arm.data.bones[n].head_local
T = lambda n: W @ arm.data.bones[n].tail_local
me = g.data
P = np.array([(g.matrix_world @ v.co)[:] for v in me.vertices])
ht, hr = np.zeros(len(P)), np.zeros(len(P))
# `measure=<fragment>,...` (off by default; the sheer hanfu, #44, whose wide sleeves Tripo modelled with the arms down,
# so garment-sleeve-hang.py never ran and wrote no `_hang_t`/`_hang_r`): measured here instead, at rest, for the
# vertices of faces whose material's name holds a fragment (the sleeves; every other vertex 0, off the bells): metres
# along her arm's line from the upper arm's joint, and off it. The bind brought the sleeves back to rest with her arm,
# so they hang off the arm's line as they hung off the lowered arm.
if 'measure' in O:
    sl = np.zeros(len(P), bool)
    for f in me.polygons:
        m = me.materials[f.material_index]
        if m and any(x in m.name for x in O['measure'].split(',')): sl[list(f.vertices)] = True
    for s, sg in (('L', 1), ('R', -1)):
        a0 = np.array(H(f'J_Bip_{s}_UpperArm')[:]); ad = np.array((H(f'J_Bip_{s}_Hand') - H(f'J_Bip_{s}_UpperArm')).normalized()[:])
        mine = sl & (sg * P[:, 0] > 0)
        t = (P[mine] - a0) @ ad
        ht[mine] = t; hr[mine] = np.linalg.norm(P[mine] - a0 - np.outer(t, ad), axis=1)
else:
    me.attributes['_hang_t'].data.foreach_get('value', ht); me.attributes['_hang_r'].data.foreach_get('value', hr)
NC, NB = int(O['chains']), int(O['bones'])
gn = {x.index: x.name for x in g.vertex_groups}
ws = [{gn[x.group]: x.weight for x in v.groups if gn[x.group] != 'cloth'} for v in me.vertices]
chains = []
# `along=<t0>` (off by default; the sheer hanfu, #44, with `measure`): a hanfu sleeve modelled with the arms down is a
# wide tube round the whole arm whose bag hangs on past the hand (at rest, 40 cm beyond it along the arm's line, only
# 5-20 cm off it), not a bell hanging off the arm's side, so `near` took the tube round his upper arm onto the chains
# and it flapped off his shoulder. Here only the cloth past t0 m along the arm (the forearm's end) goes on chains:
# `chains` evenly round the arm (the first under it), each from the cloth at t0 along the sleeve to its end in `bones`
# bones; each vertex on the two chains either side of it round the arm, along by how far past t0, blended in over
# `blend` past t0.
for s, sg in ((('L', 1), ('R', -1)) if 'along' in O else ()):
    t0 = O['along']; side = (hr > 0) & (sg * P[:, 0] > 0) & (ht > t0)
    if not side.any(): continue
    a0 = H(f'J_Bip_{s}_UpperArm'); ad = (H(f'J_Bip_{s}_Hand') - a0).normalized()
    dn = Vector((0, 0, -1)); u = (dn - ad * dn.dot(ad)).normalized(); w_ = ad.cross(u)
    Q = P - np.array(a0[:]); phi = np.arctan2(Q @ np.array(w_[:]), Q @ np.array(u[:]))
    tmax = float(np.quantile(ht[side], 0.97)); tl = [t0 + (tmax - t0) * j / NB for j in range(NB + 1)]
    phs = [((2 * math.pi * k / NC) + math.pi) % (2 * math.pi) - math.pi for k in range(NC)]
    dph = lambda a, b: (a - b + math.pi) % (2 * math.pi) - math.pi
    mine = []
    for k, ph in enumerate(phs):
        col = side & (np.abs(dph(phi, ph)) < 1.2 * math.pi / NC)
        if not col.any(): col = side
        pts = []
        for tj in tl:
            nr = col & (np.abs(ht - tj) < 0.6 * (tmax - t0) / NB)
            if not nr.any(): nr = col & (np.abs(ht - tj) == np.abs(ht[col] - tj).min())
            pts.append(Vector(np.median(P[nr], 0)))
        par = f'J_Bip_{s}_UpperArm' if O['upper'] else f'J_Bip_{s}_LowerArm'
        nm = f'J_Sec_{NAME}_Sleeve{s}{k + 1}'
        mine.append((nm, par, pts, t0, tl)); chains.append(mine[-1])
    for i in np.nonzero(side)[0]:
        x = (dph(phi[i], phs[0]) % (2 * math.pi)) / (2 * math.pi / NC); k = int(math.floor(x)) % NC; f = x - math.floor(x)
        acc = {}
        for kk, wk in ((k, 1 - f), ((k + 1) % NC, f)):
            c = min(max(float(np.interp(ht[i], tl, range(NB + 1))) - 0.5, 0), NB - 1); j = int(math.floor(c)); fj = c - j
            for b, wb in ((j, 1 - fj), (min(j + 1, NB - 1), fj)):
                n = f'{mine[kk][0]}_{b + 1:02d}'; acc[n] = acc.get(n, 0) + wk * wb
        fb = min(max((ht[i] - t0) / O['blend'], 0), 1); fb = fb * fb * (3 - 2 * fb)
        tw = sum(ws[i].values()) or 1
        ws[i] = {**{n: x_ / tw * (1 - fb) for n, x_ in ws[i].items()}, **{n: x_ * fb for n, x_ in acc.items()}}
    print(f'{s} sleeve: {int(side.sum())} vertices past {t0:.2f} m along the arm (to {tmax:.2f}) on {NC} chains of {NB} round it')
for s, sg in ((('L', 1), ('R', -1)) if 'along' not in O else ()):
    bell = (hr > O['near']) & (sg * P[:, 0] > 0)
    if not bell.any(): continue
    a0 = H(f'J_Bip_{s}_UpperArm'); ad = (H(f'J_Bip_{s}_Hand') - a0).normalized()
    up_len = (H(f'J_Bip_{s}_LowerArm') - a0).length
    ts = [float(np.quantile(ht[bell], (k + 0.5) / NC)) for k in range(NC)]
    gapt = (ts[-1] - ts[0]) / max(NC - 1, 1)
    mine = []
    for k, t in enumerate(ts):
        col = bell & (np.abs(ht - t) < max(0.03, 0.6 * gapt))
        r_hi = float(np.quantile(hr[col], 0.95)); lv = [O['near'] + (r_hi - O['near']) * j / NB for j in range(1, NB + 1)]
        root = a0 + ad * t
        pts = [root]
        for r in lv:
            near_ = col & (np.abs(hr - r) < 0.6 * (r_hi - O['near']) / NB)
            if not near_.any(): near_ = col & (np.abs(hr - r) == np.abs(hr[col] - r).min())
            pts.append(Vector(np.median(P[near_], 0)))
        par = f'J_Bip_{s}_UpperArm' if t < up_len or O['upper'] else f'J_Bip_{s}_LowerArm'
        nm = f'J_Sec_{NAME}_Sleeve{s}{k + 1}'
        mine.append((nm, par, pts, t, [0.0] + lv)); chains.append(mine[-1])
    for i in np.nonzero(bell)[0]:          # onto the chains: between two by where along the arm, along by how far off
        t, r = ht[i], hr[i]
        if t <= ts[0]: pair = ((0, 1.0),)
        elif t >= ts[-1]: pair = ((NC - 1, 1.0),)
        else:
            k = int(np.searchsorted(ts, t)) - 1; f = (t - ts[k]) / (ts[k + 1] - ts[k]); pair = ((k, 1 - f), (k + 1, f))
        acc = {}
        for k, wk in pair:
            x = float(np.interp(r, mine[k][4], range(NB + 1)))
            c = min(max(x - 0.5, 0), NB - 1); j = int(math.floor(c)); fj = c - j
            for b, wb in ((j, 1 - fj), (min(j + 1, NB - 1), fj)):
                n = f'{mine[k][0]}_{b + 1:02d}'; acc[n] = acc.get(n, 0) + wk * wb
        f = min(max((r - O['near']) / O['blend'], 0), 1); f = f * f * (3 - 2 * f)
        tw = sum(ws[i].values()) or 1
        ws[i] = {**{n: w / tw * (1 - f) for n, w in ws[i].items()}, **{n: w * f for n, w in acc.items()}}
    print(f'{s} bell: {int(bell.sum())} vertices, {NC} chains of {NB} at {", ".join(f"{t:.2f}" for t in ts)} m along '
          f'the arm')

bpy.context.view_layer.objects.active = arm
for o in bpy.context.selected_objects: o.select_set(False)
arm.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); eb = arm.data.edit_bones
for pre, par, pts, _, _ in chains:
    prev = eb[par]
    for k in range(NB):
        b = eb.new(f'{pre}_{k + 1:02d}'); b.head = Wi @ pts[k]; b.tail = Wi @ pts[k + 1]
        b.parent = prev; b.use_connect = k > 0; b.use_deform = True; prev = b
bpy.ops.object.mode_set(mode='OBJECT')

cl = g.vertex_groups.get('cloth')            # the swing map stays as it was
for n in {n for w in ws for n in w}:
    if n not in g.vertex_groups: g.vertex_groups.new(name=n)
for vg in g.vertex_groups:
    if vg != cl: vg.remove(list(range(len(P))))
for i, w in enumerate(ws):
    t = sum(w.values()) or 1
    for n, x in w.items():
        if x / t > 0.005: g.vertex_groups[n].add([i], x / t, 'REPLACE')
for k in ('_hang_t', '_hang_r'):
    for o in bpy.data.objects:
        if o.type == 'MESH' and k in o.data.attributes: o.data.attributes.remove(o.data.attributes[k])

dg = bpy.context.evaluated_depsgraph_get(); be = body.evaluated_get(dg); bm_ = be.to_mesh()
bvh = BVHTree.FromPolygons([be.matrix_world @ v.co for v in bm_.vertices], [p.vertices[:] for p in bm_.polygons])
be.to_mesh_clear()
inside_r = lambda c, cap: min((bvh.find_nearest(c)[0] - c).length, cap)
cols = []
for n in ('J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest'):
    c = H(n).lerp(T(n), 0.5); cols.append((n, c, inside_r(c, 0.10)))
hp = H('J_Bip_C_Hips')
for sx in (0.07, -0.07):
    for dy in (0.0, 0.03):
        c = Vector((hp.x + sx, hp.y + dy, hp.z - 0.07)); cols.append(('J_Bip_C_Hips', c, inside_r(c, 0.10)))
for s in 'LR':
    for n, ts_ in ((f'J_Bip_{s}_UpperLeg', (0.15, 0.4, 0.65, 0.9)), (f'J_Bip_{s}_LowerLeg', (0.1, 0.35, 0.6, 0.85)),
                   (f'J_Bip_{s}_UpperArm', (0.5,)), (f'J_Bip_{s}_LowerArm', (0.5,))):
        for t in ts_:
            c = H(n).lerp(T(n), t); cols.append((n, c, inside_r(c, 0.09)))
    c = H(f'J_Bip_{s}_Hand').lerp(H(f'J_Bip_{s}_Middle1'), 0.5); cols.append((f'J_Bip_{s}_Hand', c, inside_r(c, 0.04)))
cols = [(n, c, round(max(r, 0.02), 4)) for n, c, r in cols]
old = json.loads(arm['springs']) if 'springs' in arm else {'springs': [], 'colliders': []}
n0 = len(old['colliders'])
group = {'comment': f'{NAME} sleeves', 'roots': [f'{c[0]}_01' for c in chains],
         **{k: O[k] for k in ('stiffness', 'gravity', 'drag', 'hit')}, 'colliders': [n0 + i for i in range(len(cols))]}
arm['springs'] = json.dumps({'springs': [x for x in old['springs'] if x['comment'] != group['comment']] + [group],
                             'colliders': old['colliders'] + [{'bone': n, 'center': list(c), 'radius': r}
                                                              for n, c, r in cols]})
print(f'springs: {len(chains) * NB} sleeve bones in {len(chains)} chains, {len(cols)} colliders; stiffness '
      f'{O["stiffness"]}, gravity {O["gravity"]}, drag {O["drag"]}, hit {O["hit"]}')
bpy.ops.wm.save_as_mainfile(filepath=OUT); print('saved', OUT)
