# Sculpted xianxia trees with lacy alpha-cutout gouache leaf cards (Blender 5.3):
# Combines high-craft gnarled spline trunks/roots/boughs (UV-mapped with Bark_TwistedTree.png) with
# hundreds of cupped, alpha-cutout painterly leaf-sprig / pine-needle cards (X_leaf_cluster.png,
# X_pine_cluster.png) carrying smooth outward spherical canopy-pad normals & baked vertex-color AO.
#
#   X_field_1..3   : Wide gnarled xianxia broad-canopy trees with feathery leafy crowns (Field, Forest, Village)
#   X_ancient_1..2 : Monumental fluted-root ancient forest giants with sprawling leafy tiers (Ancient Forest)
#   X_pine_1..3    : Wind-bent Huangshan cliffside pines with lacy needle-fan bonsai pads (Pass, Canyon, Highlands)
#   X_blossom_1    : Gnarled Chinese courtyard peach/plum blossom tree (Village Street)
#
# Exports to public/nature/<name>.gltf (reusing existing PNG textures via export_keep_originals=True).
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'nature')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
os.makedirs(OUT, exist_ok=True)


def eval_cubic(p0, p1, p2, p3, t):
    u = 1.0 - t
    return (
        p0 * (u * u * u)
        + p1 * (3.0 * u * u * t)
        + p2 * (3.0 * u * t * t)
        + p3 * (t * t * t)
    )


def sample_bezier(p0, p1, p2, p3, steps):
    return [eval_cubic(p0, p1, p2, p3, i / steps) for i in range(steps + 1)]


