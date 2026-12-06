# Paints a garment draft from its blueprint: the four views (front, left, back, right) projected onto the robe posed
# as the blueprint (the draft's own pose: the arms down as the underlays) and baked into each part's UVs, then a clean
# repeating border laid along the hems (the skirt's and the sleeves' cuffs), cut from the blueprint's own border.
# How shipped stylised games do cloth like this: one painted colour texture per garment on a sewing-pattern UV
# layout, lit by a toon shader (VRM's MToon) that adds its own two-tone shade; the painting carries the embroidery and
# a little baked shading (as Genshin-style textures do). A blueprint drawn through our own camera is that painting
# already, seen from four sides; the projection takes each texel from the view that faces it most squarely (weight
# facing^8), never from a view where something else is in front of it, never from outside the blueprint's outline.
# What no view sees (inside the sleeves, under the arms) gets the cloth's own colour.
#   blender -b <draft.blend> -P tools/blender/garment-texture.py -- <garment dir> <out.blend>
#   blender -b art/source/3d/garments/black-gold-robe/black-gold-robe-draft.blend -P tools/blender/garment-texture.py -- \
#     art/source/3d/garments/black-gold-robe art/source/3d/garments/black-gold-robe/black-gold-robe-textured.blend
# Writes <garment dir>/textures/<Part>.png and gives each part one material, Robe_<Part>, with its texture.
import bpy, sys, os, math, time
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
GD = os.path.abspath(argv[0]); OUT = os.path.abspath(argv[1])
TEX = os.path.join(GD, 'textures'); os.makedirs(TEX, exist_ok=True)
# texture size per part (width, height): about 1 mm a texel on the skirt's hem
SIZE = {'Skirt': (2048, 1024), 'SleeveL': (1024, 1024), 'SleeveR': (1024, 1024), 'Bodice': (1024, 512),
        'Waist': (1024, 128), 'Band': (1024, 64), 'LapelL': (512, 64), 'LapelR': (512, 64)}
# the clean border: cut from the blueprint's back hem (rows, a stretch whose motif repeats), laid along the hems
BORDER = dict(view='back', rows=(1352, 1433), x0=420, period=(100, 140))
HEM_BORDER = 0.105        # m of the skirt's hem the border covers (blueprint: 81 px)
CUFF_BORDER = 0.085       # m of the sleeve's rim
REPEAT = 0.150            # m of cloth one motif covers
POWER = 8                 # each texel mostly from the view that faces it squarest (3 washed the peonies out)
CLEAR = 0.07              # m above the cuff's border kept plain: the blueprint's own cuff, drawn higher, would show twice
S = gl.BP_ORTHO / gl.BP_RES[1]
VIEWS = {   # direction toward the camera, and the blueprint pixel of a point
    'front': ((0, -1, 0), lambda p: (512 + (p[..., 0] - 0.003) / S, 768 - (p[..., 2] - gl.BP_Z) / S)),
    'back': ((0, 1, 0), lambda p: (512 - (p[..., 0] - 0.003) / S, 768 - (p[..., 2] - gl.BP_Z) / S)),
    'left': ((1, 0, 0), lambda p: (512 + p[..., 1] / S, 768 - (p[..., 2] - gl.BP_Z) / S)),
    'right': ((-1, 0, 0), lambda p: (512 - p[..., 1] / S, 768 - (p[..., 2] - gl.BP_Z) / S)),
}


def load(path):
    im = bpy.data.images.load(path); w, h = im.size
    a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3]     # top row first, as the PNG
    bpy.data.images.remove(im); return a


def erode(m, n):
    for _ in range(n):
        m = m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)
    return m


BP, MASK = {}, {}
for v in VIEWS:
    b = load(os.path.join(GD, 'blueprint', f'{v}.png')); BP[v] = b
    mp = os.path.join(GD, 'blueprint', f'mask-{v}.png')       # garment-compare.py's, small holes filled
    MASK[v] = erode(load(mp)[..., 0] > 0.5 if os.path.exists(mp) else np.abs(b - b[8, 8]).sum(2) > 0.12, 5)
