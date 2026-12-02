# R4.1, the figure in 3D (plan.md): one outfit doing one action, rendered straight down into transparent frames.
# Run by tools/figure.ts, never by hand:
#   blender -b --factory-startup -P tools/blender/figure.py -- <outfit.json> <action> <out dir> [still frame]
# Everything is built from numbers: Quaternius's base body (CC0) moved by his animation library (CC0, the same
# 65-bone skeleton), the clothes made here as meshes (the robe a bell pinned at the waist, each sleeve a bag pinned
# along its arm) and folded by Blender's cloth simulation through the action, an orthographic camera looking down,
# the light from above and a little top-left. The sources live in art/source/3d/ (not committed; README there).
import bpy, bmesh, json, math, os, sys
from mathutils import Vector, Matrix

ARGV = sys.argv[sys.argv.index('--') + 1:]
OUTFIT = json.load(open(ARGV[0], encoding='utf-8'))
ACTION = ARGV[1]
OUT = ARGV[2]
STILL = int(ARGV[3]) if len(ARGV) > 3 else None
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'art', 'source', '3d')
UAL = os.path.join(SRC, 'ual', 'Universal Animation Library[Standard]', 'Unreal-Godot', 'UAL1_Standard.glb')
UBC = os.path.join(SRC, 'ubc', 'Universal Base Characters[Standard]')

# The actions: the library's clip, how it plays (a loop, or a one-shot over the idle), every how-many source frames
# (30 fps) one is rendered, and the pre-roll in which the cloth settles from the rest pose.
ACTIONS = {
    'idle': {'clip': 'Idle_Loop', 'loop': True, 'step': 3},
    'run': {'clip': 'Jog_Fwd_Loop', 'loop': True, 'step': 2},
    'punch': {'clip': 'Punch_Jab', 'loop': False, 'step': 2},
}
SIZE = 320          # px a frame, square
VIEW = 2.6          # m across a frame
PREROLL = 24        # frames blending from the rest pose into the action

