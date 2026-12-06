# Flat silhouettes of a base body, arms posed like a blueprint's mannequin (degrees out from straight down), front,
# side (her left, camera at +X) and back, for the image model to draw garment blueprints on her figure.
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/base-silhouettes.py -- <out dir> [upper lower hand]
import bpy, math, sys, os
from mathutils import Vector, Matrix
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); os.makedirs(OUT, exist_ok=True)
AO = dict(zip(('UpperArm', 'LowerArm', 'Hand'), map(float, argv[1:4]))) if len(argv) >= 4 else {'UpperArm': 18, 'LowerArm': 16, 'Hand': 14}
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
if arm.animation_data: arm.animation_data.action = None
pb = arm.pose.bones
for b in pb: b.matrix_basis.identity()
H = lambda n: arm.matrix_world @ pb[n].head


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
sc = bpy.context.scene
try: sc.render.engine = 'BLENDER_WORKBENCH'
except TypeError as e: print(e)
sh = sc.display.shading; sh.light = 'FLAT'; sh.color_type = 'SINGLE'; sh.single_color = (0.12, 0.30, 0.42); sh.show_cavity = False
try: sc.view_settings.view_transform = 'Standard'
except TypeError as e: print(e)
if sc.world is None: sc.world = bpy.data.worlds.new('W')
sc.world.color = (0.43, 0.43, 0.43)
sc.render.resolution_x, sc.render.resolution_y = 1024, 1536
cam = bpy.data.objects.new('SilCam', bpy.data.cameras.new('SilCam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.95
for v, (loc, rot) in {'front': ((0.003, -5, 0.84), (90, 0, 0)), 'left': ((5, 0, 0.84), (90, 0, 90)),
                      'back': ((0.003, 5, 0.84), (90, 0, 180))}.items():
    cam.location = loc; cam.rotation_euler = [math.radians(a) for a in rot]
    sc.render.filepath = os.path.join(OUT, f'silhouette-{v}.png'); bpy.ops.render.render(write_still=True)
print('silhouettes in', OUT)
