# Lays a garment draft over Jan's blueprint pictures and says where it differs.
# garment-draft-*.py writes the flat renders this reads: checks/draft-sil-<view>.png (the dress white on black) and
# checks/draft-parts-<view>.png (cloth white, trim red, corset blue, on green).
# Two kinds of blueprint:
#   - blueprint/{front,left,back}.png drawn on the body's own underlays (base-silhouettes.py): same camera as the
#     draft's renders (ortho 1.95 m, 1024x1536, centred at z 0.84, the arms posed alike), so the two are compared
#     pixel for pixel, nothing scaled or moved; its left.png faces the same way as our left view (camera at +X);
#   - blueprint/{front,right,back}.webp drawn on another mannequin (the first bell dress's): ours scaled
#     collar-to-hem and centred on the waist; its right.webp goes with our left view.
# Writes, in the garment folder:
#   overlay.png        the outline: red = ours only, blue = the blueprint only
#   overlay-parts.png  inside the outline: our part edges drawn on the blueprint (cyan cloth, yellow dark parts),
#                      magenta = dark on ours only, green = dark on the blueprint only
#   overlay-blend.png  ours (flat parts) half see-through over the blueprint
# and prints per view: outline IoU, dark-part IoU, the dark bands down the middle and the widths with each edge.
# Needs Pillow, numpy, scipy (system Python, not Blender's).
#   python -I tools/blender/garment-overlay.py art/source/3d/garments/archive/bell-dress
import sys, os
from PIL import Image, ImageFilter
import numpy as np
import scipy.ndimage as nd

D = sys.argv[1]
SAME_CAMERA = os.path.exists(f'{D}/blueprint/front.png')
if SAME_CAMERA:
    BP = {'front': 'front.png', 'left': 'left.png', 'back': 'back.png'}
    M_PX, Z0 = 1.95 / 1536, 0.84                    # metres per pixel; the height at the picture's middle row
    DARK_LUM = 150                                  # dark parts (band, trim) inside the dress's outline
else:
    BP = {'front': 'front.webp', 'left': 'right.webp', 'back': 'back.webp'}
    M_PX = 1.8 / 1000                               # our renders: ortho scale 1.8 m over 1000 px
    DARK_LUM = 120


def waist_c(mask, y0, y1, frac=0.24):
    """Middle of the torso run at the waist row, not the bounding box."""
    r = int(y0 + frac * (y1 - y0)); row = mask[r]; c = int(np.nonzero(row)[0].mean())
    while not row[c]: c += 1
    a = b = c
    while a > 0 and row[a - 1]: a -= 1
    while b < len(row) - 1 and row[b + 1]: b += 1
    return (a + b) / 2


def runs(col):
    """(start, end) of each True run in a 1D array."""
    d = np.diff(np.r_[0, col.astype(int), 0]); return list(zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0] - 1))


def tint(img, mask, rgb, a=0.6):
    img[mask] = img[mask] * (1 - a) + np.array(rgb) * a