A = ACTIONS[ACTION]
C = OUTFIT['colors']


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_gltf(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def material(name, rgb, rough=0.75, sheen=0.0, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if 'Sheen Weight' in p.inputs:
        p.inputs['Sheen Weight'].default_value = sheen
    return m


def embroidered(m, gold_rgb, band, scale=9.0):
    """Gold embroidery (a swirled wave) on a cloth, in the band of its own height from the bottom (0 to 1 of it),
    following the cloth as it folds (the generated coordinates of the unfolded mesh)."""
    nt = m.node_tree
    p = nt.nodes.get('Principled BSDF')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    wave = nt.nodes.new('ShaderNodeTexWave')
    wave.inputs['Scale'].default_value = scale
    wave.inputs['Distortion'].default_value = 7
    wave.inputs['Detail'].default_value = 3
    nt.links.new(tc.outputs['Generated'], wave.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.72
    ramp.color_ramp.elements[1].position = 0.8
    nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
    within = nt.nodes.new('ShaderNodeMapRange')
    within.inputs['From Min'].default_value = band
    within.inputs['From Max'].default_value = band * 0.6
    nt.links.new(sep.outputs['Z'], within.inputs['Value'])
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    nt.links.new(ramp.outputs['Color'], mul.inputs[0])
    nt.links.new(within.outputs['Result'], mul.inputs[1])
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = p.inputs['Base Color'].default_value[:]
    mix.inputs['B'].default_value = (*gold_rgb, 1)
    nt.links.new(mul.outputs['Value'], mix.inputs['Factor'])
    nt.links.new(mix.outputs['Result'], p.inputs['Base Color'])
    metal = nt.nodes.new('ShaderNodeMath')
    metal.operation = 'MULTIPLY'
    metal.inputs[1].default_value = 0.8
    nt.links.new(mul.outputs['Value'], metal.inputs[0])
    nt.links.new(metal.outputs['Value'], p.inputs['Metallic'])


# ---- the body and its clips -------------------------------------------------------------------------------------
clear()
lib = import_gltf(UAL)
clips = {a.name: a for a in bpy.data.actions}
for a in clips.values():
    a.use_fake_user = True
for o in lib:
    bpy.data.objects.remove(o, do_unlink=True)

body_objs = import_gltf(os.path.join(UBC, 'Base Characters', 'Godot - UE', OUTFIT['body'] + '.gltf'))
arm = next(o for o in body_objs if o.type == 'ARMATURE')
for o in body_objs:
    if o.type == 'MESH' and o.name.startswith('Icosphere'):
        bpy.data.objects.remove(o, do_unlink=True)
body = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))

# The pack's lighter skin.
for m in body.data.materials:
    for n in (m.node_tree.nodes if m.node_tree else []):
        if n.type == 'TEX_IMAGE' and n.image and 'Dark' in n.image.name:
            light = os.path.join(UBC, 'Base Characters', 'Textures', 'T_Superhero_Male_Ligh.png')
            if os.path.exists(light):
                n.image = bpy.data.images.load(light)

# Face the figure up the frame (+Y): glTF bodies face -Y in Blender.
arm.rotation_mode = 'XYZ'
arm.rotation_euler.z += math.pi
bpy.context.view_layer.update()


def bone_head(name):
    return arm.matrix_world @ arm.data.bones[name].head_local


def bone_tail(name):
    return arm.matrix_world @ arm.data.bones[name].tail_local


# ---- the hair: the pack's long hair on the head bone, a topknot and a crown ---------------------------------------
hair = import_gltf(os.path.join(UBC, 'Hairstyles', 'Origin at 0', 'glTF (Godot)', OUTFIT['hair'] + '.gltf'))
hair_mat = material('hair', C['hair'], rough=0.5)
head = bone_head('Head')
neck_z = bone_head('neck_01').z
head_top = max((body.matrix_world @ v.co).z for v in body.data.vertices)
for o in hair:
    if o.type != 'MESH':
        continue
    o.data.materials.clear()
    o.data.materials.append(hair_mat)
    o.rotation_euler.z += math.pi
    o.location.rotate(Matrix.Rotation(math.pi, 4, 'Z'))
bpy.context.view_layer.update()


def on_bone(o, bone):
    mw = o.matrix_world.copy()
    o.parent = arm
    o.parent_type = 'BONE'
    o.parent_bone = bone
    bpy.context.view_layer.update()
    o.matrix_world = mw


for o in hair:
    if o.type == 'MESH':
        on_bone(o, 'Head')

# A cap of hair over the skull, so the crown reads black from above (the pack's hair leaves the parting bare).
skull = [body.matrix_world @ v.co for v in body.data.vertices if (body.matrix_world @ v.co).z > neck_z + 0.08]
lo = Vector((min(p.x for p in skull), min(p.y for p in skull), min(p.z for p in skull)))
hi = Vector((max(p.x for p in skull), max(p.y for p in skull), max(p.z for p in skull)))
mid = (lo + hi) / 2
bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(mid.x, mid.y - 0.012, mid.z + 0.012))
cap = bpy.context.object
cap.scale = ((hi.x - lo.x) / 2 * 1.08, (hi.y - lo.y) / 2 * 1.04, (hi.z - lo.z) / 2 * 1.04)
cap.data.materials.append(hair_mat)
bpy.ops.object.shade_smooth()
on_bone(cap, 'Head')

gold = material('gold', C['gold'], rough=0.3, metal=0.9)
knot_z = head_top + OUTFIT['topknot'] * 0.3
bpy.ops.mesh.primitive_uv_sphere_add(radius=OUTFIT['topknot'], location=(head.x, head.y - 0.01, knot_z))
knot = bpy.context.object
knot.data.materials.append(hair_mat)
bpy.ops.object.shade_smooth()
cr, ch = OUTFIT['crown']
bpy.ops.mesh.primitive_cylinder_add(radius=cr, depth=ch, vertices=16, location=(head.x, head.y - 0.01, knot_z + OUTFIT['topknot'] * 0.5))
crown = bpy.context.object
crown.scale.y = 1.6
crown.data.materials.append(gold)
bpy.ops.mesh.primitive_cylinder_add(radius=0.006, depth=0.2, vertices=8, location=(head.x, head.y - 0.01, knot_z + 0.03), rotation=(0, math.pi / 2, 0))
pin = bpy.context.object
pin.data.materials.append(gold)
for o in (knot, crown, pin):
    on_bone(o, 'Head')


