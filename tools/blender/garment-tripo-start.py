# The start of a fit: her base body and a Tripo garment (smart mesh, 1 m tall, untextured: an FBX in one piece, or
# Tripo's segmented glb in parts) in one file, the garment scaled to her, stood on the floor, centred on her waist (the
# middle of its edges there: a coat's tails and asymmetric panels skew any average), and her arms posed down to its
# sleeves' slope (measured above 1 m, where a coat doesn't flare; the bind takes whatever pose the armature is saved
# in). Then a hand fit, or garment-shrinkfit.py.
#   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-tripo-start.py -- \
#     <garment.fbx|glb> <out fit.blend> <Name> [scale] [names=<part>:<new name>,...]
# One piece is named <Name>; parts keep Tripo's names (tripo_part_N) unless `names` renames them (SleeveL and SleeveR
# tell garment-bind.py which arm a sleeve is on; her left is +X).
# Scale: Tripo's garments come 1 m tall; 1.509 is basebody-f's arm span over the bodysuit coat's (#51), checked by eye
# (feet on the floor, hips at her hips). Pass another for a garment that doesn't reach the floor.
# A one-piece FBX can be split here (the sleeve dress, #45):
#   loose=1                 each loose part of it a part of its own, named P00, P01, ... biggest first;
#   drop=<part>,...         parts deleted (the mannequin's: its shoulders and arms, hands, legs);
#   move=<part>:<dx>/<dy>/<dz>[/<sz>],...  parts moved (m, after scaling), and squashed to sz of their height about
#                           their foot (a stand collar made for a longer neck than hers);
# then `names` renames any of them. For a garment that doesn't reach the floor (the tattered coat, #50: its tails end
# at her calves), the scale comes from her torso and the garment is raised onto her:
#   lift=<m>                the whole garment raised that far after it is stood on the floor (its shoulders on hers);
#   lids=<part>:<m>         Tripo's lids across a garment's openings deleted (the trousers' waist and ankles, #53);
#   cut=<part>:<z>          a part's faces under that height deleted (the boots fused to the open robe's panel, #16);
#   arms=<deg>              her arms posed that far from straight down, instead of the slope measured from the
#                           sleeves (hanging drapes under a sleeve read as arms pointing down).
# For Tripo's HD mesh (the sheer hanfu, #44; off by default):
#   decimate=<vertices>     every part decimated to its share of that many vertices by area (`decmin` a part, 60);
#   widen=<x>               the garment that much wider across, about her middle (a slimmer mannequin than him).
# (Parts that are one piece in the model but coloured apart, a bodice and its corset,
# stay one: garment-colours.py colours them by height after the fit. Cut apart first, each half was fitted on its own
# and a gap opened along the cut.)
import bpy, sys, math, os, numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as gl

argv = sys.argv[sys.argv.index('--') + 1:]
src, out, name = argv[:3]
rest = [a for a in argv[3:] if '=' not in a]
opts = dict(a.split('=', 1) for a in argv[3:] if '=' in a)
s = float(rest[0]) if rest else 1.509
rename = dict(x.split(':') for x in opts.get('names', '').split(',') if x)
if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
body = bpy.data.objects['Body']; arm = bpy.data.objects['Armature']
B = np.array([(body.matrix_world @ v.co)[:] for v in body.data.vertices])
before = set(bpy.data.objects)
if src.lower().endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=src)
else: bpy.ops.import_scene.gltf(filepath=src)
new = [o for o in bpy.data.objects if o not in before]
parts = [o for o in new if o.type == 'MESH']
for o in parts:                                   # world transforms baked in, parents (Tripo's ROOT empty) dropped
    mw = o.matrix_world.copy(); o.parent = None; o.data.transform(mw); o.matrix_world.identity()
for o in new:
    if o not in parts: bpy.data.objects.remove(o)
if len(parts) == 1: parts[0].name = parts[0].data.name = name
if opts.get('loose') and len(parts) == 1:
    o = parts[0]
    bpy.context.view_layer.objects.active = o
    for x in bpy.data.objects: x.select_set(x is o)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
    parts = sorted([x for x in bpy.data.objects if x not in before and x.type == 'MESH'],
                   key=lambda x: -len(x.data.vertices))
    for k, x in enumerate(parts): x.name = x.data.name = f'P{k:02d}'
    print(f'split into {len(parts)} loose parts')
