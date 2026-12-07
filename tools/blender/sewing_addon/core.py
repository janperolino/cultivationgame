# The sewing add-on's workings, without the UI: the pattern board, seams, arranging panels round the body, the
# drape and the freeze. Built on tools/blender/sew.py (its cloth presets, collider, skin and bone helpers, finish),
# which is loaded from the repo and reloaded when it changes, so the add-on never forks it.
import bpy, bmesh, math, os, importlib.util, time
import numpy as np
from mathutils import Vector, kdtree, geometry

PATTERNS = 'Patterns'
GARMENTS = 'Garments'
PIN = 'pin'
FRONT = math.pi / 2   # as sew.py: the base faces +y, its right is +x, its left -x

# ---- sew.py, loaded from the repo ----

_sew = {'mod': None, 'path': None, 'mtime': None}


def sew_path():
    """sew.py beside this add-on's folder (the add-on is linked into Blender, so the link is followed), or the path
    set in the add-on's preferences (for an add-on installed as a copy)."""
    addon = bpy.context.preferences.addons.get(__package__)
    if addon and addon.preferences and addon.preferences.sew_path:
        return bpy.path.abspath(addon.preferences.sew_path)
    here = os.path.dirname(os.path.realpath(__file__))
    return os.path.join(os.path.dirname(here), 'sew.py')


def sew():
    """The sew.py module, reloaded whenever the file changes."""
    path = sew_path()
    if not os.path.isfile(path):
        raise RuntimeError(f'sew.py not found at {path}: set its path in the add-on preferences')
    mtime = os.path.getmtime(path)
    if _sew['mod'] is None or _sew['path'] != path or _sew['mtime'] != mtime:
        spec = importlib.util.spec_from_file_location('sew_tool', path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _sew.update(mod=mod, path=path, mtime=mtime)
    return _sew['mod']


def collection(name):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name)
    root = bpy.context.scene.collection
    if c not in list(root.children_recursive):
        root.children.link(c)
    return c


# ---- the pattern board ----
# A panel is a flat mesh in its local XY plane (metres), standing on the board: the world XZ plane, to the right
# of the avatar, seen face on in Blender's Front view (numpad 1). Its outline is what matters; its inside is
# filled with cloth at the resolution when it is draped (or now, by Remesh).

def shape_outline(shape, sc):
    if shape == 'RECT':
        w, h = sc.width, sc.height
        return [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
    if shape == 'TRAPEZOID':
        t, b, h = sc.top_width, sc.width, sc.height
        return [(-b / 2, -h / 2), (b / 2, -h / 2), (t / 2, h / 2), (-t / 2, h / 2)]
    if shape == 'T':
        s, d, w, h = sc.t_span, sc.t_depth, sc.width, sc.height
        return [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2 - d), (s / 2, h / 2 - d), (s / 2, h / 2),
                (-s / 2, h / 2), (-s / 2, h / 2 - d), (-w / 2, h / 2 - d)]
    raise ValueError(shape)


def board_slot(width):
    """Where a new panel goes on the board: right of the panels already there."""
    right = 0.7
    for o in collection(PATTERNS).objects:
        if o.type == 'MESH':
            xs = [(o.matrix_world @ v.co).x for v in o.data.vertices] or [o.location.x]
            right = max(right, max(xs))
    return Vector((right + 0.1 + width / 2, 0.0, 0.8))


def add_panel(name, outline):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, y, 0.0) for x, y in outline], [], [list(range(len(outline)))])
    me.update()
    o = bpy.data.objects.new(name, me)
    collection(PATTERNS).objects.link(o)
    w = max(p[0] for p in outline) - min(p[0] for p in outline)
    o.location = board_slot(w)
    o.rotation_euler = (math.pi / 2, 0, 0)   # local XY stands up as world XZ
    o.vertex_groups.new(name=PIN)
    o.sewing.is_panel = True
    return o