dark = BP['back'][MASK['back'] & (BP['back'].max(2) < 0.25)]
CLOTH = np.median(dark, 0); gb = BP['back'][370:400, 420:600].reshape(-1, 3); GOLD = np.median(gb[(gb[:, 0] > 0.45) & (gb[:, 0] - gb[:, 2] > 0.2)], 0)
print('cloth', CLOTH, 'gold', GOLD)

# --- the border tile: one period of the motif, found by autocorrelation, its ends cross-faded
y0, y1 = BORDER['rows']; strip = BP[BORDER['view']][y0:y1, BORDER['x0']:BORDER['x0'] + 400]
g = strip.mean((0, 2)) - strip.mean()
ac = [float((g[:-k] * g[k:]).mean()) for k in range(1, 300)]
lo, hi = BORDER['period']; per = lo + int(np.argmax(ac[lo - 1:hi])) + 1
tile = strip[:, :per].copy(); f = np.linspace(0, 1, 12)[None, :, None]
tile[:, :12] = tile[:, :12] * f + strip[:, per:per + 12] * (1 - f)
print('border period', per, 'px')


def border(u_m, d_m, height):
    """Colour of the border at u_m metres along the hem, d_m metres up from the hem's edge (height: border's)."""
    th, tw = tile.shape[:2]
    x = ((u_m / REPEAT) % 1.0) * (tw - 1); y = (1 - np.clip(d_m / height, 0, 1)) * (th - 1)
    return tile[y.astype(int), x.astype(int)]


# --- the robe posed as the blueprint
arm = bpy.data.objects['Armature']; body = bpy.data.objects['Body']
gl.rest_pose(arm); gl.pose_arms(arm)
dg = bpy.context.evaluated_depsgraph_get()
parts = [o for o in bpy.data.objects if o.type == 'MESH' and o is not body and o.data.uv_layers]
V, T = [], []
for o in parts + [body]:
    m = o.evaluated_get(dg).to_mesh(); b0 = len(V); V += [o.matrix_world @ v.co for v in m.vertices]
    for p in m.polygons:
        vs = [b0 + k for k in p.vertices]; T += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
SCENE = BVHTree.FromPolygons(V, T)


def raster(o, W, H):
    """Each texel's posed position and normal, from the part's UVs (v stretched to fill the texture)."""
    m = o.evaluated_get(dg).to_mesh(); mw = o.matrix_world; n3 = mw.to_3x3()
    assert len(m.loops) == len(o.data.loops)
    pos = np.array([(mw @ v.co)[:] for v in m.vertices]); nrm = np.array([(n3 @ v.normal).normalized()[:] for v in m.vertices])
    uvl = m.uv_layers.active.data; uv = np.array([d.uv[:] for d in uvl])
    vmin, vmax = uv[:, 1].min(), uv[:, 1].max()
    P = np.zeros((H, W, 3)); N = np.zeros((H, W, 3)); F = np.zeros((H, W), bool); UV = np.zeros((H, W, 2))
    for p in m.polygons:
        li, vi = list(p.loop_indices), list(p.vertices)
        for k in range(1, len(li) - 1):
            a, b_, c = (0, k, k + 1)
            t = np.array([[uv[li[x], 0] * W, (uv[li[x], 1] - vmin) / (vmax - vmin) * (H - 1)] for x in (a, b_, c)])
            x0, x1 = int(math.floor(t[:, 0].min())), int(math.ceil(t[:, 0].max()))
            y0_, y1_ = int(math.floor(t[:, 1].min())), int(math.ceil(t[:, 1].max()))
            xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0_, y1_ + 1) + 0.5)
            d = (t[1, 1] - t[2, 1]) * (t[0, 0] - t[2, 0]) + (t[2, 0] - t[1, 0]) * (t[0, 1] - t[2, 1])
            if abs(d) < 1e-12: continue
            l0 = ((t[1, 1] - t[2, 1]) * (xs - t[2, 0]) + (t[2, 0] - t[1, 0]) * (ys - t[2, 1])) / d
            l1 = ((t[2, 1] - t[0, 1]) * (xs - t[2, 0]) + (t[0, 0] - t[2, 0]) * (ys - t[2, 1])) / d
            l2 = 1 - l0 - l1; ins = (l0 > -0.02) & (l1 > -0.02) & (l2 > -0.02)
            if not ins.any(): continue
            px = (xs[ins].astype(int)) % W; py = np.clip(ys[ins].astype(int), 0, H - 1)
            L = np.stack([l0[ins], l1[ins], l2[ins]], 1)
            P[py, px] = L @ pos[[vi[a], vi[b_], vi[c]]]
            N[py, px] = L @ nrm[[vi[a], vi[b_], vi[c]]]
            UV[py, px] = L @ np.array([[uv[li[x], 0], (uv[li[x], 1] - vmin) / (vmax - vmin)] for x in (a, b_, c)])
            F[py, px] = True
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    for d in o.data.uv_layers.active.data: d.uv = (d.uv[0], (d.uv[1] - vmin) / (vmax - vmin))   # fill the texture
    return P, N, F, UV


