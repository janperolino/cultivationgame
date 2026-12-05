# R5.10.1, the canyon kit (plan.md; docs/mockups/r5-10-1-kit/pieces.md, the piece sheet): a stand-in rock kit
# modelled by script in Blender, the shapes a hand-made kit would have, sized to the kit's grid. Not the art: the
# pieces Jan sculpts or generates replace these one for one, keeping their names, sizes and pivots.
#
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/kit-blender.py
#
# Writes public/kit/canyon/<piece>.gltf (+ .bin), geometry only (the fight's look paints them). A wall's pivot is the
# middle of its front foot: it stands on z=0, its face is toward -Y (the camera's side; +z once in glTF), its body
# behind. The pieces (the sheet has every size and pivot):
#   wall_a..wall_c   one tier of cliff (4 m high), 4.4 m wide (a 4 m module and a little overlap), 2.6 m deep: two or
#                    three strata slabs, each jutting or worn back, the face split by vertical fractures
#   wall_tall        two tiers (8 m) in one piece, for a drop of two or more
#   corner_a, _b     a chunk for a convex (outer) corner, 3.2 m square, one tier high
#   corner_in        a buttress for a concave (inner) corner, its pivot on the corner
#   cap              the end of a stub one cell wide
#   ramp             a way up one tier: 4 m wide, 6 m long, its pivot the middle of its lip at its foot's height
#   mesa_a, _b       a breakable block, 4 m square and a tier high, its pivot the middle of its foot
#   mesa_cracked     the same block split by fractures
#   mesa_rubble      what is left of one: a low pile over its square
#   boulder_a..c     rubble for the walls' feet, about 1.2 m
# The chiselled look: each block is a box chipped by a handful of random planes (broad flat cuts off its corners and
# across its face, the way things.ts chisels the fight's boulders), then a breath of noise.
import math
import os
import random

import bmesh
import bpy
from mathutils import Vector, noise

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "kit", "canyon")
TIER = 4.0


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def cut(bm, co, no):
    """Chip the block: everything beyond the plane goes, and the hole is capped flat."""
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_outer=True, dist=0.0001)
    edges = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
    if edges:
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)


