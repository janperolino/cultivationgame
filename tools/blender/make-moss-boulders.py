# Weathered rounded moss/granite boulders, whaleback outcrops & rolling Shan-Shui dome massifs (Forest / Field / Village):
# Dedicated organic weathered silhouette family (B_moss_a..f) built from sculpted harmonic-deformed rounded domes,
# smooth pillowed granite tors, and softly cleft river-worn boulders — offering calm broad curved painterly planes
# completely distinct from sharp chiseled sandstone canyon blocks.
#
#   B_moss_a : Rolling weathered Shan-Shui granite dome ridge massif (forest, field & village backdrop/flanks)
#   B_moss_b : Stacked weathered granite tor cushions with soft horizontal seams (forest/field stacks)
#   B_moss_c : Low elongated whaleback mossy hillside outcrop (forest/field stacks & boulders)
#   B_moss_d : Nestled cluster of 4 smooth river-worn granite boulders (forest/field boulders)
#   B_moss_e : Gently split rounded mossy boulder monolith with soft weathered cleft (forest/field boulders)
#   B_moss_f : Smooth low mossy field stone / stepping pebble cluster (forest/field/village stones)
#
# Writes public/kit/dress/B_moss_<a..f>.gltf.
# With --render <dir> writes Workbench contact sheets (game ~45 deg and hero low-3/4 angle).
import bpy, bmesh, math, os, random, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

DISSOLVE = 6.5   # degrees: smooth broad organic curves with calm painterly facets
HARD = 34.0      # degrees: only genuine clefts/shoulders sharpen; dome curves stay silky smooth
BEVEL = 0.08     # metres: soft weathered granite rounding


def merge(into, bm):
    me = bpy.data.meshes.new('tmp_moss')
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


def weathered_dome(
    rng, cx, cy, z0, rx, ry, rz,
    yaw=0.0, flat_top=0.18, sink=0.22,
    lobe_amp=0.14, soft_cuts=2, subdiv=2,
):
    """Sculpts one softly weathered, organic rounded granite boulder or Shan-Shui dome:
    subdivided icosphere shaped with low-frequency harmonic swells, broad gently flattened mossy crown,
    anchored ground skirt, and 1-2 subtle weathered planar shoulders (never spiky or boxy)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)

    # Seeded low-frequency harmonic phases for organic, non-spherical boulder fullness
    p1 = rng.uniform(0.0, math.tau)
    p2 = rng.uniform(0.0, math.tau)
    p3 = rng.uniform(0.0, math.tau)
    lean_x = rng.uniform(-0.14, 0.14)
    lean_y = rng.uniform(-0.14, 0.14)

    cz, sz = math.cos(yaw), math.sin(yaw)
    for v in bm.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        # Broad smooth harmonic undulation (creates natural pillowed granite bulges)
        swell = (
            1.0
            + lobe_amp * math.sin(nx * 2.1 + p1) * math.cos(ny * 1.7 + p2)
            + (lobe_amp * 0.65) * math.cos(nz * 2.3 + nx * 1.4 + p3)
        )
        x = nx * rx * swell
        y = ny * ry * swell
        z = nz * rz * swell

        # Softly cushion/flatten the very crown so moss/grass feels natural on top
        if nz > 0.35:
            t = (nz - 0.35) / 0.65
            z -= flat_top * rz * (t ** 1.7)

        # Gentle upward lean & broad stable grounded lower skirt
        up_t = max(0.0, (nz + 1.0) * 0.5)
        skirt = 1.0 + 0.10 * max(0.0, 0.3 - nz)
        x = x * skirt + lean_x * rx * up_t
        y = y * skirt + lean_y * ry * up_t

        # Rotate & lift so bottom sinks by `sink` share of rz before clean ground cut
        gx = cx + x * cz - y * sz
        gy = cy + x * sz + y * cz
        gz = z0 + z + rz * (1.0 - sink)
        v.co = Vector((gx, gy, gz))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Just 1-2 gentle weathered planar shoulders (softly breaks pure ellipsoid without making a sharp canyon block)
    center = Vector((cx, cy, z0 + rz * (0.85 - sink)))
    for _ in range(soft_cuts):
        a = yaw + rng.uniform(0.0, math.tau)
        nz = rng.uniform(0.18, 0.58)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max((v.co - center).dot(no) for v in bm.verts)
        bite = min(rx, ry, rz) * rng.uniform(0.06, 0.13)
        cut(bm, center + no * (far - bite), no, True)

    # Plant cleanly flush on z = z0
    cut(bm, Vector((0.0, 0.0, z0)), Vector((0.0, 0.0, -1.0)), True)
    return bm


def moss_shanshui_massif(seed):
    """B_moss_a: Sweeping weathered Shan-Shui granite ridge massif (broad rolling hogback slopes with soft
    exposed granite dome shoulders — replaces puffy blobs and sharp desert mesas on Forest/Field horizons)."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Elongated asymmetrical main hogback granite ridge (broad & grounded, gently sloping flanks)
    merge(out, weathered_dome(rng, -1.0, -1.0, 0.0, 14.5, 9.2, 11.8, yaw=0.12, flat_top=0.10, sink=0.44, lobe_amp=0.16, soft_cuts=4, subdiv=3))
    # Sweeping lower left spur sloping gracefully down into the meadow
    merge(out, weathered_dome(rng, -12.2, 1.6, 0.0, 10.6, 7.2, 7.6, yaw=-0.22, flat_top=0.14, sink=0.48, lobe_amp=0.15, soft_cuts=3, subdiv=3))
    # Stepped right granite shoulder dome with crisp weathered cliff cheek
    merge(out, weathered_dome(rng, 10.4, 0.6, 0.0, 9.8, 7.0, 8.8, yaw=0.28, flat_top=0.16, sink=0.45, lobe_amp=0.15, soft_cuts=4, subdiv=3))
    # Lower foreground weathered granite apron & mossy knoll
    merge(out, weathered_dome(rng, 2.6, 5.2, 0.0, 9.2, 5.8, 5.0, yaw=-0.15, flat_top=0.22, sink=0.48, lobe_amp=0.14, soft_cuts=3, subdiv=2))
    merge(out, weathered_dome(rng, -7.8, 4.8, 0.0, 7.2, 5.0, 4.2, yaw=0.35, flat_top=0.24, sink=0.48, lobe_amp=0.13, soft_cuts=2, subdiv=2))
    return out


