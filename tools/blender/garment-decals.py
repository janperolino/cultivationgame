# Paints a garment's motifs as decals cut from its blueprint, on flat cloth: for a garment whose blueprint can't be
# projected whole (garment-texture.py's way) because it shows what the garment won't have (the pink robe's blueprint
# draws a raspberry back panel and the sash over the coat; Jan chose a plain back and the sash under it) or because
# its drawn folds don't match ours. Each motif is cut once from the blueprint (a box in one view), keyed off its ground
# (the cloth round it), and stamped through that view's camera wherever the blueprint shows one: each texel of the
# posed part that faces the view takes the stamp's pixel at its own projected position. The rest of the part keeps its
# flat colour. Motifs: in <garment>/blueprint/decals.json:
#   {"name": "Pink", "parts": {"<Part>": {"material": "<the part's flat material it replaces>", "size": [w, h],
#     "stamps": [{"view": "front", "box": [x0, y0, x1, y1], "key": "ground" | "light", "flat": false,
#                 "at": [["front", x, y], ...]}]}}}
#   key "ground": the motif is whatever differs from the box's median colour (peonies on cream);
#   key "light":  the motif is what's lighter than the box's median (a pale print on folded cloth); "shape": "diamond"
#                 keeps only what's inside the box's inscribed diamond; "flat" paints it in
#                 its own median colour instead of the drawing's pixels, so the drawing's fold shading doesn't come along.
# Only the faces using that material change: they get a new material <name>_<Part> with the texture (so it becomes
# <Name>_<Part>_CLOTH in garment-springs.py). Textures in <garment>/textures/<Part>.png.
#   blender -b <draft.blend> -P tools/blender/garment-decals.py -- <garment dir> <out.blend>
#   blender -b art/source/3d/garments/pink-robe/pink-robe-draft.blend -P tools/blender/garment-decals.py -- \
#     art/source/3d/garments/pink-robe art/source/3d/garments/pink-robe/pink-robe-textured.blend
import bpy, sys, os, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
GD = os.path.abspath(argv[0]); OUT = os.path.abspath(argv[1])
SPEC = json.load(open(os.path.join(GD, 'blueprint', 'decals.json')))
TEX = os.path.join(GD, 'textures'); os.makedirs(TEX, exist_ok=True)
S = gl.BP_ORTHO / gl.BP_RES[1]
VIEWS = {   # direction toward the camera, and the blueprint pixel of a point (garment-texture.py's)
    'front': ((0, -1, 0), lambda p: (512 + (p[..., 0] - 0.003) / S, 768 - (p[..., 2] - gl.BP_Z) / S)),
    'back': ((0, 1, 0), lambda p: (512 - (p[..., 0] - 0.003) / S, 768 - (p[..., 2] - gl.BP_Z) / S)),
    'left': ((1, 0, 0), lambda p: (512 + p[..., 1] / S, 768 - (p[..., 2] - gl.BP_Z) / S)),
    'right': ((-1, 0, 0), lambda p: (512 - p[..., 1] / S, 768 - (p[..., 2] - gl.BP_Z) / S)),
}
FACING = 0.35                  # a texel takes a stamp only if it faces the stamp's view at least this much


def load(path):
    im = bpy.data.images.load(path); w, h = im.size
    a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3]     # top row first, as the PNG
    bpy.data.images.remove(im); return a


BP = {v: load(os.path.join(GD, 'blueprint', f'{v}.png')) for v in VIEWS if os.path.exists(os.path.join(GD, 'blueprint', f'{v}.png'))}


