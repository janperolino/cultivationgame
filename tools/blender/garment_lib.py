# Shared parts of the scripted garment drafts (lifted from garment-draft-bell-dress.py, which keeps its own copy):
# the body's skin as BVH trees, cross-sections and convex hulls, ring smoothing, quad grids, the blueprint pose and
# camera, weights carried from the body and the way back to the rest pose. Imported by garment-draft-<name>.py:
#   sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import garment_lib as gl
# Lengths in metres; the body faces -Y, her left is +X.
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

ARMB = ('Arm', 'Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')
# the blueprint underlays' arms (base-silhouettes.py): degrees out from straight down
ARMS_OUT = {'UpperArm': 18, 'LowerArm': 16, 'Hand': 14}
# the blueprint underlays' camera (base-silhouettes.py): compare pixel for pixel
BP_RES, BP_ORTHO, BP_Z = (1024, 1536), 1.95, 0.84
BP_VIEWS = {'front': ((0.003, -5, BP_Z), (90, 0, 0)), 'left': ((5, 0, BP_Z), (90, 0, 90)),
            'back': ((0.003, 5, BP_Z), (90, 0, 180)), 'right': ((-5, 0, BP_Z), (90, 0, -90))}


class Body:
    """The body's skin as it stands now (posed or at rest), split by bone: trunk, arm roots, each arm."""

    def __init__(self, arm, body):
        self.arm, self.body = arm, body
        dg = bpy.context.evaluated_depsgraph_get()
        self.me = body.evaluated_get(dg).to_mesh()
        self.V = [body.matrix_world @ v.co for v in self.me.vertices]
        self.N = [(body.matrix_world.to_3x3() @ v.normal).normalized() for v in self.me.vertices]
        self.gn = {g.index: g.name for g in body.vertex_groups}
        self.dom = [max(((x.weight, self.gn[x.group]) for x in v.groups), default=(0, ''))[1] for v in body.data.vertices]
        self.isarm = [any(k in n for k in ARMB) for n in self.dom]
        self.rest = [v.co.copy() for v in body.data.vertices]
        deform = {b.name for b in arm.data.bones if b.use_deform}
        self.W = [{self.gn[x.group]: x.weight for x in v.groups if self.gn[x.group] in deform and x.weight > 0}
                  for v in body.data.vertices]
        self.TRUNK = self.skin(lambda i: not self.isarm[i])
        # the arm's root (the front and back of the armpit, within 5 cm of the shoulder joint at rest) goes with the trunk
        self.WALL = self.skin(lambda i: not self.isarm[i] or abs(self.rest[i].x) < 0.15)
        self.ALL = self.skin(lambda i: True)
        self.ARMS = {s: self.skin(lambda i, s=s: self.isarm[i] and self.dom[i][6] == s) for s in 'LR'}
        self.SHAPE = {s: self.skin(lambda i, s=s: (self.isarm[i] and self.dom[i][6] == s) or
                                   self.dom[i] == f'J_Bip_{s}_Shoulder') for s in 'LR'}

    def skin(self, keep):
        tris = []
        for p in self.me.polygons:
            vs = list(p.vertices)
            if sum(keep(i) for i in vs) * 2 > len(vs):
                tris += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
        return BVHTree.FromPolygons(self.V, tris), tris

    def H(self, n):
        return self.arm.matrix_world @ self.arm.pose.bones[n].head

    def carried(self, tt, c):
        """The body's weights at the nearest point of a skin."""
        tree, tris = tt
        p, _, fi, _ = tree.find_nearest(c)
        tri = tris[fi]; acc = {}
        for i, b in zip(tri, poly_3d_calc([self.V[i] for i in tri], p)):
            for k, w in self.W[i].items(): acc[k] = acc.get(k, 0) + w * b
        return acc


def far(tree, o, d, maxd=1.2):
    """Distance from o along d to the last surface the ray crosses (the outside of what it passes through)."""
    best = None; p = o
    for _ in range(12):
        loc = tree.ray_cast(p, d, maxd)[0]
        if loc is None: break
        best = (loc - o).length; p = loc + d * 1e-4
    return best


