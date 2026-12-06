# R5.8, the builds (Jan: "make the male more muscular ... or vary the bust size between females"): shape keys added
# to a VRoid base, so one body file gives a crowd of builds, each person's mix rolled in the game (look.ts). A
# shape key here pushes the skin out along its normal by region, the region read from the body's own skin weights
# (how much each vertex follows each bone), so a build blends as smoothly as the body bends: muscle swells the
# chest, shoulders and limbs, weight the belly, hips and thighs, bust the bust's own bones, hips the hips. Every
# primitive of the body mesh takes them (its underclothes and back hair follow the skin under them). The numbers
# are metres at full strength; Blender's sculpt mode on the same keys is where they are refined by hand.
#   python tools/fig3d-builds.py art/source/3d/vroid/male.vrm art/source/3d/vroid/male-built.vrm male
#   python tools/fig3d-builds.py art/source/3d/vroid/female.vrm art/source/3d/vroid/female-built.vrm female
# then tools/fig3d-slim.py on the built file. Needs numpy.
import json, struct, sys
import numpy as np

src, out, kind = sys.argv[1], sys.argv[2], sys.argv[3]

# bone (its name past J_Bip_C_ / _L_ / _R_, or a J_Sec_ name) -> metres pushed out at full strength
MUSCLE = {'UpperChest': 0.03, 'Chest': 0.022, 'Spine': 0.008, 'Neck': 0.016, 'Shoulder': 0.03,
          'UpperArm': 0.026, 'LowerArm': 0.016, 'Hand': 0.004, 'UpperLeg': 0.018, 'LowerLeg': 0.011}
WEIGHT = {'Spine': 0.05, 'Chest': 0.028, 'UpperChest': 0.016, 'Hips': 0.036, 'Neck': 0.016,
          'UpperArm': 0.018, 'LowerArm': 0.008, 'UpperLeg': 0.028, 'LowerLeg': 0.012}
BUILDS = {
    'male': {'muscle': (MUSCLE, 1.0, 0.0), 'weight': (WEIGHT, 1.0, 0.6)},
    'female': {
        'muscle': (MUSCLE, 0.6, 0.0),
        'weight': (WEIGHT, 0.85, 0.6),
        'bust': ({'Bust1': 0.035, 'Bust2': 0.05}, 1.0, 0.8),
        'hips': ({'Hips': 0.03, 'UpperLeg': 0.022}, 1.0, -0.3),
    },
}[kind]
# (each build: its bones, a scale, and how much it leans to the front: 0 all round, 1 the front only, below 0 the sides)

data = open(src, 'rb').read()
off = 12
gltf = None
blob = b''
while off < len(data):
    size, k = struct.unpack_from('<I4s', data, off)
    chunk = data[off + 8:off + 8 + size]
    if k == b'JSON':
        gltf = json.loads(chunk.decode('utf8'))
    elif k == b'BIN\x00':
        blob = bytearray(chunk)
    off += 8 + size

COMP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NUM = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read(ai):
    a = gltf['accessors'][ai]
    v = gltf['bufferViews'][a['bufferView']]
    dt = np.dtype(COMP[a['componentType']])
    n = NUM[a['type']]
    stride = v.get('byteStride', dt.itemsize * n)
    start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    raw = np.frombuffer(bytes(blob[start:start + stride * a['count']]), dtype=np.uint8).reshape(a['count'], stride)
    arr = raw[:, :dt.itemsize * n].copy().view(dt).reshape(a['count'], n)
    if a.get('normalized') and dt != np.float32:
        arr = arr.astype(np.float32) / np.iinfo(dt).max
    return arr


mi = next(i for i, m in enumerate(gltf['meshes']) if m['name'].startswith('Body'))
mesh = gltf['meshes'][mi]
node = next(n for n in gltf['nodes'] if n.get('mesh') == mi)
joints = gltf['skins'][node['skin']]['joints']


def short(name):
    for p in ('J_Bip_C_', 'J_Bip_L_', 'J_Bip_R_', 'J_Sec_L_', 'J_Sec_R_', 'J_Sec_C_'):
        if name.startswith(p):
            return name[len(p):]
    return name


jname = [short(gltf['nodes'][j].get('name', '')) for j in joints]

# the normals welded across seams (a vertex split for its UVs must move as one, or the skin opens)
prims = []
for p in mesh['primitives']:
    at = p['attributes']
    prims.append((p, read(at['POSITION']).astype(np.float64), read(at['NORMAL']).astype(np.float64),
                  read(at['JOINTS_0']).astype(np.int64), read(at['WEIGHTS_0']).astype(np.float64)))
keys = np.concatenate([np.round(pos / 1e-4).astype(np.int64) for _, pos, _, _, _ in prims])
nrm = np.concatenate([n for _, _, n, _, _ in prims])
_, inv = np.unique(keys, axis=0, return_inverse=True)
inv = inv.reshape(-1)
acc = np.zeros((inv.max() + 1, 3))
np.add.at(acc, inv, nrm)
acc /= np.maximum(np.linalg.norm(acc, axis=1, keepdims=True), 1e-9)
welded = acc[inv]

names = list(BUILDS)
targets = {i: [] for i in range(len(prims))}
o = 0
for pi, (p, pos, n, jo, we) in enumerate(prims):
    wn = welded[o:o + len(pos)]
    o += len(pos)
    for name in names:
        bones, scale, front = BUILDS[name]
        amount = np.array([bones.get(j, 0.0) for j in jname]) * scale
        push = (we * amount[jo]).sum(axis=1)
        # (VRoid's VRM 0 faces -z: the front is where the normal points down z; the sides where it points along x)
        if front > 0:
            push *= (1 - front) + front * np.clip(-wn[:, 2], 0, 1)
        elif front < 0:
            push *= (1 + front) + (-front) * np.abs(wn[:, 0])
        targets[pi].append((wn * push[:, None]).astype(np.float32))


def add_view(arr):
    while len(blob) % 4:
        blob.append(0)
    start = len(blob)
    blob.extend(arr.tobytes())
    gltf['bufferViews'].append({'buffer': 0, 'byteOffset': start, 'byteLength': arr.nbytes})
    return len(gltf['bufferViews']) - 1


for pi, (p, *_rest) in enumerate(prims):
    p['targets'] = []
    for d in targets[pi]:
        vi = add_view(d)
        gltf['accessors'].append({'bufferView': vi, 'componentType': 5126, 'count': len(d), 'type': 'VEC3',
                                  'min': d.min(axis=0).tolist(), 'max': d.max(axis=0).tolist()})
        p['targets'].append({'POSITION': len(gltf['accessors']) - 1})
mesh['weights'] = [0.0] * len(names)
mesh.setdefault('extras', {})['targetNames'] = names
while len(blob) % 4:
    blob.append(0)
gltf['buffers'][0]['byteLength'] = len(blob)

js = json.dumps(gltf, separators=(',', ':')).encode('utf8')
js += b' ' * ((4 - len(js) % 4) % 4)
total = 12 + 8 + len(js) + 8 + len(blob)
with open(out, 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', 2, total))
    f.write(struct.pack('<I4s', len(js), b'JSON') + js)
    f.write(struct.pack('<I4s', len(blob), b'BIN\x00') + bytes(blob))
print(f'{kind}: {", ".join(names)} on {len(prims)} primitives; {len(data)//1024} KB -> {total//1024} KB')
