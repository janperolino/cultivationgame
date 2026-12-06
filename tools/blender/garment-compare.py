# Lays a garment draft on a blueprint drawn on the body's own underlays (base-silhouettes.py), pixel for pixel: both
# share one camera (ortho 1.95 m, 1024x1536, centred at z 0.84), so no scaling or centring. Reads the draft's flat
# renders in <garment>/checks/ (sil-<view>.png the robe white on black, parts-<view>.png cloth white, gold red,
# waistband blue on green, look-<view>.png shaded) and the blueprint's <garment>/blueprint/<view>.png; our left view
# (camera at +X) goes with the blueprint's left.png. Prints per view the outline IoU, the solid-gold IoU, the gold
# rows down the middle and the widths every 40 px, in cm; writes in <garment>:
#   compare-outline.png  red = ours only, blue = the blueprint only
#   compare-gold.png     magenta = gold on ours only, green = solid gold on the blueprint only, yellow = our gold's edges
#   compare-blend.png    our shaded render half see-through over the blueprint
# and blueprint/mask-<view>.png, the dress's mask with small holes filled and <view>-open.png's openings taken out (light peonies are near the backdrop's
# grey), which garment-texture.py samples within.
# Needs Pillow, numpy, scipy (system Python):
#   py -3 -I tools/blender/garment-compare.py art/source/3d/garments/black-gold-robe
import sys, os
import numpy as np
from PIL import Image
import scipy.ndimage as nd

D = sys.argv[1]
VIEWS = sys.argv[2].split(',') if len(sys.argv) > 2 else ['front', 'left', 'back']
CM = 195 / 1536                                            # cm per pixel
Z = lambda y: 0.84 + (768 - y) * 1.95 / 1536


def runs(col):
    d = np.diff(np.r_[0, col.astype(int), 0]); return list(zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0] - 1))


def tint(img, mask, rgb, a=0.6):
    img[mask] = img[mask] * (1 - a) + np.array(rgb) * a


tiles = {'outline': [], 'gold': [], 'blend': []}
for v in VIEWS:
    b = np.asarray(Image.open(f'{D}/blueprint/{v}.png').convert('RGB')).astype(float)
    bm = nd.binary_opening(np.abs(b - b[8, 8]).sum(2) > 30, iterations=2)
    holes, n = nd.label(nd.binary_fill_holes(bm) & ~bm); sz = nd.sum(holes > 0, holes, range(1, n + 1))
    bm |= np.isin(holes, 1 + np.nonzero(sz < 1500)[0])
    op = f'{D}/blueprint/{v}-open.png'                         # openings the picture paints over (the robe's slit:
    opn = np.asarray(Image.open(op).convert('L')) > 128 if os.path.exists(op) else np.zeros(bm.shape, bool)
    bm &= ~opn                                                 # its inside, ghost-mannequin style), not dress
    Image.fromarray((bm * 255).astype(np.uint8)).save(f'{D}/blueprint/mask-{v}.png')   # for garment-texture.py
    r, g, bb = b[..., 0], b[..., 1], b[..., 2]
    gold = bm & (r > 120) & (r - bb > 50)
    bgold = nd.binary_opening(gold, iterations=2)                # solid gold (bands, trims), not fine embroidery
    om = np.asarray(Image.open(f'{D}/checks/sil-{v}.png').convert('L')) > 128
    pa = np.asarray(Image.open(f'{D}/checks/parts-{v}.png').convert('RGB')).astype(float)
    ref = np.array([(0, 255, 0), (255, 255, 255), (255, 0, 0), (0, 0, 255)], float)
    oc = np.argmin(((pa[:, :, None, :] - ref[None, None]) ** 2).sum(3), 2)
    ogold = oc == 2
    # (scored outside the openings: through a real slit ours shows the leg and the skirt's inside behind it)
    iou = (om & bm & ~opn).sum() / ((om | bm) & ~opn).sum()
    giou = (ogold & bgold).sum() / max(1, (ogold | bgold).sum())
    print(f'\n{v}: outline IoU {iou:.3f} (ours only {100 * (om & ~bm & ~opn).sum() / bm.sum():.1f}%, missing '
          f'{100 * (bm & ~om).sum() / bm.sum():.1f}%)   solid-gold IoU {giou:.2f}')
    ys = np.nonzero(bm.any(1))[0]; yo = np.nonzero(om.any(1))[0]
    print(f'  top z {Z(ys.min()):.3f} / ours {Z(yo.min()):.3f}   hem z {Z(ys.max()):.3f} / ours {Z(yo.max()):.3f}')
    cx = 512
    gr = lambda m: [(round(Z(a), 3), round(Z(e), 3)) for a, e in runs(m[:, cx - 4:cx + 5].mean(1) > 0.5) if e - a > 2]
    print('  gold rows down the middle (z top, bottom): blueprint', gr(bgold), ' ours', gr(ogold))
    rows = []
    for y in range(340, 1440, 40):
        wb, wo = bm[y].sum() * CM, om[y].sum() * CM
        lb = (np.nonzero(bm[y])[0][[0, -1]] - 512) * CM if bm[y].any() else (0, 0)
        lo = (np.nonzero(om[y])[0][[0, -1]] - 512) * CM if om[y].any() else (0, 0)
        rows.append((Z(y), wb, wo, lb, lo))
    print('  z: width blueprint/ours (cm), left edge b/o, right edge b/o')
    print('   ' + '\n   '.join(f'{z:.2f}: {wb:5.1f}/{wo:5.1f} {wo - wb:+5.1f}   L {lb[0]:+6.1f}/{lo[0]:+6.1f}  R {lb[1]:+6.1f}/{lo[1]:+6.1f}'
                              for z, wb, wo, lb, lo in rows))
    out = b.copy(); tint(out, om & ~bm, (230, 40, 40)); tint(out, bm & ~om, (40, 120, 230)); tiles['outline'].append(out)
    out = b.copy(); tint(out, ogold & ~bgold, (230, 40, 230), 0.7); tint(out, bgold & ~ogold, (40, 210, 60), 0.6)
    edge = ogold ^ nd.binary_erosion(ogold, iterations=2); out[edge] = (255, 230, 0); tiles['gold'].append(out)
    lk = np.asarray(Image.open(f'{D}/checks/look-{v}.png').convert('RGB')).astype(float)
    out = 0.5 * b + 0.5 * lk; tiles['blend'].append(out)
for k, t in tiles.items():
    sh = np.concatenate(t, 1)[300:1460].clip(0, 255).astype(np.uint8)
    Image.fromarray(sh).resize((sh.shape[1] * 2 // 3, sh.shape[0] * 2 // 3)).save(f'{D}/compare-{k}.png')
print('\nwrote compare-outline.png, compare-gold.png, compare-blend.png in', D)
