# Craggy diagonally-fractured alpine granite gorge cliffs & jagged ridge spurs (Mountain Pass):
# Sculpted silhouette family (B_pass_a..f) matching panel 02 MOUNTAIN PASS of the xianxia concept sheet:
# bold, sweeping, diagonally-sheared alpine granite ridges with pitched sawtooth knife crests (never flat
# blocky roofs and never thin needle spikes), deep oblique shadow gullies, overhanging cliff brows, and
# rugged angular avalanche scree.
#
#   B_pass_a : Craggy diagonally-fractured alpine gorge ridge wall (asymmetric pitched crests & spurs, walls)
#   B_pass_b : Sweeping oblique granite gorge buttress prow with cascading diagonal ribs (walls/cover)
#   B_pass_c : Twin overhanging diagonally-cleaved cliff crags framing a deep V-notch gully (walls/rim)
#   B_pass_d : Monumental jagged sawtooth alpine mountain massif with sweeping diagonal strike (backdrop/flanks)
#   B_pass_e : Cleaved angular avalanche granite boulder cluster (chunky pitched blocks, pass boulders)
#   B_pass_f : Fractured oblique alpine scree & cleaved talus slabs (pass stones)
#
# Writes public/kit/dress/B_pass_<a..f>.gltf.
# With --render <dir> writes Workbench contact sheets (game ~45 deg and hero low-3/4 angle).
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

DISSOLVE = 3.5   # degrees: preserve crisp alpine cleavage planes
HARD = 21.0      # degrees: sharp granite fracture ridges
BEVEL = 0.045    # metres: tight crisp alpine stone bevel


def merge(into, bm):
    me = bpy.data.meshes.new('tmp_pass')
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


def crag_ridge(
    rng, cx, cy, z0, length, depth, height,
    dip_deg=26.0, roll_deg=8.0, yaw_deg=0.0,
    gable=0.42, cuts=6,
):
    """Sculpts one bold, diagonally-sheared alpine granite crag ridge:
    built from an elongated chunky angular rock spine tilted along a tectonic strike angle, then
    sliced by two opposing pitched ridge-crest planes (creating an asymmetric jagged alpine ridge line,
    NEVER a flat rectangular roof!) and crisp oblique cliff-cheek fracture cuts."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)

    p1 = rng.uniform(0.0, math.tau)
    p2 = rng.uniform(0.0, math.tau)
    rx, ry, rz = length * 0.5, depth * 0.5, height * 0.62

    # Shape into a grounded asymmetric crag spine (flared rock base, tapering slightly toward upper ridge)
    for v in bm.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        swell = 1.0 + 0.14 * math.sin(nx * 2.5 + p1) * math.cos(ny * 2.2 + p2)
        taper = 1.0 - 0.34 * max(0.0, nz) + 0.24 * max(0.0, -nz)
        x = nx * rx * swell * (0.92 + 0.14 * max(0.0, -nz))
        y = ny * ry * swell * taper
        z = nz * rz * swell
        # Asymmetric crest bias along length so one end rises into a dramatic jutting rocky peak
        z += nx * height * 0.16 * max(0.0, (nz + 0.5) / 1.5)
        v.co = Vector((x, y, z))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Carve two steep opposing pitched crest planes meeting along an off-center alpine ridge crest
    # (eliminates flat tabletop roofs while keeping broad sunlit vs deep-shadowed granite faces!)
    n_front = Vector((rng.uniform(-0.18, 0.18), 1.0, gable + rng.uniform(0.05, 0.22))).normalized()
    far_f = max(v.co.dot(n_front) for v in bm.verts)
    cut(bm, n_front * (far_f - ry * rng.uniform(0.20, 0.36)), n_front, True)

    n_back = Vector((rng.uniform(-0.20, 0.20), -0.92, gable * 1.15 + rng.uniform(0.10, 0.28))).normalized()
    far_b = max(v.co.dot(n_back) for v in bm.verts)
    cut(bm, n_back * (far_b - ry * rng.uniform(0.18, 0.34)), n_back, True)

    # Steep oblique tectonic cleavage cuts across the flanks & ends (sharp diagonal alpine fractures!)
    for k in range(cuts):
        a = (k / max(1, cuts)) * math.tau + rng.uniform(-0.32, 0.32)
        nz = rng.uniform(0.14, 0.62)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max(v.co.dot(no) for v in bm.verts)
        bite = min(rx, ry, rz) * rng.uniform(0.12, 0.26)
        cut(bm, no * (far - bite), no, True)

    # Tilt along cohesive alpine dip & roll, then plant cleanly on z = z0
    rot = Euler((math.radians(roll_deg), -math.radians(dip_deg), math.radians(yaw_deg)), 'XYZ').to_matrix()
    for v in bm.verts:
        v.co = rot @ v.co

    min_z = min(v.co.z for v in bm.verts)
    # Sink bottom 22% into ground so the ridge flares out solidly from the scree floor
    sink = height * 0.22
    shift = Vector((cx, cy, z0 - min_z - sink))
    for v in bm.verts:
        v.co += shift

    cut(bm, Vector((0.0, 0.0, z0)), Vector((0.0, 0.0, -1.0)), True)
    return bm


def pass_gorge_wall(seed):
    """B_pass_a: Sweeping diagonally-fractured alpine gorge wall (8 interlocking pitched granite ridges
    rising asymmetrically into jagged sawtooth crests & cascading diagonal scree spurs)."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Dramatic asymmetric diagonally-dipping main crag spines (NO flat level fence line!)
    ridges = [
        # (cx, cy, length, depth, height, dip, roll, yaw, gable)
        (-2.6, -1.0, 9.4, 5.2, 16.5, 28.0, 6.0, 12.0, 0.40),
        (2.4, -0.6, 8.8, 5.0, 13.8, 32.0, -8.0, -14.0, 0.46),
        (0.2, -1.8, 7.6, 4.6, 17.8, 24.0, 10.0, 6.0, 0.36),
        # Lower diagonal jutting cliff spurs cascading down toward the pass floor
        (-4.6, 1.4, 6.6, 4.2, 9.8, 34.0, 12.0, 24.0, 0.50),
        (0.8, 1.6, 7.2, 4.2, 10.6, 30.0, -6.0, -8.0, 0.44),
        (4.6, 1.2, 6.4, 4.0, 8.6, 36.0, -10.0, -22.0, 0.48),
        # Grounded angular rocky buttress spurs & talus apron wedges
        (-2.4, 3.0, 5.4, 3.6, 5.6, 26.0, 8.0, 18.0, 0.56),
        (3.2, 2.8, 5.2, 3.4, 4.8, 30.0, -8.0, -18.0, 0.58),
    ]
    for cx, cy, l, d, h, dip, roll, yaw, gab in ridges:
        merge(out, crag_ridge(rng, cx, cy, 0.0, l, d, h, dip_deg=dip, roll_deg=roll, yaw_deg=yaw, gable=gab, cuts=6))
    return out


