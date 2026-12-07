# R5.8, the sewing tool (Jan: "can we make plugin for blender? We're mostly just using this for the sewing"; "They
# just need to look good in general"). Garments are made the way Marvelous Designer makes them, in Blender's own
# cloth: a garment is cut as panels, placed round the body, held where it is held (a collar, a waistband, a sash) and
# let fall as cloth, so its folds are the cloth's own. Detail that is flat on the cloth (a crossed collar, trim,
# embroidery) is texture, not geometry. Each layer falls in turn and is frozen, and the next falls over it.
# Run inside Blender (the Blender MCP), with a base imported as `Base` (its armature) and `Skin` (its skin alone):
#   exec(open('tools/blender/sew.py').read())   then a garment's recipe (tools/blender/garments/<name>.py)
import bpy, bmesh, math, random, time
from mathutils import Quaternion, Vector

FRONT = math.pi / 2   # the base faces +y; its right is +x, its left -x


def pose_arms(degrees):
    """Lets the base's arms down from the T-pose by `degrees` (a garment is draped in its sheet's pose)."""
    arm = bpy.data.objects['Base']
    for side, sx in (('L', -1), ('R', 1)):
        b = arm.pose.bones[f'J_Bip_{side}_UpperArm']
        R = b.bone.matrix_local.to_quaternion()
        b.rotation_mode = 'QUATERNION'
        b.rotation_quaternion = R.inverted() @ Quaternion(Vector((0, 1, 0)), math.radians(degrees * sx)) @ R
    bpy.context.view_layer.update()


def skin_points():
    skin = bpy.data.objects['Skin']
    ev = skin.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    pts = [skin.matrix_world @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    return pts


def bone_head(name):
    arm = bpy.data.objects['Base']
    return arm.matrix_world @ arm.pose.bones[name].head


def outline(pts, z, xmax=0.2, band=0.02, n=48):
    """The skin's outline at height z: how far it reaches in each of n directions round the middle, smoothed."""
    r = [0.0] * n
    for v in pts:
        if abs(v.z - z) > band or abs(v.x) > xmax:
            continue
        k = int((math.atan2(v.y - 0.01, v.x) + math.pi) / (2 * math.pi) * n) % n
        r[k] = max(r[k], math.hypot(v.x, v.y - 0.01))
    for _ in range(4):
        r = [max(r[i], 0.97 * (r[i - 1] + r[(i + 1) % n]) / 2) for i in range(n)]
    for _ in range(2):
        r = [(r[i - 1] + 2 * r[i] + r[(i + 1) % n]) / 4 for i in range(n)]

    def at(a):
        f = ((a + math.pi) % (2 * math.pi)) / (2 * math.pi) * n
        k = int(f)
        t = f - k
        return r[k % n] * (1 - t) + r[(k + 1) % n] * t

    return at


def oval(a, rx, ry):
    return rx * ry / math.sqrt((ry * math.cos(a)) ** 2 + (rx * math.sin(a)) ** 2)


def mesh_object(name, rows, closed=False):
    """A grid mesh from rows of points; returns the object and its vertex index by (row, column)."""
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old)
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in row] for row in rows]
    cols = len(rows[0])
    for j in range(len(rows) - 1):
        for i in range(cols if closed else cols - 1):
            i2 = (i + 1) % cols
            f = bm.faces.new((vs[j][i], vs[j][i2], vs[j + 1][i2], vs[j + 1][i]))
            f.smooth = True
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o, (lambda j, i: j * cols + i)


def pin(o, indices, name='pin'):
    g = o.vertex_groups.get(name) or o.vertex_groups.new(name=name)
    g.add(list(indices), 1.0, 'REPLACE')


def collider(o, thickness=0.005):
    if not any(m.type == 'COLLISION' for m in o.modifiers):
        o.modifiers.new('Collision', 'COLLISION')
    o.collision.thickness_outer = thickness
    o.collision.cloth_friction = 3


CLOTH = {
    # (mass, tension, bending): silk falls and folds small, a heavy robe hangs in big folds
    'silk': (0.15, 10, 0.3),
    'robe': (0.3, 15, 0.8),
    'stiff': (0.4, 25, 3.0),
}