def outline_loops(me):
    """The panel's edge: its boundary edges (one face) and loose edges, walked into loops of vertex indices."""
    count = {}
    for p in me.polygons:
        for k in p.edge_keys:
            count[k] = count.get(k, 0) + 1
    adj = {}
    for e in me.edges:
        k = tuple(sorted(e.vertices))
        if count.get(k, 0) <= 1:
            a, b = k
            adj.setdefault(a, []).append(b)
            adj.setdefault(b, []).append(a)
    loops, seen = [], set()
    for start in adj:
        if start in seen:
            continue
        loop, prev, cur = [start], None, start
        seen.add(start)
        while True:
            nxt = [n for n in adj[cur] if n != prev and (n not in seen or (n == start and len(loop) > 2))]
            if not nxt or nxt[0] == start:
                break
            prev, cur = cur, nxt[0]
            loop.append(cur)
            seen.add(cur)
        if len(loop) > 2:
            loops.append(loop)
    return loops


def pinned_indices(o):
    g = o.vertex_groups.get(PIN)
    if not g:
        return set()
    return {v.index for v in o.data.vertices for e in v.groups if e.group == g.index and e.weight > 0.5}


def _inside(px, py, segs):
    inside = np.zeros(px.shape, bool)
    for (x1, y1), (x2, y2) in segs:
        cross = (y1 > py) != (y2 > py)
        xi = (x2 - x1) * (py - y1) / ((y2 - y1) if y2 != y1 else 1e-12) + x1
        inside ^= cross & (px < xi)
    return inside


def _dist(px, py, segs):
    d = np.full(px.shape, np.inf)
    for (x1, y1), (x2, y2) in segs:
        dx, dy = x2 - x1, y2 - y1
        L = dx * dx + dy * dy or 1e-12
        t = np.clip(((px - x1) * dx + (py - y1) * dy) / L, 0, 1)
        d = np.minimum(d, np.hypot(px - (x1 + t * dx), py - (y1 + t * dy)))
    return d


def triangulate(o, res):
    """The panel filled with even triangles `res` apart (in its local units), from its outline. Returns the points
    (local 2D), the triangles, for each point on the outline where it came from (outline vertex a, next vertex b,
    how far along), and which points are pinned."""
    me = o.data
    co = [v.co.xy.copy() for v in me.vertices]
    loops = outline_loops(me)
    if not loops:
        raise RuntimeError(f'{o.name} has no outline')
    pinned0 = pinned_indices(o)
    pts, src, edges, segs = [], [], [], []
    for loop in loops:
        first = len(pts)
        for k, a in enumerate(loop):
            b = loop[(k + 1) % len(loop)]
            pa, pb = co[a], co[b]
            segs.append((tuple(pa), tuple(pb)))
            n = max(1, math.ceil((pb - pa).length / res - 1e-6))
            for j in range(n):
                pts.append(pa.lerp(pb, j / n))
                src.append((a, b, j / n))
        m = len(pts) - first
        edges += [(first + i, first + (i + 1) % m) for i in range(m)]
    nb = len(pts)
    # inside: a triangular lattice, kept clear of the edge
    xs = [p[0] for s in segs for p in s]
    ys = [p[1] for s in segs for p in s]
    dy = res * math.sqrt(3) / 2
    gy = np.arange(min(ys) + dy / 2, max(ys), dy)
    gx = np.arange(min(xs), max(xs) + res, res)
    px = (gx[None, :] + (np.arange(len(gy))[:, None] % 2) * res / 2).ravel()
    py = np.repeat(gy, len(gx))
    keep = _inside(px, py, segs) & (_dist(px, py, segs) > 0.55 * res)
    pts += [Vector((x, y)) for x, y in zip(px[keep], py[keep])]
    out = geometry.delaunay_2d_cdt(pts, edges, [], 1, res * 1e-3)
    vco, _e, faces, orig = out[0], out[1], out[2], out[3]
    boundary = {}
    for i, ids in enumerate(orig):
        for k in ids:
            if k < nb:
                boundary[i] = src[k]
                break
    # pins: an outline point is held if its outline vertex is, or both ends of its outline edge are; a point
    # inside if it is on a held vertex (a panel remeshed before)
    pinned = set()
    for i, (a, b, t) in boundary.items():
        if (t == 0 and a in pinned0) or (a in pinned0 and b in pinned0):
            pinned.add(i)
    if pinned0:
        kd = kdtree.KDTree(len(pinned0))
        for k, idx in enumerate(pinned0):
            kd.insert((*co[idx], 0), k)
        kd.balance()
        for i, p in enumerate(vco):
            if i not in boundary and kd.find((p.x, p.y, 0))[2] < 0.6 * res:
                pinned.add(i)
    tris = []
    for f in faces:
        a, b, c = (vco[i] for i in f[:3])
        if (b - a).cross(c - a) < 0:
            f = list(reversed(f))
        tris.append(list(f))
    return {'co': [v.copy() for v in vco], 'faces': tris, 'boundary': boundary, 'pinned': pinned}


