# Marvelous Designer script: the navy-jade sheet's white inner robe (art/source/3d/garments/designs/navy-jade-robe, step 1), cut as hanfu is
# cut, from near-rectangles, sized to basebody-f (tools/blender/garment-avatar.py measured her), sewn and draped.
# In MD: File > Import > Python Script File, pick this file, press Run Script in the Python editor. It prints each step.
#   1. imports the avatar (basebody-f, posed with Tripo's arms out, in mm) with automatic arrangement points;
#   2. draws the pieces: Back, FrontL (the outer front, crossing over to her right), FrontR (under), SleeveL, SleeveR;
#   3. sews them (shoulders, sides, sleeves' underarm seams, sleeves into the armholes);
#   4. places each piece on the avatar's arrangement points and simulates;
#   5. exports the garment alone as OBJ (thin, mm, one object per piece) for tools/blender/garment-import.py.
# Set STEPS to run only some steps (e.g. after fixing a piece by hand, run just 'export').
# Lengths in mm. Mid-thigh length, plain sleeves (Jan's picks); the crossed collar edge is the front panels' diagonal.
import os

STEPS = ('pattern', 'sew')  # Jan places the pieces himself; the full run was ('avatar', 'pattern', 'sew', 'place', 'simulate', 'export')
ROOT = 'C:/Users/Jan Perolino/Projects/cultivationgame/art/source/3d/garments/md'
AVATAR = ROOT + '/basebody-f-avatar.obj'
OUT = ROOT + '/inner-robe/inner-robe.obj'

# --- sizes (basebody-f: hips 888 around at 943 high, shoulders' top ~1360, mid-thigh 752, upper arm 320 around)
L = 600.0          # shoulder top to hem (mid-thigh)
WB = 400.0         # back panel's width at the shoulders
FLARE = 100.0      # each side seam leans out this much by the hem, so she can stride
NECK = 70.0        # half the back neck opening
AH = 200.0         # armhole depth: half the sleeve's girth
OVERLAP = 160.0    # how far each front crosses past the centre
DIAG = 300.0       # the collar diagonal drops this far from the neck point to the front's inner edge
SL = 380.0         # sleeve length from the dropped shoulder
SG = 2 * AH        # sleeve girth
S = WB / 2 - NECK  # shoulder seam length
WF = WB / 2 + OVERLAP


def log(*a):
    print('[inner-robe]', *a)


def P(pts):  # straight points only
    return [(float(x), float(y), 0) for x, y in pts]


# Each piece: points in order (line i runs from point i to point i+1), seen from outside.
PIECES = {
    # x from her left side (seen from behind) to her right; lines: 0 hem, 1 right side, 2 right armhole,
    # 3 right shoulder, 4 back neck, 5 left shoulder, 6 left armhole, 7 left side
    'Back': P([(-FLARE, 0), (WB + FLARE, 0), (WB, L - AH), (WB, L), (WB / 2 + NECK, L), (WB / 2 - NECK, L),
               (0, L), (0, L - AH)]),
    # seen from the front, her left side on the right; x 0 is the inner edge (past the centre, on her right)
    # lines: 0 hem, 1 side, 2 armhole, 3 shoulder, 4 collar diagonal, 5 inner edge
    'FrontL': P([(0, 0), (WF + FLARE, 0), (WF, L - AH), (WF, L), (WF - S, L), (0, L - DIAG)]),
    # seen from the front, her right side on the left; x 0 is her right side
    # lines: 0 hem, 1 inner edge, 2 collar diagonal, 3 shoulder, 4 armhole, 5 side
    'FrontR': P([(-FLARE, 0), (WF, 0), (WF, L - DIAG), (S, L), (0, L), (0, L - AH)]),
    # x along the arm (0 at the shoulder), y round it; lines: 0 underarm a, 1 cuff, 2 underarm b,
    # 3 shoulder end from underarm to top, 4 shoulder end from top to underarm
    'SleeveL': P([(0, 0), (SL, 0), (SL, SG), (0, SG), (0, SG / 2)]),
    'SleeveR': P([(0, 0), (SL, 0), (SL, SG), (0, SG), (0, SG / 2)]),
}
# Seams: (piece A, line, piece B, line, same) - same: both lines run the same way along the seam.
SEAMS = [
    ('Back', 5, 'FrontL', 3, False),   # left shoulder: back neck->corner, front corner->neck
    ('Back', 3, 'FrontR', 3, False),   # right shoulder
    ('Back', 7, 'FrontL', 1, False),   # left side seam
    ('Back', 1, 'FrontR', 5, False),   # right side seam
    ('SleeveL', 0, 'SleeveL', 2, False),  # underarm seams
    ('SleeveR', 0, 'SleeveR', 2, False),
    ('SleeveL', 3, 'FrontL', 2, True),    # left sleeve: front half to the front armhole (underarm -> top both)
    ('SleeveL', 4, 'Back', 6, True),      # back half to the back armhole (top -> underarm both)
    ('SleeveR', 3, 'FrontR', 4, False),   # right sleeve
    ('SleeveR', 4, 'Back', 2, False),
]
# Where each piece goes: words looked for in the avatar's arrangement point names, best match first.
PLACE = {
    'Back': [('back', 'body'), ('back', 'torso'), ('back',)],
    'FrontL': [('front', 'body', 'left'), ('front', 'left'), ('front', 'body'), ('front',)],
    'FrontR': [('front', 'body', 'right'), ('front', 'right'), ('front', 'body'), ('front',)],
    'SleeveL': [('arm', 'left', 'front'), ('arm', 'left'), ('left', 'arm'), ('arm_l',), ('arm',)],
    'SleeveR': [('arm', 'right', 'front'), ('arm', 'right'), ('right', 'arm'), ('arm_r',), ('arm',)],
}

