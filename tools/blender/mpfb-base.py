# R5.8, the figure's bases from MPFB (Jan: "our figure ... is too blocky and anime like compared to the clothing
# blueprints"; then "better manhua unrealistic" proportions, from his concept sheet). Builds one base body, male or
# female, from tools/blender/bases.json in MPFB (MakeHuman for Blender, its bodies CC0) and exports it as a glb
# that tools/fig3d-vrm.py makes a VRM 0 like VRoid's, so the game's clips, wardrobe and builds carry over:
#   - the body is MPFB's base mesh with the recipe's macros and targets, its helpers (eyebrows, the tongue) cut;
#   - its rig is MPFB's game_engine rig, the bones renamed to VRoid's (J_Bip_C_Hips ...), at rest in a T-pose (VRM
#     asks it: the clips' turns are taken from a T-pose) with the body's skin weights;
#   - each build (muscle, weight; and bust, hips for the female) is a shape key: the body with the build's values
#     changed, less the body, in the T-pose, so the game mixes MakeHuman's own anatomy, not a push along the normal;
#   - underclothes are painted into the skin's picture (shorts; a bodice on the female), as the mannequin on Jan's
#     garment sheets wears, so a figure is never bare under what it wears;
#   - the back hair of the VRoid base given (optional) is carried over onto the new head (material HairBack_00_HAIR,
#     which the wardrobe takes off when hair is worn).
# Needs MPFB installed in Blender (Edit > Preferences > Get Extensions, "MPFB"; installed 2026-12-05, 2.0.18).
# Headless (not --factory-startup, which leaves extensions off):
#   blender -b -P tools/blender/mpfb-base.py -- male art/source/3d/mpfb/male.glb art/source/3d/vroid/male.vrm
# or live through the Blender MCP: ARGS = [...]; exec(open(...).read()). Then:
#   python tools/fig3d-vrm.py art/source/3d/mpfb/male.glb art/source/3d/vroid/male.vrm art/source/3d/mpfb/male.vrm
#   python tools/fig3d-slim.py art/source/3d/mpfb/male.vrm public/fig3d/male.vrm
import bpy, bmesh, json, math, os, sys, importlib, addon_utils
import numpy as np
from mathutils import Matrix, Vector

if '--' in sys.argv:
    ARGS = sys.argv[sys.argv.index('--') + 1:]
kind, out = ARGS[0], ARGS[1]
hair_src = ARGS[2] if len(ARGS) > 2 else None
here = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else ARGS[3]
recipe = json.load(open(os.path.join(here, 'bases.json')))[kind]

MP = 'bl_ext.user_default.mpfb'
if not addon_utils.check(MP)[1]:
    addon_utils.enable(MP, default_set=True)
HS = importlib.import_module(MP + '.services.humanservice').HumanService
TS = importlib.import_module(MP + '.services.targetservice').TargetService
LS = importlib.import_module(MP + '.services.locationservice').LocationService
HOP = importlib.import_module(MP + '.entities.objectproperties').HumanObjectProperties
TDIR = LS.get_mpfb_data('targets')

# MPFB's game_engine bones -> VRoid's (VRoid's L is the figure's own left, as MPFB's _l)
SIDE = {'clavicle': 'Shoulder', 'upperarm': 'UpperArm', 'lowerarm': 'LowerArm', 'hand': 'Hand', 'thigh': 'UpperLeg',
        'calf': 'LowerLeg', 'foot': 'Foot', 'ball': 'ToeBase'}
FINGER = {'thumb': 'Thumb', 'index': 'Index', 'middle': 'Middle', 'ring': 'Ring', 'pinky': 'Little'}
MID = {'pelvis': 'Hips', 'spine_01': 'Spine', 'spine_02': 'Chest', 'spine_03': 'UpperChest', 'neck_01': 'Neck',
       'head': 'Head'}


def vroid(name):
    if name == 'Root':
        return 'Root'
    if name in MID:
        return 'J_Bip_C_' + MID[name]
    base, side = name.rsplit('_', 1)
    s = {'l': 'L', 'r': 'R'}[side]
    if base in SIDE:
        return f'J_Bip_{s}_{SIDE[base]}'
    f, n = base.rsplit('_', 1)
    return f'J_Bip_{s}_{FINGER[f]}{int(n)}'


def tpath(name):
    for d in os.listdir(TDIR):
        p = os.path.join(TDIR, d, name + '.target.gz')
        if os.path.exists(p):
            return p
    raise KeyError(name)


