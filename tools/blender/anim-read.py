# R5.17: reads Jan's hand fixes to a clip back into its script (.claude/skills/animation/SKILL.md, step 7). Jan opens
# the clip's blend (anim-<clip>.py's output) in Blender and turns bones in the clip's action (`Rush_Loop`) on the
# frames that are wrong; this measures each bone against the clip as the script made it (`Rush_Loop (scripted)`,
# kept in the same blend) and writes the difference into the script's FIXES: per bone, per frame, a turn about the
# world's axes in degrees (the hips' shift in metres), each bone's own once the bones above it are taken off, so the
# clip rebuilds from the script with his fixes in it. Run the script again afterwards to rebuild the clip.
#   blender -b <his saved.blend> -P tools/blender/anim-read.py -- tools/blender/anim-rush.py [Rush_Loop,Run_Loop]
# or in the live Blender (Blender MCP), on the blend he has open, not saved:
#   ARGS = ['<repo>/tools/blender/anim-rush.py', 'Rush_Loop']; exec(open('<repo>/tools/blender/anim-read.py').read())
# A bone whose fixes are all under `LEAST` degrees (and the hips under 1 mm) is left out.
import bpy, sys, os, math, ast, pprint
from mathutils import Matrix, Quaternion, Vector

LEAST = 0.3

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(globals().get('ARGS', []))
script = argv[0]
src = open(script, encoding='utf-8').read()
head, rest_ = src.split('# FIXES-BEGIN', 1)
block, tail = rest_.split('# FIXES-END', 1)
line, body = block.split('\n', 1)
fixes = ast.literal_eval(body.split('=', 1)[1].strip())
clips = argv[1].split(',') if len(argv) > 1 else list(fixes)

arm = bpy.data.objects['Armature']
W = arm.matrix_world
sc = bpy.context.scene
ad = arm.animation_data
was = (ad.action, ad.action_slot, sc.frame_current)
# the bones a clip keys, parents first, each with the nearest keyed bone above it
keyed = [b for b in arm.data.bones if b.name.startswith('J_Bip_')]
names = {b.name for b in keyed}
def above(b):
    p = b.parent
    while p and p.name not in names: p = p.parent
    return p.name if p else None
up = {b.name: above(b) for b in keyed}


def world(action, f):
    ad.action = action
    ad.action_slot = action.slots[0]
    sc.frame_set(f)
    return {b.name: (W @ arm.pose.bones[b.name].matrix) for b in keyed}


for clip in clips:
    made, fixed = bpy.data.actions.get(f'{clip} (scripted)'), bpy.data.actions.get(clip)
    if not made or not fixed:
        print(f'READ {clip}: no "{clip}" and "{clip} (scripted)" in this blend, skipped')
        continue
    f0, f1 = (int(x) for x in made.frame_range)
    got = {}
    for f in range(f0, f1):
        a, s = world(fixed, f), world(made, f)
        d = {n: a[n].to_quaternion() @ s[n].to_quaternion().inverted() for n in a}
        for n in a:
            own = d[n] @ d[up[n]].inverted() if up[n] else d[n]
            e = own.to_euler('XYZ')
            got.setdefault(n, {})[f] = tuple(round(math.degrees(v), 2) for v in e)
        dl = a['J_Bip_C_Hips'].translation - s['J_Bip_C_Hips'].translation
        got.setdefault('J_Bip_C_Hips@loc', {})[f] = tuple(round(v, 4) for v in dl)
    out = {}
    for n, keys in got.items():
        least = 0.001 if n.endswith('@loc') else LEAST
        on = {f for f, k in keys.items() if max(abs(v) for v in k) >= least}
        if not on: continue
        # (a frame with no fix is kept only where it bounds one, round the loop: the script eases between keys)
        span = f1 - f0
        near = {f0 + (f - f0 + d) % span for f in on for d in (-1, 1)}
        out[n] = {f: tuple(v + 0.0 if f in on else 0.0 for v in k) for f, k in keys.items() if f in on or f in near}
    fixes[clip] = out
    print(f'READ {clip}: {len(out)} bones fixed' + (f' ({", ".join(sorted(out))})' if out else ''))

ad.action, ad.action_slot = was[0], was[1]
sc.frame_set(was[2])
text = pprint.pformat(fixes, width=118, sort_dicts=True)
src = head + '# FIXES-BEGIN' + line + '\nFIXES = ' + text + '\n# FIXES-END' + tail
open(script, 'w', encoding='utf-8', newline='\n').write(src)
print('READ written into', script)
