# Fractured tilted slate slabs & tectonic escarpment strata plates (Broken Highlands):
# Dedicated metamorphic silhouette family (B_slate_a..f) built from parallel dipping tabular rock sheets
# (28-44 deg dip angle) with broad crisp sunlit dip-planes and jagged snapped fracture scarps — visually
# distinct from horizontal boxy sandstone canyon blocks.
#
#   B_slate_a : Monumental tilted tectonic escarpment ridge (highlands giants, backdrop, rim)
#   B_slate_b : Shattered opposing chevron slate spire (highlands pillars, giants, backdrop)
#   B_slate_c : Stepped dipping shale terrace wall (highlands walls, buttes)
#   B_slate_d : Fanning splintered slate outcrop massif (highlands stacks, buttes)
#   B_slate_e : Low tilted slate fin / cover plate (highlands boulders / floor cover)
#   B_slate_f : Broken overlapping slate shingle cluster (highlands stones / floor scree)
#
# Writes public/kit/dress/B_slate_<a..f>.gltf.
# With --render <dir> writes Workbench contact sheets (game ~45 deg and hero low-3/4 angle).
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

DISSOLVE = 4.5   # degrees: preserve razor-flat tabular slate cleavage planes
HARD = 20.0      # degrees: sharp snapped metamorphic fracture edges
BEVEL = 0.045    # metres: tight crisp slate edge chamfer


def merge(into, bm):
    me = bpy.data.meshes.new('tmp_slate')
    bm.to_mesh(me)
    bm.free()
    into.from_mesh(me)
    bpy.data.meshes.remove(me)


