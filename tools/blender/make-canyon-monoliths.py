# Mega-scale xianxia monoliths, Zhangjiajie spires & stepped mountain massifs (Shadowed ochre - Canyon):
# Dedicated macro-scale assets (B_mono_a..f) built specifically to scale 30m-320m tall for pillars, giants,
# canyon rims, and backdrop peaks — separate from medium cliff slabs (B_slab_a/b/c/e/g) and small arena
# boulders/outcrops (B_slab_d/f/h).
#
# Each monolith layers:
#   1. Flared diagonal mountain root buttresses anchoring the base
#   2. Multi-tier stepped angular sandstone shafts with recessed strata notches & diagonal cleavage facets
#   3. Subsidiary flanking crag spires, cantilevered sky-ledges, and razor-cleft vertical ridges
#
# Writes public/kit/dress/B_mono_<a..f>.gltf (same export contract as make-rocks.py).
# With --render <dir> writes a 2x3 Workbench contact sheet (game ~45 deg and hero low-3/4 angle).
import bpy, bmesh, math, os, random, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

DISSOLVE = 6.0   # degrees: merge coplanar triangles into crisp flat architectural faces
HARD = 23.0      # degrees: sharp faceted rock ridges catch golden sunlight
BEVEL = 0.08     # metres: crisp scaled chamfer that reads cleanly at 30m-200m


def merge(into, bm):
    me = bpy.data.meshes.new('tmp_mono')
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


def crag_prism(
    rng, cx, cy, z0, z1, wx, wy,
    yaw=0.0, taper=0.10, lean_x=0.0, lean_y=0.0,
    chips=5, crown_cuts=2, slope_top=0.0, sides=9, flare_base=1.05,
):
    """One angular faceted sandstone monolith prism: irregular polygon with crisp diagonal cleavage cuts,
    optional directional lean, and monotonic base flare for clean heightmap footprints."""
    h = z1 - z0
    hw, hd = wx * 0.5, wy * 0.5
    ring = []
    for k in range(sides):
        ang = (k / sides) * math.tau + rng.uniform(-0.18, 0.18)
        ca, sa = math.cos(ang), math.sin(ang)
        box_r = 1.0 / max(abs(ca), abs(sa), 0.72)
        box_r = 0.52 + 0.48 * min(box_r, 1.32)
        jag = rng.uniform(0.82, 1.16)
        ring.append((ca * hw * box_r * jag, sa * hd * box_r * jag))

    bev_z = min(0.12 * h, 0.35)
    levels = (
        (z0, flare_base, 0.0),
        (z0 + bev_z, 1.0, bev_z / max(h, 0.1)),
        (z1 - bev_z, 1.0 - taper, 1.0 - bev_z / max(h, 0.1)),
        (z1, (1.0 - taper) * 0.94, 1.0),
    )
    c, s = math.cos(yaw), math.sin(yaw)
    pts = []
    for z, sc, t in levels:
        ox = cx + lean_x * h * t
        oy = cy + lean_y * h * t
        for px, py in ring:
            lx = px * sc
            ly = py * sc
            rx = lx * c - ly * s + ox
            ry = lx * s + ly * c + oy
            dz = (lx / max(0.5, hw)) * slope_top if t > 0.75 else 0.0
            pts.append((rx, ry, z + dz + rng.uniform(-0.02, 0.02) * h))

    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    bmesh.ops.convex_hull(bm, input=list(bm.verts))

    mid = Vector((cx + lean_x * h * 0.5, cy + lean_y * h * 0.5, (z0 + z1) * 0.5))
    for _ in range(chips):
        a = yaw + rng.uniform(0.0, math.tau)
        nz = rng.uniform(0.02, 0.38)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max((v.co - mid).dot(no) for v in bm.verts)
        bite = min(wx, wy) * rng.uniform(0.08, 0.22)
        cut(bm, mid + no * (far - bite), no, True)

    top_mid = Vector((cx + lean_x * h, cy + lean_y * h, z0 + h * 0.72))
    for _ in range(crown_cuts):
        a = yaw + rng.uniform(0.0, math.tau)
        nz = rng.uniform(0.42, 0.80)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max((v.co - top_mid).dot(no) for v in bm.verts)
        bite = min(wx, wy, h) * rng.uniform(0.10, 0.28)
        cut(bm, top_mid + no * (far - bite), no, True)

    return bm


