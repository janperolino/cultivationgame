# Weathered angular granite outcrops, stepped hillside tors & boulder clusters (Open Field / Ancient Forest / Village):
# Upgraded sculpted silhouette family (B_moss_a..f) matching the xianxia concept look: bold, grounded,
# multi-planar weathered granite blocks with crisp sunlit/shadowed cleavage cheeks, stepped mossy cap ledges,
# and clustered talus aprons (replacing smooth cartoon egg domes).
#
#   B_moss_a : Sweeping stepped weathered granite hillside massif (forest, field & village backdrop/flanks)
#   B_moss_b : Layered granite outcrop tor with cantilevered cap slab & talus skirt (forest/field stacks)
#   B_moss_c : Elongated fractured angular granite ridge outcrop (forest/field stacks & hero outcrops)
#   B_moss_d : Hero 6-stone weathered angular granite boulder cluster (forest/field boulders)
#   B_moss_e : Split angular granite monolith with diagonal V-fissure & fragments (forest/field boulders)
#   B_moss_f : Low angular weathered granite stepping outcrops & field stones (forest/field/village stones)
#
# Writes public/kit/dress/B_moss_<a..f>.gltf.
# With --render <dir> writes Workbench contact sheets (game ~45 deg and hero low-3/4 angle).
import bpy, bmesh, math, os, random, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

DISSOLVE = 3.5   # degrees: crisp broad weathered granite planes
HARD = 24.0      # degrees: sharp granite cleavage cheeks with softly chamfered weathered corners
BEVEL = 0.065    # metres: weathered granite edge rounding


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


