# R5.17: a clip's frame strip, to look at a clip before the game gets it (.claude/skills/animation/SKILL.md, step 6).
# Renders frames of an action on the base body in its blend, from the side and from above as the game's camera sees
# a figure (tilted `tilt` degrees back from straight down, the figure turned `face` degrees), and tiles them in one
# picture, one row per view, a ground line under each frame.
#   blender -b <clip.blend> -P tools/blender/anim-strip.py -- <action> <out.png> [frames, 0,2,4] [tilt 40] [face 60]
#     [size: each frame's height in pixels, 400]
import bpy, sys, math, os
import numpy as np
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:]
action, out = argv[0], argv[1]
arm = bpy.data.objects['Armature']
act = bpy.data.actions[action]
f0, f1 = (int(x) for x in act.frame_range)
frames = [int(x) for x in argv[2].split(',')] if len(argv) > 2 and argv[2] != '-' else list(range(f0, f1, 2))
tilt = float(argv[3]) if len(argv) > 3 else 40
face = float(argv[4]) if len(argv) > 4 else 60
size = int(argv[5]) if len(argv) > 5 else 400
arm.animation_data_create()
arm.animation_data.action = act
if arm.animation_data.action_slot is None and act.slots:  # (Blender 5: an action plays through a slot)
    arm.animation_data.action_slot = act.slots[0]

sc = bpy.context.scene
for o in list(sc.objects):
    if o.type in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o)
try:
    sc.render.engine = 'BLENDER_WORKBENCH'
except TypeError:
    pass
sc.display.shading.light = 'STUDIO'
sc.display.shading.color_type = 'MATERIAL'
sc.display.shading.show_shadows = False
sc.render.resolution_x, sc.render.resolution_y = size * 4 // 5, size
sc.render.film_transparent = False
sc.world = sc.world or bpy.data.worlds.new('World')
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'PNG'
# the ground, a line under the feet
bpy.ops.mesh.primitive_plane_add(size=3, location=(0, 0, 0))
ground = bpy.context.active_object
gm = bpy.data.materials.new('strip-ground'); gm.diffuse_color = (0.55, 0.6, 0.55, 1)
ground.data.materials.append(gm)
cam_data = bpy.data.cameras.new('strip'); cam_data.type = 'ORTHO'; cam_data.ortho_scale = 2.3
cam = bpy.data.objects.new('strip', cam_data); sc.collection.objects.link(cam); sc.camera = cam
VIEWS = {
    # from the figure's left side (it faces -Y): the camera on +X, looking along -X
    'side': (Vector((4, 0, 0.85)), Euler((math.radians(90), 0, math.radians(90)))),
}
t, fc = math.radians(tilt), math.radians(face)
# the game's: tilted back from straight down, the figure turned `face` from facing the camera
d = Vector((math.sin(fc), -math.cos(fc), 0)) * math.sin(t) + Vector((0, 0, math.cos(t)))
VIEWS['game'] = (Vector((0, 0, 0.8)) + d * 4, d.to_track_quat('Z', 'Y').to_euler())

tmp = os.path.join(os.path.dirname(os.path.abspath(out)), '_strip-' + action)
os.makedirs(tmp, exist_ok=True)
rows = []
for view, (loc, rot) in VIEWS.items():
    cam.location, cam.rotation_euler = loc, rot
    row = []
    for f in frames:
        sc.frame_set(f)
        p = os.path.join(tmp, f'{view}-{f}.png')
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(p)
        a = np.array(img.pixels[:]).reshape(img.size[1], img.size[0], 4)
        bpy.data.images.remove(img)
        row.append(a)
    rows.append(np.concatenate(row, axis=1))
pic = np.concatenate(rows[::-1], axis=0)  # (pixels run bottom up: the first view on top)
h, w = pic.shape[:2]
img = bpy.data.images.new('strip', w, h, alpha=True)
img.pixels[:] = pic.ravel()
img.filepath_raw = out
img.file_format = 'PNG'
img.save()
print('STRIP', action, frames, out)
