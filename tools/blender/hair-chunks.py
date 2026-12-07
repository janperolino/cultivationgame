# Gives the big hanging chunks of a fitted hairpiece (hair-fit.py's `Hair`, rigid on the head) a bone or two each, so
# they can move a little (Jan: "for the long ones, we can add like one or two bones to big chunks"): the ponytail or
# the long back hair, and the long locks either side of the face. A chunk is the hair below a height on one side of
# the head; its chain runs down the middle of it, from where it leaves the head to its end. Its vertices blend from
# the head into the chain's first bone just below the root, and from bone to bone at the joint. Everything else stays
# on J_Bip_C_Head. Chains are J_Sec_Hair<n>_0<k>, under the head, as VRoid names its hair's.
#   blender -b <body-hair.blend> -P tools/blender/hair-chunks.py -- [bones a chunk, 2] [chunks, 1]
# Only the back chunk by default: the locks at the face don't show moving at the fight's size (Jan: "the bones for
# the two lockes in front dont even show so its irrelevant"); `1,2,3` gives them bones too.
import bpy, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
NB = int(argv[0]) if argv else 2
WHICH = {int(x) for x in (argv[1] if len(argv) > 1 else '1').split(',')}
BLEND = 0.06  # metres below a chunk's root over which it goes from the head to its own bone

arm, hair, body = bpy.data.objects['Armature'], bpy.data.objects['Hair'], bpy.data.objects['Body']
W = arm.matrix_world
head = W @ arm.data.bones['J_Bip_C_Head'].head_local
chin = head.z + 0.01  # about the jaw: below it, hair hangs free of the head
ws = [hair.matrix_world @ v.co for v in hair.data.vertices]

# A ponytail's chain starts at its tie, on top of the head (Jan: "The bones should start from the pony tail"), so a
# bend or a swing moves the whole tail from there: the tie is the hair's topmost knot, when it stands well over the
# head's top, and the tail is the hair behind the head and clear of the skin below it.
from mathutils.bvhtree import BVHTree
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
skin = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
g = body.vertex_groups['J_Bip_C_Head'].index
crown = max((body.matrix_world @ v.co).z for v in body.data.vertices if any(e.group == g and e.weight > 0.5 for e in v.groups))
marked0 = hair.data.attributes.get('hair_tail')
if marked0 and any(marked0.data[i].value for i in range(len(ws))):
    # (a tail of its own parts hangs from its top, a ponytail's tie or the back of the head)
    tws = [p for i, p in enumerate(ws) if marked0.data[i].value]
    top = max(p.z for p in tws)
    crown = top - 1  # (always "over the head")
else:
    top = max(p.z for p in ws)
tie = None
if top - crown > 0.04:
    knot = [p for i, p in enumerate(tws if marked0 and any(marked0.data[i].value for i in range(len(ws))) else ws) if p.z > top - 0.04]
    tie = sum(knot, Vector()) / len(knot)
    tie.z = top - 0.035
    # how much each vertex is the tail's, smoothly (a hard line tore the mesh, Tripo's hair being one piece): off
    # the scalp, behind the head, below the tie
    def ss(a, b, x):
        t = max(0.0, min(1.0, (x - a) / (b - a)))
        return t * t * (3 - 2 * t)
    marked = hair.data.attributes.get('hair_tail')
    if marked:  # the generator's own parts (hair-fit.py --tail): the tail is those, wholly, from its top down
        tail = [float(marked.data[i].value) for i in range(len(ws))]
        print(f'tail: {int(sum(tail))} vertices of its own parts')
    else:
        tail = [ss(0.008, 0.04, skin.find_nearest(p)[3] or 1) * ss(head.y - 0.03, head.y + 0.05, p.y) for p in ws]
    print(f'ponytail: tied at {tuple(round(x, 3) for x in tie)}')

# the chunks, by where their hair hangs: (number, which side, root height)
CHUNKS = [
    (1, lambda p: p.y > head.y + 0.03, chin + 0.04),                     # the ponytail / long back hair
    (2, lambda p: p.y <= head.y + 0.03 and p.x > 0.02, chin - 0.01),     # the long locks at the face, her left
    (3, lambda p: p.y <= head.y + 0.03 and p.x < -0.02, chin - 0.01),    # and her right
]


def centre(pts):
    return sum(pts, Vector()) / len(pts)


