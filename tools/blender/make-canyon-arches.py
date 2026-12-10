# Wind-eroded canyon arches, Tianmen sky-window monoliths & cantilevered sandstone overhangs (Shadowed ochre - Canyon):
# Dedicated sculptural silhouette family (B_arch_a..c, B_overhang_a..c) using swept lofted profiles,
# stratified cantilevered slabs, and concave wind-scour geometry — breaking away from strictly tapering convex prisms.
#
#   B_arch_a     : Sweeping stratified natural sandstone sky-arch / stone bridge (backdrop, rim, basin ring)
#   B_arch_b     : Asymmetric Tianmen-style pierced mountain cliff arch / sky-window massif (giants, basin, backdrop)
#   B_arch_c     : Rugged flying-buttress portal crag with layered sandstone pinnacle crest (rim, pillars, backdrop)
#   B_overhang_a : Layered wind-eroded cantilevered sandstone hoodoo spire (pillars, basin, rim)
#   B_overhang_b : Deeply undercut canyon cliff brow / alcove bluff (canyon terrace walls, buttes)
#   B_overhang_c : Sculpted wave-cut cantilevered anvil outcrop (stacks, mid-canyon ledges)
#
# Writes public/kit/dress/B_arch_<a..c>.gltf and B_overhang_<a..c>.gltf.
# With --render <dir> writes Workbench contact sheets (game ~45 deg and hero low-3/4 angle).
import bpy, bmesh, math, os, random, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'kit', 'dress')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

DISSOLVE = 5.5   # degrees: merge near-coplanar splits into clean gouache planes
HARD = 23.0      # degrees: sharp faceted rock ridges catch golden sunlight
BEVEL = 0.065    # metres: crisp chiseled chamfer


def merge(into, bm):
    me = bpy.data.meshes.new('tmp_arch')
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
    """Builds a clean closed manifold mesh from a list of equal-length 3D vertex loops."""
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


def irregular_ring(rng, n, rx, ry, boxy=0.52, jag=0.14):
    """Returns a faceted irregular 2D polygon loop (rx along local X, ry along local Y)."""
    pts = []
    for k in range(n):
        ang = (k / n) * math.tau + rng.uniform(-0.14, 0.14)
        ca, sa = math.cos(ang), math.sin(ang)
        box_r = 1.0 / max(abs(ca), abs(sa), 0.70)
        shape = (1.0 - boxy) + boxy * min(box_r, 1.32)
        j = 1.0 + rng.uniform(-jag, jag)
        pts.append((ca * rx * shape * j, sa * ry * shape * j))
    return pts


def swept_arch_span(rng, spine_pts, radii_xy, sides=9, yaw=0.0, flat_top_strength=0.6):
    """Sweeps a faceted sandstone rock cross-section along an arbitrary 3D arch curve."""
    base_shape = irregular_ring(rng, sides, 1.0, 1.0, boxy=0.55, jag=0.12)
    rings = []
    m = len(spine_pts)
    cz, sz = math.cos(yaw), math.sin(yaw)

    for i in range(m):
        p = Vector(spine_pts[i])
        if i == 0:
            tang = (Vector(spine_pts[1]) - p).normalized()
        elif i == m - 1:
            tang = (p - Vector(spine_pts[m - 2])).normalized()
        else:
            tang = (Vector(spine_pts[i + 1]) - Vector(spine_pts[i - 1])).normalized()

        ref = Vector((0.0, 1.0, 0.0))
        normal = tang.cross(ref)
        if normal.length < 1e-4:
            normal = Vector((0.0, 0.0, 1.0))
        else:
            normal.normalize()
        binorm = normal.cross(tang).normalized()

        rn, rb = radii_xy[i]
        jitter_s = 1.0 + rng.uniform(-0.05, 0.05)
        u_t = i / max(1, m - 1)
        ring = []
        for ux, uy in base_shape:
            # Flatten upper sandstone bedding plane along the bridge span
            ux_mod = ux
            if 0.22 <= u_t <= 0.78 and ux > 0.25:
                ux_mod = 0.25 + (ux - 0.25) * (1.0 - flat_top_strength)
            pos = p + normal * (ux_mod * rn * jitter_s) + binorm * (uy * rb * jitter_s)
            rx = pos.x * cz - pos.y * sz
            ry = pos.x * sz + pos.y * cz
            ring.append((rx, ry, pos.z))
        rings.append(ring)

    bm = loft_rings(rings, cap_bottom=True, cap_top=True)
    cut(bm, Vector((0.0, 0.0, 0.0)), Vector((0.0, 0.0, -1.0)), True)
    return bm