def each(targets):
    for k, v in targets.items():
        for n in ([k.replace('*', s) for s in 'lr'] if '*' in k else [k]):
            yield n, v


def set_state(bm, macro, targets):
    for k, v in macro.items():
        if k != 'race':
            HOP.set_value(k, v, entity_reference=bm)
    if macro:
        TS.reapply_macro_details(bm)
    keys = bm.data.shape_keys.key_blocks
    for n, v in each(targets):
        if n in keys:
            keys[n].value = v
        else:
            TS.load_target(bm, tpath(n), weight=v)


if bpy.context.window:  # (live: a scene of its own, beside the open file's)
    scene = bpy.data.scenes.new(f'mpfb-base-{kind}')
    bpy.context.window.scene = scene
else:
    scene = bpy.context.scene
for o in list(scene.objects):
    bpy.data.objects.remove(o)

macro = dict(TS.get_default_macro_info_dict())
macro.update(recipe['macro'])
bm = HS.create_human(macro_detail_dict=macro, feet_on_ground=True, scale=0.1)
for n, v in each(recipe['targets']):
    TS.load_target(bm, tpath(n), weight=v)
rig = HS.add_builtin_rig(bm, 'game_engine', import_weights=True)
rig = rig or bm.parent
mask = next(m for m in bm.modifiers if m.type == 'MASK')
mask.show_viewport = False
vl = bpy.context.view_layer

# the T-pose: the arm's bones (upper, lower, hand) laid straight out along x, each from where its parent leaves it
vl.update()
for side, sx in (('l', 1.0), ('r', -1.0)):
    for b in ('upperarm', 'lowerarm', 'hand'):
        pb = rig.pose.bones[f'{b}_{side}']
        h = Vector(pb.head)
        d = (Vector(pb.tail) - h).normalized()
        R = d.rotation_difference(Vector((sx, 0, 0))).to_matrix().to_4x4()
        pb.matrix = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ pb.matrix
        vl.update()


def posed():
    vl.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bm.evaluated_get(dg).data
    a = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


base = posed()
deltas = {}
for name, b in recipe['builds'].items():
    m2 = {k: v for k, v in b.get('macro', {}).items()}
    t2 = b.get('targets', {})
    set_state(bm, m2, t2)
    deltas[name] = posed() - base
    set_state(bm, {k: recipe['macro'][k] for k in m2}, {n: recipe['targets'].get(n, 0.0) for n in t2})
    print(f'{kind} build {name}: most {np.abs(deltas[name]).max():.3f} m')
print(f'{kind} back to the body: {np.abs(posed() - base).max():.5f} m off')