def hull2d(P):
    P = sorted(set(map(tuple, P)))
    if len(P) < 3: return P
    cr = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in P:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(P):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def hull_r(pts, c, D):
    """Distance from c along each direction in D to the convex hull of pts (2D)."""
    if len(pts) < 3: return np.full(len(D), np.nan)
    Hh = np.array(hull2d(pts)); e = np.roll(Hh, -1, 0) - Hh; w = Hh - np.asarray(c)
    d0, d1 = D[:, 0:1], D[:, 1:2]
    det = -d0 * e[None, :, 1] + e[None, :, 0] * d1
    det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    s = (-w[None, :, 0] * e[None, :, 1] + e[None, :, 0] * w[None, :, 1]) / det
    u = (d0 * w[None, :, 1] - d1 * w[None, :, 0]) / det
    s = np.where((u >= -1e-9) & (u <= 1 + 1e-9) & (s > 0), s, np.nan)
    return np.nanmax(s, 1)


def smooth_wrap(a, n, axis):
    for _ in range(n): a = 0.5 * a + 0.25 * (np.roll(a, 1, axis) + np.roll(a, -1, axis))
    return a


def smooth_edge(a, n, axis):
    for _ in range(n):
        p = np.concatenate([a.take([0], axis), a, a.take([-1], axis)], axis)
        L = a.shape[axis]
        a = 0.5 * a + 0.25 * (p.take(range(0, L), axis) + p.take(range(2, L + 2), axis))
    return a


def fill_nan(a, axis=0):
    a = np.moveaxis(np.array(a, float), axis, 0)
    for j in np.ndindex(a.shape[1:]):
        col = a[(slice(None),) + j]; ok = ~np.isnan(col)
        if ok.any() and not ok.all():
            col[~ok] = np.interp(np.flatnonzero(~ok), np.flatnonzero(ok), col[ok])
    return np.moveaxis(a, 0, axis)


