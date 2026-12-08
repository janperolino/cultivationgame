# Checks a garment's spring bones (garment-springs.py) on a clip (base-clip.py's file): runs VRM 0's spring-bone
# update (UniVRM's VRMSpringBone, as three-vrm runs it in the game: each joint's tail carried on by its inertia, pulled
# back toward its rest direction by the stiffness and down by the gravity, slowed by the drag, kept its length, pushed
# out of every collider sphere) frame by frame over a few loops of the clip so it settles, keys the chains' turns into
# the action, then at a few frames counts the skin that comes out through the cloth and renders the body red.
#   blender -b <garment-clip.blend> -P tools/blender/garment-spring-check.py -- <pictures dir> <tag> [frames]
#   blender -b art/source/3d/garments/black-gold-robe/black-gold-robe-Walk_Loop.blend \
#     -P tools/blender/garment-spring-check.py -- art/source/3d/garments/black-gold-robe walk 0,8,16,24
#   (on the Stand file, `<dir> bend 0,20,40 bend`: forearms raised forward, out through the sleeves' slit)
#   (`lift=<share>`: the game's running wind (layer.ts COAT_WIND), a force from in front of her (she faces -Y here),
#   that share of each spring's stiffness and gravity: COAT_WIND.lift (0.52) times the gait's share of full speed,
#   1 at the run and the rush, about 0.6 at the jog, 0.2 at the walk)
# Writes <dir>/checks/spring-<tag>-f<frame>-<view>.png and saves the file with the chains keyed (<blend>-sprung.blend).
# "Through" counts leg and hip skin outside the skirt (further from the hips' vertical line than the skirt is in that
# direction, at that height); a direction with no skirt in it is the slit, and skipped.
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
GD, TAG = os.path.abspath(argv[0]), argv[1]
FRAMES = [int(x) for x in argv[2].split(',')] if len(argv) > 2 else None
LIFT = next((float(a.split('=')[1]) for a in argv[3:] if a.startswith('lift=')), 0.0)
BEND = 'bend' in argv[3:]          # on Stand: both forearms raised forward to level over 20 frames, held 20 (the sleeves' slit)
LOOPS, SUB = (1 if BEND else 3), 3
sc = bpy.context.scene
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
robe = next(o for o in bpy.data.objects if o.type == 'MESH' and o is not body)
spec = json.loads(arm['springs'])
W = arm.matrix_world
pb = arm.pose.bones; bones = arm.data.bones
if BEND:
    from mathutils import Quaternion
    sc.frame_set(sc.frame_start)
    base = {s: pb[f'J_Bip_{s}_LowerArm'].rotation_quaternion.copy() for s in 'LR'}
    sc.frame_start, sc.frame_end = 0, 40
    for f in range(0, 41):
        for s in 'LR':
            n = f'J_Bip_{s}_LowerArm'; pb[n].rotation_mode = 'QUATERNION'; pb[n].rotation_quaternion = base[s]
            bpy.context.view_layer.update()
            gl.turn(arm, n, Quaternion((1, 0, 0), -math.radians(85) * min(f / 20, 1)))
            pb[n].keyframe_insert('rotation_quaternion', frame=f)
f0, f1 = sc.frame_start, sc.frame_end
fps = sc.render.fps / sc.render.fps_base
dt = 1 / fps / SUB

# the chains, root first; each joint knows its spring's settings
joints = []
for s in spec['springs']:
    for r in s['roots']:
        b = bones[r]
        while b:
            joints.append((b.name, s)); b = next((c for c in b.children if c.name.startswith('J_Sec_')), None)
cols = [(c['bone'], bones[c['bone']].matrix_local.inverted() @ (W.inverted() @ Vector(c['center'])), c['radius'])
        for c in spec['colliders']]
REL = {n: bones[n].parent.matrix_local.inverted() @ bones[n].matrix_local for n, _ in joints}
LEN = {n: bones[n].length for n, _ in joints}
state = {}


