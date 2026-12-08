# Carries a hand edit made on a rigged garment (vertices moved on the joined mesh, e.g. black-gold-robe.blend) back onto
# the separate parts of the file the rig is made from (black-gold-robe-textured.blend), so the rig can be run again.
# Only moved vertices carry: the joined mesh must have the same vertices as before the edit.
#   blender -b <parts.blend> -P tools/blender/garment-carry-edit.py -- <rigged before.blend> <rigged edited.blend> <Name> <out.blend>
#   blender -b art/source/3d/garments/black-gold-robe/black-gold-robe-textured.blend -P tools/blender/garment-carry-edit.py -- \
#     .../work/backups/black-gold-robe-rigged-2026-12-06.blend .../work/backups/black-gold-robe-jan-cleanup-rigged.blend \
#     BlackGoldRobe art/source/3d/garments/black-gold-robe/black-gold-robe-textured.blend
# The rig joins the parts in order, so each part is one block of the joined mesh's vertices: found where the "before"
# file's block matches the part exactly. The joined objects are read in and removed again, with everything they brought
# (materials, meshes): left in, they would rename the rig's materials <Name>_<Part>_CLOTH.001.
import bpy, sys
import numpy as np
from mathutils import Vector

before_p, after_p, NAME, out = sys.argv[sys.argv.index('--') + 1:]


def joined(p):
    with bpy.data.libraries.load(p) as (_, dst):
        dst.objects = [NAME]
    o = dst.objects[0]
    co = np.array([(o.matrix_world @ v.co)[:] for v in o.data.vertices])
    bpy.data.objects.remove(o)
    return co


OLD, NEW = joined(before_p), joined(after_p)
assert OLD.shape == NEW.shape, f'the edit changed the vertex count ({len(OLD)} -> {len(NEW)}): rig the edited mesh anew'
bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
used = np.zeros(len(OLD), bool)
body = bpy.data.objects.get('Body')
for o in bpy.data.objects:
    if o.type != 'MESH' or o is body:
        continue
    P = np.array([(o.matrix_world @ v.co)[:] for v in o.data.vertices]); n = len(P)
    cand = np.nonzero(np.all(np.abs(OLD - P[0]) < 1e-5, axis=1))[0]
    hit = [c for c in cand if c + n <= len(OLD) and not used[c] and np.abs(OLD[c:c + n] - P).max() < 1e-5]
    assert len(hit) == 1, f'{o.name}: {len(hit)} matching blocks'
    c = hit[0]; used[c:c + n] = True
    mi = o.matrix_world.inverted()
    moved = np.linalg.norm(NEW[c:c + n] - P, axis=1)
    for v, q in zip(o.data.vertices, NEW[c:c + n]):
        v.co = mi @ Vector(q)
    o.data.update()
    print(f'{o.name}: {int((moved > 1e-5).sum())} of {n} vertices moved, at most {moved.max() * 100:.1f} cm')
assert used.all(), f'{(~used).sum()} vertices of the joined mesh belong to no part'
bpy.ops.wm.save_as_mainfile(filepath=out)
print('saved', out)