drop = [x for x in opts.get('drop', '').split(',') if x]
for x in [p for p in parts if p.name in drop]:
    print(f'dropped {x.name} ({len(x.data.vertices)} vertices)')
parts, gone = [p for p in parts if p.name not in drop], [p for p in parts if p.name in drop]
for x in gone: bpy.data.objects.remove(x)
# `decimate=<vertices>` (off by default; the sheer hanfu, #44, Tripo's HD mesh: 2.5 million vertices in 20 parts, far
# too heavy for the game and for the fit's checks): every part cut down by Blender's Decimate (collapse, which keeps
# the outline and the big folds) to its share of that many vertices by surface area, never under `decmin` (60) a part
# (the pendants), before anything else is done to it
if 'decimate' in opts:
    tot, mn = float(opts['decimate']), int(opts.get('decmin', 60))
    area = {o.name: sum(p.area for p in o.data.polygons) for o in parts}; At = sum(area.values())
    dg = bpy.context.evaluated_depsgraph_get(); n0 = sum(len(o.data.vertices) for o in parts)
    for o in parts:
        want = max(mn, tot * area[o.name] / At)
        if want >= len(o.data.vertices): continue
        m = o.modifiers.new('decimate', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = want / len(o.data.vertices)
        dg.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.remove(m)
        old = o.data; o.data = me; me.name = o.name; bpy.data.meshes.remove(old)
    print(f'decimated: {n0} -> {sum(len(o.data.vertices) for o in parts)} vertices')
G =np.concatenate([np.array([v.co[:] for v in o.data.vertices]) for o in parts]) * s
band = lambda P, z0, z1: P[(P[:, 2] > z0) & (P[:, 2] < z1) & (np.abs(P[:, 0]) < 0.2)]
lift = float(opts.get('lift', 0))
gz0 = G[:, 2].min(); G[:, 2] += lift - gz0
bt, gt = band(B, 0.95, 1.15), band(G, 0.95, 1.15)
off = np.array([(bt[:, 0].min() + bt[:, 0].max()) / 2 - (gt[:, 0].min() + gt[:, 0].max()) / 2,
                (bt[:, 1].min() + bt[:, 1].max()) / 2 - (gt[:, 1].min() + gt[:, 1].max()) / 2, lift - gz0])
mat = bpy.data.materials.new(name); mat.diffuse_color = (0.55, 0.62, 0.78, 1)
for o in parts:
    for v in o.data.vertices: v.co = Vector(np.array(v.co[:]) * s + off)
    o.data.update(); o.data.materials.clear(); o.data.materials.append(mat)
G[:, :2] += off[:2]
# `widen=<x>` (off by default; the sheer hanfu, #44): the whole garment that much wider (x only, about her middle):
# Tripo's slim mannequin was 20% narrower across the chest than basebody-m, and its sleeves hung 3.5 cm inside his arms
if 'widen' in opts:
    wx, cx = float(opts['widen']), (B[:, 0].min() + B[:, 0].max()) / 2
    for o in parts:
        for v in o.data.vertices: v.co.x = cx + (v.co.x - cx) * wx
        o.data.update()
    G[:, 0] = cx + (G[:, 0] - cx) * wx
for spec in [x for x in opts.get('move', '').split(',') if x]:
    nm, d = spec.split(':'); d = [float(x) for x in d.split('/')]; sz = d[3] if len(d) > 3 else 1.0; d = Vector(d[:3])
    vs = bpy.data.objects[nm].data.vertices; z0_ = min(v.co.z for v in vs)
    for v in vs: v.co.z = z0_ + (v.co.z - z0_) * sz; v.co += d
    bpy.data.objects[nm].data.update(); print(f'moved {nm} by {tuple(d)}')
for o in parts:
    if o.name in rename: o.name = o.data.name = rename[o.name]
# `holes=<part>:<m>,...` (off by default): that part's holes across less than that (its boundary loops, bounding box
# diagonal) filled: a tear in a tight part shows her skin through it, or, once the wardrobe hides the skin under the
# part, a hole into her (the tattered coat's: a 10 cm one by her left collarbone, two small ones; its neck, 13.5 cm,
# stays open)
# `slits=<part>:<m>,...` (off by default): as `holes`, for long thin openings, filled however long they are if they
# are under that across (the loop's spread along its second main direction): the open robe's back (#16) has two
# 80 cm slits, the open insides of its box pleats, that showed his back once the cloth was fitted; its sleeve openings
# and its front stay open
import bmesh
for key in ('holes', 'slits'):
  for spec in [x for x in opts.get(key, '').split(',') if x]:
    nm, size = spec.split(':'); o = bpy.data.objects[nm]
    bm = bmesh.new(); bm.from_mesh(o.data); seen, n = set(), 0
    for e in [e for e in bm.edges if e.is_boundary]:
        if e in seen: continue
        st, loop = [e], []
        while st:
            x = st.pop()
            if x in seen: continue
            seen.add(x); loop.append(x)
            st += [y for v in x.verts for y in v.link_edges if y.is_boundary and y not in seen]
        P = np.array([v.co[:] for x in loop for v in x.verts])
        if key == 'holes': across = np.linalg.norm(P.max(0) - P.min(0))
        else:
            if len(P) < 6: continue
            vt = np.linalg.svd(P - P.mean(0))[2]; s_ = (P - P.mean(0)) @ vt[1]; across = s_.max() - s_.min()
        if across < float(size):
            f = bmesh.ops.holes_fill(bm, edges=loop, sides=len(loop) + 1)['faces']
            bmesh.ops.triangulate(bm, faces=f); n += 1
    bm.to_mesh(o.data); bm.free(); o.data.update()
    print(f'{nm}: {n} {"hole" if key == "holes" else "slit"}(s) under {float(size) * 100:.0f} cm {"" if key == "holes" else "across "}filled')
# `lids=<part>:<m>,...` (off by default): Tripo closes a garment's openings with lids (the trousers, #53: a flat lid
# across the waist and under each ankle cuff); faces within that of the part's top facing up, and of its bottom facing
# down, deleted. Left in, the waist's lid crossed her belly and crumpled the band's top when the fit pulled it in.
for spec in [x for x in opts.get('lids', '').split(',') if x]:
    nm, m_ = spec.split(':'); o = bpy.data.objects[nm]; m_ = float(m_)
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
    zs = [v.co.z for v in bm.verts]; zt, zb = max(zs), min(zs)
    lid = [f for f in bm.faces if (f.calc_center_median().z > zt - m_ and f.normal.z > 0.7)
           or (f.calc_center_median().z < zb + m_ and f.normal.z < -0.7)]
    bmesh.ops.delete(bm, geom=lid, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data); bm.free(); o.data.update(); print(f'{nm}: {len(lid)} lid faces deleted')
# `cut=<part>:<z>,...` (off by default): that part's faces under height z (m, on her) deleted, and what is left of it in
# loose bits under 30 vertices: the mannequin's boots came as one loose part with the open robe's middle panel (#16),
# joined where the panel's hem met the boot tops; `drop` would have taken the panel too
for spec in [x for x in opts.get('cut', '').split(',') if x]:
    nm, z_ = spec.split(':'); o = bpy.data.objects[nm]; z_ = float(z_)
    bm = bmesh.new(); bm.from_mesh(o.data); n0 = len(bm.verts)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < z_], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    seen = set()
    for v in list(bm.verts):
        if v in seen: continue
        st, comp = [v], []
        while st:
            x = st.pop()
            if x in seen: continue
            seen.add(x); comp.append(x); st += [e.other_vert(x) for e in x.link_edges]
        if len(comp) < 30: bmesh.ops.delete(bm, geom=comp, context='VERTS')
    bm.to_mesh(o.data); bm.free(); o.data.update()
    print(f'{nm}: cut under {z_} m, {n0} -> {len(o.data.vertices)} vertices')
# the garment's arm: its sleeve vertices past the shoulder, a line of z against |x|
L = G[(G[:, 0] > 0.3) & (G[:, 2] > 1.0)]
k = np.polyfit(L[:, 0], L[:, 2], 1)[0] if len(L) > 2 else float('nan')     # (no sleeves: trousers; pass arms=)
ao = float(opts['arms']) if 'arms' in opts else 90 - math.degrees(math.atan(-k))
print(f'FIT {len(parts)} part(s), offset {off.round(3)}, sleeve slope {k:.2f}: {ao:.0f} deg from straight down')
gl.rest_pose(arm); gl.pose_arms(arm, {'UpperArm': ao, 'LowerArm': ao, 'Hand': ao})
bpy.ops.wm.save_as_mainfile(filepath=out); print('saved', out)