def cut(bm, co, no, keep_inner=True):
    """Slices bmesh by plane and caps flat."""
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm, geom=geom, plane_co=co, plane_no=no,
        clear_outer=keep_inner, clear_inner=not keep_inner, dist=1e-5,
    )
    edges = [e for e in bm.edges if e.is_boundary]
    if edges:
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def slate_plate(
    rng, length, width, thick,
    pos=(0.0, 0.0, 0.0),
    dip_deg=34.0, roll_deg=0.0, yaw_deg=0.0,
    taper_tip=0.28, snags=3, ground_cut=True,
):
    """One crisp tabular metamorphic slate slab in local space, rotated to dip_deg around local Y
    (rising toward +X, broad flat dip plane facing -X/+Z), with jagged snapped upper fracture edges."""
    hl, hw, ht = length * 0.5, width * 0.5, thick * 0.5
    # Irregular angular 8-sided plate outline (tapers slightly toward snapped high edge +X)
    outline = [
        (-hl, -hw * rng.uniform(0.85, 1.08)),
        (-hl * 0.2, -hw * rng.uniform(0.95, 1.15)),
        (hl * 0.55, -hw * (1.0 - taper_tip * 0.5) * rng.uniform(0.88, 1.08)),
        (hl * rng.uniform(0.92, 1.08), -hw * (1.0 - taper_tip) * rng.uniform(0.55, 0.85)),
        (hl * rng.uniform(0.98, 1.12), hw * rng.uniform(-0.15, 0.25)),
        (hl * rng.uniform(0.86, 1.04), hw * (1.0 - taper_tip) * rng.uniform(0.65, 0.95)),
        (hl * 0.35, hw * rng.uniform(0.92, 1.12)),
        (-hl * 0.55, hw * rng.uniform(0.88, 1.08)),
    ]

    bm = bmesh.new()
    bot = []
    top = []
    for ox, oy in outline:
        # Slight wedge taper along thickness toward the snapped crest (+X)
        u = (ox + hl) / max(0.1, length)
        t_here = ht * (1.12 - 0.36 * u)
        bot.append(bm.verts.new((ox, oy, -t_here + rng.uniform(-0.04, 0.04) * ht)))
        top.append(bm.verts.new((ox, oy, t_here + rng.uniform(-0.04, 0.04) * ht)))

    n = len(outline)
    for k in range(n):
        k2 = (k + 1) % n
        bm.faces.new((bot[k], bot[k2], top[k2], top[k]))
    bm.faces.new(list(reversed(bot)))
    bm.faces.new(top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Crisp oblique snap-fracture cuts along the exposed scarp edge (+X) & sides
    for _ in range(snags):
        a = rng.uniform(-0.95, 0.95)
        no = Vector((math.cos(a), math.sin(a), rng.uniform(-0.22, 0.25))).normalized()
        far = max(v.co.dot(no) for v in bm.verts)
        bite = min(length, width) * rng.uniform(0.06, 0.16)
        cut(bm, no * (far - bite), no, True)

    # Transform to world dip, roll, yaw and position
    # Negative Y-rotation lifts +X upward, creating a sweeping sunlit dip-slope rising toward +X
    rot = Euler((math.radians(roll_deg), -math.radians(dip_deg), math.radians(yaw_deg)), 'XYZ').to_matrix()
    offset = Vector(pos)
    for v in bm.verts:
        v.co = rot @ v.co + offset

    if ground_cut:
        cut(bm, Vector((0.0, 0.0, 0.0)), Vector((0.0, 0.0, -1.0)), True)
    return bm


def slate_escarpment_massif(seed):
    """B_slate_a: Monumental dipping tectonic slate escarpment massif (5 stacked parallel thrust sheets)."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Stacked parallel dipping sheets rising from left (-X) up to dramatic snapped scarp crests (+X)
    sheets = [
        # (length, width, thick, pos, dip, roll, yaw)
        (24.0, 12.5, 4.2, (-1.0, 0.0, 6.2), 37.0, 2.0, 0.0),
        (21.0, 10.6, 3.6, (2.2, -1.4, 5.4), 39.0, -3.0, 4.0),
        (19.5, 9.8, 3.4, (-4.2, 1.5, 4.2), 34.0, 4.0, -5.0),
        (17.5, 8.6, 3.0, (4.8, 1.6, 4.4), 42.0, -2.0, 7.0),
        (15.0, 9.0, 3.2, (-6.8, -1.2, 2.6), 31.0, 3.0, -3.0),
        # Lower sheared scarp buttress wedged under the overhang cliff face
        (11.0, 8.4, 3.8, (6.5, -0.3, 2.5), 48.0, 1.0, 2.0),
    ]
    for l, w, t, pos, dip, roll, yaw in sheets:
        merge(out, slate_plate(rng, l, w, t, pos=pos, dip_deg=dip, roll_deg=roll, yaw_deg=yaw, taper_tip=0.34, snags=3))
    return out


def slate_chevron_spire(seed):
    """B_slate_b: Shattered tectonic upthrust slate spire — jagged steeply-tilted sheets erupting from a
    grounded fractured rock mass, braced by broken counter-dipping shoulder plates (solid silhouette)."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Grounded broad fractured lower thrust wedge anchoring the spire
    merge(out, slate_plate(rng, 16.5, 10.2, 4.4, pos=(-1.2, 0.2, 3.8), dip_deg=40.0, roll_deg=2.0, yaw_deg=6.0, taper_tip=0.36, snags=4))
    # Towering jagged central slate blades erupting steeply at 58-64 deg
    merge(out, slate_plate(rng, 24.0, 8.2, 3.6, pos=(-0.4, -0.3, 8.6), dip_deg=61.0, roll_deg=3.0, yaw_deg=2.0, taper_tip=0.52, snags=4))
    merge(out, slate_plate(rng, 19.5, 7.6, 3.2, pos=(-3.2, 1.0, 6.4), dip_deg=54.0, roll_deg=-4.0, yaw_deg=-6.0, taper_tip=0.44, snags=4))
    merge(out, slate_plate(rng, 17.5, 6.8, 3.0, pos=(1.8, 1.3, 5.8), dip_deg=65.0, roll_deg=4.0, yaw_deg=10.0, taper_tip=0.50, snags=3))
    # Solid lower counter-dipping fractured brace wedged tightly into the scarp foot (zero hollow stick-X gap!)
    merge(out, slate_plate(rng, 13.5, 8.4, 3.8, pos=(4.2, -0.4, 3.4), dip_deg=44.0, roll_deg=-3.0, yaw_deg=168.0, taper_tip=0.38, snags=3))
    merge(out, slate_plate(rng, 9.6, 7.2, 3.2, pos=(5.8, 0.9, 2.0), dip_deg=34.0, roll_deg=2.0, yaw_deg=158.0, taper_tip=0.32, snags=2))
    return out


def slate_terrace_wall(seed):
    """B_slate_c: Stepped dipping shale terrace wall (medium cliff piece for Broken Highlands walls & buttes)."""
    rng = random.Random(seed)
    out = bmesh.new()
    plates = [
        (11.5, 6.8, 2.5, (-1.8, -0.6, 3.0), 33.0, 2.0, 6.0),
        (10.8, 6.2, 2.4, (1.6, -1.0, 2.8), 36.0, -3.0, -4.0),
        (9.6, 5.6, 2.2, (-0.2, 0.8, 2.2), 30.0, 4.0, 10.0),
        (8.6, 5.0, 2.1, (3.4, 0.4, 1.8), 38.0, -2.0, -8.0),
        (8.0, 5.4, 2.2, (-3.8, 0.5, 1.6), 29.0, 3.0, 12.0),
    ]
    for l, w, t, pos, dip, roll, yaw in plates:
        merge(out, slate_plate(rng, l, w, t, pos=pos, dip_deg=dip, roll_deg=roll, yaw_deg=yaw, taper_tip=0.30, snags=3))
    return out


def slate_fan_outcrop(seed):
    """B_slate_d: Fanning fractured slate outcrop massif — splintered oblique sheets splaying from a rocky base."""
    rng = random.Random(seed)
    out = bmesh.new()
    plates = [
        (10.5, 5.2, 2.0, (0.0, -0.4, 3.4), 46.0, 2.0, 0.0),
        (8.8, 4.6, 1.8, (-2.0, 0.6, 2.4), 38.0, 8.0, -14.0),
        (8.4, 4.4, 1.8, (2.1, 0.5, 2.6), 52.0, -7.0, 16.0),
        (6.8, 4.2, 1.7, (-0.5, 1.8, 1.6), 30.0, 5.0, -6.0),
        (6.4, 4.0, 1.6, (0.8, -1.8, 2.0), 42.0, -6.0, 12.0),
    ]
    for l, w, t, pos, dip, roll, yaw in plates:
        merge(out, slate_plate(rng, l, w, t, pos=pos, dip_deg=dip, roll_deg=roll, yaw_deg=yaw, taper_tip=0.40, snags=3))
    return out


def slate_cover_fin(seed):
    """B_slate_e: Low tilted tabular slate slab & splintered heel plate for Broken Highlands floor cover."""
    rng = random.Random(seed)
    out = bmesh.new()
    merge(out, slate_plate(rng, 7.6, 4.6, 1.5, pos=(0.0, 0.0, 1.4), dip_deg=31.0, roll_deg=3.0, yaw_deg=0.0, taper_tip=0.32, snags=3))
    merge(out, slate_plate(rng, 5.8, 3.8, 1.3, pos=(-1.4, 1.2, 0.9), dip_deg=26.0, roll_deg=-5.0, yaw_deg=-12.0, taper_tip=0.28, snags=2))
    merge(out, slate_plate(rng, 4.8, 3.2, 1.2, pos=(1.8, -0.9, 1.0), dip_deg=36.0, roll_deg=4.0, yaw_deg=15.0, taper_tip=0.36, snags=2))
    return out


def slate_shingle_cluster(seed):
    """B_slate_f: Overlapping low broken shale/slate shingle plates for highlands scree & floor accents."""
    rng = random.Random(seed)
    out = bmesh.new()
    plates = [
        (3.6, 2.4, 0.65, (0.0, 0.0, 0.42), 20.0, 4.0, 10.0),
        (2.8, 2.0, 0.55, (-1.5, 0.8, 0.30), 16.0, -6.0, -24.0),
        (2.6, 1.8, 0.52, (1.4, -0.7, 0.34), 24.0, 5.0, 32.0),
        (2.2, 1.6, 0.48, (0.4, 1.3, 0.26), 14.0, -3.0, 140.0),
    ]
    for l, w, t, pos, dip, roll, yaw in plates:
        merge(out, slate_plate(rng, l, w, t, pos=pos, dip_deg=dip, roll_deg=roll, yaw_deg=yaw, taper_tip=0.25, snags=2))
    return out


PIECES = {
    'B_slate_a': lambda: slate_escarpment_massif(601),
    'B_slate_b': lambda: slate_chevron_spire(607),
    'B_slate_c': lambda: slate_terrace_wall(613),
    'B_slate_d': lambda: slate_fan_outcrop(617),
    'B_slate_e': lambda: slate_cover_fin(619),
    'B_slate_f': lambda: slate_shingle_cluster(631),
}


def to_object(name, bm):
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    z0 = min(v.co.z for v in bm.verts)
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    for v in bm.verts:
        v.co -= Vector((cx, cy, z0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(DISSOLVE), verts=list(bm.verts), edges=list(bm.edges))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bev = ob.modifiers.new('bevel', 'BEVEL')
    bev.width, bev.segments, bev.limit_method = BEVEL, 1, 'ANGLE'
    bev.angle_limit = math.radians(HARD)
    bev.harden_normals = True
    wn = ob.modifiers.new('normals', 'WEIGHTED_NORMAL')
    wn.mode, wn.keep_sharp = 'FACE_AREA', True
    return ob


def tris(ob):
    deps = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(deps)
    me = ev.to_mesh()
    n = sum(len(p.vertices) - 2 for p in me.polygons)
    ev.to_mesh_clear()
    return n


bpy.ops.wm.read_factory_settings(use_empty=True)
made = []
for name, build in PIECES.items():
    ob = to_object(name, build())
    made.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, name + '.gltf'),
        export_format='GLTF_SEPARATE',
        use_selection=True,
        export_materials='NONE',
        export_texcoords=False,
        export_yup=True,
        export_apply=True,
    )
    d = ob.dimensions
    print('made', name, tris(ob), 'tris', 'size %.1f x %.1f x %.1f' % (d.x, d.y, d.z))

if '--render' in ARGS:
    out_dir = ARGS[ARGS.index('--render') + 1]
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    x = 0.0
    for ob in made:
        ob.location.x = x + ob.dimensions.x * 0.5
        ob.location.y = 0.0
        x += ob.dimensions.x + 5.0
    mid = (x - 5.0) * 0.5
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'SINGLE'
    sh.single_color = (0.52, 0.54, 0.58)
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.cavity_ridge_factor = 1.4
    sh.cavity_valley_factor = 1.4
    sc.render.resolution_x, sc.render.resolution_y = 2200, 760
    sc.render.image_settings.file_format = 'PNG'
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = x * 1.04
    cam = bpy.data.objects.new('cam', cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam

    def aim(pos, target, filename):
        cam.location = Vector(pos)
        direction = Vector(target) - cam.location
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        out_path = os.path.join(out_dir, filename)
        sc.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print('rendered', out_path)

    aim((mid, -100.0, 58.0), (mid, 0.0, 8.0), 'slate-game.png')
    aim((mid + 26.0, -105.0, 20.0), (mid, 0.0, 9.0), 'slate-hero.png')
