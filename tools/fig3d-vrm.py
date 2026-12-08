# A body, a garment or a hairpiece made a VRM 1.0 (VRMC_vrm) from a plain glb with VRoid's J_Bip_* bone names
# (tools/blender/base-export.py, garment-export.py, hair-export.py), so the game reads it with three-vrm, with no VRM
# add-on in Blender and no donor model:
#   - facing +Z, as VRM 1.0 faces (glTF's own forward). An export that faces -Z (the exporters' old way, VRM 0's) is
#     turned round here, found by its left arm lying on -X;
#   - the humanoid: the J_Bip_* bones by a fixed table (bones the glb lacks, the eyes, are left out);
#   - every bone at rest unturned (a node only moved from its parent, never turned). VRM 1.0 doesn't ask for it, our
#     code does: the wardrobe binds a garment to the body's bones with the garment's own inverse binds and reads the
#     skin's normals as its rest normals, shape.ts scales bones along the world's axes, hair.ts turns raw bones. The
#     inverse binds are worked out again to match;
#   - materials as MToon 1.0 (VRMC_materials_mtoon), one of three kinds by name (skin, ..._HAIR, ..._CLOTH) with the
#     glb's colours and pictures. The numbers are the ones the VRM 0 version wrote (VRoid's MToon 0 settings, our
#     shade, no glow, an ink line) put through three-vrm's own 0-to-1 conversion, so the look doesn't move;
#   - the meta (name, author, licence), no expressions, no look-at;
#   - no spring bones, unless a <src>.springs.json lies beside the glb (hair-export.py, garment-export.py): each
#     chain from a root becomes a spring (VRMC_springBone), its joints every bone down the chain plus a tail node 7 cm
#     on (VRM 0 added that tail by itself, VRM 1.0 moves only up to the last joint listed), kept off the colliders it
#     lists (all if none; by index or by named sets). A collider is a sphere, or a capsule if it has a `tail`. A
#     spring may name a `center` bone (its inertia taken in that bone's space, not the world's);
#   - cloth (..._CLOTH) drawn on both sides: a robe's inside shows at its hems and slits (but not cloth with `OneSided`
#     in its name: a sleeve facing out and its lining facing in, garment-sleeve-hang.py);
#   python tools/fig3d-vrm.py <in.glb> <out.vrm> [title]
#   python tools/fig3d-vrm.py art/source/3d/base/female/basebody-f-export.glb public/fig3d/basebody-f.vrm basebody-f
# (the VRM 0 version's donor argument, a .vrm before the output, is accepted and ignored.)
# Needs numpy.
import json, os, struct, sys
import numpy as np

args = sys.argv[1:]
if len(args) >= 3 and args[1].endswith('.vrm') and args[2].endswith('.vrm'):
    args = [args[0]] + args[2:]           # (the old donor argument)
src, out = args[0], args[1]
title = args[2] if len(args) > 2 else os.path.splitext(os.path.basename(out))[0]


def load(path):
    data = open(path, 'rb').read()
    off, gltf, blob = 12, None, b''
    while off < len(data):
        size, k = struct.unpack_from('<I4s', data, off)
        chunk = data[off + 8:off + 8 + size]
        if k == b'JSON':
            gltf = json.loads(chunk.decode('utf8'))
        elif k == b'BIN\x00':
            blob = bytearray(chunk)
        off += 8 + size
    return gltf, blob


g, blob = load(src)
assert 'VRM' not in g.get('extensions', {}) and 'VRMC_vrm' not in g.get('extensions', {}), 'already a VRM: give the glb'
nodes = g['nodes']
byname = {n.get('name'): i for i, n in enumerate(nodes)}


def local(n):
    m = np.eye(4)
    if 'matrix' in n:
        return np.array(n['matrix'], dtype=np.float64).reshape(4, 4).T
    x, y, z, w = n.get('rotation', [0, 0, 0, 1])
    r = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    m[:3, :3] = r * np.array(n.get('scale', [1, 1, 1]))
    m[:3, 3] = n.get('translation', [0, 0, 0])
    return m


parent = {}
for i, n in enumerate(nodes):
    for c in n.get('children', []):
        parent[c] = i


def worlds():
    w = {}

    def of(i):
        if i not in w:
            w[i] = (of(parent[i]) if i in parent else np.eye(4)) @ local(nodes[i])
        return w[i]
    for i in range(len(nodes)):
        of(i)
    return w


world = worlds()

# --- which way it faces: VRoid's names put the left arm on the body's left, +X facing +Z
turn = world[byname['J_Bip_L_UpperArm']][0, 3] < world[byname['J_Bip_R_UpperArm']][0, 3]
R = np.diag([-1.0, 1.0, -1.0, 1.0]) if turn else np.eye(4)      # half a turn about Y

