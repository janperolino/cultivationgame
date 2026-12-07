# R5.17, the max-speed run made in Blender (plan.md; .claude/skills/animation/SKILL.md). Bakes the library's
# Sprint_Loop onto a base body (base-clip.py's retarget) and lays the rush over it, then bakes each clip into one
# action on the J_Bip armature: `Rush_Loop` (the rush, from 6.9 m/s) and `Run_Loop` (the run between the jog and the
# rush, from 5.4 m/s, the same rush at about half; Jan's pick at the talk). No pose is laid over them in the game.
#   blender -b <basebody.blend> -P tools/blender/anim-rush.py -- public/fig3d/clips.glb <out.blend>
# The rush is data (CLIPS, below): the trunk leaned forward from the hips in one straight line, the legs worked back
# onto the clip's own footfalls (so the feet keep the clip's ground and its pace), the hips dropped, the head lifted
# to look ahead, the run's wobble steadied, the collarbones drawn back and the arms streamed back behind with the
# elbows nearly open and some of the clip's swing still in them. Jan's hand fixes (anim-read.py) are FIXES: each a
# turn about the world's axes (degrees, the body facing -Y; about X, over 0 leans forward) on a bone at a frame,
# carried to the bones under it, eased round the loop between the frames given.
# Each clip is also kept as it was before FIXES, as `<clip> (scripted)`, for anim-read.py to measure his fixes from.
import bpy, sys, os, math, importlib.util
from mathutils import Matrix, Quaternion, Vector, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('base_clip', os.path.join(HERE, 'base-clip.py'))
base_clip = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base_clip)

SOURCE = 'Sprint_Loop'
# Of the run's wobble about its own mean (the hips' roll and turn, the trunk's counter-turn, the head's nod), how much
# each bone keeps (layer.ts's STEADY, baked; Jan: "its running is too wobbly"), and the hips their sway sideways.
STEADY = {'J_Bip_C_Hips': 0.45, 'J_Bip_C_Spine': 0.4, 'J_Bip_C_Chest': 0.4, 'J_Bip_C_UpperChest': 0.4,
          'J_Bip_C_Neck': 0.5, 'J_Bip_C_Head': 0.5}