def local_res(o, res):
    s = (abs(o.scale.x) + abs(o.scale.y)) / 2 or 1
    return res / s


def remesh(o, res):
    """Fills the panel with cloth-sized triangles now (so it can be seen, and pinned inside); its seams follow."""
    old = {i: v.co.xy.copy() for i, v in enumerate(o.data.vertices)}
    seams = [(s, side) for s in bpy.context.scene.sewing.seams for side in 'ab' if getattr(s, 'panel_' + side) == o]
    paths = [(s, side, [old[i] for i in path_of(s, side) if i in old]) for s, side in seams]
    tri = triangulate(o, local_res(o, res))
    bm = bmesh.new()
    dl = bm.verts.layers.deform.verify()   # (before the points: adding a layer frees them)
    vs = [bm.verts.new((p.x, p.y, 0)) for p in tri['co']]
    g = o.vertex_groups.get(PIN) or o.vertex_groups.new(name=PIN)
    for i in tri['pinned']:
        vs[i][dl][g.index] = 1.0
    for f in tri['faces']:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()
    new_co = [v.co.xy.copy() for v in o.data.vertices]
    loops = outline_loops(o.data)
    for s, side, old_path in paths:
        setattr(s, 'path_' + side, ','.join(map(str, remap_path(old_path, new_co, loops))))
    return o


def remap_path(old, co, loops):
    """An outline run, given as points, found again on a new outline: from the vertex nearest its start to the one
    nearest its end, the way round that keeps nearest the old run."""
    if len(old) < 2:
        return []
    best = None
    for loop in loops:
        ia = min(range(len(loop)), key=lambda k: (co[loop[k]] - old[0]).length)
        ib = min(range(len(loop)), key=lambda k: (co[loop[k]] - old[-1]).length)
        n = len(loop)
        for step in (1, -1):
            run, k = [loop[ia]], ia
            while k != ib:
                k = (k + step) % n
                run.append(loop[k])
            segs = [(tuple(old[j]), tuple(old[j + 1])) for j in range(len(old) - 1)]
            px = np.array([co[i].x for i in run])
            py = np.array([co[i].y for i in run])
            err = float(_dist(px, py, segs).mean()) + (co[loop[ia]] - old[0]).length
            if best is None or err < best[0]:
                best = (err, run)
    return best[1]


# ---- seams ----
# A seam is two runs along panels' outlines (vertex index paths), sewn so that their starts meet and their ends
# meet; `flip` turns the second one round. Runs are stored top first (or left first, for a run lying across).

def path_of(seam, side):
    s = getattr(seam, 'path_' + side)
    return [int(x) for x in s.split(',') if x != ''] if s else []


def orient(path, co):
    a, b = co[path[0]], co[path[-1]]
    d = b - a
    if abs(d.y) >= abs(d.x):
        return path if a.y >= b.y else path[::-1]
    return path if a.x <= b.x else path[::-1]


