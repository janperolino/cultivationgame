# Craggy sheared mountain pass walls, alpine gorge fins & fault-cleaved cliff massifs (Mountain Pass):
# Dedicated alpine silhouette family (B_pass_a..f) built from steeply faulted triangular/diamond ridges,
# diagonal V-gully cleavage planes, knife-edge crests, and jagged avalanche boulders — dramatically distinct
# from horizontal layered canyon sandstone terraces.
#
#   B_pass_a : Towering fault-sheared pass gorge wall with sawtooth alpine crest (pass walls 26-34m)
#   B_pass_b : Sharp triangular gorge buttress / razor cliff fin (pass walls, cover)
#   B_pass_c : Overhanging cleft gorge prow with steep V-notch chimney (pass walls, rim)
#   B_pass_d : Serrated triple-fang alpine mountain ridge massif (pass backdrop, flanks, rim)
#   B_pass_e : Cleaved angular avalanche rockfall cluster (pass fallen, boulders)
#   B_pass_f : Sharp split alpine gorge scree blocks (pass boulders, stones)
#
# Writes public/kit/dress/B_pass_<a..f>.gltf.
# With --render <dir> writes Workbench contact sheets (game ~45 deg and hero low-3/4 angle).
import bpy, bmesh, math, os, random, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

DISSOLVE = 5.0   # degrees: merge near-coplanar facets into bold alpine cliff planes
HARD = 21.0      # degrees: sharp granite cleavage ridges
BEVEL = 0.05     # metres: crisp faceted alpine edge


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


