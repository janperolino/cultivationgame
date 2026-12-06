# Headless test of the sewing add-on (tools/blender/sewing_addon): a two-panel skirt (front and back trapezoids,
# sewn at both sides, the top pinned at the waist) draped on Jan's female base. Prints PASS when the seams close,
# the skirt hangs below the waist and nothing flew off; writes skirt_test.blend and skirt_*.png to <out dir>.
#   blender -b --factory-startup --python tools/blender/sewing_test.py -- art/source/3d/vroid/female.vrm <out dir>
import bpy, bmesh, sys, os, math, shutil

VRM, S = sys.argv[-2], sys.argv[-1]
os.makedirs(S, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

# the add-on straight from the repo (as Blender loads it once linked into its add-ons folder)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sewing_addon
sewing_addon.register()
from sewing_addon import core
print('sew.py at', core.sew_path())

# the avatar: Base (armature) and Skin (the body's skin alone)
glb = os.path.join(S, 'female.glb')   # a .vrm is glTF: the importer takes it by this name
shutil.copyfile(VRM, glb)
bpy.ops.import_scene.gltf(filepath=glb)
for o in list(bpy.data.objects):
    if o.type == 'ARMATURE':
        o.name = 'Base'
    elif o.name == 'Body':
        o.name = 'Skin'
        bm = bmesh.new()
        bm.from_mesh(o.data)
        skin = [i for i, m in enumerate(o.data.materials) if 'Body_00_SKIN' in m.name]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in skin], context='FACES')
        bm.to_mesh(o.data)
        bm.free()
    elif o.name == 'Icosphere':
        bpy.data.objects.remove(o)
bpy.context.view_layer.update()
bpy.ops.sewing.pose_arms()

sc = bpy.context.scene
st = sc.sewing
s = core.sew()

# the waist's round, so the top edges meet at the sides
prof = core.body_profile(s, st.body_xmax)
z0, rx, ry = prof
waist = s.bone_head('J_Bip_C_Spine').z
k = int((waist - z0) / 0.01)
a, b = rx[k] + 0.02, ry[k] + 0.02
half = math.pi * (3 * (a + b) - math.sqrt((3 * a + b) * (a + 3 * b))) / 2
print(f'waist z {waist:.3f}, half round {half:.3f}')
st.top_width, st.width, st.height = half, 0.8, 0.5

panels = []
for name, place in (('Front', 'FRONT'), ('Back', 'BACK')):
    bpy.ops.sewing.add_panel(shape='TRAPEZOID')
    o = bpy.context.active_object
    o.name = name
    o.sewing.place = place
    o.sewing.top_at = 'WAIST'
    panels.append(o)
front, back = panels
# trapezoid outline: 0 bottom-left, 1 bottom-right, 2 top-right, 3 top-left


def edit(objs, edges_by_obj):
    if bpy.context.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    sc.tool_settings.mesh_select_mode = (False, True, False)
    for o in objs:
        bm = bmesh.from_edit_mesh(o.data)
        for e in bm.edges:
            e.select_set(False)
        for e in bm.edges:
            if tuple(sorted(v.index for v in e.verts)) in edges_by_obj.get(o.name, []):
                e.select_set(True)
        bmesh.update_edit_mesh(o.data)


# sides: the front's +u edge (figure's left) to the back's -u edge, and the other way
edit([front, back], {'Front': [(1, 2)], 'Back': [(0, 3)]})
bpy.ops.sewing.sew()
edit([front, back], {'Front': [(0, 3)], 'Back': [(1, 2)]})
bpy.ops.sewing.sew()
# the waist: both top edges pinned
edit([front, back], {'Front': [(2, 3)], 'Back': [(2, 3)]})
bpy.ops.sewing.pin()
bpy.ops.object.mode_set(mode='OBJECT')
for i, seam in enumerate(st.seams):
    print('seam', i + 1, seam.panel_a.name, seam.path_a, seam.panel_b.name, seam.path_b)

# remesh one panel first (the seams must follow it)
bpy.ops.object.select_all(action='DESELECT')
back.select_set(True)
bpy.context.view_layer.objects.active = back
bpy.ops.sewing.remesh()
print('back remeshed:', len(back.data.vertices), 'verts; seams now', [x.path_b for x in st.seams])

st.preset = 'silk'
st.frames = 80
r = bpy.ops.sewing.drape(simulate=True)
print('drape', r)
g = bpy.data.objects[st.garment_name]
deps = bpy.context.evaluated_depsgraph_get()
ev = g.evaluated_get(deps)
me = ev.to_mesh()
co = [g.matrix_world @ v.co for v in me.vertices]
loose = {tuple(sorted(e.vertices)) for e in g.data.edges}
face_edges = {tuple(sorted(k)) for p in g.data.polygons for k in p.edge_keys}
seam_edges = loose - face_edges
gaps = [(co[i] - co[j]).length for i, j in seam_edges]
start = [(g.data.vertices[i].co - g.data.vertices[j].co).length for i, j in seam_edges]
zs = [p.z for p in co]
print(f'verts {len(co)}, sewing edges {len(seam_edges)}')
print(f'seam gap at start: mean {sum(start)/len(start):.4f} max {max(start):.4f}')
print(f'seam gap at end:   mean {sum(gaps)/len(gaps):.4f} max {max(gaps):.4f}')
print(f'z range {min(zs):.3f}..{max(zs):.3f} (waist {waist:.3f}); x {min(p.x for p in co):.3f}..{max(p.x for p in co):.3f}'
      f' y {min(p.y for p in co):.3f}..{max(p.y for p in co):.3f}')
ev.to_mesh_clear()
ok = max(gaps) < 0.02 and min(zs) < waist - 0.35 and max(zs) < waist + 0.05 and all(abs(p.x) < 0.6 and abs(p.y) < 0.6 for p in co)
print('PASS' if ok else 'FAIL')

bpy.ops.sewing.freeze()
print('frozen:', len(g.data.vertices), 'verts', len(g.data.edges), 'edges', g.get('sewing_frozen'))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(S, 'skirt_test.blend'))

# pictures: front three-quarter and side, workbench
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'
sc.display.shading.color_type = 'OBJECT'
for o in bpy.data.objects:
    if o.type == 'MESH':
        o.color = (0.85, 0.75, 0.65, 1) if o.name in ('Skin', 'Face') else (0.35, 0.55, 0.8, 1)
sc.render.resolution_x, sc.render.resolution_y = 600, 900
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 1.9
for name, ang in (('front', 60), ('side', 0), ('board', None)):
    if ang is None:
        cam.location = (1.4, -4, 0.9)
        cam.rotation_euler = (math.pi / 2, 0, 0)
        cam.data.ortho_scale = 1.9
    else:
        r = 4
        a = math.radians(ang)
        cam.location = (r * math.cos(a), r * math.sin(a), 0.85)
        cam.rotation_euler = (math.pi / 2, 0, a + math.pi / 2)
    sc.render.filepath = os.path.join(S, f'skirt_{name}.png')
    bpy.ops.render.render(write_still=True)
