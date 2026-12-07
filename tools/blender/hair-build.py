# Builds a hairstyle on a base body (base-import.py's, resting in a T-pose, facing -Y) out of locks: a scalp cap
# under everything, then tapered locks swept over it, the way stylised games build hair (a shell of big locks, a
# few loose strands, bone chains for the long parts). Nothing is sculpted: every lock is a path found on the head by
# casting rays from inside it, so one style fits any body whose head it is cast on.
#   blender -b <body.blend> -P tools/blender/hair-build.py -- <style> [out.blend]
# Styles are data (STYLES below). Each lock's path is in the head's own terms: a direction from the head's centre,
# as azimuth (0 at the face, + to the body's left, 180 at the back) and elevation (0 level, 90 straight up).
import bpy, bmesh, sys, math, random
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
STYLE = argv[0] if argv else 'half-up-bun'
OUT = argv[1] if len(argv) > 1 else None

HAIR = (0.045, 0.035, 0.032, 1)  # near black, a little warm
SHADE = (0.02, 0.016, 0.015, 1)  # the cap under the locks
PIN = (0.62, 0.48, 0.22, 1)      # gold
JADE = (0.25, 0.55, 0.42, 1)

STYLES = {
    # The upper hair gathered to a coiled bun on the crown, held by a long pin; the rest hanging down the back to
    # the waist; two loose locks at each temple framing the face.
    'half-up-bun': {
        'bun': {'az': 180, 'el': 70, 'radius': 0.044, 'height': 0.056, 'turns': 1.7},
        'pin': {'length': 0.20, 'radius': 0.0028, 'tilt': 18},
        'hang_to': 0.60,     # how far down the back the long hair falls, as a share of the body's height
        'temple': 2,         # loose locks each side
        'part_el': 22,       # where the hanging hair parts from the gathered, at the back
        'clumps': 18,        # clumps round the gathered hair
        'hang_clumps': 8,    # clumps across the long hair
        'chains': (-0.8, -0.4, 0.0, 0.4, 0.8),  # the long hair's bone chains, across it (-1 the body's right)
        'seed': 7,
    },
}


def body_parts():
    arm = bpy.data.objects['Armature']
    body = bpy.data.objects['Body']
    return arm, body


def head_frame(arm, body):
    """The head's centre and size, from the vertices the head bone moves."""
    g = body.vertex_groups['J_Bip_C_Head'].index
    pts = [body.matrix_world @ v.co for v in body.data.vertices
           if any(e.group == g and e.weight > 0.5 for e in v.groups)]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    top = hi.z
    size = hi - lo
    # the skull's centre: halfway across, a little behind halfway front to back, about a skull's radius under the top
    c = Vector(((lo.x + hi.x) / 2, lo.y + size.y * 0.55, top - size.x * 0.58))
    return c, size, top


def direction(az, el):
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


class Head:
    def __init__(self, arm, body):
        dg = bpy.context.evaluated_depsgraph_get()
        self.bvh = BVHTree.FromObject(body, dg)
        self.c, self.size, self.top = head_frame(arm, body)
        self.height = max(v.z for v in (body.matrix_world @ w.co for w in body.data.vertices))

    def surface(self, az, el, off=0.0):
        d = direction(az, el)
        # cast from outside in, so the first hit is the outer skin (ears and all)
        o = self.c + d * 0.4
        hit, n, i, dist = self.bvh.ray_cast(o, -d, 0.5)
        if hit is None:
            hit = self.c + d * self.size.x * 0.55
        return hit + d * off, d

    def back_y(self, x, z):
        """Where the body's back is at (x, z), seen from behind."""
        hit = self.bvh.ray_cast(Vector((x, 0.6, z)), Vector((0, -1, 0)), 1.2)[0]
        return hit.y if hit is not None else None


def hairline(az):
    """The hairline's elevation round the head: high at the brow, over the ears, low at the nape."""
    a = abs(((az + 180) % 360) - 180)
    keys = [(0, 33), (22, 28), (42, 16), (62, 2), (74, -4), (88, 8), (105, 4), (125, -18), (150, -32), (180, -38)]
    for (a0, e0), (a1, e1) in zip(keys, keys[1:]):
        if a <= a1:
            t = (a - a0) / (a1 - a0)
            t = t * t * (3 - 2 * t)
            return e0 + (e1 - e0) * t
    return keys[-1][1]