def drop(o, cloth='robe', frames=50, sewing=False, self_collide=False, only=None):
    """Lets a garment fall as cloth (its `pin` group held) and keeps how it fell. `only`: the objects it may
    collide with (a sleeve falls against the body, not the robe its top sits inside)."""
    sc = bpy.context.scene
    sc.frame_set(1)
    mass, tension, bend = CLOTH[cloth]
    cl = o.modifiers.new('Cloth', 'CLOTH')
    s = cl.settings
    s.quality = 6
    s.mass = mass
    s.air_damping = 1
    s.tension_stiffness = s.compression_stiffness = tension
    s.shear_stiffness = tension / 2
    s.bending_stiffness = bend
    if o.vertex_groups.get('pin'):
        s.vertex_group_mass = 'pin'
    s.use_sewing_springs = sewing
    s.sewing_force_max = 8
    cl.collision_settings.use_self_collision = self_collide
    cl.collision_settings.self_distance_min = 0.003
    cl.collision_settings.distance_min = 0.006
    if only:
        coll = bpy.data.collections.get('SewColliders') or bpy.data.collections.new('SewColliders')
        for x in list(coll.objects):
            coll.objects.unlink(x)
        for x in only:
            coll.objects.link(x)
        cl.collision_settings.collection = coll
    cl.point_cache.frame_start = 1
    cl.point_cache.frame_end = frames
    t = time.time()
    for f in range(1, frames + 1):
        sc.frame_set(f)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=cl.name)
    sc.frame_set(1)
    # (the helpers it was sewn to, loose points with no faces, go)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data)
    bm.free()
    print(f'{o.name}: fell in {time.time() - t:.1f} s')
    return o


def finish(o, levels=1):
    for p in o.data.polygons:
        p.use_smooth = True
    if not any(m.type == 'SUBSURF' for m in o.modifiers):
        o.modifiers.new('Sub', 'SUBSURF').levels = levels
    return o


# ---- the kinds of garment ----

def robe(name, pts, top, waist, hem, collar, waist_r, hem_r, wrap=1.1, overlap_end=0.25, ease=0.02, nx=132, ny=40):
    """An outer robe: fitted from an off-shoulder `collar` (its oval's rx, ry at height `top`) to the waist (held
    there: the sash), then cut as a fan to the hem (`hem_r`: its oval), so it hangs A-line. It wraps `wrap` times
    round, its outer panel ending `overlap_end` radians past the front."""
    span = 2 * math.pi * wrap
    a0 = FRONT + overlap_end - span
    rows, held = [], []
    for j in range(ny + 1):
        z = top - (top - hem) * j / ny
        if z >= waist:
            u = (top - z) / (top - waist)
            body = outline(pts, z, xmax=0.3 if z > 1.08 else 0.2)
            rx = collar[0] + (waist_r[0] - collar[0]) * u
            ry = collar[1] + (waist_r[1] - collar[1]) * u
            held.append(j)
        else:
            u = (waist - z) / (waist - hem)
            body = None
            rx = waist_r[0] + (hem_r[0] - waist_r[0]) * u ** 0.9
            ry = waist_r[1] + (hem_r[1] - waist_r[1]) * u ** 0.9
        row = []
        for i in range(nx + 1):
            a = a0 + span * i / nx
            r = oval(a, rx, ry)
            if body:
                r = max(r, body(a) + ease)
            r += 0.014 * i / nx
            row.append((math.cos(a) * r, math.sin(a) * r + 0.01, z))
        rows.append(row)
    o, idx = mesh_object(name, rows)
    pin(o, (idx(j, i) for j in held for i in range(nx + 1)))
    return o, a0, span


def gathered_skirt(name, top, hem, width, waist_rx, waist_ry, nx=168, ny=40):
    """A flat panel `width` long, its top gathered into the waist (sewn to a held ring there)."""
    R0 = width / (2 * math.pi)
    rows = [[(math.cos(2 * math.pi * i / nx) * R0, math.sin(2 * math.pi * i / nx) * R0 + 0.01, top - (top - hem) * j / ny)
             for i in range(nx)] for j in range(ny + 1)]
    o, idx = mesh_object(name, rows, closed=True)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    ring = [bm.verts.new((math.cos(2 * math.pi * i / nx) * waist_rx, math.sin(2 * math.pi * i / nx) * waist_ry + 0.01, top))
            for i in range(nx)]
    for i in range(nx):
        bm.edges.new((ring[i], ring[(i + 1) % nx]))
        bm.edges.new((bm.verts[idx(0, i)], ring[i]))
    bm.to_mesh(o.data)
    bm.free()
    n = len(o.data.vertices)
    pin(o, range(n - nx, n))
    return o


