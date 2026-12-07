# A base body's builds as shape keys: each pushes the skin out along its (smooth) normals by an amount per bone,
# blended by the skin's own weights, so it swells by region and the joints stay smooth. `bake` puts a build into the
# body itself (Jan: "shes also too thin tbh") instead of leaving it a key.
#   blender -b <body.blend> -P tools/blender/base-build.py -- <out.blend> <build> [bake factor]
import bpy, sys
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
out, build = argv[0], argv[1]
bake = float(argv[2]) if len(argv) > 2 else None

# metres outward at full strength, by bone (both sides where named without side); bones not named don't move
BUILDS = {
    'thicker': {'UpperLeg': 0.012, 'LowerLeg': 0.007, 'Hips': 0.009, 'Spine': 0.006, 'Chest': 0.005,
                'UpperChest': 0.004, 'Neck': 0.004, 'Shoulder': 0.005, 'UpperArm': 0.008, 'LowerArm': 0.005},
}
amounts = BUILDS[build]

body = bpy.data.objects['Body']
me = body.data
names = {g.index: g.name for g in body.vertex_groups}
def amount(gname):
    part = gname.replace('J_Bip_', '').split('_', 1)[-1]  # C_Hips -> Hips, L_UpperArm -> UpperArm
    return amounts.get(part, 0.0)

# smooth normals: the export's own (corner normals averaged per vertex), not the bumpy faces'
n = np.zeros((len(me.vertices), 3))
for loop in me.loops:
    n[loop.vertex_index] += np.array(loop.normal)
n /= np.linalg.norm(n, axis=1, keepdims=True).clip(1e-9)

push = np.zeros(len(me.vertices))
for v in me.vertices:
    t = sum(g.weight for g in v.groups if g.weight > 0)
    if t:
        push[v.index] = sum(g.weight * amount(names[g.group]) for g in v.groups if g.weight > 0) / t
co = np.array([v.co[:] for v in me.vertices])
target = co + n * push[:, None]

if bake is not None:
    new = co + (target - co) * bake
    for v, c in zip(me.vertices, new):
        v.co = c
    print(f'{build} baked in at {bake}: up to {push.max() * bake * 1000:.1f} mm out')
else:
    if not me.shape_keys:
        body.shape_key_add(name='Basis')
    k = body.shape_key_add(name=build, from_mix=False)
    for i, c in enumerate(target):
        k.data[i].co = c
    print(f'{build} added as a shape key: up to {push.max() * 1000:.1f} mm out')
bpy.ops.wm.save_as_mainfile(filepath=out)