def sculpted_column(rng, stations, sides=10, yaw=0.0, base_x=0.0, base_y=0.0, chips=4):
    """Builds a non-monotonic wind-eroded column/hoodoo from vertical stations:
    each station is (z, rx, ry, ox, oy, tilt_z_x) where rx/ry can pinch inward (undercut) and flare outward."""
    shape = irregular_ring(rng, sides, 1.0, 1.0, boxy=0.52, jag=0.13)
    c, s = math.cos(yaw), math.sin(yaw)
    rings = []
    for z, rx, ry, ox, oy, tilt_x in stations:
        ring = []
        tw = rng.uniform(-0.06, 0.06)
        ct, st = math.cos(tw), math.sin(tw)
        for ux, uy in shape:
            px = (ux * ct - uy * st) * rx + ox
            py = (ux * st + uy * ct) * ry + oy
            gx = base_x + px * c - py * s
            gy = base_y + px * s + py * c
            gz = z + ux * tilt_x + rng.uniform(-0.03, 0.03)
            ring.append((gx, gy, gz))
        rings.append(ring)

    bm = loft_rings(rings, cap_bottom=True, cap_top=True)
    z_lo = stations[0][0]
    z_hi = stations[-1][0]
    z_mid = z_lo + (z_hi - z_lo) * 0.72
    top_c = Vector((base_x + stations[-1][3], base_y + stations[-1][4], z_mid))
    max_r = max(st[1] for st in stations[-2:])
    for _ in range(chips):
        a = yaw + rng.uniform(0.0, math.tau)
        nz = rng.uniform(0.35, 0.78)
        no = Vector((math.cos(a), math.sin(a), nz)).normalized()
        far = max((v.co - top_c).dot(no) for v in bm.verts)
        bite = max_r * rng.uniform(0.07, 0.18)
        cut(bm, top_c + no * (far - bite), no, True)

    cut(bm, Vector((0.0, 0.0, z_lo)), Vector((0.0, 0.0, -1.0)), True)
    return bm


def strata_slab(rng, cx, cy, z0, z1, rx, ry, yaw=0.0, tilt_x=0.0, chips=4):
    """One crisp flat-bedded cantilevered sandstone shelf slab (for hoodoo caps & bridge lintels)."""
    h = z1 - z0
    return sculpted_column(rng, [
        (z0, rx * 0.90, ry * 0.90, 0.0, 0.0, tilt_x * 0.4),
        (z0 + h * 0.28, rx * 1.04, ry * 1.02, 0.0, 0.0, tilt_x * 0.7),
        (z1 - h * 0.24, rx * 1.00, ry * 0.98, 0.0, 0.0, tilt_x),
        (z1, rx * 0.88, ry * 0.86, 0.0, 0.0, tilt_x),
    ], sides=9, yaw=yaw, base_x=cx, base_y=cy, chips=chips)