# --- the bones at rest unturned (and turned round to face +Z)
joints = sorted({j for s in g['skins'] for j in s['joints']})
flat = set(joints)
for j in joints:
    p = parent.get(j)
    while p is not None:
        flat.add(p)
        p = parent.get(p)
assert all(np.allclose(world[i][:3, :3], np.eye(3), atol=1e-4) for i in flat if i not in joints), \
    'the armature itself is turned or scaled: apply its transforms in Blender'
meshes_at = [i for i, n in enumerate(nodes) if 'mesh' in n]
assert all('skin' in nodes[i] for i in meshes_at), 'a mesh that is not skinned: not handled'
new_world = {}
for i in flat:
    m = np.eye(4)
    m[:3, 3] = (R @ world[i][:, 3])[:3]
    new_world[i] = m
for i in flat:
    n = nodes[i]
    for k in ('rotation', 'scale', 'matrix'):
        n.pop(k, None)
    t = new_world[i][:3, 3] - (new_world[parent[i]][:3, 3] if parent.get(i) in new_world else 0)
    n['translation'] = [float(x) for x in t]
after = worlds()


def view_of(ai):
    a = g['accessors'][ai]
    v = g['bufferViews'][a['bufferView']]
    return a, v.get('byteOffset', 0) + a.get('byteOffset', 0), v.get('byteStride')


def floats(ai, width):
    a, start, stride = view_of(ai)
    assert a['componentType'] == 5126 and stride in (None, 4 * width), 'interleaved or not float: not handled'
    return start, np.frombuffer(bytes(blob[start:start + 4 * width * a['count']]), dtype=np.float32).reshape(a['count'], width)


# the meshes' vertices turned with the bones (each accessor once: primitives may share them)
done = set()
Rm = R[:3, :3]
for i in meshes_at:
    for pr in g['meshes'][nodes[i]['mesh']]['primitives']:
        for attrs in [pr['attributes']] + pr.get('targets', []):
            for key in ('POSITION', 'NORMAL', 'TANGENT'):
                ai = attrs.get(key)
                if ai is None or ai in done or not turn:
                    continue
                done.add(ai)
                width = 4 if key == 'TANGENT' else 3
                start, arr = floats(ai, width)
                arr = arr.astype(np.float64).copy()
                arr[:, :3] = arr[:, :3] @ Rm.T
                f32 = arr.astype(np.float32).tobytes()
                blob[start:start + len(f32)] = f32
                if key == 'POSITION':
                    a = g['accessors'][ai]
                    a['min'], a['max'] = [float(x) for x in arr.min(0)], [float(x) for x in arr.max(0)]

# inverse binds: a vertex v at rest lands where it did, turned: W'_j IBM'_j B' (R v) = R W_j IBM_j B v
for s in g['skins']:
    a, start, _ = view_of(s['inverseBindMatrices'])
    ibm = np.frombuffer(bytes(blob[start:start + 64 * a['count']]), dtype=np.float32).reshape(a['count'], 4, 4)
    ibm = ibm.transpose(0, 2, 1).astype(np.float64)               # (column-major in the file)
    m_at = next(i for i in meshes_at if g['skins'].index(s) == nodes[i]['skin'])
    B, B2 = world[m_at], after[m_at]
    new = np.stack([np.linalg.inv(new_world[j]) @ R @ world[j] @ ibm[k] @ B @ np.linalg.inv(R) @ np.linalg.inv(B2)
                    for k, j in enumerate(s['joints'])])
    blob[start:start + 64 * len(new)] = new.transpose(0, 2, 1).astype(np.float32).tobytes()

# --- names: the body's mesh is Body (the wardrobe finds it so), the hair's Hair; a garment's (every material of it
# named ..._CLOTH, as garment-springs.py names them) keeps its node's name
for n in nodes:
    if 'mesh' not in n:
        continue
    m = g['meshes'][n['mesh']]
    mats = {g['materials'][p['material']]['name'] for p in m['primitives'] if 'material' in p}
    if mats and all('_CLOTH' in x for x in mats):
        m['name'] = n.get('name') or m.get('name') or 'Cloth'
    else:
        m['name'] = 'Hair' if any('_HAIR' in x for x in mats) else 'Body'
    n['name'] = m['name']