# the body as it stands in the T-pose, a mesh of its own with the builds as shape keys
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(bm.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
me.name = 'Body'
body = bpy.data.objects.new('Body', me)
scene.collection.objects.link(body)
for g in bm.vertex_groups:
    body.vertex_groups.new(name=g.name)
body.shape_key_add(name='Basis')
for name, d in deltas.items():
    k = body.shape_key_add(name=name, from_mix=False)
    k.data.foreach_set('co', (base + d).reshape(-1))
keep = mask.vertex_group
inv = mask.invert_vertex_group
me.transform(bm.matrix_world, shape_keys=True)
bpy.data.objects.remove(bm)

# the rig rests where it stands, renamed; the body bound to it
vl.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.armature_apply(selected=False)
bpy.ops.object.mode_set(mode='OBJECT')
for b in rig.data.bones:
    b.name = vroid(b.name)
for g in body.vertex_groups:
    if g.name in rig.data.bones:
        continue
    try:
        g.name = vroid(g.name)
    except (KeyError, ValueError):
        pass
rig.name = rig.data.name = 'Armature'

# the helpers cut (the shape keys follow), and the groups that are not bones
bmx = bmesh.new()
bmx.from_mesh(me)
dl = bmx.verts.layers.deform.active
gi = body.vertex_groups[keep].index
cut = [v for v in bmx.verts if (gi in v[dl] and v[dl][gi] > 0.5) == inv]
bmesh.ops.delete(bmx, geom=cut, context='VERTS')
bmx.to_mesh(me)
bmx.free()
# (the nipples' top, for the bodice: before the groups that are not bones go)
ng = body.vertex_groups.get('nipple')
bust = max((v.co.z for v in me.vertices if ng and any(x.group == ng.index for x in v.groups)), default=None)
for g in list(body.vertex_groups):
    if g.name not in rig.data.bones:
        body.vertex_groups.remove(g)
# (feet on the ground: MPFB grounds the body with its helpers and before the recipe's longer legs)
foot = min(v.co.z for v in me.vertices)
me.transform(Matrix.Translation((0, 0, -foot)), shape_keys=True)
rig.location.z -= foot
vl.update()
if bust is not None:
    bust -= foot

# underclothes, painted into the skin's picture: each band (bottom, top and half-width in metres, by the bones) is
# a field over the vertices, how far inside the band each is, laid on the picture through the UVs a triangle at a time;
# where it is above 0 is cloth, so the edges run straight through the triangles, not along the mesh's steps
heads = {b.name: (rig.matrix_world @ b.head_local) for b in rig.data.bones}
leg = heads['J_Bip_L_UpperLeg']
under = []
if recipe['under'].get('shorts'):
    under.append((leg.z - 0.17, heads['J_Bip_C_Spine'].z - 0.01, abs(leg.x) + 0.2))
if recipe['under'].get('bodice'):
    top = (bust + 0.045) if bust is not None else heads['J_Bip_C_UpperChest'].z + 0.11
    under.append((heads['J_Bip_C_Chest'].z - 0.04, top, abs(heads['J_Bip_L_UpperArm'].x) + 0.01))
co = np.empty(len(me.vertices) * 3)
me.vertices.foreach_get('co', co)
co = co.reshape(-1, 3)
field = np.full(len(co), -1.0)
for lo, hi, w in under:
    field = np.maximum(field, np.minimum.reduce([co[:, 2] - lo, hi - co[:, 2], w - np.abs(co[:, 0])]))
SKIN, CLOTH, SIZE = (0.87, 0.72, 0.62), (0.2, 0.19, 0.18), 1024
me.calc_loop_triangles()
uv = np.empty(len(me.loops) * 2)
me.uv_layers.active.data.foreach_get('uv', uv)
uv = uv.reshape(-1, 2) * SIZE - 0.5
tri_loops = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
me.loop_triangles.foreach_get('loops', tri_loops)
tri_loops = tri_loops.reshape(-1, 3)
loop_vert = np.empty(len(me.loops), dtype=np.int64)
me.loops.foreach_get('vertex_index', loop_vert)
pic = np.full((SIZE, SIZE), np.nan)
for tl in tri_loops:
    p = uv[tl]
    f = field[loop_vert[tl]]
    x0, y0 = np.floor(p.min(axis=0)).astype(int)
    x1, y1 = np.ceil(p.max(axis=0)).astype(int)
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, SIZE - 1), min(y1, SIZE - 1)
    if x1 < x0 or y1 < y0:
        continue
    X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
    d = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
    if abs(d) < 1e-12:
        continue
    l0 = ((p[1, 1] - p[2, 1]) * (X - p[2, 0]) + (p[2, 0] - p[1, 0]) * (Y - p[2, 1])) / d
    l1 = ((p[2, 1] - p[0, 1]) * (X - p[2, 0]) + (p[0, 0] - p[2, 0]) * (Y - p[2, 1])) / d
    l2 = 1 - l0 - l1
    inside = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
    pic[Y[inside], X[inside]] = (l0 * f[0] + l1 * f[1] + l2 * f[2])[inside]
for _ in range(4):  # (out past the UV islands' edges a few texels, so filtering at a seam finds the right side)
    hole = np.isnan(pic)
    if not hole.any():
        break
    grow = pic.copy()
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        nb = np.roll(pic, (dy, dx), axis=(0, 1))
        take = np.isnan(grow) & ~np.isnan(nb)
        grow[take] = nb[take]
    pic = grow