def edge_runs(bm):
    """The selected outline edges of an edit mesh, as runs (ordered vertex index paths), each oriented."""
    sel = [e for e in bm.edges if e.select and (e.is_boundary or e.is_wire)]
    adj = {}
    for e in sel:
        a, b = e.verts[0].index, e.verts[1].index
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)
    co = {v.index: v.co.xy.copy() for v in bm.verts}
    runs, seen = [], set()
    for v in adj:
        if v in seen:
            continue
        comp, stack = set(), [v]
        while stack:
            x = stack.pop()
            if x in comp:
                continue
            comp.add(x)
            stack += adj[x]
        seen |= comp
        ends = [x for x in comp if len(adj[x]) == 1]
        if not ends:
            raise RuntimeError('a selected run is a closed loop: select an open run of edges')
        path, prev = [ends[0]], None
        while True:
            nxt = [n for n in adj[path[-1]] if n != prev]
            if not nxt:
                break
            prev = path[-1]
            path.append(nxt[0])
        runs.append(orient(path, co))
    return runs


def add_seam(scene, a, path_a, b, path_b):
    s = scene.sewing.seams.add()
    s.panel_a, s.panel_b = a, b
    s.path_a = ','.join(map(str, path_a))
    s.path_b = ','.join(map(str, path_b))
    scene.sewing.seam_index = len(scene.sewing.seams) - 1
    return s


def seam_params(tri, path, co2):
    """For each outline point of a triangulated panel that lies on the run `path`: how far along it (0..1)."""
    pos = {v: k for k, v in enumerate(path)}
    cum = [0.0]
    for k in range(len(path) - 1):
        cum.append(cum[-1] + (co2[path[k + 1]] - co2[path[k]]).length)
    total = cum[-1] or 1
    out = []
    for i, (a, b, t) in tri['boundary'].items():
        if a in pos and b in pos and abs(pos[a] - pos[b]) == 1:
            j, jb = pos[a], pos[b]
            out.append(((cum[j] + (cum[jb] - cum[j]) * t) / total, i))
        elif t == 0 and a in pos:
            out.append((cum[pos[a]] / total, i))
    out.sort()
    return out


def pair_up(pa, pb):
    """Sewing pairs between two runs' points by how far along they are: each point to its nearest on the other."""
    if not pa or not pb:
        return set()
    ta = np.array([t for t, _ in pa])
    tb = np.array([t for t, _ in pb])
    pairs = set()
    for t, i in pa:
        pairs.add((i, pb[int(np.abs(tb - t).argmin())][1]))
    for t, j in pb:
        pairs.add((pa[int(np.abs(ta - t).argmin())][1], j))
    return pairs


# ---- arranging panels round the body ----

TOP_BONES = {'NECK': 'J_Bip_C_Neck', 'SHOULDERS': 'J_Bip_R_UpperArm', 'CHEST': 'J_Bip_C_Chest',
             'WAIST': 'J_Bip_C_Spine', 'HIPS': 'J_Bip_C_Hips'}
CENTRES = {'FRONT': FRONT, 'BACK': -FRONT, 'LEFT': math.pi, 'RIGHT': 0.0}


def body_profile(s, xmax):
    """The body's half-width and half-depth at each centimetre of height (arms left out beyond `xmax`)."""
    p = np.array([tuple(v) for v in s.skin_points()])
    p = p[np.abs(p[:, 0]) < xmax]
    z0 = float(p[:, 2].min())
    nbin = int((p[:, 2].max() - z0) / 0.01) + 1
    b = ((p[:, 2] - z0) / 0.01).astype(int)
    rx = np.zeros(nbin)
    ry = np.zeros(nbin)
    np.maximum.at(rx, b, np.abs(p[:, 0]))
    np.maximum.at(ry, b, np.abs(p[:, 1] - 0.01))
    for arr in (rx, ry):
        for k in range(1, nbin):
            if arr[k] == 0:
                arr[k] = arr[k - 1]
    return z0, rx, ry


def top_z(s, panel):
    name = TOP_BONES[panel.top_at]
    return s.bone_head(name).z + panel.top_offset


def _ellipse_angles(rx, ry, centre, arc):
    th = np.linspace(centre - 2 * math.pi, centre + 2 * math.pi, 1441)
    ds = np.hypot(rx * np.sin(th), ry * np.cos(th)) * (th[1] - th[0])
    S = np.concatenate([[0], np.cumsum((ds[1:] + ds[:-1]) / 2)])
    S -= np.interp(centre, th, S)
    return np.interp(arc, S, th)


