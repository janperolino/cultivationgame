import sys
from PIL import Image
import numpy as np
ref = Image.open(sys.argv[1]).convert('RGB')
body = Image.open(sys.argv[2]).convert('RGBA')
out = sys.argv[3]
a = np.array(body)[..., 3]
xs = np.where(a.max(0) > 0)[0]
left, right = xs.min(), xs.max()
W = 1700
shift = 330 - left                      # left fingertip lands at x=330, right of the labels
canvas = Image.new('RGB', (W, ref.height), (175, 175, 175))
canvas.paste(body, (shift, 0), body)
# The labels and line starts from the reference, as drawn (x < 300 holds nothing of the body there).
strip = np.array(ref.crop((0, 0, 300, ref.height))).astype(int)
tint = (strip[..., 0] - strip[..., 1]) > 8      # the old lines' soft edges, cleared before the lines go back
strip[tint] = (175, 175, 175)
canvas.paste(Image.fromarray(strip.astype(np.uint8)), (0, 0))
ra = np.array(ref).astype(int)
red = (ra[..., 0] - ra[..., 1] > 60)
cnt = red[:, 217:807].sum(1)
cand = [y for y in range(ref.height) if cnt[y] > 300]
groups = []
for y in cand:
    if groups and y - groups[-1][-1] <= 1: groups[-1].append(y)
    else: groups.append([y])
rows = []
for g in groups:                        # each line two pixels thick, its two strongest rows
    rows += sorted(sorted(g, key=lambda y: -cnt[y])[:2])
c = np.array(canvas)
line_end = right + shift + 90
for y in rows:
    c[y, 217:line_end + 1] = (212, 108, 109)
Image.fromarray(c).save(out)
print('rows', rows, 'fingertips', left + shift, right + shift, 'line end', line_end)