SWAY = 0.3
# Each clip: `lean`, degrees forward of upright each joint of the back leans on the mean through the loop, so the back
# is one straight line from the hips (the pelvis is left as the clip tips it; the library's sprint already leans
# ~32 degrees hips to neck, its chest ~40, so a lean under that would stand it up); `neck`, the share of that the
# neck leans; `look`, the share of it the head keeps (the eyes up, the head in line with the back: held level, the
# head stood upright over the chest and the whole figure read upright); `drop`, metres the hips come down, the knees
# bending to keep the feet's ground;
# `shoulders`, degrees each collarbone is drawn back about the trunk (Jan: "about 10"); `trail`, how far the arms go
# to streamed back (1 whole, 0 the clip's): the upper arm `down` degrees under level behind and `out` degrees out to
# its side, with `swing` of the clip's own swing in it, and `elbow` of the elbow's bend opened; `reach`, the share of
# its reach ahead of the hips a foot keeps while it is off the ground (Jan: "reduce the forward stride. The backward is
# fine"; where it lands and every planted frame are the clip's, so the pace holds); `forward`, metres the hips go
# ahead over the feet (Jan: "move the hips forward a little. Not just straight"); `loft`, metres the hips rise at the
# top of each flight between steps, the foot in the air rising with them (Jan: "each step should give the cultivator
# forward airtime"), shaped by how high both soles are off the ground in the clip; `surge`, metres the hips go on
# ahead through each flight and come back down into the landing (Jan: "forward to and then landing"); `float`, how much
# slower the clip's time runs at the top of each flight (Jan: "more floaty", and "the legs go back, but slow down and
# then they speed up again when they descend"): slowed by the flight's height, most at its top and not at all while a
# foot is planted, so the legs hang at the top and drive down into the landing, the planted foot still goes back at
# the clip's pace, and a bound covers more ground at the same speed; `knee`, the share a thigh in the air keeps of its
# lift past KNEE_FREE degrees forward (Jan: "draw back the knees. Its too high"), and `heel` of its swing past
# HEEL_FREE degrees back (Jan: "Both legs": in the flight the trailing knee rose higher than the leading one).
CLIPS = {
    'Rush_Loop': {'lean': 50, 'neck': 0.9, 'drop': 0.12, 'look': 0.55, 'shoulders': 10, 'trail': 1.0, 'down': 22, 'out': 14,
                  'swing': 0.35, 'elbow': 0.85, 'reach': 0.5,
                  'forward': 0.06, 'loft': 0.1, 'surge': 0.05, 'float': 2.5, 'knee': 0.35, 'heel': 0.5},
    'Run_Loop': {'lean': 40, 'neck': 0.9, 'drop': 0.06, 'look': 0.6, 'shoulders': 5, 'trail': 0.5, 'down': 22, 'out': 14,
                 'swing': 0.35, 'elbow': 0.85, 'reach': 0.5, 'forward': 0.04, 'loft': 0.05,
                 'surge': 0.03, 'float': 1.6, 'knee': 0.5, 'heel': 0.6},
}
# (and a planted foot is set on the ground: the library's sprint plants its soles 1-3 cm up. Under `GROUND` metres
# a foot is on the ground, and over twice that it is off it.)
GROUND = 0.04
REACH_EASE = 4
KNEE_FREE = 15
HEEL_FREE = 30
# The back's joints, each to the next: turned about the world's X, one after the other from the hips up.
BACK = [('J_Bip_C_Spine', 'J_Bip_C_Chest'), ('J_Bip_C_Chest', 'J_Bip_C_UpperChest'),
        ('J_Bip_C_UpperChest', 'J_Bip_C_Neck'), ('J_Bip_C_Neck', 'J_Bip_C_Head'), ('J_Bip_C_Head', None)]
# FIXES-BEGIN (written by anim-read.py: clip -> bone -> frame -> (x, y, z) degrees; 'J_Bip_C_Hips@loc' in metres)
FIXES = {'Rush_Loop': {}, 'Run_Loop': {}}
# FIXES-END

# The bones a clip keys (the box's list: the trunk, the limbs and the fingers; never hair, J_Sec_* or skirt chains).
KEYED = sorted(set(base_clip.MAP.values()))


def retime(arm, act, f0, f1, k):
    """The action played `k` times slower while both feet are off the ground and as it was while one is planted, baked
    into a new action on whole frames from 0, the loop's last frame its first again. Returns it and its frame range."""
    W, pbs, sc = arm.matrix_world, arm.pose.bones, bpy.context.scene
    n = f1 - f0
    lows = {'L': [], 'R': []}
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        for s in 'LR':
            lows[s].append(min((W @ pbs[f'J_Bip_{s}_{b}'].matrix).translation.z for b in ('Foot', 'ToeBase')))
    up = [max(0.0, min(lows[s][i] - min(lows[s]) for s in 'LR') - 0.02) for i in range(n + 1)]
    top = max(up) or 1
    fly = [(u / top) ** 2 for u in up]  # (squared: the slowing gathers at the top, and the descent runs fast)
    def slow(t):  # output frames per source frame at source time t
        i = min(int(t), n - 1); u = t - i
        return 1 + (k - 1) * (fly[i] * (1 - u) + fly[i + 1] * u)
    step = 0.01
    cum = [0.0]
    for j in range(int(n / step)):
        cum.append(cum[-1] + slow(j * step + step / 2) * step)
    N = max(1, round(cum[-1]))
    cum = [x * N / cum[-1] for x in cum]
    times, j = [], 0
    for g in range(N + 1):
        while j < len(cum) - 2 and cum[j + 1] < g: j += 1
        span = cum[j + 1] - cum[j]
        times.append(min(n, (j + (g - cum[j]) / span) * step if span else j * step))
    new = bpy.data.actions.new(act.name + ' (retimed)')
    poses = []
    for t in times:
        sc.frame_set(f0 + int(t), subframe=t - int(t))
        poses.append(({b.name: b.rotation_quaternion.copy() for b in pbs}, pbs['J_Bip_C_Hips'].location.copy()))
    arm.animation_data.action = new
    for g, (qs, loc) in enumerate(poses):
        for b, q in qs.items():
            pbs[b].rotation_quaternion = q
            pbs[b].keyframe_insert('rotation_quaternion', frame=g)
        pbs['J_Bip_C_Hips'].location = loc
        pbs['J_Bip_C_Hips'].keyframe_insert('location', frame=g)
    sc.frame_start, sc.frame_end = 0, N
    return new, 0, N


