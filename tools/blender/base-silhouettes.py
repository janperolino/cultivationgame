# A base body as underlays for the image model to draw garment blueprints on her figure: arms posed like a
# blueprint's mannequin (degrees out from straight down), front, side (her left, camera at +X) and back, 1024x1536.
# Measures her landmarks at rest from the trunk's skin and writes them to landmarks.json (heights, widths, depths),
# so garment scripts can fit to her waist and hips instead of typed numbers. Writes per view:
#   silhouette-<view>.png  flat silhouette
#   lines-<view>.png       flat, with a labelled red line at each landmark
#   mannequin-<view>.png   shaded like a dress form (her bust, waist and hips read as form), with the lines
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/base-silhouettes.py -- <out dir> [upper lower hand]
import bpy, bmesh, math, sys, os, json
from mathutils import Vector, Matrix
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); os.makedirs(OUT, exist_ok=True)
AO = dict(zip(('UpperArm', 'LowerArm', 'Hand'), map(float, argv[1:4]))) if len(argv) >= 4 else {'UpperArm': 18, 'LowerArm': 16, 'Hand': 14}
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
if arm.animation_data: arm.animation_data.action = None
pb = arm.pose.bones
for b in pb: b.matrix_basis.identity()
bpy.context.view_layer.update()
H = lambda n: arm.matrix_world @ pb[n].head

# --- her landmarks, at rest, from the trunk's skin (arm-weighted vertices left out)
me = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
gn = {g.index: g.name for g in body.vertex_groups}
ARMB = ('Arm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')
dom = [max(((g.weight, gn[g.group]) for g in v.groups), default=(0, ''))[1] for v in body.data.vertices]
P = [(body.matrix_world @ v.co).copy() for v in me.vertices]
trunk = [not any(k in dom[i] for k in ARMB) for i in range(len(P))]
TE = [(P[a], P[b]) for a, b in (e.vertices for e in me.edges) if trunk[a] and trunk[b] and P[a].z != P[b].z]


def extent(z, axis):
    """Width (axis 0) or depth (axis 1) of the trunk's cross-section at z: where its edges cross that height (a
    low-poly body leaves too few vertices in a thin slice)."""
    s = [(p + (q - p) * ((z - p.z) / (q.z - p.z)))[axis] for p, q in TE if min(p.z, q.z) <= z <= max(p.z, q.z)]
    return (max(s) - min(s)) if s else 0.0


def scan(z0, z1, f, pick):
    return pick([z0 + (z1 - z0) * k / 100 for k in range(101)], key=f)


ZC = H('J_Bip_L_UpperLeg').z                                    # the hip joints: crotch level
ZSH = H('J_Bip_L_UpperArm').z
LM = {'neck': H('J_Bip_C_Neck').z, 'shoulder': ZSH}
LM['bust'] = scan(ZC + 0.25, ZSH - 0.02, lambda z: extent(z, 1), max)               # deepest front to back
ZS = [ZC + 0.05 + (LM['bust'] - 0.05 - ZC - 0.05) * k / 120 for k in range(121)]
W = [extent(z, 0) for z in ZS]
near = [z for z, w in zip(ZS, W) if w <= min(W) + 0.006]
LM['waist'] = (min(near) + max(near)) / 2              # the middle of the narrowest stretch, side to side
Db, Dw = extent(LM['bust'], 1), extent(LM['waist'], 1)
LM['underbust'] = next(z for z in (LM['bust'] - 0.002 * k for k in range(1, 100))   # the crease under the bust: the
                       if extent(z, 1) <= Dw + 0.15 * (Db - Dw))                     # depth has nearly dropped to the waist's
LM['hips'] = scan(ZC - 0.10, LM['waist'] - 0.03, lambda z: extent(z, 0), max)         # widest side to side
LM['knee'] = H('J_Bip_L_LowerLeg').z; LM['ankle'] = H('J_Bip_L_Foot').z
LM = {k: round(v, 3) for k, v in LM.items()}
data = {'height_z': LM,
        'width': {k: round(extent(LM[k], 0), 3) for k in ('shoulder', 'bust', 'underbust', 'waist', 'hips')},
        'depth': {k: round(extent(LM[k], 1), 3) for k in ('bust', 'underbust', 'waist', 'hips')}}