def pass_razor_buttress(seed):
    """B_pass_b: Sweeping diagonal granite gorge buttress prow jutting sharply into the mountain pass."""
    rng = random.Random(seed)
    out = bmesh.new()
    ridges = [
        (0.0, -0.8, 9.2, 5.8, 14.2, 30.0, 8.0, 10.0, 0.38),
        (-3.4, -1.2, 6.8, 4.6, 10.4, 34.0, 12.0, 28.0, 0.44),
        (3.4, -1.0, 6.6, 4.4, 9.6, 26.0, -10.0, -24.0, 0.46),
        # Forward cascading jutting diagonal spine & flanking talus ribs
        (-0.4, 2.0, 6.8, 4.6, 8.8, 36.0, -6.0, -10.0, 0.48),
        (2.8, 2.2, 5.0, 3.6, 5.8, 32.0, -12.0, -30.0, 0.54),
        (-3.0, 2.4, 5.2, 3.6, 5.4, 28.0, 10.0, 32.0, 0.54),
        (0.4, 4.0, 4.6, 3.2, 3.8, 24.0, 4.0, 14.0, 0.62),
    ]
    for cx, cy, l, d, h, dip, roll, yaw, gab in ridges:
        merge(out, crag_ridge(rng, cx, cy, 0.0, l, d, h, dip_deg=dip, roll_deg=roll, yaw_deg=yaw, gable=gab, cuts=6))
    return out


def pass_overhanging_prow(seed):
    """B_pass_c: Twin overhanging diagonally-cleaved alpine crags framing a dramatic shadowed V-notch gully."""
    rng = random.Random(seed)
    out = bmesh.new()
    ridges = [
        # Left tall forward-leaning sheared crag
        (-2.8, 0.2, 7.6, 5.0, 15.6, 32.0, 14.0, 16.0, 0.38),
        # Right opposing counter-tilted taller crag forming deep V-cleft gully
        (2.8, -0.2, 7.8, 5.0, 16.8, -28.0, -12.0, -18.0, 0.36),
        # Rear jagged spine locking the twin crags behind the cleft
        (0.0, -2.4, 9.4, 4.8, 12.2, 22.0, 6.0, 4.0, 0.44),
        # Cascading shoulder ribs & base talus wedges
        (-4.8, 1.8, 5.6, 3.8, 8.2, 36.0, 10.0, 30.0, 0.50),
        (4.6, 1.6, 5.4, 3.8, 8.6, -34.0, -10.0, -28.0, 0.50),
        (-1.8, 3.2, 4.8, 3.4, 5.0, 28.0, 8.0, 12.0, 0.58),
        (2.2, 3.0, 4.6, 3.2, 4.6, -26.0, -8.0, -14.0, 0.58),
    ]
    for cx, cy, l, d, h, dip, roll, yaw, gab in ridges:
        merge(out, crag_ridge(rng, cx, cy, 0.0, l, d, h, dip_deg=dip, roll_deg=roll, yaw_deg=yaw, gable=gab, cuts=6))
    return out


