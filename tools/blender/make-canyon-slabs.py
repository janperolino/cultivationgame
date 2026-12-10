# Stepped, richly faceted angular sedimentary canyon rock formations (Shadowed ochre - Canyon):
# multi-sided fractured sandstone prisms with crisp diagonal cleavage planes, protruding vertical buttress ribs,
# staggered stepped shelves, talus corner wedges, and sharp chiseled chamfers (replacing plain smooth rock shapes).
#
# Writes public/kit/dress/B_slab_<a..h>.gltf (same export contract as make-rocks.py).
# With --render <dir> it also writes Workbench contact sheets (three-quarter and game ~45 deg).
#
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/blender/make-canyon-slabs.py
#   ... --python tools/blender/make-canyon-slabs.py -- --render <dir>
import bpy, bmesh, math, os, random, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

DISSOLVE = 5.5   # degrees: preserve rich multi-faceted planes while dropping flat coplanar splits
HARD = 22.0      # degrees: crisp angular chiseled facets catch sunlight cleanly
BEVEL = 0.055    # metres: tight chiseled edge chamfer (not pillowy/rounded)


def merge(into, bm):
    me = bpy.data.meshes.new('tmp_slab')
    bm.to_mesh(me)
    bm.free()
    into.from_mesh(me)
    bpy.data.meshes.remove(me)


def cut(bm, co, no, keep_inner=True):
    """Slices the bmesh by a plane and caps the cut flat."""
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm, geom=geom, plane_co=co, plane_no=no,
        clear_outer=keep_inner, clear_inner=not keep_inner, dist=1e-5,
    )
    edges = [e for e in bm.edges if e.is_boundary]
    if edges:
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def rock_block(
    rng, cx, cy, z0, z1, wx, wy,
    yaw=0.0, taper=0.06, chips=5, crown_cuts=2, slope_top=0.0, sides=10,
):
    """One richly faceted angular sandstone prism: an irregular multi-sided polygon with jagged fractured
    profiles, sharp oblique side cleavage planes, and chiseled diagonal shoulder/crown facets."""
    h = z1 - z0
    hw, hd = wx * 0.5, wy * 0.5
    # Irregular 10-12 sided fractured angular hull (flattened slightly on cardinal axes so it stays architectural)
    ring = []
    for k in range(sides):
        ang = (k / sides) * math.tau + rng.uniform(-0.18, 0.18)
        # Superellipse-like boxy base with jagged corner protrusion/indentation
        ca, sa = math.cos(ang), math.sin(ang)
        box_r = 1.0 / max(abs(ca), abs(sa), 0.72)
        box_r = 0.55 + 0.45 * min(box_r, 1.32)
        jag = rng.uniform(0.84, 1.14)
        ring.append((ca * hw * box_r * jag, sa * hd * box_r * jag))

    pts = []
    # Strictly monotonic base -> slight inward taper up to flat/chiseled top (clean heightmap footprints, zero overhang)
    bev_z = min(0.14 * h, 0.22)
    levels = (
        (z0, 1.04),
        (z0 + bev_z, 1.0),
        (z1 - bev_z, 1.0 - taper),
        (z1, (1.0 - taper) * 0.96),
    )
    c, s = math.cos(yaw), math.sin(yaw)
    for z, sc in levels:
        for px, py in ring:
            lx = px * sc
            ly = py * sc
            rx = lx * c - ly * s + cx
            ry = lx * s + ly * c + cy
            dz = (lx / max(0.5, hw)) * slope_top if z >= z1 - bev_z else 0.0
            pts.append((rx, ry, z + dz + rng.uniform(-0.025, 0.025) * h))

    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    bmesh.ops.convex_hull(bm, input=list(bm.verts))

    # Crisp angular side cleavage planes (creates sharp multi-faceted vertical rock faces)
    center = Vector((cx, cy, (z0 + z1) * 0.5))
    for _ in range(chips):
        a = yaw + rng.uniform(0.0, math.tau)
        # Slightly upward-angled cleavage cuts keep base wide & monotonic while carving sharp vertical facets
        nz = rng.uniform(0.02, 0.42)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max((v.co - center).dot(no) for v in bm.verts)
        bite = min(wx, wy) * rng.uniform(0.08, 0.22)
        cut(bm, center + no * (far - bite), no, True)

    # Diagonal chiseled shoulder/crown facets slicing upper corners into angular bevelled planes
    top_center = Vector((cx, cy, z0 + h * 0.65))
    for _ in range(crown_cuts):
        a = yaw + rng.uniform(0.0, math.tau)
        nz = rng.uniform(0.48, 0.82)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max((v.co - top_center).dot(no) for v in bm.verts)
        bite = min(wx, wy, h) * rng.uniform(0.10, 0.24)
        cut(bm, top_center + no * (far - bite), no, True)

    return bm