def arch_sky_bridge(seed):
    """B_arch_a: Sweeping stratified natural sandstone sky-arch / stone bridge with heavy terraced abutments."""
    rng = random.Random(seed)
    spine = []
    radii = []
    steps = 14
    for i in range(steps + 1):
        t = i / steps
        u = t * 2.0 - 1.0
        x = u * 9.8 - 0.6 * (1.0 - u * u)
        y = math.sin(t * math.pi) * 0.7 - 0.25 * u
        z = -1.6 + 15.8 * (1.0 - abs(u) ** 2.05)
        spine.append((x, y, z))
        pier = max(0.0, abs(u) - 0.48) / 0.52
        crown = max(0.0, 1.0 - abs(u) * 1.8)
        # Substantial bedded sandstone span that reads monumental, not thin
        rn = 2.05 + 2.3 * (pier ** 1.25) + 0.65 * crown
        rb = 2.65 + 2.0 * (pier ** 1.15) + 0.95 * crown
        radii.append((rn, rb))

    out = swept_arch_span(rng, spine, radii, sides=9, flat_top_strength=0.65)

    # Stratified sandstone capstone shelf resting flat along the upper bridge lintel
    merge(out, strata_slab(rng, -1.6, 0.3, 14.4, 17.6, 6.4, 3.4, yaw=0.05, tilt_x=-0.35, chips=4))
    merge(out, strata_slab(rng, -5.8, 0.2, 16.4, 19.6, 4.4, 3.0, yaw=0.14, tilt_x=-0.55, chips=4))

    # Left rugged tiered sandstone cliff massif anchoring the bridge
    merge(out, sculpted_column(rng, [
        (0.0, 5.4, 4.8, 0.0, 0.2, 0.0),
        (5.0, 4.6, 4.1, -0.3, 0.1, 0.12),
        (10.4, 4.0, 3.5, -0.5, -0.1, -0.15),
        (15.2, 4.4, 3.7, -0.2, 0.0, 0.20),
        (19.6, 3.2, 2.8, 0.1, -0.1, 0.35),
        (22.4, 2.0, 1.8, 0.3, -0.1, 0.45),
    ], sides=9, base_x=-8.8, base_y=0.3, yaw=0.14, chips=4))

    # Right stepped shoulder bastion & talus ledge
    merge(out, sculpted_column(rng, [
        (0.0, 5.0, 4.4, 0.0, 0.0, 0.0),
        (4.2, 4.1, 3.6, 0.3, 0.2, -0.15),
        (8.6, 3.6, 3.0, 0.1, 0.1, 0.18),
        (12.2, 2.5, 2.3, -0.3, 0.0, 0.28),
    ], sides=8, base_x=9.0, base_y=-0.3, yaw=-0.20, chips=3))
    return out


def arch_window_monolith(seed):
    """B_arch_b: Tianmen-style natural pierced mountain cliff arch (asymmetric towering sandstone ridge
    with a dramatic wind-eroded sky-window carved through its heart, rugged layered cliff crown)."""
    rng = random.Random(seed)
    # Wide stepped mountain ridge base with dramatic off-center opening (not symmetric!)
    # Left massive cliff flank rising all the way to the high asymmetric peak (z = 0..27)
    out = sculpted_column(rng, [
        (0.0, 5.4, 5.2, -5.6, 0.2, 0.0),
        (5.5, 4.6, 4.4, -5.8, 0.0, 0.12),
        (11.5, 4.1, 4.0, -5.4, -0.2, -0.16),
        (17.2, 4.6, 4.2, -4.4, -0.1, 0.20),
        (22.4, 3.7, 3.4, -3.8, -0.2, 0.36),
        (26.8, 2.2, 2.2, -3.4, -0.2, 0.52),
    ], sides=9, yaw=-0.10, chips=4)

    # Right secondary cliff wall framing the sky-window (shorter, stepped ridge shoulder, z = 0..19)
    merge(out, sculpted_column(rng, [
        (0.0, 4.8, 4.6, 5.2, -0.2, 0.0),
        (5.2, 4.0, 3.8, 5.4, -0.1, -0.10),
        (10.8, 3.4, 3.4, 5.0, 0.0, 0.14),
        (15.6, 3.8, 3.6, 4.2, -0.1, -0.18),
        (19.6, 2.8, 2.7, 3.8, -0.1, -0.32),
    ], sides=9, yaw=0.14, chips=4))

    # Grounded fractured rock sill across the bottom of the sky-window (z = 0..4.8)
    merge(out, strata_slab(rng, -0.2, 0.2, 0.0, 4.8, 6.8, 4.4, yaw=0.06, tilt_x=0.35, chips=4))

    # Thick stepped natural sandstone cliff lintel bridging the sky-window (z = 14.2..21.5)
    # Asymmetric layered slabs stepping down from left peak toward right shoulder
    merge(out, strata_slab(rng, -0.4, -0.1, 14.0, 17.8, 6.8, 4.0, yaw=-0.04, tilt_x=-0.65, chips=5))
    merge(out, strata_slab(rng, -1.8, -0.2, 17.2, 20.8, 5.6, 3.6, yaw=0.08, tilt_x=-0.50, chips=4))
    merge(out, strata_slab(rng, -3.2, -0.3, 20.0, 23.4, 4.2, 3.1, yaw=-0.12, tilt_x=0.40, chips=4))

    # Rugged flanking talus shoulder on left foot
    merge(out, sculpted_column(rng, [
        (0.0, 4.2, 3.8, -9.2, 1.4, 0.0),
        (4.5, 3.3, 3.0, -9.0, 1.1, 0.22),
        (9.2, 2.4, 2.2, -8.5, 0.8, 0.38),
    ], sides=8, yaw=0.28, chips=3))
    return out