# ---- mesh building ------------------------------------------------------------------------------------------------

class Builder:
    def __init__(self):
        self.verts, self.faces, self.mats, self.region, self.fall = [], [], [], [], []

    def add(self, vs, fs, mat, region, fall=None):
        base = len(self.verts)
        self.verts += vs
        self.region += [region] * len(vs)
        self.fall += fall or [None] * len(vs)  # (across, down) on the long hair: what its bones are found by
        for f in fs:
            self.faces.append([base + i for i in f])
            self.mats.append(mat)

    def lock(self, path, ups, width, thick, mat=0, region='scalp', taper=(1.0, 0.25), sides=6, root_cap=True,
             root=0.0):
        """A lock swept along `path`: a lens-shaped section `width` across and `thick` through, its flat side
        facing `ups` (one per point, usually away from the head), narrowing from taper[0] to taper[1] and to a point
        at the tip."""
        n = len(path)
        prof = [(math.cos(2 * math.pi * k / sides), math.sin(2 * math.pi * k / sides)) for k in range(sides)]
        vs = []
        for i, p in enumerate(path):
            t = i / (n - 1)
            tan = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
            up = (ups[i] - tan * ups[i].dot(tan)).normalized()
            side = tan.cross(up).normalized()
            s = taper[0] + (taper[1] - taper[0]) * t
            if t > 0.8:  # to a point
                s *= max(0.08, 1 - (t - 0.8) / 0.2 * 0.92)
            if root and t < root:  # grows out of the skin: thin at the root
                r = t / root
                s *= 0.35 + 0.65 * r * (2 - r)
            for (cx, cy) in prof:
                # a lens: full width at the edges, thick in the middle
                vs.append(p + side * (cx * width * 0.5 * s) + up * (cy * thick * 0.5 * (0.35 + 0.65 * s)))
        fs = []
        for i in range(n - 1):
            for k in range(sides):
                a, b = i * sides + k, i * sides + (k + 1) % sides
                fs.append([a, b, b + sides, a + sides])
        if root_cap:
            fs.append(list(range(sides))[::-1])
        fs.append([(n - 1) * sides + k for k in range(sides)])
        self.add(vs, fs, mat, region)
        if root:  # a lock's root ring is sunk under the shell, into the scalp, by design (hair-check.py knows it)
            n0 = len(self.region) - len(vs)
            for k in range(sides):
                self.region[n0 + k] = region + '-root'

    def object(self, name, materials):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        for f, m in zip(me.polygons, self.mats):
            f.material_index = m
        for m in materials:
            me.materials.append(m)
        me.shade_smooth()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def material(name, rgba):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = rgba
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = rgba
    bsdf.inputs['Roughness'].default_value = 0.6
    return m


def smooth(pts, k=2):
    for _ in range(k):
        pts = [pts[0]] + [(pts[i - 1] + pts[i] * 2 + pts[i + 1]) / 4 for i in range(1, len(pts) - 1)] + [pts[-1]]
    return pts


# ---- the style ----------------------------------------------------------------------------------------------------