# --- materials as MToon 1.0. VRoid's MToon 0 settings for skin, hair and cloth (cut-out at 0.5, toony 0.9 / hair
# 0.6, shift 0, GI 0.1, rim 0.25 at power 100 lifted 0.1, an outline 0.08 cm wide in world units, none on hair), our
# shade (the colour times 0.8, 0.72, 0.75), no glow, an ink-brown line, all taken through three-vrm's
# VRMMaterialsV0CompatPlugin (colours from gamma, toony and shift re-based, the width from cm), as the VRM 0 file
# was read.
def eotf(c):
    return [float(x) ** 2.2 for x in c]


def lerp(a, b, t):
    return a + (b - a) * t


KIND = {'skin': dict(toony=0.9, outline=0.08), 'hair': dict(toony=0.6, outline=0.0), 'cloth': dict(toony=0.9, outline=0.08)}
for m in g['materials']:
    name = m['name']
    kind = KIND['hair' if '_HAIR' in name else 'cloth' if '_CLOTH' in name else 'skin']
    pbr = m.setdefault('pbrMetallicRoughness', {})
    col = pbr.get('baseColorFactor', [1, 1, 1, 1])
    shift = 0.0
    toony = lerp(kind['toony'], 1, 0.5 + 0.5 * shift)
    tex = pbr.get('baseColorTexture', {}).get('index')
    pbr['baseColorFactor'] = eotf(col[:3]) + [col[3]]
    pbr.pop('metallicFactor', None), pbr.pop('roughnessFactor', None), pbr.pop('metallicRoughnessTexture', None)
    m.pop('normalTexture', None)
    m['emissiveFactor'] = [0, 0, 0]
    m['alphaMode'], m['alphaCutoff'] = 'MASK', 0.5
    # (VRoid's skin and hair cull their backs; so does cloth with `OneSided` in its name: a sleeve and its lining, one
    # facing out and one in, garment-sleeve-hang.py)
    m['doubleSided'] = '_CLOTH' in name and 'OneSided' not in name
    mt = {
        'specVersion': '1.0', 'transparentWithZWrite': False, 'renderQueueOffsetNumber': 0,
        'shadeColorFactor': eotf([col[0] * 0.8, col[1] * 0.72, col[2] * 0.75]),
        'shadingShiftFactor': -shift - (1 - toony), 'shadingToonyFactor': toony,
        'giEqualizationFactor': 1 - 0.1,
        'rimLightingMixFactor': 0.0, 'parametricRimColorFactor': eotf([0.25, 0.25, 0.25]),
        'parametricRimFresnelPowerFactor': 100.0, 'parametricRimLiftFactor': 0.1,
        'outlineWidthMode': 'worldCoordinates' if kind['outline'] else 'none',
        'outlineWidthFactor': 0.01 * kind['outline'],
        'outlineColorFactor': eotf([0.165, 0.133, 0.11]), 'outlineLightingMixFactor': 0.0,
    }
    if tex is not None:
        mt['shadeMultiplyTexture'] = {'index': tex}
    m.setdefault('extensions', {})['VRMC_materials_mtoon'] = mt

# --- the humanoid, by VRoid's names (VRM 1.0's thumbs: metacarpal, proximal, distal)
HUMAN = {'hips': 'C_Hips', 'spine': 'C_Spine', 'chest': 'C_Chest', 'upperChest': 'C_UpperChest', 'neck': 'C_Neck',
         'head': 'C_Head'}
for side, s in (('left', 'L'), ('right', 'R')):
    HUMAN.update({f'{side}Shoulder': f'{s}_Shoulder', f'{side}UpperArm': f'{s}_UpperArm',
                  f'{side}LowerArm': f'{s}_LowerArm', f'{side}Hand': f'{s}_Hand', f'{side}UpperLeg': f'{s}_UpperLeg',
                  f'{side}LowerLeg': f'{s}_LowerLeg', f'{side}Foot': f'{s}_Foot', f'{side}Toes': f'{s}_ToeBase',
                  f'{side}ThumbMetacarpal': f'{s}_Thumb1', f'{side}ThumbProximal': f'{s}_Thumb2',
                  f'{side}ThumbDistal': f'{s}_Thumb3'})
    for f in ('Index', 'Middle', 'Ring', 'Little'):
        HUMAN.update({f'{side}{f}Proximal': f'{s}_{f}1', f'{side}{f}Intermediate': f'{s}_{f}2',
                      f'{side}{f}Distal': f'{s}_{f}3'})
human = {b: {'node': byname['J_Bip_' + n]} for b, n in HUMAN.items() if 'J_Bip_' + n in byname}
for b, n in (('leftEye', 'J_Adj_L_FaceEye'), ('rightEye', 'J_Adj_R_FaceEye')):
    if n in byname:
        human[b] = {'node': byname[n]}
missing = [b for b in HUMAN if b not in human]