def loft_rings(rings, cap_bottom=True, cap_top=True):
    bm = bmesh.new()
    n = len(rings[0])
    v_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    for r_i in range(len(v_rings) - 1):
        a = v_rings[r_i]
        b = v_rings[r_i + 1]
        for k in range(n):
            k2 = (k + 1) % n
            bm.faces.new((a[k], a[k2], b[k2], b[k]))
    if cap_bottom:
        bm.faces.new(list(reversed(v_rings[0])))
    if cap_top:
        bm.faces.new(v_rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def alpine_fin(
    rng, cx, cy, z0, h, wx, wy,
    yaw=0.0, lean_x=0.0, lean_y=0.0,
    crest_taper_x=0.18, crest_taper_y=0.12,
    ridge_tilt=0.45, gullies=3,
):
    """Builds a sharp, faceted triangular/diamond alpine crag fin that narrows upward into a knife-edge
    sawtooth ridge rather than a flat horizontal mesa top, sliced by steep diagonal fault cleavage cuts."""
    # Asymmetric 7-point angular prow cross-section (sharp front prow +Y, angled flanks, flared spine)
    base_pts = [
        (0.0, 1.15),                    # sharp jutting cliff prow (+Y)
        (0.68, 0.58),
        (1.06, -0.15),
        (0.62, -0.95),
        (-0.18, -1.08),
        (-0.98, -0.45),
        (-0.76, 0.52),
    ]
    base_pts = [(x * rng.uniform(0.88, 1.12), y * rng.uniform(0.88, 1.12)) for x, y in base_pts]

    cz, sz = math.cos(yaw), math.sin(yaw)
    rings = []
    # 7 vertical stations with rugged broken rock-shelf shoulders (not smooth crystal pyramids!)
    levels = (
        (0.0, 1.20, 1.18, 0.0, 0.0),
        (0.20, 0.98, 0.95, 0.02, -0.02),
        (0.38, 0.86, 0.80, -0.04, 0.03),
        (0.45, 0.72, 0.68, -0.06, 0.01),   # sharp fractured rock ledge step!
        (0.68, 0.60, 0.54, 0.03, -0.03),
        (0.84, 0.38 + crest_taper_x * 0.45, 0.30 + crest_taper_y * 0.45, 0.05, -0.02),
        (1.0, crest_taper_x, crest_taper_y, 0.02, 0.0),
    )
    for t, sx, sy, jog_x, jog_y in levels:
        z = z0 + h * t
        ox = lean_x * h * (t ** 1.15) + jog_x * wx
        oy = lean_y * h * (t ** 1.15) + jog_y * wy
        ring = []
        for ux, uy in base_pts:
            # Slight per-level angular crag irregularity so vertical ribs break naturally
            crag = 1.0 + rng.uniform(-0.07, 0.07)
            lx = ux * (wx * 0.5) * sx * crag + ox
            ly = uy * (wy * 0.5) * sy * crag + oy
            gx = cx + lx * cz - ly * sz
            gy = cy + lx * sz + ly * cz
            dz = ux * ridge_tilt * h * 0.15 * max(0.0, (t - 0.30) / 0.70)
            ring.append((gx, gy, z + dz))
        rings.append(ring)

    bm = loft_rings(rings, cap_bottom=True, cap_top=True)

    # Steep oblique diagonal fault-cleavage planes carving bold fractured alpine cliff planes
    mid = Vector((cx + lean_x * h * 0.5, cy + lean_y * h * 0.5, z0 + h * 0.50))
    for _ in range(gullies + 1):
        a = yaw + rng.uniform(0.0, math.tau)
        nz = rng.uniform(0.24, 0.64)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max((v.co - mid).dot(no) for v in bm.verts)
        bite = min(wx, wy) * rng.uniform(0.09, 0.24)
        cut(bm, mid + no * (far - bite), no, True)

    cut(bm, Vector((0.0, 0.0, z0)), Vector((0.0, 0.0, -1.0)), True)
    return bm


def pass_gorge_wall(seed):
    """B_pass_a: Towering fault-sheared mountain pass wall with deep diagonal V-gullies & sawtooth crest."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Three interlocking sheared alpine wall fins forming a dramatic jagged gorge face
    merge(out, alpine_fin(rng, -2.8, -0.3, 0.0, 14.5, 6.8, 6.2, yaw=0.14, lean_x=0.06, lean_y=-0.05, crest_taper_x=0.22, crest_taper_y=0.14, ridge_tilt=0.8, gullies=4))
    merge(out, alpine_fin(rng, 2.6, 0.2, 0.0, 13.0, 6.6, 5.8, yaw=-0.22, lean_x=-0.05, lean_y=-0.04, crest_taper_x=0.20, crest_taper_y=0.12, ridge_tilt=-0.75, gullies=4))
    merge(out, alpine_fin(rng, 0.1, -1.2, 0.0, 16.2, 5.8, 5.4, yaw=0.04, lean_x=0.02, lean_y=-0.08, crest_taper_x=0.16, crest_taper_y=0.12, ridge_tilt=0.65, gullies=4))
    # Steep flared scree ribs bracing the gorge base
    merge(out, alpine_fin(rng, -4.6, 1.8, 0.0, 6.4, 4.4, 4.2, yaw=0.45, lean_x=0.12, lean_y=-0.10, crest_taper_x=0.24, crest_taper_y=0.18, ridge_tilt=0.9, gullies=2))
    merge(out, alpine_fin(rng, 4.2, 1.6, 0.0, 5.8, 4.2, 4.0, yaw=-0.42, lean_x=-0.10, lean_y=-0.12, crest_taper_x=0.22, crest_taper_y=0.16, ridge_tilt=-0.85, gullies=2))
    return out


def pass_razor_buttress(seed):
    """B_pass_b: Sharp triangular gorge cliff fin / razor buttress jutting into the mountain pass."""
    rng = random.Random(seed)
    out = alpine_fin(rng, 0.0, 0.0, 0.0, 14.8, 7.2, 8.0, yaw=0.06, lean_x=0.04, lean_y=0.06, crest_taper_x=0.15, crest_taper_y=0.16, ridge_tilt=0.95, gullies=5)
    # Flanking razor spur fins stepping down each side
    merge(out, alpine_fin(rng, -3.4, -1.0, 0.0, 10.2, 4.6, 5.4, yaw=0.32, lean_x=0.08, lean_y=0.04, crest_taper_x=0.18, crest_taper_y=0.14, ridge_tilt=0.7, gullies=3))
    merge(out, alpine_fin(rng, 3.2, -0.8, 0.0, 9.2, 4.4, 5.0, yaw=-0.28, lean_x=-0.07, lean_y=0.05, crest_taper_x=0.18, crest_taper_y=0.14, ridge_tilt=-0.8, gullies=3))
    merge(out, alpine_fin(rng, 0.4, 3.0, 0.0, 5.6, 3.8, 4.2, yaw=-0.12, lean_x=0.0, lean_y=-0.14, crest_taper_x=0.20, crest_taper_y=0.15, ridge_tilt=0.5, gullies=2))
    return out


def pass_overhanging_prow(seed):
    """B_pass_c: Menacing forward-leaning gorge prow cleft by a steep V-notch chimney."""
    rng = random.Random(seed)
    # Left forward-leaning crag prow (+Y leans out over the pass floor!)
    out = alpine_fin(rng, -2.5, 0.0, 0.0, 14.6, 6.0, 6.2, yaw=0.16, lean_x=0.05, lean_y=0.14, crest_taper_x=0.22, crest_taper_y=0.18, ridge_tilt=0.75, gullies=4)
    # Right opposing taller crag forming a tight V-notch cleft chimney between them
    merge(out, alpine_fin(rng, 2.7, -0.4, 0.0, 16.4, 5.8, 6.0, yaw=-0.18, lean_x=-0.04, lean_y=0.10, crest_taper_x=0.18, crest_taper_y=0.16, ridge_tilt=-0.85, gullies=4))
    # Back spine locking the twin prows together
    merge(out, alpine_fin(rng, 0.0, -2.6, 0.0, 11.5, 7.6, 4.8, yaw=0.02, lean_x=0.0, lean_y=-0.06, crest_taper_x=0.28, crest_taper_y=0.18, ridge_tilt=0.4, gullies=3))
    return out


def pass_alpine_fang_massif(seed):
    """B_pass_d: Monumental serrated triple-fang alpine mountain massif (for pass backdrop, flanks & rim)."""
    rng = random.Random(seed)
    # Central towering razor alpine horn
    out = alpine_fin(rng, 0.0, -0.8, 0.0, 26.5, 11.2, 9.6, yaw=0.05, lean_x=0.06, lean_y=-0.04, crest_taper_x=0.14, crest_taper_y=0.12, ridge_tilt=0.95, gullies=5)
    # Left flanking sawtooth peak leaning outward
    merge(out, alpine_fin(rng, -6.4, 0.4, 0.0, 20.5, 8.6, 7.8, yaw=0.26, lean_x=-0.08, lean_y=0.03, crest_taper_x=0.16, crest_taper_y=0.13, ridge_tilt=-0.90, gullies=4))
    # Right jagged shoulder tooth
    merge(out, alpine_fin(rng, 6.2, 0.6, 0.0, 18.0, 8.2, 7.4, yaw=-0.24, lean_x=0.09, lean_y=0.02, crest_taper_x=0.16, crest_taper_y=0.14, ridge_tilt=0.85, gullies=4))
    # Sweeping forward diagonal spur ridge
    merge(out, alpine_fin(rng, -1.6, 4.2, 0.0, 11.2, 6.8, 6.2, yaw=0.42, lean_x=0.04, lean_y=-0.10, crest_taper_x=0.20, crest_taper_y=0.16, ridge_tilt=0.65, gullies=3))
    merge(out, alpine_fin(rng, 3.8, 3.8, 0.0, 9.6, 6.2, 5.6, yaw=-0.38, lean_x=-0.05, lean_y=-0.08, crest_taper_x=0.22, crest_taper_y=0.16, ridge_tilt=-0.70, gullies=3))
    return out


def pass_avalanche_crag(seed):
    """B_pass_e: Freshly cleaved angular alpine avalanche boulderfall (sharp wedged granite blocks for pass floor)."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Wedged sharp triangular/pyramidal avalanche blocks tumbled together
    merge(out, alpine_fin(rng, -0.8, 0.2, 0.0, 5.4, 5.2, 4.4, yaw=0.28, lean_x=0.14, lean_y=-0.06, crest_taper_x=0.26, crest_taper_y=0.22, ridge_tilt=0.9, gullies=4))
    merge(out, alpine_fin(rng, 2.5, -0.6, 0.0, 4.2, 4.4, 3.8, yaw=-0.52, lean_x=-0.16, lean_y=0.08, crest_taper_x=0.28, crest_taper_y=0.24, ridge_tilt=-0.8, gullies=3))
    merge(out, alpine_fin(rng, -2.8, 1.4, 0.0, 3.0, 3.6, 3.2, yaw=0.84, lean_x=0.10, lean_y=0.12, crest_taper_x=0.30, crest_taper_y=0.24, ridge_tilt=0.7, gullies=3))
    merge(out, alpine_fin(rng, 0.8, 2.0, 0.0, 2.4, 3.8, 3.0, yaw=-0.18, lean_x=-0.08, lean_y=0.10, crest_taper_x=0.34, crest_taper_y=0.28, ridge_tilt=-0.6, gullies=2))
    return out


def pass_gorge_scree(seed):
    """B_pass_f: Sharp fractured alpine gorge scree cluster (angular cleaved talus rocks for pass floor)."""
    rng = random.Random(seed)
    out = bmesh.new()
    merge(out, alpine_fin(rng, 0.0, 0.0, 0.0, 2.4, 3.0, 2.4, yaw=0.36, lean_x=0.12, lean_y=-0.05, crest_taper_x=0.32, crest_taper_y=0.26, ridge_tilt=0.8, gullies=3))
    merge(out, alpine_fin(rng, -1.7, 0.9, 0.0, 1.6, 2.2, 1.9, yaw=-0.62, lean_x=-0.10, lean_y=0.08, crest_taper_x=0.36, crest_taper_y=0.30, ridge_tilt=-0.7, gullies=2))
    merge(out, alpine_fin(rng, 1.6, -0.7, 0.0, 1.9, 2.4, 2.0, yaw=1.12, lean_x=0.08, lean_y=-0.10, crest_taper_x=0.30, crest_taper_y=0.28, ridge_tilt=0.75, gullies=2))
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
    sh.single_color = (0.58, 0.55, 0.52)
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

    aim((mid, -100.0, 58.0), (mid, 0.0, 9.0), 'pass-game.png')
    aim((mid + 24.0, -105.0, 20.0), (mid, 0.0, 10.0), 'pass-hero.png')