def granite_block(
    rng, cx, cy, z0, rx, ry, rz,
    yaw=0.0, sink=0.26, cap_tilt=0.22,
    side_cuts=5, shoulder_cuts=3, subdiv=2,
):
    """Sculpts one bold, angular weathered granite outcrop block: starts from an organically deformed
    mass, then carves crisp planar side cleavage cheeks, a gently tilted mossy cap deck, and beveled
    granite shoulders so sunlight and shadow split cleanly across sculptural 3D planes (never smooth eggs)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)

    p1 = rng.uniform(0.0, math.tau)
    p2 = rng.uniform(0.0, math.tau)
    p3 = rng.uniform(0.0, math.tau)
    lean_x = rng.uniform(-0.14, 0.14)
    lean_y = rng.uniform(-0.14, 0.14)

    cz, sz = math.cos(yaw), math.sin(yaw)
    for v in bm.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        # Broad irregular granite massing (flared stable grounded skirt, organic asymmetry)
        swell = (
            1.0
            + 0.14 * math.sin(nx * 2.2 + p1) * math.cos(ny * 1.9 + p2)
            + 0.09 * math.cos(nz * 2.4 + nx * 1.6 + p3)
        )
        skirt = 1.0 + 0.18 * max(0.0, 0.25 - nz)
        x = nx * rx * swell * skirt + lean_x * rx * max(0.0, (nz + 1.0) * 0.5)
        y = ny * ry * swell * skirt + lean_y * ry * max(0.0, (nz + 1.0) * 0.5)
        z = nz * rz * swell
        gx = cx + x * cz - y * sz
        gy = cy + x * sz + y * cz
        gz = z0 + z + rz * (1.0 - sink)
        v.co = Vector((gx, gy, gz))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    center = Vector((cx, cy, z0 + rz * (0.78 - sink)))

    # 1. Broad tilted weathered cap deck (catches sunlight & holds painterly olive moss caps)
    cap_a = yaw + rng.uniform(-0.8, 0.8)
    cap_no = Vector((math.cos(cap_a) * cap_tilt, math.sin(cap_a) * cap_tilt, 1.0)).normalized()
    far_cap = max((v.co - center).dot(cap_no) for v in bm.verts)
    cut(bm, center + cap_no * (far_cap - rz * rng.uniform(0.14, 0.26)), cap_no, True)

    # 2. Steep planar side cleavage cheeks distributed around the perimeter (crisp sunlit vs shaded faces!)
    for k in range(side_cuts):
        a = yaw + (k / max(1, side_cuts)) * math.tau + rng.uniform(-0.34, 0.34)
        nz = rng.uniform(0.04, 0.34)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max((v.co - center).dot(no) for v in bm.verts)
        bite = min(rx, ry) * rng.uniform(0.11, 0.24)
        cut(bm, center + no * (far - bite), no, True)

    # 3. Oblique upper weathered granite shoulder bevels (steps the block from steep cheek into the cap)
    for k in range(shoulder_cuts):
        a = yaw + (k / max(1, shoulder_cuts)) * math.tau + rng.uniform(0.15, 0.85)
        nz = rng.uniform(0.44, 0.78)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max((v.co - center).dot(no) for v in bm.verts)
        bite = min(rx, ry, rz) * rng.uniform(0.10, 0.22)
        cut(bm, center + no * (far - bite), no, True)

    # Plant cleanly flush on z = z0
    cut(bm, Vector((0.0, 0.0, z0)), Vector((0.0, 0.0, -1.0)), True)
    return bm


def moss_shanshui_massif(seed):
    """B_moss_a: Sweeping stepped weathered granite hillside massif (8 interlocking angular granite benches
    & exposed cliff cheeks cascading into rolling meadow talus — matches Field/Forest horizons)."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Core towering stepped granite ridge spine
    merge(out, granite_block(rng, -1.4, -1.2, 0.0, 12.2, 8.2, 13.6, yaw=0.14, sink=0.34, cap_tilt=0.28, side_cuts=6, shoulder_cuts=4))
    merge(out, granite_block(rng, 8.6, -0.6, 0.0, 9.8, 7.0, 10.6, yaw=-0.24, sink=0.36, cap_tilt=0.24, side_cuts=5, shoulder_cuts=3))
    merge(out, granite_block(rng, -11.8, 0.8, 0.0, 9.6, 6.8, 8.8, yaw=0.32, sink=0.38, cap_tilt=0.30, side_cuts=5, shoulder_cuts=3))
    # Mid-tier stepped granite cliff benches jutting forward
    merge(out, granite_block(rng, 1.8, 4.4, 0.0, 8.6, 5.4, 6.8, yaw=-0.12, sink=0.38, cap_tilt=0.22, side_cuts=5, shoulder_cuts=3))
    merge(out, granite_block(rng, -7.4, 4.6, 0.0, 7.6, 5.0, 5.4, yaw=0.26, sink=0.40, cap_tilt=0.26, side_cuts=5, shoulder_cuts=3))
    merge(out, granite_block(rng, 14.5, 2.2, 0.0, 7.4, 5.2, 5.8, yaw=-0.38, sink=0.40, cap_tilt=0.28, side_cuts=4, shoulder_cuts=3))
    # Grounded lower granite apron & talus outcrop feet
    merge(out, granite_block(rng, -16.8, 3.2, 0.0, 6.2, 4.4, 4.0, yaw=0.48, sink=0.42, cap_tilt=0.20, side_cuts=4, shoulder_cuts=2, subdiv=2))
    merge(out, granite_block(rng, 7.8, 5.8, 0.0, 5.6, 4.2, 3.6, yaw=-0.52, sink=0.42, cap_tilt=0.20, side_cuts=4, shoulder_cuts=2, subdiv=2))
    return out


