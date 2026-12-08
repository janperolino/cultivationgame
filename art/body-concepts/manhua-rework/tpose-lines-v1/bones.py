import bpy, sys
src = sys.argv[sys.argv.index('--')+1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in list(bpy.data.objects):
    if o.type=='MESH' and o.name!='Body': bpy.data.objects.remove(o)
arm = next(o for o in bpy.data.objects if o.type=='ARMATURE'); arm.data.pose_position='REST'
body = bpy.data.objects['Body']
bpy.context.view_layer.update()
zs=[(body.matrix_world@v.co).z for v in body.data.vertices]; z0,z1=min(zs),max(zs); H=z1-z0
ppm=1275/H
def px(z): return round(154+(z1-z)*ppm,1)
print('H',H)
for b in arm.data.bones:
    if any(k in b.name for k in ('Hips','Spine','Chest','UpperChest','Neck','Head','Shoulder','UpperArm','UpperLeg','LowerLeg','Foot','Bust')) and '_R_' not in b.name:
        print('BONE',b.name,px((arm.matrix_world@b.head_local).z))
# torso width profile (|x| < 0.25 excluding arms) per pixel row
import collections
rows=collections.defaultdict(list)
for v in body.data.vertices:
    w=body.matrix_world@v.co
    rows[int(px(w.z))//4*4].append(w)
for y in range(300,1000,8):
    pts=[p for p in rows.get(y,[]) if abs(p.x)<0.3]
    if pts: print('ROW',y,'halfwidth',round(max(abs(p.x) for p in pts)*ppm), 'front', round(-min(p.y for p in pts)*ppm))