# ---- the clothes ---------------------------------------------------------------------------------------------------
def skinned(o, groups):
    """An object bent by the skeleton (its vertex groups named as bones)."""
    o.parent = arm
    o.matrix_parent_inverse = arm.matrix_world.inverted()
    m = o.modifiers.new('arm', 'ARMATURE')
    m.object = arm
    return m


def cloth(o, pin_group, mass=0.25, tension=12, bend=0.4, shrink=0.0):
    m = o.modifiers.new('cloth', 'CLOTH')
    s = m.settings
    s.quality = 7
    s.mass = mass
    s.tension_stiffness = tension
    s.compression_stiffness = tension
    s.shear_stiffness = tension * 0.5
    s.bending_stiffness = bend
    s.air_damping = 1.5
    s.vertex_group_mass = pin_group
    s.pin_stiffness = 2
    s.shrink_min = shrink
    cs = m.collision_settings
    cs.distance_min = 0.008
    cs.use_self_collision = False
    cs.collision_quality = 3
    return m


# The upper garment: the body's own skin, pushed out a little, from the waist to the wrists and the neck.
pelvis = bone_head('pelvis')
neck = bone_head('neck_01')
waist_z = pelvis.z + 0.06
upper = body.copy()
upper.data = body.data.copy()
upper.name = 'upper'
bpy.context.collection.objects.link(upper)
bm = bmesh.new()
bm.from_mesh(upper.data)
mw = body.matrix_world
hl, hr = bone_head('hand_l'), bone_head('hand_r')
kill = []
for v in bm.verts:
    w = mw @ v.co
    if w.z < waist_z - 0.12 or w.z > neck.z + 0.02:
        kill.append(v)
    elif abs(w.x) > abs(hl.x) - 0.02:
        kill.append(v)
bmesh.ops.delete(bm, geom=kill, context='VERTS')
bm.to_mesh(upper.data)
bm.free()
robe_mat = material('robe', C['robe'], rough=0.8, sheen=0.5)
inner_mat = material('inner', C['inner'], rough=0.8, sheen=0.5)
sleeve_mat = material('sleeve', C['sleeve'], rough=0.8, sheen=0.5)
trim_mat = material('trim', C['trim'], rough=0.6, sheen=0.3)
band_mat = material('band', C['gold'], rough=0.35, metal=0.85)
embroidered(robe_mat, C['gold'], R_EMB := OUTFIT['robe'].get('embroidery', 0.3))
embroidered(sleeve_mat, C['gold'], 0.25, scale=6.0)
upper.data.materials.clear()
upper.data.materials.append(inner_mat)
disp = upper.modifiers.new('out', 'DISPLACE')
disp.strength = 0.018
disp.mid_level = 0
upper.modifiers.move(upper.modifiers.find('out'), 0)

# Trousers and boots under the robe: the body's legs, pushed out a little, the boots below the ankle.
lower = body.copy()
lower.data = body.data.copy()
lower.name = 'lower'
bpy.context.collection.objects.link(lower)
ankle_z = bone_head('foot_l').z + 0.03
bm = bmesh.new()
bm.from_mesh(lower.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if (mw @ v.co).z > waist_z], context='VERTS')
bm.to_mesh(lower.data)
bm.free()
lower.data.materials.clear()
lower.data.materials.append(material('trousers', C.get('trousers', [0.16, 0.17, 0.2]), rough=0.85))
lower.data.materials.append(material('boots', C.get('boots', [0.04, 0.035, 0.035]), rough=0.5))
for p in lower.data.polygons:
    p.material_index = 1 if (mw @ lower.data.vertices[p.vertices[0]].co).z < ankle_z else 0
d2 = lower.modifiers.new('out', 'DISPLACE')
d2.strength = 0.012
d2.mid_level = 0
lower.modifiers.move(lower.modifiers.find('out'), 0)

# A sash round the waist.
bpy.ops.mesh.primitive_torus_add(major_radius=0.165, minor_radius=0.035, location=(pelvis.x, pelvis.y, waist_z))
sash = bpy.context.object
sash.scale = (1, 0.8, 0.9)
sash.data.materials.append(material('sash', C['sash'], rough=0.6, sheen=0.3))
on_bone(sash, 'pelvis')


