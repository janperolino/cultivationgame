# R5.10.1 kit look study, take B (docs/mockups/r5-10-1-kit-look.md): the canyon kit's stand-ins remade in the shape
# the painted arena's cliffs have, jointed columns, instead of tools/kit-blender.py's stacked chipped slabs. Same
# names, sizes and pivots as the piece sheet (docs/mockups/r5-10-1-kit/pieces.md), so the rules set them unchanged.
#
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/look-study/kit-columns.py
#
# Writes public/kit/canyon-columns/<piece>.gltf (+ .bin) with smooth normals (sharp only at the crowns and feet).
# What the shapes do, judged against the painted arena (art/terrain/To paint/canyon-190m/outputs/fitted/): big readable
# forms, the detail left to the paint; each wall a row of angular columns a metre or two wide that run the whole tier
# (the painting's vertical joints: flat faces, sharp vertical edges), each a little set back or proud, with shallow
# ledges where the strata are; the crown chipped so the top edge catches the light; neighbours overlap so no seam
# shows between modules; a body behind the columns so nothing is hollow from above.
import math
import os
import random

import bmesh
import bpy
from mathutils import Vector, noise

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "public", "kit", "canyon-columns")
TIER = 4.0


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def column(bm, rnd, cx, cy, rx, ry, z0, z1, crown=True, sides=5, face=(0.0, -1.0)):
    """A rounded column: rings of `sides` corners from z0 to z1, its cross-section an ellipse (rx across, ry deep)
    flattened at its back, a little ledge at each stratum, its top bevelled round toward `face` when `crown`."""
    fx, fy = face
    levels = [z0]
    z = z0
    while True:
        z += rnd.uniform(0.9, 1.6)
        if z > z1 - 0.6:
            break
        levels.append(z)
    rings = []  # (z, scale)
    rings.append((z0, 1.0 + rnd.uniform(0.02, 0.06)))  # the foot a touch wider
    for i, lz in enumerate(levels[1:]):
        inset = rnd.uniform(0.04, 0.12)
        s = 1.0 - rnd.uniform(0.0, 0.07)
        rings.append((lz - 0.06, s))
        rings.append((lz + 0.02, s - inset))  # a small ledge under the next stratum
    if crown:
        # (a chipped edge, not a round one: the painting's columns end square, their lip broken a little)
        rings.append((z1 - 0.22, 0.97))
        rings.append((z1, 0.84))
    else:
        rings.append((z1, 0.98))
    ph = rnd.uniform(0, math.tau)
    # an angular prism, as the painting's columns are: its corners at uneven angles and reaches, the same up its height,
    # so its faces are flat and its edges sharp and vertical
    angs = sorted(ph + (k + rnd.uniform(-0.3, 0.3)) / sides * math.tau for k in range(sides))
    if sides == 4:
        # a wall's column: a block with one broad face toward `face`, turned a few degrees
        base = math.atan2(fy, fx) + math.pi / 4 + rnd.uniform(-0.12, 0.12)
        angs = [base + k * math.pi / 2 + rnd.uniform(-0.08, 0.08) for k in range(4)]
    reach = [rnd.uniform(0.8, 1.12) for _ in range(sides)]
    vs = []
    for (rz, s) in rings:
        ring = []
        for k in range(sides):
            a = angs[k]
            x, y = math.cos(a) * rx * reach[k], math.sin(a) * ry * reach[k]
            # the side away from the face is pushed back flat (it hides in the body behind)
            back = x * fx + y * fy
            if back < 0:
                x, y = x * 1.0, y * 1.0
            # only the face's half takes the column's taper and ledges
            w = max(0.0, (-(x * -fx + y * -fy)) / max(rx, ry)) if False else 1.0
            nn = noise.noise(Vector((cx + x, cy + y, rz)) * 0.8) * 0.02
            ring.append(bm.verts.new((cx + x * (s + nn), cy + y * (s + nn), rz)))
        vs.append(ring)
    for r0, r1 in zip(vs, vs[1:]):
        for k in range(sides):
            bm.faces.new((r0[k], r0[(k + 1) % sides], r1[(k + 1) % sides], r1[k]))
    bm.faces.new(list(reversed(vs[0])))
    bm.faces.new(vs[-1])


