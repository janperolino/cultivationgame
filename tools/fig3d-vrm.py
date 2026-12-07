# A base body made a VRM (first for R5.8's MPFB bases; now Tripo's, exported by tools/blender/base-export.py):
# this gives a plain glb with VRoid's J_Bip_* bone names a VRM 0
# extension taken from a VRoid model (the donor: one of Jan's VRoid bases), so the game reads it as it reads
# VRoid's, with no VRM add-on in Blender:
#   - the humanoid: the donor's map of humanoid bones, by node name (the glb's bones carry VRoid's J_Bip_* names);
#     bones the glb lacks (the eyes) are left out;
#   - every bone at rest unturned, as VRoid's are (a node only moved from its parent, never turned): the wardrobe
#     binds a garment cut from a VRoid model to the body's bones with the garment's own inverse binds, which assume
#     it, and reads the skin's normals as its rest normals. The inverse binds are worked out again to match;
#   - materials as MToon, from the donor's of the same kind (its skin for the skin and the underclothes, its hair
#     for the hair, its cloth for a garment's ..._CLOTH), with the glb's colours and pictures;
#   - the meta (the donor's), the first-person bone (the head), and no expressions;
#   - no spring bones, unless a <src>.springs.json lies beside the glb (tools/blender/hair-export.py writes one for a
#     hairstyle, garment-export.py for a garment): its chains become spring bone groups, each kept off the colliders
#     it lists (all, if it lists none: spheres on the body's bones), by index or by named sets;
#   - cloth (..._CLOTH) drawn on both sides (MToon's cull off): a robe's inside shows at its hems and slits.
#   python tools/fig3d-vrm.py <body.glb> <donor VRoid .vrm> <out.vrm> [title]
# A garment alone on the skeleton (tools/blender/garment-export.py) goes the same way.
#   python tools/fig3d-vrm.py art/source/3d/base/female/basebody-f-export.glb art/source/3d/vroid/female.vrm public/fig3d/basebody-f.vrm basebody-f
# Needs numpy.
import copy, json, struct, sys
import numpy as np

src, donor_path, out = sys.argv[1], sys.argv[2], sys.argv[3]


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
donor, _ = load(donor_path)
dv = donor['extensions']['VRM']
nodes = g['nodes']
byname = {n.get('name'): i for i, n in enumerate(nodes)}


# --- the bones at rest unturned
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
world = {}


def world_of(i):
    if i not in world:
        world[i] = (world_of(parent[i]) if i in parent else np.eye(4)) @ local(nodes[i])
    return world[i]


for i in range(len(nodes)):
    world_of(i)

COMP = {5126: np.float32}
joints = sorted({j for s in g['skins'] for j in s['joints']})
# the bones and what holds them (the armature's node): turned nowhere, scaled 1; meshes' nodes are left as they are
flat = set(joints)
for j in joints:
    p = parent.get(j)
    while p is not None:
        flat.add(p)
        p = parent.get(p)
assert all(np.allclose(world[i][:3, :3], np.eye(3), atol=1e-4) for i in flat if i not in joints), \
    'the armature itself is turned or scaled: apply its transforms in Blender'
new_world = {}
for i in flat:
    m = np.eye(4)
    m[:3, 3] = world[i][:3, 3]
    new_world[i] = m
for i in flat:
    n = nodes[i]
    for k in ('rotation', 'scale', 'matrix'):
        n.pop(k, None)
    t = new_world[i][:3, 3] - (new_world[parent[i]][:3, 3] if parent.get(i) in new_world else 0)
    n['translation'] = [float(x) for x in t]


def acc_array(ai):
    a = g['accessors'][ai]
    v = g['bufferViews'][a['bufferView']]
    start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(bytes(blob[start:start + 64 * a['count']]), dtype=np.float32).reshape(a['count'], 4, 4)


for s in g['skins']:
    a = g['accessors'][s['inverseBindMatrices']]
    v = g['bufferViews'][a['bufferView']]
    start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    ibm = acc_array(s['inverseBindMatrices']).transpose(0, 2, 1).astype(np.float64)  # (column-major in the file)
    new = np.stack([np.linalg.inv(new_world[j]) @ world[j] @ ibm[k] for k, j in enumerate(s['joints'])])
    blob[start:start + 64 * len(new)] = new.transpose(0, 2, 1).astype(np.float32).tobytes()

# --- names: the body's mesh is Body (tools/fig3d-builds.py and the wardrobe find it so), the hair's Hair; a garment's
# (every material of it named ..._CLOTH, as tools/blender/garment-rig.py names them) keeps its node's name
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

# --- materials as MToon
dmat = {m['name']: m for m in dv['materialProperties']}


def like(fragment):
    return copy.deepcopy(next(m for k, m in dmat.items() if fragment in k))