def resample(P, n, closed=False):
    P = np.asarray(P, float)
    if closed: P = np.vstack([P, P[:1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    t = np.linspace(0, s[-1], n + 1 if closed else n)
    out = np.stack([np.interp(t, s, P[:, k]) for k in range(P.shape[1])], 1)
    return out[:-1] if closed else out


def outer_profile(z, r):
    """r(z) replaced by its outer convex hull in the (z, r) plane: cloth falls straight over bulges (hips, ribs)."""
    o = np.argsort(z); Z, Rr = np.asarray(z)[o], np.asarray(r)[o]; h = []
    for p in zip(Z, Rr):
        while len(h) >= 2 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) >= 0:
            h.pop()
        h.append(p)
    out = np.empty(len(Z)); out[o] = np.interp(Z, [a for a, _ in h], [b for _, b in h])
    return out


def smoothstep(e):
    e = np.clip(e, 0, 1); return e * e * (3 - 2 * e)


def material(name, col):
    m = bpy.data.materials.new(name); m.use_nodes = True
    next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (*col, 1)
    m.diffuse_color = (*col, 1); return m


def grid(name, P, wrap, mats, fmat=None, outward=None, uv=None):
    """A mesh of quads from a (rows, columns, 3) array; wrap closes the columns round. fmat(i, j) picks each face's
    material index; outward(point) gives a point inside, so the faces turn to face away from it. uv: (rows, columns,
    2) texture coordinates (with wrap, the seam's column is repeated so the texture doesn't run back across it)."""
    n, m, _ = P.shape
    faces, fm, fuv = [], [], []
    for i in range(n - 1):
        for j in range(m if wrap else m - 1):
            j2 = (j + 1) % m
            faces.append((i * m + j, i * m + j2, (i + 1) * m + j2, (i + 1) * m + j))
            fm.append(0 if fmat is None else fmat(i, j))
            if uv is not None:
                u2 = uv[i, j2].copy(), uv[i + 1, j2].copy()
                if wrap and j2 == 0:      # the seam: the last column's texture runs on to u + 1, not back to 0
                    u2 = (u2[0] + (1, 0), u2[1] + (1, 0))
                fuv.append((uv[i, j], u2[0], u2[1], uv[i + 1, j]))
    me = bpy.data.meshes.new(name); me.from_pydata(P.reshape(-1, 3).tolist(), [], faces); me.update()
    for k in mats: me.materials.append(k)
    for p, k in zip(me.polygons, fm): p.material_index = k; p.use_smooth = True
    if uv is not None:
        lay = me.uv_layers.new(name='UVMap')
        for p, f in zip(me.polygons, fuv):
            for li, t in zip(p.loop_indices, f): lay.data[li].uv = (float(t[0]), float(t[1]))
    flip = False
    if outward:
        s = sum(p.normal.dot(p.center - outward(p.center)) * p.area for p in me.polygons)
        if s < 0:
            flip = True
            bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.reverse_faces(bm, faces=bm.faces, flip_multires=False)
            bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    print(f'{name}: {len(me.vertices)} vertices, {len(me.polygons)} faces')
    return ob


def turn(arm, name, q):
    bpy.context.view_layer.update()
    pb = arm.pose.bones; m = pb[name].matrix; p = m.translation.copy()
    pb[name].matrix = Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ m


def pose_arms(arm, ao=ARMS_OUT):
    """The blueprint's mannequin: each arm bone aimed ao degrees out from straight down, a touch forward."""
    H = lambda n: arm.matrix_world @ arm.pose.bones[n].head
    for s in 'LR':
        for x, y in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand'), ('Hand', 'Middle1')):
            bpy.context.view_layer.update()
            d = (H(f'J_Bip_{s}_{y}') - H(f'J_Bip_{s}_{x}')).normalized()
            sg = 1 if s == 'L' else -1; o = math.radians(ao[x])
            turn(arm, f'J_Bip_{s}_{x}', d.rotation_difference(Vector((sg * math.sin(o), -0.06, -math.cos(o))).normalized()))
    bpy.context.view_layer.update()


def rest_pose(arm):
    if arm.animation_data: arm.animation_data.action = None
    for b in arm.pose.bones: b.matrix_basis.identity()
    bpy.context.view_layer.update()


def smooth_weights(ob, ws, n=3, pinned=None):
    nb = [[] for _ in ob.data.vertices]
    for e in ob.data.edges: a, b = e.vertices; nb[a].append(b); nb[b].append(a)
    for _ in range(n):
        new = []
        for i, w in enumerate(ws):
            if not nb[i] or (pinned and pinned[i]): new.append(w); continue
            acc = {k: x * 0.5 for k, x in w.items()}; f = 0.5 / len(nb[i])
            for j in nb[i]:
                for k, x in ws[j].items(): acc[k] = acc.get(k, 0) + x * f
            new.append(acc)
        ws = new
    out = []
    for w in ws:
        top = sorted(w.items(), key=lambda kv: -kv[1])[:4]; t = sum(x for _, x in top) or 1
        keep = {k: x / t for k, x in top if x / t > 0.01}
        t = sum(keep.values()) or 1                       # summing to 1 again after the drop (unpose relies on it)
        out.append({k: x / t for k, x in keep.items()})
    return out


def unpose(arm, ob, ws):
    """Puts a mesh built in the current pose back at the rest pose: each vertex through the inverse of its blend of
    the bones' skinning matrices (so posing it again gives exactly the shape it was built in), weights stored as
    vertex groups, parented to the armature with an Armature modifier."""
    M = {b.name: np.array(arm.matrix_world @ arm.pose.bones[b.name].matrix @ b.matrix_local.inverted()
                          @ arm.matrix_world.inverted()) for b in arm.data.bones}
    mw = ob.matrix_world; mi = mw.inverted()
    for v, w in zip(ob.data.vertices, ws):
        # normalised as Blender's Armature modifier does: weights summing to 0.98 would scale the vertex about the
        # origin by 2 % (2 cm at the waist) and posing again would not give back the built shape
        blend = sum(M[k] * x for k, x in w.items()) / sum(w.values())
        v.co = mi @ Vector((np.linalg.inv(blend) @ np.array([*(mw @ v.co), 1.0]))[:3])
    ob.vertex_groups.clear()
    for k in sorted({k for w in ws for k in w}): ob.vertex_groups.new(name=k)
    for i, w in enumerate(ws):
        for k, x in w.items(): ob.vertex_groups[k].add([i], x, 'REPLACE')
    ob.parent = arm; ob.matrix_parent_inverse = arm.matrix_world.inverted()
    ob.modifiers.new('Armature', 'ARMATURE').object = arm


def bp_camera(sc):
    """The blueprint underlays' camera (base-silhouettes.py), so renders compare with a blueprint pixel for pixel."""
    cam = bpy.data.objects.get('BPCam') or bpy.data.objects.new('BPCam', bpy.data.cameras.new('BPCam'))
    if cam.name not in sc.collection.objects: sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = BP_ORTHO; sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = BP_RES
    sc.render.resolution_percentage = 100
    return cam


def shots(sc, cam, folder, tag, views=BP_VIEWS, scale=BP_ORTHO):
    os.makedirs(folder, exist_ok=True)
    cam.data.ortho_scale = scale
    for v, (loc, rot) in views.items():
        cam.location = loc; cam.rotation_euler = [math.radians(x) for x in rot]
        sc.render.filepath = os.path.join(folder, f'{tag}-{v}.png')
        bpy.ops.render.render(write_still=True)


def workbench(sc):
    try: sc.render.engine = 'BLENDER_WORKBENCH'
    except TypeError as e: print(e)
    try: sc.view_settings.view_transform = 'Standard'
    except TypeError as e: print(e)
    if sc.world is None: sc.world = bpy.data.worlds.new('W')
    return sc.display.shading


# --- painting textures (garment-texture.py, garment-decals.py)
def raster(o, W, H, dg):
    """Each texel's posed position and normal, from the part's UVs (v stretched to fill the texture), the part as
    evaluated in dg (posed): positions, normals, painted mask, texture coordinates."""
    m = o.evaluated_get(dg).to_mesh(); mw = o.matrix_world; n3 = mw.to_3x3()
    assert len(m.loops) == len(o.data.loops)
    pos = np.array([(mw @ v.co)[:] for v in m.vertices]); nrm = np.array([(n3 @ v.normal).normalized()[:] for v in m.vertices])
    uvl = m.uv_layers.active.data; uv = np.array([d.uv[:] for d in uvl])
    vmin, vmax = uv[:, 1].min(), uv[:, 1].max()
    P = np.zeros((H, W, 3)); N = np.zeros((H, W, 3)); F = np.zeros((H, W), bool); UV = np.zeros((H, W, 2))
    for p in m.polygons:
        li, vi = list(p.loop_indices), list(p.vertices)
        for k in range(1, len(li) - 1):
            a, b_, c = (0, k, k + 1)
            t = np.array([[uv[li[x], 0] * W, (uv[li[x], 1] - vmin) / (vmax - vmin) * (H - 1)] for x in (a, b_, c)])
            x0, x1 = int(math.floor(t[:, 0].min())), int(math.ceil(t[:, 0].max()))
            y0_, y1_ = int(math.floor(t[:, 1].min())), int(math.ceil(t[:, 1].max()))
            xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0_, y1_ + 1) + 0.5)
            d = (t[1, 1] - t[2, 1]) * (t[0, 0] - t[2, 0]) + (t[2, 0] - t[1, 0]) * (t[0, 1] - t[2, 1])
            if abs(d) < 1e-12: continue
            l0 = ((t[1, 1] - t[2, 1]) * (xs - t[2, 0]) + (t[2, 0] - t[1, 0]) * (ys - t[2, 1])) / d
            l1 = ((t[2, 1] - t[0, 1]) * (xs - t[2, 0]) + (t[0, 0] - t[2, 0]) * (ys - t[2, 1])) / d
            l2 = 1 - l0 - l1; ins = (l0 > -0.02) & (l1 > -0.02) & (l2 > -0.02)
            if not ins.any(): continue
            px = (xs[ins].astype(int)) % W; py = np.clip(ys[ins].astype(int), 0, H - 1)
            L = np.stack([l0[ins], l1[ins], l2[ins]], 1)
            P[py, px] = L @ pos[[vi[a], vi[b_], vi[c]]]
            N[py, px] = L @ nrm[[vi[a], vi[b_], vi[c]]]
            UV[py, px] = L @ np.array([[uv[li[x], 0], (uv[li[x], 1] - vmin) / (vmax - vmin)] for x in (a, b_, c)])
            F[py, px] = True
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    for d in o.data.uv_layers.active.data: d.uv = (d.uv[0], (d.uv[1] - vmin) / (vmax - vmin))   # fill the texture
    return P, N, F, UV


def bleed(img, F, n=12):
    """Spreads the painted texels into the empty ones round them, so UV seams don't show black."""
    img = img.copy(); F = F.copy()
    for _ in range(n):
        acc = np.zeros_like(img); cnt = np.zeros(F.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            acc += np.roll(np.roll(img * F[..., None], dy, 0), dx, 1); cnt += np.roll(np.roll(F, dy, 0), dx, 1)
        new = ~F & (cnt > 0); img[new] = acc[new] / cnt[new][:, None]; F |= new
    return img

