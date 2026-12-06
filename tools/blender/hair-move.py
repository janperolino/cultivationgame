# Moves a finished hairpiece onto a new version of its body (the body-modelling session swaps a base body for a new
# one, keeping its skeleton's bone names): the `Hair` mesh, as it is with every hand edit kept, and its J_Sec_Hair
# chains, from the old body's file into a copy of the new body's. Run on the new body's file; it saves as <out.blend>.
# The hair keeps its place in the world, so run hair-clear.py after, for any of it the new body's skin comes through.
#   blender -b <new body.blend> -P tools/blender/hair-move.py -- <old body-hair.blend> <out.blend>
import bpy, sys

argv = sys.argv[sys.argv.index('--') + 1:]
src, out = argv[0], argv[1]

arm = bpy.data.objects['Armature']
assert 'Hair' not in bpy.data.objects, 'this body already wears hair'
with bpy.data.libraries.load(src, link=False) as (fr, to):
    to.objects = ['Hair']
hair = to.objects[0]
bpy.context.scene.collection.objects.link(hair)
old = next(m.object for m in hair.modifiers if m.type == 'ARMATURE')  # (pulled in with it, renamed)
assert old is not None and old != arm
assert all(abs(a - b) < 1e-6 for r, s in zip(old.matrix_world, arm.matrix_world) for a, b in zip(r, s)), 'the skeletons sit differently in the world'

# the chains, as they were (their rest is in the world: a bent chain keeps its bend)
chains = [(b.name, b.head_local.copy(), b.tail_local.copy(), b.matrix_local.copy(), b.parent.name, b.use_connect)
          for b in old.data.bones if b.name.startswith('J_Sec_Hair')]
win = bpy.context.window_manager.windows[0] if bpy.context.window_manager.windows else None
for o in bpy.context.view_layer.objects:
    o.select_set(o == arm)
bpy.context.view_layer.objects.active = arm
with bpy.context.temp_override(window=win, object=arm, active_object=arm):
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    for b in [b for b in eb if b.name.startswith('J_Sec_Hair')]:
        eb.remove(b)
    for n, h, t, m, p, c in chains:
        b = eb.new(n)
        b.head, b.tail = h, t
        b.align_roll(m.to_3x3().col[2])
    for n, h, t, m, p, c in chains:
        eb[n].parent = eb[p]
        eb[n].use_connect = c
    bpy.ops.object.mode_set(mode='OBJECT')

# the hair on the new skeleton, where it was in the world
mw = hair.matrix_world.copy()
for m in hair.modifiers:
    if m.type == 'ARMATURE':
        m.object = arm
hair.parent = arm
hair.matrix_world = mw
odata = old.data
bpy.data.objects.remove(old)
if odata.users == 0:
    bpy.data.armatures.remove(odata)
missing = [g.name for g in hair.vertex_groups if g.name not in arm.data.bones]
assert not missing, f'bones the new skeleton lacks: {missing}'
bpy.ops.wm.save_as_mainfile(filepath=out)
print(f'moved {hair.name} ({len(hair.data.vertices)} vertices) and {len(chains)} chain bones from {src} to {out}')
