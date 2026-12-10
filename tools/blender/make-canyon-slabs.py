# Stepped, fractured sedimentary canyon rock slabs (Shadowed ochre - Canyon art direction):
# architectural flat-topped sandstone tiers with recessed bedding-plane undercuts, staggered sub-blocks,
# vertical fracture joints, and crisp chiseled bevels (replacing plain smooth boulders/mounds).
#
# Writes public/kit/dress/B_slab_<a..f>.gltf (same export contract as make-rocks.py).
# With --render <dir> it also writes Workbench contact sheets (front, three-quarter, game 45-50 deg).
#
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/blender/make-canyon-slabs.py
#   ... --python tools/blender/make-canyon-slabs.py -- --render <dir>
import bpy, bmesh, math, os, random, sys
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

DISSOLVE = 8.5   # degrees: merge near-coplanar triangles into crisp flat sandstone planes
HARD = 30.0      # degrees: hard edges receive a crisp chiseled chamfer
BEVEL = 0.085    # metres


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


def rock_block(rng, cx, cy, z0, z1, wx, wy, yaw=0.0, taper=0.05, chips=3, slope_top=0.0):
    """One chiseled angular sandstone block: a slightly irregular beveled rectangular prism with knocked-off
    vertical corners, subtle recessed foot/top bedding taper, and diagonal fracture cuts."""
    h = z1 - z0
    hw, hd = wx * 0.5, wy * 0.5
    # 8-vertex chamfered rectangle in plan, jittered slightly so no two faces are ruler-straight
    ch = rng.uniform(0.14, 0.28)
    ring = [
        (-hw * (1 - ch), -hd), (hw * (1 - ch), -hd),
        (hw, -hd * (1 - ch)), (hw, hd * (1 - ch)),
        (hw * (1 - ch), hd), (-hw * (1 - ch), hd),
        (-hw, hd * (1 - ch)), (-hw, -hd * (1 - ch)),
    ]
    pts = []
    # Steep monotonic base -> slight inward taper up to flat top (clean heightmap footprints, no overhangs)
    bev_z = min(0.14 * h, 0.20)
    levels = (
        (z0, 1.03),
        (z0 + bev_z, 1.0),
        (z1 - bev_z, 1.0 - taper),
        (z1, (1.0 - taper) * 0.97),
    )
    jit = [(rng.uniform(-0.08, 0.08) * hw, rng.uniform(-0.08, 0.08) * hd) for _ in ring]
    c, s = math.cos(yaw), math.sin(yaw)
    for z, sc in levels:
        for (px, py), (jx, jy) in zip(ring, jit):
            lx = (px + jx) * sc
            ly = (py + jy) * sc
            rx = lx * c - ly * s + cx
            ry = lx * s + ly * c + cy
            # Subtle tilt on top plane if requested, kept mostly flat/walkable
            dz = (lx / max(0.5, hw)) * slope_top if z >= z1 - bev_z else 0.0
            pts.append((rx, ry, z + dz + rng.uniform(-0.02, 0.02) * h))

    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    bmesh.ops.convex_hull(bm, input=list(bm.verts))

    # Crisp angular cleavage chips along sides/upper corners (keeps base and main top intact)
    center = Vector((cx, cy, (z0 + z1) * 0.5))
    for _ in range(chips):
        a = yaw + rng.choice([0, math.pi / 2, math.pi, 1.5 * math.pi]) + rng.uniform(-0.55, 0.55)
        nz = rng.uniform(-0.15, 0.55)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max((v.co - center).dot(no) for v in bm.verts)
        bite = min(wx, wy) * rng.uniform(0.08, 0.20)
        cut(bm, center + no * (far - bite), no, True)
    return bm