import import_api, export_api, pattern_api, utility_api  # noqa: E402  (MD's modules)
try:
    import ApiTypes
except ImportError:
    ApiTypes = None


def options():
    return ApiTypes.ImportExportOption() if ApiTypes else import_api.ImportExportOption()


index = {}

if 'avatar' in STEPS:
    o = options()
    for k, v in (('ImportObjectType', 0), ('bAddArrangementPoints', True), ('scale', 1.0)):
        try: setattr(o, k, v)
        except Exception as e: log('option', k, 'not set:', e)
    ok = False
    for f in ('ImportOBJ', 'ImportAvatar'):
        if hasattr(import_api, f):
            try:
                ok = getattr(import_api, f)(AVATAR, o); log(f, AVATAR, '->', ok); break
            except Exception as e:
                log(f, 'failed:', e)
    if ok is False:
        log('AVATAR NOT IMPORTED: import it by hand (File > Import > OBJ, unit mm, Auto add arrangement points),'
            ' then set STEPS without "avatar" and run again.')

if 'pattern' in STEPS:
    x0 = 0.0
    for name, pts in PIECES.items():
        i = pattern_api.CreatePatternWithPoints(pts)
        pattern_api.SetPatternPieceName(i, name)
        try: pattern_api.SetPatternPiecePos(i, x0, 0.0)
        except Exception as e: log('pos', name, e)
        x0 += max(p[0] for p in pts) - min(p[0] for p in pts) + 150
        index[name] = i
        log('piece', name, 'index', i, 'points', len(pts))
    log('pattern api line functions:', [f for f in dir(pattern_api) if 'Line' in f or 'Seg' in f][:40])
else:
    for i in range(pattern_api.GetPatternCount()):
        try: index[pattern_api.GetPatternPieceName(i)] = i
        except Exception: pass

if 'sew' in STEPS:
    for a, la, b, lb, same in SEAMS:
        try:
            r = pattern_api.AddSeamlinePairGroup(index[a], la, index[b], lb, True, same)
            log('sew', a, la, '<->', b, lb, 'same' if same else 'reversed', '->', r)
        except Exception as e:
            log('SEW FAILED', a, la, b, lb, e)

if 'place' in STEPS:
    try:
        points = pattern_api.GetArrangementList()
    except Exception as e:
        points = []; log('no arrangement list:', e)
    names = [str(p.get('name', p)) if hasattr(p, 'get') else str(p) for p in points]
    log('arrangement points:', names)
    for piece, wants in PLACE.items():
        pick = None
        for words in wants:
            pick = next((k for k, n in enumerate(names) if all(w in n.lower() for w in words)), None)
            if pick is not None: break
        if pick is None:
            log('no arrangement point for', piece); continue
        try:
            pattern_api.SetArrangement(index[piece], pick); log('place', piece, 'on', names[pick])
        except Exception as e:
            log('PLACE FAILED', piece, e)

if 'simulate' in STEPS:
    try:
        utility_api.Simulate(200); log('simulated 200 frames')
    except Exception as e:
        log('simulate failed (press Simulate, space bar, by hand):', e)

if 'export' in STEPS:
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    o = options()
    for k, v in (('bExportGarment', True), ('bExportAvatar', False), ('bSingleObject', False), ('bThin', True),
                 ('scale', 1.0)):
        try: setattr(o, k, v)
        except Exception as e: log('option', k, 'not set:', e)
    try:
        log('exported', export_api.ExportOBJ(OUT, o))
    except Exception as e:
        log('EXPORT FAILED (File > Export > OBJ by hand: garment only, thin, mm, not single object):', e)