def tube(name, rings, segments, ring_at):
    """A tube of rings: ring_at(i, j) gives ring i's vertex j in world space; returns the object and rows of verts."""
    bm = bmesh.new()
    rows = []
    for i in range(rings):
        rows.append([bm.verts.new(ring_at(i, j)) for j in range(segments)])
    for i in range(rings - 1):
        for j in range(segments):
            k = (j + 1) % segments
            bm.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


# The robe: a bell from the waist to the ankles, pinned round the top.
R = OUTFIT['robe']
nr, ns = R['rings'], R['segments']
top_z, bot_z = waist_z, 0.05


def robe_at(i, j):
    t = i / (nr - 1)
    a = 2 * math.pi * j / ns
    ease = t ** R.get('flare', 1.0)
    sa = math.sin(a)  # + toward the front (+Y)
    side, front, back = R['bottom'][0], R['bottom'][1], R.get('back', R['bottom'][1])
    reach = front if sa > 0 else back
    rx = R['top'][0] + (side - R['top'][0]) * ease
    ry = R['top'][1] + (reach - R['top'][1]) * ease
    return Vector((pelvis.x + rx * math.cos(a), pelvis.y + ry * sa, top_z + (bot_z - top_z) * t))


robe = tube('robe', nr, ns, robe_at)
robe.data.materials.append(robe_mat)
robe.data.materials.append(trim_mat)
robe.data.materials.append(band_mat)
for p in robe.data.polygons:
    zc = sum(robe.data.vertices[v].co.z for v in p.vertices) / len(p.vertices)
    p.material_index = 1 if zc < bot_z + R['hem'] else 2 if zc < bot_z + R['hem'] + 0.025 else 0
    p.use_smooth = True
# Skinned as a skirt: each vertex follows the pelvis at the waist and, further down, the thigh it sits nearer (both
# where it hangs between them), so a stride carries the robe; the pin fades from the waist to the hem, and the cloth
# folds and swings what the pin lets go.
g_pin = robe.vertex_groups.new(name='pin')
g_pel = robe.vertex_groups.new(name='pelvis')
g_tl = robe.vertex_groups.new(name='thigh_l')
g_tr = robe.vertex_groups.new(name='thigh_r')
tl, tr = bone_head('thigh_l'), bone_head('thigh_r')
for i in range(nr):
    t = i / (nr - 1)
    for j in range(ns):
        vi = i * ns + j
        co = robe.data.vertices[vi].co
        g_pin.add([vi], 1.0 if i == 0 else max(R.get('pinHem', 0.12), (1 - t) ** 1.6), 'REPLACE')
        leg = min(1.0, t * 1.6) * R.get('legs', 0.85)
        dl = (Vector((co.x, co.y)) - Vector((tl.x, tl.y))).length
        dr = (Vector((co.x, co.y)) - Vector((tr.x, tr.y))).length
        k = dr / (dl + dr) if dl + dr > 0 else 0.5  # 1 at the left thigh
        k = min(1.0, max(0.0, (k - 0.5) * 2.2 + 0.5))
        g_pel.add([vi], 1 - leg, 'REPLACE')
        if leg > 0:
            g_tl.add([vi], leg * k, 'REPLACE')
            g_tr.add([vi], leg * (1 - k), 'REPLACE')
skinned(robe, None)
robe_cloth = cloth(robe, 'pin', mass=0.3, tension=12, bend=R.get('bend', 0.3))
robe_cloth.settings.pin_stiffness = 0.6
robe_cloth.collision_settings.use_self_collision = True
robe_cloth.collision_settings.self_distance_min = 0.006