def build(name, clips_glb):
    """Clip `name` made from the library's clip and baked into its action (and `<name> (scripted)`)."""
    only = [name]
    arm = bpy.data.objects['Armature']
    W, Wi = arm.matrix_world.copy(), arm.matrix_world.inverted()
    pbs = arm.pose.bones
    sc = bpy.context.scene

    src_act, f0, f1 = base_clip.bake(arm, clips_glb, SOURCE, f'{SOURCE} (retargeted)')
    if CLIPS[name].get('float', 1) != 1:
        baked = src_act
        src_act, f0, f1 = retime(arm, baked, f0, f1, CLIPS[name]['float'])
        bpy.data.actions.remove(baked)
    n = f1 - f0  # frames in the loop: f1 is f0 again
    frames = range(f0, f1 + 1)
    # the clip as baked: each bone's own turn, the hips' place, and where its feet and knees are in the world
    raw, rawloc, feet = {}, {}, {}
    def wpos0(b): return (W @ pbs[b].matrix).translation.copy()
    for f in frames:
        sc.frame_set(f)
        raw[f] = {b: pbs[b].rotation_quaternion.copy() for b in KEYED}
        rawloc[f] = pbs['J_Bip_C_Hips'].location.copy()
        feet[f] = {s: {k: (W @ pbs[f'J_Bip_{s}_{k}'].matrix) for k in ('UpperLeg', 'LowerLeg', 'Foot', 'ToeBase')}
                   for s in 'LR'}
        feet[f]['hips'] = wpos0('J_Bip_C_Hips')
    arm.animation_data.action = None
    for b in KEYED: pbs[b].rotation_mode = 'QUATERNION'

    def upd(): bpy.context.view_layer.update()
    def wm(b): return W @ pbs[b].matrix
    def wpos(b): return (W @ pbs[b].matrix).translation
    def turn(b, q):
        """Turns bone b by the world turn q about its head, the bones under it carried with it."""
        m = wm(b); p = m.translation.copy()
        pbs[b].matrix = Wi @ (Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ m)
        upd()
    def aim(b, child, to):
        """Turns bone b about its head by the least turn that brings the child bone's head onto the point `to`."""
        a, c = wpos(b), wpos(child)
        turn(b, (c - a).rotation_difference(to - a))
    def forward(a, b):
        """Degrees the line from a to b leans forward of upright (the body faces -Y)."""
        d = b - a
        return math.degrees(math.atan2(-d.y, d.z))
    def lerpq(q, k): return Quaternion().slerp(q, k)
    def eu(v): return Euler([math.radians(x) for x in v]).to_quaternion()

    # each bone's mean turn through the loop, to steady its wobble about
    def mean(qs):
        # (by components: mathutils turns a Quaternion into a Vector, and back, as something other than w, x, y, z)
        m, acc = qs[0], [0.0, 0.0, 0.0, 0.0]
        for q in qs:
            k = 1 if q.dot(m) >= 0 else -1
            for i, v in enumerate((q.w, q.x, q.y, q.z)): acc[i] += k * v
        out = Quaternion(acc); out.normalize()
        return out
    mid = {b: mean([raw[f][b] for f in frames[:-1]]) for b in STEADY}
    midx = sum(rawloc[f].x for f in frames[:-1]) / n

    # the body at rest, to measure the lean and the head's tilt from
    rest = arm.data.bones
    rest_head = forward(W @ rest['J_Bip_C_Head'].head_local, W @ rest['J_Bip_C_Head'].tail_local)
    knee_len = {s: ((rest[f'J_Bip_{s}_LowerLeg'].head_local - rest[f'J_Bip_{s}_UpperLeg'].head_local).length,
                    (rest[f'J_Bip_{s}_Foot'].head_local - rest[f'J_Bip_{s}_LowerLeg'].head_local).length) for s in 'LR'}

    # each sole's lowest point in each frame of the clip: the body's own sole (its lowest skin under each foot at rest)
    # carried by the foot and toe bones; and each ankle's lowest, to tell a foot up off the ground
    body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.find_armature() == arm)
    bw = body.matrix_world
    sole = {}
    for s in 'LR':
        ids = {body.vertex_groups[f'J_Bip_{s}_{k}'].index: k for k in ('Foot', 'ToeBase')
               if f'J_Bip_{s}_{k}' in body.vertex_groups}
        pts = []
        for v in body.data.vertices:
            g = max((g for g in v.groups if g.group in ids), key=lambda g: g.weight, default=None)
            p = bw @ v.co
            if g and g.weight > 0.5 and p.z < 0.03: pts.append((ids[g.group], p))
        sole[s] = pts
    rest_m = {s: {k: W @ rest[f'J_Bip_{s}_{k}'].matrix_local for k in ('Foot', 'ToeBase')} for s in 'LR'}
    low = {f: {s: min((feet[f][s][k] @ rest_m[s][k].inverted() @ p).z for k, p in sole[s]) for s in 'LR'}
           for f in frames}
    ankle0 = {s: min(feet[f][s]['Foot'].translation.z for f in frames) for s in 'LR'}
    # how far into a flight each frame is: both soles' height off the ground, 1 at the highest
    both = {f: max(0.0, min(low[f].values())) for f in frames}
    air = {f: both[f] / (max(both.values()) or 1) for f in frames}
    def ease(u):
        u = max(0.0, min(1.0, u))
        return u * u * (3 - 2 * u)
    # how many frames each foot has left before it is planted again (round the loop): the reach drawn in lets go over
    # the last REACH_EASE of them, so the foot goes out to its landing smoothly, not in one frame
    plant = {s: [f for f in frames[:-1] if low[f][s] < GROUND] for s in 'LR'}
    to_plant = {s: {f: min(((p - f) % (len(frames) - 1) for p in plant[s]), default=0) for f in frames} for s in 'LR'}

    def fixes_at(fx, f):
        """FIXES for one clip at frame f: bone -> turn (and the hips' shift), eased round the loop between keys."""
        got = {}
        for b, keys in fx.items():
            ks = sorted((int(k), v) for k, v in keys.items())
            if not ks: continue
            t = (f - f0) % n
            # the keys before and after t, round the loop
            prev = max((k for k in ks if (k[0] - f0) % n <= t), key=lambda k: (k[0] - f0) % n, default=ks[-1])
            nxt = min((k for k in ks if (k[0] - f0) % n >= t), key=lambda k: (k[0] - f0) % n, default=ks[0])
            p, q = (prev[0] - f0) % n, (nxt[0] - f0) % n
            span = (q - p) % n
            u = 0 if span == 0 else ((t - p) % n) / span
            u = u * u * (3 - 2 * u)
            if b.endswith('@loc'):
                got[b] = Vector(prev[1]).lerp(Vector(nxt[1]), u)
            else:
                got[b] = eu(prev[1]).slerp(eu(nxt[1]), u)
        return got

    def pose(f, c, turns=None, full=True, fixes=None):
        """Frame f of clip c laid on the armature: the clip steadied, and with `turns` (bone -> degrees forward, found
        for the clip's back) the hips dropped and the back turned; `full`, the legs, shoulders and arms too."""
        # the clip, steadied
        for b in KEYED:
            q = raw[f][b]
            if b in STEADY:
                m = mid[b]
                q = m.slerp(q if q.dot(m) >= 0 else -q, STEADY[b])
            pbs[b].rotation_quaternion = q
        loc = rawloc[f].copy()
        loc.x = midx + (loc.x - midx) * SWAY
        pbs['J_Bip_C_Hips'].location = loc
        upd()
        if turns is None: return
        # the hips down
        h = wm('J_Bip_C_Hips'); h.translation.z -= c['drop']
        h.translation.y -= c.get('forward', 0)
        h.translation.z += c.get('loft', 0) * air[f]
        h.translation.y -= c.get('surge', 0) * air[f]
        pbs['J_Bip_C_Hips'].matrix = Wi @ h
        upd()
        # the back leaned, from the hips up, and the head lifted to look ahead
        for b, _ in BACK:
            if b in turns: turn(b, Quaternion((1, 0, 0), math.radians(turns[b])))
        if not full: return
        # the legs worked back onto the clip's footfalls: the knee kept in the plane the clip bent it in
        for s in 'LR':
            H0, K0, A = (feet[f][s][k].translation.copy() for k in ('UpperLeg', 'LowerLeg', 'Foot'))
            # set on the ground while planted, and drawn in ahead of the hips while up
            planted = 1 - ease((low[f][s] - GROUND) / GROUND)
            A.z -= low[f][s] * planted
            A.z += c.get('loft', 0) * air[f] * (1 - planted)
            up_ = ease(to_plant[s][f] / REACH_EASE)
            ahead = A.y - feet[f]['hips'].y
            if ahead < 0: A.y = feet[f]['hips'].y + ahead * (1 - (1 - c['reach']) * up_)
            L1, L2 = knee_len[s]
            H = wpos(f'J_Bip_{s}_UpperLeg')
            d = A - H
            dist = min(d.length, (L1 + L2) * 0.9995)
            nrm = d.normalized()
            n0 = (A - H0).normalized()
            pole = (K0 - H0) - (K0 - H0).dot(n0) * n0
            # (with a bias forward: a leg the clip holds nearly straight, just before it lands, gives no bend to
            # follow, and the knee flipped in across the body; Jan, of the loop's first and last frames)
            fwd = Vector((0, -1, 0)) - Vector((0, -1, 0)).dot(nrm) * nrm
            pole = pole + fwd.normalized() * 0.08
            pole = pole - pole.dot(nrm) * nrm
            pole.normalize()
            a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist)
            K = H + nrm * a + pole * math.sqrt(max(0.0, L1 * L1 - a * a))
            aim(f'J_Bip_{s}_UpperLeg', f'J_Bip_{s}_LowerLeg', K)
            aim(f'J_Bip_{s}_LowerLeg', f'J_Bip_{s}_Foot', H + nrm * dist)
            m = feet[f][s]['Foot']
            pbs[f'J_Bip_{s}_Foot'].matrix = Wi @ Matrix.LocRotScale(wpos(f'J_Bip_{s}_Foot'), m.to_quaternion(), None)
            upd()
            # the knee drawn back: a thigh in the air swung forward past KNEE_FREE keeps `knee` of the rest
            d = wpos(f'J_Bip_{s}_LowerLeg') - wpos(f'J_Bip_{s}_UpperLeg')
            ang = math.atan2(-d.y, -d.z) - math.radians(KNEE_FREE)
            if ang > 0 and c.get('knee', 1) < 1:
                turn(f'J_Bip_{s}_UpperLeg', Quaternion((1, 0, 0), ang * (1 - c['knee']) * up_))
            back = -math.atan2(-d.y, -d.z) - math.radians(HEEL_FREE)
            if back > 0 and c.get('heel', 1) < 1:
                turn(f'J_Bip_{s}_UpperLeg', Quaternion((1, 0, 0), -back * (1 - c['heel']) * (1 - planted)))
        # the collarbones drawn back, about the trunk
        up = (wpos('J_Bip_C_Neck') - wpos('J_Bip_C_Hips')).normalized()
        for s, x in (('L', 1), ('R', -1)):
            turn(f'J_Bip_{s}_Shoulder', Quaternion(up, math.radians(c['shoulders'] * x)))
        # the arms streamed back, with some of the clip's swing still in them
        chest = wm('J_Bip_C_UpperChest').to_quaternion()
        dn, ou = math.radians(c['down']), math.radians(c['out'])
        for s, x in (('L', 1), ('R', -1)):
            ua, la = f'J_Bip_{s}_UpperArm', f'J_Bip_{s}_LowerArm'
            now = (wpos(la) - wpos(ua)).normalized()
            back = Vector((x * math.sin(ou), math.cos(ou) * math.cos(dn), -math.cos(ou) * math.sin(dn)))
            swing = lerpq(arm_mid[s].rotation_difference(chest.inverted() @ now), c['swing'])
            to = chest @ (swing @ (chest.inverted() @ back))
            # (aimed from the arm at rest, out to its side, so it always rolls the same way: turned the least way from
            # wherever the clip had it, an arm swung forward flipped over and the shoulder bulged out in front)
            r0 = (W @ rest[ua].matrix_local).to_quaternion()
            d0 = (W @ rest[la].head_local - W @ rest[ua].head_local).normalized()
            want = d0.rotation_difference(to) @ r0
            m = wm(ua)
            q = m.to_quaternion().slerp(want, c['trail'])
            pbs[ua].matrix = Wi @ Matrix.LocRotScale(m.translation, q, None)
            upd()
            pbs[la].rotation_quaternion = pbs[la].rotation_quaternion.slerp(Quaternion(), c['elbow'] * c['trail'])
            upd()
        # Jan's fixes, from the top of the body down
        for b, q in (fixes or {}).items():
            if b == 'J_Bip_C_Hips@loc':
                h = wm('J_Bip_C_Hips'); h.translation += q
                pbs['J_Bip_C_Hips'].matrix = Wi @ h
                upd()
        for b in [b.name for b in arm.data.bones if b.name in (fixes or {})]:
            turn(b, fixes[b])

    def key(name, data):
        act = bpy.data.actions.get(name)
        if act: bpy.data.actions.remove(act)
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data.action = act
        for f in frames:
            for b in KEYED:
                pbs[b].rotation_quaternion = data[f][b][0]
                pbs[b].keyframe_insert('rotation_quaternion', frame=f)
            pbs['J_Bip_C_Hips'].location = data[f]['J_Bip_C_Hips'][1]
            pbs['J_Bip_C_Hips'].keyframe_insert('location', frame=f)
        arm.animation_data.action = None
        return act

    def pace(data):
        """How fast a planted foot goes back under the hips (m/s): each foot's slope while it is on the ground."""
        fps = sc.render.fps / sc.render.fps_base
        out = []
        for s in 'LR':
            ys, zs = [], []
            for f in frames:
                for b in KEYED: pbs[b].rotation_quaternion = data[f][b][0]
                pbs['J_Bip_C_Hips'].location = data[f]['J_Bip_C_Hips'][1]
                upd()
                p = (W @ pbs[f'J_Bip_{s}_ToeBase'].matrix).translation
                ys.append(p.y); zs.append(p.z)
            low = min(zs)
            span = [ys[i + 1] - ys[i] for i in range(n) if zs[i] < low + 0.03 and zs[i + 1] < low + 0.03]
            if span: out.append(sum(span) / len(span) * fps)
        return sum(out) / len(out) if out else 0.0

    def snap():
        return {b: (pbs[b].rotation_quaternion.copy(), pbs[b].location.copy()) for b in KEYED}

    report = []
    for name in only:
        c = CLIPS[name]
        # the back's turns, measured on the clip and found once for the loop, joint by joint from the hips up
        def seg(b, child):
            if child: return forward(wpos(b), wpos(child))
            m = wm(b)
            return forward(m.translation, m @ Vector((0, rest[b].length, 0)))
        want = {'J_Bip_C_Neck': c['lean'] * c['neck'], 'J_Bip_C_Head': rest_head + c['lean'] * c['look']}
        turns = {}
        for b, child in BACK:
            got = []
            for f in frames[:-1]:
                pose(f, c, turns, full=False)
                got.append(seg(b, child))
            turns[b] = want.get(b, c['lean']) - sum(got) / len(got)
        global arm_mid
        arm_mid = {}
        dirs = {'L': [], 'R': []}
        for f in frames[:-1]:
            pose(f, c, turns, full=False)
            chest = wm('J_Bip_C_UpperChest').to_quaternion().inverted()
            for s in 'LR':
                dirs[s].append(chest @ (wpos(f'J_Bip_{s}_LowerArm') - wpos(f'J_Bip_{s}_UpperArm')).normalized())
        for s in 'LR':
            arm_mid[s] = sum(dirs[s], Vector()).normalized()  # where the arm points on the mean, in the chest's frame
        scripted, fixed = {}, {}
        for f in frames:
            pose(f, c, turns)
            scripted[f] = snap()
            if FIXES.get(name):
                pose(f, c, turns, fixes=fixes_at(FIXES[name], f))
            fixed[f] = snap()
        key(f'{name} (scripted)', scripted)
        act = key(name, fixed)
        p = pace(fixed)
        act['pace'] = p
        trunk = []
        for f in frames[:-1]:
            for b in KEYED: pbs[b].rotation_quaternion = fixed[f][b][0]
            pbs['J_Bip_C_Hips'].location = fixed[f]['J_Bip_C_Hips'][1]
            upd()
            trunk.append(forward(wpos('J_Bip_C_Hips'), wpos('J_Bip_C_Neck')))
        report.append(f'{name}: frames {f0}-{f1} at {sc.render.fps} fps, hips to neck {sum(trunk) / len(trunk):.1f} deg, '
                      f'turns {", ".join(f"{b[8:]} {t:.1f}" for b, t in turns.items())}, pace {p:.2f} m/s')
    src_p = pace({f: {b: (raw[f][b], rawloc[f]) for b in KEYED} for f in frames})
    report.append(f'{SOURCE} as played for it: pace {src_p:.2f} m/s')
    bpy.data.actions.remove(src_act)
    return report, f0, f1


def main():
    argv = sys.argv[sys.argv.index('--') + 1:]
    clips_glb, out = argv[0], argv[1]
    only = argv[2].split(',') if len(argv) > 2 else list(CLIPS)
    report, ranges = [], {}
    for name in only:
        r, f0, f1 = build(name, clips_glb)
        report += r
        ranges[name] = (f0, f1)
    arm = bpy.data.objects['Armature']
    sc = bpy.context.scene
    play = bpy.data.actions[only[0]]
    arm.animation_data.action = play
    if arm.animation_data.action_slot is None and play.slots:  # (Blender 5: an action plays through a slot)
        arm.animation_data.action_slot = play.slots[0]
    f0, f1 = ranges[only[0]]
    sc.frame_start, sc.frame_end = f0, f1 - 1  # (f1 is f0 again: played as a loop, the last frame is not shown twice)
    sc.frame_set(f0)
    bpy.ops.wm.save_as_mainfile(filepath=out)
    for r in report: print('RUSH', r)
    print('RUSH saved', out)


arm_mid = {}
main()
