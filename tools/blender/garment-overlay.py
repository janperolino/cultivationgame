# Lays a garment draft's flat silhouettes (garment-draft-*.py writes checks/draft-sil-<view>.png) over Jan's blueprint
# pictures (blueprint/front|right|back.webp), scaled collar-to-hem and centred on the waist; red = ours only, blue =
# the blueprint only. Prints IoU per view. Needs Pillow, numpy, scipy (system Python, not Blender's).
#   python -I tools/blender/garment-overlay.py art/source/3d/garments/bell-dress
import sys
from PIL import Image, ImageFilter, ImageChops
import numpy as np
D = sys.argv[1]
tiles = []
BP = {'front': 'front', 'left': 'right', 'back': 'back'}   # the blueprint picture facing the same way as each of our views
for v in ('front', 'left', 'back'):
    b = Image.open(f'{D}/blueprint/{BP[v]}.webp').convert('RGB'); ba = np.asarray(b).astype(int)
    bm = np.abs(ba - ba[5, 5]).sum(2) > 30
    from PIL import ImageDraw
    import scipy.ndimage as nd; bm = nd.binary_fill_holes(nd.binary_opening(bm, iterations=2))

    ys, xs = np.nonzero(bm); bx0, by0, bx1, by1 = xs.min(), ys.min(), xs.max(), ys.max()
    o = Image.open(f'{D}/checks/draft-sil-{v}.png').convert('L'); om = np.asarray(o) > 128
    ys, xs = np.nonzero(om); ox0, oy0, ox1, oy1 = xs.min(), ys.min(), xs.max(), ys.max()
    s = (by1 - by0) / (oy1 - oy0)                            # match collar-top-to-hem height
    crop = Image.fromarray((om[oy0:oy1 + 1, ox0:ox1 + 1] * 255).astype(np.uint8))
    crop = crop.resize((int(crop.width * s), int(crop.height * s)))
    m = Image.new('L', b.size, 0)
    def waist_c(mask, y0, y1, frac=0.24):   # middle of the torso run at the waist row, not the bounding box
        r = int(y0 + frac * (y1 - y0)); row = mask[r]; c = int(np.nonzero(row)[0].mean())
        while not row[c]: c += 1
        a = c; b2 = c
        while a > 0 and row[a - 1]: a -= 1
        while b2 < len(row) - 1 and row[b2 + 1]: b2 += 1
        return (a + b2) / 2
    cx_b = waist_c(bm, by0, by1); cx_o = (waist_c(om, oy0, oy1) - ox0) * s
    m.paste(crop, (int(cx_b - cx_o), by0))
    mm = np.asarray(m) > 127
    iou = (mm & bm).sum() / (mm | bm).sum()
    edge = np.asarray(m.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.MaxFilter(5))) > 60
    out = ba.copy()
    out[mm & ~bm] = (out[mm & ~bm] * 0.4 + np.array([230, 40, 40]) * 0.6)   # ours where the blueprint isn't
    out[bm & ~mm] = (out[bm & ~mm] * 0.4 + np.array([40, 120, 230]) * 0.6)  # blueprint where ours isn't
    out[edge] = (255, 30, 30)
    t = Image.fromarray(out.clip(0, 255).astype(np.uint8)); tiles.append(t)
    print(v, 'IoU %.2f' % iou, 'ours-only %d%%' % (100 * (mm & ~bm).sum() / bm.sum()), 'missing %d%%' % (100 * (bm & ~mm).sum() / bm.sum()))
W = sum(t.width for t in tiles); sheet = Image.new('RGB', (W, tiles[0].height)); x = 0
for t in tiles: sheet.paste(t, (x, 0)); x += t.width
sheet = sheet.resize((sheet.width * 2 // 3, sheet.height * 2 // 3)); sheet.save(f'{D}/overlay.png'); print(sheet.size)