def tiered_wall(rng, tiers, base_x=0.0, base_y=0.0, base_z=0.0, yaw=0.0, ribs=2):
    """Stacks staggered angular fractured sandstone tiers with protruding vertical buttress ribs,
    offset stepped sub-ledges, and chiseled talus corner wedges."""
    out = bmesh.new()
    z = base_z
    c, s = math.cos(yaw), math.sin(yaw)

    def place_local(lx, ly, lo, hi, w, d, lyaw, **kw):
        gx = base_x + lx * c - ly * s
        gy = base_y + lx * s + ly * c
        merge(out, rock_block(rng, gx, gy, lo, hi, w, d, yaw=yaw + lyaw, **kw))

    for i, (h, wx, wy, ox, oy, sub_blocks) in enumerate(tiers):
        lo = z - (0.18 if i > 0 else 0.0)
        # Main fractured sandstone tier
        place_local(
            ox, oy, lo, z + h, wx, wy,
            rng.uniform(-0.09, 0.09),
            taper=rng.uniform(0.04, 0.10),
            chips=rng.randint(5, 7),
            crown_cuts=rng.randint(2, 3),
            slope_top=rng.uniform(-0.12, 0.12),
            sides=10,
        )
        # Staggered interlocking side/front sub-blocks breaking silhouettes into stepped angular shelves
        for b in range(sub_blocks):
            side = -1 if b % 2 == 0 else 1
            sx = ox + side * wx * rng.uniform(0.24, 0.46)
            sy = oy + rng.uniform(-0.34, 0.42) * wy
            sw = wx * rng.uniform(0.32, 0.50)
            sd = wy * rng.uniform(0.36, 0.58)
            sh = h * rng.uniform(0.55, 0.96)
            place_local(
                sx, sy, lo, z + sh, sw, sd,
                rng.uniform(-0.32, 0.32),
                taper=rng.uniform(0.05, 0.12),
                chips=rng.randint(4, 6),
                crown_cuts=rng.randint(1, 2),
                slope_top=rng.uniform(-0.18, 0.18),
                sides=8,
            )
        z += h

    # Protruding vertical fractured cliff ribs / pilasters clinging to the front & flank faces
    total_h = z - base_z
    if tiers and ribs > 0:
        _, bw, bd, box, boy, _ = tiers[0]
        for r in range(ribs):
            t = (r + 0.5) / ribs
            rx = box + (t - 0.5) * bw * 0.72 + rng.uniform(-0.4, 0.4)
            ry = boy + bd * rng.uniform(0.26, 0.46)
            rw = bw * rng.uniform(0.24, 0.36)
            rd = bd * rng.uniform(0.28, 0.42)
            rh = total_h * rng.uniform(0.42, 0.78)
            place_local(
                rx, ry, base_z, base_z + rh, rw, rd,
                rng.uniform(-0.35, 0.35),
                taper=rng.uniform(0.08, 0.16),
                chips=5, crown_cuts=2,
                slope_top=rng.uniform(-0.22, 0.22),
                sides=8,
            )
    return out


def slab_terrace(seed):
    """B_slab_a: Broad multi-faceted stepped canyon terrace with jutting vertical cliff ribs & talus steps."""
    rng = random.Random(seed)
    out = tiered_wall(rng, [
        (1.6, 11.2, 8.2, 0.0, 0.4, 2),
        (2.1, 9.8, 6.4, -0.3, -0.8, 2),
        (2.3, 8.0, 5.0, 0.4, -1.6, 2),
        (2.0, 5.8, 3.8, -0.2, -2.2, 1),
    ], ribs=2)
    # Angular broken talus wedge braced at front-left base
    merge(out, rock_block(rng, -4.4, 2.8, 0.0, 2.2, 3.8, 3.0, yaw=0.38, taper=0.14, chips=5, crown_cuts=2, slope_top=0.25, sides=8))
    return out


