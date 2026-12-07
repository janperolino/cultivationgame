# Step one for a garment: her flat silhouette (base-silhouettes.py) laid over each blueprint view (front, back,
# left, right; right is her mirrored left), red where her body shows outside the dress, cyan her outline, amber the
# neckline/band rows 401, 492, 550. Prints the dress's top and hem heights and the body pixels outside it per band of
# height. An optional <view>-open.png in the blueprint folder (white = open) marks openings the picture paints over,
# like a slit showing the skirt's inside, so her body counts as showing there. Run with system Python (Pillow, numpy, scipy):
#   py -3 -I tools/blender/blueprint-body-check.py <blueprint dir> art/source/3d/garments/silhouettes-f <out.png>
import sys, os, numpy as np
from PIL import Image
import scipy.ndimage as nd
BP, SIL, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
Z = lambda y: 0.84 + (768 - y) * 1.95 / 1536
tiles = []
for v in ('front', 'back', 'left', 'right'):
    b = np.asarray(Image.open(f'{BP}/{v}.png').convert('RGB')).astype(float)
    neutral = (b.max(2) - b.min(2)) <= 8                   # the backdrop is colourless grey; grey-teal trim isn't
    dm = ~((np.abs(b - b[8, 8]).sum(2) <= 30) & neutral)
    dm = nd.binary_opening(dm, iterations=2)
    holes, n = nd.label(nd.binary_fill_holes(dm) & ~dm); sz = nd.sum(holes > 0, holes, range(1, n + 1))
    dm |= np.isin(holes, 1 + np.nonzero(sz < 1500)[0])
    if os.path.exists(f'{BP}/{v}-open.png'):   # openings the picture paints over (a slit showing the skirt's inside):
        dm &= ~(np.asarray(Image.open(f'{BP}/{v}-open.png').convert('L')) > 127)   # white = open, her body shows there
    sv ='left' if v == 'right' else v
    s = np.asarray(Image.open(f'{SIL}/silhouette-{sv}.png').convert('RGB')).astype(float)
    bm = np.abs(s - s[8, 8]).sum(2) > 30
    if v == 'right': bm = bm[:, ::-1]
    out = bm & ~dm
    ys, xs = np.nonzero(dm); print(f'\n{v}: dress top y{ys.min()} (z {Z(ys.min()):.3f})  hem y{ys.max()} (z {Z(ys.max()):.3f})  width {xs.min()}-{xs.max()}')
    for y0 in range(300, 1500, 60):
        k = out[y0:y0 + 60].sum()
        if k > 30: print(f'  y{y0}-{y0+60} (z {Z(y0+60):.2f}-{Z(y0):.2f}): {k} body px outside the dress')
    t = b.copy(); t[out] = t[out] * 0.3 + np.array([255, 40, 40]) * 0.7
    edge = bm ^ nd.binary_erosion(bm, iterations=2); t[edge] = (0, 230, 255)
    for y in (401, 492, 550): t[y, ::4] = (255, 220, 0)
    tiles.append(t)
sh = np.concatenate(tiles, 1).clip(0, 255).astype(np.uint8)
Image.fromarray(sh).resize((sh.shape[1] // 2, sh.shape[0] // 2)).save(OUT)
