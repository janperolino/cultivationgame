# Fits a generated hairpiece (Tripo's: a glb of one mesh, or an fbx of its parts, at its own scale, facing -Y as the
# bodies do) to a base body's head: brought down to a game's size (Decimate), then scaled and moved so the inside of
# its cap sits just off the scalp all round, found by a small search: rays from inside the head out through the
# scalp, each measuring the gap from the skin to the hair's first surface; the best fit has no ray inside the skin and
# the gaps small and even. `--fit s,x,y,z[,across]` skips the search and uses a fit found before (and widened across,
# as Jan widened hair1 by hand: `--fit 0.678,-0.01,0.042,1.02,1.33`), for another generation in the same space.
# The mesh becomes `Hair`, weighted wholly to J_Bip_C_Head on the body's skeleton (rigid), its material `<name>_HAIR`.
# With Tripo's parts, `--tail 0,2,3` names the parts (tripo_part_<n>) that are a ponytail: their vertices are marked
# (the `hair_tail` attribute) for hair-chunks.py to hang on a chain of their own.
#   blender -b <body.blend> -P tools/blender/hair-fit.py -- <hair.glb|fbx> <name> <out.blend> [triangles, 12000]
#       [--fit s,x,y,z[,across]] [--tail n,n,...] [--drop n,n,...]
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
flags = {}
while len(argv) > 1 and argv[-2].startswith('--'):
    flags[argv[-2][2:]] = argv[-1]
    argv = argv[:-2]
src, name, out = argv[0], argv[1], argv[2]
tris = int(argv[3]) if len(argv) > 3 else 12000
FIT = [float(x) for x in flags['fit'].split(',')] if 'fit' in flags else None
TAIL = {int(x) for x in flags['tail'].split(',')} if 'tail' in flags else set()
DROP = {int(x) for x in flags['drop'].split(',')} if 'drop' in flags else set()  # parts that aren't hair (a face plate)
GAP = 0.004  # the hair's inner surface this far off the skin

arm, body = bpy.data.objects['Armature'], bpy.data.objects['Body']
old = bpy.data.objects.get('Hair')
if old:
    bpy.data.objects.remove(old, do_unlink=True)
before = set(bpy.data.objects)
if src.lower().endswith('.fbx'):
    bpy.ops.import_scene.fbx(filepath=src)
else:
    bpy.ops.import_scene.gltf(filepath=src)
new = [o for o in bpy.data.objects if o not in before]
parts = [o for o in new if o.type == 'MESH']
n0 = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in parts)
ratio = min(1.0, tris / n0)
dg = bpy.context.evaluated_depsgraph_get()
bm = bmesh.new()
tail_of = []
def part_number(o):
    try:
        return int(o.name.split('_')[-1].split('.')[0])
    except ValueError:
        return -1


parts = [o for o in parts if part_number(o) not in DROP]
for o in parts:
    # --- a game's size, each part on its own (so a part's edge stays where it was)
    dec = o.modifiers.new('Decimate', 'DECIMATE')
    dec.ratio = ratio
    dg = bpy.context.evaluated_depsgraph_get()
    m = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    m.transform(o.matrix_world)
    num = part_number(o)
    k0 = len(bm.verts)
    bm.from_mesh(m)
    tail_of += [num in TAIL] * (len(bm.verts) - k0)
    bpy.data.meshes.remove(m)
for o in new:
    bpy.data.objects.remove(o, do_unlink=True)
me = bpy.data.meshes.new('Hair')
bm.to_mesh(me)
bm.free()
hair = bpy.data.objects.new('Hair', me)
bpy.context.scene.collection.objects.link(hair)
print(f'{name}: {len(parts)} part(s), {n0} triangles brought to {sum(len(p.vertices) - 2 for p in me.polygons)}'
      + (f', {sum(tail_of)} vertices of the tail' if TAIL else ''))