def slab_corner(seed):
    """B_slab_b: Dramatic L-shaped angular cliff bastion with craggy corner pilasters and stepped elbow ledges."""
    rng = random.Random(seed)
    out = tiered_wall(rng, [
        (2.0, 10.4, 5.6, 0.0, -1.6, 2),
        (2.5, 9.0, 4.8, -0.4, -2.1, 1),
        (2.4, 7.2, 4.0, -0.7, -2.5, 1),
    ], ribs=2)
    wing = tiered_wall(rng, [
        (1.7, 5.4, 8.2, -3.5, 1.4, 1),
        (2.2, 4.4, 6.8, -3.8, 0.8, 1),
        (2.0, 3.4, 5.0, -4.1, 0.2, 1),
    ], yaw=0.10, ribs=1)
    merge(out, wing)
    # Stepped angular wedges tucked into the inner elbow
    merge(out, rock_block(rng, -0.2, 1.9, 0.0, 1.6, 3.8, 3.0, yaw=0.26, taper=0.10, chips=5, crown_cuts=2, sides=8))
    merge(out, rock_block(rng, 2.2, 1.2, 0.0, 2.6, 3.2, 2.8, yaw=-0.34, taper=0.12, chips=5, crown_cuts=2, sides=8))
    return out


def slab_split_mesa(seed):
    """B_slab_c: Twin-crag angular mesa split by a vertical fracture cleft, with jutting front ledges."""
    rng = random.Random(seed)
    left = tiered_wall(rng, [
        (2.0, 5.4, 6.6, -2.9, 0.0, 1),
        (2.6, 4.7, 5.6, -3.1, -0.3, 1),
        (2.5, 3.9, 4.6, -3.2, -0.5, 1),
    ], yaw=-0.09, ribs=1)
    right = tiered_wall(rng, [
        (1.8, 5.2, 6.2, 2.8, 0.3, 1),
        (2.2, 4.4, 5.2, 2.9, -0.1, 1),
        (2.0, 3.5, 4.1, 3.0, -0.3, 1),
    ], yaw=0.12, ribs=1)
    merge(left, right)
    # Fractured lower plinth & chiseled corner spur
    merge(left, rock_block(rng, 0.0, 2.0, 0.0, 1.7, 6.0, 3.4, yaw=0.06, taper=0.10, chips=5, crown_cuts=2, sides=8))
    merge(left, rock_block(rng, -4.8, 1.8, 0.0, 2.4, 3.0, 2.8, yaw=0.42, taper=0.14, chips=5, crown_cuts=2, sides=8))
    return left


def slab_outcrop(seed):
    """B_slab_d: Craggy multi-faceted angular sandstone boulder massif (7 interlocking chiseled prisms)."""
    rng = random.Random(seed)
    out = bmesh.new()
    merge(out, rock_block(rng, -0.3, 0.2, 0.0, 2.9, 5.4, 4.4, yaw=0.16, taper=0.09, chips=6, crown_cuts=3, slope_top=0.22, sides=10))
    merge(out, rock_block(rng, 2.5, 0.9, 0.0, 2.0, 3.9, 3.3, yaw=-0.34, taper=0.12, chips=5, crown_cuts=2, slope_top=-0.18, sides=8))
    merge(out, rock_block(rng, -2.6, 1.1, 0.0, 1.7, 3.5, 3.0, yaw=0.48, taper=0.12, chips=5, crown_cuts=2, slope_top=0.14, sides=8))
    merge(out, rock_block(rng, 0.2, -1.6, 0.0, 4.3, 4.8, 3.8, yaw=-0.14, taper=0.08, chips=6, crown_cuts=3, slope_top=-0.26, sides=10))
    merge(out, rock_block(rng, 1.7, -1.1, 0.0, 3.3, 3.4, 3.0, yaw=0.32, taper=0.10, chips=5, crown_cuts=2, slope_top=0.18, sides=8))
    merge(out, rock_block(rng, -1.8, -1.2, 0.0, 2.7, 3.2, 2.8, yaw=-0.42, taper=0.12, chips=5, crown_cuts=2, slope_top=-0.16, sides=8))
    merge(out, rock_block(rng, 0.6, 2.1, 0.0, 1.4, 3.2, 2.4, yaw=0.24, taper=0.14, chips=4, crown_cuts=2, sides=8))
    return out


def slab_buttress(seed):
    """B_slab_e: Tall sheer fluted cliff buttress (5 stepped sandstone tiers wrapped in angular rock ribs)."""
    rng = random.Random(seed)
    return tiered_wall(rng, [
        (2.2, 9.0, 7.2, 0.0, 0.5, 2),
        (2.6, 8.0, 6.2, 0.2, 0.0, 2),
        (2.8, 7.0, 5.4, -0.2, -0.4, 2),
        (2.4, 6.0, 4.8, 0.1, -0.7, 1),
        (2.1, 4.8, 3.9, -0.1, -0.9, 1),
    ], ribs=3)