chains = []
for num, side, z0 in CHUNKS:
    if num not in WHICH:
        continue
    if num == 1 and tie is not None:
        z0 = tie.z
        idx = [i for i, p in enumerate(ws) if tail[i] > 0.01 and (marked or p.z < z0)]
    else:
        idx = [i for i, p in enumerate(ws) if side(p) and p.z < z0]
    if len(idx) < 30:
        print(f'chunk {num}: none hanging, skipped')
        continue
    zmin = min(ws[i].z for i in idx)
    if z0 - zmin < 0.08:
        print(f'chunk {num}: too short to move, left on the head')
        continue
    # the chain's joints: the middle of the chunk at even heights from the root to the end
    joints = []
    for k in range(NB + 1):
        z = z0 - (z0 - zmin) * (k / NB) * 0.97
        band = [ws[i] for i in idx if abs(ws[i].z - z) < 0.03] or [ws[i] for i in idx]
        p = centre(band)
        joints.append(Vector((p.x, p.y, z)))
    if num == 1 and tie is not None:
        joints[0] = tie.copy()
    chains.append((num, idx, joints))

# bones
for o in bpy.context.view_layer.objects:
    o.select_set(o == arm)
bpy.context.view_layer.objects.active = arm
win = bpy.context.window_manager.windows[0] if bpy.context.window_manager.windows else None


def mode(m):
    with bpy.context.temp_override(window=win, object=arm, active_object=arm):
        bpy.ops.object.mode_set(mode=m)


mode('EDIT')
eb = arm.data.edit_bones
for b in [b for b in eb if b.name.startswith('J_Sec_Hair')]:
    eb.remove(b)
inv = W.inverted()
for num, idx, joints in chains:
    parent = eb['J_Bip_C_Head']
    for k in range(NB):
        b = eb.new(f'J_Sec_Hair{num}_{k + 1:02d}')
        b.head, b.tail = inv @ joints[k], inv @ joints[k + 1]
        b.parent, b.use_connect = parent, k > 0
        parent = b
mode('OBJECT')

# weights
hair.vertex_groups.clear()
vg = {'J_Bip_C_Head': hair.vertex_groups.new(name='J_Bip_C_Head')}
weights = {i: {'J_Bip_C_Head': 1.0} for i in range(len(ws))}
for num, idx, joints in chains:
    names = [f'J_Sec_Hair{num}_{k + 1:02d}' for k in range(NB)]
    for n in names:
        vg[n] = hair.vertex_groups.new(name=n)
    zs = [j.z for j in joints]
    for i in idx:
        z = ws[i].z
        pos = next((k + (zs[k] - z) / (zs[k] - zs[k + 1]) for k in range(NB) if z >= zs[k + 1]), NB - 1e-6)
        k = min(NB - 1, int(pos))
        fr = pos - k
        w = {}
        if k == 0:  # from the head into the first bone
            t = 1.0 if (num == 1 and tie is not None and marked) else max(0.0, min(1.0, (zs[0] - z) / BLEND))
            w['J_Bip_C_Head'] = 1 - t
            w[names[0]] = t
        else:
            wp = 0.5 * (1 - fr / 0.35) if fr < 0.35 else 0.0
            w[names[k - 1]] = wp
            w[names[k]] = 1 - wp
        if k < NB - 1 and fr > 0.65:
            wn = 0.5 * (fr - 0.65) / 0.35
            for n_ in w:
                w[n_] *= 1 - wn
            w[names[k + 1]] = w.get(names[k + 1], 0) + wn
        if num == 1 and tie is not None:  # only the tail's share of it moves with the tail
            w = {n_: x * tail[i] for n_, x in w.items()}
            w['J_Bip_C_Head'] = w.get('J_Bip_C_Head', 0) + 1 - tail[i]
        weights[i] = w
for i, w in weights.items():
    for n, x in w.items():
        if x > 1e-4:
            vg[n].add([i], x, 'REPLACE')
# hair-check.py's regions: the head's hair and each chunk
regions = ['head'] + [f'chunk{num}' for num, _, _ in chains]
at = hair.data.attributes.get('hair_region') or hair.data.attributes.new('hair_region', 'INT', 'POINT')
for i in range(len(ws)):
    at.data[i].value = 0
for c, (num, idx, joints) in enumerate(chains):
    for i in idx:
        at.data[i].value = c + 1
hair['hair_regions'] = regions
bpy.ops.wm.save_mainfile()
print('chunks:', ', '.join(f'J_Sec_Hair{num} ({len(idx)} vertices, {joints[0].z:.2f} to {joints[-1].z:.2f} m)'
                           for num, idx, joints in chains), f'{NB} bones each')