def moss_granite_tor(seed):
    """B_moss_b: Sculptural weathered granite tor — broad grounded dome supporting an offset leaning capstone
    boulder and nestled mossy side stones (organic highland/forest landmark)."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Broad slanted weathered granite bedrock mound
    merge(out, weathered_dome(rng, -0.4, 0.0, 0.0, 5.4, 4.4, 3.0, yaw=0.16, flat_top=0.20, sink=0.38, lobe_amp=0.14, soft_cuts=3, subdiv=3))
    # Offset perched rounded boulder resting asymmetrically across the upper left shoulder
    merge(out, weathered_dome(rng, -1.6, -0.5, 2.0, 3.4, 3.0, 2.8, yaw=-0.38, flat_top=0.16, sink=0.34, lobe_amp=0.15, soft_cuts=2, subdiv=3))
    # Secondary wedged shoulder boulder leaning against the right flank
    merge(out, weathered_dome(rng, 3.2, 0.8, 0.0, 3.1, 2.7, 2.6, yaw=0.52, flat_top=0.18, sink=0.36, lobe_amp=0.14, soft_cuts=2, subdiv=3))
    # Low mossy cobblestone nestled in front
    merge(out, weathered_dome(rng, 0.8, 3.0, 0.0, 2.1, 1.8, 1.3, yaw=-0.65, flat_top=0.24, sink=0.42, lobe_amp=0.12, soft_cuts=1, subdiv=2))
    return out


def moss_whaleback_outcrop(seed):
    """B_moss_c: Low elongated whaleback mossy granite outcrop nestled gently into rolling turf."""
    rng = random.Random(seed)
    out = weathered_dome(rng, 0.0, 0.0, 0.0, 5.8, 3.4, 2.6, yaw=0.08, flat_top=0.22, sink=0.40, lobe_amp=0.15, soft_cuts=2, subdiv=3)
    merge(out, weathered_dome(rng, -3.4, 1.2, 0.0, 3.2, 2.4, 1.8, yaw=-0.35, flat_top=0.24, sink=0.42, lobe_amp=0.14, soft_cuts=1, subdiv=2))
    merge(out, weathered_dome(rng, 3.6, -0.9, 0.0, 2.8, 2.2, 1.5, yaw=0.44, flat_top=0.22, sink=0.42, lobe_amp=0.14, soft_cuts=1, subdiv=2))
    return out


def moss_boulder_cluster(seed):
    """B_moss_d: Nestled cluster of 4 smooth river-worn mossy granite boulders for forest & field cover."""
    rng = random.Random(seed)
    out = bmesh.new()
    merge(out, weathered_dome(rng, -0.4, -0.3, 0.0, 2.8, 2.4, 2.3, yaw=0.22, flat_top=0.18, sink=0.34, lobe_amp=0.14, soft_cuts=2, subdiv=3))
    merge(out, weathered_dome(rng, 2.1, 0.6, 0.0, 2.1, 1.8, 1.6, yaw=-0.48, flat_top=0.20, sink=0.36, lobe_amp=0.13, soft_cuts=1, subdiv=2))
    merge(out, weathered_dome(rng, -2.2, 1.1, 0.0, 1.8, 1.6, 1.4, yaw=0.72, flat_top=0.22, sink=0.38, lobe_amp=0.14, soft_cuts=1, subdiv=2))
    merge(out, weathered_dome(rng, 0.6, -2.0, 0.0, 1.6, 1.5, 1.2, yaw=1.20, flat_top=0.20, sink=0.38, lobe_amp=0.12, soft_cuts=1, subdiv=2))
    return out


def moss_split_boulder(seed):
    """B_moss_e: Broad rounded mossy boulder gently cleft down the middle (classic forest clearing landmark)."""
    rng = random.Random(seed)
    whole = weathered_dome(rng, 0.0, 0.0, 0.0, 3.4, 2.9, 2.8, yaw=0.16, flat_top=0.18, sink=0.32, lobe_amp=0.15, soft_cuts=1, subdiv=3)
    other = whole.copy()
    no = Vector((0.88, 0.44, 0.16)).normalized()
    # Separate cleanly along a weathered diagonal moss cleft
    cut(whole, -no * 0.22, no, True)
    cut(other, no * 0.22, no, False)
    # Settle the smaller cleaved half slightly outward and down
    for v in other.verts:
        v.co += Vector((0.35, 0.18, -0.18))
    cut(other, Vector((0.0, 0.0, 0.0)), Vector((0.0, 0.0, -1.0)), True)
    merge(whole, other)
    # Small companion mossy cobblestone tucked by the cleft
    merge(whole, weathered_dome(rng, -2.4, 1.4, 0.0, 1.3, 1.1, 0.9, yaw=0.5, flat_top=0.20, sink=0.38, lobe_amp=0.12, soft_cuts=0, subdiv=2))
    return whole


def moss_field_stones(seed):
    """B_moss_f: Smooth low mossy field stones & rounded granite pebbles for open meadow & woodland floors."""
    rng = random.Random(seed)
    out = bmesh.new()
    merge(out, weathered_dome(rng, 0.0, 0.0, 0.0, 1.5, 1.2, 0.85, yaw=0.30, flat_top=0.26, sink=0.40, lobe_amp=0.12, soft_cuts=1, subdiv=2))
    merge(out, weathered_dome(rng, -1.4, 0.7, 0.0, 1.1, 0.9, 0.62, yaw=-0.55, flat_top=0.24, sink=0.42, lobe_amp=0.12, soft_cuts=0, subdiv=2))
    merge(out, weathered_dome(rng, 1.3, -0.6, 0.0, 0.95, 0.85, 0.55, yaw=0.92, flat_top=0.22, sink=0.42, lobe_amp=0.12, soft_cuts=0, subdiv=2))
    merge(out, weathered_dome(rng, 0.5, 1.1, 0.0, 0.75, 0.65, 0.42, yaw=-1.10, flat_top=0.22, sink=0.42, lobe_amp=0.10, soft_cuts=0, subdiv=2))
    return out


PIECES = {
    'B_moss_a': lambda: moss_shanshui_massif(809),
    'B_moss_b': lambda: moss_granite_tor(811),
    'B_moss_c': lambda: moss_whaleback_outcrop(821),
    'B_moss_d': lambda: moss_boulder_cluster(823),
    'B_moss_e': lambda: moss_split_boulder(827),
    'B_moss_f': lambda: moss_field_stones(829),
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
    bev.width, bev.segments, bev.limit_method = BEVEL, 2, 'ANGLE'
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
        x += ob.dimensions.x + 4.5
    mid = (x - 4.5) * 0.5
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'SINGLE'
    sh.single_color = (0.50, 0.56, 0.44)
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.cavity_ridge_factor = 1.2
    sh.cavity_valley_factor = 1.3
    sc.render.resolution_x, sc.render.resolution_y = 2200, 760
    sc.render.image_settings.file_format = 'PNG'
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = x * 1.05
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

    aim((mid, -85.0, 52.0), (mid, 0.0, 4.5), 'moss-game.png')
    aim((mid + 18.0, -90.0, 16.0), (mid, 0.0, 5.0), 'moss-hero.png')
