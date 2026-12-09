# The canyon's stone pillars, made by rule instead of bought or generated, after Jan's references in art/terrain
# (Zhangjiajie's sandstone towers). Finished the way the stylized rocks in the free packs (Quaternius, KayKit) are: a
# few big planes rather than many small chips, a two-segment bevel on the hard edges, and normals weighted by face
# area so each plane shades flat and the bevels carry the turn. Each band of a column is one chunky drum (a convex
# hull of jittered rings, narrower at its bedding lines so a groove shows, a corner or two knocked off flat); the
# column is split down its length at a joint. Seeded, so a piece comes out the same every run. Some lie toppled in
# drums. (Walls and mesa caps made by rule read as noise; those stay Tripo's.)
#
# Writes public/kit/dress/B_<name>.gltf: geometry only (positions, normals, indices), one mesh, its base at 0, its
# face toward +z (Blender's -y), its own normals. With --render <dir> it also writes a contact sheet of them all.
#
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/blender/make-rocks.py
#   ... --python tools/blender/make-rocks.py -- --render <dir>
import bpy, bmesh, math, os, random, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

DISSOLVE = 5.0   # degrees: faces closer to flat than this become one plane
HARD = 25.0      # degrees: edges sharper than this get the bevel
BEVEL = 0.16     # metres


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


def merge(into, bm):
    me = bpy.data.meshes.new('t')
    bm.to_mesh(me)
    bm.free()
    into.from_mesh(me)
    bpy.data.meshes.remove(me)


def drum(rng, z0, z1, radius, cx, cy, n, wobble, squash, chips):
    """One band of the column as a chunky stone: a convex hull of jittered rings, narrower at its bedding lines so a
    groove shows between it and the next, then a corner or two knocked off flat. Big planes, as the Quaternius and
    KayKit rocks have them, not many small chips."""
    h = z1 - z0
    q = rng.uniform(1 - squash, 1 + squash)
    turn = rng.uniform(0, 2 * math.pi)
    pts = []
    bev = min(0.12 * h, 0.12 * radius)
    for z, inset in ((z0, rng.uniform(0.86, 0.93)), (z0 + bev * rng.uniform(0.8, 1.4), 1.0),
                     (z1 - bev * rng.uniform(0.8, 1.4), rng.uniform(0.94, 1.04)), (z1, rng.uniform(0.86, 0.93))):
        for k in range(n):
            a = turn + 2 * math.pi * (k + rng.uniform(-0.3, 0.3)) / n
            r = radius * inset * rng.uniform(1 - wobble, 1 + wobble)
            pts.append((cx + math.cos(a) * r * q, cy + math.sin(a) * r / q, z + rng.uniform(-0.04, 0.04) * h))
    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    bmesh.ops.convex_hull(bm, input=list(bm.verts))
    for _ in range(chips):
        a = rng.uniform(0, 2 * math.pi)
        no = Vector((math.cos(a), math.sin(a), rng.uniform(-0.6, 0.8))).normalized()
        far = max((v.co - Vector((cx, cy, (z0 + z1) / 2))).dot(no) for v in bm.verts)
        co = Vector((cx, cy, (z0 + z1) / 2)) + no * (far - radius * rng.uniform(0.12, 0.3))
        cut(bm, co, no, True)
    return bm


def column(rng, high, radius, lo, hi, taper, lean, bend=0.0, n=8, setback=0.08, ledges=0.15, wobble=0.1,
           shift=0.05, squash=0.12, chips=(1, 3), beds=None):
    """A column as drums stacked up its bands: each set in or out, slid off-centre and squashed, overlapping the
    next a little so the bedding lines read as grooves, not gaps. Its bedding lines' heights go into `beds`."""
    out = bmesh.new()
    prof = band_profile(rng, high, lo, hi, setback, ledges)
    for i, (z0, z1, s) in enumerate(prof):
        zm = (z0 + z1) / 2
        r = radius * (1 - taper * zm / high) * (1 - s)
        dx = lean * zm + bend * math.sin(math.pi * zm / high) + rng.uniform(-shift, shift) * radius
        dy = rng.uniform(-shift, shift) * radius
        lo_z = z0 - (0.06 * (z1 - z0) if i else 0.0)
        merge(out, drum(rng, lo_z, z1, r, dx, dy, n, wobble, squash, rng.randint(*chips)))
        if beds is not None and i < len(prof) - 1:
            beds.append(z1)
    return out