def stacked_spire(rng, tiers, base_x=0.0, base_y=0.0, base_z=0.0, yaw=0.0, lean_x=0.0, lean_y=0.0):
    """Stacks narrowing/cantilevered angular strata tiers solidly embedded into each other."""
    out = bmesh.new()
    z = base_z
    c, s = math.cos(yaw), math.sin(yaw)
    for i, (h, wx, wy, ox, oy, slope_top) in enumerate(tiers):
        # Deep 0.85m vertical overlap so tilted/chiseled tiers lock solidly together with zero narrow necks
        lo = z - (0.85 if i > 0 else 0.0)
        dx = ox + lean_x * (z - base_z)
        dy = oy + lean_y * (z - base_z)
        gx = base_x + dx * c - dy * s
        gy = base_y + dx * s + dy * c
        merge(out, crag_prism(
            rng, gx, gy, lo, z + h, wx, wy,
            yaw=yaw + rng.uniform(-0.14, 0.14),
            taper=rng.uniform(0.05, 0.14),
            lean_x=lean_x * 0.45, lean_y=lean_y * 0.45,
            chips=rng.randint(4, 6),
            crown_cuts=rng.randint(1, 3) if i == len(tiers) - 1 else 1,
            slope_top=slope_top,
            sides=9,
            flare_base=1.08 if i == 0 else 1.04,
        ))
        z += h
    return out


def root_buttresses(rng, out, count, base_r, h_min, h_max, yaw0=0.0):
    """Adds flared diagonal mountain root ridges around a monolith's foot so it anchors massively into cliffs."""
    for k in range(count):
        a = yaw0 + (k / count) * math.tau + rng.uniform(-0.32, 0.32)
        dist = base_r * rng.uniform(0.55, 0.88)
        bx, by = math.cos(a) * dist, math.sin(a) * dist
        bh = rng.uniform(h_min, h_max)
        bw = base_r * rng.uniform(0.52, 0.82)
        bd = base_r * rng.uniform(0.42, 0.68)
        # Lean inward toward core so buttress braces the main spire
        lx = -math.cos(a) * rng.uniform(0.06, 0.14)
        ly = -math.sin(a) * rng.uniform(0.06, 0.14)
        merge(out, crag_prism(
            rng, bx, by, 0.0, bh, bw, bd,
            yaw=a + rng.uniform(-0.25, 0.25),
            taper=rng.uniform(0.14, 0.26),
            lean_x=lx, lean_y=ly,
            chips=5, crown_cuts=2,
            slope_top=rng.uniform(0.25, 0.55),
            sides=8, flare_base=1.10,
        ))


def mono_sky_tower(seed):
    """B_mono_a: Soaring stepped Zhangjiajie monolith tower with sky-shelves, flanking vertical fin & root buttresses."""
    rng = random.Random(seed)
    out = stacked_spire(rng, [
        (4.8, 8.6, 7.6, 0.0, 0.0, 0.15),
        (5.4, 7.2, 6.2, -0.3, 0.2, -0.20),
        (5.6, 6.6, 5.4, 0.4, -0.3, 0.18),
        (5.2, 5.2, 4.6, 0.1, -0.2, -0.25),
        (4.6, 4.4, 3.8, -0.2, 0.1, 0.35),
    ])
    # Flanking subsidiary crag pinnacle stepping up the right flank
    flank = stacked_spire(rng, [
        (4.2, 4.8, 4.6, 3.6, 0.9, 0.22),
        (4.8, 3.8, 3.6, 3.8, 0.6, -0.30),
        (4.6, 3.0, 2.8, 3.5, 0.4, 0.40),
    ], yaw=0.22)
    merge(out, flank)
    # Secondary stepped shoulder ledge on left
    merge(out, stacked_spire(rng, [
        (4.0, 4.6, 4.2, -3.5, -0.8, -0.18),
        (4.4, 3.6, 3.2, -3.4, -0.9, 0.32),
    ], yaw=-0.18))
    root_buttresses(rng, out, 4, 4.8, 4.5, 9.0, yaw0=0.4)
    return out


