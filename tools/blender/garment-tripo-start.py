# The start of a hand fit: her base body and a Tripo garment (smart mesh FBX, 1 m tall, untextured) in one file, the
# garment scaled to her, stood on the floor, centred on her waist (the middle of its edges there: a coat's tails and
# asymmetric panels skew any average), and her arms posed down to its sleeves' slope (measured above 1 m, where the
# coat doesn't flare; the bind takes whatever pose the armature is saved in). Then Jan fits it by hand.
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-tripo-start.py -- \
#     <garment.fbx> <out fit.blend> <Name> [scale]
# Scale: Tripo's garments come 1 m tall; 1.509 is basebody-f's arm span over the bodysuit coat's (#51), checked by eye
# (feet on the floor, hips at her hips). Pass another for a garment that doesn't reach the floor.
import bpy, sys, math, numpy as np
from mathutils import Vector
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl
argv = sys.argv[sys.argv.index('--') + 1:]
fbx, out, name = argv[:3]
if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
body = bpy.data.objects['Body']; arm = bpy.data.objects['Armature']
B = np.array([(body.matrix_world @ v.co)[:] for v in body.data.vertices])
before = set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=fbx)
new = [o for o in bpy.data.objects if o not in before]; g = next(o for o in new if o.type == 'MESH')
for o in new:
    if o is not g: bpy.data.objects.remove(o)
g.name = name; g.data.name = name
bpy.ops.object.select_all(action='DESELECT'); g.select_set(True); bpy.context.view_layer.objects.active = g
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
s = float(argv[3]) if len(argv) > 3 else 1.509
G = np.array([v.co[:] for v in g.data.vertices]) * s
band = lambda P, z0, z1: P[(P[:, 2] > z0) & (P[:, 2] < z1) & (np.abs(P[:, 0]) < 0.2)]
gz0 = G[:, 2].min(); G[:, 2] -= gz0
bt, gt = band(B, 0.95, 1.15), band(G, 0.95, 1.15)
off = np.array([(bt[:, 0].min() + bt[:, 0].max()) / 2 - (gt[:, 0].min() + gt[:, 0].max()) / 2, (bt[:, 1].min() + bt[:, 1].max()) / 2 - (gt[:, 1].min() + gt[:, 1].max()) / 2, 0])
G += off
for v, q in zip(g.data.vertices, G): v.co = Vector(q)
g.data.update()
# the garment's arm: its sleeve vertices past the shoulder, a line of z against |x|
L = G[(G[:, 0] > 0.3) & (G[:, 2] > 1.0)]
k = np.polyfit(L[:, 0], L[:, 2], 1)[0]
print(f'FIT offset {off.round(3)}, sleeve slope {k:.2f}: {90 - math.degrees(math.atan(-k)):.0f} deg from straight down')
ao = 90 - math.degrees(math.atan(-k))
gl.rest_pose(arm); gl.pose_arms(arm, {'UpperArm': ao, 'LowerArm': ao, 'Hand': ao})
mat = g.data.materials[0] if g.data.materials else bpy.data.materials.new(name)
mat.diffuse_color = (0.55, 0.62, 0.78, 1)
if not g.data.materials: g.data.materials.append(mat)
bpy.ops.wm.save_as_mainfile(filepath=out); print('saved', out)