# The sleeves: a bag round each arm, its top pinned along the arm, its bottom hanging, past the wrist a cuff.
S = OUTFIT['sleeve']
sleeves = []
for side in ('l', 'r'):
    sh = bone_head('upperarm_' + side)
    wr = bone_head('hand_' + side)
    el = bone_head('lowerarm_' + side)
    axis = (wr - sh)
    length = axis.length * (1 + S['past'])
    d = axis.normalized()
    up = Vector((0, 0, 1))
    fw = d.cross(up).normalized()
    nr2, ns2 = S['rings'], S['segments']

    def sleeve_at(i, j, sh=sh, d=d, fw=fw, length=length):
        t = i / (nr2 - 1)
        a = 2 * math.pi * j / ns2
        r = S['shoulder'] + (S['cuff'] - S['shoulder']) * t ** 0.7
        c = sh + d * (length * t) - up * (r * S['droop'] * t)
        return c + up * (r * math.cos(a)) + fw * (r * math.sin(a))

    o = tube('sleeve_' + side, nr2, ns2, sleeve_at)
    o.data.materials.append(sleeve_mat)
    o.data.materials.append(trim_mat)
    for p in o.data.polygons:
        p.use_smooth = True
        p.material_index = 1 if min(p.vertices) >= (nr2 - 2) * ns2 else 0
    gp = o.vertex_groups.new(name='pin')
    gu = o.vertex_groups.new(name='upperarm_' + side)
    gl = o.vertex_groups.new(name='lowerarm_' + side)
    gc = o.vertex_groups.new(name='clavicle_' + side)
    split = (el - sh).length / length
    for i in range(nr2):
        t = i / (nr2 - 1)
        for j in range(ns2):
            vi = i * ns2 + j
            a = 2 * math.pi * j / ns2
            topness = math.cos(a)  # 1 on top of the arm, -1 underneath
            if i == 0:
                gp.add([vi], 1.0, 'REPLACE')
            elif t <= 1 / (1 + S['past']):
                gp.add([vi], 0.25 + 0.5 * max(0.0, topness), 'REPLACE')
            else:
                gp.add([vi], 0.1, 'REPLACE')
            if t < split * 0.15:
                gc.add([vi], 1.0, 'REPLACE')
            elif t < split:
                gu.add([vi], 1.0, 'REPLACE')
            else:
                k = min(1.0, (t - split) / 0.15)
                gl.add([vi], k, 'REPLACE')
                gu.add([vi], 1 - k, 'REPLACE')
    skinned(o, None)
    cloth(o, 'pin', mass=0.15, tension=10, bend=S.get('bend', 0.2)).settings.pin_stiffness = 0.8
    sleeves.append(o)

# Ribbons: two light strips off the back of the shoulders, pinned at the top, trailing as they will.
RB = OUTFIT.get('ribbons')
if RB:
    rib_mat = material('ribbon', C.get('ribbon', C['trim']), rough=0.5, sheen=0.6)
    for side in ('l', 'r'):
        at = bone_head('lowerarm_' + side)
        base = Vector((at.x, at.y - 0.05, at.z - 0.04))
        n = 16
        bm = bmesh.new()
        rows = [[bm.verts.new(base + Vector((dx, 0, -RB['len'] * i / (n - 1)))) for dx in (-RB['width'] / 2, RB['width'] / 2)]
                for i in range(n)]
        for i in range(n - 1):
            bm.faces.new((rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]))
        me = bpy.data.meshes.new('ribbon_' + side)
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new('ribbon_' + side, me)
        bpy.context.collection.objects.link(o)
        o.data.materials.append(rib_mat)
        gp = o.vertex_groups.new(name='pin')
        gb = o.vertex_groups.new(name='lowerarm_' + side)
        gp.add([0, 1], 1.0, 'REPLACE')
        gb.add(list(range(2 * n)), 1.0, 'REPLACE')
        skinned(o, None)
        rc = cloth(o, 'pin', mass=0.05, tension=6, bend=0.05)
        rc.settings.air_damping = 3
        o.modifiers.new('thick', 'SOLIDIFY').thickness = 0.004
        sleeves.append(o)