def mono_sword_peak(seed):
    """B_mono_b: Razor-cleft twin-blade xianxia sword peak (Jianfeng) split by a soaring vertical gorge."""
    rng = random.Random(seed)
    # Taller primary sword blade
    left = stacked_spire(rng, [
        (5.0, 6.0, 6.6, -2.5, 0.0, 0.20),
        (6.0, 5.0, 5.6, -2.7, -0.2, -0.24),
        (6.2, 4.2, 4.6, -2.8, -0.3, 0.35),
        (5.8, 3.2, 3.6, -2.9, -0.2, -0.65),
        (4.4, 2.2, 2.6, -3.0, -0.1, -0.85),
    ], lean_x=-0.04)
    # Secondary shorter twin blade leaning slightly outward
    right = stacked_spire(rng, [
        (4.6, 5.4, 5.8, 2.7, 0.4, -0.18),
        (5.4, 4.4, 4.8, 2.9, 0.3, 0.26),
        (5.4, 3.4, 3.8, 3.1, 0.2, 0.55),
        (4.0, 2.4, 2.8, 3.2, 0.2, 0.72),
    ], lean_x=0.05)
    merge(left, right)
    # Shared fractured mountain plinth joining the twin blades at the base
    merge(left, crag_prism(rng, 0.0, 0.3, 0.0, 6.2, 9.8, 7.6, yaw=0.08, taper=0.14, chips=6, crown_cuts=2, sides=10))
    root_buttresses(rng, left, 4, 5.0, 4.0, 8.5, yaw0=0.8)
    return left


def mono_citadel_mesa(seed):
    """B_mono_c: Monumental tiered xianxia mountain massif (for 35-70m canyon rims & massive stepped buttes)."""
    rng = random.Random(seed)
    out = stacked_spire(rng, [
        (3.8, 15.2, 11.4, 0.0, 0.5, 0.10),
        (4.4, 13.0, 9.6, -0.5, -0.6, -0.14),
        (4.6, 10.6, 7.8, 0.4, -1.2, 0.16),
        (4.0, 8.0, 6.0, -0.3, -1.6, -0.18),
        (3.2, 5.6, 4.4, 0.2, -1.8, 0.22),
    ])
    # Flanking crag bastion tower on right ridge
    merge(out, stacked_spire(rng, [
        (3.6, 6.2, 6.0, 6.2, 1.4, 0.20),
        (4.2, 4.8, 4.8, 6.0, 1.0, -0.28),
        (4.4, 3.4, 3.6, 5.8, 0.6, 0.42),
    ], yaw=0.28))
    # Cascading stepped mountain spur on left
    merge(out, stacked_spire(rng, [
        (3.4, 6.4, 6.4, -6.0, 1.6, -0.22),
        (3.8, 4.6, 4.8, -5.6, 1.0, 0.30),
    ], yaw=-0.30))
    root_buttresses(rng, out, 4, 6.8, 4.0, 7.8, yaw0=0.2)
    return out


def mono_fang_peak(seed):
    """B_mono_d: Dramatic wind-carved leaning diagonal fang peak with cascading stepped rock shoulders."""
    rng = random.Random(seed)
    out = stacked_spire(rng, [
        (4.8, 9.4, 8.0, -0.6, 0.0, 0.22),
        (5.4, 7.8, 6.6, -0.2, -0.2, 0.26),
        (5.6, 6.2, 5.4, 0.2, -0.3, 0.34),
        (5.4, 4.8, 4.2, 0.6, -0.3, 0.44),
        (4.6, 3.4, 3.2, 0.9, -0.2, 0.62),
    ], lean_x=0.05)
    # Stepped cascading crag tail bracing the windward back side
    merge(out, stacked_spire(rng, [
        (4.2, 6.4, 5.6, -4.4, 0.4, -0.25),
        (4.4, 4.8, 4.4, -4.0, 0.2, -0.32),
        (4.0, 3.4, 3.4, -3.5, 0.0, -0.38),
    ], yaw=-0.12))
    root_buttresses(rng, out, 4, 5.2, 4.0, 8.2, yaw0=1.1)
    return out