def tiered_wall(rng, tiers, base_x=0.0, base_y=0.0, base_z=0.0, yaw=0.0):
    """Stacks staggered rectangular sedimentary slabs with recessed bedding grooves and interlocking side blocks."""
    out = bmesh.new()
    z = base_z
    c, s = math.cos(yaw), math.sin(yaw)
    for i, (h, wx, wy, ox, oy, sub_blocks) in enumerate(tiers):
        # Main tier slab
        gx = base_x + ox * c - oy * s
        gy = base_y + ox * s + oy * c
        lo = z - (0.14 if i > 0 else 0.0)
        merge(out, rock_block(
            rng, gx, gy, lo, z + h, wx, wy,
            yaw=yaw + rng.uniform(-0.07, 0.07),
            taper=rng.uniform(0.02, 0.07),
            chips=rng.randint(2, 4),
            slope_top=rng.uniform(-0.08, 0.08),
        ))
        # Interlocking smaller offset sub-blocks breaking up long flat edges into fractured stepped shelves
        for _ in range(sub_blocks):
            side = rng.choice([-1, 1])
            sx = ox + side * wx * rng.uniform(0.24, 0.46)
            sy = oy + rng.uniform(-0.34, 0.40) * wy
            sw = wx * rng.uniform(0.32, 0.50)
            sd = wy * rng.uniform(0.38, 0.60)
            sh = h * rng.uniform(0.55, 0.94)
            sgx = base_x + sx * c - sy * s
            sgy = base_y + sx * s + sy * c
            merge(out, rock_block(
                rng, sgx, sgy, lo, z + sh, sw, sd,
                yaw=yaw + rng.uniform(-0.18, 0.18),
                taper=0.04, chips=rng.randint(1, 3),
            ))
        z += h
    return out


def slab_terrace(seed):
    """B_slab_a: Broad stepped canyon terrace (4 sedimentary tiers stepping back like natural sandstone stairs)."""
    rng = random.Random(seed)
    return tiered_wall(rng, [
        (1.6, 11.0, 8.2, 0.0, 0.4, 2),
        (2.1, 9.8, 6.4, -0.3, -0.8, 2),
        (2.3, 8.2, 5.0, 0.4, -1.6, 1),
        (1.9, 6.2, 3.8, -0.2, -2.2, 1),
    ])


def slab_corner(seed):
    """B_slab_b: Dramatic L-shaped stepped canyon cliff corner with stacked fractured corner ledges."""
    rng = random.Random(seed)
    out = tiered_wall(rng, [
        (2.0, 10.2, 5.6, 0.0, -1.6, 1),
        (2.5, 9.0, 4.8, -0.4, -2.1, 1),
        (2.4, 7.6, 4.0, -0.7, -2.5, 1),
    ])
    wing = tiered_wall(rng, [
        (1.7, 5.2, 8.4, -3.4, 1.4, 1),
        (2.2, 4.4, 7.0, -3.8, 0.8, 1),
        (2.0, 3.6, 5.2, -4.1, 0.2, 0),
    ], yaw=0.06)
    merge(out, wing)
    # Fractured talus step tucked in the inner elbow
    merge(out, rock_block(rng, -0.4, 1.8, 0.0, 1.35, 3.6, 2.8, yaw=0.14, chips=3))
    return out


def slab_split_mesa(seed):
    """B_slab_c: Twin-shelf fractured canyon mesa split by a vertical joint, with a low jutting front ledge."""
    rng = random.Random(seed)
    left = tiered_wall(rng, [
        (2.0, 5.4, 6.6, -2.9, 0.0, 1),
        (2.6, 4.8, 5.8, -3.1, -0.3, 1),
        (2.4, 4.1, 4.8, -3.2, -0.5, 0),
    ], yaw=-0.05)
    right = tiered_wall(rng, [
        (1.8, 5.2, 6.2, 2.7, 0.3, 1),
        (2.2, 4.4, 5.4, 2.9, -0.1, 1),
        (1.8, 3.6, 4.2, 3.0, -0.3, 0),
    ], yaw=0.07)
    merge(left, right)
    # Connecting lower plinth & front stepped shelf
    merge(left, rock_block(rng, 0.0, 1.8, 0.0, 1.5, 5.8, 3.2, yaw=0.04, chips=3))
    return left