# The long hair down the back: a black panel pinned round the back of the head, falling over the robe.
HP = OUTFIT.get('hairPanel')
if HP:
    n, m = 14, 5
    top = Vector((head.x, head.y - 0.1, head_top - 0.06))
    bm = bmesh.new()
    rows = []
    for i in range(n):
        t = i / (n - 1)
        w = HP['width'] * (0.7 + 0.3 * t)
        rows.append([bm.verts.new(top + Vector(((k / (m - 1) - 0.5) * w, -0.04 * t, -HP['len'] * t))) for k in range(m)])
    for i in range(n - 1):
        for k in range(m - 1):
            bm.faces.new((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]))
    me = bpy.data.meshes.new('hairpanel')
    bm.to_mesh(me)
    bm.free()
    hp = bpy.data.objects.new('hairpanel', me)
    bpy.context.collection.objects.link(hp)
    hp.data.materials.append(hair_mat)
    for poly in hp.data.polygons:
        poly.use_smooth = True
    gp = hp.vertex_groups.new(name='pin')
    gh = hp.vertex_groups.new(name='Head')
    gn = hp.vertex_groups.new(name='spine_03')
    for i in range(n):
        for k in range(m):
            vi = i * m + k
            if i < 2:
                gp.add([vi], 1.0, 'REPLACE')
            elif i < 5:
                gp.add([vi], 0.5, 'REPLACE')
            gh.add([vi], max(0.0, 1 - i / 3), 'REPLACE')
            gn.add([vi], min(1.0, i / 3), 'REPLACE')
    skinned(hp, None)
    hc = cloth(hp, 'pin', mass=0.1, tension=10, bend=0.4)
    hp.modifiers.new('thick', 'SOLIDIFY').thickness = 0.01
    sleeves.append(hp)

# The body is what the cloth folds over.
col = body.modifiers.new('collide', 'COLLISION')
body.collision.thickness_outer = 0.012
body.collision.cloth_friction = 5

# ---- the action ------------------------------------------------------------------------------------------------------
clip = clips[A['clip']]
idle = clips['Idle_Loop']
L = int(clip.frame_range[1] - clip.frame_range[0])
arm.animation_data_create()
ad = arm.animation_data


def strip(track_name, action, start, repeat):
    tr = ad.nla_tracks.new()
    tr.name = track_name
    s = tr.strips.new(action.name, int(start), action)
    if hasattr(s, 'action_slot') and action.slots:
        s.action_slot = action.slots[0]
    s.repeat = repeat
    s.extrapolation = 'HOLD'
    return s


if A['loop']:
    base = strip('base', clip, 0, 3 + math.ceil(PREROLL / L))
    base.blend_in = PREROLL
    first = PREROLL + 2 * L
    first += (L - first % L) % L  # start on the loop's own first frame
    frames = list(range(first, first + L, A['step']))
else:
    IL = int(idle.frame_range[1])
    base = strip('base', idle, 0, 3)
    base.blend_in = PREROLL
    hit_at = 2 * IL
    top = strip('punch', clip, hit_at, 1)
    top.blend_in = 3
    top.blend_out = 4
    top.extrapolation = 'NOTHING'
    frames = list(range(hit_at, hit_at + L + 1, A['step']))
end = frames[-1] + 1

scn = bpy.context.scene

# Square the chest to the frame: a clip may stand turned (the idle does), so the figure is turned back by the
# shoulders' mean angle over the frames kept. The fight turns the picture by the facing, so up must mean forward.
def shoulder_angle():
    pl = arm.matrix_world @ arm.pose.bones['upperarm_l'].head
    pr = arm.matrix_world @ arm.pose.bones['upperarm_r'].head
    d = pr - pl
    return math.atan2(d.y, d.x)