def sleeve(name, side, length=1.0, around=0.95, hang=0.0, nx=36, ny=24):
    """A wide sleeve: a tube `around` metres round, from the shoulder along the arm `length` of the way to the
    wrist and past it, held at the shoulder and lying on the arm; the rest falls as cloth."""
    s = 1 if side == 'R' else -1
    a = bone_head(f'J_Bip_{side}_UpperArm')
    h = bone_head(f'J_Bip_{side}_Hand')
    d = (h - a).normalized()
    start, end = a + d * 0.02, h + d * 0.08
    up = Vector((0, 0, 1))
    side_v = d.cross(up).normalized()
    top_v = side_v.cross(d).normalized()
    R = around / (2 * math.pi)
    rows = []
    for j in range(ny + 1):
        p = start.lerp(end, j / ny)
        row = []
        for i in range(nx):
            ph = 2 * math.pi * i / nx
            # (placed as a round tube whose top lies on the arm: it hangs from there)
            c = p + top_v * (0.045 - R)
            q = c + side_v * math.cos(ph) * R * s + top_v * math.sin(ph) * R
            row.append(tuple(q))
        rows.append(row)
    o, idx = mesh_object(name, rows, closed=True)
    # held: its first ring (sewn into the robe at the shoulder) and the cloth lying on the top of the arm
    held = [idx(0, i) for i in range(nx)]
    for j in range(ny + 1):
        for i in range(nx):
            if math.sin(2 * math.pi * i / nx) > 0.9:
                held.append(idx(j, i))
    pin(o, held)
    return o


def curtain_sleeve(name, side, deep=0.075, low=(1.10, 0.36, 0.6), out=0.05, nx=40, ny=26):
    """A hanfu sleeve as the sheets draw it: a flat bag hanging below the arm, `deep` either side of it, its bottom
    edge falling from `low[0]` under the arm's root to `low[1]` (knee-high) by `low[2]` of the way to the wrist and
    level after; placed already hanging, so the cloth only adds its folds. Held at the shoulder and along the arm."""
    s = 1 if side == 'R' else -1
    a = bone_head(f'J_Bip_{side}_UpperArm')
    h = bone_head(f'J_Bip_{side}_Hand')
    d = (h - a).normalized()
    start, end = a - d * 0.02, h + d * 0.07
    rows = []
    for j in range(ny + 1):
        t = j / ny
        p = start.lerp(end, t)
        q = min(1.0, t / low[2])
        bottom = low[0] + (low[1] - low[0]) * q * q * (3 - 2 * q)
        top = p.z + 0.05
        cz, hz = (top + bottom) / 2, (top - bottom) / 2
        row = []
        for i in range(nx):
            ph = 2 * math.pi * i / nx
            under = max(0.0, -math.sin(ph))
            row.append((p.x + s * out * under * t, p.y + math.cos(ph) * deep, cz + math.sin(ph) * hz))
        rows.append(row)
    o, idx = mesh_object(name, rows, closed=True)
    held = [idx(0, i) for i in range(nx)]
    held += [idx(j, i) for j in range(ny + 1) for i in range(nx) if math.sin(2 * math.pi * i / nx) > 0.8]
    pin(o, held)
    return o


# ---- what is flat on the cloth: painted, not built (Jan: "crossed collars can just be texture") ----

def surface_points(o):
    """The garment's points as they lie (modifiers applied), with their normals, for painting by place."""
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    out = [(o.matrix_world @ v.co, (o.matrix_world.to_3x3() @ v.normal).normalized()) for v in me.vertices]
    ev.to_mesh_clear()
    return out


def bake_in(o, levels=2):
    """Makes the garment's smoothing real (so paint has points enough to lie on)."""
    for m in list(o.modifiers):
        if m.type == 'SUBSURF':
            m.levels = levels
            bpy.ops.object.select_all(action='DESELECT')
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=m.name)


def paint(o, colour_at):
    """Paints the garment's points: colour_at(position, normal, vertex index) -> (r, g, b) in 0..1, or None to keep
    the cloth's own colour. Kept as the mesh's colour layer `paint`, baked to a picture on export."""
    me = o.data
    layer = me.color_attributes.get('paint') or me.color_attributes.new('paint', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(me.vertices):
        w = o.matrix_world @ v.co
        n = (o.matrix_world.to_3x3() @ v.normal).normalized()
        c = colour_at(w, n, i)
        if c is not None:
            layer.data[i].color = (*c, 1.0)
    me.color_attributes.active_color = layer
    return layer


def band(o, z, height, rx, ry, name, nx=96):
    """A band round the body (a sash): a ring of `height` at z, an oval rx, ry, outside the garment under it."""
    rows = []
    for k in range(4):
        zz = z + height / 2 - height * k / 3
        rows.append([(math.cos(2 * math.pi * i / nx) * oval(2 * math.pi * i / nx, rx, ry),
                      math.sin(2 * math.pi * i / nx) * oval(2 * math.pi * i / nx, rx, ry) + 0.01, zz) for i in range(nx)])
    b, _ = mesh_object(name, rows, closed=True)
    return b


def reach(o, z, a, band_z=0.03, near=0.1):
    """How far out from the middle a garment reaches at height z, angle a."""
    best = 0.0
    for p, _n in surface_points(o):
        if abs(p.z - z) < band_z and abs((math.atan2(p.y - 0.01, p.x) - a + math.pi) % (2 * math.pi) - math.pi) < near:
            best = max(best, math.hypot(p.x, p.y - 0.01))
    return best