def pass_alpine_fang_massif(seed):
    """B_pass_d: Monumental jagged sawtooth alpine mountain massif with sweeping diagonal strike ridges."""
    rng = random.Random(seed)
    out = bmesh.new()
    ridges = [
        # Towering central & flanking serrated alpine peaks leaning along tectonic strike
        (0.0, -1.6, 12.5, 7.8, 27.5, 28.0, 8.0, 8.0, 0.34),
        (-6.4, -0.6, 10.4, 6.6, 22.0, 34.0, 12.0, 20.0, 0.38),
        (6.2, -0.4, 10.0, 6.4, 20.2, 24.0, -10.0, -18.0, 0.40),
        # Sweeping descending wing ridges
        (-10.2, 1.4, 8.2, 5.4, 14.4, 38.0, 10.0, 30.0, 0.46),
        (9.8, 1.6, 7.8, 5.2, 13.6, 32.0, -12.0, -28.0, 0.46),
        # Forward diagonal gorge spurs cascading toward the valley
        (-2.6, 2.8, 8.4, 5.6, 15.8, 32.0, 6.0, 14.0, 0.42),
        (3.2, 3.0, 8.0, 5.4, 14.2, 28.0, -8.0, -16.0, 0.44),
        (-6.6, 4.4, 6.8, 4.6, 9.6, 36.0, 8.0, 26.0, 0.50),
        (6.4, 4.4, 6.6, 4.4, 9.2, 30.0, -8.0, -24.0, 0.50),
        (0.2, 5.6, 7.0, 4.4, 8.4, 26.0, 4.0, 6.0, 0.52),
    ]
    for cx, cy, l, d, h, dip, roll, yaw, gab in ridges:
        merge(out, crag_ridge(rng, cx, cy, 0.0, l, d, h, dip_deg=dip, roll_deg=roll, yaw_deg=yaw, gable=gab, cuts=6))
    return out


def pass_avalanche_crag(seed):
    """B_pass_e: Cleaved angular avalanche granite boulder cluster (chunky pitched blocks tumbled together)."""
    rng = random.Random(seed)
    out = bmesh.new()
    ridges = [
        (-0.8, -0.2, 5.8, 4.0, 5.4, 28.0, 10.0, 18.0, 0.52),
        (2.4, -0.6, 4.8, 3.4, 4.4, -26.0, -12.0, -34.0, 0.54),
        (-2.8, 1.2, 4.2, 3.0, 3.4, 34.0, 8.0, 48.0, 0.58),
        (0.8, 2.0, 4.0, 2.8, 2.9, -22.0, 6.0, -16.0, 0.62),
        (3.4, 1.4, 3.2, 2.4, 2.2, 30.0, -8.0, 62.0, 0.64),
        (-1.6, -2.0, 3.4, 2.6, 2.6, -30.0, 8.0, -52.0, 0.60),
    ]
    for cx, cy, l, d, h, dip, roll, yaw, gab in ridges:
        merge(out, crag_ridge(rng, cx, cy, 0.0, l, d, h, dip_deg=dip, roll_deg=roll, yaw_deg=yaw, gable=gab, cuts=5))
    return out


def pass_gorge_scree(seed):
    """B_pass_f: Fractured oblique alpine scree & cleaved granite talus cluster."""
    rng = random.Random(seed)
    out = bmesh.new()
    ridges = [
        (0.0, 0.0, 3.4, 2.4, 2.7, 26.0, 10.0, 22.0, 0.58),
        (-1.7, 0.9, 2.6, 2.0, 1.9, -24.0, -8.0, -38.0, 0.62),
        (1.6, -0.7, 2.8, 2.0, 2.1, 30.0, 6.0, 56.0, 0.60),
        (0.7, 1.4, 2.1, 1.6, 1.4, -20.0, -6.0, -68.0, 0.66),
        (-1.2, -1.2, 2.0, 1.5, 1.3, 24.0, 8.0, 84.0, 0.66),
    ]
    for cx, cy, l, d, h, dip, roll, yaw, gab in ridges:
        merge(out, crag_ridge(rng, cx, cy, 0.0, l, d, h, dip_deg=dip, roll_deg=roll, yaw_deg=yaw, gable=gab, cuts=5))
    return out


PIECES = {
    'B_pass_a': lambda: pass_gorge_wall(701),
    'B_pass_b': lambda: pass_razor_buttress(709),
    'B_pass_c': lambda: pass_overhanging_prow(719),
    'B_pass_d': lambda: pass_alpine_fang_massif(727),
    'B_pass_e': lambda: pass_avalanche_crag(733),
    'B_pass_f': lambda: pass_gorge_scree(739),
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
    sh.single_color = (0.56, 0.58, 0.64)
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.cavity_ridge_factor = 1.5
    sh.cavity_valley_factor = 1.5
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

    aim((mid, -100.0, 58.0), (mid, 0.0, 9.0), 'pass-game-v3.png')
    aim((mid + 24.0, -105.0, 20.0), (mid, 0.0, 10.0), 'pass-hero-v3.png')
