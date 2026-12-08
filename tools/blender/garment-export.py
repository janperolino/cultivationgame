# A rigged garment exported without the body: the skeleton and the garment's mesh at rest, facing Blender's front
# (glTF's +Z, VRM 1.0's), as base-export.py does a body, for tools/fig3d-vrm.py to make a VRM the wardrobe reads (R5.8's wardrobe.ts
# binds a piece's meshes to the wearer's bones of the same names and picks a piece by fragments of its materials'
# names: <Name>_<Part>_CLOTH).
#   blender -b <garment.blend> -P tools/blender/garment-export.py -- <out.glb> [body]
# (`body`: the body wearing it, one file, to look at and to try in the game with its springs running: the wardrobe
# doesn't bind a piece's spring bones yet)
#   python tools/fig3d-vrm.py <out.glb> public/fig3d/<garment>.vrm <garment>
# A garment with spring bones (its armature's `springs`, from garment-springs.py or garment-rig-<name>.py) gets
# <out>.springs.json beside the glb: its chains' roots and settings, and the collider spheres as offsets from their
# bones in glTF's terms (+Y up, +Z forward; fig3d-vrm.py leaves every bone unturned at rest), with any other keys a
# collider carries (its `sets`), which fig3d-vrm.py writes into the VRM.
# A garment from garment-bind.py (R5.12; its armature's `cloth`) carries its swing map in the glb as the vertex
# attribute _CLOTH (0 follows the skin, 1 swings freely), and gets <out>.sim.json beside it: the solver's coarse copy
# (`<Name>_SIM`, never in the glb) at rest in glTF's terms, its triangles, its four bones and weights a point, its
# swing map, and the garment's numbers (`maxDistanceCm`). The game binds the fine mesh to it when it loads (R5.13).
import bpy, sys, math, json, os
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
out = os.path.abspath(argv[0])
with_body = 'body' in argv[1:]          # `body`: the body wearing it, one file to look at
arm = bpy.data.objects['Armature']
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
if not with_body: bpy.data.objects.remove(bpy.data.objects['Body'])
worn = [o for o in bpy.data.objects if o.type == 'MESH' and (o.parent is arm or o.name == 'Body')]
spec = json.loads(arm['springs']) if 'springs' in arm else None
cloth = json.loads(arm['cloth']) if 'cloth' in arm else None
sim = bpy.data.objects.get(cloth['sim']) if cloth else None
rest_heads = {b.name: arm.matrix_world @ b.head_local for b in arm.data.bones}
for o in worn:  # parented with the armature's inverse: keep where they are, then apply all together
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
if sim:   # applied with the rest, then read out below; not selected for the glb
    sim.parent = None
objs = [arm] + worn + ([sim] if sim else [])
with bpy.context.temp_override(object=arm, active_object=arm, selected_objects=objs, selected_editable_objects=objs):
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
for o in worn:
    o.parent = arm; o.matrix_parent_inverse.identity()
objs = [o for o in objs if o is not sim]
# the swing map as Jan left it: Weight Paint edits the `cloth` group, so the attribute and the solver copy are
# refreshed from it here rather than trusted from the bind
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc
fine = []
for o in worn:
    vg = o.vertex_groups.get('cloth')
    if vg is None: continue
    vals = []
    for v in o.data.vertices:
        vals.append(next((x.weight for x in v.groups if x.group == vg.index), 0.0))
    at = o.data.attributes.get('_CLOTH') or o.data.attributes.new('_CLOTH', 'FLOAT', 'POINT')
    at.data.foreach_set('value', vals)
    fine.append((o, vals))
if sim and fine:
    o, vals = fine[0]
    tris = [tuple(p.vertices) for p in o.data.polygons]
    co = [o.matrix_world @ v.co for v in o.data.vertices]
    tree = BVHTree.FromPolygons(co, tris)
    svg = sim.vertex_groups['cloth']
    for v in sim.data.vertices:
        q, _, fi, _ = tree.find_nearest(sim.matrix_world @ v.co)
        c = sum(vals[i] * w for i, w in zip(tris[fi], poly_3d_calc([co[i] for i in tris[fi]], q)))
        svg.add([v.index], min(max(c, 0.0), 1.0), 'REPLACE')
for o in objs:            # a hidden object can't be selected, and use_selection then drops it (the armature, hidden
    o.hide_set(False)     # by hand in the red gown's file, left the glb with no skeleton)
for o in bpy.data.objects:
    o.select_set(o in objs)
assert arm.select_get(), 'the armature could not be selected for the export'
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_skins=True,
                          export_morph=True, export_yup=True, export_cameras=False, export_lights=False,
                          export_attributes=True, use_selection=True)
print('exported', out, [o.name for o in worn])
sp_path = out.rsplit('.', 1)[0] + '.springs.json'
if spec:
    gl = lambda v: [round(v.x, 5), round(v.z, 5), round(-v.y, 5)]   # Blender's world to glTF's
    cols = [{**{k: v for k, v in c.items() if k != 'center'},
             'offset': gl(Vector(c['center']) - rest_heads[c['bone']])} for c in spec['colliders']]
    json.dump({'springs': spec['springs'], 'colliders': cols}, open(sp_path, 'w'), indent=1)
    print('springs:', sp_path, len(spec['springs']), 'groups,', len(cols), 'colliders')
elif os.path.exists(sp_path):
    os.remove(sp_path)
sim_path = out.rsplit('.', 1)[0] + '.sim.json'
if sim:
    gl = lambda v: [round(v.x, 5), round(v.z, 5), round(-v.y, 5)]
    names = {gr.index: gr.name for gr in sim.vertex_groups}
    cg = sim.vertex_groups['cloth'].index
    pts = []
    for v in sim.data.vertices:
        ws = sorted(((names[x.group], x.weight) for x in v.groups if x.group != cg and x.weight > 0),
                    key=lambda t: -t[1])[:4]
        c = next((x.weight for x in v.groups if x.group == cg), 0.0)
        pts.append({'p': gl(sim.matrix_world @ v.co), 'j': [k for k, _ in ws], 'w': [round(x, 4) for _, x in ws],
                    'c': round(c, 4)})
    json.dump({'garment': worn[0].name if worn else '', 'maxDistanceCm': cloth['maxDistanceCm'],
               'points': pts, 'triangles': [list(p.vertices) for p in sim.data.polygons]},
              open(sim_path, 'w'))
    print('solver copy:', sim_path, len(pts), 'points,', len(sim.data.polygons), 'triangles')
elif os.path.exists(sim_path):
    os.remove(sim_path)