def arch_portal_crag(seed):
    """B_arch_c: Rugged flying-buttress portal crag with stepped sandstone pinnacle and thick arch spur."""
    rng = random.Random(seed)
    out = sculpted_column(rng, [
        (0.0, 5.8, 5.0, -4.8, 0.2, 0.0),
        (4.8, 4.9, 4.2, -5.0, 0.0, 0.14),
        (9.8, 4.2, 3.6, -4.6, -0.2, -0.18),
        (14.6, 4.6, 3.8, -3.8, -0.3, 0.22),
        (18.8, 3.3, 2.8, -3.2, -0.2, 0.45),
        (22.2, 1.8, 1.8, -2.7, -0.1, 0.65),
    ], sides=9, yaw=-0.12, chips=4)
    # Stratified cantilevered ledge wrapping the main tower mid-height
    merge(out, strata_slab(rng, -4.8, 0.2, 12.2, 15.2, 5.6, 4.4, yaw=-0.16, tilt_x=0.30, chips=4))

    # Substantial sweeping flying-buttress arch leaping to the right grounded bastion
    spine = []
    radii = []
    steps = 11
    for i in range(steps + 1):
        t = i / steps
        x = -3.6 + t * 11.8
        y = -0.2 + math.sin(t * math.pi) * 0.6
        z = 13.4 * (1.0 - t) + 2.4 * math.sin(t * math.pi) - 1.5 * (t ** 2.3)
        spine.append((x, y, max(-1.2, z)))
        mid = math.sin(t * math.pi)
        rn = 2.25 - 0.45 * mid + 0.85 * (t ** 2)
        rb = 2.75 - 0.35 * mid + 0.75 * (t ** 2)
        radii.append((rn, rb))

    merge(out, swept_arch_span(rng, spine, radii, sides=8, flat_top_strength=0.55))

    merge(out, sculpted_column(rng, [
        (0.0, 4.4, 4.0, 8.0, -0.2, 0.0),
        (4.0, 3.5, 3.2, 7.6, -0.1, -0.20),
        (8.0, 2.8, 2.5, 6.8, 0.0, -0.28),
    ], sides=8, yaw=0.22, chips=3))
    return out


def overhang_hoodoo_spire(seed):
    """B_overhang_a: Stratified wind-eroded cantilevered sandstone hoodoo spire (bold jutting horizontal
    sedimentary cap slabs balanced over stepped wind-scoured notches — true canyon Danxia hoodoo)."""
    rng = random.Random(seed)
    # Stepped, wind-scoured fluted sandstone pedestal shaft (pinches cleanly at soft shale beds)
    out = sculpted_column(rng, [
        (0.0, 5.4, 4.8, 0.0, 0.0, 0.0),
        (3.4, 4.2, 3.8, -0.2, 0.1, 0.10),
        (6.4, 2.8, 2.6, -0.5, 0.2, -0.06),    # deep wind-scoured shale undercut
        (9.2, 3.6, 3.2, -0.1, 0.1, 0.08),     # mid hard-sandstone rib
        (11.6, 2.5, 2.4, -0.3, 0.0, -0.06),   # upper wind-scoured undercut neck
        (14.0, 3.8, 3.4, 0.4, -0.2, 0.12),
    ], sides=10, yaw=0.08, chips=4)

    # Dramatic cantilevered layered sandstone capstone slabs (flat bedded shelves, NOT a balloon!)
    merge(out, strata_slab(rng, 1.2, -0.3, 12.6, 15.2, 6.4, 4.4, yaw=0.14, tilt_x=0.35, chips=5))
    merge(out, strata_slab(rng, 0.6, -0.2, 14.8, 17.2, 5.4, 3.9, yaw=-0.08, tilt_x=-0.22, chips=5))
    merge(out, strata_slab(rng, -0.4, 0.0, 16.8, 19.0, 3.8, 3.0, yaw=0.22, tilt_x=0.28, chips=4))

    # Flanking low stepped hoodoo shelf on left base
    merge(out, sculpted_column(rng, [
        (0.0, 3.6, 3.4, -4.4, 0.9, 0.0),
        (2.8, 2.4, 2.3, -4.5, 0.8, -0.08),
        (5.2, 3.6, 3.0, -4.9, 0.6, 0.14),
    ], sides=8, yaw=-0.24, chips=3))
    merge(out, strata_slab(rng, -5.0, 0.6, 4.8, 6.8, 3.9, 3.1, yaw=-0.18, tilt_x=-0.24, chips=3))
    return out