def bleed(img, F, n=12):
    """Spreads the painted texels into the empty ones round them, so UV seams don't show black."""
    img = img.copy(); F = F.copy()
    for _ in range(n):
        acc = np.zeros_like(img); cnt = np.zeros(F.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            acc += np.roll(np.roll(img * F[..., None], dy, 0), dx, 1); cnt += np.roll(np.roll(F, dy, 0), dx, 1)
        new = ~F & (cnt > 0); img[new] = acc[new] / cnt[new][:, None]; F |= new
    return img


for o in parts:
    t0 = time.time(); W, H = SIZE.get(o.name, (1024, 512))
    P, N, F, UV = raster(o, W, H)
    acc = np.zeros((H, W, 3)); wsum = np.zeros((H, W))
    idx = np.argwhere(F)
    for v, (tc, pix) in VIEWS.items():
        tc = np.array(tc, float); facing = N[F] @ tc
        sel = facing > 0.08
        pts = P[F][sel]; ids = idx[sel]
        px, py = pix(pts)
        inside = (px >= 0) & (px < 1023) & (py >= 0) & (py < 1535)
        ok = np.zeros(len(pts), bool)
        mi = inside.copy(); mi[inside] = MASK[v][py[inside].astype(int), px[inside].astype(int)]
        tv = Vector(tc)
        for k in np.nonzero(mi)[0]:          # nothing else in front of it, toward this camera
            q = Vector(pts[k]) + Vector(N[ids[k][0], ids[k][1]]) * 0.003 + tv * 0.002
            ok[k] = SCENE.ray_cast(q, tv, 3.0)[0] is None
        k = np.nonzero(ok)[0]
        x, y = px[k], py[k]; xi, yi = x.astype(int), y.astype(int); fx, fy = (x - xi)[:, None], (y - yi)[:, None]
        b = BP[v]
        col = (b[yi, xi] * (1 - fx) * (1 - fy) + b[yi, xi + 1] * fx * (1 - fy) + b[yi + 1, xi] * (1 - fx) * fy
               + b[yi + 1, xi + 1] * fx * fy)
        w = facing[sel][k] ** POWER
        if o.name == 'Skirt' and v != 'front':   # the skirt's gold is all in front (and the hem's, tiled): gold seen
            w = w * ~((col[:, 0] > 0.35) & (col[:, 0] - col[:, 2] > 0.15))   # from the back or sides is the sleeves'
        acc[ids[k, 0], ids[k, 1]] += col * w[:, None]; wsum[ids[k, 0], ids[k, 1]] += w
    base = GOLD if o.name.startswith(('Band', 'Lapel')) else CLOTH
    img = np.where((wsum > 1e-4)[..., None], acc / np.maximum(wsum, 1e-9)[..., None], base)
    seen = (wsum > 1e-4) & F
    # the border along the hem and the cuffs: metres along (u round the part) and up from the edge (v)
    if o.name == 'Skirt' or o.name.startswith('Sleeve'):
        sk = o.name == 'Skirt'
        hgt = HEM_BORDER if sk else CUFF_BORDER
        # the edge: for the skirt the hem (v = 0 at the bottom of the texture, rolled row below it); for a sleeve its
        # rim (v = 0 likewise); distance up from the edge measured in the posed mesh along the texture's columns
        zcol = P[..., 2]
        edge = np.zeros((H, W)); colF = F.any(0)
        if sk:
            hz = np.where(F, zcol, np.inf).min(0)                     # each column's lowest point: the hem
            d = zcol - hz[None, :] - 0.010                            # past the rolled row
        else:
            rim = np.argmax(F, 0)                                     # each column's first painted row from the rim
            rp = P[rim, np.arange(W)]
            d = np.linalg.norm(P - rp[None], axis=2) - 0.012
        circ = np.linalg.norm(np.diff(P[np.clip(int(H * 0.02), 0, H - 1)], axis=0), axis=1).sum() if sk else \
            np.linalg.norm(np.diff(P[min(int(H * 0.04), H - 1)], axis=0), axis=1).sum()
        u_m = UV[..., 0] * circ
        on = F & (d < hgt) & (d > -0.02)
        bc = border(u_m[on], np.maximum(d[on], 0), hgt)
        img[on] = bc
        if not sk: img[F & (d >= hgt) & (d < hgt + CLEAR)] = CLOTH
        img[F & (d <= 0)] = GOLD * 0.9                                 # the rolled edge itself: gold trim
        print(f'  {o.name}: border over {on.sum()} texels, circumference {circ:.2f} m')
    print(f'{o.name}: {W}x{H}, painted {F.sum()} texels, {100 * seen.sum() / max(F.sum(), 1):.0f}% seen by the '
          f'blueprint, {time.time() - t0:.0f} s')
    img = bleed(img, F)
    im = bpy.data.images.new(f'Robe_{o.name}', W, H, alpha=False)
    px4 = np.concatenate([img, np.ones((H, W, 1))], 2).astype(np.float32)     # row 0 is v = 0, Blender's bottom row
    im.pixels.foreach_set(px4.ravel()); im.filepath_raw = os.path.join(TEX, f'{o.name}.png'); im.file_format = 'PNG'
    im.save()
    # one material for the part, its texture as the base colour (the glTF exporter carries it into the VRM)
    mat = bpy.data.materials.new(f'Robe_{o.name}'); mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    tn = mat.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = im
    mat.node_tree.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
    if 'Roughness' in bsdf.inputs: bsdf.inputs['Roughness'].default_value = 0.8
    o.data.materials.clear(); o.data.materials.append(mat)
    for p in o.data.polygons: p.material_index = 0

# pictures: the painted robe through the blueprint's camera, posed as it
sc = bpy.context.scene; sh = gl.workbench(sc); cam = gl.bp_camera(sc)
sh.light = 'STUDIO'; sh.color_type = 'TEXTURE'; sh.show_cavity = False; sh.show_specular_highlight = False
sc.world.color = (0.43, 0.43, 0.43)
for m in body.data.materials:
    if m: m.diffuse_color = (0.80, 0.66, 0.58, 1)
gl.shots(sc, cam, os.path.join(GD, 'checks'), 'tex')
gl.shots(sc, cam, os.path.join(GD, 'checks'), 'tex34', {'front34': ((3.5, -3.5, gl.BP_Z), (90, 0, 45)),
                                                         'back34': ((-3.5, 3.5, gl.BP_Z), (90, 0, 225))})
gl.rest_pose(arm)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)