def build(style_name):
    st = STYLES[style_name]
    rnd = random.Random(st['seed'])
    arm, body = body_parts()
    head = Head(arm, body)
    B = Builder()
    # material names: the game's wardrobe and fig3d-vrm.py know hair by `_HAIR`; the pin is an ornament (`_ACC`)
    tag = ''.join(w.capitalize() for w in style_name.split('-'))
    mats = [material(f'{tag}_HAIR', HAIR), material(f'{tag}_Shade_HAIR', SHADE), material(f'{tag}_Pin_ACC', PIN),
            material(f'{tag}_Jade_ACC', JADE)]

    bun = st['bun']
    bun_base, bun_axis = head.surface(bun['az'], bun['el'], 0.004)
    bun_dir = direction(bun['az'], bun['el'])

    def ridge(u, n, phase=0.0):
        """1 on a clump's crown, 0 in the groove between two clumps."""
        return (0.5 + 0.5 * math.cos(2 * math.pi * (u * n + phase))) ** 0.7

    def backness(az):
        """0 round the face and over the ears, 1 at the back, where the long hair hangs from under the gathered."""
        a = abs(((az + 180) % 360) - 180)
        t = max(0.0, min(1.0, (a - 95) / 40))
        return t * t * (3 - 2 * t)

    def shell_start(az):
        return hairline(az) + (st['part_el'] - hairline(az)) * backness(az)

    def slerp_dir(d0, d1, t):
        return (Quaternion().slerp(d0.rotation_difference(d1), t) @ d0).normalized()

    def on_head(d, off):
        az = math.degrees(math.atan2(d.x, -d.y))
        el = math.degrees(math.asin(max(-1, min(1, d.z))))
        return head.surface(az, el, off)

    # The gathered hair: one shell from the hairline (and, at the back, the part) to the bun's rim, a clump of
    # hair rising as a soft ridge every few centimetres, the grooves between them running into the bun.
    NA, NR = 64, 14
    rim = (bun['radius'] * 0.75) / (bun_base - head.c).length
    grid = []
    for i in range(NA):
        az0 = -180 + 360 * i / NA
        bk = backness(az0)
        # at the back the gathered hair ends over the hanging hair in the points of its clumps
        d0 = direction(az0, shell_start(az0) - 7 * bk * ridge(i / NA, st['clumps']))
        ang = d0.angle(bun_dir)
        d1 = slerp_dir(bun_dir, d0, min(1.0, rim / max(ang, 1e-4)))
        lip = 0.0015 + 0.007 * bk
        col = []
        for j in range(NR + 1):
            t = j / NR
            te = 1 - (1 - t) ** 1.4
            g = min(1.0, t / 0.14)
            g = g * (2 - g)
            r = ridge(i / NA, st['clumps']) * (1 - 0.7 * t)
            off = lip + (0.0065 + 0.0055 * r + 0.006 * t - lip) * g
            col.append(on_head(slerp_dir(d0, d1, te), off)[0])
        grid.append(col)
    vs = [grid[i][j] for i in range(NA) for j in range(NR + 1)]
    fs = []
    for i in range(NA):
        i2 = (i + 1) % NA
        for j in range(NR):
            fs.append([i * (NR + 1) + j, i2 * (NR + 1) + j, i2 * (NR + 1) + j + 1, i * (NR + 1) + j + 1])
    B.add(vs, fs, 0, 'scalp')

    # The bun: one thick lock coiled round the axis, narrowing as it rises.
    ax = bun_axis
    ref = Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((0, 1, 0))
    u = ax.cross(ref).normalized()
    v = ax.cross(u).normalized()
    pts, ups = [], []
    N = 40
    for k in range(N):
        t = k / (N - 1)
        a = 2 * math.pi * bun['turns'] * t
        r = bun['radius'] * (1 - 0.45 * t)
        p = bun_base + ax * (bun['height'] * t * 0.8) + (u * math.cos(a) + v * math.sin(a)) * r
        pts.append(p)
        ups.append((u * math.cos(a) + v * math.sin(a) + ax * 0.6).normalized())
    k = bun['radius'] / 0.034
    B.lock(pts, ups, 0.030 * k, 0.020 * k, 0, 'bun', taper=(1.0, 0.7))
    # its core, so the coil has no hole
    core = [bun_base + ax * (bun['height'] * t) for t in (0, 0.3, 0.6, 0.85)]
    B.lock(core, [u] * len(core), 0.034 * k, 0.034 * k, 0, 'bun', taper=(1.0, 0.75), sides=8)

    # The pin through the bun, across the head, tilted.
    pin = st['pin']
    pd = (Quaternion(ax, math.radians(pin['tilt'])) @ Vector((1, 0, 0))).normalized()
    pd = (pd - ax * pd.dot(ax)).normalized()
    mid = bun_base + ax * bun['height'] * 0.45
    a0, a1 = mid - pd * pin['length'] * 0.45, mid + pd * pin['length'] * 0.55
    seg = [a0.lerp(a1, t / 6) for t in range(7)]
    B.lock(seg, [ax] * 7, pin['radius'] * 2, pin['radius'] * 2, 2, 'pin', taper=(0.8, 1.0), sides=6)
    # a jade bead at its head
    bead = a1 + pd * 0.006
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.008)
    B.add([bead + vv.co for vv in bm.verts], [[vv.index for vv in f.verts] for f in bm.faces], 3, 'pin')
    bm.free()

    # The long hair: a thick sheet from under the gathered hair at the back, down over the nape and falling down
    # the back, clear of it, clumped like the shell above and ending in the clumps' points, the middle longest.
    z_base = head.height * (1 - st['hang_to'])
    NC, NH, NF = 40, 6, 18
    ch = st['hang_clumps']
    outer, inner = [], []
    hang, fall = [], []
    for i in range(NC + 1):
        f = i / NC * 2 - 1                       # +1 the body's left .. -1 its right
        u = i / NC
        az = 180 - f * 62
        r = ridge(u, ch, 0.5)
        edge = min(1.0, (1 - abs(f)) / 0.15)    # the sheet thins to its sides
        n_up = (0.002 + 0.005 * r) * (0.3 + 0.7 * edge)  # the clump's crown stands out of the sheet
        el0 = shell_start(az) + 8
        el1 = hairline(az) + 10
        pts, nrm = [], []
        for j in range(NH):
            t = j / (NH - 1)
            p, d = head.surface(az, el0 + (el1 - el0) * t, 0.0055 + 0.0065 * t)
            pts.append(p)
            nrm.append(d)
        top = pts[-1]
        z_end = z_base + 0.07 * abs(f) ** 1.5 + 0.06 * (1 - r)
        spread = 1.0 + 0.3 * abs(f)
        y = top.y
        zs = [top.z + (z_end - top.z) * (j / NF) for j in range(1, NF + 1)]
        zz = top.z
        for z in zs:
            # fall in small steps, pushed out by whatever of the back is in the way
            while zz > z:
                zz = max(z, zz - 0.01)
                t = (top.z - zz) / max(1e-4, top.z - z_base)
                x = top.x * (1 + (spread - 1) * min(1, t * 2.0))
                y -= 0.10 * 0.01
                by = head.back_y(x, zz)
                if by is not None:
                    y = max(y, by + 0.024)
            pts.append(Vector((x, y, z)))
            nrm.append(Vector((x * 0.8, 1, 0)).normalized())
        pts = pts[:NH] + smooth(pts[NH - 1:], 2)[1:]
        n = len(pts)
        oc, ic = [], []
        fall.append([(f, (j - NH + 1) / NF if j >= NH - 1 else -1.0) for j in range(len(pts))])
        for j, (p, d) in enumerate(zip(pts, nrm)):
            s = 1.0 if j < n * 0.75 else max(0.12, 1 - (j - n * 0.75) / (n * 0.25))   # thin to the ends
            oc.append(p + d * n_up * s)
            th = 0.005 if j >= NH else 0.003  # thinner where it lies on the scalp, under the gathered hair
            ic.append(p - d * th * s * (0.3 + 0.7 * edge))
        outer.append(oc)
        inner.append(ic)
        hang.append(pts)
    R = NH + NF
    vs = [q for c in outer for q in c] + [q for c in inner for q in c]
    off = (NC + 1) * R
    fs = []
    for i in range(NC):
        for j in range(R - 1):
            a0, a1 = i * R + j, (i + 1) * R + j
            fs.append([a0, a0 + 1, a1 + 1, a1])                       # outer, facing away from the back
            fs.append([off + a0, off + a1, off + a1 + 1, off + a0 + 1])  # inner, facing the back
        # the ends
        a0, a1 = i * R + R - 1, (i + 1) * R + R - 1
        fs.append([a0, a0 + off, a1 + off, a1][::-1])
    for i, sgn in ((0, 1), (NC, -1)):  # the sides
        for j in range(R - 1):
            a0 = i * R + j
            q = [a0, a0 + 1, off + a0 + 1, off + a0]
            fs.append(q if sgn > 0 else q[::-1])
    fl = [q for c in fall for q in c]
    B.add(vs, [q[::-1] for q in fs], 0, 'hang', fl + fl)  # (wound the other way round: columns run right to left)

    # Loose locks at the temples, in front of the ears, down to the jaw.
    for sgn in (1, -1):
        for k in range(st['temple']):
            az = sgn * (48 + 12 * k)  # in front of the ear, clear of it
            el = hairline(az) + 8
            p0, d0 = head.surface(az, el, 0.012)
            pts, ups = [p0], [d0]
            p = p0.copy()
            out = Vector((sgn, -0.25, 0)).normalized()
            fwd = Vector((0, -1, 0))
            for i in range(1, 14):
                wave = math.sin(i / 13 * math.pi * 1.5 + k) * 0.0015
                p = p + Vector((0, 0, -0.0135)) + out * (0.003 if i < 4 else 0.0008) + fwd * wave
                # stay outside the face and ears
                q = p.copy()
                hit = head.bvh.find_nearest(q)
                if hit[0] is not None and hit[3] < 0.016:
                    p = hit[0] + (q - hit[0]).normalized() * 0.016
                pts.append(p.copy())
                ups.append(out)
            B.lock(smooth(pts, 2), ups, 0.028 - 0.007 * k, 0.0045, 0, 'temple', taper=(1.0, 0.5), root=0.3)

    ob = B.object('Hair', mats)
    ob['hair_style'] = style_name
    ob['hair_region'] = ','.join(sorted(set(B.region)))
    # remember each vertex's region in an attribute, for the rig
    regions = sorted(set(B.region))
    at = ob.data.attributes.new('hair_region', 'INT', 'POINT')
    for i, r in enumerate(B.region):
        at.data[i].value = regions.index(r)
    ob['hair_regions'] = regions
    ob['hair_nh'] = NH
    return ob, head, hang, B.fall


