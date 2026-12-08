# The canyon's stone pillars, made by rule instead of bought or generated, after Jan's references in art/terrain
# (Zhangjiajie's sandstone towers). The way stylized cliffs are sculpted: one banded mass lofted up (each band set in
# or out, a groove at each bedding line, the lines rising and falling), split down its length at a joint, then
# chiselled, a trim-brush stroke at a time pressed flat, and every flat patch dissolved into one facet. Seeded, so a
# piece comes out the same every run. Some lie toppled in drums. (Walls and mesa caps made this way read as noise;
# those stay Tripo's.)
#
# Writes public/kit/dress/B_<name>.gltf: geometry only (positions, normals, indices), one mesh, its base at 0, its
# face toward +z (Blender's -y), flat shaded. With --render <dir> it also writes a contact sheet of them all.
#
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/blender/make-rocks.py
#   ... --python tools/blender/make-rocks.py -- --render <dir>
import bpy, bmesh, math, os, random, sys
from mathutils import Vector
from mathutils.kdtree import KDTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

GAP = 0.07       # the joint between two blocks
BED = 0.035      # the bedding line between two bands
CHAMFER = 0.11   # a block's chamfer, of its smallest side
JITTER = 0.07    # how far a block's corners wander, of its size


def bands(rng, high, lo, hi):
    """Band heights from the foot up, summing to `high`."""
    out, z = [], 0.0
    while z < high - 1e-6:
        h = rng.uniform(lo, hi)
        if high - z - h < lo * 0.7:
            h = high - z
        out.append((z, z + h))
        z += h
    return out


def wave(rng, amp):
    """A band boundary's rise and fall along x: Danxia's beds are never ruled straight."""
    if amp <= 0:
        return FLAT
    a, k, p = rng.uniform(amp * 0.5, amp), rng.uniform(0.25, 0.6), rng.uniform(0, 6.3)
    a2, k2 = rng.uniform(0, amp * 0.4), rng.uniform(0.9, 1.6)
    return lambda x: a * math.sin(x * k + p) + a2 * math.sin(x * k2 + p * 2)


def FLAT(x):
    return 0.0