def moss_granite_tor(seed):
    """B_moss_b: Sculptural stepped weathered granite tor — broad fractured bedrock shelf supporting an
    angled overhanging capstone slab, flanking shoulder blocks, and grounded talus apron."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Broad stepped bedrock base shelf
    merge(out, granite_block(rng, -0.3, -0.2, 0.0, 4.8, 3.9, 3.3, yaw=0.14, sink=0.32, cap_tilt=0.16, side_cuts=6, shoulder_cuts=3))
    # Cantilevered angular granite capstone resting asymmetrically on the upper left deck
    merge(out, granite_block(rng, -1.2, -0.5, 2.1, 3.4, 2.8, 3.1, yaw=-0.34, sink=0.26, cap_tilt=0.26, side_cuts=5, shoulder_cuts=3))
    # Wedged stepped right shoulder bastion
    merge(out, granite_block(rng, 3.1, 0.6, 0.0, 2.9, 2.5, 2.8, yaw=0.46, sink=0.34, cap_tilt=0.22, side_cuts=5, shoulder_cuts=2))
    # Clustered talus apron stones anchoring the tor cleanly into meadow grass
    merge(out, granite_block(rng, 0.9, 2.8, 0.0, 2.0, 1.6, 1.4, yaw=-0.58, sink=0.38, cap_tilt=0.18, side_cuts=4, shoulder_cuts=2, subdiv=2))
    merge(out, granite_block(rng, -3.6, 1.6, 0.0, 1.8, 1.5, 1.3, yaw=0.72, sink=0.38, cap_tilt=0.20, side_cuts=4, shoulder_cuts=2, subdiv=2))
    merge(out, granite_block(rng, 3.8, -1.8, 0.0, 1.6, 1.3, 1.1, yaw=1.12, sink=0.40, cap_tilt=0.18, side_cuts=4, shoulder_cuts=2, subdiv=2))
    return out


def moss_whaleback_outcrop(seed):
    """B_moss_c: Hero elongated fractured angular granite outcrop (signature Open Field foreground formation:
    rising cleaved prow, stepped flank slabs, and nestled apron stones emerging from the meadow)."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Hero rising tilted angular granite prow
    merge(out, granite_block(rng, -0.8, -0.2, 0.0, 4.6, 2.9, 3.1, yaw=0.12, sink=0.32, cap_tilt=0.34, side_cuts=6, shoulder_cuts=3))
    # Stepped rear companion granite shelf
    merge(out, granite_block(rng, 3.0, -0.7, 0.0, 3.4, 2.5, 2.2, yaw=-0.26, sink=0.36, cap_tilt=0.24, side_cuts=5, shoulder_cuts=2))
    # Flanking wedged cheek block & lower front talus apron
    merge(out, granite_block(rng, -3.8, 0.9, 0.0, 2.8, 2.1, 1.9, yaw=0.38, sink=0.36, cap_tilt=0.28, side_cuts=5, shoulder_cuts=2))
    merge(out, granite_block(rng, 0.6, 2.0, 0.0, 2.2, 1.6, 1.3, yaw=-0.44, sink=0.40, cap_tilt=0.20, side_cuts=4, shoulder_cuts=2, subdiv=2))
    merge(out, granite_block(rng, 5.2, 0.6, 0.0, 1.8, 1.4, 1.1, yaw=0.62, sink=0.42, cap_tilt=0.18, side_cuts=4, shoulder_cuts=2, subdiv=2))
    merge(out, granite_block(rng, -5.4, -0.6, 0.0, 1.6, 1.3, 1.0, yaw=-0.75, sink=0.42, cap_tilt=0.22, side_cuts=4, shoulder_cuts=2, subdiv=2))
    return out


def moss_boulder_cluster(seed):
    """B_moss_d: Nestled 6-stone weathered angular granite boulder cluster (Forest & Field cover)."""
    rng = random.Random(seed)
    out = bmesh.new()
    # Hero tilted faceted granite boulder
    merge(out, granite_block(rng, -0.5, -0.3, 0.0, 2.7, 2.2, 2.7, yaw=0.20, sink=0.30, cap_tilt=0.30, side_cuts=6, shoulder_cuts=3))
    # Interlocking medium angular shoulder blocks
    merge(out, granite_block(rng, 2.0, 0.5, 0.0, 2.1, 1.7, 1.9, yaw=-0.46, sink=0.34, cap_tilt=0.24, side_cuts=5, shoulder_cuts=2))
    merge(out, granite_block(rng, -2.3, 0.9, 0.0, 1.9, 1.5, 1.6, yaw=0.68, sink=0.34, cap_tilt=0.26, side_cuts=5, shoulder_cuts=2))
    # Low weathered apron stones grounding the cluster into turf
    merge(out, granite_block(rng, 0.5, -2.1, 0.0, 1.7, 1.4, 1.2, yaw=1.18, sink=0.38, cap_tilt=0.18, side_cuts=4, shoulder_cuts=2, subdiv=2))
    merge(out, granite_block(rng, 0.9, 2.1, 0.0, 1.4, 1.1, 0.95, yaw=-0.88, sink=0.40, cap_tilt=0.16, side_cuts=4, shoulder_cuts=2, subdiv=2))
    merge(out, granite_block(rng, -2.1, -1.4, 0.0, 1.3, 1.0, 0.9, yaw=0.32, sink=0.40, cap_tilt=0.18, side_cuts=4, shoulder_cuts=2, subdiv=2))
    return out


