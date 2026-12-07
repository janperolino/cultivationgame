# A Marvelous Designer garment (CLO's OBJ: millimetres, Y up, pieces by material) brought onto a base body, with
# the same axes garment-avatar.py exported the MD avatar with, so it lands where it was draped. Splits it into one
# object per material, reports how far each piece sits from the current body's skin (and from the avatar it was
# draped on, if given), and renders red-skin views: the body red, each piece its own colour.
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-md-import.py -- \
#     <garment.obj> <out.blend> <pictures folder> [avatar.obj]
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
src, out_blend, pics = (os.path.abspath(a) for a in argv[:3])
avatar = os.path.abspath(argv[3]) if len(argv) > 3 else None
os.makedirs(pics, exist_ok=True)
sc = bpy.context.scene
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
if arm.animation_data: arm.animation_data.action = None
for b in arm.pose.bones: b.matrix_basis.identity()
bpy.context.view_layer.update()


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.wm.obj_import(filepath=path, global_scale=0.001, forward_axis='NEGATIVE_Z', up_axis='Y')
    return [o for o in bpy.data.objects if o not in before]


gar = load(src)[0]
gar.name = 'MDGarment'
# one object per material
bpy.ops.object.select_all(action='DESELECT'); gar.select_set(True); bpy.context.view_layer.objects.active = gar
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
parts = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('MDGarment')]
for o in parts:
    m = o.data.materials[0].name if o.data.materials else 'none'
    o.name = m.split('_FRONT')[0] if '_FRONT' in m else 'Unnamed'


def tree(o):
    dg = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(dg); m = e.to_mesh()
    bm = bmesh.new(); bm.from_mesh(m); bm.transform(o.matrix_world); t = BVHTree.FromBMesh(bm); e.to_mesh_clear()
    return t


def report(t, label):
    """Per piece: vertices inside the skin (nearest face's normal points away), and the cloth's gap to the skin."""
    out = {}
    for o in parts:
        V = [o.matrix_world @ v.co for v in o.data.vertices]
        inside, gap = 0, []
        for p in V:
            loc, n, i, d = t.find_nearest(p)
            if loc is None: continue
            s = (p - loc).dot(n)
            if s < -0.001: inside += 1
            gap.append(d if s >= 0 else -d)
        g = np.array(gap)
        out[o.name] = dict(verts=len(V), faces=len(o.data.polygons), inside=inside, deepest_mm=round(float(-g.min()) * 1000, 1),
                           median_gap_mm=round(float(np.median(g)) * 1000, 1))
    print(label, json.dumps(out, indent=1))
    return out


stats = {'body': report(tree(body), 'VS CURRENT BODY')}
av = None
if avatar:
    av = load(avatar)[0]; av.name = 'MDAvatar'
    stats['avatar'] = report(tree(av), 'VS MD AVATAR')
    # how far the avatar's skin is from the current body (the body changed since)
    tb = tree(body); d = []
    for v in av.data.vertices:
        loc, n, i, dist = tb.find_nearest(av.matrix_world @ v.co); d.append(dist)
    d = np.array(d) * 1000
    stats['avatar_to_body_mm'] = dict(median=round(float(np.median(d)), 1), p95=round(float(np.percentile(d, 95)), 1),
                                      max=round(float(d.max()), 1))
    print('AVATAR TO BODY mm', stats['avatar_to_body_mm'])
    av.hide_render = True
for o in parts:
    loose = len(o.data.polygons) and None
    bm = bmesh.new(); bm.from_mesh(o.data); seen = set(); islands = 0
    for f in bm.faces:
        if f.index in seen: continue
        islands += 1; stack = [f]
        while stack:
            g = stack.pop()
            if g.index in seen: continue
            seen.add(g.index); stack += [h for e in g.edges for h in e.link_faces if h.index not in seen]
    stats['body'][o.name]['islands'] = islands
    lo = np.min([o.matrix_world @ v.co for v in o.data.vertices], 0); hi = np.max([o.matrix_world @ v.co for v in o.data.vertices], 0)
    stats['body'][o.name]['bbox_m'] = [[round(float(x), 3) for x in lo], [round(float(x), 3) for x in hi]]
with open(os.path.join(pics, 'import-stats.json'), 'w') as f: json.dump(stats, f, indent=1)
print('PARTS', json.dumps({k: (v['verts'], v['islands'], v['bbox_m']) for k, v in stats['body'].items()}))

# the file saved before the pictures repaint anything (the body keeps its skin)
bpy.ops.wm.save_as_mainfile(filepath=out_blend)
print('saved', out_blend)

# --- pictures: workbench, body red, each piece its own flat colour
COLS = [(0.93, 0.86, 0.70), (0.55, 0.75, 0.95), (0.70, 0.90, 0.60), (0.95, 0.70, 0.85), (0.85, 0.80, 0.95), (0.6, 0.6, 0.6)]
for k, o in enumerate(sorted(parts, key=lambda o: o.name)):
    m = bpy.data.materials.new(o.name + '_view'); m.diffuse_color = (*COLS[k % len(COLS)], 1)
    o.data.materials.clear(); o.data.materials.append(m)
    print('COLOUR', o.name, COLS[k % len(COLS)])
red = bpy.data.materials.new('Red'); red.diffuse_color = (0.9, 0.05, 0.05, 1)
body.data.materials.clear(); body.data.materials.append(red)
for o in bpy.data.objects:
    if o.type == 'MESH' and o not in parts and o is not body: o.hide_render = True
# a piece lying on the skin (median gap under 1 mm) is MD's avatar exported along: hidden, kept in the file
for o in parts:
    if stats['body'][o.name]['median_gap_mm'] < 1: o.hide_render = True; print('AVATAR PIECE', o.name)
try: sc.render.engine = 'BLENDER_WORKBENCH'
except TypeError as e: print(e)
sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True
sc.view_settings.view_transform = 'Standard'
sc.render.film_transparent = False
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'
sc.render.resolution_x, sc.render.resolution_y = 900, 1100
VIEWS = {'front': ((0, -5, 0.85), (90, 0, 0)), 'left': ((5, 0, 0.85), (90, 0, 90)),
         'back': ((0, 5, 0.85), (90, 0, 180)), 'right': ((-5, 0, 0.85), (90, 0, -90))}
for v, (loc, rot) in VIEWS.items():
    cam.data.ortho_scale = 1.9 if v in ('left', 'right') else 1.9
    cam.location = loc; cam.rotation_euler = [math.radians(x) for x in rot]
    sc.render.filepath = os.path.join(pics, f'import-{v}.png'); bpy.ops.render.render(write_still=True)
