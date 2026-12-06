# A hairstyle (hair-build.py's, on its body's file) exported as a plain glb at rest for tools/fig3d-vrm.py, as
# base-export.py exports a body: turned to face as VRM 0 faces. By default the hair alone on the body's skeleton (a
# wardrobe piece: its mesh, its J_Sec_Hair chains); `body` keeps the body too (a body wearing it, to look at in the
# game). Beside the glb, <out>.springs.json: the hair's chains as spring bones and the colliders they keep off
# (spheres on the head, the back, the hips, the arms and the thighs, fitted to this body), in glTF's terms, which
# fig3d-vrm.py writes into the VRM.
#   blender -b <body-hair.blend> -P tools/blender/hair-export.py -- <out.glb> [body] [skin] [springs]
# (skin: the body a plain skin colour, not the sculpt's grey, to see the hair on her as she'll look: Jan, "give them
# all skin colour? So i can see how natural it looks"; the file itself is left grey)
# (springs: only with `springs`; the fight turns hair chains itself, src/ui/realtime/fig3d/hair.ts)
import bpy, sys, json, math
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
out = argv[0]
with_body = 'body' in argv[1:]
# (spring bones only if asked: the fight turns the hair's chains itself, within limits springs can't keep: hair.ts)
with_springs = 'springs' in argv[1:]
SKIN = (0.879, 0.611, 0.457, 1)  # (linear; sRGB 241, 205, 180: a warm light skin)
if 'skin' in argv[1:]:
    for m in bpy.data.objects['Body'].data.materials:
        n = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m and m.node_tree else None
        if n and not n.inputs['Base Color'].links:
            n.inputs['Base Color'].default_value = SKIN

arm, body, hair = bpy.data.objects['Armature'], bpy.data.objects['Body'], bpy.data.objects['Hair']
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()

# --- colliders, fitted to the body at rest (Blender's terms, the body facing -Y), before it is turned
dg = bpy.context.evaluated_depsgraph_get()
be = body.evaluated_get(dg)
m = be.to_mesh()
bvh = BVHTree.FromPolygons([be.matrix_world @ v.co for v in m.vertices], [p.vertices[:] for p in m.polygons])
be.to_mesh_clear()
W = arm.matrix_world
B = lambda n: arm.data.bones[n]
head_at = lambda n: W @ B(n).head_local
mid = lambda n: (W @ B(n).head_local).lerp(W @ B(n).tail_local, 0.5)


def back(x, z):
    hit = bvh.ray_cast(Vector((x, 0.6, z)), Vector((0, -1, 0)), 1.2)[0]
    return hit.y if hit is not None else None


def flush(bone, x, z, r):
    """A sphere of radius r whose back is the body's back at (x, z): inside the body, its back surface on the skin."""
    y = back(x, z)
    return (bone, Vector((x, (y if y is not None else head_at(bone).y) - r, z)), r)


g = body.vertex_groups['J_Bip_C_Head'].index
hp = [body.matrix_world @ v.co for v in body.data.vertices if any(e.group == g and e.weight > 0.5 for e in v.groups)]
hc = sum(hp, Vector()) / len(hp)
hr = max((p - hc).length for p in hp) * 0.8
spheres = [('J_Bip_C_Head', hc, hr), ('J_Bip_C_Neck', mid('J_Bip_C_Neck'), 0.045)]
for n, r in (('J_Bip_C_UpperChest', 0.075), ('J_Bip_C_Chest', 0.08), ('J_Bip_C_Spine', 0.08)):
    z = mid(n).z
    spheres += [flush(n, 0, z, r)] + [flush(n, s * 0.06, z, r * 0.85) for s in (1, -1)]
# the hips, the seat at its fullest
zs = [head_at('J_Bip_C_Hips').z - 0.12 + 0.02 * k for k in range(8)]
zb = max(zs, key=lambda z: back(0.07, z) or -1)
spheres += [flush('J_Bip_C_Hips', s * 0.075, zb, 0.085) for s in (1, -1)]
for s in ('L', 'R'):
    spheres += [(f'J_Bip_{s}_UpperArm', mid(f'J_Bip_{s}_UpperArm'), 0.045),
                (f'J_Bip_{s}_LowerArm', mid(f'J_Bip_{s}_LowerArm'), 0.035),
                (f'J_Bip_{s}_UpperLeg', (W @ B(f'J_Bip_{s}_UpperLeg').head_local).lerp(W @ B(f'J_Bip_{s}_UpperLeg').tail_local, 0.3), 0.075)]

# --- turned to face as VRM 0 faces, and exported
turn = Matrix.Rotation(math.pi, 4, 'Z')
keep = [arm, hair] + ([body] if with_body else [])
arm.matrix_world = turn @ arm.matrix_world
for o in keep:  # (a hidden object can't be selected, and an unselected skeleton isn't exported)
    o.hide_set(False)
    o.hide_viewport = False
for o in bpy.data.objects:
    o.select_set(o in keep)
bpy.context.view_layer.objects.active = arm
with bpy.context.temp_override(object=arm, active_object=arm, selected_objects=keep, selected_editable_objects=keep):
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_skins=True,
                          export_morph=True, export_yup=True, export_cameras=False, export_lights=False,
                          use_selection=True)


def gl(v):  # Blender's world (turned) to glTF's: +Y up, -Z forward
    return [v.x, v.z, -v.y]


W = arm.matrix_world
cols = []
for n, c, r in spheres:
    c = turn @ c
    h = W @ arm.data.bones[n].head_local  # the node's place; fig3d-vrm.py leaves every bone unturned at rest
    cols.append({'bone': n, 'offset': [round(x, 5) for x in gl(c - h)], 'radius': round(r, 4)})
roots = sorted(b.name for b in arm.data.bones if b.name.startswith('J_Sec_Hair') and not b.parent.name.startswith('J_Sec'))
import os
sp_path = out.rsplit('.', 1)[0] + '.springs.json'
if not with_springs:
    if os.path.exists(sp_path):
        os.remove(sp_path)
    print(f'exported {out} ({"body and " if with_body else ""}hair): {len(roots)} chains, no spring bones')
    raise SystemExit
with open(sp_path, 'w') as f:
    json.dump({'springs': [{'comment': hair.get('hair_style', 'Hair'), 'roots': roots}], 'colliders': cols}, f, indent=1)
print(f'exported {out} ({"body and " if with_body else ""}hair): {len(roots)} chains, {len(cols)} colliders')