json.dump(data, open(os.path.join(OUT, 'landmarks.json'), 'w'), indent=1)
print('LANDMARKS', data)

# --- the mannequin's arms
def turn(name, q):
    bpy.context.view_layer.update(); m = pb[name].matrix; p = m.translation.copy()
    pb[name].matrix = Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ m


for s in 'LR':
    for x, y in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand'), ('Hand', 'Middle1')):
        bpy.context.view_layer.update()
        d = (H(f'J_Bip_{s}_{y}') - H(f'J_Bip_{s}_{x}')).normalized()
        sg = 1 if s == 'L' else -1; o = math.radians(AO[x])
        turn(f'J_Bip_{s}_{x}', d.rotation_difference(Vector((sg * math.sin(o), -0.06, -math.cos(o))).normalized()))
bpy.context.view_layer.update()
for o in bpy.data.objects:
    if o.type == 'MESH' and o is not body: o.hide_render = True

# --- renders
sc = bpy.context.scene
try: sc.render.engine = 'BLENDER_WORKBENCH'
except TypeError as e: print(e)
try: sc.view_settings.view_transform = 'Standard'
except TypeError as e: print(e)
sh = sc.display.shading; sh.color_type = 'OBJECT'; sh.show_specular_highlight = False
if sc.world is None: sc.world = bpy.data.worlds.new('W')
sc.world.color = (0.43, 0.43, 0.43)
sc.render.resolution_x, sc.render.resolution_y = 1024, 1536
cam = bpy.data.objects.new('SilCam', bpy.data.cameras.new('SilCam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.95
VIEWS = {'front': ((0.003, -5, 0.84), (90, 0, 0)), 'left': ((5, 0, 0.84), (90, 0, 90)), 'back': ((0.003, 5, 0.84), (90, 0, 180))}
MARKS = []      # (object, view or None): rings show in every view, labels only in theirs
# on the male, the pictures say chest for bust and leave out underbust (landmarks.json keeps its keys for the scripts)
MALE = os.path.basename(bpy.data.filepath).startswith('basebody-m')
for name, z in LM.items():
    if MALE and name == 'underbust':
        continue
    m = bpy.data.meshes.new('LM_' + name); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(m); bm.free()
    ring = bpy.data.objects.new('LM_' + name, m); sc.collection.objects.link(ring)
    ring.scale = (0.75, 0.75, 0.003); ring.location = (0.003, 0, z); ring.color = (0.85, 0.12, 0.12, 1)
    MARKS.append((ring, None))
    for v, (loc, rot) in VIEWS.items():
        cu = bpy.data.curves.new(f'T_{name}_{v}', 'FONT'); cu.body = 'chest' if MALE and name == 'bust' else name; cu.size = 0.032
        t = bpy.data.objects.new(f'T_{name}_{v}', cu); sc.collection.objects.link(t); t.color = (0.95, 0.95, 0.95, 1)
        t.rotation_euler = [math.radians(a) for a in rot]
        t.location = {'front': (-0.42, -0.6, z + 0.006), 'left': (0.6, 0.30, z + 0.006), 'back': (0.42, 0.6, z + 0.006)}[v]
        MARKS.append((t, v))


def shots(tag, marks):
    for v, (loc, rot) in VIEWS.items():
        cam.location = loc; cam.rotation_euler = [math.radians(a) for a in rot]
        for o, ov in MARKS: o.hide_render = not marks or (ov is not None and ov != v)
        sc.render.filepath = os.path.join(OUT, f'{tag}-{v}.png'); bpy.ops.render.render(write_still=True)


sh.light = 'FLAT'; sh.show_cavity = False; body.color = (0.12, 0.30, 0.42, 1)
shots('silhouette', False)
shots('lines', True)
sh.light = 'STUDIO'; sh.show_cavity = True; sh.cavity_type = 'BOTH'; body.color = (0.62, 0.70, 0.76, 1)
shots('mannequin', True)
print('underlays in', OUT)