def moss_split_boulder(seed):
    """B_moss_e: Angular granite monolith cleanly cleaved by a dramatic diagonal fissure + talus fragments."""
    rng = random.Random(seed)
    whole = granite_block(rng, 0.0, 0.0, 0.0, 3.2, 2.7, 3.3, yaw=0.18, sink=0.28, cap_tilt=0.26, side_cuts=6, shoulder_cuts=3)
    other = whole.copy()
    no = Vector((0.86, 0.46, 0.22)).normalized()
    cut(whole, -no * 0.24, no, True)
    cut(other, no * 0.24, no, False)
    for v in other.verts:
        v.co += Vector((0.46, 0.24, -0.34))
    cut(other, Vector((0.0, 0.0, 0.0)), Vector((0.0, 0.0, -1.0)), True)
    merge(whole, other)
    # Clustered angular granite fragments tumbled beside the split
    merge(whole, granite_block(rng, -2.4, 1.4, 0.0, 1.4, 1.2, 1.05, yaw=0.52, sink=0.36, cap_tilt=0.20, side_cuts=5, shoulder_cuts=2, subdiv=2))
    merge(whole, granite_block(rng, 2.3, -1.5, 0.0, 1.3, 1.0, 0.9, yaw=-0.64, sink=0.38, cap_tilt=0.22, side_cuts=4, shoulder_cuts=2, subdiv=2))
    merge(whole, granite_block(rng, -0.6, 2.3, 0.0, 1.1, 0.9, 0.75, yaw=1.05, sink=0.40, cap_tilt=0.18, side_cuts=4, shoulder_cuts=2, subdiv=2))
    return whole


def moss_field_stones(seed):
    """B_moss_f: Low angular weathered granite outcrops & stepping stones for open meadows & forest clearings."""
    rng = random.Random(seed)
    out = bmesh.new()
    merge(out, granite_block(rng, 0.0, 0.0, 0.0, 1.5, 1.2, 0.92, yaw=0.28, sink=0.38, cap_tilt=0.18, side_cuts=5, shoulder_cuts=2, subdiv=2))
    merge(out, granite_block(rng, -1.45, 0.65, 0.0, 1.15, 0.92, 0.72, yaw=-0.52, sink=0.40, cap_tilt=0.20, side_cuts=4, shoulder_cuts=2, subdiv=2))
    merge(out, granite_block(rng, 1.35, -0.58, 0.0, 1.05, 0.85, 0.64, yaw=0.88, sink=0.40, cap_tilt=0.16, side_cuts=4, shoulder_cuts=2, subdiv=2))
    merge(out, granite_block(rng, 0.45, 1.15, 0.0, 0.85, 0.70, 0.48, yaw=-1.08, sink=0.42, cap_tilt=0.15, side_cuts=4, shoulder_cuts=1, subdiv=2))
    merge(out, granite_block(rng, -0.85, -1.05, 0.0, 0.78, 0.64, 0.44, yaw=1.42, sink=0.42, cap_tilt=0.16, side_cuts=4, shoulder_cuts=1, subdiv=2))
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
        x += ob.dimensions.x + 4.5
    mid = (x - 4.5) * 0.5
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'SINGLE'
    sh.single_color = (0.52, 0.56, 0.58)
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.cavity_ridge_factor = 1.4
    sh.cavity_valley_factor = 1.5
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