cloth = np.nan_to_num(pic, nan=-1.0) > 0
rgba = np.empty((SIZE, SIZE, 4), dtype=np.float32)
rgba[...] = (*SKIN, 1.0)
rgba[cloth] = (*CLOTH, 1.0)
img = bpy.data.images.new('Body_00_SKIN', SIZE, SIZE, alpha=False)
img.pixels.foreach_set(rgba.reshape(-1))
img.pack()
skin = bpy.data.materials.new('Body_00_SKIN')
skin.use_nodes = True
nt = skin.node_tree
tex = nt.nodes.new('ShaderNodeTexImage')
tex.image = img
nt.links.new(tex.outputs['Color'], next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'])
me.materials.clear()
me.materials.append(skin)
print(f'{kind}: {len(me.vertices)} vertices, {len(me.loop_triangles)} triangles, '
      f'{100 * cloth.mean():.1f}% of the picture underclothes')

# turned to face +y (VRoid's VRM 0 faces -z in glTF, which is Blender's +y)
turn = Matrix.Rotation(math.pi, 4, 'Z')
me.transform(turn, shape_keys=True)
rig.matrix_world = turn @ rig.matrix_world
vl.objects.active = rig
for o in scene.objects:
    o.select_set(o == rig)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
body.parent = rig
body.modifiers.new('Armature', 'ARMATURE').object = rig
heads = {b.name: (rig.matrix_world @ b.head_local) for b in rig.data.bones}

# the back hair of the VRoid base, onto the new head: moved and scaled from the old head's top to this one's
if hair_src:
    before = set(bpy.data.objects)
    import shutil, tempfile
    tmp = os.path.join(tempfile.mkdtemp(), 'hair.glb')
    shutil.copyfile(hair_src, tmp)
    bpy.ops.import_scene.gltf(filepath=tmp)
    got = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in got if o.type == 'ARMATURE')
    dg = bpy.context.evaluated_depsgraph_get()
    old_head = arm.matrix_world @ arm.data.bones['J_Bip_C_Head'].head_local
    # (the old skull's top: the highest point of any face not hair's)
    def hairy(o, p):
        m = o.data.materials[p.material_index] if p.material_index < len(o.data.materials) else None
        return bool(m and '_HAIR' in m.name)
    skull = [o.matrix_world @ o.data.vertices[i].co for o in got if o.type == 'MESH' and o.data.materials
            for p in o.data.polygons if not hairy(o, p) for i in p.vertices]
    hair = None
    for o in got:
        if o.type != 'MESH':
            continue
        idx = [i for i, m in enumerate(o.data.materials) if m and 'HairBack' in m.name]
        if idx:
            h = o.copy()
            h.data = o.data.copy()
            scene.collection.objects.link(h)
            bx = bmesh.new()
            bx.from_mesh(h.data)
            bmesh.ops.delete(bx, geom=[f for f in bx.faces if f.material_index not in idx], context='FACES')
            bmesh.ops.delete(bx, geom=[v for v in bx.verts if not v.link_faces], context='VERTS')
            bx.to_mesh(h.data)
            bx.free()
            h.shape_key_clear()
            hair = h
    new_head = heads['J_Bip_C_Head']

    def box(pts, at):  # (the skull: up from the head's joint, its width and depth from its upper half, past the ears)
        top = max(p.z for p in pts)
        upper = [p for p in pts if p.z > at.z + 0.5 * (top - at.z)]
        return [(min(p.x for p in upper), max(p.x for p in upper)), (min(p.y for p in upper), max(p.y for p in upper)),
                (at.z, top)]
    nb = box([v.co for v in me.vertices if v.co.z > new_head.z], new_head)
    ob = box([p for p in skull if p.z > old_head.z], old_head)
    # (each axis mapped from the old skull's span to the new one's: the hair stands off the new skull as it did)
    sx, sy, sz = ((n1 - n0) / (o1 - o0) for (n0, n1), (o0, o1) in zip(nb, ob))
    xf = Matrix(((sx, 0, 0, nb[0][0] - sx * ob[0][0]), (0, sy, 0, nb[1][0] - sy * ob[1][0]),
                 (0, 0, sz, nb[2][0] - sz * ob[2][0]), (0, 0, 0, 1))) @ hair.matrix_world
    sw, sh = sx, sz
    hair.parent = None
    hair.data.transform(xf)
    hair.matrix_world = Matrix()
    keepmat = [m for m in hair.data.materials if m and 'HairBack' in m.name][:1]
    hair.data.materials.clear()
    for m in keepmat:
        m.name = 'HairBack_00_HAIR'
        hair.data.materials.append(m)
    for p in hair.data.polygons:
        p.material_index = 0
    hair.vertex_groups.clear()
    g = hair.vertex_groups.new(name='J_Bip_C_Head')
    g.add(range(len(hair.data.vertices)), 1.0, 'REPLACE')
    hair.modifiers.clear()
    hair.name = hair.data.name = 'Hair'
    hair.parent = rig
    hair.modifiers.new('Armature', 'ARMATURE').object = rig
    for o in got:
        bpy.data.objects.remove(o)
    print(f'{kind}: hair carried over, scaled {sw:.3f} across, {sh:.3f} up')

os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
for o in scene.objects:
    o.select_set(o.type in ('ARMATURE', 'MESH'))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animations=False,
                          export_morph_normal=False, export_skins=True, export_yup=True,
                          use_active_scene=True)
print(f'{kind}: wrote {out}')