def add_spline_tube(bm, uv_layer, col_layer, pts, radii, sides=9, flute_amp=0.0, flute_freq=5, rng=None, root_ao=True):
    """Lofts an organic UV-mapped tapered bark tube along 3D spline points with optional root fluting."""
    rings = []
    n_pts = len(pts)
    prev_up = Vector((1.0, 0.0, 0.0))
    phase = rng.uniform(0.0, math.tau) if rng else 0.0
    arc_v = 0.0

    for i in range(n_pts):
        p = pts[i]
        r = radii[i]
        t = i / max(1, n_pts - 1)
        if i > 0:
            arc_v += (pts[i] - pts[i - 1]).length * 0.42
        if i == 0:
            tan = (pts[1] - pts[0]).normalized()
        elif i == n_pts - 1:
            tan = (pts[-1] - pts[-2]).normalized()
        else:
            tan = (pts[i + 1] - pts[i - 1]).normalized()
        if tan.length < 1e-5:
            tan = Vector((0.0, 0.0, 1.0))

        side = prev_up - tan * prev_up.dot(tan)
        if side.length < 1e-4:
            alt = Vector((0.0, 1.0, 0.0)) if abs(tan.x) > 0.8 else Vector((1.0, 0.0, 0.0))
            side = alt - tan * alt.dot(tan)
        side.normalize()
        binorm = tan.cross(side).normalized()
        prev_up = side

        ring = []
        flute_k = flute_amp * ((1.0 - t) ** 1.5)
        for k in range(sides):
            a = (k / sides) * math.tau
            flute = 1.0 + flute_k * math.cos(a * flute_freq + phase + t * 2.4)
            knurl = 1.0 + (rng.uniform(-0.04, 0.04) if rng else 0.0)
            rad = r * flute * knurl
            v_pos = p + (side * math.cos(a) + binorm * math.sin(a)) * rad
            ring.append(bm.verts.new(v_pos))
        rings.append((ring, arc_v))

    for i in range(n_pts - 1):
        r0, v0 = rings[i]
        r1, v1 = rings[i + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            u0 = k / sides
            u1 = (k + 1) / sides
            f = bm.faces.new((r0[k], r0[k2], r1[k2], r1[k]))
            f.smooth = True
            uvs = ((u0, v0), (u1, v0), (u1, v1), (u0, v1))
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
                vz = loop.vert.co.z
                ao = (0.54 + 0.46 * max(0.0, min(1.0, (vz + 0.15) / 2.4))) if root_ao else (0.72 + 0.28 * max(0.0, min(1.0, (vz + 0.1) / 3.8)))
                loop[col_layer] = (ao, ao * 0.96, ao * 0.92, 1.0)

    if len(rings[-1][0]) >= 3:
        tip_f = bm.faces.new(rings[-1][0])
        tip_f.smooth = True
        for loop in tip_f.loops:
            loop[uv_layer].uv = (0.5, rings[-1][1])
            loop[col_layer] = (0.86, 0.83, 0.80, 1.0)
    if len(rings[0][0]) >= 3:
        bot_f = bm.faces.new(list(reversed(rings[0][0])))
        bot_f.smooth = True
        for loop in bot_f.loops:
            loop[uv_layer].uv = (0.5, 0.0)
            loop[col_layer] = (0.45, 0.42, 0.39, 1.0)


def add_buttress_roots(bm, uv_layer, col_layer, rng, base_r, count=5, reach=1.8, height=1.1, sink=-0.28):
    """Sculpts thick, ground-hugging sinuous buttress roots emerging smoothly from the lower trunk collar."""
    for i in range(count):
        a = (i / count) * math.tau + rng.uniform(-0.24, 0.24)
        ca, sa = math.cos(a), math.sin(a)
        dir_xy = Vector((ca, sa, 0.0))
        perp = Vector((-sa, ca, 0.0))
        sway = rng.uniform(-0.45, 0.45) * reach * 0.38
        r_len = reach * rng.uniform(0.84, 1.24)
        r_hi = height * rng.uniform(0.76, 1.16)

        p0 = dir_xy * (base_r * 0.25) + Vector((0.0, 0.0, r_hi))
        p1 = dir_xy * (base_r * 0.85 + r_len * 0.22) + perp * (sway * 0.55) + Vector((0.0, 0.0, r_hi * 0.22))
        p2 = dir_xy * (base_r * 0.78 + r_len * 0.68) - perp * (sway * 0.45) + Vector((0.0, 0.0, 0.12))
        p3 = dir_xy * (base_r * 0.72 + r_len) + perp * (sway * 0.25) + Vector((0.0, 0.0, sink))
        pts = sample_bezier(p0, p1, p2, p3, 6)
        radii = [base_r * (0.64 * (1.0 - 0.80 * ((k / 6.0) ** 0.85))) for k in range(7)]
        add_spline_tube(bm, uv_layer, col_layer, pts, radii, sides=6, flute_amp=0.0, rng=rng, root_ao=True)


def add_cupped_card(bm, uv_layer, col_layer, vert_normals, pos, size_x, size_y, rot_mat, pad_center, pad_rx, pad_ry, pad_rz, ao_floor, crown_lift, warm_shift, cup=0.18):
    """Adds one gently cupped/arched 2x2 alpha-cutout leaf card (9 verts, 4 quads = 8 tris)
    with smooth outward canopy-pad transfer normals & baked canopy AO vertex colors!"""
    hx, hy = size_x * 0.5, size_y * 0.5
    grid = []
    for iy, uy in enumerate((0.0, 0.5, 1.0)):
        row = []
        ly = (uy - 0.5) * 2.0 * hy
        for ix, ux in enumerate((0.0, 0.5, 1.0)):
            lx = (ux - 0.5) * 2.0 * hx
            # Gentle umbrella cup downward at corners so card reads voluminous from overhead AND low angles
            dist2 = ((ux - 0.5) * 2.0) ** 2 + ((uy - 0.5) * 2.0) ** 2
            lz = cup * min(size_x, size_y) * (0.35 - 0.55 * dist2)
            wp = pos + (rot_mat @ Vector((lx, ly, lz)))
            v = bm.verts.new(wp)
            # Smooth outward spherical canopy-pad normal (eliminates harsh flat-card lighting!)
            rel = wp - pad_center
            sp = Vector((
                rel.x / max(0.25, pad_rx),
                rel.y / max(0.25, pad_ry),
                (rel.z / max(0.25, pad_rz)) * 1.25 + 0.35,
            ))
            n_out = sp.normalized() if sp.length > 1e-4 else Vector((0.0, 0.0, 1.0))
            vert_normals.append(n_out)
            row.append((v, ux, uy, rel))
        grid.append(row)

    for iy in range(2):
        for ix in range(2):
            c00 = grid[iy][ix]
            c10 = grid[iy][ix + 1]
            c11 = grid[iy + 1][ix + 1]
            c01 = grid[iy + 1][ix]
            f = bm.faces.new((c00[0], c10[0], c11[0], c01[0]))
            f.smooth = True
            for loop, corner in zip(f.loops, (c00, c10, c11, c01)):
                loop[uv_layer].uv = (corner[1], corner[2])
                rel = corner[3]
                h01 = max(0.0, min(1.0, (rel.z / max(0.25, pad_rz) + 0.65) / 1.55))
                rad01 = min(1.0, math.hypot(rel.x / max(0.25, pad_rx), rel.y / max(0.25, pad_ry)))
                shade = ao_floor + (crown_lift - ao_floor) * (h01 ** 0.85) * (0.72 + 0.28 * rad01)
                r = min(1.25, shade * (0.92 + 0.14 * h01) * warm_shift[0])
                g = min(1.25, shade * (0.95 + 0.08 * h01) * warm_shift[1])
                b = min(1.25, shade * (1.06 - 0.18 * h01) * warm_shift[2])
                loop[col_layer] = (r, g, b, 1.0)


def add_leaf_cloud_pad(
    bm, uv_layer, col_layer, vert_normals, rng, center, rx, ry, rz,
    cards=32, card_scale=1.0, flat_bottom=0.45,
    ao_floor=0.46, crown_lift=1.14, warm_shift=(1.02, 1.02, 0.92),
):
    """Populates a lush, feathery xianxia foliage cloud pad with `cards` overlapping cupped alpha-cutout
    leaf sprig cards distributed over a flattened dome volume — thousands of lacy individual leaves with
    smooth volumetric canopy lighting and zero low-poly solid clay lumps!"""
    pad_c = Vector(center)
    avg_r = (rx + ry) * 0.5
    base_sz = avg_r * 0.78 * card_scale

    for k in range(cards):
        # Fibonacci-like stratified angular distribution so cards never bunch unevenly or leave bald spots
        u = (k + 0.5) / cards
        theta = k * 2.3999632 + rng.uniform(-0.28, 0.28)  # golden angle
        # Mix outer shell cards (lacy feathery silhouette!) + inner volume fill cards (rich shadow depth!)
        if k < cards * 0.26:
            # Inner shaded core cards
            rad = rng.uniform(0.08, 0.52)
            elev = rng.uniform(-0.35, 0.55)
        else:
            # Outer lush billowing cloud surface cards
            rad = rng.uniform(0.42, 1.02)
            elev = rng.uniform(-0.20, 0.95) * (1.0 - 0.45 * rad * rad)

        ox = math.cos(theta) * rx * rad
        oy = math.sin(theta) * ry * rad
        oz = elev * rz * (1.0 - flat_bottom if elev < 0.0 else 1.0)
        pos = pad_c + Vector((ox, oy, oz))

        # Tilt cards softly outward along the dome contour + organic variation so overhead & side views stay lush
        pitch = rng.uniform(-0.58, 0.58)
        roll = rng.uniform(-0.58, 0.58)
        yaw = rng.uniform(0.0, math.tau)
        # Keep pine cards slightly flatter/horizontal like bonsai needle tiers
        if flat_bottom > 0.60:
            pitch *= 0.62
            roll *= 0.62
        rot_mat = Euler((pitch, roll, yaw), 'XYZ').to_matrix()

        sz = base_sz * rng.uniform(0.72, 1.24)
        add_cupped_card(
            bm, uv_layer, col_layer, vert_normals,
            pos, sz, sz * rng.uniform(0.86, 1.14), rot_mat,
            pad_c, rx, ry, rz, ao_floor, crown_lift, warm_shift,
            cup=0.16 if flat_bottom > 0.60 else 0.22,
        )


def build_field_tree(seed, height=8.8, spread=4.4, lean=1.1, roots=5, blossom=False):
    """Wide-spreading gnarled xianxia broad-canopy tree with feathery layered alpha-cutout leaf clouds."""
    rng = random.Random(seed)
    bm_bark = bmesh.new()
    uv_bark = bm_bark.loops.layers.uv.new('UVMap')
    col_bark = bm_bark.loops.layers.color.new('Color')

    bm_leaf = bmesh.new()
    uv_leaf = bm_leaf.loops.layers.uv.new('UVMap')
    col_leaf = bm_leaf.loops.layers.color.new('Color')
    leaf_normals = []

    base_r = height * 0.056
    lean_a = rng.uniform(0.0, math.tau)
    lx, ly = math.cos(lean_a) * lean, math.sin(lean_a) * lean
    px, py = -math.sin(lean_a) * lean * 0.55, math.cos(lean_a) * lean * 0.55

    p0 = Vector((0.0, 0.0, -0.32))
    p1 = Vector((lx * 0.42 + px * 0.65, ly * 0.42 + py * 0.65, height * 0.26))
    p2 = Vector((lx * 0.16 - px * 0.45, ly * 0.16 - py * 0.45, height * 0.52))
    p3 = Vector((lx * 0.62, ly * 0.62, height * 0.72))
    t_pts = sample_bezier(p0, p1, p2, p3, 9)
    t_rad = [base_r * (1.18 - 0.66 * ((k / 9.0) ** 0.78)) for k in range(10)]
    add_spline_tube(bm_bark, uv_bark, col_bark, t_pts, t_rad, sides=10, flute_amp=0.14, flute_freq=5, rng=rng, root_ao=True)
    add_buttress_roots(bm_bark, uv_bark, col_bark, rng, base_r, count=roots, reach=base_r * 2.1, height=height * 0.11)

    w_shift = (1.06, 0.96, 1.00) if blossom else (1.03, 1.02, 0.90)

    # Billowing feathery apex crown pad
    apex = p3 + Vector((lx * 0.15, ly * 0.15, height * 0.20))
    add_leaf_cloud_pad(bm_leaf, uv_leaf, col_leaf, leaf_normals, rng, apex, spread * 0.60, spread * 0.55, height * 0.22, cards=34, card_scale=1.05, flat_bottom=0.38, warm_shift=w_shift)

    # 5 graceful curving boughs + forked sub-boughs carrying lush layered lacy leaf clouds
    n_limbs = 5
    for i in range(n_limbs):
        a = (i / n_limbs) * math.tau + rng.uniform(-0.24, 0.24)
        ca, sa = math.cos(a), math.sin(a)
        high_limb = (i % 2 == 1)
        start_t = rng.uniform(0.66, 0.90) if high_limb else rng.uniform(0.46, 0.62)
        b0 = eval_cubic(p0, p1, p2, p3, start_t)
        reach = spread * (rng.uniform(0.62, 0.86) if high_limb else rng.uniform(0.84, 1.06))
        rise = height * (rng.uniform(0.20, 0.30) if high_limb else rng.uniform(0.10, 0.22))
        dir_xy = Vector((ca, sa, 0.0))
        perp = Vector((-sa, ca, 0.0))
        sway = rng.uniform(-0.65, 0.65)

        b1 = b0 + dir_xy * (reach * 0.38) + perp * (sway * 0.6) + Vector((0.0, 0.0, rise * 0.18))
        b2 = b0 + dir_xy * (reach * 0.76) - perp * (sway * 0.3) + Vector((0.0, 0.0, rise * 0.72))
        b3 = b0 + dir_xy * reach + Vector((0.0, 0.0, rise))
        b_pts = sample_bezier(b0, b1, b2, b3, 6)
        b_r0 = base_r * rng.uniform(0.36, 0.48)
        b_rad = [b_r0 * (1.0 - 0.78 * (k / 6.0)) for k in range(7)]
        add_spline_tube(bm_bark, uv_bark, col_bark, b_pts, b_rad, sides=6, rng=rng, root_ao=False)

        pad_rx = spread * rng.uniform(0.44, 0.56)
        pad_ry = pad_rx * rng.uniform(0.84, 1.12)
        pad_rz = height * rng.uniform(0.17, 0.23)
        add_leaf_cloud_pad(bm_leaf, uv_leaf, col_leaf, leaf_normals, rng, b3 + Vector((0.0, 0.0, pad_rz * 0.22)), pad_rx, pad_ry, pad_rz, cards=26, card_scale=1.06, flat_bottom=0.42, warm_shift=w_shift)

        # Forked upward twig reaching into mid-canopy
        if i % 2 == 0:
            fa = a + rng.choice((-0.55, 0.55))
            f0 = eval_cubic(b0, b1, b2, b3, 0.48)
            f_dir = Vector((math.cos(fa), math.sin(fa), 0.0))
            f_end = f0 + f_dir * (reach * 0.48) + Vector((0.0, 0.0, height * 0.20))
            f_pts = sample_bezier(f0, (f0 + f_end) * 0.5 + Vector((0.0, 0.0, 0.25)), f_end, f_end, 4)
            f_rad = [b_r0 * 0.45 * (1.0 - 0.70 * (k / 4.0)) for k in range(5)]
            add_spline_tube(bm_bark, uv_bark, col_bark, f_pts, f_rad, sides=5, rng=rng, root_ao=False)
            add_leaf_cloud_pad(bm_leaf, uv_leaf, col_leaf, leaf_normals, rng, f_end + Vector((0.0, 0.0, pad_rz * 0.16)), pad_rx * 0.78, pad_ry * 0.78, pad_rz * 0.80, cards=18, card_scale=1.08, flat_bottom=0.44, warm_shift=w_shift)

    return bm_bark, bm_leaf, leaf_normals


def build_ancient_tree(seed, height=13.0, spread=6.8):
    """Monumental fluted-root ancient forest giant with sprawling gnarled boughs & lush lacy canopy clouds."""
    rng = random.Random(seed)
    bm_bark = bmesh.new()
    uv_bark = bm_bark.loops.layers.uv.new('UVMap')
    col_bark = bm_bark.loops.layers.color.new('Color')

    bm_leaf = bmesh.new()
    uv_leaf = bm_leaf.loops.layers.uv.new('UVMap')
    col_leaf = bm_leaf.loops.layers.color.new('Color')
    leaf_normals = []

    base_r = height * 0.072
    lean_a = rng.uniform(0.0, math.tau)
    lx, ly = math.cos(lean_a) * 1.1, math.sin(lean_a) * 1.1
    px, py = -math.sin(lean_a) * 0.65, math.cos(lean_a) * 0.65

    p0 = Vector((0.0, 0.0, -0.42))
    p1 = Vector((lx * 0.45 + px, ly * 0.45 + py, height * 0.28))
    p2 = Vector((-lx * 0.16 - px * 0.45, -ly * 0.16 - py * 0.45, height * 0.55))
    p3 = Vector((lx * 0.42, ly * 0.42, height * 0.72))
    t_pts = sample_bezier(p0, p1, p2, p3, 10)
    t_rad = [base_r * (1.22 - 0.66 * ((k / 10.0) ** 0.76)) for k in range(11)]
    add_spline_tube(bm_bark, uv_bark, col_bark, t_pts, t_rad, sides=11, flute_amp=0.20, flute_freq=6, rng=rng, root_ao=True)
    add_buttress_roots(bm_bark, uv_bark, col_bark, rng, base_r, count=6, reach=base_r * 2.2, height=height * 0.15, sink=-0.40)

    w_shift = (0.98, 1.04, 0.90)
    add_leaf_cloud_pad(bm_leaf, uv_leaf, col_leaf, leaf_normals, rng, p3 + Vector((0.0, 0.0, height * 0.18)), spread * 0.58, spread * 0.54, height * 0.20, cards=38, card_scale=1.05, flat_bottom=0.44, ao_floor=0.42, warm_shift=w_shift)

    n_limbs = 6
    for i in range(n_limbs):
        a = (i / n_limbs) * math.tau + rng.uniform(-0.22, 0.22)
        ca, sa = math.cos(a), math.sin(a)
        low_tier = (i % 2 == 0)
        start_t = rng.uniform(0.46, 0.62) if low_tier else rng.uniform(0.70, 0.94)
        b0 = eval_cubic(p0, p1, p2, p3, start_t)
        reach = spread * (rng.uniform(0.84, 1.10) if low_tier else rng.uniform(0.62, 0.84))
        rise = height * (rng.uniform(0.10, 0.20) if low_tier else rng.uniform(0.18, 0.28))
        dir_xy = Vector((ca, sa, 0.0))
        perp = Vector((-sa, ca, 0.0))
        wiggle = rng.uniform(-0.95, 0.95)

        b1 = b0 + dir_xy * (reach * 0.36) + perp * (wiggle * 0.55) + Vector((0.0, 0.0, rise * 0.16))
        b2 = b0 + dir_xy * (reach * 0.74) - perp * (wiggle * 0.35) + Vector((0.0, 0.0, rise * 0.70))
        b3 = b0 + dir_xy * reach + Vector((0.0, 0.0, rise))
        b_pts = sample_bezier(b0, b1, b2, b3, 6)
        b_r0 = base_r * rng.uniform(0.36, 0.46)
        b_rad = [b_r0 * (1.0 - 0.78 * (k / 6.0)) for k in range(7)]
        add_spline_tube(bm_bark, uv_bark, col_bark, b_pts, b_rad, sides=7, flute_amp=0.10, flute_freq=4, rng=rng, root_ao=False)

        pad_rx = spread * rng.uniform(0.38, 0.50)
        pad_ry = pad_rx * rng.uniform(0.84, 1.12)
        pad_rz = height * rng.uniform(0.14, 0.19)
        add_leaf_cloud_pad(bm_leaf, uv_leaf, col_leaf, leaf_normals, rng, b3 + Vector((0.0, 0.0, pad_rz * 0.22)), pad_rx, pad_ry, pad_rz, cards=28, card_scale=1.06, flat_bottom=0.46, ao_floor=0.42, warm_shift=w_shift)

    return bm_bark, bm_leaf, leaf_normals


def build_huangshan_pine(seed, height=6.8, spread=4.4, sweep=2.1):
    """Wind-bent Huangshan / Shan-Shui xianxia pine with horizontal skeletal limbs & lacy starburst pine-needle pads."""
    rng = random.Random(seed)
    bm_bark = bmesh.new()
    uv_bark = bm_bark.loops.layers.uv.new('UVMap')
    col_bark = bm_bark.loops.layers.color.new('Color')

    bm_leaf = bmesh.new()
    uv_leaf = bm_leaf.loops.layers.uv.new('UVMap')
    col_leaf = bm_leaf.loops.layers.color.new('Color')
    leaf_normals = []

    base_r = height * 0.052
    wind_a = rng.uniform(0.0, math.tau)
    wx, wy = math.cos(wind_a), math.sin(wind_a)
    px, py = -wy, wx

    p0 = Vector((0.0, 0.0, -0.34))
    p1 = Vector((wx * sweep * 0.45 + px * 0.40, wy * sweep * 0.45 + py * 0.40, height * 0.30))
    p2 = Vector((wx * sweep * 0.18 - px * 0.38, wy * sweep * 0.18 - py * 0.38, height * 0.62))
    p3 = Vector((wx * sweep * 0.95, wy * sweep * 0.95, height * 0.86))
    t_pts = sample_bezier(p0, p1, p2, p3, 9)
    t_rad = [base_r * (1.16 - 0.72 * ((k / 9.0) ** 0.80)) for k in range(10)]
    add_spline_tube(bm_bark, uv_bark, col_bark, t_pts, t_rad, sides=8, flute_amp=0.14, flute_freq=4, rng=rng, root_ao=True)
    add_buttress_roots(bm_bark, uv_bark, col_bark, rng, base_r, count=4, reach=base_r * 2.0, height=height * 0.11, sink=-0.34)

    w_shift = (0.96, 1.03, 0.92)
    add_leaf_cloud_pad(bm_leaf, uv_leaf, col_leaf, leaf_normals, rng, p3 + Vector((wx * 0.42, wy * 0.42, height * 0.06)), spread * 0.56, spread * 0.44, height * 0.12, cards=28, card_scale=1.10, flat_bottom=0.72, ao_floor=0.40, warm_shift=w_shift)

    limb_specs = [
        (0.44, 0.22, 1.00, 0.05, 0.50),
        (0.56, -0.88, 0.84, 0.08, 0.46),
        (0.68, 0.96, 0.80, 0.09, 0.44),
        (0.78, -0.22, 0.94, 0.11, 0.48),
        (0.86, 2.30, 0.64, 0.09, 0.40),
    ]
    for st, da, rk, rsk, pk in limb_specs:
        a = wind_a + da + rng.uniform(-0.18, 0.18)
        ca, sa = math.cos(a), math.sin(a)
        b0 = eval_cubic(p0, p1, p2, p3, st)
        reach = spread * rk * rng.uniform(0.88, 1.12)
        rise = height * rsk * rng.uniform(0.7, 1.25)
        dir_xy = Vector((ca, sa, 0.0))
        perp = Vector((-sa, ca, 0.0))
        b1 = b0 + dir_xy * (reach * 0.42) + perp * rng.uniform(-0.38, 0.38) + Vector((0.0, 0.0, -height * 0.04))
        b2 = b0 + dir_xy * (reach * 0.78) + Vector((0.0, 0.0, rise * 0.52))
        b3 = b0 + dir_xy * reach + Vector((0.0, 0.0, rise))
        b_pts = sample_bezier(b0, b1, b2, b3, 6)
        b_r0 = base_r * rng.uniform(0.32, 0.44)
        b_rad = [b_r0 * (1.0 - 0.78 * (k / 6.0)) for k in range(7)]
        add_spline_tube(bm_bark, uv_bark, col_bark, b_pts, b_rad, sides=5, rng=rng, root_ao=False)

        pad_rx = spread * pk * rng.uniform(0.88, 1.12)
        pad_ry = pad_rx * rng.uniform(0.78, 0.96)
        pad_rz = height * rng.uniform(0.09, 0.125)
        add_leaf_cloud_pad(bm_leaf, uv_leaf, col_leaf, leaf_normals, rng, b3 + Vector((0.0, 0.0, pad_rz * 0.22)), pad_rx, pad_ry, pad_rz, cards=22, card_scale=1.10, flat_bottom=0.74, ao_floor=0.40, warm_shift=w_shift)

    return bm_bark, bm_leaf, leaf_normals


def make_textured_mat(name, img_path, alpha_mask=False, tint=(1.0, 1.0, 1.0)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    img = bpy.data.images.load(img_path, check_existing=True)
    tex.image = img
    if alpha_mask:
        # Multiply tint into preview while keeping Base Color linked cleanly for glTF
        bsdf.inputs['Base Color'].default_value = (*tint, 1.0)
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
        m.surface_render_method = 'DITHERED'
        m.use_backface_culling = False
    else:
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.90
    return m


def export_tree(name, bm_bark, bm_leaf, leaf_normals, leaf_mat_name, leaf_tex_file, leaf_tint):
    bark_mat = make_textured_mat('X_Bark', os.path.join(OUT, 'Bark_TwistedTree.png'), alpha_mask=False)
    leaf_mat = make_textured_mat(leaf_mat_name, os.path.join(OUT, leaf_tex_file), alpha_mask=True, tint=leaf_tint)

    bmesh.ops.recalc_face_normals(bm_bark, faces=bm_bark.faces)
    me_bark = bpy.data.meshes.new(name + '_bark')
    bm_bark.to_mesh(me_bark)
    bm_bark.free()
    for p in me_bark.polygons:
        p.use_smooth = True
    me_bark.materials.append(bark_mat)
    ob_bark = bpy.data.objects.new(name + '_bark', me_bark)
    bpy.context.scene.collection.objects.link(ob_bark)

    me_leaf = bpy.data.meshes.new(name + '_leaves')
    bm_leaf.to_mesh(me_leaf)
    bm_leaf.free()
    for p in me_leaf.polygons:
        p.use_smooth = True
    # Apply smooth outward spherical canopy-pad normals to every foliage card vertex!
    if len(leaf_normals) == len(me_leaf.vertices):
        me_leaf.normals_split_custom_set_from_vertices(leaf_normals)
    me_leaf.materials.append(leaf_mat)
    ob_leaf = bpy.data.objects.new(name + '_leaves', me_leaf)
    bpy.context.scene.collection.objects.link(ob_leaf)

    objs = [ob_bark, ob_leaf]
    # Keep trunk base strictly locked at (0, 0, 0) so every tree's visual trunk & tipping pivot align 1-to-1
    # with the game's circular trunk collision hitbox (never shift by asymmetric canopy bounds!)
    for ob in objs:
        ob.data.update()

    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = ob_bark
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, name + '.gltf'),
        export_format='GLTF_SEPARATE',
        use_selection=True,
        export_materials='EXPORT',
        export_keep_originals=True,
        export_texcoords=True,
        export_normals=True,
        export_attributes=True,
        export_yup=True,
        export_apply=True,
    )

    total_tris = sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in objs)
    xs = [v.co.x for ob in objs for v in ob.data.vertices]
    ys = [v.co.y for ob in objs for v in ob.data.vertices]
    zs = [v.co.z for ob in objs for v in ob.data.vertices]
    print('made', name, total_tris, 'tris', 'size %.1f x %.1f x %.1f' % (max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)))
    return objs, (max(xs) - min(xs))


