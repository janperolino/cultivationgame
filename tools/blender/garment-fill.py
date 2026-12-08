# Covers skin a tight garment leaves bare between its parts (the bodysuit coat's crotch, between the leggings and the
# bodice: Tripo's mannequin had none there to dress): her skin there copied `gap` out along its normals as a part of
# its own, `Fill`, grown `grow` rings of faces in under the cloth around it so there is no seam to see through. Tight
# on her, so garment-bind.py's `tight` gives it her skin's own weights; it takes the material of the cloth nearest it.
# On a fit file (after garment-shrinkfit.py, before garment-bind.py):
#   blender -b <fit.blend> -P tools/blender/garment-fill.py -- <out fit.blend> [key=value ...]
# Bare: a face of her skin with a corner that can be seen from outside (a ray from `behind` under it, in a cone round
# its normal, gets out past the cloth: skin poking a little through cloth isn't bare), inside the box round her crotch (`dx` either side of her middle, from
# `below` under her hips' joint to `above` over it). An island of bare skin is filled only if it is closed in by cloth
# (it touches no bare skin outside the box): skin meant to show stays.
# `islands=1` (off by default): each closed island a part of its own, in the material of the cloth nearest it (the
# tattered coat, #50, with the box over her chest too: its tears over her breast filled white, its crotch black).
import bpy, bmesh, sys, math
from mathutils import Vector
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]
O = dict(gap=0.003, grow=2, behind=0.012, dx=0.1, below=0.2, above=0.1, islands=0)
SKIP = []        # (`skip=<part>,...`: parts whose colour a patch never takes: another garment worn under this one,
for kv in argv[1:]:   # the long robe's trousers, #52, which block the rays but are not this garment's cloth)
    k, v = kv.split('=', 1)
    if k == 'skip': SKIP = v.split(','); continue
    if k == 'colour': O[k] = v; continue        # (`colour=<part>`: every patch in that part's colour)
    O[k] = float(v)
if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
parts = [o for o in bpy.data.objects if o.type == 'MESH' and o is not body and not o.name.endswith('_SIM')]
dg = bpy.context.evaluated_depsgraph_get()

# her skin as it stands (the fitting pose)
be = body.evaluated_get(dg); bme = be.to_mesh()
bm = bmesh.new(); bm.from_mesh(bme); be.to_mesh_clear()
bm.transform(body.matrix_world); bm.normal_update(); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()

# the cloth, for rays and for the patch's material
CV, CF, owner = [], [], []
for o in parts:
    oe = o.evaluated_get(dg); me = oe.to_mesh(); k = len(CV)
    CV += [o.matrix_world @ v.co for v in me.vertices]; CF += [[k + i for i in p.vertices] for p in me.polygons]
    mi = [0] * len(me.vertices)
    for p in me.polygons:
        for i in p.vertices: mi[i] = p.material_index
    owner += [(o, m) for m in mi]
    oe.to_mesh_clear()
SCENE = BVHTree.FromPolygons(CV, CF)
kd = KDTree(len(owner))
for i in range(len(owner)): kd.insert(CV[i], i)
kd.balance()
kdb = KDTree(len(owner))                 # (`islands`: the nearest cloth of a big part, not an ornament's)
for i in range(len(owner)):
    if len(owner[i][0].data.vertices) >= 400 and owner[i][0].name not in SKIP: kdb.insert(CV[i], i)
kdb.balance()
CONE = [Vector((math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)))
        for t in (0, 0.35, 0.7) for a in ([0] if t == 0 else [k * math.pi / 4 for k in range(8)])]
_seen = {}


def seen(v):
    if v.index not in _seen:
        n = v.normal; q = n.to_track_quat('Z', 'Y')
        _seen[v.index] = any(SCENE.ray_cast(v.co - n * O['behind'], q @ d, 1.0)[0] is None for d in CONE)
    return _seen[v.index]


hips = arm.matrix_world @ arm.pose.bones['J_Bip_C_Hips'].head
inbox = lambda p: abs(p.x - hips.x) < O['dx'] and hips.z - O['below'] < p.z < hips.z + O['above']
is_bare = lambda f: any(seen(v) for v in f.verts)
bare = {f for f in bm.faces if inbox(f.calc_center_median()) and is_bare(f)}
# islands of bare faces (sharing an edge); one that runs out of the box onto bare skin is skin meant to show
fill, done, closed = set(), set(), []
for f in bare:
    if f in done: continue
    isl, stack, open_ = set(), [f], False
    while stack:
        x = stack.pop()
        if x in isl: continue
        isl.add(x); done.add(x)
        for e in x.edges:
            for y in e.link_faces:
                if y in bare: stack.append(y)
                elif not inbox(y.calc_center_median()) and is_bare(y): open_ = True
    print(f'bare island: {len(isl)} faces, {"open (left bare)" if open_ else "closed in by cloth (filled)"}')
    if not open_: fill |= isl; closed.append(isl)
if not fill:
    print('nothing to fill'); bpy.ops.wm.save_as_mainfile(filepath=OUT); sys.exit()


def patch(fill):
    for _ in range(int(O['grow'])):
        fill |= {y for x in fill for v in x.verts for y in v.link_faces}
    # the patch: those faces, gap out along her normals; the material of the cloth nearest its middle
    b2 = bm.copy(); b2.faces.index_update(); b2.faces.ensure_lookup_table()
    keep = {f.index for f in fill}
    bmesh.ops.delete(b2, geom=[f for f in b2.faces if f.index not in keep], context='FACES')
    for v in b2.verts: v.co = v.co + v.normal * O['gap']
    c = sum((v.co for v in b2.verts), Vector()) / len(b2.verts)
    src, mi = owner[(kdb.find(c) if O['islands'] else kd.find(c))[1]]
    if 'colour' in O: src, mi = bpy.data.objects[O['colour']], 0
    me = bpy.data.meshes.new('Fill'); b2.to_mesh(me); b2.free()
    me.materials.append(src.data.materials[mi] if src.data.materials else None)
    ob = bpy.data.objects.new('Fill', me); bpy.context.collection.objects.link(ob)
    print(f'{ob.name}: {len(me.polygons)} faces of her skin {O["gap"] * 1000:.0f} mm out, material from {src.name}')


for isl in (closed if O['islands'] else [fill]): patch(set(isl))
bpy.ops.wm.save_as_mainfile(filepath=OUT); print('saved', OUT)