def slab_outcrop(seed):
    """B_slab_d: Interlocking angular chiseled sandstone boulder cluster (replaces smooth rounded mounds)."""
    rng = random.Random(seed)
    out = bmesh.new()
    merge(out, rock_block(rng, -0.3, 0.2, 0.0, 2.7, 5.4, 4.4, yaw=0.14, taper=0.06, chips=4, slope_top=0.18))
    merge(out, rock_block(rng, 2.5, 0.8, 0.0, 1.8, 3.8, 3.2, yaw=-0.24, taper=0.08, chips=3, slope_top=-0.14))
    merge(out, rock_block(rng, -2.5, 1.0, 0.0, 1.5, 3.4, 2.9, yaw=0.35, taper=0.08, chips=3))
    merge(out, rock_block(rng, 0.2, -1.5, 0.0, 4.0, 4.8, 3.6, yaw=-0.10, taper=0.05, chips=4, slope_top=-0.20))
    # Fractured diagonal shoulder block rather than a small centered brick
    merge(out, rock_block(rng, 1.4, -1.2, 0.0, 3.1, 3.4, 3.0, yaw=0.22, taper=0.07, chips=4, slope_top=0.12))
    return out


def slab_buttress(seed):
    """B_slab_e: Tall sheer banded cliff buttress (5 stacked sandstone strata with vertical cleavage ribs)."""
    rng = random.Random(seed)
    return tiered_wall(rng, [
        (2.2, 8.8, 7.0, 0.0, 0.5, 2),
        (2.6, 8.0, 6.2, 0.2, 0.0, 1),
        (2.8, 7.2, 5.6, -0.2, -0.4, 1),
        (2.4, 6.4, 5.0, 0.1, -0.7, 1),
        (2.0, 5.4, 4.2, -0.1, -0.9, 1),
    ])


def slab_ledge(seed):
    """B_slab_f: Low broad fractured table-rock / fightable stepped ledge for mid-canyon cover."""
    rng = random.Random(seed)
    out = tiered_wall(rng, [
        (1.3, 8.4, 6.2, 0.0, 0.3, 3),
        (1.5, 6.4, 4.4, -0.6, -0.7, 2),
    ])
    # Asymmetrical corner spur jutting off one end
    merge(out, rock_block(rng, -2.4, -1.2, 1.2, 3.6, 4.0, 3.2, yaw=0.12, taper=0.06, chips=4, slope_top=-0.16))
    return out


PIECES = {
    'B_slab_a': lambda: slab_terrace(307),
    'B_slab_b': lambda: slab_corner(311),
    'B_slab_c': lambda: slab_split_mesa(317),
    'B_slab_d': lambda: slab_outcrop(331),
    'B_slab_e': lambda: slab_buttress(337),
    'B_slab_f': lambda: slab_ledge(347),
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
        ob.location.x = x + ob.dimensions.x / 2
        x += ob.dimensions.x + 3.5
    mid = x / 2
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'SINGLE'
    sh.single_color = (0.66, 0.56, 0.44)
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.show_shadows = True
    sc.world = bpy.data.worlds.new('w')
    sc.render.resolution_x, sc.render.resolution_y = 2200, 760
    for tag, pitch, yaw in (('three-quarter', 32, 32), ('game', 45, 0)):
        cam = bpy.data.objects.new(tag, bpy.data.cameras.new(tag))
        sc.collection.objects.link(cam)
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = x * 1.03
        p, y_ = math.radians(pitch), math.radians(yaw)
        d = 200
        cam.location = (mid + math.sin(y_) * d * math.cos(p), -math.cos(y_) * d * math.cos(p), 4 + d * math.sin(p))
        cam.rotation_euler = (math.pi / 2 - p, 0, y_)
        cam.data.clip_end = 1000
        sc.camera = cam
        sc.render.filepath = os.path.join(out_dir, 'slabs-' + tag + '.png')
        bpy.ops.render.render(write_still=True)
        print('rendered', sc.render.filepath)