sil_tiles, part_tiles, blend_tiles = [], [], []
for v in ('front', 'left', 'back'):
    b = Image.open(f'{D}/blueprint/{BP[v]}').convert('RGB'); ba = np.asarray(b).astype(float)
    bm = nd.binary_opening(np.abs(ba - ba[5, 5]).sum(2) > 30, iterations=2)
    holes, n = nd.label(nd.binary_fill_holes(bm) & ~bm)       # fill only small holes: the gap between sleeve and body
    sizes = nd.sum(holes > 0, holes, range(1, n + 1))          # is backdrop, not dress
    bm = bm | np.isin(holes, 1 + np.nonzero(sizes < 1500)[0])
    lum = ba.mean(2)
    bdark = nd.binary_opening(nd.binary_closing(bm & (lum < DARK_LUM), iterations=2), iterations=1) & bm

    om = np.asarray(Image.open(f'{D}/checks/draft-sil-{v}.png').convert('L')) > 128
    pa = np.asarray(Image.open(f'{D}/checks/draft-parts-{v}.png').convert('RGB')).astype(float)
    ref = np.array([(0, 255, 0), (255, 255, 255), (255, 0, 0), (0, 0, 255)], float)   # bg, cloth, trim, corset
    cls = np.argmin(((pa[:, :, None, :] - ref[None, None]) ** 2).sum(3), 2).astype(np.uint8)
    ys, xs = np.nonzero(bm); by0, by1 = ys.min(), ys.max()
    if SAME_CAMERA:
        if om.shape != bm.shape: sys.exit(f'{v}: our render is {om.shape[::-1]}, the blueprint {bm.shape[::-1]}')
        mm, oc = om, cls
        cm = 100 * M_PX
        zof = lambda y: Z0 + (bm.shape[0] / 2 - y) * M_PX
    else:
        ys, xs = np.nonzero(om); ox0, oy0, ox1, oy1 = xs.min(), ys.min(), xs.max(), ys.max()
        s = (by1 - by0) / (oy1 - oy0)                            # match collar-top-to-hem height
        cm = 100 * M_PX / s                                      # cm per blueprint pixel
        dx = int(waist_c(bm, by0, by1) - (waist_c(om, oy0, oy1) - ox0) * s)

        def place(arr, resample):
            """Our render cropped to the dress, scaled and placed on the blueprint canvas."""
            im = Image.fromarray(arr[oy0:oy1 + 1, ox0:ox1 + 1])
            im = im.resize((int(im.width * s), int(im.height * s)), resample)
            out = Image.new(im.mode, b.size, 0); out.paste(im, (dx, by0)); return np.asarray(out)
        mm = place((om * 255).astype(np.uint8), Image.BILINEAR) > 127
        oc = place(cls, Image.NEAREST)                           # 0 outside, 1 cloth, 2 trim, 3 corset
        zof = None
    odark = oc >= 2

    iou = (mm & bm).sum() / (mm | bm).sum()
    diou = (odark & bdark).sum() / max(1, (odark | bdark).sum())
    print(f'\n{v}: outline IoU {iou:.3f} (ours-only {100 * (mm & ~bm).sum() / bm.sum():.1f}%, '
          f'missing {100 * (bm & ~mm).sum() / bm.sum():.1f}%)   dark-parts IoU {diou:.3f}')
    where = (lambda y: f'z {zof(y):.3f}') if zof else (lambda y: f'{(y - by0) * cm:.0f} cm down')

    # dark bands straight down the middle (a 9 px wide strip, majority vote)
    cx = int(waist_c(bm, by0, by1))
    def bands(dk):
        col = dk[:, cx - 4:cx + 5].mean(1) > 0.5
        if zof: return [(round(zof(a), 3), round(zof(e), 3)) for a, e in runs(col) if e - a > 2]
        return [(float(round((a - by0) * cm, 1)), float(round((e - by0) * cm, 1))) for a, e in runs(col) if e - a > 2]
    print(f'  dark bands down the middle ({"top z, bottom z" if zof else "cm from the collar top"}):  '
          f'blueprint', bands(bdark), '  ours', bands(odark))

    # widths, and each side's edge: every 5 cm of height (same camera) or 5% of the dress's height
    rows = []
    ys_ = (range(by0 + 4, by1, int(round(0.05 / M_PX))) if zof else
           [int(by0 + f * (by1 - by0)) for f in np.arange(0.05, 1.0, 0.05)])
    for y in ys_:
        bx, ox = np.nonzero(bm[y])[0], np.nonzero(mm[y])[0]
        if not len(bx) or not len(ox): continue
        wb, wo = bm[y].sum() * cm, mm[y].sum() * cm
        rows.append((y, round(wb, 1), round(wo, 1), round(wo - wb, 1),
                     round((bx.min() - ox.min()) * cm, 1), round((ox.max() - bx.max()) * cm, 1)))
    print('  width (blueprint / ours / ours-minus; picture-left edge, picture-right edge: + = ours further out), cm:')
    for r in rows: print(f'    {where(r[0])}: {r[1]}/{r[2]}/{r[3]:+}  edges {r[4]:+} {r[5]:+}')
    worst = sorted(rows, key=lambda r: -abs(r[3]))[:3]
    print('  widest misses:', ', '.join(f'{r[3]:+} cm at {where(r[0])}' for r in worst))

    # 1. the outline
    out = ba.copy()
    tint(out, mm & ~bm, (230, 40, 40)); tint(out, bm & ~mm, (40, 120, 230))
    edge = np.asarray(Image.fromarray((mm * 255).astype(np.uint8)).filter(ImageFilter.FIND_EDGES).filter(ImageFilter.MaxFilter(5))) > 60
    out[edge] = (255, 30, 30); sil_tiles.append(out)

    # 2. inside: our part edges on the blueprint, and the dark parts compared
    out = ba.copy()
    tint(out, odark & ~bdark & bm, (230, 40, 230), 0.55); tint(out, bdark & ~odark, (40, 210, 60), 0.55)
    lines = (nd.grey_dilation(oc, 3) != nd.grey_erosion(oc, 3))
    out[lines & ((oc >= 2) | (nd.grey_dilation(oc, 3) >= 2))] = (255, 220, 0)
    out[lines & ~((oc >= 2) | (nd.grey_dilation(oc, 3) >= 2))] = (0, 230, 255)
    part_tiles.append(out)

    # 3. see-through: ours in flat tones over the blueprint, half and half
    tone = np.array([(0, 0, 0), (235, 235, 230), (60, 60, 65), (80, 80, 85)], float)[oc]
    out = ba.copy(); inside = oc > 0
    out[inside] = 0.5 * ba[inside] + 0.5 * tone[inside]
    blend_tiles.append(out)


def sheet(tiles, name):
    tiles = [Image.fromarray(t.clip(0, 255).astype(np.uint8)) for t in tiles]
    W = sum(t.width for t in tiles); sh = Image.new('RGB', (W, tiles[0].height)); x = 0
    for t in tiles: sh.paste(t, (x, 0)); x += t.width
    sh.resize((sh.width * 2 // 3, sh.height * 2 // 3)).save(f'{D}/{name}')


sheet(sil_tiles, 'overlay.png'); sheet(part_tiles, 'overlay-parts.png'); sheet(blend_tiles, 'overlay-blend.png')
print('\nwrote overlay.png, overlay-parts.png, overlay-blend.png in', D)