def slab_ledge(seed):
    """B_slab_f: Fractured angular table-rock / stepped crag ledge for mid-canyon cover."""
    rng = random.Random(seed)
    out = tiered_wall(rng, [
        (1.4, 8.6, 6.2, 0.0, 0.3, 2),
        (1.6, 6.4, 4.4, -0.6, -0.7, 2),
    ], ribs=2)
    merge(out, rock_block(rng, -2.5, -1.2, 1.2, 3.8, 4.2, 3.2, yaw=0.22, taper=0.10, chips=6, crown_cuts=3, slope_top=-0.22, sides=9))
    merge(out, rock_block(rng, 3.2, -0.8, 0.0, 2.5, 3.2, 2.8, yaw=-0.38, taper=0.12, chips=5, crown_cuts=2, slope_top=0.18, sides=8))
    return out


def slab_crag_ridge(seed):
    """B_slab_g: Asymmetric jagged stepped crag massif with bold diagonal strata shoulders and side cascades."""
    rng = random.Random(seed)
    out = tiered_wall(rng, [
        (2.0, 10.6, 7.6, -0.4, 0.3, 2),
        (2.4, 8.4, 6.0, -1.1, -0.4, 2),
        (2.5, 6.0, 4.6, -1.8, -0.9, 1),
        (2.2, 4.0, 3.4, -2.2, -1.2, 1),
    ], ribs=2)
    # Cascading fractured shoulder stepping down to the right
    cascade = tiered_wall(rng, [
        (1.7, 5.4, 5.2, 3.6, 0.6, 1),
        (1.9, 4.0, 4.0, 3.0, 0.0, 1),
    ], yaw=-0.22, ribs=1)
    merge(out, cascade)
    return out


def slab_monolith_cluster(seed):
    """B_slab_h: Clustered angular cleaved sandstone monoliths with sharp diagonal facets (hero mid-arena rocks)."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Tall fractured core prism + flanking stepped angular blocks
    merge(out, rock_block(rng, 0.0, -0.4, 0.0, 5.6, 4.6, 4.0, yaw=0.18, taper=0.12, chips=7, crown_cuts=3, slope_top=-0.32, sides=10))
    merge(out, rock_block(rng, -2.6, 0.6, 0.0, 3.8, 3.8, 3.4, yaw=-0.36, taper=0.11, chips=6, crown_cuts=3, slope_top=0.28, sides=9))
    merge(out, rock_block(rng, 2.7, 0.4, 0.0, 3.2, 4.0, 3.2, yaw=0.44, taper=0.12, chips=6, crown_cuts=2, slope_top=-0.22, sides=9))
    merge(out, rock_block(rng, 0.4, 2.2, 0.0, 2.2, 4.2, 2.8, yaw=-0.16, taper=0.14, chips=5, crown_cuts=2, slope_top=0.16, sides=8))
    merge(out, rock_block(rng, -1.6, -2.3, 0.0, 2.6, 3.4, 2.8, yaw=0.52, taper=0.12, chips=5, crown_cuts=2, sides=8))
    merge(out, rock_block(rng, 2.0, -2.0, 0.0, 4.1, 3.2, 3.0, yaw=-0.28, taper=0.10, chips=5, crown_cuts=3, slope_top=0.20, sides=8))
    return out


PIECES = {
    'B_slab_a': lambda: slab_terrace(307),
    'B_slab_b': lambda: slab_corner(311),
    'B_slab_c': lambda: slab_split_mesa(317),
    'B_slab_d': lambda: slab_outcrop(331),
    'B_slab_e': lambda: slab_buttress(337),
    'B_slab_f': lambda: slab_ledge(347),
    'B_slab_g': lambda: slab_crag_ridge(353),
    'B_slab_h': lambda: slab_monolith_cluster(359),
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
    # Arrange in a clean 2x4 grid so all 8 detailed rock shapes read big and sharp
    cols = 4
    col_step, row_step = 16.5, 16.0
    for idx, ob in enumerate(made):
        r, col = divmod(idx, cols)
        ob.location.x = (col - 1.5) * col_step
        ob.location.y = (0.5 - r) * row_step
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'SINGLE'
    sh.single_color = (0.68, 0.56, 0.42)
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.cavity_ridge_factor = 1.4
    sh.cavity_valley_factor = 1.4
    sc.render.resolution_x, sc.render.resolution_y = 1800, 1000
    sc.render.image_settings.file_format = 'PNG'
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 74.0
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

    aim((0.0, -56.0, 56.0), (0.0, 0.0, 3.0), 'slabs-game.png')
    aim((38.0, -52.0, 42.0), (0.0, 0.0, 3.0), 'slabs-three-quarter.png')
