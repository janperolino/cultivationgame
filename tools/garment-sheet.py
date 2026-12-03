"""R4.2: a garment sheet, the cloth's surface laid flat like a sewing pattern (Jan: "a template sheet, just like how
clothes can be made from a cloth and cut out").

Each piece of an outfit's cloth (src/ui/realtime/garments/sheet.json) is a flat rectangle: across the piece one way,
waist (or shoulder) to hem (or cuff) the other. The rig wraps each rectangle onto its moving mesh, so the motion and the
light stay the rig's and only the paint comes from the sheet.

    python tools/garment-sheet.py template OUT.png
        the blank template, each piece outlined and labelled, to hand ChatGPT to paint on
    python tools/garment-sheet.py unwrap ROBE_ATLAS.png SLEEVE.png OUT.png
        a first fill cut from painted cutouts (Sol's scholar study: a 2x2 robe atlas and one sleeve), each piece
        unwrapped column by column so its hem lands along the rectangle's bottom edge
"""

import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
LAYOUT = json.load(open(os.path.join(HERE, '..', 'src', 'ui', 'realtime', 'garments', 'sheet.json'), encoding='utf8'))
SIZE = LAYOUT['size']
PIECES = LAYOUT['pieces']


def font(size):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def template(out):
    """The blank sheet: each piece a pale rectangle outlined in red, its name and how it hangs written on it, its hem
    band (where trim and embroidery go) outlined in gold, the round torso piece drawn as a circle, and a seam mark on
    the pieces whose two ends meet round the body."""
    im = Image.new('RGBA', (SIZE, SIZE), (24, 24, 28, 255))
    d = ImageDraw.Draw(im)
    wraps = ('inner', 'belt', 'trousers', 'boot')
    for name, p in PIECES.items():
        x, y, w, h = p['rect']
        d.rectangle([x + 4, y + 4, x + w - 5, y + h - 5], fill=(214, 210, 200, 255), outline=(200, 60, 60, 255), width=4)
        if name == 'torso':
            d.ellipse([x + 20, y + 20, x + w - 21, y + h - 21], outline=(200, 60, 60, 255), width=3)
            c = (x + w // 2, y + h // 2)
            d.ellipse([c[0] - 30, c[1] - 30, c[0] + 30, c[1] + 30], outline=(120, 120, 120, 255), width=3)
        if p.get('band') == 'bottom':
            d.rectangle([x + 4, y + h - 5 - h // 7, x + w - 5, y + h - 5], outline=(200, 160, 60, 255), width=3)
        if name in wraps:
            # the seam: the left edge meets the right
            for xx in (x + 10, x + w - 11):
                d.line([xx, y + 10, xx, y + h - 11], fill=(60, 120, 200, 255), width=3)
        big = 40 if h >= 300 else 28
        small = 24 if h >= 300 else 18
        d.text((x + 20, y + 14), name, fill=(40, 40, 40, 255), font=font(big))
        words = p['note'].split(' ')
        line, ly = '', y + 14 + big + 10
        per = max(16, int(w / (small * 0.55)))
        for wd in words:
            if len(line) + len(wd) > per:
                d.text((x + 20, ly), line, fill=(70, 70, 70, 255), font=font(small))
                line, ly = '', ly + small + 6
            line += wd + ' '
        d.text((x + 20, ly), line, fill=(70, 70, 70, 255), font=font(small))
    im.save(out)


def unwarp(rgba, w, h, thresh=100, min_share=0.3):
    """Column by column: each column's opaque run (top edge to hem) stretched to the rectangle's height."""
    a = rgba[..., 3] > thresh
    cols = a.sum(axis=0)
    keep = np.where(cols > cols.max() * min_share)[0]
    x0, x1 = keep[0], keep[-1]
    tops = np.array([np.argmax(a[:, x]) if a[:, x].any() else 0 for x in range(rgba.shape[1])], float)
    bots = np.array([rgba.shape[0] - 1 - np.argmax(a[::-1, x]) if a[:, x].any() else 0 for x in range(rgba.shape[1])], float)
    # smooth the edges, so the stretch doesn't jitter between neighbouring columns
    k = 15
    ker = np.ones(k) / k
    tops = np.convolve(np.pad(tops, k // 2, mode='edge'), ker, mode='valid')
    bots = np.convolve(np.pad(bots, k // 2, mode='edge'), ker, mode='valid')
    out = np.zeros((h, w, 4), np.uint8)
    src = rgba.astype(np.float32)
    for i in range(w):
        fx = x0 + (x1 - x0) * (i / (w - 1))
        xi = int(round(fx))
        t, b = tops[xi] + 3, bots[xi] - 2
        ys = t + (b - t) * (np.arange(h) / (h - 1))
        y0 = np.clip(np.floor(ys).astype(int), 0, rgba.shape[0] - 2)
        f = (ys - y0)[:, None]
        px = (src[y0, xi] * (1 - f) + src[y0 + 1, xi] * f)
        out[:, i] = np.clip(px, 0, 255).astype(np.uint8)
    out[..., 3] = 255
    return out


def unwrap(robe_path, sleeve_path, out):
    robe = np.array(Image.open(robe_path).convert('RGBA'))
    sleeve = Image.open(sleeve_path).convert('RGBA')
    half = robe.shape[0] // 2
    quad = {
        'inner': robe[:half, :half],
        'panelL': robe[:half, half:],
        'panelR': robe[half:, :half],
        'back': robe[half:, half:],
    }
    sheet = np.zeros((SIZE, SIZE, 4), np.uint8)
    sheet[..., 3] = 255

    def place(name, img):
        x, y, w, h = PIECES[name]['rect']
        sheet[y:y + h, x:x + w] = img

    # the inner robe wraps all the way round: its painted front, then mirrored, so the two ends meet
    x, y, w, h = PIECES['inner']['rect']
    front = unwarp(quad['inner'], w // 2, h)
    place('inner', np.concatenate([front, front[:, ::-1]], axis=1))
    for name in ('panelL', 'panelR', 'back'):
        _, _, w, h = PIECES[name]['rect']
        place(name, unwarp(quad[name], w, h))
    _, _, w, h = PIECES['front']['rect']
    place('front', unwarp(quad['back'], w, h)[:, ::-1])
    # the sleeve lies on the diagonal, shoulder up and to the right: turned so it hangs straight down, then unwrapped
    turned = np.array(sleeve.rotate(45, resample=Image.BICUBIC, expand=True))
    _, _, w, h = PIECES['sleeve']['rect']
    place('sleeve', unwarp(turned, w, h))
    Image.fromarray(sheet).save(out)


if __name__ == '__main__':
    if len(sys.argv) >= 3 and sys.argv[1] == 'template':
        template(sys.argv[2])
    elif len(sys.argv) >= 5 and sys.argv[1] == 'unwrap':
        unwrap(sys.argv[2], sys.argv[3], sys.argv[4])
    else:
        print(__doc__)
        sys.exit(1)
