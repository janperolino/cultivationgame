"""The terrace-band study (docs/mockups/r5-10-terraces.md): draws terraces-dump.ts's heights at the painting's 40-degree
view, in the painting's colours and light, so a layout can be judged beside the painted arena by its shapes alone.
  python tools/look-study/terraces-render.py <dump dir> <name> <out.png>
Flat colours, a sun from the upper left with cast shadows, strata on the walls, mist on the floor; no textures."""
import json
import math
import sys

import numpy as np
from PIL import Image

src, name, dst = sys.argv[1], sys.argv[2], sys.argv[3]
meta = json.load(open(f"{src}/{name}.json"))
N, STEP, HALF = meta["n"], meta["step"], meta["half"]
H = np.fromfile(f"{src}/{name}.h.bin", dtype=np.float32).reshape(N, N)
M = np.fromfile(f"{src}/{name}.m.bin", dtype=np.uint8).reshape(N, N)

E = math.radians(40)
S = 8.0  # pixels a metre
W = N * STEP * S
rng = np.random.default_rng(7)


def vnoise(scale, seed):
    """A smooth value noise on the samples' grid, 0 to 1."""
    g = np.random.default_rng(seed).random((int(N / scale) + 3, int(N / scale) + 3))
    ix = np.arange(N) / scale
    i0 = ix.astype(int)
    t = ix - i0
    t = t * t * (3 - 2 * t)
    a = g[i0][:, i0] * (1 - t)[None, :] + g[i0][:, i0 + 1] * t[None, :]
    b = g[i0 + 1][:, i0] * (1 - t)[None, :] + g[i0 + 1][:, i0 + 1] * t[None, :]
    return a * (1 - t)[:, None] + b * t[:, None]


# shading of the tops: the slope's normal against a sun from the upper left (north-west, 45 degrees up)
gy, gx = np.gradient(H, STEP)
nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
sun = np.array([-0.55, -0.55, 0.63])
sun = sun / np.linalg.norm(sun)
lam = np.clip((-gx * sun[0] - gy * sun[1] + sun[2]) * nz, 0, 1)

# cast shadows: march toward the sun
shadow = np.zeros((N, N), bool)
rise = STEP * math.sqrt(2) * sun[2] / math.hypot(sun[0], sun[1])
for k in range(1, 90):
    sh = np.full((N, N), 0.0, np.float32)
    sh[k:, k:] = H[:-k, :-k]
    shadow |= sh > H + k * rise + 0.05

n1, n2, n3 = vnoise(18, 1), vnoise(5, 2), vnoise(60, 3)
floor = np.stack([0.40, 0.42, 0.45]) + (n2[..., None] - 0.5) * 0.06
grass = np.stack([0.64, 0.54, 0.33]) * (0.9 + 0.2 * n1[..., None])
green = np.stack([0.46, 0.50, 0.30])
tops = np.where((n2 > 0.62)[..., None], grass * 0.55 + green * 0.45, grass)
upl = np.stack([0.70, 0.60, 0.37]) * (0.9 + 0.2 * n1[..., None])
upl = np.where((n2 > 0.66)[..., None], upl * 0.6 + green * 0.4, upl)
col = np.where((M == 0)[..., None], floor, np.where((M == 2)[..., None], upl, tops))
col = col * (0.55 + 0.6 * lam[..., None])
# mist pooling in the lowest ground
mist = np.clip((n3 - 0.45) * 2.2, 0, 1) * (M == 0)
col = col * (1 - 0.35 * mist[..., None]) + np.array([0.74, 0.75, 0.77]) * 0.35 * mist[..., None]
col = np.where(shadow[..., None], col * np.array([0.55, 0.58, 0.72]), col)
col = np.clip(col, 0, 1)

hmax = float(H.max())
OFF = hmax * math.cos(E) * S + 20
Hpx = int(N * STEP * math.sin(E) * S + OFF + 10)
img = np.zeros((Hpx, int(W), 3), np.float32)
img[:] = (0.15, 0.15, 0.16)
xs = (np.arange(int(W)) / S / STEP).astype(int).clip(0, N - 1)
ybuf = (N - 1) * STEP * math.sin(E) * S - H[N - 1, xs] * math.cos(E) * S + OFF + 2
colw = vnoise(3, 9)[0]  # columns on the walls
for j in range(N - 1, -1, -1):
    h = H[j, xs]
    ytop = j * STEP * math.sin(E) * S - h * math.cos(E) * S + OFF
    hn = H[min(N - 1, j + 1), xs]
    cliff = h - hn > 0.6
    span = np.ceil(ybuf - ytop).astype(int)
    if span.max() <= 0:
        continue
    topc = col[j, xs]
    topw = STEP * math.sin(E) * S + 0.5
    for o in range(int(span.max())):
        py = np.floor(ytop).astype(int) + o
        ok = (py < ybuf) & (py >= 0) & (o < span)
        if not ok.any():
            continue
        isface = cliff & (o > topw)
        # the wall: its height at this pixel, strata bands, jointed columns, lit warm, darker toward its foot
        wh = h - (o - topw) / (math.cos(E) * S)
        strata = 0.85 + 0.15 * np.sin(wh * 2 * math.pi / 0.8) + 0.08 * np.sin(wh * 2 * math.pi / 2.3 + 1)
        joint = 0.82 + 0.18 * colw[(np.arange(int(W)) // 3) % N]
        foot = np.clip((wh - hn) / 1.5, 0.55, 1)
        face = np.stack([0.66, 0.38, 0.20]) * (strata * joint * foot)[:, None]
        face = np.where((h - wh < 0.25)[:, None], np.array([0.85, 0.66, 0.40]), face)  # the lit lip
        c = np.where(isface[:, None], face, topc)
        cols = np.nonzero(ok)[0]
        img[py[cols], cols] = c[cols]
    ybuf = np.minimum(ybuf, np.floor(ytop))

# the two duel starts, a figure 1.8 m tall each, for scale
for sx, sy in meta["starts"]:
    i = int((sx + HALF) / STEP)
    j = int((sy + HALF) / STEP)
    x = int((sx + HALF) * S)
    y0 = int(j * STEP * math.sin(E) * S - H[j, i] * math.cos(E) * S + OFF)
    img[y0 - int(1.8 * math.cos(E) * S) : y0, x - 3 : x + 3] = (0.75, 0.15, 0.12)

# a warm grade, as the painting's
img = np.clip(img * np.array([1.06, 1.0, 0.92]) + 0.02, 0, 1)
Image.fromarray((img * 255).astype(np.uint8)).save(dst)
print(dst, img.shape)
