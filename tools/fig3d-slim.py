# R5.8, the figure's wardrobe (plan.md): the model slimmed before it ships. A VRoid export is a glb whose weight is
# mostly its pictures (2048-texel PNGs); this rewrites each picture at most MAX texels a side (a figure is drawn at
# most ~100 texels tall, so 1024 is still far more than it shows), as JPEG where it has no see-through part and PNG
# where it has, and keeps every other byte as it was: meshes, bones, spring bones, the VRM's own extensions.
# It also drops the face's expressions (VRoid's blend shapes on its Face mesh: a third of the file, and a face is a
# few texels in a fight; portraits are paintings), keeping the expression names with nothing in them; --keep-face
# keeps them. The body's own shape keys (muscle, bust: the wardrobe's builds) are always kept.
#   python tools/fig3d-slim.py art/source/3d/vroid/cultivator.vrm public/fig3d/cultivator.vrm [MAX] [--keep-face]
# Needs Pillow (pip install pillow).
import io, json, struct, sys
from PIL import Image

args = [a for a in sys.argv[1:] if not a.startswith('--')]
KEEP_FACE = '--keep-face' in sys.argv
src, out = args[0], args[1]
MAX = int(args[2]) if len(args) > 2 else 1024
JPEG_Q = 88

data = open(src, 'rb').read()
magic, version, _ = struct.unpack_from('<4sII', data, 0)
assert magic == b'glTF' and version == 2, 'not a glb'
off = 12
gltf = None
blob = b''
while off < len(data):
    size, kind = struct.unpack_from('<I4s', data, off)
    chunk = data[off + 8:off + 8 + size]
    if kind == b'JSON':
        gltf = json.loads(chunk.decode('utf8'))
    elif kind == b'BIN\x00':
        blob = chunk
    off += 8 + size
assert gltf is not None

views = gltf.get('bufferViews', [])
swap = {}  # bufferView index -> new bytes
before = after = 0
for img in gltf.get('images', []):
    if 'bufferView' not in img:
        continue
    v = views[img['bufferView']]
    raw = blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
    pic = Image.open(io.BytesIO(raw))
    pic.load()
    w, h = pic.size
    k = min(1.0, MAX / max(w, h))
    if k < 1:
        pic = pic.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    see_through = pic.mode in ('RGBA', 'LA', 'P') and pic.convert('RGBA').getchannel('A').getextrema()[0] < 255
    buf = io.BytesIO()
    if see_through:
        pic.convert('RGBA').save(buf, 'PNG', optimize=True)
        mime = 'image/png'
    else:
        pic.convert('RGB').save(buf, 'JPEG', quality=JPEG_Q, optimize=True)
        mime = 'image/jpeg'
    new = buf.getvalue()
    if len(new) >= len(raw) and k >= 1:
        new, mime = raw, img.get('mimeType', mime)
    swap[img['bufferView']] = new
    img['mimeType'] = mime
    before += len(raw)
    after += len(new)
    print(f"  {img.get('name', '?'):40s} {w}x{h} -> {pic.size[0]}x{pic.size[1]} {mime:10s} {len(raw)//1024:6d} KB -> {len(new)//1024:6d} KB")

# the face's expressions dropped: the morph targets, and what pointed at them
if not KEEP_FACE:
    for m in gltf.get('meshes', []):
        if not m.get('name', '').startswith('Face'):
            continue
        m.pop('weights', None)
        if 'extras' in m:
            m['extras'].pop('targetNames', None)
        for p in m['primitives']:
            p.pop('targets', None)
            if 'extras' in p:
                p['extras'].pop('targetNames', None)
    vrm = gltf.get('extensions', {}).get('VRM')
    if vrm:
        for g in vrm.get('blendShapeMaster', {}).get('blendShapeGroups', []):
            g['binds'] = []

# what nothing points at any more is left out: accessors, then buffer views, numbered again
acc_used = set()
for m in gltf.get('meshes', []):
    for p in m['primitives']:
        acc_used.update(p['attributes'].values())
        if 'indices' in p:
            acc_used.add(p['indices'])
        for t in p.get('targets', []):
            acc_used.update(t.values())
for sk in gltf.get('skins', []):
    if 'inverseBindMatrices' in sk:
        acc_used.add(sk['inverseBindMatrices'])
for an in gltf.get('animations', []):
    for sm in an['samplers']:
        acc_used.update((sm['input'], sm['output']))
accessors = gltf.get('accessors', [])
acc_map = {old: new for new, old in enumerate(sorted(acc_used))}
gltf['accessors'] = [accessors[i] for i in sorted(acc_used)]
for m in gltf.get('meshes', []):
    for p in m['primitives']:
        p['attributes'] = {k: acc_map[a] for k, a in p['attributes'].items()}
        if 'indices' in p:
            p['indices'] = acc_map[p['indices']]
        if 'targets' in p:
            p['targets'] = [{k: acc_map[a] for k, a in t.items()} for t in p['targets']]
for sk in gltf.get('skins', []):
    if 'inverseBindMatrices' in sk:
        sk['inverseBindMatrices'] = acc_map[sk['inverseBindMatrices']]
for an in gltf.get('animations', []):
    for sm in an['samplers']:
        sm['input'], sm['output'] = acc_map[sm['input']], acc_map[sm['output']]
view_used = {a['bufferView'] for a in gltf['accessors'] if 'bufferView' in a}
view_used |= {a['sparse'][k]['bufferView'] for a in gltf['accessors'] if 'sparse' in a for k in ('indices', 'values')}
view_used |= {img['bufferView'] for img in gltf.get('images', []) if 'bufferView' in img}
view_map = {old: new for new, old in enumerate(sorted(view_used))}
swap = {view_map[i]: b for i, b in swap.items() if i in view_map}
gltf['bufferViews'] = views = [views[i] for i in sorted(view_used)]
for a in gltf['accessors']:
    if 'bufferView' in a:
        a['bufferView'] = view_map[a['bufferView']]
    if 'sparse' in a:
        for k in ('indices', 'values'):
            a['sparse'][k]['bufferView'] = view_map[a['sparse'][k]['bufferView']]
for img in gltf.get('images', []):
    if 'bufferView' in img:
        img['bufferView'] = view_map[img['bufferView']]

# the binary chunk laid out again, each view where the last ended (4-byte aligned, as glTF asks)
out_blob = bytearray()
for i, v in enumerate(views):
    start = v.get('byteOffset', 0)
    piece = swap.get(i, blob[start:start + v['byteLength']])
    while len(out_blob) % 4:
        out_blob.append(0)
    v['byteOffset'] = len(out_blob)
    v['byteLength'] = len(piece)
    out_blob += piece
while len(out_blob) % 4:
    out_blob.append(0)
gltf['buffers'][0]['byteLength'] = len(out_blob)

js = json.dumps(gltf, separators=(',', ':')).encode('utf8')
js += b' ' * ((4 - len(js) % 4) % 4)
total = 12 + 8 + len(js) + 8 + len(out_blob)
with open(out, 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', 2, total))
    f.write(struct.pack('<I4s', len(js), b'JSON') + js)
    f.write(struct.pack('<I4s', len(out_blob), b'BIN\x00') + bytes(out_blob))
print(f'pictures {before//1024} KB -> {after//1024} KB; file {len(data)//1024} KB -> {total//1024} KB')
