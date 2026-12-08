# The T-pose rest of a base made in an A-pose, rebuilt the usual way (Jan, 2026-12-07, basebody-m): the arms put
# back down (the stand directions kept on the armature: exactly the generated shape), that pose made the rest, the
# arms posed up into the T through the armature with Preserve Volume and a Corrective Smooth (factor, iterations),
# applied, and the T made the rest again. The inverse-skinning T of base-import.py bulged the chest sides where
# Tripo's weights tie them to the upper arm; this one is clean, and the arms put down land within ~2 cm of the
# generated body (the chest a little softer). Weights untouched.
#   blender -b <base.blend> -P tools/blender/base-tpose-smooth.py -- <out.blend> [factor 1.0] [iterations 10]
import bpy, sys
from mathutils import Vector, Matrix
args=sys.argv[sys.argv.index('--')+1:]; out=args[0]; CS=float(args[1]) if len(args)>1 else 1.0; IT=int(args[2]) if len(args)>2 else 10
arm=bpy.data.objects['Armature']; body=bpy.data.objects['Body']; pb=arm.pose.bones
ctx=dict(window=bpy.context.window_manager.windows[0])
Trest={b.name: b.matrix_local.copy() for b in arm.data.bones}
stand=arm['stand']
def head(n): return arm.matrix_world @ pb[n].head
def aim(name,a,b,to):
    bpy.context.view_layer.update()
    d=(head(b)-head(a)).normalized(); q=d.rotation_difference(Vector(to))
    m=pb[name].matrix; piv=m.translation.copy()
    pb[name].matrix=Matrix.Translation(piv)@q.to_matrix().to_4x4()@Matrix.Translation(-piv)@m
for s in 'LR':
    for a,b in (('UpperArm','LowerArm'),('LowerArm','Hand'),('Hand','Middle1')):
        aim(f'J_Bip_{s}_{a}',f'J_Bip_{s}_{a}',f'J_Bip_{s}_{b}',stand[f'J_Bip_{s}_{a}'])
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get(); e=body.evaluated_get(dg); m=e.to_mesh()
A=[v.co.copy() for v in m.vertices]; e.to_mesh_clear()
for mod in list(body.modifiers): body.modifiers.remove(mod)
for v,c in zip(body.data.vertices,A): v.co=c
body.data.update()
def sel(o):
    for x in bpy.data.objects: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active=o
sel(arm)
with bpy.context.temp_override(**ctx, object=arm, active_object=arm):
    bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.pose.armature_apply(selected=False)
    # back up to the T: every bone to its old rest, parents first
    for b in sorted(arm.data.bones, key=lambda b: len(b.parent_recursive)):
        pb[b.name].matrix=Trest[b.name]; bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode='OBJECT')
am=body.modifiers.new('Armature','ARMATURE'); am.object=arm; am.use_deform_preserve_volume=True
if CS>0:
    cs=body.modifiers.new('CS','CORRECTIVE_SMOOTH'); cs.factor=CS; cs.iterations=IT; cs.rest_source='ORCO'; cs.smooth_type='LENGTH_WEIGHTED'
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get(); e=body.evaluated_get(dg); m=e.to_mesh()
T=[v.co.copy() for v in m.vertices]; e.to_mesh_clear()
for mod in list(body.modifiers): body.modifiers.remove(mod)
for v,c in zip(body.data.vertices,T): v.co=c
body.data.update()
sel(arm)
with bpy.context.temp_override(**ctx, object=arm, active_object=arm):
    bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode='OBJECT')
am=body.modifiers.new('Armature','ARMATURE'); am.object=arm
err=max((arm.data.bones[n].matrix_local.translation-Trest[n].translation).length for n in Trest)
print('bone drift from the old T rest',err)
bpy.ops.wm.save_as_mainfile(filepath=out); print('saved',out)
