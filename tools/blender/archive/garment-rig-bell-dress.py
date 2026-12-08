# Rigs the bell dress (garment-draft-bell-dress.py's draft, at rest, every part already weighted from the body's skin
# and the sleeves carried back from the arms-down pose) for the game: spring-bone chains for what flutters, the parts
# joined into one mesh with VRoid-style material names, and the spring settings and colliders stored on the armature
# for garment-spring-check.py (the checks) and garment-export.py (the VRM's secondaryAnimation).
#   blender -b <draft.blend> -P tools/blender/archive/garment-rig-bell-dress.py -- <out.blend> [<Name>]
#   blender -b art/source/3d/garments/archive/bell-dress/bell-dress-draft.blend -P tools/blender/archive/garment-rig-bell-dress.py -- \
#     art/source/3d/garments/archive/bell-dress/bell-dress.blend BellDress
#
# Chains (Jan, 2026-12-06: "medium", like VRoid's default skirt):
#   - skirt: SKIRT_CHAINS chains of 4 bones under J_Bip_C_Hips, evenly round (front, back and sides among them), from
#     just under the band (as VRoid's skirts hang from the waist: chains from her hips' line pinned the cloth where
#     a striding thigh comes through) down the cloth to the hem, the cloth blending into the two nearest chains round
#     and the two nearest bones down;
#   - each bell: 3 chains of 3 bones under the forearm, from the flounce's seam to its rim, at its long point and a
#     third of the way round either side; the sleeve above the seam keeps its weights, the bell blends into the chains
#     over its first quarter.
# Colliders (spheres): the hips, each thigh (3), shin (2), upper arm, forearm (2) and hand, sized from the body's
# skin round each bone. Chains keep off them all (the game's three-vrm does the same).
import bpy, sys, math, json, os
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); NAME = argv[1] if len(argv) > 1 else 'BellDress'
SKIRT_CHAINS, SKIRT_BONES = 8, 4
ROOT_ROW = 1                # the skirt's row its chains start from (0: the band's edge)
BELL_CHAINS, BELL_BONES = 3, 3
# spring settings (VRM 0, as three-vrm reads them): stiffness pulls a bone back to its rest turn, gravity pulls it
# down, drag damps it; hit radius is each joint's sphere against the colliders
SPRING = {'Skirt': dict(stiffness=0.75, gravity=0.15, drag=0.4, hit=0.04),
          # bells soft, gravity over stiffness: they hang from wherever the forearm points (in the game's idle the
          # elbows bend and stiffer bells, 0.6 against gravity 0.25, stood out like wings)
          'Bell': dict(stiffness=0.2, gravity=0.6, drag=0.35, hit=0.03)}

arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
if arm.animation_data: arm.animation_data.action = None
for pb in arm.pose.bones: pb.matrix_basis.identity()
bpy.context.view_layer.update()
lmj = os.path.join(os.path.dirname(bpy.data.filepath), '..', 'silhouettes-f', 'landmarks.json')
LM = json.load(open(lmj))['height_z']
parts = {o.name: o for o in bpy.data.objects if o.type == 'MESH' and o is not body}
H = lambda n: arm.data.bones[n].head_local.copy()
T = lambda n: arm.data.bones[n].tail_local.copy()
co = lambda o: np.array([v.co[:] for v in o.data.vertices])


def weights(o):
    return [{o.vertex_groups[g.group].name: g.weight for g in v.groups} for v in o.data.vertices]


def blend(a, b, t):
    out = {k: x * (1 - t) for k, x in a.items()}
    for k, x in b.items(): out[k] = out.get(k, 0) + x * t
    return out


def top4(w):
    top = sorted(w.items(), key=lambda kv: -kv[1])[:4]; s = sum(x for _, x in top) or 1
    top = [(k, x / s) for k, x in top if x / s > 0.01]; s = sum(x for _, x in top)
    return {k: x / s for k, x in top}


