# The bell dress's own spring check, kept as it was built (c-/bell-dress-refit-cbbad8, merged 2026-12-06): its springs come
# from garment-rig-bell-dress.py (collider sets). Other garments use garment-spring-check.py (garment-springs.py rigs).
# Plays a rigged garment's spring bones over a clip in Blender, as the game will (three-vrm's VRM 0 spring bones),
# so the checks show the flutter before the game does: a garment rigged by garment-rig-<name>.py (its spring
# settings and colliders on the armature, arm['springs']), with a clip baked on by base-clip.py. Renders the body
# painted red at a few frames (front, her left, three-quarter) and prints, per frame, how many body vertices that
# should be covered have no cloth along their outward normal (as the draft's EXPOSED).
#   blender -b <garment-clip.blend> -P tools/blender/archive/garment-spring-check-bell-dress.py -- <pictures dir> <tag> [frames]
#   blender -b art/source/3d/garments/archive/bell-dress/bell-dress.blend -P tools/blender/base-clip.py -- public/fig3d/clips.glb \
#     Walk_Loop art/source/3d/garments/archive/bell-dress/bell-dress-walk.blend straight
#   blender -b art/source/3d/garments/archive/bell-dress/bell-dress-walk.blend -P tools/blender/archive/garment-spring-check-bell-dress.py -- \
#     art/source/3d/garments/archive/bell-dress/checks walk
#
# The simulation, per joint (each bone of a chain, root first), in world space, as three-vrm's VRMSpringBone (v0):
#   next = tail + (tail - prev) * (1 - drag) + parent's turn * rest direction * stiffness * dt + down * gravity * dt,
#   then kept at the bone's length from its head, pushed out of every collider sphere (radius + hit radius), and the
#   bone turned from its rest direction to point at it. Bones rest unturned (fig3d-vrm.py exports them so), so a
#   bone's rest direction is the world direction to its child (a last bone: on from its parent, 7 cm).
# The clip is played twice to settle, and the second time is what's checked; a one-frame clip (Stand) settles for
# 3 seconds.
import bpy, sys, os, math, json
import numpy as np
from mathutils import Matrix, Vector, Quaternion
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); TAG = argv[1]
os.makedirs(OUT, exist_ok=True)
sc = bpy.context.scene
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
cloth = [o for o in bpy.data.objects if o.type == 'MESH' and o is not body]
cfg = json.loads(arm['springs'])
f0, f1 = sc.frame_start, sc.frame_end
PICK = [int(x) for x in argv[2].split(',')] if len(argv) > 2 else sorted({f0, f0 + (f1 - f0) // 4, f0 + (f1 - f0) // 2,
                                                                        f0 + 3 * (f1 - f0) // 4})
dt = 1 / sc.render.fps
pb = arm.pose.bones; bones = arm.data.bones
L = {b.name: np.array(b.matrix_local) for b in bones}
head = {b.name: np.array(b.head_local[:]) for b in bones}

# --- the joints, root first
joints = []      # dicts: name, parent, group settings
for g in cfg['springs']:
    def walk(n, depth):
        b = bones[n]; kids = [c for c in b.children]
        child = head[kids[0].name] if kids else head[n] + (head[n] - head[b.parent.name]) / np.linalg.norm(
            head[n] - head[b.parent.name]) * 0.07
        axis = child - head[n]
        joints.append(dict(name=n, parent=b.parent.name, axis=axis / np.linalg.norm(axis), length=np.linalg.norm(axis),
                           depth=depth, comment=g['comment'], sets=set(g.get('colliders', ['all'])), **{k: g[k] for k in ('stiffness', 'gravity', 'drag', 'hit')}))
        for c in kids: walk(c.name, depth + 1)
    for r in g['roots']: walk(r, 0)
joints.sort(key=lambda j: j['depth'])
GROUPS = [g["comment"] for g in cfg["springs"]]; HITS = [0]; names = {j["name"] for j in joints}
# the clip (base-clip.py keys every bone) must not hold the chains: each update would put them back at rest
act = arm.animation_data.action if arm.animation_data else None
if act:
    bags = [cb for L_ in getattr(act, 'layers', []) for st in L_.strips for cb in getattr(st, 'channelbags', [])]
    for fcs in [cb.fcurves for cb in bags] + ([act.fcurves] if getattr(act, 'fcurves', None) is not None else []):
        for fc in [fc for fc in fcs if any(f'"{n}"' in fc.data_path for n in names)]: fcs.remove(fc)
names = {j['name'] for j in joints}
cols = [(c['bone'], np.array(c['center']), c['radius'], set(c.get('sets', ['all']))) for c in cfg['colliders']]   # each group keeps off its own sets
print(f'{len(joints)} joints in {len(cfg["springs"])} groups, {len(cols)} colliders; frames {f0}-{f1}, checked {PICK}')


def fromto(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); v = np.cross(a, b); c = float(a @ b)
    if c < -0.999999: return np.array(Quaternion(Vector(np.cross(a, [1, 0, 0]) if abs(a[0]) < 0.9 else np.cross(a, [0, 1, 0])).normalized(), math.pi).to_matrix())
    vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + vx + vx @ vx / (1 + c)


D = {}           # this frame's deform (world, rest to pose) of each bone the springs touch or read


def deform(n):
    if n not in D: D[n] = np.array(arm.matrix_world @ pb[n].matrix) @ np.linalg.inv(L[n])
    return D[n]


state = {}


def step(first):
    """One step of every joint; the chain bones' poses set from it."""
    D.clear()
    for c in pb:
        if c.name in names: c.matrix_basis.identity()
    bpy.context.view_layer.update()
    CW = [(deform(b) @ np.r_[c, 1])[:3] for b, c, *_ in cols]
    for j in joints:
        n = j['name']; Dp = deform(j['parent']) if j['parent'] not in names else D[j['parent']]
        Rp = Dp[:3, :3]; pos = (Dp @ np.r_[head[n], 1])[:3]
        if first or n not in state:
            t = pos + Rp @ j['axis'] * j['length']; state[n] = [t, t.copy()]
        tail, prev = state[n]
        nxt = tail + (tail - prev) * (1 - j['drag']) + Rp @ j['axis'] * j['stiffness'] * dt \
            + np.array([0, 0, -1.0]) * j['gravity'] * dt
        nxt = pos + (nxt - pos) / np.linalg.norm(nxt - pos) * j['length']
        for (b, _, r, cs), c in zip(cols, CW):
            if not (cs & j['sets']): continue
            d = nxt - c; dl = np.linalg.norm(d)
            if dl < r + j['hit']:
                HITS[0] += 1
                nxt = c + d / max(dl, 1e-9) * (r + j['hit'])
                nxt = pos + (nxt - pos) / np.linalg.norm(nxt - pos) * j['length']
        state[n] = [nxt, tail]
        R = fromto(Rp @ j['axis'], nxt - pos) @ Rp
        M = np.eye(4); M[:3, :3] = R; M[:3, 3] = pos - R @ head[n]
        D[n] = M
    # parents first: each bone's basis from its parent's pose
    for j in joints:
        n = j['name']; p = j['parent']
        Pp = D[p] @ L[p] if p in names else np.array(pb[p].matrix)
        Pc = D[n] @ L[n]
        pb[n].matrix_basis = Matrix((np.linalg.inv(np.linalg.inv(L[p]) @ L[n]) @ np.linalg.inv(Pp) @ Pc).tolist())


# --- checks: exposure and red renders
gn = {g.index: g.name for g in body.vertex_groups}
dom = [max(((x.weight, gn[x.group]) for x in v.groups), default=(0, ''))[1] for v in body.data.vertices]
OPEN = json.loads(arm['open_front']) if 'open_front' in arm.keys() else None


def shows(c):
    if not OPEN or c.z < OPEN['z0']: return False
    cy = float(np.interp(c.z, *zip(*OPEN['cy']))); w = float(np.interp(min(c.z, OPEN['W'][-1][0]), *zip(*OPEN['W'])))
    return c.y < cy and abs(c.x - OPEN['cx']) < w + 0.01


SKIP = ('Head', 'Neck', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little', 'Foot', 'Toe', 'Eye', 'LowerArm')
for m in body.data.materials:
    if m: m.diffuse_color = (0.9, 0.05, 0.05, 1)
try: sc.render.engine = 'BLENDER_WORKBENCH'
except TypeError as e: print(e)
sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True
if sc.world is None: sc.world = bpy.data.worlds.new('W')
sc.world.color = (0.36, 0.36, 0.36)
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.95; sc.render.resolution_x, sc.render.resolution_y = 683, 1024
VIEWS = {'front': ((0.003, -5, 0.84), (90, 0, 0)), 'left': ((5, 0, 0.84), (90, 0, 90)),
         'front34': ((3.5, -3.5, 0.84), (90, 0, 45))}


def check(f):
    turn = {g: max((math.degrees(math.acos(max(-1, min(1, (np.trace(D[j['name']][:3, :3] @ D[j['parent']][:3, :3].T) - 1) / 2))))
                    for j in joints if j['comment'] == g), default=0) for g in GROUPS}
    print(f'frame {f}: chain bones turned off their parents by at most', {g: round(x, 1) for g, x in turn.items()}, 'degrees;', HITS[0], 'collider hits so far')
    bpy.context.view_layer.update(); d = bpy.context.evaluated_depsgraph_get()
    V, T = [], []
    for o in cloth:
        m = o.evaluated_get(d).to_mesh(); b = len(V)
        V += [o.matrix_world @ v.co for v in m.vertices]
        for p in m.polygons:
            vs = [b + i for i in p.vertices]; T += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
    tree = BVHTree.FromPolygons(V, T); bm = body.evaluated_get(d).to_mesh(); out = {}
    for i, v in enumerate(bm.vertices):
        if any(k in dom[i] for k in SKIP): continue
        if shows(body.data.vertices[i].co): continue        # skin meant to show (an open neckline), at rest
        c = body.matrix_world @ v.co; nrm = (body.matrix_world.to_3x3() @ v.normal).normalized()
        if tree.ray_cast(c + nrm * 1e-4, nrm, 0.6)[0] is None: out[dom[i][6:]] = out.get(dom[i][6:], 0) + 1
    print(f'EXPOSED {TAG} frame {f}:', sum(out.values()), dict(sorted(out.items(), key=lambda kv: -kv[1])))
    for v, (loc, rot) in VIEWS.items():
        cam.location = loc; cam.rotation_euler = [math.radians(x) for x in rot]
        sc.render.filepath = os.path.join(OUT, f'spring-{TAG}-{f:03d}-{v}.png'); bpy.ops.render.render(write_still=True)


frames = list(range(f0, f1 + 1))
if f0 == f1: frames = [f0] * int(3 / dt)
first = True
for loop in range(2):
    for k, f in enumerate(frames):
        if sc.frame_current != f: sc.frame_set(f)
        step(first); first = False
        last = k == len(frames) - 1
        if loop == 1 and ((f0 != f1 and f in PICK) or (f0 == f1 and last)): check(f)
print('pictures in', OUT)