# --- the head
g = body.vertex_groups['J_Bip_C_Head'].index
hp = [body.matrix_world @ v.co for v in body.data.vertices if any(e.group == g and e.weight > 0.5 for e in v.groups)]
lo = Vector([min(p[i] for p in hp) for i in range(3)])
hi = Vector([max(p[i] for p in hp) for i in range(3)])
c = Vector(((lo.x + hi.x) / 2, lo.y + (hi.y - lo.y) * 0.55, hi.z - (hi.x - lo.x) * 0.58))
dgb = bpy.context.evaluated_depsgraph_get()
skin = BVHTree.FromObject(body, dgb)
dirs = []
for el in range(20, 90, 10):
    for az in range(0, 360, 15):
        a, e = math.radians(az), math.radians(el)
        d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        # the scalp: not the face (the front, low)
        if abs(((az + 180) % 360) - 180) < 50 and el < 45:
            continue
        hit = skin.ray_cast(c + d * 0.4, -d, 0.5)[0]
        if hit is not None:
            dirs.append((d, (hit - c).length))
dirs.append((Vector((0, 0, 1)), (skin.ray_cast(c + Vector((0, 0, 0.4)), Vector((0, 0, -1)), 0.5)[0] - c).length))

# --- the hair's cap, as it came: its top, its middle across, for a first guess
vs = [v.co.copy() for v in me.vertices]
hb = BVHTree.FromPolygons(vs, [p.vertices[:] for p in me.polygons])
top = max(v.z for v in vs)
cap = [v for v in vs if v.z > top - 0.25 * (top - min(v.z for v in vs))]
cx = (min(v.x for v in cap) + max(v.x for v in cap)) / 2
width = max(v.x for v in cap) - min(v.x for v in cap)


def score(s, t):
    """Rays out from the head's centre: the gap from the skin to the hair's first surface, the hair scaled by s and
    moved by t. Inside the skin costs much, a gap costs as it grows, no hair at all a little."""
    cost, inside = 0.0, 0
    for d, r in dirs:
        o = (c - t) / s  # into the hair's own space
        hit = hb.ray_cast(o, d, 1.0)
        if hit[0] is None:
            cost += 0.02 ** 2
            continue
        gap = hit[3] * s - r
        if gap < 0.001:
            inside += 1
            cost += 400 * (0.001 - gap) ** 2 + 1e-4
        else:
            cost += (gap - GAP) ** 2
    return cost / len(dirs), inside


if FIT is None:
    # first guess: the cap a head's width and a fifth across, its top on the head's top
    s0 = (hi.x - lo.x) * 1.2 / width
    best = None
    for s in [s0 * f for f in (0.8, 0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15, 1.2, 1.3)]:
        for dz in [k * 0.01 for k in range(-6, 7)]:
            for dy in [k * 0.01 for k in range(-4, 5)]:
                t = Vector((c.x - cx * s, dy, hi.z + 0.01 + dz - top * s))
                sc, ins = score(s, t)
                if best is None or sc < best[0]:
                    best = (sc, s, t.copy(), ins)
    # refine
    sc, s, t, ins = best
    for step in (0.004, 0.002, 0.001):
        improved = True
        while improved:
            improved = False
            for ds, dv in ((s * 0.01, Vector()), (-s * 0.01, Vector()), (0, Vector((0, step, 0))), (0, Vector((0, -step, 0))),
                           (0, Vector((0, 0, step))), (0, Vector((0, 0, -step)))):
                c2, i2 = score(s + ds, t + dv)
                if c2 < sc:
                    sc, s, t, ins, improved = c2, s + ds, t + dv, i2, True
    print(f'fit: scale {s:.3f}, moved {tuple(round(x, 3) for x in t)}, cost {sc:.2e}, {ins} of {len(dirs)} rays inside the skin')
    across = 1.0
else:
    s, t, across = FIT[0], Vector(FIT[1:4]), (FIT[4] if len(FIT) > 4 else 1.0)
    print(f'fit: scale {s:.3f}, moved {tuple(round(x, 3) for x in t)}, widened {across:g} (as given)')
me.transform(Matrix.Diagonal((across, 1, 1, 1)) @ Matrix.Translation(t) @ Matrix.Scale(s, 4))
me.update()