def loft(rings):
    """One closed mass through `rings` (each a list of (x, y, z), counter-clockwise seen from above, the same count),
    capped flat at both ends."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rings[0])
    bm.faces.new(list(reversed(vs[0])))
    bm.faces.new(vs[-1])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    return bm


def cut(bm, co, no, keep_inner=True):
    """Cuts the mass by the plane through `co` facing `no`, keeps the side behind it, and closes the cut flat."""
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_outer=keep_inner, clear_inner=not keep_inner,
                           dist=1e-5)
    edges = [e for e in bm.edges if e.is_boundary]
    if edges:
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def split(bm, co, no, gap):
    """The mass in two along a joint: the plane through `co` facing `no`, each side drawn back `gap`/2 from it."""
    other = bm.copy()
    no = Vector(no).normalized()
    cut(bm, Vector(co) - no * gap / 2, no, True)
    cut(other, Vector(co) + no * gap / 2, no, False)
    return bm, other


def chisel(bm, rng, count, depth, keep_top=0.0, keep_foot=0.15, voxel=0.14, reach=(0.5, 1.5), angle=7.0,
           budget=900):
    """A sculptor's trim brush, `count` strokes: the mass remeshed dense, then a patch at a time pressed flat onto a
    plane a little in from the surface and tipped off it, then every flat patch dissolved into one facet. Returns
    the chiselled mass (the one given is used up). Tops stay flat: their strokes come in from the side."""
    me = bpy.data.meshes.new('chisel')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('chisel', me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob

    def apply(kind, **kw):
        m = ob.modifiers.new(kind, kind)
        for k, v in kw.items():
            setattr(m, k, v)
        bpy.ops.object.modifier_apply(modifier=m.name)

    apply('REMESH', mode='VOXEL', voxel_size=voxel)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    verts = list(bm.verts)
    kd = KDTree(len(verts))
    for i, v in enumerate(verts):
        kd.insert(v.co, i)
    kd.balance()
    top = max(v.co.z for v in verts)
    for _ in range(count):
        v = rng.choice(verts)
        no = v.normal.copy()
        if no.z < -0.5 or v.co.z < keep_foot:
            continue
        if keep_top and no.z > 0.7:
            no = Vector((no.x + rng.uniform(-1, 1), no.y + rng.uniform(-1, 1), 0.5))
        no = (no + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.5, 1.0))) * 0.4).normalized()
        p0 = v.co - no * rng.uniform(depth * 0.3, depth)
        for _co, i, _d in kd.find_range(v.co, rng.uniform(*reach)):
            w = verts[i]
            if w.co.z < keep_foot * 0.5 or (keep_top and w.co.z > top - 0.02 and no.z > 0.7):
                continue
            s = (w.co - p0).dot(no)
            if s > 0:
                w.co -= no * s
    bm.to_mesh(ob.data)
    bm.free()
    apply('DECIMATE', decimate_type='DISSOLVE', angle_limit=math.radians(angle))
    apply('TRIANGULATE')
    tris = len(ob.data.polygons)
    if tris > budget:
        apply('DECIMATE', decimate_type='COLLAPSE', ratio=budget / tris)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return bm


def band_profile(rng, high, lo, hi, setback, ledge=0.2):
    """The bands from the foot up: (z0, z1, set-back), a thin band now and then jutting as a ledge."""
    out = []
    for i, (z0, z1) in enumerate(bands(rng, high, lo, hi)):
        s = rng.uniform(-setback, setback)
        if i == 0:
            s = -setback  # (the foot flares)
        elif z1 - z0 < (lo + hi) / 2.3 and rng.random() < ledge * 2:
            s = -setback * rng.uniform(2.2, 3.2)
        out.append((z0, z1, s))
    if out[-1][2] < -setback:
        out[-1] = (out[-1][0], out[-1][1], 0.0)
    return out


def profile_rings(profile, ring_at, groove=0.12, edge=0.08, waves=None):
    """Rings up a banded mass: per band its own set-back, a groove at every bedding line, the lines rising and
    falling with `waves` (one per bedding line, of x)."""
    rings = []
    for i, (z0, z1, s) in enumerate(profile):
        w0 = waves[i] if waves else FLAT
        w1 = waves[i + 1] if waves else FLAT
        lo = z0 + (edge if i else 0)
        if i:
            rings.append(ring_at(z0, s + groove, w0))  # (the bedding line, a groove)
        rings.append(ring_at(lo, s, w0 if i else FLAT))
        rings.append(ring_at(z1 - (edge if i < len(profile) - 1 else 0), s, w1 if i < len(profile) - 1 else FLAT))
    return rings


def merge(into, bm):
    me = bpy.data.meshes.new('t')
    bm.to_mesh(me)
    bm.free()
    into.from_mesh(me)
    bpy.data.meshes.remove(me)


def column_rings(rng, high, radius, lo, hi, taper, lean, n=12, setback=0.18, ledges=0.2, wobble=0.28, bend=0.0,
                 shift=0.1, squash=0.15):
    """Rings up a banded column: a lumpy outline, each band set in or out, slid off-centre (`shift`, of the radius)
    and squashed one way or the other (`squash`), so no two bands sit square on each other."""
    base = [(math.cos(2 * math.pi * k / n), math.sin(2 * math.pi * k / n), rng.uniform(1 - wobble, 1 + wobble))
            for k in range(n)]
    prof = band_profile(rng, high, lo, hi, setback, ledges)
    waves = [FLAT] + [wave(rng, 0.25) for _ in prof[1:]] + [FLAT]
    slide = [(rng.uniform(-shift, shift) * radius, rng.uniform(-shift, shift) * radius,
              rng.uniform(1 - squash, 1 + squash)) for _ in prof]

    def ring_at(z, s, w):
        i = next((k for k, (z0, z1, _s) in enumerate(prof) if z <= z1 + 1e-6), len(prof) - 1)
        sx, sy, q = slide[i]
        r = radius * (1 - taper * z / high) * (1 - s)
        dx = lean * z + bend * math.sin(math.pi * z / high) + sx
        return [(c * r * k * q + dx, sn * r * k / q + sy, z + w(c * radius)) for c, sn, k in base]

    return profile_rings(prof, ring_at, groove=0.14, waves=waves)


CHISEL = dict(reach=(0.8, 1.8), voxel=0.13)


def pillar(seed, split_wide=0.0, lean=0.0, high=12.0, radius=2.4, cuts=80, taper=0.12, bend=0.0, broken=0.0):
    """A Zhangjiajie pillar: tall, banded, cracked down its length (wide open in two, when `split_wide`), leaning,
    crooked (`bend`), or its crown snapped off at a slant (`broken`, how steep)."""
    rng = random.Random(seed)
    bm = loft(column_rings(rng, high, radius, 0.9, 2.4, taper, lean, bend=bend))
    ang = rng.uniform(0, math.pi)
    no = (math.cos(ang), math.sin(ang), rng.uniform(-0.05, 0.05))
    a, b = split(bm, (rng.uniform(-0.3, 0.3), 0, high / 2), no, 0.08 + split_wide)
    if split_wide:
        cut(b, Vector((0, 0, high * rng.uniform(0.75, 0.88))), Vector((rng.uniform(-0.2, 0.2), 0, 1)), True)
    if broken:
        tip = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)).normalized() * broken + Vector((0, 0, 1))
        at = Vector((lean * high, 0, high * rng.uniform(0.86, 0.93)))
        for p in (a, b):
            cut(p, at, tip, True)
    out = bmesh.new()
    for p in (a, b):
        p = chisel(p, rng, cuts // 2, 0.3, keep_top=high, budget=1100, **CHISEL)
        merge(out, p)
    return out


def stack(seed, masses, cuts=50):
    """Columns standing on one another or side by side, each (x, y, foot, high, radius, taper): a pillar stepping in
    off a broad foot, or two shafts off one plinth."""
    rng = random.Random(seed)
    out = bmesh.new()
    for x, y, z0, high, radius, taper in masses:
        bm = loft(column_rings(rng, high, radius, 0.9, 2.4, taper, 0.0))
        for v in bm.verts:
            v.co += Vector((x, y, z0))
        p = chisel(bm, rng, cuts, 0.3, keep_top=z0 + high, budget=1000, **CHISEL)
        merge(out, p)
    return out


def fallen(seed, length=14.0, radius=2.4, pieces=3, cuts=90):
    """A pillar toppled: lying along x, broken where it landed into `pieces` drums that slewed apart, sunk into the
    ground to a flat foot."""
    rng = random.Random(seed)
    bm = loft(column_rings(rng, length, radius, 0.9, 2.4, 0.12, 0.0))
    for v in bm.verts:
        x, y, z = v.co
        v.co = Vector((z - length / 2, y, x + radius))
    parts, at = [bm], -length / 2
    for k in range(pieces - 1):
        at += length / pieces * rng.uniform(0.8, 1.2)
        last = parts.pop()
        no = (1.0, rng.uniform(-0.35, 0.35), rng.uniform(-0.3, 0.3))
        parts += list(split(last, (at, 0, radius), no, rng.uniform(0.3, 0.9)))
    out = bmesh.new()
    sink = radius * rng.uniform(0.25, 0.4)
    for k, p in enumerate(parts):
        # (each drum slewed a little where it came to rest, and sunk)
        cx = sum(v.co.x for v in p.verts) / max(1, len(p.verts))
        turn = rng.uniform(-0.25, 0.25)
        c, sn = math.cos(turn), math.sin(turn)
        dy, dz = rng.uniform(-0.5, 0.5), rng.uniform(-0.3, 0.2)
        for v in p.verts:
            x, y = v.co.x - cx, v.co.y
            v.co = Vector((cx + x * c - y * sn, x * sn + y * c + dy, v.co.z + dz))
        cut(p, Vector((0, 0, sink)), Vector((0, 0, -1)), True)
        for v in p.verts:
            v.co.z -= sink
        p = chisel(p, rng, cuts // pieces, 0.3, budget=900, **CHISEL)
        merge(out, p)
    return out


PIECES = {
    'B_pillar_a': lambda: pillar(41),
    'B_pillar_b': lambda: pillar(53, split_wide=0.6, radius=2.9),
    'B_pillar_c': lambda: pillar(67, lean=0.09, high=11),
    'B_pillar_d': lambda: pillar(101, high=8, radius=3.4, taper=0.08),                   # stout
    'B_pillar_e': lambda: pillar(113, high=15, radius=1.9, taper=0.18),                  # slender
    'B_pillar_f': lambda: pillar(127, high=13, radius=2.5, taper=0.5),                   # a spire
    'B_pillar_g': lambda: pillar(139, high=12, radius=2.4, bend=1.1),                    # crooked
    'B_pillar_h': lambda: pillar(151, high=11, radius=2.7, broken=0.7),                  # crown snapped off
    'B_pillar_i': lambda: stack(163, [(0, 0, 0, 4.5, 3.6, 0.1), (0.4, -0.3, 4.2, 8.5, 2.1, 0.12)]),  # stepped
    'B_pillar_j': lambda: stack(179, [(0, 0, 0, 3.5, 4.2, 0.1), (-1.7, 0.4, 3.2, 9.5, 1.8, 0.14),
                                      (1.9, -0.3, 3.2, 7.0, 1.6, 0.14)]),                # twins off one plinth
    'B_fallen_a': lambda: fallen(191),
    'B_fallen_b': lambda: fallen(203, length=11, radius=2.0, pieces=2),
    'B_fallen_c': lambda: fallen(211, length=17, radius=2.8, pieces=4),
}


def to_object(name, bm):
    # (its base at 0 and its middle on the origin across x and y)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    z0 = min(v.co.z for v in bm.verts)
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    for v in bm.verts:
        v.co -= Vector((cx, cy, z0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = False
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


bpy.ops.wm.read_factory_settings(use_empty=True)
made = []
for name, build in PIECES.items():
    ob = to_object(name, build())
    made.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.gltf'), export_format='GLTF_SEPARATE',
                              use_selection=True, export_materials='NONE', export_texcoords=False, export_yup=True,
                              export_apply=True)
    d = ob.dimensions
    print('made', name, tris(ob), 'tris', 'size %.1f x %.1f x %.1f' % (d.x, d.y, d.z))

if '--render' in ARGS:
    out_dir = ARGS[ARGS.index('--render') + 1]
    sc = bpy.context.scene
    # (side by side, at their own sizes)
    x = 0.0
    for ob in made:
        ob.location.x = x + ob.dimensions.x / 2
        x += ob.dimensions.x + 3
    mid = x / 2
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'SINGLE'
    sh.single_color = (0.62, 0.6, 0.58)
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.show_shadows = True
    sc.world = bpy.data.worlds.new('w')
    sc.render.resolution_x, sc.render.resolution_y = 2400, 900
    for tag, pitch, yaw in (('front', 10, 0), ('three-quarter', 28, 35), ('game', 50, 0)):
        cam = bpy.data.objects.new(tag, bpy.data.cameras.new(tag))
        sc.collection.objects.link(cam)
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = x * 1.02
        p, y_ = math.radians(pitch), math.radians(yaw)
        d = 200
        cam.location = (mid + math.sin(y_) * d * math.cos(p), -math.cos(y_) * d * math.cos(p), 7 + d * math.sin(p))
        cam.rotation_euler = (math.pi / 2 - p, 0, y_)
        cam.data.clip_end = 1000
        sc.camera = cam
        sc.render.filepath = os.path.join(out_dir, 'rocks-' + tag + '.png')
        bpy.ops.render.render(write_still=True)
        print('rendered', sc.render.filepath)