ref = shoulder_angle  # sampled below once the strips are in
samples = []
if A['loop']:
    for f in frames[:: max(1, len(frames) // 6)]:
        scn.frame_set(f)
        samples.append(shoulder_angle())
    mean = math.atan2(sum(math.sin(a) for a in samples), sum(math.cos(a) for a in samples))
else:
    # A strike: turned so the hand at its farthest reach drives straight up the frame.
    best = (0, 0.0)
    for f in frames:
        scn.frame_set(f)
        chest = arm.matrix_world @ arm.pose.bones['spine_03'].head
        for side in ('l', 'r'):
            h = arm.matrix_world @ arm.pose.bones['hand_' + side].head
            d = Vector((h.x - chest.x, h.y - chest.y))
            if d.length > best[1]:
                best = (math.atan2(d.y, d.x), d.length)
    mean = best[0] - math.pi / 2
scn.frame_set(0)
arm.rotation_euler.z -= mean
bpy.context.view_layer.update()
print('FIGURE turned by', round(math.degrees(-mean), 1))

scn.frame_start = 0
scn.frame_end = end
scn.render.fps = 30
for o in [robe] + sleeves:
    pc = o.modifiers['cloth'].point_cache
    pc.frame_start = 0
    pc.frame_end = end

# ---- the camera and light ------------------------------------------------------------------------------------------
cam_data = bpy.data.cameras.new('cam')
cam_data.type = 'ORTHO'
cam_data.ortho_scale = VIEW
cam_data.clip_end = 30
cam = bpy.data.objects.new('cam', cam_data)
scn.collection.objects.link(cam)
# Straight down, or tilted back over the shoulders by the outfit's `tilt` (degrees from vertical), as the sheet
# looks: from high up and a little behind, the crown, the back and the robe trailing under it.
tilt = math.radians(OUTFIT.get('tilt', 0))
aim = Vector((pelvis.x, pelvis.y, 0.95))
cam.location = aim + Vector((0, -math.sin(tilt), math.cos(tilt))) * 10
cam.rotation_euler = (tilt, 0, 0)
scn.camera = cam

sun_data = bpy.data.lights.new('sun', 'SUN')
sun_data.energy = 3.2
sun_data.angle = math.radians(8)
sun = bpy.data.objects.new('sun', sun_data)
scn.collection.objects.link(sun)
# From above, leaning in from the top-left of the frame (-x, +y), as R3's sun.
src = Vector((-0.35, 0.35, 1)).normalized()
sun.rotation_euler = src.to_track_quat('Z', 'Y').to_euler()

fill_data = bpy.data.lights.new('fill', 'SUN')
fill_data.energy = 0.6
rim_data = bpy.data.lights.new('rim', 'SUN')
rim_data.energy = 2.2
rim_data.color = (1.0, 0.9, 0.75)
rim = bpy.data.objects.new('rim', rim_data)
scn.collection.objects.link(rim)
rim.rotation_euler = Vector((0.8, -0.8, 0.35)).normalized().to_track_quat('Z', 'Y').to_euler()
fill = bpy.data.objects.new('fill', fill_data)
scn.collection.objects.link(fill)
fill.rotation_euler = Vector((0.4, -0.5, 0.6)).normalized().to_track_quat('Z', 'Y').to_euler()

world = bpy.data.worlds.new('world')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.35, 0.36, 0.4, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6
scn.world = world

scn.render.engine = 'BLENDER_EEVEE'
scn.render.resolution_x = SIZE
scn.render.resolution_y = SIZE
scn.render.film_transparent = True
scn.render.image_settings.file_format = 'PNG'
scn.render.image_settings.color_mode = 'RGBA'
try:
    scn.eevee.taa_render_samples = 32
    scn.eevee.use_shadows = True
except AttributeError:
    pass
scn.view_settings.view_transform = 'AgX'
scn.view_settings.look = 'AgX - Medium High Contrast'
scn.view_settings.exposure = OUTFIT.get('exposure', -0.5)

# ---- simulate in order, render the frames that are kept ------------------------------------------------------------
DEBUG = os.environ.get('FIGURE_DEBUG')  # 'top' or 'side': a bigger look on a dark ground, to work on the clothes
if DEBUG:
    scn.render.resolution_x = scn.render.resolution_y = 512
    scn.render.film_transparent = False
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.02, 0.025, 1)
    if DEBUG == 'side':
        cam.location = (pelvis.x + 10, pelvis.y, 0.95)
        cam.rotation_euler = (math.pi / 2, 0, math.pi / 2)
        cam_data.ortho_scale = 2.2
os.makedirs(OUT, exist_ok=True)
keep = [STILL] if STILL is not None else frames
last = max(keep)
for f in range(0, last + 1):
    scn.frame_set(f)
    if f in keep:
        k = keep.index(f)
        scn.render.filepath = os.path.join(OUT, f'{k:03d}.png')
        bpy.ops.render.render(write_still=True)
json.dump({'action': ACTION, 'frames': len(keep), 'fps': 30 / A['step'], 'loop': A['loop'], 'size': SIZE, 'view': VIEW},
          open(os.path.join(OUT, 'meta.json'), 'w'))
print('FIGURE DONE', ACTION, len(keep))
