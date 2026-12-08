import bpy, sys
from mathutils import Vector
argv = sys.argv[sys.argv.index('--')+1:]
src, out = argv[0], argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in bpy.data.objects:
    print('OBJ', o.type, o.name, [round(x,3) for x in o.dimensions])
arm = next(o for o in bpy.data.objects if o.type=='ARMATURE')
arm.data.pose_position = 'REST'
for o in list(bpy.data.objects):
    if o.name!='Body' and o.type=='MESH': bpy.data.objects.remove(o)
bpy.context.view_layer.update()
meshes=[o for o in bpy.data.objects if o.type=='MESH' and not o.hide_render]
dg=bpy.context.evaluated_depsgraph_get()
pts=[]
for o in meshes:
    e=o.evaluated_get(dg); m=e.to_mesh()
    pts += [o.matrix_world @ v.co for v in m.vertices]
    e.to_mesh_clear()
xs=[p.x for p in pts]; zs=[p.z for p in pts]
x0,x1,z0,z1=min(xs),max(xs),min(zs),max(zs)
print('BOUNDS', x0,x1,z0,z1)
H=z1-z0
# Same scale as the reference: the body 1275 px tall, head top at y=154 in a 1536-tall canvas.
PXH=1536; ppm=1275/H
W=2048
sc=bpy.context.scene
sc.render.resolution_x=W; sc.render.resolution_y=PXH
cam=bpy.data.cameras.new('cam'); cam.type='ORTHO'; cam.ortho_scale=W/ppm
co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
co.rotation_euler=(1.5707963,0,0)
cx=(x0+x1)/2
# image centre row 768; head top must land on 154 -> centre z = z1 - (768-154)/ppm
co.location=(cx,-10,z1-(768-154)/ppm)
eng=[i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
print('ENGINES',eng)
sc.render.engine='BLENDER_WORKBENCH'
sh=sc.display.shading
sh.light='STUDIO'; sh.color_type='SINGLE'; sh.single_color=(0.52,0.57,0.62)
sh.show_cavity=True; sh.cavity_type='WORLD'
sc.display.shading.background_type='VIEWPORT' if hasattr(sh,'background_type') else None
sc.render.film_transparent=True
sc.view_settings.view_transform='Standard'
sc.render.filepath=out
bpy.ops.render.render(write_still=True)
print('PPM',ppm,'CX',cx)
