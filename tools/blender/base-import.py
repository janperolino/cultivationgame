# A generated base body (Tripo, VRM 1.0 Humanoid rig: VRoid's J_Bip_* bone names) made ready for the game:
# the stray empties and the importer's bone-shape sphere dropped, the mesh welded (its normals kept), the body scaled to a height with
# its feet on the floor, and the rest pose turned into a T-pose (VRM's rest; the game's clips are played from it),
# made so that the arms put back down give the generated body exactly, its weights untouched.
#   blender -b --factory-startup -P tools/blender/base-import.py -- <in.glb> <out.blend> [height in m, 1.62]
import bpy, sys, math
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
src, out = argv[0], argv[1]
height = float(argv[2]) if len(argv) > 2 else 1.62

bpy.ops.wm.read_factory_settings(use_empty=True)
# The importer welds the vertices the export split along seams and keeps the export's normals with them: the
# generated surface is a little bumpy under those normals, and smoothing it out (tried) doesn't take the bumps away.
bpy.ops.import_scene.gltf(filepath=src, merge_vertices=True)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.vertex_groups)
for o in (arm, body):
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
for o in list(bpy.data.objects):
    if o not in (arm, body):
        bpy.data.objects.remove(o)
body.parent = arm
body.matrix_parent_inverse = arm.matrix_world.inverted()
arm.name, arm.data.name = 'Armature', 'Armature'
body.name, body.data.name = 'Body', 'Body'
ctx = dict(window=bpy.context.window_manager.windows[0])

def select(*objs):
    for o in bpy.data.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

# Weld: the export splits vertices along seams; a garment fitted to the skin and the builds need one surface.
print('vertices', len(body.data.vertices), 'faces', len(body.data.polygons))

# Height, feet on the floor, transforms applied.
ws = [body.matrix_world @ v.co for v in body.data.vertices]
z0, z1 = min(v.z for v in ws), max(v.z for v in ws)
k = height / (z1 - z0)
arm.matrix_world = Matrix.Translation((0, 0, -z0 * k)) @ Matrix.Scale(k, 4) @ arm.matrix_world
select(arm, body)
with bpy.context.temp_override(**ctx):
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# T-pose: each arm straight out sideways, palms down; the hand along the arm.
pb = arm.pose.bones
def head(n): return arm.matrix_world @ pb[n].head
def aim(name, a, b, to):
    """Turns pose bone `name` (in world space, about its head) so the line a->b points along `to`."""
    bpy.context.view_layer.update()
    d = (head(b) - head(a)).normalized()
    q = d.rotation_difference(to)
    m = pb[name].matrix
    pivot = m.translation.copy()
    r = q.to_matrix().to_4x4()
    pb[name].matrix = Matrix.Translation(pivot) @ r @ Matrix.Translation(-pivot) @ m
# The arms as they came (down at the sides, as generated): kept on the armature, so a standing pose can put them back.
bpy.context.view_layer.update()
stand = {}
for s in 'LR':
    for a, b in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand'), ('Hand', 'Middle1')):
        stand[f'J_Bip_{s}_{a}'] = list((head(f'J_Bip_{s}_{b}') - head(f'J_Bip_{s}_{a}')).normalized())
arm['stand'] = stand
for s, x in (('L', 1), ('R', -1)):
    side = Vector((x, 0, 0))
    aim(f'J_Bip_{s}_UpperArm', f'J_Bip_{s}_UpperArm', f'J_Bip_{s}_LowerArm', side)
    aim(f'J_Bip_{s}_LowerArm', f'J_Bip_{s}_LowerArm', f'J_Bip_{s}_Hand', side)
    aim(f'J_Bip_{s}_Hand', f'J_Bip_{s}_Hand', f'J_Bip_{s}_Middle1', side)
bpy.context.view_layer.update()

# The pose made the rest, with the mesh put where posing the arms back down lands every vertex exactly where the
# generator had it: each vertex moved by the inverse of its blend of the bones' turns back to the old rest (baking
# the T-pose forward instead squashes the shoulders, and they don't come back down the same).
import numpy as np
mats = {b.name: np.array(b.matrix_local) @ np.linalg.inv(np.array(pb[b.name].matrix)) for b in arm.data.bones}
names = {g.index: g.name for g in body.vertex_groups}
for v in body.data.vertices:
    ws = [(names[g.group], g.weight) for g in v.groups if g.weight > 0 and names[g.group] in mats]
    t = sum(x for _, x in ws)
    if not t:
        continue
    blend = sum(mats[n] * (x / t) for n, x in ws)
    v.co = (np.linalg.inv(blend) @ np.array([*v.co, 1.0]))[:3].tolist()
mod = next(m for m in body.modifiers if m.type == 'ARMATURE')
body.modifiers.remove(mod)
select(arm)
with bpy.context.temp_override(**ctx, object=arm, active_object=arm):
    bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode='OBJECT')
m = body.modifiers.new('Armature', 'ARMATURE'); m.object = arm
arm.data.display_type = 'STICK'
arm.show_in_front = True

me = body.data
print(f'body: {len(me.vertices)} vertices, {len(me.polygons)} faces, height {height} m (x{k:.3f})')
for s in 'LR':
    print(s, 'hand at', tuple(round(c, 3) for c in arm.matrix_world @ arm.data.bones[f'J_Bip_{s}_Hand'].head_local))
bpy.ops.wm.save_as_mainfile(filepath=out)
print('saved', out)