def along(s, levels):
    """Weights down a chain at s (0 at its root, 1 at its end) between levels: 'base' (the part's own weights) at
    s = 0, then each bone's middle."""
    n = len(levels) - 1; c = [0.0] + [(k + 0.5) / n for k in range(n)]
    if s <= 0: return {levels[0]: 1.0}
    if s >= c[-1]: return {levels[-1]: 1.0}
    k = max(i for i in range(len(c)) if c[i] <= s); t = (s - c[k]) / (c[k + 1] - c[k])
    return {levels[k]: 1 - t, levels[k + 1]: t}


# --- chains: joints on the cloth, bones added to the skeleton
chains = []      # (group, [bone names], [joint positions])
sk = parts['Skirt']; nr, nc = sk['grid']; P = co(sk)[:nr * nc].reshape(nr, nc, 3)   # (a slit's copies come after)
# the chains turned round so the first slit falls midway between two (its edges then go separate ways)
PH_ = ((list(sk['slits'])[0] / nc * SKIRT_CHAINS) - 0.5) % 1.0 if 'slits' in sk else 0.0
hip_row = lambda j: ROOT_ROW                     # the chains hang from just under the band, as VRoid's from the waist
for c in range(SKIRT_CHAINS):
    j = int((c + PH_) * nc / SKIRT_CHAINS) % nc; r0 = hip_row(j)   # turned round so the slits fall between chains
    rows = np.linspace(r0, nr - 1, SKIRT_BONES + 1).round().astype(int)
    chains.append(('Skirt', [f'J_Sec_Skirt{c + 1}_{k + 1}' for k in range(SKIRT_BONES)], [P[r, j] for r in rows]))