# ---- the rig ------------------------------------------------------------------------------------------------------

def resample(pts, n):
    """n points evenly along a polyline."""
    d = [0.0]
    for a, b in zip(pts, pts[1:]):
        d.append(d[-1] + (b - a).length)
    out = []
    for k in range(n):
        t = d[-1] * k / (n - 1)
        i = max(1, next((i for i in range(1, len(d)) if d[i] >= t), len(d) - 1))
        f = (t - d[i - 1]) / max(1e-9, d[i] - d[i - 1])
        out.append(pts[i - 1].lerp(pts[i], f))
    return out


def rig(ob, hang, fall, st):
    """Everything on the head bone, but the long hair, which hangs from chains of its own bones under the head
    (J_Sec_Hair<n>_0<k>, as VRoid names its hair's): the middle, the left and the right, a few bones each, so it can
    sway later (the game's spring bones); the wardrobe hangs bones a piece brings under the nearest bone the body has.
    A vertex of the long hair takes the chains on either side of it, across, and the two bones round it, down."""
    arm = bpy.data.objects['Armature']
    nh = ob['hair_nh']
    NB = st.get('chain_bones', 5)
    across = st.get('chains', (-0.55, 0.0, 0.55))   # where the chains hang, -1 the body's right .. +1 its left
    nc = len(hang) - 1
    # the chains: down the middle of the column each hangs at, from where the hair leaves the head to its end
    chains = []
    for n, f in enumerate(across):
        col = hang[round((f + 1) / 2 * nc)]
        top = col[nh - 1]
        chains.append((f, resample(col[nh - 1:], NB + 1)))
    # numbered as VRoid numbers its hair: the middle 1, then outwards, the body's left before its right
    order = sorted(range(len(across)), key=lambda c: (round(abs(across[c]), 3), -across[c]))
    names = {c: k + 1 for k, c in enumerate(order)}
    # bones, in edit mode
    for o in bpy.context.view_layer.objects:
        o.select_set(o == arm)
    bpy.context.view_layer.objects.active = arm

    def mode(m):  # (with the armature named, so it also runs from the MCP after a file is opened)
        win = bpy.context.window_manager.windows[0] if bpy.context.window_manager.windows else None
        with bpy.context.temp_override(window=win, object=arm, active_object=arm):
            bpy.ops.object.mode_set(mode=m)
    mode('EDIT')
    eb = arm.data.edit_bones
    for b in [b for b in eb if b.name.startswith('J_Sec_Hair')]:
        eb.remove(b)
    inv = arm.matrix_world.inverted()
    bone_names = []
    for c, (f, pts) in enumerate(chains):
        parent = eb['J_Bip_C_Head']
        row = []
        for k in range(NB):
            b = eb.new(f'J_Sec_Hair{names[c]}_{k + 1:02d}')
            b.head, b.tail = inv @ pts[k], inv @ pts[k + 1]
            b.roll = 0
            b.parent = parent
            b.use_connect = k > 0
            parent = b
            row.append(b.name)
        bone_names.append(row)
    mode('OBJECT')
    # weights
    ob.parent = arm
    mod = ob.modifiers.get('Armature') or ob.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    ob.vertex_groups.clear()
    vg = {'J_Bip_C_Head': ob.vertex_groups.new(name='J_Bip_C_Head')}
    for row in bone_names:
        for n in row:
            vg[n] = ob.vertex_groups.new(name=n)
    zs = [[p.z for p in pts] for f, pts in chains]

    def along(c, z):
        """Where height z falls along chain c, in bones (0 at its root, NB at its end)."""
        Z = zs[c]
        if z >= Z[0]:
            return 0.0
        for k in range(NB):
            if z >= Z[k + 1]:
                return k + (Z[k] - z) / (Z[k] - Z[k + 1])
        return float(NB) - 1e-6

    def down(c, pos):
        """Weights over the head and chain c's bones at `pos` along it: each bone blended with the next near
        their joint, so the hair bends there smoothly."""
        k = min(NB - 1, int(pos))
        fr = pos - k
        w = {}
        me = bone_names[c][k]
        prev = bone_names[c][k - 1] if k > 0 else 'J_Bip_C_Head'
        nxt = bone_names[c][k + 1] if k < NB - 1 else None
        wp = 0.5 * (1 - fr / 0.35) if fr < 0.35 else 0.0
        wn = 0.5 * (fr - 0.65) / 0.35 if (fr > 0.65 and nxt) else 0.0
        w[prev] = wp
        w[me] = 1 - wp - wn
        if nxt:
            w[nxt] = wn
        return w

    for i, v in enumerate(ob.data.vertices):
        fl = fall[i]
        if fl is None or fl[1] < 0:
            vg['J_Bip_C_Head'].add([i], 1.0, 'REPLACE')
            continue
        f, s = fl
        # across: the chains either side
        if f <= across[0]:
            mix = [(0, 1.0)]
        elif f >= across[-1]:
            mix = [(len(across) - 1, 1.0)]
        else:
            c = next(c for c in range(len(across) - 1) if across[c] <= f <= across[c + 1])
            t = (f - across[c]) / (across[c + 1] - across[c])
            mix = [(c, 1 - t), (c + 1, t)]
        w = {}
        z = (ob.matrix_world @ v.co).z
        for c, wc in mix:
            for n, x in down(c, along(c, z)).items():
                w[n] = w.get(n, 0) + x * wc
        for n, x in w.items():
            if x > 1e-4:
                vg[n].add([i], x, 'REPLACE')
    print('rig:', ', '.join(r[0][:-3] + f'_01..{NB:02d}' for r in bone_names), 'under J_Bip_C_Head')
    return bone_names


if __name__ == '__main__' or True:
    old = bpy.data.objects.get('Hair')
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    ob, head, hang, fall = build(STYLE)
    rig(ob, hang, fall, STYLES[STYLE])
    print(f'{STYLE}: {len(ob.data.vertices)} vertices, {sum(len(p.vertices) - 2 for p in ob.data.polygons)} triangles')
    if OUT:
        bpy.ops.wm.save_as_mainfile(filepath=OUT)
