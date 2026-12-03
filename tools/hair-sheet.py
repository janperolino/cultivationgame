# R4.2: draws the hair sheet template (src/ui/realtime/hair/template.png): python tools/hair-sheet.py <out.png>
import sys
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]
S = 1024
im = Image.new('RGB', (S, S), (128, 128, 128))
d = ImageDraw.Draw(im)
def font(n):
    for f in ('arial.ttf', 'DejaVuSans.ttf'):
        try:
            return ImageFont.truetype(f, n)
        except OSError:
            pass
    return ImageFont.load_default()
pieces = {
    'fall': ((0, 0, 768, 1024), ['FALL OF HAIR down the back, seen from above.', 'Root at the top (the nape), tips at the bottom.',
             'Strands run top to bottom; the game cuts it', 'into 5 vertical strips, one a lock.', 'Fill edge to edge.']),
    'crown': ((768, 0, 256, 256), ['TOP OF THE HEAD', 'from above, round.', 'Top edge = the nape.']),
    'bun': ((768, 256, 256, 256), ['BUN / TOPKNOT', 'from above, round.']),
}
for name, ((x, y, w, h), lines) in pieces.items():
    d.rectangle([x + 2, y + 2, x + w - 3, y + h - 3], fill=(235, 232, 225), outline=(200, 60, 60), width=3)
    if name != 'fall':
        d.ellipse([x + 14, y + 14, x + w - 15, y + h - 15], outline=(200, 60, 60), width=3)
    big = 40 if w > 300 else 22
    small = 26 if w > 300 else 15
    d.text((x + 20, y + (20 if w > 300 else 60)), name, fill=(40, 40, 40), font=font(big))
    ly = y + (80 if w > 300 else 90)
    for ln in lines:
        d.text((x + 20, ly), ln, fill=(60, 60, 60), font=font(small))
        ly += small + 8
# arrows on the fall: root to tip
for k in range(5):
    cx = int(768 * (k + 0.5) / 5)
    d.line([cx, 330, cx, 960], fill=(60, 120, 200), width=3)
    d.polygon([(cx - 10, 940), (cx + 10, 940), (cx, 965)], fill=(60, 120, 200))
im.save(out)
print('saved', out)
