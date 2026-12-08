# Puts another bound garment, made on the same base body, into a bound garment's file on its armature, so an outfit
# worn together (the long robe, #52, over the trousers, #53) can be checked in one file: garment-moves-clip.py or
# base-clip.py, then garment-spring-check.py (the springs are this file's; the other garment's meshes only skinned).
#   blender -b <garment.blend> -P tools/blender/garment-layer.py -- <other garment.blend> <out.blend>
# Both files' armatures must be the same base's (the J_Bip bones at the same rest): the other garment's vertex groups
# name this armature's bones. Its solver copy (`_SIM`) is left out.
import bpy, sys

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
arm = bpy.data.objects['Armature']
with bpy.data.libraries.load(src) as (a, b):
    b.objects = [n for n in a.objects if n not in ('Body', 'Armature') and not n.endswith('_SIM')]
for o in b.objects:
    if o is None or o.type != 'MESH': continue
    bpy.context.collection.objects.link(o)
    o.parent = arm; o.matrix_parent_inverse = arm.matrix_world.inverted()
    for m in o.modifiers:
        if m.type == 'ARMATURE': m.object = arm
    print(f'layered {o.name} ({len(o.data.vertices)} vertices) from {src}')
bpy.ops.wm.save_as_mainfile(filepath=out); print('saved', out)
