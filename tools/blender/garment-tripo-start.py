# The start of a fit: her base body and a Tripo garment (smart mesh, 1 m tall, untextured: an FBX in one piece, or
# Tripo's segmented glb in parts) in one file, the garment scaled to her, stood on the floor, centred on her waist (the
# middle of its edges there: a coat's tails and asymmetric panels skew any average), and her arms posed down to its
# sleeves' slope (measured above 1 m, where a coat doesn't flare; the bind takes whatever pose the armature is saved
# in). Then a hand fit, or garment-shrinkfit.py.
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-tripo-start.py -- \
#     <garment.fbx|glb> <out fit.blend> <Name> [scale] [names=<part>:<new name>,...]
# One piece is named <Name>; parts keep Tripo's names (tripo_part_N) unless `names` renames them (SleeveL and SleeveR
# tell garment-bind.py which arm a sleeve is on; her left is +X).
# Scale: Tripo's garments come 1 m tall; 1.509 is basebody-f's arm span over the bodysuit coat's (#51), checked by eye
# (feet on the floor, hips at her hips). Pass another for a garment that doesn't reach the floor.
import bpy, sys, math, os, numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
src, out, name = argv[:3]
rest = [a for a in argv[3:] if '=' not in a]
opts = dict(a.split('=', 1) for a in argv[3:] if '=' in a)
s = float(rest[0]) if rest else 1.509
rename = dict(x.split(':') for x in opts.get('names', '').split(',') if x)
if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
body = bpy.data.objects['Body']; arm = bpy.data.objects['Armature']
B = np.array([(body.matrix_world @ v.co)[:] for v in body.data.vertices])
before = set(bpy.data.objects)
if src.lower().endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=src)
else: bpy.ops.import_scene.gltf(filepath=src)
new = [o for o in bpy.data.objects if o not in before]
parts = [o for o in new if o.type == 'MESH']
for o in parts:                                   # world transforms baked in, parents (Tripo's ROOT empty) dropped
    mw = o.matrix_world.copy(); o.parent = None; o.data.transform(mw); o.matrix_world.identity()
for o in new:
    if o not in parts: bpy.data.objects.remove(o)
if len(parts) == 1: parts[0].name = parts[0].data.name = name
for o in parts:
    if o.name in rename: o.name = o.data.name = rename[o.name]
G = np.concatenate([np.array([v.co[:] for v in o.data.vertices]) for o in parts]) * s
band = lambda P, z0, z1: P[(P[:, 2] > z0) & (P[:, 2] < z1) & (np.abs(P[:, 0]) < 0.2)]
gz0 = G[:, 2].min(); G[:, 2] -= gz0
bt, gt = band(B, 0.95, 1.15), band(G, 0.95, 1.15)
off = np.array([(bt[:, 0].min() + bt[:, 0].max()) / 2 - (gt[:, 0].min() + gt[:, 0].max()) / 2,
                (bt[:, 1].min() + bt[:, 1].max()) / 2 - (gt[:, 1].min() + gt[:, 1].max()) / 2, -gz0])
mat = bpy.data.materials.new(name); mat.diffuse_color = (0.55, 0.62, 0.78, 1)
for o in parts:
    for v in o.data.vertices: v.co = Vector(np.array(v.co[:]) * s + off)
    o.data.update(); o.data.materials.clear(); o.data.materials.append(mat)
G[:, :2] += off[:2]
# the garment's arm: its sleeve vertices past the shoulder, a line of z against |x|
L = G[(G[:, 0] > 0.3) & (G[:, 2] > 1.0)]
k = np.polyfit(L[:, 0], L[:, 2], 1)[0]
ao = 90 - math.degrees(math.atan(-k))
print(f'FIT {len(parts)} part(s), offset {off.round(3)}, sleeve slope {k:.2f}: {ao:.0f} deg from straight down')
gl.rest_pose(arm); gl.pose_arms(arm, {'UpperArm': ao, 'LowerArm': ao, 'Hand': ao})
bpy.ops.wm.save_as_mainfile(filepath=out); print('saved', out)