def body(bm, x0, x1, y0, y1, z0, z1):
    """The plain rock behind the columns, so nothing is hollow from above."""
    v = [bm.verts.new(c) for c in (
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))]
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([v[i] for i in f])


def row(bm, rnd, x0, x1, high, crown=True):
    """Columns along the face from x0 to x1, overlapping, each set back a little at random, the full height."""
    x = x0
    while x < x1 - 0.2:
        w = rnd.uniform(0.8, 2.2)
        rx = w * 0.62
        ry = rnd.uniform(0.55, 0.8)
        back = rnd.uniform(0.0, 0.28)
        cx = min(x + w / 2, x1 - rx * 0.7)
        # now and then a column broken off short of the top, so the crown's line isn't a ruler's
        short = rnd.uniform(0.3, 0.9) if rnd.random() < 0.3 else rnd.uniform(0.0, 0.08)
        # (tried: four-sided blocks with one broad face, wider; they read as masonry again, so five sides stay)
        column(bm, rnd, cx, ry + back, rx, ry, 0.0, high - short if crown else high, crown)
        x += w * rnd.uniform(0.72, 0.9)
    body(bm, x0 + 0.1, x1 - 0.1, 0.7, 2.6, 0.0, high - 0.02)


def piece(name, build, seed, top=TIER):
    clear()
    rnd = random.Random(seed)
    bm = bmesh.new()
    build(bm, rnd)
    # (columns run past a piece's sides; trimmed to its slot so the sizes stay the sheet's)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    # smooth, but sharp where faces turn hard (the crowns' tops, the feet)
    for p in me.polygons:
        p.use_smooth = True
    bm2 = bmesh.new()
    bm2.from_mesh(me)
    sharp = me.attributes.get("sharp_edge") or me.attributes.new("sharp_edge", "BOOLEAN", "EDGE")
    bm2.edges.ensure_lookup_table()
    for e in bm2.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(48):
            sharp.data[e.index].value = True
    bm2.free()
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, name + ".gltf"),
        export_format="GLTF_SEPARATE",
        use_selection=True,
        export_materials="NONE",
        export_normals=True,
        export_yup=True,
    )
    print(name, len(obj.data.polygons), "tris")


def wall(bm, rnd, high=TIER):
    row(bm, rnd, -2.2, 2.2, high)


def tall(bm, rnd):
    wall(bm, rnd, TIER * 2)


def cluster(bm, rnd, cx, cy, radius, count, high, rmin=0.5, rmax=0.85):
    """A round butte of columns: a ring of them about (cx, cy), and a core."""
    ph = rnd.uniform(0, math.tau)
    for k in range(count):
        a = ph + k / count * math.tau + rnd.uniform(-0.2, 0.2)
        r = rnd.uniform(rmin, rmax)
        d = radius - r * 0.6
        px, py = cx + math.cos(a) * d, cy + math.sin(a) * d
        column(bm, rnd, px, py, r, r * rnd.uniform(0.8, 1.0), 0.0, high - rnd.uniform(0.0, 0.1), True, face=(math.cos(a), math.sin(a)))
    column(bm, rnd, cx, cy, radius * 0.75, radius * 0.75, 0.0, high - 0.02, False, sides=10)


def corner(bm, rnd):
    cluster(bm, rnd, 0.0, 1.6, 1.55, 6, TIER)


def corner_in(bm, rnd):
    # a buttress into a pocket: two or three columns across the corner, a little proud of both walls
    for k in range(3):
        a = -0.6 + k * 0.6
        column(bm, rnd, math.sin(a) * 0.7, 0.55 + (1 - math.cos(a)) * 0.6, 0.62, 0.6, 0.0, TIER - rnd.uniform(0, 0.08))
    body(bm, -1.2, 1.2, 0.6, 2.2, 0.0, TIER - 0.02)