def step(world):
    """One spring update; world: bone name -> armature-space matrix this frame (the body's bones)."""
    C = [((world[b] if b in world else pb[b].matrix) @ off, r) for b, off, r in cols]
    C = [(W @ c, r) for c, r in C]
    for n, s in joints:
        par = bones[n].parent.name
        Mp = world[par]
        M0 = Mp @ REL[n]                                            # where it would be, unturned
        head = W @ M0.translation
        rest_dir = (W.to_3x3() @ M0.to_3x3() @ Vector((0, 1, 0))).normalized()
        L = LEN[n]
        cur, prev = state.get(n, (head + rest_dir * L, head + rest_dir * L))
        nxt = cur + (cur - prev) * (1 - s['drag']) + rest_dir * s['stiffness'] * dt + Vector((0, 0, -1)) * s['gravity'] * dt + Vector((0, 1, 0)) * LIFT * (s['stiffness'] + s['gravity']) * dt
        nxt = head + (nxt - head).normalized() * L
        for i in s.get('colliders', range(len(C))):
            c, r = C[i]; rr = r + s['hit']
            if (nxt - c).length < rr:
                nxt = c + (nxt - c).normalized() * rr; nxt = head + (nxt - head).normalized() * L
        state[n] = (nxt, cur)
        q = rest_dir.rotation_difference((nxt - head).normalized())
        Mw = Matrix.Translation(head) @ q.to_matrix().to_4x4() @ Matrix.Translation(-head) @ (W @ M0)
        world[n] = W.inverted() @ Mw


keyed = {}
sc.frame_set(f0)                   # settle at the first frame before the clip runs
w0 = {b.name: b.matrix.copy() for b in pb if not b.name.startswith('J_Sec_')}
for _ in range(60): step(dict(w0))
for loop in range(LOOPS):
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        world = {b.name: b.matrix.copy() for b in pb if not b.name.startswith('J_Sec_')}
        for _ in range(SUB):
            w = dict(world); step(w)
        if loop == LOOPS - 1:
            keyed[f] = {n: w[n] for n, _ in joints}
# key the chains' turns (relative to their parents' this frame)
for f, mats in keyed.items():
    sc.frame_set(f)
    for n, _ in joints:
        par = bones[n].parent.name
        Mp = mats[par] if par in mats else pb[par].matrix
        basis = (Mp @ REL[n]).inverted() @ mats[n]
        pb[n].rotation_mode = 'QUATERNION'; pb[n].rotation_quaternion = basis.to_quaternion()
        pb[n].keyframe_insert('rotation_quaternion', frame=f)
out_blend = bpy.data.filepath.rsplit('.', 1)[0] + '-sprung.blend'
bpy.ops.wm.save_as_mainfile(filepath=out_blend)
print('sprung, saved', out_blend)

# --- checks at a few frames
CHK = os.path.join(GD, 'checks')
sh = gl.workbench(sc); cam = gl.bp_camera(sc)
sh.light = 'STUDIO'; sh.color_type = 'TEXTURE'; sh.show_cavity = False; sh.show_specular_highlight = False
sc.world.color = (0.43, 0.43, 0.43)
for m in body.data.materials:
    if m: m.diffuse_color = (0.9, 0.05, 0.05, 1)
gn = {g.index: g.name for g in body.vertex_groups}
legs = [i for i, v in enumerate(body.data.vertices)
        if any(k in gn[max(v.groups, key=lambda x: x.weight).group] for k in ('UpperLeg', 'LowerLeg', 'Hips'))] if True else []
for f in FRAMES or [f0]:
    sc.frame_set(f); dg = bpy.context.evaluated_depsgraph_get()
    rm = robe.evaluated_get(dg).to_mesh()
    tree = BVHTree.FromPolygons([robe.matrix_world @ v.co for v in rm.vertices], [p.vertices[:] for p in rm.polygons])
    bm = body.evaluated_get(dg).to_mesh(); BVp = [body.matrix_world @ v.co for v in bm.vertices]
    hips = W @ pb['J_Bip_C_Hips'].head
    out, slit, where = 0, 0, {}
    for i in legs:
        c = BVp[i]
        if c.z > 1.0 or c.z < 0.05: continue
        o = Vector((hips.x, hips.y, c.z)); d = Vector((c.x - o.x, c.y - o.y, 0)); rho = d.length
        if rho < 1e-4: continue
        r = gl.far(tree, o, d / rho, 1.0)
        if r is None: slit += 1
        elif rho > r - 0.002:
            out += 1                                   # where: her front is -Y (the clips run in place)
            ang = math.degrees(math.atan2(d.x, -d.y)) % 360
            q = 'front' if ang < 45 or ang >= 315 else 'back' if 135 <= ang < 225 else 'side'
            k = (q, round(c.z, 1)); where[k] = where.get(k, 0) + 1
    print(f'THROUGH {TAG} frame {f}: {out} leg/hip vertices outside the skirt ({slit} in the slit\'s direction)'
          + ('  at ' + ', '.join(f'{a} {z:.1f}m:{n}' for (a, z), n in sorted(where.items())) if where else ''))
    views = {k: gl.BP_VIEWS[k] for k in ('front', 'left', 'back')}
    views['front34'] = ((3.5, -3.5, gl.BP_Z), (90, 0, 45))
    gl.shots(sc, cam, CHK, f'spring-{TAG}-f{f}', views)
print('pictures in', CHK)