def pillar(seed, split_wide=0.0, lean=0.0, high=12.0, radius=2.4, taper=0.12, bend=0.0, broken=0.0):
    """A Zhangjiajie pillar: tall, banded, cracked down its length (wide open in two, when `split_wide`), leaning,
    crooked (`bend`), or its crown snapped off at a slant (`broken`, how steep)."""
    rng = random.Random(seed)
    bm = column(rng, high, radius, 1.6, 3.4, taper, lean, bend=bend)
    ang = rng.uniform(0, math.pi)
    no = (math.cos(ang), math.sin(ang), rng.uniform(-0.05, 0.05))
    a, b = split(bm, (rng.uniform(-0.3, 0.3), 0, high / 2), no, 0.12 + split_wide)
    if split_wide:
        cut(b, Vector((0, 0, high * rng.uniform(0.75, 0.88))), Vector((rng.uniform(-0.2, 0.2), 0, 1)), True)
    if broken:
        tip = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)).normalized() * broken + Vector((0, 0, 1))
        at = Vector((lean * high, 0, high * rng.uniform(0.86, 0.93)))
        for p in (a, b):
            cut(p, at, tip, True)
    merge(a, b)
    return a


def stack(seed, masses):
    """Columns standing on one another or side by side, each (x, y, foot, high, radius, taper): a pillar stepping in
    off a broad foot, or two shafts off one plinth."""
    rng = random.Random(seed)
    out = bmesh.new()
    for x, y, z0, high, radius, taper in masses:
        bm = column(rng, high, radius, 1.6, 3.4, taper, 0.0)
        for v in bm.verts:
            v.co += Vector((x, y, z0))
        merge(out, bm)
    return out


def fallen(seed, length=14.0, radius=2.4, pieces=3):
    """A pillar toppled: lying along x, broken where it landed into `pieces` drums that slewed apart, sunk into the
    ground to a flat foot."""
    rng = random.Random(seed)
    beds = []
    bm = column(rng, length, radius, 1.6, 3.4, 0.12, 0.0, beds=beds)
    for v in bm.verts:
        x, y, z = v.co
        v.co = Vector((z - length / 2, y, x + radius))
    # (it broke along bedding lines, where the stone was weakest: the ones nearest even thirds, or quarters)
    at = sorted({min(beds, key=lambda b: abs(b - length * (k + 1) / pieces)) for k in range(pieces - 1)})
    parts = [bm]
    for z in at:
        last = parts.pop()
        no = (1.0, rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08))
        parts += list(split(last, (z - length / 2, 0, radius), no, rng.uniform(0.4, 0.9)))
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
    # (near-flat triangles joined into one plane, so only the real edges get the bevel)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(DISSOLVE), verts=list(bm.verts), edges=list(bm.edges))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    # the stylized-rock finish: a two-segment bevel on the hard edges, and normals weighted by face area so each plane
    # shades flat and the bevels carry the soft turn
    bev = ob.modifiers.new('bevel', 'BEVEL')
    bev.width, bev.segments, bev.limit_method = BEVEL, 2, 'ANGLE'
    bev.angle_limit = math.radians(HARD)
    bev.harden_normals = True
    wn = ob.modifiers.new('normals', 'WEIGHTED_NORMAL')
    wn.mode, wn.keep_sharp = 'FACE_AREA', True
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