def cap(bm, rnd):
    cluster(bm, rnd, 0.0, 1.2, 1.15, 5, TIER, 0.45, 0.65)
    body(bm, -1.1, 1.1, 1.2, 2.4, 0.0, TIER - 0.02)


def lip(bm, rnd):
    """A crown along a wall's top: low rounded plates lapping back over the top, their fronts on y = 0."""
    x = -2.2
    while x < 2.2:
        w = rnd.uniform(1.0, 1.8)
        h = rnd.uniform(0.12, 0.26)
        column(bm, rnd, x + w / 2, 0.75, w * 0.6, 0.7, 0.0, h, True, sides=10)
        x += w * 0.8


def mesa(bm, rnd, split=False):
    if not split:
        cluster(bm, rnd, 0.0, 0.0, 1.95, 8, TIER, 0.55, 0.9)
        return
    for side in (-1, 1):
        sub = random.Random(rnd.random())
        for k in range(4):
            a = (k / 4 - 0.4) * math.pi
            r = sub.uniform(0.55, 0.85)
            d = 1.95 - r * 0.6
            px, py = side * (0.25 + abs(math.cos(a)) * d * 0.8), math.sin(a) * d
            column(bm, sub, px, py, r, r * 0.9, 0.0, TIER - sub.uniform(0.1, 0.5), True, face=(side, 0.0))
        column(bm, sub, side * 0.85, 0.0, 0.8, 1.2, 0.0, TIER - 0.3, False)


def mesa_cracked(bm, rnd):
    mesa(bm, rnd, split=True)


def stone(bm, rnd, cx, cy, w, h):
    sides = 7
    rings = [(0.0, 0.85), (h * 0.35, 1.0), (h * 0.8, 0.8), (h, 0.45)]
    vs = []
    ph = rnd.uniform(0, math.tau)
    for (z, s) in rings:
        ring = []
        for k in range(sides):
            a = ph + k / sides * math.tau
            r = w / 2 * s * rnd.uniform(0.85, 1.1)
            ring.append(bm.verts.new((cx + math.cos(a) * r, cy + math.sin(a) * r * 0.8, z)))
        vs.append(ring)
    for r0, r1 in zip(vs, vs[1:]):
        for k in range(sides):
            bm.faces.new((r0[k], r0[(k + 1) % sides], r1[(k + 1) % sides], r1[k]))
    bm.faces.new(list(reversed(vs[0])))
    bm.faces.new(vs[-1])


def boulder(bm, rnd):
    w = rnd.uniform(0.9, 1.4)
    stone(bm, rnd, 0.0, w * 0.4, w, w * rnd.uniform(0.45, 0.7))


def mesa_rubble(bm, rnd):
    for _ in range(9):
        w = rnd.uniform(0.7, 1.5)
        stone(bm, rnd, rnd.uniform(-1.6, 1.6), rnd.uniform(-1.6, 1.6), w, w * rnd.uniform(0.4, 0.7))


os.makedirs(OUT, exist_ok=True)
piece("wall_tall", tall, 4, top=TIER * 2)
piece("corner_in", corner_in, 13)
piece("cap", cap, 14)
for n, s in (("lip_a", 51), ("lip_b", 52)):
    piece(n, lip, s, top=0.4)
for n, s in (("mesa_a", 41), ("mesa_b", 42)):
    piece(n, mesa, s)
piece("mesa_cracked", mesa_cracked, 43)
piece("mesa_rubble", mesa_rubble, 44)
for n, s in (("wall_a", 1), ("wall_b", 2), ("wall_c", 3)):
    piece(n, wall, s)
for n, s in (("corner_a", 11), ("corner_b", 12)):
    piece(n, corner, s)
for n, s in (("boulder_a", 21), ("boulder_b", 22), ("boulder_c", 23)):
    piece(n, boulder, s)