# --- out of the skin: every hair vertex inside the head, or nearer it than GAP, pushed out along the skin's normal;
# the push spread to its neighbours so the strands bend instead of kinking
bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
need = {}
for v in bm.verts:
    if v.co.z < c.z - 0.13 or (v.index < len(tail_of) and tail_of[v.index]):
        continue  # (below the head, or a ponytail of its own, which hangs clear by its bend)
    loc, n, i, d = skin.find_nearest(v.co, 0.05)
    if loc is None:
        continue
    sd = (v.co - loc).dot(n)
    if sd < GAP:
        need[v.index] = n * (GAP - sd)
disp = {i: d.copy() for i, d in need.items()}
for _ in range(8):
    nxt = {}
    for i, d in disp.items():
        for e in bm.verts[i].link_edges:
            j = e.other_vert(bm.verts[i]).index
            nxt.setdefault(j, []).append(d)
    disp = {j: sum(ds, Vector()) / max(len(ds), 2) for j, ds in nxt.items()}
    for i, d in need.items():
        if i not in disp or disp[i].length < d.length:
            disp[i] = d
for i, d in disp.items():
    bm.verts[i].co += d
bm.to_mesh(me)
bm.free()
print(f'pushed out of the skin: {len(need)} vertices, {len(disp)} moved')

# --- a scalp under the hair: the head's skin above the hairline, 2 mm off it, as dark as the hair, so a gap between
# the generator's locks shows hair and not a bald head
def hairline(az):
    a = abs(((az + 180) % 360) - 180)
    keys = [(0, 30), (35, 26), (60, 12), (85, 14), (105, 4), (125, -18), (150, -32), (180, -38)]
    for (a0, e0), (a1, e1) in zip(keys, keys[1:]):
        if a <= a1:
            t = (a - a0) / (a1 - a0)
            return e0 + (e1 - e0) * t * t * (3 - 2 * t)
    return keys[-1][1]


bb = bmesh.new()
bb.from_object(body, bpy.context.evaluated_depsgraph_get())
bb.transform(body.matrix_world)
bb.normal_update()
dl = bb.verts.layers.deform.active
keep = []
for f in bb.faces:
    m_ = f.calc_center_median()
    if not all(dl and v[dl].get(g, 0) > 0.5 for v in f.verts):
        continue
    d = (m_ - c).normalized()
    az = math.degrees(math.atan2(d.x, -d.y))
    el = math.degrees(math.asin(max(-1, min(1, d.z))))
    if el > hairline(az):
        keep.append(f)
cap = bmesh.new()
vmap = {}
for f in keep:
    for v in f.verts:
        if v.index not in vmap:
            vmap[v.index] = cap.verts.new(v.co + v.normal * 0.002)
    cap.faces.new([vmap[v.index] for v in f.verts])
hm = bmesh.new()
hm.from_mesh(me)
nv = len(hm.verts)
cm = bpy.data.meshes.new('cap')
cap.to_mesh(cm)
hm.from_mesh(cm)
hm.to_mesh(me)
hm.free(); cap.free(); bb.free()
bpy.data.meshes.remove(cm)
print(f'scalp: {len(keep)} faces of the head, under the hair')

# --- rigid on the head
me.shade_smooth() if hasattr(me, 'shade_smooth') else None
mat = bpy.data.materials.new(f'{name}_HAIR')
mat.use_nodes = True
bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
bsdf.inputs['Base Color'].default_value = (0.045, 0.035, 0.032, 1)
bsdf.inputs['Roughness'].default_value = 0.6
mat.diffuse_color = (0.045, 0.035, 0.032, 1)
me.materials.clear()
me.materials.append(mat)
hair.parent = arm
hair.vertex_groups.clear()
hair.vertex_groups.new(name='J_Bip_C_Head').add(list(range(len(me.vertices))), 1.0, 'REPLACE')
hair.modifiers.new('Armature', 'ARMATURE').object = arm
hair['hair_style'] = name
if TAIL:
    at = me.attributes.new('hair_tail', 'INT', 'POINT')
    for i, x in enumerate(tail_of):
        at.data[i].value = int(x)  # (the scalp layer, added after, is not the tail)
bpy.ops.wm.save_as_mainfile(filepath=out)
print('saved', out)