def place_body(pts, panel, profile, ztop):
    """A panel round the body: its top at `ztop`, its middle at its place (front, back, a side), each row wrapped
    round an oval the body's width there (and never narrower than above it), `gap` out from the skin. Rows keep
    their length, so the cloth starts at its own size."""
    z0, rx, ry = profile
    vmax = max(p.y for p in pts)
    u0 = (max(p.x for p in pts) + min(p.x for p in pts)) / 2
    ktop = min(len(rx) - 1, max(0, int((ztop - z0) / 0.01)))
    crx = np.maximum.accumulate(rx[ktop::-1])[::-1]   # widest from the top down to each row
    cry = np.maximum.accumulate(ry[ktop::-1])[::-1]
    out = [None] * len(pts)
    rows = {}
    for i, p in enumerate(pts):
        z = ztop - (vmax - p.y)
        k = min(ktop, max(0, int((z - z0) / 0.01)))
        rows.setdefault(k, []).append((i, z, p.x - u0 + panel.shift))
    centre = CENTRES[panel.place]
    for k, items in rows.items():
        if panel.radius > 0:
            a = b = panel.radius
        else:
            a, b = crx[k] + panel.gap, cry[k] + panel.gap
        th = _ellipse_angles(a, b, centre, np.array([x for _, _, x in items]))
        for (i, z, _), t in zip(items, th):
            out[i] = Vector((a * math.cos(t), b * math.sin(t) + 0.01, z))
    return out


def place_sleeve(s, pts, panel):
    """A sleeve panel as a tube round the arm: along the panel runs along the arm from the shoulder (its inner end:
    the right sleeve's left end, the left sleeve's right end), up the panel goes round it, its middle on top of the
    arm, so its top and bottom edges meet underneath."""
    side = 'R' if panel.place == 'SLEEVE_R' else 'L'
    sh = s.bone_head(f'J_Bip_{side}_UpperArm')
    hand = s.bone_head(f'J_Bip_{side}_Hand')
    d = (hand - sh).normalized()
    side_v = d.cross(Vector((0, 0, 1))).normalized()
    top_v = side_v.cross(d).normalized()
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    vc = (max(ys) + min(ys)) / 2 + panel.shift
    R = panel.radius or max((max(ys) - min(ys)) / (2 * math.pi), 0.05 + panel.gap)
    out = []
    for p in pts:
        along = (p.x - min(xs)) if side == 'R' else (max(xs) - p.x)
        c = sh + d * (along - 0.02)
        ph = (p.y - vc) / R
        out.append(c + top_v * math.cos(ph) * R + side_v * math.sin(ph) * R)
    return out


# ---- the drape ----

def avatar():
    base, skin = bpy.data.objects.get('Base'), bpy.data.objects.get('Skin')
    if not base or not skin:
        raise RuntimeError("the scene needs the base's armature named 'Base' and its skin named 'Skin'")
    return base, skin


