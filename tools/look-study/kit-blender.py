# R5.10.1, the kit study (docs/mockups/r5-10-1-kit-study.md): a stand-in rock kit modelled by script in Blender, the
# shapes a hand-made kit would have, sized to the kit's grid. Not the art: the pieces Jan would sculpt or generate
# replace these one for one, keeping their names, sizes and pivots.
#
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python tools/look-study/kit-blender.py
#
# Writes tools/look-study/kit/<piece>.gltf (+ .bin), geometry only (the fight's look paints them). Each piece's pivot is
# the middle of its front foot: it stands on z=0, its face is toward -Y (the camera's side; +z once in glTF), its body
# behind. The pieces:
#   wall_a..wall_c   one tier of cliff (4 m high), 4.4 m wide (a 4 m module and a little overlap), 2.6 m deep: two or
#                    three strata slabs, each jutting or worn back, the face split by vertical fractures
#   corner_a, _b     a chunk for a convex corner, 3.2 m square, one tier high
#   boulder_a..c     rubble for the walls' feet, about 1.2 m
# The chiselled look: each block is a box chipped by a handful of random planes (broad flat cuts off its corners and
# across its face, the way things.ts chisels the fight's boulders), then a breath of noise.
import math
import os
import random

import bmesh
import bpy
from mathutils import Vector, noise

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "kit")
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


def piece(name, build, seed, amp=0.05):
    clear()
    rnd = random.Random(seed)
    bm = bmesh.new()
    build(bm, rnd)
    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    for v in bm.verts:
        # a breath of noise, kept off the foot and the top so pieces stack and meet the plateau
        keep = 0.0 if v.co.z < 0.02 or v.co.z > TIER - 0.02 else 1.0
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


def wall(bm, rnd):
    """Strata slabs stacked to one tier, each jutting or set back, split by vertical fractures."""
    z = 0.0
    while z < TIER - 0.01:
        h = min(TIER - z, rnd.choice((1.0, 1.3, 1.6)))
        if TIER - (z + h) < 0.5:
            h = TIER - z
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


os.makedirs(OUT, exist_ok=True)
for n, s in (("wall_a", 1), ("wall_b", 2), ("wall_c", 3)):
    piece(n, wall, s)
for n, s in (("corner_a", 11), ("corner_b", 12)):
    piece(n, corner, s)
for n, s in (("boulder_a", 21), ("boulder_b", 22), ("boulder_c", 23)):
    piece(n, boulder, s, amp=0.03)