def mono_triple_crown(seed):
    """B_mono_e: Three soaring faceted stone-forest spires clustered off one fractured mountain plinth."""
    rng = random.Random(seed)
    out = crag_prism(rng, 0.0, 0.0, 0.0, 5.4, 11.4, 9.4, yaw=0.14, taper=0.16, chips=6, crown_cuts=2, sides=10, flare_base=1.08)
    # Central tall crown
    merge(out, stacked_spire(rng, [
        (5.6, 5.6, 5.2, -0.2, -0.8, 0.22),
        (6.0, 4.4, 4.2, -0.3, -0.9, -0.28),
        (5.8, 3.4, 3.2, -0.2, -1.0, 0.42),
        (4.6, 2.4, 2.4, -0.1, -1.0, -0.60),
    ], base_z=4.2))
    # Left medium spire
    merge(out, stacked_spire(rng, [
        (4.8, 4.4, 4.2, -3.8, 1.4, -0.25),
        (5.2, 3.4, 3.2, -4.0, 1.3, 0.38),
        (4.2, 2.4, 2.4, -4.1, 1.2, -0.52),
    ], base_z=3.4, yaw=0.35))
    # Right slender spire
    merge(out, stacked_spire(rng, [
        (4.4, 4.2, 3.8, 3.8, 1.2, 0.30),
        (4.8, 3.2, 3.0, 4.0, 1.0, -0.40),
        (3.6, 2.2, 2.2, 4.1, 0.9, 0.55),
    ], base_z=3.0, yaw=-0.28))
    root_buttresses(rng, out, 4, 5.6, 3.5, 7.2, yaw0=0.5)
    return out


def mono_wall_massif(seed):
    """B_mono_f: Grand sweeping canyon-rim mountain wall massif with deep vertical cleft ribs & cascading ridges."""
    rng = random.Random(seed)
    left = stacked_spire(rng, [
        (4.0, 8.6, 7.4, -4.2, -0.4, 0.16),
        (4.6, 7.4, 6.2, -4.4, -0.8, -0.20),
        (4.8, 5.8, 5.0, -4.5, -1.1, 0.28),
        (4.2, 4.0, 3.6, -4.6, -1.3, -0.45),
    ], yaw=-0.12)
    right = stacked_spire(rng, [
        (3.8, 8.4, 7.2, 4.0, 0.2, -0.15),
        (4.4, 7.0, 6.0, 4.2, -0.2, 0.22),
        (4.2, 5.4, 4.8, 4.3, -0.5, -0.32),
        (3.4, 3.8, 3.4, 4.4, -0.7, 0.40),
    ], yaw=0.14)
    merge(left, right)
    # Central stepped saddle & forward cliff prow
    merge(left, stacked_spire(rng, [
        (3.8, 8.0, 8.2, 0.0, 1.4, 0.14),
        (4.2, 6.2, 6.2, -0.2, 0.6, -0.22),
        (3.6, 4.4, 4.4, 0.1, 0.0, 0.30),
    ]))
    root_buttresses(rng, left, 4, 6.8, 3.8, 7.5, yaw0=0.0)
    return left


PIECES = {
    'B_mono_a': lambda: mono_sky_tower(401),
    'B_mono_b': lambda: mono_sword_peak(409),
    'B_mono_c': lambda: mono_citadel_mesa(419),
    'B_mono_d': lambda: mono_fang_peak(421),
    'B_mono_e': lambda: mono_triple_crown(431),
    'B_mono_f': lambda: mono_wall_massif(439),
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
    # Single clean horizontal lineup so tall 26m spires never overlap each other
    step_x = 19.5
    for idx, ob in enumerate(made):
        ob.location.x = (idx - (len(made) - 1) / 2.0) * step_x
        ob.location.y = 0.0
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'SINGLE'
    sh.single_color = (0.68, 0.56, 0.42)
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.cavity_ridge_factor = 1.4
    sh.cavity_valley_factor = 1.4
    sc.render.resolution_x, sc.render.resolution_y = 2100, 720
    sc.render.image_settings.file_format = 'PNG'
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 126.0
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

    aim((0.0, -90.0, 62.0), (0.0, 0.0, 12.0), 'monoliths-game.png')
    aim((42.0, -88.0, 26.0), (0.0, 0.0, 12.0), 'monoliths-hero.png')
