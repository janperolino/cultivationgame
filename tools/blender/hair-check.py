# Checks a hairstyle (hair-build.py's) doesn't poke through its body while a clip plays (base-clip.py's file): every
# frame, every hair vertex is tested against the posed body, inside it (behind the nearest skin) or closer to it than
# a clearance. Prints each frame and the worst by region
# (HAIR_CHECK_WHERE=1 says where the vertices inside are).
#   blender -b <body-hair-clip.blend> -P tools/blender/hair-check.py -- [clearance mm, 2]
# The hairline's own edge meets the skin by design, so the scalp's vertices closer than the clearance are expected;
# a loose lock's root ring is sunk into the scalp under the shell, and not counted.
import bpy, sys, os
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
clear = float(argv[0]) / 1000 if argv else 0.002

sc = bpy.context.scene
body, hair = bpy.data.objects['Body'], bpy.data.objects['Hair']
regions = list(hair['hair_regions'])
reg = hair.data.attributes['hair_region']
rv = [regions[reg.data[i].value] for i in range(len(hair.data.vertices))]
worst = {}
RAYS = [Vector(d).normalized() for d in ((0.13, 0.29, 1), (0.31, -0.11, -1), (1, 0.21, 0.07), (-0.17, 1, 0.23), (-1, -0.3, 0.1))]


def enclosed(bvh, p):
    """Inside the body by ray parity, most of five rays (the generator's mesh has a few faces turned the wrong way,
    so the nearest face's normal alone is not trusted)."""
    votes = 0
    for d in RAYS:
        o, k = p.copy(), 0
        while True:
            hit = bvh.ray_cast(o, d, 3.0)
            if hit[0] is None:
                break
            k += 1
            o = hit[0] + d * 1e-5
        votes += k % 2
    return votes >= 3
for f in range(sc.frame_start, sc.frame_end + 1):
    sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    be = body.evaluated_get(dg)
    bm = be.to_mesh()
    bvh = BVHTree.FromPolygons([be.matrix_world @ v.co for v in bm.vertices], [p.vertices[:] for p in bm.polygons])
    be.to_mesh_clear()
    he = hair.evaluated_get(dg)
    hm = he.to_mesh()
    count, where = {}, {}
    for i, v in enumerate(hm.vertices):
        p = he.matrix_world @ v.co
        loc, n, idx, d = bvh.find_nearest(p, 0.05)
        if loc is None:
            continue
        inside = (p - loc).dot(n) < 0 and enclosed(bvh, p)
        if rv[i].endswith('-root'):  # sunk into the scalp under the shell, by design
            continue
        if inside or d < clear:
            k = rv[i] + (' inside' if inside else ' close')
            count[k] = count.get(k, 0) + 1
            if inside and os.environ.get('HAIR_CHECK_WHERE'):
                where.setdefault(k, []).append((round(p.x, 2), round(p.z, 2), round(d * 1000, 1)))
    he.to_mesh_clear()
    for k, c in count.items():
        if c > worst.get(k, (0, 0))[0]:
            worst[k] = (c, f)
    for k, w in where.items():
        zs = sorted(x[1] for x in w)
        print(f'  {k}: z {zs[0]}..{zs[-1]}, deepest {max(x[2] for x in w)} mm, e.g. {w[:4]}')
    print(f'frame {f}: ' + (', '.join(f'{k} {c}' for k, c in sorted(count.items())) or 'clear'))
print('worst:', {k: f'{c} vertices at frame {f}' for k, (c, f) in worst.items()} or 'none: clear on every frame')