TREES = [
    ('X_field_1', lambda: build_field_tree(101, height=8.8, spread=4.4, lean=1.1, roots=5), 'X_Leaves_Field', 'X_leaf_cluster.png', (0.48, 0.54, 0.24)),
    ('X_field_2', lambda: build_field_tree(207, height=8.4, spread=4.8, lean=1.4, roots=5), 'X_Leaves_Field', 'X_leaf_cluster.png', (0.50, 0.56, 0.25)),
    ('X_field_3', lambda: build_field_tree(313, height=9.2, spread=4.2, lean=0.9, roots=6), 'X_Leaves_Field', 'X_leaf_cluster.png', (0.45, 0.52, 0.23)),
    ('X_ancient_1', lambda: build_ancient_tree(409, height=13.0, spread=6.8), 'X_Leaves_Ancient', 'X_leaf_cluster.png', (0.38, 0.48, 0.22)),
    ('X_ancient_2', lambda: build_ancient_tree(521, height=12.0, spread=6.4), 'X_Leaves_Ancient', 'X_leaf_cluster.png', (0.40, 0.49, 0.23)),
    ('X_pine_1', lambda: build_huangshan_pine(617, height=6.8, spread=4.5, sweep=2.1), 'X_Pine_Leaves', 'X_pine_cluster.png', (0.36, 0.44, 0.24)),
    ('X_pine_2', lambda: build_huangshan_pine(727, height=6.2, spread=4.2, sweep=2.3), 'X_Pine_Leaves', 'X_pine_cluster.png', (0.34, 0.42, 0.23)),
    ('X_pine_3', lambda: build_huangshan_pine(839, height=7.4, spread=4.7, sweep=1.7), 'X_Pine_Leaves', 'X_pine_cluster.png', (0.38, 0.45, 0.25)),
    ('X_blossom_1', lambda: build_field_tree(947, height=7.8, spread=4.4, lean=1.3, roots=4, blossom=True), 'X_Blossom_Leaves', 'X_leaf_cluster.png', (0.94, 0.74, 0.78)),
]


bpy.ops.wm.read_factory_settings(use_empty=True)
groups = []
for name, builder, mat_name, tex_file, tint in TREES:
    bm_bark, bm_leaf, leaf_normals = builder()
    objs, width = export_tree(name, bm_bark, bm_leaf, leaf_normals, mat_name, tex_file, tint)
    groups.append((objs, width))

print('Done exporting 9 lacy alpha-card xianxia trees!')