def block(out, rnd, x0, x1, y0, y1, z0, z1, chips):
    """A box from (x0, y0, z0) to (x1, y1, z1) (its face at y0), chipped, appended to the bmesh `out`."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    s = Vector((x1 - x0, y1 - y0, z1 - z0))
    for v in bm.verts:
        v.co = c + Vector((v.co.x * s.x, v.co.y * s.y, v.co.z * s.z))
    # corner chips: off the front's upper corners and edges, the lip worn round in broad planes
    for _ in range(chips):
        corner = Vector((rnd.choice((x0, x1)) if rnd.random() < 0.6 else rnd.uniform(x0, x1), y0, z1 if rnd.random() < 0.75 else z0))
        no = (corner - c).normalized()
        no = Vector((no.x + rnd.uniform(-0.4, 0.4), no.y - 0.6, no.z * 0.8 + rnd.uniform(-0.2, 0.3))).normalized()
        cut(bm, corner - no * rnd.uniform(0.15, 0.55), no)
    # face facets: near-vertical planes across the face, turned a little left, right, up or down
    for _ in range(chips):
        co = Vector((rnd.uniform(x0, x1), y0 + rnd.uniform(0.04, 0.3), rnd.uniform(z0, z1)))
        no = Vector((rnd.uniform(-0.55, 0.55), -1.0, rnd.uniform(-0.35, 0.45))).normalized()
        cut(bm, co, no)
    me = bpy.data.meshes.new("tmp")
    bm.to_mesh(me)
    bm.free()
    out.from_mesh(me)
    bpy.data.meshes.remove(me)


def piece(name, build, seed, amp=0.05, top=TIER):
    clear()
    rnd = random.Random(seed)
    bm = bmesh.new()
    build(bm, rnd)
    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    for v in bm.verts:
        # a breath of noise, kept off the foot and the top so pieces stack and meet the plateau
        keep = 0.0 if v.co.z < 0.02 or v.co.z > top - 0.02 else 1.0
        n = noise.noise_vector(v.co * 0.9 + off)
        v.co += Vector((n.x, n.y, n.z * 0.4)) * amp * keep
    bmesh.ops.triangulate(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, name + ".gltf"),
        export_format="GLTF_SEPARATE",
        use_selection=True,
        export_materials="NONE",
        export_normals=False,
        export_yup=True,
    )
    print(name, len(obj.data.polygons), "tris")


def wall(bm, rnd, high=TIER):
    """Strata slabs stacked to one tier, each jutting or set back, split by vertical fractures."""
    z = 0.0
    while z < high - 0.01:
        h = min(high - z, rnd.choice((1.0, 1.3, 1.6)))
        if high - (z + h) < 0.5:
            h = high - z
        jut = rnd.uniform(-0.35, 0.25)
        cuts = sorted(rnd.uniform(-1.5, 1.5) for _ in range(rnd.choice((1, 2, 2))))
        xs = [-2.2]
        for c in cuts + [2.2]:
            # a fracture too near the last one is dropped, so no block is a sliver and none is missing
            if c - xs[-1] >= 0.6 or c == 2.2:
                xs.append(c)
        for a, b in zip(xs, xs[1:]):
            j = jut + rnd.uniform(-0.15, 0.15)
            block(bm, rnd, a + 0.02, b - 0.02, -j, 2.6, z, z + h, 3)
        z += h


def corner(bm, rnd):
    z = 0.0
    while z < TIER - 0.01:
        h = min(TIER - z, rnd.choice((1.4, 2.0)))
        i = rnd.uniform(0, 0.3)
        block(bm, rnd, -1.6 + i, 1.6 - i, i, 3.2 - i, z, z + h, 4)
        z += h


def boulder(bm, rnd):
    w = rnd.uniform(0.9, 1.4)
    block(bm, rnd, -w / 2, w / 2, 0, w * rnd.uniform(0.6, 0.9), 0, w * rnd.uniform(0.45, 0.7), 4)


def tall(bm, rnd):
    """Two tiers of cliff in one piece: the strata run on unbroken."""
    wall(bm, rnd, TIER * 2)


def corner_in(bm, rnd):
    """A buttress set into a concave corner, where two walls meet: a chunk round the corner, a little proud of both."""
    z = 0.0
    while z < TIER - 0.01:
        h = min(TIER - z, rnd.choice((1.3, 2.0)))
        i = rnd.uniform(0, 0.25)
        block(bm, rnd, -1.3 + i, 1.3 - i, -0.35 + i, 2.2, z, z + h, 3)
        z += h


def cap(bm, rnd):
    """The end of a stub of rock one cell wide: a block worn round on its front."""
    z = 0.0
    while z < TIER - 0.01:
        h = min(TIER - z, rnd.choice((1.3, 1.6, 2.0)))
        i = rnd.uniform(0, 0.25)
        block(bm, rnd, -1.15 + i, 1.15 - i, i, 2.4, z, z + h, 5)
        z += h


def ramp(bm, rnd):
    """A way up one tier: a wedge from its foot (y = -6) to its lip (y = 0, 4 m up), cheeks of rock along its sides.
    Its top is walked on, so it is smooth; only the cheeks are chipped."""
    W, L = 2.0, 6.0
    wedge = bmesh.new()
    v = [wedge.verts.new(p) for p in (
        (-W, -L, 0), (W, -L, 0), (W, 0.6, 0), (-W, 0.6, 0),
        (-W, 0, TIER), (W, 0, TIER), (W, 0.6, TIER), (-W, 0.6, TIER),
    )]
    for f in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)):
        wedge.faces.new([v[i] for i in f])
    me = bpy.data.meshes.new("tmp")
    wedge.to_mesh(me)
    wedge.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    # the cheeks: chipped blocks along each side, their tops just under the slope, so the walk stays clear
    for side in (-1, 1):
        y = -L + 0.4
        while y < -0.3:
            run = rnd.uniform(1.4, 2.2)
            top = TIER * (1 + min(-0.3, y + run) / L) - rnd.uniform(0.05, 0.3)
            if top > 0.4:
                x0 = W - 0.35 if side > 0 else -W - 0.25
                block(bm, rnd, x0, x0 + 0.6, y, min(-0.2, y + run), 0, top, 2)
            y += run


def mesa(bm, rnd, split=False):
    """A breakable block of a mesa: 4 m square, a tier high, strata slabs chipped on every side. Split, its slabs are
    cut through by a fracture and pulled a little apart."""
    z = 0.0
    while z < TIER - 0.01:
        h = min(TIER - z, rnd.choice((1.2, 1.6, 2.0)))
        i = rnd.uniform(0.0, 0.3)
        parts = [(-2.0 + i, 2.0 - i)]
        if split:
            c = rnd.uniform(-0.6, 0.6)
            parts = [(-2.0 + i, c - 0.08), (c + 0.08, 2.0 - i)]
        for a, b in parts:
            lean = rnd.uniform(-0.12, 0.12) if split else 0.0
            sub = bmesh.new()
            block(sub, rnd, a, b, -2.0 + i, 2.0 - i, z, z + h, 3)
            # the back and sides chipped too: the block is seen from round about
            for _ in range(4):
                ang = rnd.uniform(0, math.tau)
                no = Vector((math.cos(ang), math.sin(ang), rnd.uniform(-0.2, 0.5))).normalized()
                cut(sub, Vector(((a + b) / 2, 0, z + h / 2)) + no * rnd.uniform(1.6, 2.1), no)
            for vv in sub.verts:
                vv.co.x += lean * (vv.co.z - z)
            me = bpy.data.meshes.new("tmp")
            sub.to_mesh(me)
            sub.free()
            bm.from_mesh(me)
            bpy.data.meshes.remove(me)
        z += h


def mesa_cracked(bm, rnd):
    mesa(bm, rnd, split=True)


def mesa_rubble(bm, rnd):
    """What is left of a block: a low pile of chipped stones over its square."""
    for _ in range(9):
        w = rnd.uniform(0.7, 1.5)
        x = rnd.uniform(-1.6, 1.6)
        y = rnd.uniform(-1.6, 1.6)
        h = w * rnd.uniform(0.4, 0.75)
        block(bm, rnd, x - w / 2, x + w / 2, y - w * 0.4, y + w * 0.4, 0, h, 3)


os.makedirs(OUT, exist_ok=True)
piece("wall_tall", tall, 4, top=TIER * 2)
piece("corner_in", corner_in, 13)
piece("cap", cap, 14)
piece("ramp", ramp, 31, amp=0.0)
for n, s in (("mesa_a", 41), ("mesa_b", 42)):
    piece(n, mesa, s)
piece("mesa_cracked", mesa_cracked, 43)
piece("mesa_rubble", mesa_rubble, 44, amp=0.03)
for n, s in (("wall_a", 1), ("wall_b", 2), ("wall_c", 3)):
    piece(n, wall, s)
for n, s in (("corner_a", 11), ("corner_b", 12)):
    piece(n, corner, s)
for n, s in (("boulder_a", 21), ("boulder_b", 22), ("boulder_c", 23)):
    piece(n, boulder, s, amp=0.03)