def cut(st):
    """The stamp: its colours and alpha, keyed off the box's ground."""
    x0, y0, x1, y1 = st['box']; c = BP[st['view']][y0:y1, x0:x1].copy()
    ground = np.median(c.reshape(-1, 3), 0)
    if st['key'] == 'light':
        a = np.clip((c.mean(2) - ground.mean() - 0.03) / 0.05, 0, 1)   # (0.05 / 0.10 left the print faint)
    else:
        a = np.clip((np.linalg.norm(c - ground, axis=2) - 0.05) / 0.10, 0, 1)
    a[[0, -1], :] = 0; a[:, [0, -1]] = 0                                    # the box's edge is ground
    if st.get('shape') == 'diamond':                 # only inside the motif's outline (the drawing's light fold streaks out)
        yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
        a *= (np.abs(xx - a.shape[1] / 2) / (a.shape[1] / 2) + np.abs(yy - a.shape[0] / 2) / (a.shape[0] / 2)) <= 1.02
    if st.get('flat'):
        c[:] = np.median(c[a > 0.8], 0) if (a > 0.8).any() else c.mean((0, 1))
    print(f"  stamp {st['view']} {st['box']}: ground {np.round(ground * 255)}, motif {100 * (a > 0.5).mean():.0f}% of the box")
    return c, a


arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
gl.rest_pose(arm); gl.pose_arms(arm)
dg = bpy.context.evaluated_depsgraph_get()
for name, spec in SPEC['parts'].items():
    o = bpy.data.objects[name]; W, H = spec['size']
    base = o.data.materials[spec['material']]
    flat = np.array(base.diffuse_color[:3])
    flat = np.where(flat <= 0.0031308, flat * 12.92, 1.055 * flat ** (1 / 2.4) - 0.055)   # its colour as the PNG's sRGB
    P, N, F, UV = gl.raster(o, W, H, dg)
    img = np.broadcast_to(flat, (H, W, 3)).copy()
    for st in spec['stamps']:
        c, a = cut(st); h, w = a.shape
        for v, cx, cy in st['at']:
            tc, pix = VIEWS[v]
            sel = F & ((N @ np.array(tc, float)) > FACING)
            px, py = pix(P[sel])
            sx, sy = px - cx + w / 2, py - cy + h / 2
            ins = (sx >= 0) & (sx < w - 1) & (sy >= 0) & (sy < h - 1)
            ids = np.argwhere(sel)[ins]; xi, yi = sx[ins].astype(int), sy[ins].astype(int)
            al = a[yi, xi][:, None]
            img[ids[:, 0], ids[:, 1]] = img[ids[:, 0], ids[:, 1]] * (1 - al) + c[yi, xi] * al
            print(f'  {name}: stamp at {v} ({cx}, {cy}) on {ins.sum()} texels')
    img = gl.bleed(img, F)
    im = bpy.data.images.new(f"{SPEC['name']}_{name}", W, H, alpha=False)
    im.pixels.foreach_set(np.concatenate([img, np.ones((H, W, 1))], 2).astype(np.float32).ravel())
    im.filepath_raw = os.path.join(TEX, f'{name}.png'); im.file_format = 'PNG'; im.save()
    mat = bpy.data.materials.new(f"{SPEC['name']}_{name}"); mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    tn = mat.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = im
    mat.node_tree.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
    mat.diffuse_color = base.diffuse_color
    k_old = list(o.data.materials).index(base); o.data.materials.append(mat); k_new = len(o.data.materials) - 1
    for p in o.data.polygons:
        if p.material_index == k_old: p.material_index = k_new
    print(f'{name}: {W}x{H}, {F.sum()} texels, texture {im.filepath_raw}')

# pictures through the blueprint's camera, posed as it
sc = bpy.context.scene; sh = gl.workbench(sc); cam = gl.bp_camera(sc)
sh.light = 'STUDIO'; sh.color_type = 'TEXTURE'; sh.show_cavity = False; sh.show_specular_highlight = False
sc.world.color = (0.43, 0.43, 0.43)
for m in body.data.materials:
    if m: m.diffuse_color = (0.80, 0.66, 0.58, 1)
gl.shots(sc, cam, os.path.join(GD, 'checks'), 'tex')
gl.rest_pose(arm)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)