def overhang_cliff_brow(seed):
    """B_overhang_b: Deeply undercut canyon cliff brow / alcove bluff for breaking vertical terrace monotony."""
    rng = random.Random(seed)
    out = sculpted_column(rng, [
        (0.0, 6.2, 4.4, 0.0, -0.4, 0.0),
        (2.4, 5.5, 3.6, -0.2, -1.1, 0.05),   # recessed shadow alcove
        (5.0, 5.4, 3.5, 0.1, -1.3, -0.04),
        (6.6, 6.6, 5.1, 0.2, 0.6, 0.14),     # dramatic cantilevered overhanging cliff brow
        (8.6, 6.3, 4.8, 0.0, 0.7, 0.10),
        (10.4, 4.8, 3.8, -0.3, -0.2, -0.14),
    ], sides=10, yaw=0.04, chips=4)
    # Crisp layered cap shelf crowning the brow
    merge(out, strata_slab(rng, 0.3, 0.7, 6.2, 8.8, 6.8, 5.0, yaw=0.06, tilt_x=0.22, chips=4))

    merge(out, sculpted_column(rng, [
        (0.0, 3.2, 3.8, -4.8, 0.6, 0.0),
        (3.4, 2.8, 3.2, -4.9, 0.3, 0.10),
        (6.8, 3.1, 3.4, -4.7, 0.4, -0.15),
        (9.2, 2.1, 2.4, -4.6, 0.0, 0.25),
    ], sides=8, yaw=0.18, chips=3))
    return out


def overhang_anvil_outcrop(seed):
    """B_overhang_c: Sculpted wave-cut leaning anvil / cantilevered pedestal rock for canyon ledges."""
    rng = random.Random(seed)
    out = sculpted_column(rng, [
        (0.0, 3.6, 3.1, 0.0, 0.0, 0.0),
        (1.6, 2.4, 2.2, -0.2, 0.1, -0.06),
        (3.0, 4.2, 3.1, 0.7, -0.2, 0.18),
    ], sides=9, yaw=-0.16, chips=3)
    merge(out, strata_slab(rng, 1.0, -0.2, 2.8, 4.7, 4.8, 3.3, yaw=-0.12, tilt_x=0.28, chips=4))
    merge(out, strata_slab(rng, 0.4, -0.1, 4.4, 5.8, 3.2, 2.3, yaw=0.10, tilt_x=-0.18, chips=3))

    merge(out, sculpted_column(rng, [
        (0.0, 2.4, 2.1, -2.5, 0.8, 0.0),
        (1.4, 2.0, 1.8, -2.4, 0.7, 0.12),
        (2.4, 1.3, 1.2, -2.3, 0.6, -0.18),
    ], sides=8, yaw=0.35, chips=2))
    return out


PIECES = {
    'B_arch_a': lambda: arch_sky_bridge(503),
    'B_arch_b': lambda: arch_window_monolith(509),
    'B_arch_c': lambda: arch_portal_crag(521),
    'B_overhang_a': lambda: overhang_hoodoo_spire(523),
    'B_overhang_b': lambda: overhang_cliff_brow(541),
    'B_overhang_c': lambda: overhang_anvil_outcrop(547),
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
        x += ob.dimensions.x + 5.5
    mid = (x - 5.5) * 0.5
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'SINGLE'
    sh.single_color = (0.68, 0.56, 0.42)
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

    aim((mid, -100.0, 58.0), (mid, 0.0, 10.0), 'arches-game.png')
    aim((mid + 24.0, -105.0, 18.0), (mid, 0.0, 11.0), 'arches-hero.png')