props = []
for m in g['materials']:
    name = m['name']
    p = like('_HAIR' if '_HAIR' in name else '_CLOTH' if '_CLOTH' in name else 'Body_00_SKIN')
    p['name'] = name
    pbr = m.get('pbrMetallicRoughness', {})
    col = pbr.get('baseColorFactor', [1, 1, 1, 1])
    p['vectorProperties']['_Color'] = col
    p['vectorProperties']['_ShadeColor'] = [col[0] * 0.8, col[1] * 0.72, col[2] * 0.75, 1]
    # the donor's own glow and line colours are its, not ours (VRoid's hair glowed pink in the duel, its line teal)
    p['vectorProperties']['_EmissionColor'] = [0, 0, 0, 1]
    p['vectorProperties']['_OutlineColor'] = [0.165, 0.133, 0.11, 1]
    if '_CLOTH' in name:
        p.setdefault('floatProperties', {})['_CullMode'] = 0
        m['doubleSided'] = True
    tex = pbr.get('baseColorTexture', {}).get('index')
    p['textureProperties'] = {'_MainTex': tex, '_ShadeTexture': tex} if tex is not None else {}
    p['keywordMap'] = {k: v for k, v in p['keywordMap'].items() if k != '_NORMALMAP'}
    props.append(p)

# --- the VRM extension
human = []
for b in dv['humanoid']['humanBones']:
    name = donor['nodes'][b['node']].get('name')
    if name in byname:
        human.append({**b, 'node': byname[name]})
missing = [b['bone'] for b in dv['humanoid']['humanBones'] if donor['nodes'][b['node']].get('name') not in byname]
head = byname['J_Bip_C_Head']
meta = {k: v for k, v in dv['meta'].items() if k != 'texture'}
meta['title'] = sys.argv[4] if len(sys.argv) > 4 else (meta.get('title') or 'base')
# --- spring bones, from <src>.springs.json if there is one (a hairstyle's, tools/blender/hair-export.py, or a
# garment's, tools/blender/garment-export.py): its chains become spring bone groups kept off its colliders (spheres
# on the body's bones). A collider may belong to named sets and a group keep off only its own sets (a skirt's chains
# off garment-sized leg spheres, a sleeve's off the arms); without sets every group keeps off every collider.
import os
secondary = {'boneGroups': [], 'colliderGroups': []}
sp_path = src.rsplit('.', 1)[0] + '.springs.json'
if os.path.exists(sp_path):
    sp = json.load(open(sp_path))
    groups, where = {}, []
    for c in sp['colliders']:
        # VRM 0 colliders sit in the node's own space in Unity's terms: z turned round (three-vrm turns it back)
        o = c['offset']
        key = (c['bone'], tuple(c.get('sets', ['all'])))
        groups.setdefault(key, []).append({'offset': {'x': o[0], 'y': o[1], 'z': -o[2]}, 'radius': c['radius']})
        where.append(key)
    keys = [k for k in groups if k[0] in byname]
    secondary['colliderGroups'] = [{'node': byname[b], 'colliders': groups[(b, s)]} for b, s in keys]
    for s_ in sp['springs']:
        # a group keeps off the colliders it lists: by index into the json's colliders (garment-springs.py,
        # hair-export.py), or by named sets (garment-rig-bell-dress.py); listing none, it keeps off all of them
        want = s_.get('colliders') or []
        if want and all(isinstance(x, int) for x in want):
            mine = sorted({keys.index(where[i]) for i in want if where[i] in keys})
        else:
            want = set(want or ['all'])
            mine = [i for i, (b, s) in enumerate(keys) if 'all' in s or 'all' in want or want & set(s)]
        # soft by default, so long hair streams behind a figure that moves (Jan); the json may set its own
        secondary['boneGroups'].append({'comment': s_['comment'], 'stiffiness': s_.get('stiffness', 0.12),
                                        'gravityPower': s_.get('gravity', 0.08),
                                        'gravityDir': {'x': 0, 'y': -1, 'z': 0}, 'dragForce': s_.get('drag', 0.12),
                                        'center': -1, 'hitRadius': s_.get('hit', 0.02),
                                        'bones': [byname[r] for r in s_['roots']], 'colliderGroups': mine})
g.setdefault('extensions', {})['VRM'] = {
    'exporterVersion': 'fig3d-vrm.py',
    'specVersion': '0.0',
    'meta': meta,
    'humanoid': {**{k: v for k, v in dv['humanoid'].items() if k != 'humanBones'}, 'humanBones': human},
    'firstPerson': {**dv['firstPerson'], 'firstPersonBone': head, 'meshAnnotations': []},
    'blendShapeMaster': {'blendShapeGroups': [{**x, 'binds': [], 'materialValues': []}
                                              for x in dv['blendShapeMaster']['blendShapeGroups']]},
    'secondaryAnimation': secondary,
    'materialProperties': props,
}
g['extensionsUsed'] = sorted(set(g.get('extensionsUsed', [])) | {'VRM'})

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
print(f'{out}: {len(human)} humanoid bones (none for {", ".join(missing) or "-"}), {len(joints)} bones put unturned, '
      f'{len(props)} materials as MToon; {len(secondary["boneGroups"])} spring groups, '
      f'{sum(len(c["colliders"]) for c in secondary["colliderGroups"])} colliders; {total // 1024} KB')