def build_garment(context):
    """Joins the arranged panels into one garment, placed round the body, its seams as sewing edges and its flat
    pattern kept as the shape key `flat`, which the cloth takes its rest lengths from (so it keeps the pattern's
    size however it was wrapped). Returns the garment and how many sewing edges it has."""
    sc = context.scene
    st = sc.sewing
    s = sew()
    avatar()
    panels = [o for o in collection(PATTERNS).objects if o.type == 'MESH' and o.sewing.place != 'NONE']
    if not panels:
        raise RuntimeError('no panel is arranged: give each panel a place round the body')
    profile = body_profile(s, st.body_xmax)
    verts, flat, faces, pins, first, tris = [], [], [], [], {}, {}
    for o in panels:
        tri = triangulate(o, local_res(o, st.res))
        sx, sy = abs(o.scale.x), abs(o.scale.y)
        pts = [Vector((p.x * sx, p.y * sy)) for p in tri['co']]
        if o.sewing.place.startswith('SLEEVE'):
            placed = place_sleeve(s, pts, o.sewing)
        else:
            placed = place_body(pts, o.sewing, profile, top_z(s, o.sewing))
        base = len(verts)
        first[o.name], tris[o.name] = base, tri
        verts += [tuple(p) for p in placed]
        flat += [tuple(o.matrix_world @ Vector((p.x, p.y, 0))) for p in tri['co']]
        faces += [[base + i for i in f] for f in tri['faces']]
        pins += [base + i for i in tri['pinned']]
    sewing, missing = set(), []
    for n, seam in enumerate(st.seams, 1):
        a, b = seam.panel_a, seam.panel_b
        if not a or not b or a.name not in first or b.name not in first:
            continue
        pa, pb = path_of(seam, 'a'), path_of(seam, 'b')
        if any(i >= len(a.data.vertices) for i in pa) or any(i >= len(b.data.vertices) for i in pb):
            missing.append(n)
            continue
        ta = seam_params(tris[a.name], pa, [v.co.xy for v in a.data.vertices])
        tb = seam_params(tris[b.name], pb, [v.co.xy for v in b.data.vertices])
        if seam.flip:
            tb = sorted((1 - t, i) for t, i in tb)
        if not ta or not tb:
            missing.append(n)
            continue
        for i, j in pair_up(ta, tb):
            sewing.add((first[a.name] + i, first[b.name] + j))
    name = st.garment_name or 'Garment'
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [e for e in sewing if e[0] != e[1]], faces)
    me.update()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    collection(GARMENTS).objects.link(o)
    o.shape_key_add(name='Basis')
    k = o.shape_key_add(name='flat')
    k.value = 0.0   # (only the cloth's rest lengths come from it)
    for v, p in zip(k.data, flat):
        v.co = p
    s.pin(o, pins, PIN)
    o['sewing_missing'] = missing
    return o, len(sewing), missing


def setup_cloth(context, o):
    sc = context.scene
    st = sc.sewing
    s = sew()
    _base, skin = avatar()
    s.collider(skin)
    if st.collide_garments:
        for g in collection(GARMENTS).objects:
            if g != o and g.type == 'MESH' and not any(m.type == 'CLOTH' for m in g.modifiers):
                s.collider(g)
    mass, tension, bend = s.CLOTH[st.preset]
    cl = o.modifiers.new('Cloth', 'CLOTH')
    c = cl.settings
    c.quality = st.quality
    c.mass = mass
    c.air_damping = 1
    c.tension_stiffness = c.compression_stiffness = tension
    c.shear_stiffness = tension / 2
    c.bending_stiffness = bend
    c.vertex_group_mass = PIN
    c.use_sewing_springs = True
    c.sewing_force_max = st.sewing_force
    c.rest_shape_key = o.data.shape_keys.key_blocks['flat']
    cs = cl.collision_settings
    cs.use_self_collision = st.self_collide
    cs.self_distance_min = 0.003
    cs.distance_min = 0.006
    cl.point_cache.frame_start = 1
    cl.point_cache.frame_end = st.frames
    sc.frame_end = max(sc.frame_end, st.frames)
    return cl


def simulate(context, o, frames):
    sc = context.scene
    wm = context.window_manager
    t = time.time()
    sc.frame_set(1)
    wm.progress_begin(0, frames)
    for f in range(1, frames + 1):
        sc.frame_set(f)
        wm.progress_update(f)
    wm.progress_end()
    return time.time() - t


def freeze(context, o):
    """Keeps the garment as it hangs at the current frame: the cloth made real, its sewing edges gone."""
    deps = context.evaluated_depsgraph_get()
    ev = o.evaluated_get(deps)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=deps)
    old = o.data
    for m in list(o.modifiers):
        if m.type == 'CLOTH':
            o.modifiers.remove(m)
    o.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(me)
    bm.free()
    me.name = o.name
    sew().finish(o)
    o['sewing_frozen'] = True
    return o


def export(o):
    fn = getattr(sew(), 'export_piece', None)
    if not callable(fn):
        return False
    fn(o)
    return True