for s in 'LR':
    o = parts[f'Sleeve{s}']; nr_, nph = o['grid']; rs = o['seam_row']
    Q = co(o).reshape(nr_, nph, 3)
    jp = int(round(o['long_point'] / (2 * math.pi) * nph)) % nph
    rows = np.linspace(rs, nr_ - 1, BELL_BONES + 1).round().astype(int)
    for c in range(BELL_CHAINS):
        j = (jp + c * nph // BELL_CHAINS) % nph
        chains.append((f'Bell{s}', [f'J_Sec_{s}_Bell{c + 1}_{k + 1}' for k in range(BELL_BONES)], [Q[r, j] for r in rows]))

bpy.context.view_layer.objects.active = arm
for o in bpy.context.selected_objects: o.select_set(False)
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for grp, names, J in chains:
    parent = eb['J_Bip_C_Hips' if grp == 'Skirt' else f'J_Bip_{grp[-1]}_LowerArm']
    for k, n in enumerate(names):
        b = eb.new(n); b.head = Vector(J[k]); b.tail = Vector(J[k + 1]); b.parent = parent
        b.use_connect = k > 0; b.use_deform = True; parent = b
bpy.ops.object.mode_set(mode='OBJECT')
print('chains:', ', '.join(f'{g} {len(n)} bones' for g, n, _ in chains))

# --- weights: the skirt below her hips and the bells below their seam blend into their chains
skirt_chains = [n for g, n, _ in chains if g == 'Skirt']
w = weights(sk)
# each vertex's place in the grid (a slit's copies share their original's), and for the vertices on a slit, which
# panel they belong to: below the slit's top a panel follows only its own side's chain, so the slit can open
gattr = sk.data.attributes['grid'].data
slits = set(sk['slits']); slit_z = sk['slit_z']
slit_iv = {int((js / nc * SKIRT_CHAINS - PH_) % SKIRT_CHAINS) for js in slits}   # the chain intervals holding a slit
vfaces = [[] for _ in sk.data.vertices]
for f in sk.data.polygons:
    for v in f.vertices: vfaces[v].append(f.index)
fcol = [min(gattr[v].value % nc for v in f.vertices) if max(gattr[v].value % nc for v in f.vertices) - min(gattr[v].value % nc for v in f.vertices) < 2
        else nc - 1 for f in sk.data.polygons]   # each face's first column (the one wrapping round: the last)
for k, vtx in enumerate(sk.data.vertices):
    i, j = divmod(gattr[k].value, nc)
    if True:
        r0 = hip_row(j); s = (i - r0) / (nr - 1 - r0)
        if s <= 0: continue
        a = (j / nc * SKIRT_CHAINS - PH_) % SKIRT_CHAINS; c0 = int(a) % SKIRT_CHAINS; t = a - int(a)
        if c0 in slit_iv:  # between the two chains either side of a slit: all on its own side's, fading in from its top
            if j in slits: on = 1.0 if any(fcol[f] == j for f in vfaces[k]) else 0.0   # faces after it: the next chain
            else: on = 1.0 if t > 0.5 else 0.0
            f_ = min(max((slit_z - vtx.co.z) / 0.06, 0), 1)
            t = t + (on - t) * f_
        acc = {}
        for c, f in ((c0, 1 - t), ((c0 + 1) % SKIRT_CHAINS, t)):
            for b_, x in along(s, ['base'] + skirt_chains[c]).items():
                for g, y in (w[k].items() if b_ == 'base' else ((b_, 1.0),)): acc[g] = acc.get(g, 0) + f * x * y
        w[k] = acc
SKW = {'Skirt': [top4(x) for x in w]}
for s in 'LR':
    o = parts[f'Sleeve{s}']; nr_, nph = o['grid']; rs = o['seam_row']
    jp = int(round(o['long_point'] / (2 * math.pi) * nph)) % nph
    bell = [n for g, n, _ in chains if g == f'Bell{s}']
    w = weights(o)
    for i in range(rs + 1, nr_):
        for j in range(nph):
            sv = (i - rs) / (nr_ - 1 - rs)
            a = ((j - jp) % nph) / nph * BELL_CHAINS; c0 = int(a) % BELL_CHAINS; t = a - int(a)
            k = i * nph + j; acc = {}
            for c, f in ((c0, 1 - t), ((c0 + 1) % BELL_CHAINS, t)):
                for b_, x in along(sv, ['base'] + bell[c]).items():
                    for g, y in (w[k].items() if b_ == 'base' else ((b_, 1.0),)): acc[g] = acc.get(g, 0) + f * x * y
            g_ = min(sv / 0.25, 1); g_ = g_ * g_ * (3 - 2 * g_)        # over the bell's first quarter
            w[k] = blend(w[k], acc, g_)
    SKW[f'Sleeve{s}'] = [top4(x) for x in w]
for name, ws in SKW.items():
    o = parts[name]; o.vertex_groups.clear()
    for g in sorted({g for x in ws for g in x}): o.vertex_groups.new(name=g)
    for k, x in enumerate(ws):
        for g, y in x.items(): o.vertex_groups[g].add([k], y, 'REPLACE')

# --- colliders: spheres on her bones, sized from the skin round each bone
bme = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
BV = np.array([(body.matrix_world @ v.co)[:] for v in bme.vertices])
gn = {g.index: g.name for g in body.vertex_groups}
dom = [max(((x.weight, gn[x.group]) for x in v.groups), default=(0, ''))[1] for v in body.data.vertices]


def bone_spheres(bone, ts, shrink=0.92):
    a, b = np.array(H(bone)[:]), np.array(T(bone)[:]); d = b - a; L = np.linalg.norm(d); d /= L
    idx = [i for i, n in enumerate(dom) if n == bone]
    q = BV[idx] - a; t = q @ d; r = np.linalg.norm(q - np.outer(t, d), axis=1)
    out = []
    for f in ts:
        near = r[np.abs(t - f * L) < 0.03]
        rad = float(np.percentile(near, 60)) * shrink if len(near) else 0.04
        out.append({'bone': bone, 'center': list(a + d * f * L), 'radius': round(rad, 4)})
    return out


cols = []
# her arms, as she is: the bells keep off them
for s in 'LR':
    cols += bone_spheres(f'J_Bip_{s}_UpperArm', (0.6,))
    cols += bone_spheres(f'J_Bip_{s}_LowerArm', (0.35, 0.8))
    cols += [dict(c, radius=round(c['radius'] * 1.8, 4)) for c in bone_spheres(f'J_Bip_{s}_Hand', (0.3, 0.7))]   # a fist, not a flat hand
for c in cols: c['sets'] = ['bell']
# her legs and hips, as big as the skirt round them: a skirt's chains sit on the cloth, up to 20 cm off her legs,
# so colliders the size of her legs never reach them and a striding leg goes straight through (VRoid-style rigs size
# skirt colliders to the garment). For the skirt's chains, each sphere reaches to just inside the skirt at rest (it
# doesn't bulge standing, but a leg that swings pushes the cloth ahead of it); for the bells, to just outside it
# (they hang beside the skirt, not through it).
SP = np.array([v.co[:] for v in sk.data.vertices])               # the skirt at rest (the draft's, before the join)
hit = SPRING['Skirt']['hit']


def skirt_spheres(bone, zs):
    a, b = np.array(H(bone)[:]), np.array(T(bone)[:])
    for z in zs:
        f = (z - a[2]) / (b[2] - a[2]); c = a + (b - a) * min(max(f, 0), 1)
        near = SP[np.abs(SP[:, 2] - z) < 0.04]
        if not len(near): continue
        d = float(np.linalg.norm(near[:, :2] - c[:2], axis=1).min())
        rb = bone_spheres(bone, (min(max(f, 0), 1),), 1.0)[0]['radius']       # never smaller than her leg there
        cols.append({'bone': bone, 'center': list(c), 'radius': round(max(d - hit - 0.01, rb * 1.05), 4), 'sets': ['skirt']})


hz = LM['hips']; kz = LM['knee']
# (the bells keep off her hips only: leg spheres sized to the skirt moved out with the game's wide idle stance and
# shoved the bells out sideways)
cols.append({'bone': 'J_Bip_C_Hips', 'center': [0.003, float(np.mean(SP[np.abs(SP[:, 2] - hz) < 0.03][:, 1])), hz],
             'radius': round(float(np.min(np.linalg.norm(SP[np.abs(SP[:, 2] - hz) < 0.03][:, :2] - [0.003, np.mean(
                 SP[np.abs(SP[:, 2] - hz) < 0.03][:, 1])], axis=1))) - hit - 0.01, 4), 'sets': ['skirt']})
# (her hips' own size: sized to the skirt, it flung the bells out where the game's idle holds the forearms by the hips)
cols.append(dict(cols[-1], sets=['bell']))
for s in 'LR':
    skirt_spheres(f'J_Bip_{s}_UpperLeg', np.linspace(hz - 0.05, kz + 0.05, 3))
    skirt_spheres(f'J_Bip_{s}_LowerLeg', np.linspace(kz - 0.1, 0.12, 3))
print('colliders:', len(cols), [(c['bone'][6:], c['radius'], c['sets'][0]) for c in cols])
springs = []
for g in ('Skirt', 'BellL', 'BellR'):
    p = SPRING['Bell' if g.startswith('Bell') else 'Skirt']
    springs.append({'comment': g, 'roots': [n[0] for gg, n, _ in chains if gg == g], **p,
                    'colliders': ['bell'] if g.startswith('Bell') else ['skirt']})
arm['springs'] = json.dumps({'springs': springs, 'colliders': cols})

# --- one mesh, VRoid-style material names (<Name>_<Part>_CLOTH: the wardrobe picks a piece by fragments)
for m in bpy.data.materials:
    if m.name.startswith('BellDress_'): m.name = f'{NAME}_{m.name.split("_", 1)[1]}_CLOTH'
objs = list(parts.values())
with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
    bpy.ops.object.join()
g = objs[0]; g.name = NAME; g.data.name = NAME
for k in ('grid', 'seam_row', 'long_point'):
    if k in g: del g[k]
g.parent = arm; g.matrix_parent_inverse = arm.matrix_world.inverted()
mods = [m for m in g.modifiers if m.type == 'ARMATURE']
for m in mods[1:]: g.modifiers.remove(m)
mods[0].object = arm
print(f'{NAME}: {len(g.data.vertices)} vertices on {len(g.vertex_groups)} bones, materials {[m.name for m in g.data.materials]}')
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)
