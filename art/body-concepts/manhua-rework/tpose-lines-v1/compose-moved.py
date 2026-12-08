# The reference sheet's labels moved to new line rows: compose-moved.py <ref> <render> <out> name=row ...
import sys
from PIL import Image
import numpy as np
ref = np.array(Image.open(sys.argv[1]).convert('RGB')).astype(int)
body = Image.open(sys.argv[2]).convert('RGBA')
out = sys.argv[3]
new = dict(a.split('=') for a in sys.argv[4:])
names = ['neck', 'shoulder', 'bust', 'underbust', 'waist', 'hips', 'knee', 'ankle']
old = [324, 354, 426, 491, 518, 716, 983, 1356]     # each line's top row in the reference
bg = (175, 175, 175)
Hh = ref.shape[0]
a = np.array(body)[..., 3]
xs = np.where(a.max(0) > 0)[0]
left, right = xs.min(), xs.max()
shift = 330 - left
W = right + shift + 90 + 218          # the reference's right margin past the line end
canvas = Image.new('RGB', (W, Hh), bg)
canvas.paste(body, (shift, 0), body)
c = np.array(canvas)
white = (ref.min(2) > 195) & (np.abs(ref[..., 0] - ref[..., 2]) < 20)
line_end = right + shift + 90
for i, (n, oy) in enumerate(zip(names, old)):
    ny = int(new[n])
    # the label: white text above its line and below the line above, left of x=300
    top = max(oy - 34, old[i - 1] + 2 if i else 0)
    win = white[top:oy, 150:300]
    ys, xs_ = np.where(win)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs_.min(), xs_.max() + 1
    patch = ref[top + y0:top + y1 + 1, 150 + x0:150 + x1 + 1]
    # soft text edges: blend by brightness over the plain background
    t = np.clip((patch.mean(2) - 175) / (235 - 175), 0, 1)[..., None]
    dy = ny - oy
    region = c[top + y0 + dy:top + y1 + 1 + dy, 150 + x0:150 + x1 + 1].astype(float)
    c[top + y0 + dy:top + y1 + 1 + dy, 150 + x0:150 + x1 + 1] = (region * (1 - t) + patch * t).astype(np.uint8)
for n in names:
    ny = int(new[n])
    c[ny:ny + 2, 217:line_end + 1] = (212, 108, 109)
Image.fromarray(c).save(out)
print('fingertips', left + shift, right + shift)