# --- spring bones, from <src>.springs.json if there is one
spring = None
sp_path = src.rsplit('.', 1)[0] + '.springs.json'
n_joints = 0
if os.path.exists(sp_path):
    sp = json.load(open(sp_path))
    T = R[:3, :3]
    gl = lambda v: [float(x) for x in T @ np.array(v, dtype=np.float64)]
    colliders, groups, where = [], {}, []
    for c in sp['colliders']:
        key = (c['bone'], tuple(c.get('sets', ['all'])))
        shape = ({'capsule': {'offset': gl(c['offset']), 'radius': c['radius'], 'tail': gl(c['tail'])}} if 'tail' in c
                 else {'sphere': {'offset': gl(c['offset']), 'radius': c['radius']}})
        where.append(key)
        if c['bone'] in byname:
            groups.setdefault(key, []).append(len(colliders))
            colliders.append({'node': byname[c['bone']], 'shape': shape})
    keys = list(groups)
    springs = []

    jset = set(joints)

    def chain(root):
        out, i = [], byname[root]
        while True:
            out.append(i)
            kids = [c for c in nodes[i].get('children', []) if c in jset]
            if not kids:
                return out
            i = kids[0]                               # (as three-vrm walked a VRM 0 chain: the first child)

    for s_ in sp['springs']:
        want = s_.get('colliders') or []
        if want and all(isinstance(x, int) for x in want):
            mine = sorted({keys.index(where[i]) for i in want if where[i] in keys})
        else:
            want = set(want or ['all'])
            mine = [i for i, (b, s) in enumerate(keys) if 'all' in s or 'all' in want or want & set(s)]
        prm = {'hitRadius': s_.get('hit', 0.02), 'stiffness': s_.get('stiffness', 0.12),
               'gravityPower': s_.get('gravity', 0.08), 'gravityDir': [0, -1, 0], 'dragForce': s_.get('drag', 0.12)}
        for root in s_['roots']:
            js = chain(root)
            # the tail: VRM 0's 7 cm past the last bone, along the way it came from its parent
            last = nodes[js[-1]]
            d = np.array(last['translation'], dtype=np.float64)
            d = d / max(np.linalg.norm(d), 1e-9) * 0.07
            nodes.append({'name': f'{last.get("name", "J_Sec")}_end', 'translation': [float(x) for x in d]})
            last.setdefault('children', []).append(len(nodes) - 1)
            joints_ = [{'node': j, **prm} for j in js] + [{'node': len(nodes) - 1}]
            n_joints += len(js)
            sp1 = {'name': f'{s_["comment"]} {root}', 'joints': joints_, 'colliderGroups': mine}
            if s_.get('center'):
                sp1['center'] = byname[s_['center']]
            springs.append(sp1)
    spring = {'specVersion': '1.0', 'colliders': colliders,
              'colliderGroups': [{'name': f'{b} {"/".join(s)}', 'colliders': groups[(b, s)]} for b, s in keys],
              'springs': springs}

exts = g.setdefault('extensions', {})
exts['VRMC_vrm'] = {
    'specVersion': '1.0',
    'meta': {'name': title, 'version': '1', 'authors': ['Jan'], 'licenseUrl': 'https://vrm.dev/licenses/1.0/',
             'avatarPermission': 'onlyAuthor', 'commercialUsage': 'personalNonProfit', 'creditNotation': 'required',
             'allowRedistribution': False, 'modification': 'prohibited'},
    'humanoid': {'humanBones': human},
}
used = {'VRMC_vrm', 'VRMC_materials_mtoon'}
if spring:
    exts['VRMC_springBone'] = spring
    used.add('VRMC_springBone')
g['extensionsUsed'] = sorted(set(g.get('extensionsUsed', [])) | used)

while len(blob) % 4:
    blob.append(0)
g['buffers'][0]['byteLength'] = len(blob)
js = json.dumps(g, separators=(',', ':')).encode('utf8')
js += b' ' * ((4 - len(js) % 4) % 4)
total = 12 + 8 + len(js) + 8 + len(blob)
with open(out, 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', 2, total))
    f.write(struct.pack('<I4s', len(js), b'JSON') + js)
    f.write(struct.pack('<I4s', len(blob), b'BIN\x00') + bytes(blob))
print(f'{out}: VRM 1.0{", turned to face +Z" if turn else ""}; {len(human)} humanoid bones '
      f'(none for {", ".join(missing) or "-"}), {len(joints)} bones put unturned, {len(g["materials"])} materials as '
      f'MToon 1.0; {len(spring["springs"]) if spring else 0} spring chains ({n_joints} joints), '
      f'{len(spring["colliders"]) if spring else 0} colliders; {total // 1024} KB')
