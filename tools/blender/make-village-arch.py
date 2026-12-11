"""Sculpt painterly Chinese village architecture & street props in Blender 5.3.

Exports 10 UV-mapped, vertex-color-AO-baked glTF models into public/village/ reusing the
hand-painted gouache textures (V_roof_tile.png, V_plaster_wall.png, V_timber.png,
V_stone.png, V_lattice.png) via export_keep_originals=True:
  - V_house_1, V_house_2, V_house_3  (7.0 x 5.5 x ~5.0m footprint matching RT_THINGS.house)
  - V_wall_1, V_wall_gate            (9.0 x 0.7 x 2.4m footprint matching RT_THINGS.wall)
  - V_well_1                         (2.0 x 2.0 x 1.0m curb matching RT_THINGS.well)
  - V_cart_1                         (3.0 x 1.8 x 1.5m footprint matching RT_THINGS.cart)
  - V_tower_1                        (4.0 x 4.0 x 16.0m footprint matching RT_THINGS.tower)
  - V_hall_1                         (26.0 x 18.0 x 14.0m footprint matching RT_THINGS.hall)
  - V_pagoda_1                       (7.0 x 7.0 x 26.0m footprint matching RT_THINGS.pagoda)

Coordinate convention:
  Blender X -> glTF X (width, parallel to street)
  Blender -Y -> glTF +Z (front facade facing street & camera!)
  Blender Z -> glTF Y (height, ground base anchored at Z = 0)

Usage:
  blender --background --python tools/blender/make-village-arch.py
"""
import math
import os
import random
import bpy
import bmesh
from mathutils import Matrix, Vector

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(REPO, "public", "village")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, tex_file=None, base_color=(1.0, 1.0, 1.0, 1.0), roughness=0.88):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.08
    bsdf.inputs["Base Color"].default_value = base_color
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if tex_file:
        tex_path = os.path.join(OUT_DIR, tex_file)
        img = bpy.data.images.load(tex_path, check_existing=True)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        if base_color[:3] != (1.0, 1.0, 1.0):
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs[7].default_value = base_color
            nt.links.new(tex.outputs["Color"], mix.inputs[6])
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def create_materials():
    return {
        "roof": make_mat("V_roof_tile", "V_roof_tile.png", (1.0, 1.0, 1.0, 1.0), 0.86),
        "ridge": make_mat("V_roof_ridge", "V_stone.png", (0.72, 0.76, 0.84, 1.0), 0.84),
        "plaster": make_mat("V_plaster", "V_plaster_wall.png", (1.0, 1.0, 1.0, 1.0), 0.92),
        "timber": make_mat("V_timber", "V_timber.png", (1.0, 1.0, 1.0, 1.0), 0.86),
        "timber_red": make_mat("V_timber_red", "V_timber.png", (0.86, 0.44, 0.34, 1.0), 0.84),
        "stone": make_mat("V_stone", "V_stone.png", (1.0, 1.0, 1.0, 1.0), 0.90),
        "lattice": make_mat("V_lattice", "V_lattice.png", (1.0, 1.0, 1.0, 1.0), 0.82),
        "banner": make_mat("V_banner", "V_plaster_wall.png", (0.78, 0.22, 0.16, 1.0), 0.90),
        "gold": make_mat("V_gold", "V_plaster_wall.png", (0.94, 0.72, 0.26, 1.0), 0.65),
        "cloth": make_mat("V_cloth", "V_plaster_wall.png", (0.74, 0.63, 0.44, 1.0), 0.92),
        "awning": make_mat("V_awning", "V_plaster_wall.png", (0.82, 0.44, 0.24, 1.0), 0.90),
        "clay": make_mat("V_clay", "V_plaster_wall.png", (0.62, 0.36, 0.22, 1.0), 0.78),
        "water": make_mat("V_water", "V_roof_tile.png", (0.18, 0.28, 0.36, 1.0), 0.25),
    }


class ArchBuilder:
    """Collects multi-material geometry with clean UVs & baked painterly vertex-color AO."""

    def __init__(self, mats):
        self.mats = mats
        self.bms = {}  # mat_key -> bmesh

    def _bm(self, mat_key):
        if mat_key not in self.bms:
            bm = bmesh.new()
            bm.loops.layers.uv.new("UVMap")
            bm.loops.layers.color.new("Col")
            self.bms[mat_key] = bm
        return self.bms[mat_key]

    def _color(self, r, g, b):
        return (max(0.0, min(1.3, r)), max(0.0, min(1.3, g)), max(0.0, min(1.3, b)), 1.0)

    def add_box(
        self,
        mat_key,
        center,
        size,
        uv_scale=0.38,
        ao_bot=0.78,
        ao_top=1.0,
        rot_z=0.0,
        rot_x=0.0,
        rot_y=0.0,
        fit_uv=False,
        taper_top=1.0,
    ):
        bm = self._bm(mat_key)
        uv_layer = bm.loops.layers.uv["UVMap"]
        col_layer = bm.loops.layers.color["Col"]
        cx, cy, cz = center
        sx, sy, sz = size
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5

        rot = (
            Matrix.Rotation(rot_z, 4, "Z")
            @ Matrix.Rotation(rot_y, 4, "Y")
            @ Matrix.Rotation(rot_x, 4, "X")
        )
        loc = Matrix.Translation((cx, cy, cz))
        xform = loc @ rot

        # 8 local corners
        local = [
            Vector((-hx, -hy, -hz)),
            Vector((hx, -hy, -hz)),
            Vector((hx, hy, -hz)),
            Vector((-hx, hy, -hz)),
            Vector((-hx * taper_top, -hy * taper_top, hz)),
            Vector((hx * taper_top, -hy * taper_top, hz)),
            Vector((hx * taper_top, hy * taper_top, hz)),
            Vector((-hx * taper_top, hy * taper_top, hz)),
        ]
        verts = [bm.verts.new(xform @ p) for p in local]
        # 6 quads with outward winding and (u_axis, v_axis, u_len, v_len)
        quads = [
            ((0, 1, 5, 4), sx, sz),  # front (-Y)
            ((2, 3, 7, 6), sx, sz),  # back (+Y)
            ((1, 2, 6, 5), sy, sz),  # right (+X)
            ((3, 0, 4, 7), sy, sz),  # left (-X)
            ((4, 5, 6, 7), sx, sy),  # top (+Z)
            ((3, 2, 1, 0), sx, sy),  # bottom (-Z)
        ]
        for idxs, ulen, vlen in quads:
            f = bm.faces.new([verts[i] for i in idxs])
            u_max = 1.0 if fit_uv else max(0.25, ulen * uv_scale)
            v_max = 1.0 if fit_uv else max(0.25, vlen * uv_scale)
            uvs = [(0.0, 0.0), (u_max, 0.0), (u_max, v_max), (0.0, v_max)]
            for loop, uv, idx in zip(f.loops, uvs, idxs):
                loop[uv_layer].uv = uv
                is_top = idx >= 4
                ao = ao_top if is_top else ao_bot
                loop[col_layer] = self._color(ao, ao, ao)

    def add_cylinder(
        self,
        mat_key,
        center,
        r_bot,
        r_top,
        height,
        segs=12,
        uv_scale=0.45,
        ao_bot=0.78,
        ao_top=1.0,
        axis="Z",
        caps=True,
    ):
        bm = self._bm(mat_key)
        uv_layer = bm.loops.layers.uv["UVMap"]
        col_layer = bm.loops.layers.color["Col"]
        cx, cy, cz = center
        hz = height * 0.5

        if axis == "X":
            rot = Matrix.Rotation(math.pi * 0.5, 4, "Y")
        elif axis == "Y":
            rot = Matrix.Rotation(math.pi * 0.5, 4, "X")
        else:
            rot = Matrix.Identity(4)
        xform = Matrix.Translation((cx, cy, cz)) @ rot

        bot_v = []
        top_v = []
        for i in range(segs):
            a = (i / segs) * math.pi * 2.0
            ca, sa = math.cos(a), math.sin(a)
            bot_v.append(bm.verts.new(xform @ Vector((ca * r_bot, sa * r_bot, -hz))))
            top_v.append(bm.verts.new(xform @ Vector((ca * r_top, sa * r_top, hz))))

        circ = math.pi * (r_bot + r_top)
        v_max = max(0.25, height * uv_scale)
        for i in range(segs):
            ni = (i + 1) % segs
            f = bm.faces.new([bot_v[i], bot_v[ni], top_v[ni], top_v[i]])
            u0 = (i / segs) * circ * uv_scale
            u1 = ((i + 1) / segs) * circ * uv_scale
            for loop, uv, ao in zip(
                f.loops,
                [(u0, 0.0), (u1, 0.0), (u1, v_max), (u0, v_max)],
                [ao_bot, ao_bot, ao_top, ao_top],
            ):
                loop[uv_layer].uv = uv
                loop[col_layer] = self._color(ao, ao, ao)

        if caps:
            for ring, rev, ao in ((top_v, False, ao_top), (bot_v, True, ao_bot)):
                seq = list(reversed(ring)) if rev else ring
                f = bm.faces.new(seq)
                for k, loop in enumerate(f.loops):
                    a = (k / segs) * math.pi * 2.0
                    loop[uv_layer].uv = (0.5 + 0.5 * math.cos(a) * r_top * uv_scale, 0.5 + 0.5 * math.sin(a) * r_top * uv_scale)
                    loop[col_layer] = self._color(ao, ao, ao)

    def add_hollow_ring(
        self,
        mat_key,
        center,
        r_outer,
        r_inner,
        height,
        segs=16,
        uv_scale=0.55,
        ao_bot=0.72,
        ao_top=1.02,
    ):
        """Circular masonry well curb with outer wall, inner wall, and beveled coping top."""
        bm = self._bm(mat_key)
        uv_layer = bm.loops.layers.uv["UVMap"]
        col_layer = bm.loops.layers.color["Col"]
        cx, cy, cz = center
        z0 = cz
        z1 = cz + height

        out_b, out_t, in_b, in_t = [], [], [], []
        for i in range(segs):
            a = (i / segs) * math.pi * 2.0
            ca, sa = math.cos(a), math.sin(a)
            out_b.append(bm.verts.new((cx + ca * r_outer, cy + sa * r_outer, z0)))
            out_t.append(bm.verts.new((cx + ca * r_outer, cy + sa * r_outer, z1)))
            in_b.append(bm.verts.new((cx + ca * r_inner, cy + sa * r_inner, z0 + 0.1)))
            in_t.append(bm.verts.new((cx + ca * r_inner, cy + sa * r_inner, z1)))

        circ_o = 2.0 * math.pi * r_outer
        circ_i = 2.0 * math.pi * r_inner
        for i in range(segs):
            ni = (i + 1) % segs
            # Outer wall
            f = bm.faces.new([out_b[i], out_b[ni], out_t[ni], out_t[i]])
            u0, u1 = (i / segs) * circ_o * uv_scale, ((i + 1) / segs) * circ_o * uv_scale
            for loop, uv, ao in zip(f.loops, [(u0, 0.0), (u1, 0.0), (u1, height * uv_scale), (u0, height * uv_scale)], [ao_bot, ao_bot, ao_top, ao_top]):
                loop[uv_layer].uv = uv
                loop[col_layer] = self._color(ao, ao, ao)
            # Inner wall (shaded darker inside well)
            f2 = bm.faces.new([in_b[ni], in_b[i], in_t[i], in_t[ni]])
            u0i, u1i = (i / segs) * circ_i * uv_scale, ((i + 1) / segs) * circ_i * uv_scale
            for loop, uv, ao in zip(f2.loops, [(u1i, 0.0), (u0i, 0.0), (u0i, height * uv_scale), (u1i, height * uv_scale)], [0.42, 0.42, 0.72, 0.72]):
                loop[uv_layer].uv = uv
                loop[col_layer] = self._color(ao, ao, ao)
            # Top coping rim
            f3 = bm.faces.new([out_t[i], out_t[ni], in_t[ni], in_t[i]])
            for loop, uv in zip(f3.loops, [(u0, 0.0), (u1, 0.0), (u1, 0.35), (u0, 0.35)]):
                loop[uv_layer].uv = uv
                loop[col_layer] = self._color(ao_top, ao_top, ao_top)

    def add_curved_chinese_roof(
        self,
        center,
        w_eave,
        d_eave,
        z_eave,
        rise,
        ridge_ratio=0.72,
        sag=0.22,
        corner_lift=0.28,
        thickness=0.14,
        uv_scale=0.42,
        gabled=False,
        add_ridge=True,
    ):
        """Sweeping concave Chinese roof (hip-and-gable or overhanging gable) with upturned eaves & ridges.

        UV U runs along the eaves/ridge, V runs down the roof slope so V_roof_tile flutes run
        cleanly from ridge to drip edge!
        """
        cx, cy, cz = center
        hw = w_eave * 0.5
        hd = d_eave * 0.5
        ridge_hw = hw if gabled else hw * ridge_ratio
        bm = self._bm("roof")
        uv_layer = bm.loops.layers.uv["UVMap"]
        col_layer = bm.loops.layers.color["Col"]

        nu = 8  # divisions along X (ridge)
        nv = 5  # divisions down slope (captures smooth concave sag!)

        def slope_point(side_y, u_t, v_t):
            """u_t in [-1, 1] along X; v_t in [0, 1] from ridge (0) to eave (1)."""
            cur_hw = ridge_hw + (hw - ridge_hw) * v_t
            x = cx + u_t * cur_hw
            y = cy + side_y * hd * v_t
            # Concave sag curve: steep near ridge, sweeps gently flat and turns up near eave!
            drop = (1.0 - v_t) ** (1.0 + sag * 2.2)
            # Upturned flying corner tips near |u_t| -> 1 and v_t -> 1
            corner = (abs(u_t) ** 2.4) * (v_t ** 2.0) * corner_lift
            # Slight graceful eave swoop along the outer lip
            eave_curl = (v_t ** 4.0) * corner_lift * 0.22
            z = cz + z_eave + rise * drop + corner + eave_curl
            return Vector((x, y, z))

        def emit_slope_grid(grid, flip=False, is_under=False):
            rows = len(grid)
            cols = len(grid[0])
            for j in range(rows - 1):
                for i in range(cols - 1):
                    p00 = grid[j][i]
                    p10 = grid[j][i + 1]
                    p11 = grid[j + 1][i + 1]
                    p01 = grid[j + 1][i]
                    verts = [p00, p01, p11, p10] if flip else [p00, p10, p11, p01]
                    f = bm.faces.new(verts)
                    # Compute UVs cleanly in metres along slope
                    v0 = (j / (rows - 1)) * math.hypot(hd, rise) * uv_scale
                    v1 = ((j + 1) / (rows - 1)) * math.hypot(hd, rise) * uv_scale
                    u0 = (i / (cols - 1)) * w_eave * uv_scale
                    u1 = ((i + 1) / (cols - 1)) * w_eave * uv_scale
                    uvs = [(u0, v0), (u0, v1), (u1, v1), (u1, v0)] if flip else [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                    # Bake slight sunlit ridge lift & shaded eave underside
                    ao_a = 0.56 if is_under else (1.06 - 0.10 * (j / (rows - 1)))
                    ao_b = 0.52 if is_under else (1.06 - 0.10 * ((j + 1) / (rows - 1)))
                    aos = [ao_a, ao_b, ao_b, ao_a] if flip else [ao_a, ao_a, ao_b, ao_b]
                    for loop, uv, ao in zip(f.loops, uvs, aos):
                        loop[uv_layer].uv = uv
                        loop[col_layer] = self._color(ao, ao, ao)

        # Front (-Y) and Back (+Y) roof slopes (top shell + underside soffit + eave fascia lip)
        for side_y in (-1.0, 1.0):
            top_g = []
            bot_g = []
            for j in range(nv + 1):
                vt = j / nv
                row_t, row_b = [], []
                for i in range(nu + 1):
                    ut = -1.0 + 2.0 * (i / nu)
                    pt = slope_point(side_y, ut, vt)
                    row_t.append(bm.verts.new(pt))
                    row_b.append(bm.verts.new(pt - Vector((0.0, 0.0, thickness))))
                top_g.append(row_t)
                bot_g.append(row_b)

            flip_top = side_y > 0.0
            emit_slope_grid(top_g, flip=flip_top, is_under=False)
            emit_slope_grid(bot_g, flip=not flip_top, is_under=True)

            # Eave drip fascia along bottom edge (j == nv)
            for i in range(nu):
                a, b, c, d = top_g[nv][i], top_g[nv][i + 1], bot_g[nv][i + 1], bot_g[nv][i]
                verts = [a, d, c, b] if flip_top else [a, b, c, d]
                f = bm.faces.new(verts)
                for loop in f.loops:
                    loop[uv_layer].uv = (i * 0.25, 0.05)
                    loop[col_layer] = self._color(0.75, 0.75, 0.78)

        # Hip end slopes (Left -X and Right +X) when not gabled
        if not gabled:
            nu_end = 5
            for side_x in (-1.0, 1.0):
                top_e, bot_e = [], []
                for j in range(nv + 1):
                    vt = j / nv
                    row_t, row_b = [], []
                    for i in range(nu_end + 1):
                        yt = -1.0 + 2.0 * (i / nu_end)  # -1 front, +1 back
                        # Interpolate along hip end from ridge tip (vt=0) to eave end (vt=1)
                        x = cx + side_x * (ridge_hw + (hw - ridge_hw) * vt)
                        y = cy + yt * hd * vt
                        drop = (1.0 - vt) ** (1.0 + sag * 2.2)
                        corner = (abs(yt) ** 2.4) * (vt ** 2.0) * corner_lift
                        eave_curl = (vt ** 4.0) * corner_lift * 0.22
                        z = cz + z_eave + rise * drop + corner + eave_curl
                        pt = Vector((x, y, z))
                        row_t.append(bm.verts.new(pt))
                        row_b.append(bm.verts.new(pt - Vector((0.0, 0.0, thickness))))
                    top_e.append(row_t)
                    bot_e.append(row_b)

                flip_e = side_x < 0.0
                emit_slope_grid(top_e, flip=flip_e, is_under=False)
                emit_slope_grid(bot_e, flip=not flip_e, is_under=True)

                for i in range(nu_end):
                    a, b, c, d = top_e[nv][i], top_e[nv][i + 1], bot_e[nv][i + 1], bot_e[nv][i]
                    verts = [a, d, c, b] if flip_e else [a, b, c, d]
                    f = bm.faces.new(verts)
                    for loop in f.loops:
                        loop[uv_layer].uv = (i * 0.25, 0.05)
                        loop[col_layer] = self._color(0.75, 0.75, 0.78)
        else:
            # Close gabled timber verge edges at left (-X) and right (+X)
            for side_x in (-1.0, 1.0):
                ut = side_x
                pts_f = [slope_point(-1.0, ut, j / nv) for j in range(nv + 1)]
                pts_b = [slope_point(1.0, ut, j / nv) for j in range(nv + 1)]
                # Triangular plaster gable wall infill under the gable roof!
                bm_p = self._bm("plaster")
                uv_p = bm_p.loops.layers.uv["UVMap"]
                col_p = bm_p.loops.layers.color["Col"]
                gx = cx + side_x * (hw - 0.42)
                ridge_z = cz + z_eave + rise - 0.10
                eave_z = cz + z_eave - 0.05
                v0 = bm_p.verts.new((gx, cy - hd + 0.45, eave_z))
                v1 = bm_p.verts.new((gx, cy + hd - 0.45, eave_z))
                v2 = bm_p.verts.new((gx, cy, ridge_z))
                verts = [v0, v1, v2] if side_x > 0 else [v1, v0, v2]
                f = bm_p.faces.new(verts)
                for loop, uv, ao in zip(f.loops, [(0.0, 0.0), (d_eave * 0.35, 0.0), (d_eave * 0.175, rise * 0.35)], [0.85, 0.85, 0.72]):
                    loop[uv_p].uv = uv
                    loop[col_p] = self._color(ao, ao, ao)
                # Gable timber verge boards along the overhanging roof edges
                for pts in (pts_f, pts_b):
                    for j in range(nv):
                        p0, p1 = pts[j], pts[j + 1]
                        mid = (p0 + p1) * 0.5 - Vector((0.0, 0.0, thickness * 0.55))
                        seg_v = p1 - p0
                        seg_len = seg_v.length
                        ang_x = math.atan2(seg_v.z, seg_v.y)
                        self.add_box("timber", mid, (0.14, seg_len + 0.06, thickness * 1.15), rot_x=ang_x, ao_bot=0.72, ao_top=0.92)

        # Prominent decorative main ridge beam + upturned chiwen end horns + diagonal hip ridges
        if add_ridge:
            ridge_len = ridge_hw * 2.0 + 0.18
            ridge_z = cz + z_eave + rise + 0.12
            self.add_box("ridge", (cx, cy, ridge_z), (ridge_len, 0.24, 0.28), uv_scale=0.5, ao_bot=0.88, ao_top=1.10)
            # Decorative upturned chiwen end finials at both ridge ends
            for sx in (-1.0, 1.0):
                ex = cx + sx * (ridge_hw + 0.08)
                self.add_box("ridge", (ex, cy, ridge_z + 0.22), (0.24, 0.20, 0.36), rot_y=-sx * 0.28, uv_scale=0.5, ao_bot=0.92, ao_top=1.12)
                self.add_box("gold", (ex + sx * 0.06, cy, ridge_z + 0.40), (0.14, 0.14, 0.16), ao_bot=0.95, ao_top=1.15)
            # Corner hip ridges on hipped/xieshan roofs
            if not gabled:
                for sx in (-1.0, 1.0):
                    for sy in (-1.0, 1.0):
                        p0 = Vector((cx + sx * ridge_hw, cy, cz + z_eave + rise + 0.06))
                        p1 = slope_point(sy, sx, 1.0) + Vector((0.0, 0.0, 0.06))
                        # 3 stepped segments along curved hip ridge
                        for k in range(3):
                            t0, t1 = k / 3.0, (k + 1) / 3.0
                            tm = (t0 + t1) * 0.5
                            q0 = p0.lerp(p1, t0)
                            q1 = p0.lerp(p1, t1)
                            q0.z -= sag * rise * 0.7 * math.sin(t0 * math.pi)
                            q1.z -= sag * rise * 0.7 * math.sin(t1 * math.pi)
                            dvec = q1 - q0
                            mid = (q0 + q1) * 0.5
                            yaw = math.atan2(dvec.y, dvec.x)
                            pitch = -math.atan2(dvec.z, math.hypot(dvec.x, dvec.y))
                            self.add_box("ridge", mid, (dvec.length + 0.08, 0.16, 0.18), rot_z=yaw, rot_y=pitch, ao_bot=0.88, ao_top=1.08)

    def add_octagonal_roof(self, center, r_top, r_eave, z_eave, rise, corner_lift=0.35, thickness=0.14):
        """Sweeping 8-sided curved pagoda roof skirt with upturned corner eaves."""
        cx, cy, cz = center
        bm = self._bm("roof")
        uv_layer = bm.loops.layers.uv["UVMap"]
        col_layer = bm.loops.layers.color["Col"]
        segs = 8
        nv = 4
        rings_t, rings_b = [], []
        for j in range(nv + 1):
            vt = j / nv
            r = r_top + (r_eave - r_top) * vt
            drop = (1.0 - vt) ** 1.65
            lift = (vt ** 2.6) * corner_lift
            z = cz + z_eave + rise * drop + lift
            rt, rb = [], []
            for i in range(segs):
                a = (i / segs) * math.pi * 2.0 + math.pi / 8.0
                # Extra flying upturn right on the 8 corners
                p = Vector((cx + math.cos(a) * r, cy + math.sin(a) * r, z))
                rt.append(bm.verts.new(p))
                rb.append(bm.verts.new(p - Vector((0.0, 0.0, thickness))))
            rings_t.append(rt)
            rings_b.append(rb)

        for j in range(nv):
            for i in range(segs):
                ni = (i + 1) % segs
                f = bm.faces.new([rings_t[j][i], rings_t[j][ni], rings_t[j + 1][ni], rings_t[j + 1][i]])
                ao0 = 1.06 - 0.10 * (j / nv)
                ao1 = 1.06 - 0.10 * ((j + 1) / nv)
                for loop, uv, ao in zip(
                    f.loops,
                    [(0.0, j * 0.45), (1.1, j * 0.45), (1.1, (j + 1) * 0.45), (0.0, (j + 1) * 0.45)],
                    [ao0, ao0, ao1, ao1],
                ):
                    loop[uv_layer].uv = uv
                    loop[col_layer] = self._color(ao, ao, ao)
                fb = bm.faces.new([rings_b[j][ni], rings_b[j][i], rings_b[j + 1][i], rings_b[j + 1][ni]])
                for loop in fb.loops:
                    loop[uv_layer].uv = (0.2, 0.2)
                    loop[col_layer] = self._color(0.55, 0.55, 0.60)
        # Eave rim
        for i in range(segs):
            ni = (i + 1) % segs
            f = bm.faces.new([rings_t[nv][i], rings_t[nv][ni], rings_b[nv][ni], rings_b[nv][i]])
            for loop in f.loops:
                loop[uv_layer].uv = (0.0, 0.0)
                loop[col_layer] = self._color(0.75, 0.75, 0.80)

    def add_banner(self, x, y, z_top, w=0.34, h=1.25):
        """Hanging crimson courtyard banner with gold horizontal rod & tip trim."""
        self.add_box("gold", (x, y, z_top), (w + 0.12, 0.08, 0.08), ao_bot=0.95, ao_top=1.12)
        self.add_box("banner", (x, y, z_top - h * 0.5), (w, 0.05, h), ao_bot=0.82, ao_top=1.02)
        self.add_box("gold", (x, y, z_top - h + 0.06), (w + 0.02, 0.06, 0.08), ao_bot=0.90, ao_top=1.08)

    def add_lantern(self, x, y, z_hang):
        """Warm traditional courtyard red-and-gold lantern hanging under eaves."""
        self.add_box("timber", (x, y, z_hang - 0.10), (0.04, 0.04, 0.22))
        self.add_box("gold", (x, y, z_hang - 0.22), (0.22, 0.22, 0.06))
        self.add_cylinder("banner", (x, y, z_hang - 0.42), 0.18, 0.18, 0.36, segs=8, ao_bot=0.98, ao_top=1.12)
        self.add_box("gold", (x, y, z_hang - 0.62), (0.20, 0.20, 0.06))

    def finalize_and_export(self, filename):
        objs = []
        for mat_key, bm in self.bms.items():
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            me = bpy.data.meshes.new(f"{filename}_{mat_key}")
            bm.to_mesh(me)
            bm.free()
            me.materials.append(self.mats[mat_key])
            obj = bpy.data.objects.new(f"{filename}_{mat_key}", me)
            bpy.context.collection.objects.link(obj)
            objs.append(obj)

        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]

        out_path = os.path.join(OUT_DIR, f"{filename}.gltf")
        bpy.ops.export_scene.gltf(
            filepath=out_path,
            export_format="GLTF_SEPARATE",
            use_selection=True,
            export_keep_originals=True,
            export_normals=True,
            export_texcoords=True,
            export_materials="EXPORT",
            export_yup=True,
        )
        tris = sum(len(o.data.polygons) * 2 for o in objs)
        print(f"Exported {filename}.gltf ({len(objs)} parts, ~{tris} tris)")


# ── Model Builders ──────────────────────────────────────────────────────────────────────────────────────────────────


def build_house_1(mats):
    """Two-bay timber-front Chinese village shop/house (7.0 x 5.5 x 5.0m footprint)."""
    b = ArchBuilder(mats)
    # Stone plinth foundation (strictly inside 7.0 x 5.5 footprint)
    b.add_box("stone", (0.0, 0.0, 0.26), (6.92, 5.32, 0.52), uv_scale=0.45, ao_bot=0.70, ao_top=0.98)
    # Stone front steps on -Y side (inside footprint edge)
    b.add_box("stone", (0.0, -2.55, 0.14), (2.2, 0.42, 0.28), uv_scale=0.5, ao_bot=0.68, ao_top=1.0)

    # Main warm plaster house walls (recessed slightly at front -Y to form sheltered timber porch!)
    b.add_box("plaster", (0.0, 0.36, 1.92), (6.60, 4.35, 2.86), uv_scale=0.32, ao_bot=0.80, ao_top=0.72)

    # Corner & front porch dark timber columns + horizontal lintels
    col_xs = (-3.28, -1.10, 1.10, 3.28)
    for x in col_xs:
        b.add_box("timber", (x, -2.42, 1.92), (0.24, 0.24, 2.84), ao_bot=0.76, ao_top=0.88)
        b.add_box("stone", (x, -2.42, 0.56), (0.34, 0.34, 0.14))
    for x in (-3.28, 3.28):
        b.add_box("timber", (x, 2.48, 1.92), (0.24, 0.24, 2.84), ao_bot=0.76, ao_top=0.88)
        b.add_box("timber", (x, 0.05, 3.24), (0.24, 5.10, 0.22))
    # Front porch header beam & decorative frieze board
    b.add_box("timber", (0.0, -2.42, 3.24), (6.84, 0.26, 0.24), ao_bot=0.75, ao_top=0.86)
    b.add_box("timber_red", (0.0, -2.44, 2.94), (6.50, 0.14, 0.26), ao_bot=0.80, ao_top=0.92)
    # Low porch wooden railings on left & right bays
    for sx in (-2.18, 2.18):
        b.add_box("timber", (sx, -2.42, 1.02), (2.05, 0.12, 0.12))
        for rx in (-0.65, 0.0, 0.65):
            b.add_box("timber", (sx + rx, -2.42, 0.78), (0.09, 0.09, 0.44))

    # Front central recessed double timber doors + flanking warm glowing lattice windows
    b.add_box("timber", (0.0, -1.82, 1.62), (1.76, 0.14, 2.18), ao_bot=0.72, ao_top=0.88)
    b.add_box("timber_red", (-0.42, -1.86, 1.62), (0.76, 0.10, 1.96), ao_bot=0.76, ao_top=0.92)
    b.add_box("timber_red", (0.42, -1.86, 1.62), (0.76, 0.10, 1.96), ao_bot=0.76, ao_top=0.92)
    for wx in (-2.18, 2.18):
        b.add_box("lattice", (wx, -1.84, 1.92), (1.42, 0.12, 1.24), fit_uv=True, ao_bot=0.95, ao_top=1.08)
        b.add_box("timber", (wx, -1.86, 1.28), (1.58, 0.18, 0.12))
    # Back wall timber pilasters, horizontal tie beam, clerestory lattice windows & rear timber shutter/crates
    for bx in (-1.10, 1.10):
        b.add_box("timber", (bx, 2.52, 1.92), (0.20, 0.14, 2.84))
    b.add_box("timber", (0.0, 2.52, 3.18), (6.72, 0.20, 0.20))
    b.add_box("timber", (0.0, 2.52, 1.48), (6.68, 0.16, 0.14))
    for wx in (-2.18, 0.0, 2.18):
        b.add_box("lattice", (wx, 2.55, 2.22), (1.24, 0.10, 0.92), fit_uv=True, ao_bot=0.92, ao_top=1.04)
        b.add_box("timber", (wx, 2.57, 1.74), (1.38, 0.16, 0.10))
    b.add_box("timber", (2.42, 2.66, 0.78), (0.58, 0.44, 0.54), uv_scale=0.65)
    # Side wall high lattice windows
    for sx in (-3.32, 3.32):
        b.add_box("lattice", (sx, 0.40, 2.18), (0.10, 1.35, 0.95), fit_uv=True, ao_bot=0.92, ao_top=1.04)

    # Hanging crimson banners & warm lanterns along front eaves
    b.add_banner(-1.10, -2.56, 2.90, w=0.30, h=1.18)
    b.add_banner(1.10, -2.56, 2.90, w=0.30, h=1.18)
    b.add_lantern(-2.18, -2.58, 3.12)
    b.add_lantern(2.18, -2.58, 3.12)

    # Small market crates & barrel tucked on left porch corner
    b.add_box("timber", (-2.65, -2.05, 0.82), (0.64, 0.58, 0.58), uv_scale=0.65)
    b.add_cylinder("timber", (-2.00, -2.02, 0.86), 0.24, 0.26, 0.68, segs=10)

    # Sweeping concave dark-tile overhanging gable roof (xuanshan)
    b.add_curved_chinese_roof(
        center=(0.0, 0.0, 0.0),
        w_eave=7.85,
        d_eave=6.45,
        z_eave=3.26,
        rise=2.05,
        sag=0.26,
        corner_lift=0.30,
        gabled=True,
    )
    b.finalize_and_export("V_house_1")


def build_house_2(mats):
    """1.5-story Chinese courtyard inn / hall with upper timber balcony (7.0 x 5.5 x ~5.6m)."""
    b = ArchBuilder(mats)
    # Stone plinth + broad front steps
    b.add_box("stone", (0.0, 0.0, 0.28), (6.94, 5.36, 0.56), uv_scale=0.45, ao_bot=0.70, ao_top=0.98)
    b.add_box("stone", (0.0, -2.58, 0.15), (2.6, 0.40, 0.30), uv_scale=0.5)

    # Ground floor plaster core + timber colonnade
    b.add_box("plaster", (0.0, 0.28, 1.56), (6.64, 4.55, 2.15), uv_scale=0.32, ao_bot=0.80, ao_top=0.74)
    for x in (-3.28, -1.20, 1.20, 3.28):
        b.add_box("timber_red", (x, -2.40, 1.58), (0.24, 0.24, 2.16))
        b.add_box("stone", (x, -2.40, 0.58), (0.34, 0.34, 0.14))
    b.add_box("timber", (0.0, -2.40, 2.66), (6.88, 0.28, 0.22))

    # Front ground doors & lattice windows
    b.add_box("timber", (0.0, -2.00, 1.50), (1.92, 0.14, 1.92))
    b.add_box("lattice", (-0.44, -2.04, 1.56), (0.76, 0.08, 1.62), fit_uv=True)
    b.add_box("lattice", (0.44, -2.04, 1.56), (0.76, 0.08, 1.62), fit_uv=True)
    for wx in (-2.24, 2.24):
        b.add_box("lattice", (wx, -2.02, 1.66), (1.36, 0.10, 1.08), fit_uv=True)

    # Lower front eave canopy skirt projecting over the ground floor porch
    b.add_box("roof", (0.0, -2.58, 2.74), (7.15, 0.92, 0.14), rot_x=-0.34, uv_scale=0.45, ao_bot=0.82, ao_top=1.02)

    # Ground floor back wall framing: timber bay columns, waist beam, rear courtyard door & glowing windows
    for bx in (-3.28, -1.12, 1.12, 3.28):
        b.add_box("timber", (bx, 2.54, 1.56), (0.22, 0.16, 2.16))
    b.add_box("timber", (0.0, 2.54, 2.56), (6.74, 0.22, 0.20))
    b.add_box("timber", (0.0, 2.54, 1.24), (6.70, 0.16, 0.12))
    b.add_box("timber_red", (0.0, 2.56, 1.44), (1.16, 0.12, 1.72))
    for wx in (-2.20, 2.20):
        b.add_box("lattice", (wx, 2.57, 1.82), (1.28, 0.10, 0.96), fit_uv=True, ao_bot=0.92, ao_top=1.04)
    # Lower rear drip-eave skirt matching front architectural rhythm
    b.add_box("roof", (0.0, 2.62, 2.66), (6.88, 0.68, 0.12), rot_x=0.34, uv_scale=0.45, ao_bot=0.82, ao_top=1.02)

    # Upper loft story (slightly set back so silhouette steps inward cleanly like a classic Chinese inn!)
    b.add_box("plaster", (0.0, 0.18, 3.38), (6.10, 4.10, 1.58), uv_scale=0.34, ao_bot=0.82, ao_top=0.70)
    # Upper wooden balcony gallery railing along front (-Y)
    b.add_box("timber", (0.0, -2.26, 2.90), (6.20, 0.72, 0.14))
    b.add_box("timber", (0.0, -2.56, 3.44), (6.24, 0.12, 0.10))
    for rx in (-3.02, -2.0, -1.0, 0.0, 1.0, 2.0, 3.02):
        b.add_box("timber", (rx, -2.56, 3.16), (0.09, 0.09, 0.56))
    # Upper glowing lattice windows (front & back)
    for wx in (-1.8, 0.0, 1.8):
        b.add_box("lattice", (wx, -1.88, 3.48), (1.28, 0.10, 1.02), fit_uv=True, ao_bot=0.96, ao_top=1.08)
        b.add_box("lattice", (wx, 2.24, 3.48), (1.18, 0.10, 0.92), fit_uv=True, ao_bot=0.92, ao_top=1.04)

    # Crimson banners on front ground columns
    b.add_banner(-1.20, -2.56, 2.55, w=0.32, h=1.24)
    b.add_banner(1.20, -2.56, 2.55, w=0.32, h=1.24)
    b.add_lantern(0.0, -2.62, 2.66)

    # Sweeping concave hip-and-gable (xieshan) dark slate-tile main roof
    b.add_curved_chinese_roof(
        center=(0.0, 0.10, 0.0),
        w_eave=7.65,
        d_eave=6.15,
        z_eave=4.12,
        rise=1.95,
        ridge_ratio=0.58,
        sag=0.28,
        corner_lift=0.36,
        gabled=False,
    )
    b.finalize_and_export("V_house_2")


def build_house_3(mats):
    """Hipped-roof village courtyard residence with warm plaster walls & timber eaves (7.0 x 5.5 x 5.0m)."""
    b = ArchBuilder(mats)
    # Stone plinth foundation
    b.add_box("stone", (0.0, 0.0, 0.30), (6.90, 5.34, 0.60), uv_scale=0.45, ao_bot=0.70, ao_top=0.98)
    # Main plaster residence body
    b.add_box("plaster", (0.0, 0.0, 1.88), (6.62, 4.92, 2.65), uv_scale=0.32, ao_bot=0.80, ao_top=0.72)

    # Timber half-timber corner & bay framing posts on all 4 sides
    for x in (-3.30, -1.10, 1.10, 3.30):
        b.add_box("timber", (x, -2.46, 1.88), (0.20, 0.18, 2.66))
        b.add_box("timber", (x, 2.46, 1.88), (0.20, 0.18, 2.66))
    for y in (-2.46, 0.0, 2.46):
        b.add_box("timber", (-3.30, y, 1.88), (0.18, 0.20, 2.66))
        b.add_box("timber", (3.30, y, 1.88), (0.18, 0.20, 2.66))
    # Horizontal timber tie beams around top & waist
    b.add_box("timber", (0.0, -2.48, 3.12), (6.78, 0.22, 0.20))
    b.add_box("timber", (0.0, 2.48, 3.12), (6.78, 0.22, 0.20))
    b.add_box("timber", (-3.32, 0.0, 3.12), (0.22, 5.10, 0.20))
    b.add_box("timber", (3.32, 0.0, 3.12), (0.22, 5.10, 0.20))

    # Recessed front timber door (slightly off-center for organic village charm) + lattice windows
    b.add_box("timber", (-1.10, -2.48, 1.56), (1.42, 0.14, 1.98))
    b.add_box("timber_red", (-1.10, -2.51, 1.54), (1.16, 0.10, 1.82))
    b.add_box("stone", (-1.10, -2.62, 0.16), (1.72, 0.34, 0.32))
    b.add_box("lattice", (1.65, -2.48, 1.96), (1.65, 0.12, 1.18), fit_uv=True)
    b.add_box("lattice", (-2.20, 2.48, 2.02), (1.32, 0.12, 1.02), fit_uv=True)
    b.add_box("lattice", (0.0, 2.48, 2.02), (1.28, 0.12, 1.02), fit_uv=True)
    b.add_box("lattice", (2.20, 2.48, 2.02), (1.32, 0.12, 1.02), fit_uv=True)
    b.add_box("timber", (0.0, 2.49, 1.46), (6.72, 0.16, 0.12))
    b.add_lantern(0.0, 2.60, 3.04)
    for sx in (-3.34, 3.34):
        b.add_box("lattice", (sx, 0.0, 2.02), (0.10, 1.48, 1.02), fit_uv=True)

    # Small lantern by door
    b.add_lantern(-0.22, -2.66, 3.06)

    # Sweeping concave hipped dark-tile roof with deep eaves
    b.add_curved_chinese_roof(
        center=(0.0, 0.0, 0.0),
        w_eave=7.85,
        d_eave=6.28,
        z_eave=3.14,
        rise=1.98,
        ridge_ratio=0.52,
        sag=0.25,
        corner_lift=0.34,
        gabled=False,
    )
    b.finalize_and_export("V_house_3")


def build_wall_1(mats):
    """Chinese whitewashed plaster & curved dark-tile courtyard wall (9.0 x 0.7 x 2.4m)."""
    b = ArchBuilder(mats)
    # Stone footing base
    b.add_box("stone", (0.0, 0.0, 0.30), (9.0, 0.72, 0.60), uv_scale=0.5, ao_bot=0.70, ao_top=0.98)
    # Warm aged plaster wall body
    b.add_box("plaster", (0.0, 0.0, 1.44), (8.92, 0.56, 1.72), uv_scale=0.36, ao_bot=0.82, ao_top=0.72)
    # Pilaster piers breaking wall into 3 architectural bays
    for px in (-4.38, -1.48, 1.48, 4.38):
        b.add_box("stone", (px, 0.0, 1.24), (0.34, 0.74, 2.18), uv_scale=0.5, ao_bot=0.72, ao_top=0.95)
    # Decorative octagonal/square lattice peephole window in center bay
    b.add_box("timber", (0.0, 0.0, 1.52), (1.12, 0.62, 0.86))
    b.add_box("lattice", (0.0, 0.0, 1.52), (0.94, 0.66, 0.68), fit_uv=True)
    # Overhanging sloped curved dark-tile coping roof running full wall length
    b.add_curved_chinese_roof(
        center=(0.0, 0.0, 0.0),
        w_eave=9.36,
        d_eave=1.28,
        z_eave=2.26,
        rise=0.52,
        sag=0.20,
        corner_lift=0.10,
        thickness=0.10,
        uv_scale=0.52,
        gabled=True,
    )
    b.finalize_and_export("V_wall_1")


def build_wall_gate(mats):
    """Courtyard Gatehouse Archway with solid closed timber gates & curved tile roof (9.0 x 0.75m base)."""
    b = ArchBuilder(mats)
    # Flanking courtyard wall wings (left & right of central gatehouse)
    for sx in (-1.0, 1.0):
        wx = sx * 3.10
        b.add_box("stone", (wx, 0.0, 0.30), (2.82, 0.74, 0.60), uv_scale=0.5, ao_bot=0.70, ao_top=0.98)
        b.add_box("plaster", (wx, 0.0, 1.44), (2.78, 0.58, 1.72), uv_scale=0.36, ao_bot=0.82, ao_top=0.74)
        b.add_curved_chinese_roof(
            center=(wx, 0.0, 0.0),
            w_eave=3.02,
            d_eave=1.22,
            z_eave=2.26,
            rise=0.46,
            sag=0.18,
            corner_lift=0.08,
            thickness=0.09,
            uv_scale=0.52,
            gabled=True,
            add_ridge=True,
        )

    # Central monumental stone & plaster gatehouse tower piers
    for sx in (-1.0, 1.0):
        b.add_box("stone", (sx * 1.40, 0.0, 1.55), (0.86, 0.92, 3.10), uv_scale=0.48, ao_bot=0.70, ao_top=0.96)
    # Stone arch spandrel header above gate opening
    b.add_box("plaster", (0.0, 0.0, 2.74), (3.42, 0.84, 0.78), uv_scale=0.36, ao_bot=0.80, ao_top=0.72)
    b.add_box("stone", (0.0, 0.0, 2.40), (2.26, 0.96, 0.28), uv_scale=0.5)
    # Stepped arch corbels inside the opening framing the closed studded wooden gate doors
    for sx in (-1.0, 1.0):
        b.add_box("stone", (sx * 0.88, 0.0, 2.18), (0.34, 0.94, 0.36))
    # Solid closed dark vermilion-umber studded double timber gates (clearly readable as solid wall cover!)
    b.add_box("timber", (0.0, 0.0, 1.18), (2.02, 0.36, 2.34), ao_bot=0.68, ao_top=0.86)
    b.add_box("timber_red", (-0.48, -0.18, 1.14), (0.86, 0.08, 2.18))
    b.add_box("timber_red", (0.48, -0.18, 1.14), (0.86, 0.08, 2.18))
    b.add_box("timber_red", (-0.48, 0.18, 1.14), (0.86, 0.08, 2.18))
    b.add_box("timber_red", (0.48, 0.18, 1.14), (0.86, 0.08, 2.18))
    # Decorative gold-bronze gate knockers & nameplate plaque
    b.add_box("gold", (-0.18, -0.24, 1.24), (0.14, 0.06, 0.14))
    b.add_box("gold", (0.18, -0.24, 1.24), (0.14, 0.06, 0.14))
    b.add_box("timber", (0.0, -0.45, 2.80), (1.35, 0.10, 0.44))
    b.add_box("gold", (0.0, -0.49, 2.80), (1.16, 0.06, 0.30))

    # Sweeping curved gatehouse pavilion roof crowning the central arch
    b.add_curved_chinese_roof(
        center=(0.0, 0.0, 0.0),
        w_eave=4.65,
        d_eave=2.35,
        z_eave=3.10,
        rise=1.18,
        ridge_ratio=0.68,
        sag=0.25,
        corner_lift=0.26,
        thickness=0.12,
        uv_scale=0.46,
        gabled=False,
    )
    b.finalize_and_export("V_wall_gate")


def build_well_1(mats):
    """Carved circular dressed-stone courtyard well with timber windlass (2.0 x 2.0 x 1.0m curb)."""
    b = ArchBuilder(mats)
    # Low circular flagstone paving base flush with courtyard dirt
    b.add_cylinder("stone", (0.0, 0.0, 0.04), 1.28, 1.24, 0.08, segs=16, uv_scale=0.5, ao_bot=0.72, ao_top=0.92)
    # Main carved circular stone well curb (outer diameter = 1.94m, height = 0.96m matching RT_THINGS.well!)
    b.add_hollow_ring("stone", (0.0, 0.0, 0.06), r_outer=0.96, r_inner=0.68, height=0.92, segs=16, uv_scale=0.55)
    # Slightly overhanging beveled stone coping lip ring at top
    b.add_hollow_ring("stone", (0.0, 0.0, 0.94), r_outer=1.02, r_inner=0.66, height=0.10, segs=16, uv_scale=0.6, ao_bot=0.88, ao_top=1.06)
    # Dark reflective water surface recessed inside well
    b.add_cylinder("water", (0.0, 0.0, 0.48), 0.67, 0.67, 0.04, segs=16, ao_bot=0.65, ao_top=0.82)

    # Slender weathered timber A-frame windlass posts straddling the stone curb (matches concept art!)
    for sx in (-1.0, 1.0):
        b.add_box("timber", (sx * 0.84, 0.0, 1.48), (0.13, 0.13, 2.08), ao_bot=0.72, ao_top=0.96)
        # Diagonal knee braces
        b.add_box("timber", (sx * 0.68, 0.0, 2.18), (0.36, 0.09, 0.09), rot_y=-sx * 0.72)
    # Top crossbeam with overhanging mortised ends
    b.add_box("timber", (0.0, 0.0, 2.48), (2.28, 0.16, 0.16), ao_bot=0.82, ao_top=1.0)
    # Horizontal windlass roller + coiled rope + iron/wood crank handle
    b.add_cylinder("timber", (0.0, 0.0, 1.88), 0.11, 0.11, 1.66, segs=10, axis="X")
    b.add_cylinder("cloth", (0.0, 0.0, 1.88), 0.14, 0.14, 0.42, segs=10, axis="X")
    b.add_box("timber", (1.02, 0.0, 1.88), (0.28, 0.06, 0.06))
    b.add_box("timber", (1.14, 0.0, 1.72), (0.06, 0.06, 0.34))
    b.add_box("timber", (1.24, 0.0, 1.58), (0.22, 0.06, 0.06))
    # Hanging rope & small wooden bucket perched on the well edge
    b.add_cylinder("cloth", (0.0, 0.0, 1.48), 0.025, 0.025, 0.78, segs=6)
    b.add_cylinder("timber", (0.0, 0.0, 1.18), 0.16, 0.21, 0.34, segs=10)
    b.finalize_and_export("V_well_1")


def build_cart_1(mats):
    """Wooden Chinese village cargo handcart with spoked wheels, crates & woven awning (3.0 x 1.8 x 1.5m)."""
    b = ArchBuilder(mats)
    # Two large 10-spoked wooden wheels on +Y and -Y sides
    wheel_r = 0.56
    for sy in (-1.0, 1.0):
        wy = sy * 0.78
        # Hub
        b.add_cylinder("timber", (-0.18, wy, wheel_r), 0.12, 0.12, 0.22, segs=10, axis="Y")
        # 12-segment wooden wheel rim ring
        n_rim = 12
        for i in range(n_rim):
            a0 = (i / n_rim) * math.pi * 2.0
            a1 = ((i + 1) / n_rim) * math.pi * 2.0
            am = (a0 + a1) * 0.5
            seg_len = 2.0 * wheel_r * math.sin(math.pi / n_rim) + 0.03
            px = -0.18 + math.cos(am) * wheel_r
            pz = wheel_r + math.sin(am) * wheel_r
            b.add_box("timber", (px, wy, pz), (0.09, 0.10, seg_len), rot_y=am, ao_bot=0.72, ao_top=0.96)
        # 8 spokes
        for i in range(4):
            a = (i / 4.0) * math.pi
            b.add_box("timber", (-0.18, wy, wheel_r), (0.06, 0.06, wheel_r * 1.92), rot_y=a)

    # Axle + twin longitudinal chassis beams extending forward (+X) as pulling shafts
    b.add_box("timber", (-0.18, 0.0, wheel_r), (0.14, 1.72, 0.14))
    for sy in (-0.56, 0.56):
        b.add_box("timber", (0.18, sy, 0.64), (2.78, 0.10, 0.11))
    # Rear resting wooden support legs
    for sy in (-0.52, 0.52):
        b.add_box("timber", (0.78, sy, 0.32), (0.09, 0.09, 0.62))

    # Slatted wooden cargo deck & side rails
    b.add_box("timber", (-0.26, 0.0, 0.72), (1.92, 1.32, 0.10), uv_scale=0.6)
    for sy in (-0.64, 0.64):
        b.add_box("timber", (-0.26, sy, 1.08), (1.94, 0.08, 0.10))
        b.add_box("timber", (-0.26, sy, 0.90), (1.94, 0.07, 0.08))
        for rx in (-1.16, -0.58, 0.0, 0.58):
            b.add_box("timber", (rx, sy, 0.92), (0.08, 0.08, 0.44))
    # Back tailgate
    b.add_box("timber", (-1.18, 0.0, 0.94), (0.08, 1.32, 0.42))

    # Cargo: wooden supply crates & plump burlap grain sacks + small curved woven bamboo canopy hood
    b.add_box("timber", (-0.72, -0.22, 1.04), (0.72, 0.66, 0.56), uv_scale=0.65)
    b.add_box("cloth", (-0.65, 0.32, 1.00), (0.76, 0.46, 0.44), rot_z=0.14, taper_top=0.84)
    b.add_box("cloth", (0.16, -0.18, 0.98), (0.68, 0.58, 0.42), rot_z=-0.12, taper_top=0.82)
    b.add_box("cloth", (-0.18, 0.20, 1.24), (0.78, 0.50, 0.36), rot_z=0.22, taper_top=0.78)
    # Curved bamboo-mat awning hoop arching over the rear cargo (gives iconic silhouette from 45 deg camera!)
    for i in range(6):
        t0 = -1.0 + 2.0 * (i / 6.0)
        t1 = -1.0 + 2.0 * ((i + 1) / 6.0)
        tm = (t0 + t1) * 0.5
        ang = tm * math.pi * 0.46
        ay = math.sin(ang) * 0.66
        az = 1.06 + math.cos(ang) * 0.48
        b.add_box("cloth", (-0.42, ay, az), (1.36, 0.36, 0.06), rot_x=-ang, ao_bot=0.84, ao_top=1.06)

    b.finalize_and_export("V_cart_1")


def build_tower_1(mats):
    """Tall xianxia village watchtower (4.0 x 4.0 x 16.0m matching RT_THINGS.tower)."""
    b = ArchBuilder(mats)
    # Tapered fortified stone base (0..4.6m)
    b.add_box("stone", (0.0, 0.0, 2.30), (3.96, 3.96, 4.60), uv_scale=0.38, taper_top=0.86, ao_bot=0.68, ao_top=0.98)
    # Recessed timber doorway at ground front (-Y)
    b.add_box("timber", (0.0, -1.86, 1.15), (1.28, 0.24, 2.18))
    b.add_box("timber_red", (0.0, -1.94, 1.12), (1.02, 0.10, 1.98))

    # Mid plaster & cross-braced timber shaft (4.6..11.2m)
    b.add_box("plaster", (0.0, 0.0, 7.90), (3.16, 3.16, 6.60), uv_scale=0.32, taper_top=0.92, ao_bot=0.80, ao_top=0.74)
    # Corner timber vertical posts & horizontal girdles
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            b.add_box("timber", (sx * 1.54, sy * 1.54, 7.90), (0.24, 0.24, 6.65))
    for gz in (4.65, 7.85, 11.15):
        b.add_box("timber", (0.0, 0.0, gz), (3.44, 3.44, 0.26))
    # Intermediate curved dark-tile drip skirt at z = 7.9m (breaks vertical monotony beautifully!)
    b.add_curved_chinese_roof(
        center=(0.0, 0.0, 0.0),
        w_eave=4.68,
        d_eave=4.68,
        z_eave=7.75,
        rise=0.95,
        ridge_ratio=0.2,
        sag=0.22,
        corner_lift=0.28,
        thickness=0.12,
        gabled=False,
        add_ridge=False,
    )
    # Glowing narrow lookout lattice windows on all 4 sides
    for wz in (6.15, 9.65):
        for sy in (-1.56, 1.56):
            b.add_box("lattice", (0.0, sy, wz), (0.95, 0.14, 1.05), fit_uv=True)
        for sx in (-1.56, 1.56):
            b.add_box("lattice", (sx, 0.0, wz), (0.14, 0.95, 1.05), fit_uv=True)

    # Cantilevered timber watch gallery (11.2..13.5m) with balustrades & crimson watch banners!
    b.add_box("timber", (0.0, 0.0, 11.35), (4.24, 4.24, 0.30))
    # Balcony railings on all 4 sides
    for sy in (-2.04, 2.04):
        b.add_box("timber_red", (0.0, sy, 12.16), (4.22, 0.14, 0.14))
        for rx in (-1.96, -1.0, 0.0, 1.0, 1.96):
            b.add_box("timber", (rx, sy, 11.82), (0.12, 0.12, 0.68))
    for sx in (-2.04, 2.04):
        b.add_box("timber_red", (sx, 0.0, 12.16), (0.14, 4.22, 0.14))
        for ry in (-1.0, 0.0, 1.0):
            b.add_box("timber", (sx, ry, 11.82), (0.12, 0.12, 0.68))
    # Corner pavilion posts supporting top roof + inner core
    b.add_box("plaster", (0.0, 0.0, 12.48), (2.48, 2.48, 2.10), uv_scale=0.35)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            b.add_box("timber_red", (sx * 1.92, sy * 1.92, 12.48), (0.24, 0.24, 2.25))
            b.add_banner(sx * 1.98, sy * 2.12, 13.20, w=0.42, h=1.68)

    # Sweeping square upturned curved-tile pavilion roof crowning the tower (13.5..16.2m)
    b.add_curved_chinese_roof(
        center=(0.0, 0.0, 0.0),
        w_eave=5.75,
        d_eave=5.75,
        z_eave=13.52,
        rise=2.35,
        ridge_ratio=0.14,
        sag=0.30,
        corner_lift=0.48,
        thickness=0.15,
        gabled=False,
        add_ridge=True,
    )
    # Golden lotus spire finial at peak
    b.add_cylinder("gold", (0.0, 0.0, 16.38), 0.28, 0.05, 0.85, segs=8)
    b.finalize_and_export("V_tower_1")


def build_hall_1(mats):
    """Grand two-tier Chinese ancestral / clan hall (26.0 x 18.0 x 14.0m matching RT_THINGS.hall)."""
    b = ArchBuilder(mats)
    # Monumental raised dressed-stone terrace podium
    b.add_box("stone", (0.0, 0.0, 0.90), (25.8, 17.8, 1.80), uv_scale=0.25, ao_bot=0.68, ao_top=0.98)
    # Broad ceremonial front stone staircase + side stone balustrades
    for st in range(4):
        b.add_box("stone", (0.0, -8.85 + st * 0.35, 0.22 + st * 0.40), (7.6, 0.65, 0.42), uv_scale=0.35)
    for sx in (-4.1, 4.1):
        b.add_box("stone", (sx, -8.35, 0.96), (0.60, 2.2, 1.35), uv_scale=0.35)

    # Ground story hall core & grand vermilion timber colonnade
    b.add_box("plaster", (0.0, 0.5, 4.75), (22.6, 13.8, 5.95), uv_scale=0.22, ao_bot=0.80, ao_top=0.72)
    for cx in (-11.2, -7.4, -3.7, 0.0, 3.7, 7.4, 11.2):
        b.add_cylinder("timber_red", (cx, -7.65, 4.75), 0.34, 0.32, 5.90, segs=10)
        b.add_box("stone", (cx, -7.65, 1.92), (0.78, 0.78, 0.28))
    b.add_box("timber", (0.0, -7.65, 7.62), (23.4, 0.55, 0.46))
    b.add_box("timber_red", (0.0, -7.65, 7.05), (22.8, 0.32, 0.52))

    # Tall glowing golden lattice entrance screens & side windows
    for wx in (-5.5, -1.85, 1.85, 5.5):
        b.add_box("lattice", (wx, -6.42, 4.25), (2.75, 0.20, 4.20), fit_uv=True)
    for sx in (-11.35, 11.35):
        for wy in (-3.2, 0.8, 4.8):
            b.add_box("lattice", (sx, wy, 4.55), (0.20, 2.65, 2.40), fit_uv=True)

    # Ceremonial crimson banners flanking the grand entrance
    for bx in (-3.7, 3.7):
        b.add_banner(bx, -7.98, 6.95, w=0.72, h=2.85)
    b.add_box("timber", (0.0, -7.95, 7.05), (3.4, 0.22, 1.05))
    b.add_box("gold", (0.0, -8.06, 7.05), (2.95, 0.12, 0.72))

    # Lower sweeping eave roof skirt
    b.add_curved_chinese_roof(
        center=(0.0, 0.0, 0.0),
        w_eave=26.6,
        d_eave=18.8,
        z_eave=7.55,
        rise=2.35,
        ridge_ratio=0.68,
        sag=0.26,
        corner_lift=0.65,
        thickness=0.22,
        uv_scale=0.28,
        gabled=False,
        add_ridge=False,
    )
    # Upper clerestory tier
    b.add_box("plaster", (0.0, 0.0, 9.85), (18.4, 11.2, 2.05), uv_scale=0.25)
    for wx in (-5.8, -2.0, 2.0, 5.8):
        b.add_box("lattice", (wx, -5.65, 9.85), (2.65, 0.16, 1.28), fit_uv=True)
    # Grand upper xieshan curved dark-tile main roof
    b.add_curved_chinese_roof(
        center=(0.0, 0.0, 0.0),
        w_eave=22.4,
        d_eave=14.6,
        z_eave=10.65,
        rise=3.75,
        ridge_ratio=0.58,
        sag=0.30,
        corner_lift=0.85,
        thickness=0.24,
        uv_scale=0.28,
        gabled=False,
        add_ridge=True,
    )
    b.finalize_and_export("V_hall_1")


def build_pagoda_1(mats):
    """Graceful 5-tier octagonal Chinese courtyard pagoda (7.0 x 7.0 x 26.0m matching RT_THINGS.pagoda)."""
    b = ArchBuilder(mats)
    # Raised octagonal dressed-stone platform base
    b.add_cylinder("stone", (0.0, 0.0, 0.90), 3.72, 3.50, 1.80, segs=8, uv_scale=0.34, ao_bot=0.68, ao_top=0.98)

    # 5 gracefully tapering octagonal stories with sweeping upturned curved-tile roof skirts
    z_cur = 1.80
    for tier in range(5):
        t = tier / 4.0
        r_body = 2.75 * (1.0 - t * 0.44)
        r_eave = r_body + 1.48 * (1.0 - t * 0.30)
        h_story = 4.35 * (1.0 - t * 0.22)
        rise_roof = 1.55 * (1.0 - t * 0.18)

        # Plaster octagonal core + timber corner columns
        b.add_cylinder("plaster", (0.0, 0.0, z_cur + h_story * 0.5), r_body, r_body * 0.97, h_story, segs=8, uv_scale=0.34, ao_bot=0.78, ao_top=0.72)
        for i in range(8):
            a = (i / 8.0) * math.pi * 2.0 + math.pi / 8.0
            b.add_box("timber_red", (math.cos(a) * r_body, math.sin(a) * r_body, z_cur + h_story * 0.5), (0.20, 0.20, h_story))
        # Glowing lattice windows on cardinal faces
        for a in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
            wx = math.cos(a) * (r_body * 0.93)
            wy = math.sin(a) * (r_body * 0.93)
            b.add_box("lattice", (wx, wy, z_cur + h_story * 0.50), (0.16, r_body * 0.44, h_story * 0.48), rot_z=a, fit_uv=True)
        # Balcony timber ring under each upper tier
        if tier > 0:
            b.add_cylinder("timber", (0.0, 0.0, z_cur + 0.35), r_body + 0.36, r_body + 0.38, 0.68, segs=8, caps=False)
        # Sweeping upturned octagonal curved-tile roof
        r_top = 0.24 if tier == 4 else r_body * 0.86
        b.add_octagonal_roof(
            center=(0.0, 0.0, 0.0),
            r_top=r_top,
            r_eave=r_eave,
            z_eave=z_cur + h_story - 0.18,
            rise=rise_roof + (0.95 if tier == 4 else 0.0),
            corner_lift=0.45 * (1.0 - t * 0.25),
            thickness=0.14,
        )
        z_cur += h_story + rise_roof * 0.52

    # Tall golden-bronze pagoda spire finial reaching ~26.2m
    b.add_cylinder("gold", (0.0, 0.0, z_cur + 1.35), 0.36, 0.06, 2.35, segs=8)
    b.add_cylinder("gold", (0.0, 0.0, z_cur + 0.45), 0.52, 0.44, 0.35, segs=8)
    b.finalize_and_export("V_pagoda_1")


def build_house_4(mats):
    """Courtyard tea-house / market shop with projecting warm cloth awning (7.0 x 5.5 x 5.0m)."""
    b = ArchBuilder(mats)
    # Stone plinth + broad market front steps
    b.add_box("stone", (0.0, 0.0, 0.26), (6.94, 5.34, 0.52), uv_scale=0.45, ao_bot=0.70, ao_top=0.98)
    b.add_box("stone", (0.0, -2.56, 0.14), (3.2, 0.42, 0.28), uv_scale=0.5)
    # Warm plaster core set back slightly for open market stall front
    b.add_box("plaster", (0.0, 0.42, 1.88), (6.62, 4.28, 2.78), uv_scale=0.32, ao_bot=0.80, ao_top=0.72)
    # Timber corner & bay posts
    for x in (-3.28, -1.25, 1.25, 3.28):
        b.add_box("timber", (x, -2.42, 1.88), (0.22, 0.22, 2.76))
        b.add_box("timber", (x, 2.52, 1.88), (0.20, 0.16, 2.76))
    b.add_box("timber", (0.0, -2.42, 3.16), (6.84, 0.26, 0.22))
    b.add_box("timber", (0.0, 2.52, 3.14), (6.72, 0.20, 0.20))
    # Shopfront wooden counter + open serving bays + glowing lattice windows
    b.add_box("timber", (-2.26, -2.18, 0.96), (1.84, 0.52, 0.86))
    b.add_box("timber", (2.26, -2.18, 0.96), (1.84, 0.52, 0.86))
    b.add_box("timber_red", (0.0, -1.78, 1.58), (1.92, 0.14, 2.08))
    for wx in (-2.24, 2.24):
        b.add_box("lattice", (wx, -1.78, 2.06), (1.46, 0.12, 1.18), fit_uv=True)
    for wx in (-2.18, 0.0, 2.18):
        b.add_box("lattice", (wx, 2.56, 2.18), (1.22, 0.10, 0.92), fit_uv=True)
    # Projecting warm terracotta-ochre cloth shop canopy awning over front porch!
    b.add_box("awning", (0.0, -2.62, 2.48), (6.55, 1.15, 0.09), rot_x=-0.38, uv_scale=0.5, ao_bot=0.82, ao_top=1.06)
    b.add_box("gold", (0.0, -3.14, 2.26), (6.58, 0.08, 0.10))
    b.add_lantern(-2.6, -2.85, 2.52)
    b.add_lantern(2.6, -2.85, 2.52)
    b.add_banner(-1.25, -2.62, 2.38, w=0.28, h=1.08)
    b.add_banner(1.25, -2.62, 2.38, w=0.28, h=1.08)
    # Clay wine jars beside steps
    b.add_cylinder("clay", (-2.65, -2.52, 0.78), 0.22, 0.17, 0.54, segs=10)
    b.add_cylinder("clay", (-2.18, -2.54, 0.72), 0.18, 0.14, 0.44, segs=10)
    # Sweeping curved hipped-gable roof
    b.add_curved_chinese_roof(
        center=(0.0, 0.08, 0.0),
        w_eave=7.82,
        d_eave=6.32,
        z_eave=3.18,
        rise=2.02,
        ridge_ratio=0.62,
        sag=0.27,
        corner_lift=0.34,
        gabled=False,
    )
    b.finalize_and_export("V_house_4")


def build_house_5(mats):
    """Stepped-roof artisan courtyard dwelling with lower side lean-to porch (7.0 x 5.5 x 4.9m)."""
    b = ArchBuilder(mats)
    # Full stone plinth
    b.add_box("stone", (0.0, 0.0, 0.26), (6.92, 5.34, 0.52), uv_scale=0.45, ao_bot=0.70, ao_top=0.98)
    # Main taller plaster block occupying left 4.7m (x in [-3.35, +1.35])
    b.add_box("plaster", (-1.00, 0.0, 1.98), (4.68, 4.86, 2.94), uv_scale=0.32, ao_bot=0.80, ao_top=0.72)
    for x in (-3.32, -1.00, 1.32):
        b.add_box("timber", (x, -2.44, 1.98), (0.20, 0.18, 2.92))
        b.add_box("timber", (x, 2.44, 1.98), (0.20, 0.18, 2.92))
    b.add_box("timber", (-1.00, -2.46, 3.32), (4.84, 0.22, 0.20))
    b.add_box("timber", (-1.00, 2.46, 3.32), (4.84, 0.22, 0.20))
    # Main front door & glowing windows (front & back)
    b.add_box("timber", (-2.15, -2.46, 1.56), (1.36, 0.14, 1.98))
    b.add_box("timber_red", (-2.15, -2.49, 1.54), (1.12, 0.10, 1.82))
    b.add_box("lattice", (0.18, -2.46, 2.02), (1.42, 0.12, 1.12), fit_uv=True)
    b.add_box("lattice", (-2.15, 2.46, 2.08), (1.28, 0.12, 0.98), fit_uv=True)
    b.add_box("lattice", (0.18, 2.46, 2.08), (1.28, 0.12, 0.98), fit_uv=True)
    b.add_lantern(-1.25, -2.62, 3.20)
    # Main taller gabled dark-tile roof over left dwelling
    b.add_curved_chinese_roof(
        center=(-1.00, 0.0, 0.0),
        w_eave=5.68,
        d_eave=6.25,
        z_eave=3.34,
        rise=1.96,
        sag=0.25,
        corner_lift=0.30,
        gabled=True,
    )
    # Lower stepped side lean-to workshop/shed on right (x in [+1.35, +3.35])
    b.add_box("plaster", (2.32, 0.48, 1.38), (1.98, 3.72, 1.72), uv_scale=0.36, ao_bot=0.80, ao_top=0.72)
    b.add_box("timber", (3.26, -2.28, 1.38), (0.18, 0.18, 1.72))
    b.add_box("timber", (3.26, 2.28, 1.38), (0.18, 0.18, 1.72))
    b.add_box("lattice", (2.32, 2.36, 1.54), (1.12, 0.10, 0.80), fit_uv=True)
    # Sloped dark-tile lean-to roof dropping cleanly from main side wall!
    b.add_box("roof", (2.42, 0.0, 2.52), (2.45, 5.55, 0.14), rot_y=0.36, uv_scale=0.45, ao_bot=0.76, ao_top=1.02)
    # Stacked timber crates & clay jars tucked under the open front of the lean-to
    b.add_box("timber", (2.25, -1.78, 0.84), (0.76, 0.62, 0.64), uv_scale=0.6)
    b.add_box("timber", (2.32, -1.78, 1.36), (0.58, 0.50, 0.44), rot_z=0.18, uv_scale=0.6)
    b.add_cylinder("clay", (2.92, -1.85, 0.80), 0.21, 0.16, 0.56, segs=10)
    b.finalize_and_export("V_house_5")


def build_flagstone(mats):
    """Flush hand-hewn dressed limestone courtyard paving slab (1.6 x 1.1 x 0.07m)."""
    b = ArchBuilder(mats)
    b.add_box("stone", (0.0, 0.0, 0.035), (1.62, 1.12, 0.07), uv_scale=0.45, taper_top=0.95, ao_bot=0.76, ao_top=1.04)
    b.finalize_and_export("V_flagstone")


def build_clutter_1(mats):
    """Courtyard shopfront clutter: banded wooden barrels, terracotta wine jars & supply crate."""
    b = ArchBuilder(mats)
    b.add_cylinder("timber", (-0.38, 0.08, 0.40), 0.24, 0.27, 0.80, segs=10, ao_bot=0.70, ao_top=0.98)
    b.add_box("timber", (0.28, 0.12, 0.31), (0.64, 0.58, 0.62), rot_z=0.14, uv_scale=0.65, ao_bot=0.72, ao_top=0.98)
    b.add_cylinder("clay", (-0.02, -0.26, 0.30), 0.19, 0.14, 0.60, segs=10, ao_bot=0.74, ao_top=1.04)
    b.add_cylinder("clay", (0.38, -0.24, 0.24), 0.16, 0.12, 0.48, segs=10, ao_bot=0.74, ao_top=1.02)
    b.finalize_and_export("V_clutter_1")


def build_lantern_post(mats):
    """Slender courtyard timber lantern post on stone plinth with hanging red lantern (3.4m tall)."""
    b = ArchBuilder(mats)
    b.add_box("stone", (0.0, 0.0, 0.24), (0.48, 0.48, 0.48), taper_top=0.82, uv_scale=0.65, ao_bot=0.68, ao_top=1.0)
    b.add_box("timber", (0.0, 0.0, 1.84), (0.16, 0.16, 2.86), ao_bot=0.72, ao_top=0.96)
    b.add_box("timber", (0.34, 0.0, 3.12), (0.86, 0.12, 0.12))
    b.add_box("timber", (0.24, 0.0, 2.92), (0.34, 0.08, 0.08), rot_y=-0.75)
    # Tiny sloped dark-tile cap over lantern arm
    b.add_box("roof", (0.14, 0.0, 3.30), (0.76, 0.46, 0.08), rot_y=0.18, uv_scale=0.8)
    b.add_lantern(0.64, 0.0, 3.08)
    b.finalize_and_export("V_lantern_post")


def build_stall(mats):
    """Compact village market stall / shaded bench tucked against courtyard walls (2.6 x 1.1 x 2.35m)."""
    b = ArchBuilder(mats)
    # Wooden counter table & lower shelf
    b.add_box("timber", (0.0, 0.0, 0.82), (2.46, 0.94, 0.10), uv_scale=0.55)
    b.add_box("timber", (0.0, 0.0, 0.32), (2.28, 0.78, 0.08), uv_scale=0.55)
    for sx in (-1.16, 1.16):
        b.add_box("timber", (sx, 0.42, 1.16), (0.11, 0.11, 2.32))
        b.add_box("timber", (sx, -0.42, 1.04), (0.11, 0.11, 2.06))
    # Sloped warm ochre-terracotta cloth awning canopy
    b.add_box("awning", (0.0, -0.04, 2.20), (2.68, 1.38, 0.08), rot_x=-0.26, uv_scale=0.55, ao_bot=0.84, ao_top=1.08)
    # Goods displayed on table: burlap sacks, pottery jars & folded cloth bolts
    b.add_box("cloth", (-0.68, 0.02, 1.04), (0.64, 0.48, 0.34), rot_z=0.12, taper_top=0.84)
    b.add_cylinder("clay", (0.12, 0.06, 1.08), 0.16, 0.13, 0.42, segs=10)
    b.add_cylinder("clay", (0.48, -0.06, 1.04), 0.14, 0.11, 0.34, segs=10)
    b.add_box("banner", (0.88, 0.02, 0.98), (0.36, 0.56, 0.22), rot_z=-0.10)
    b.finalize_and_export("V_stall")


def build_garland(mats):
    """Overhead alley timber cross-beam with 3 hanging crimson lanterns (unit 1.0m X span at z = 3.28m)."""
    b = ArchBuilder(mats)
    b.add_box("timber", (0.0, 0.0, 3.28), (1.02, 0.12, 0.12))
    for lx in (-0.28, 0.0, 0.28):
        b.add_box("timber", (lx, 0.0, 3.16), (0.03, 0.03, 0.20))
        b.add_cylinder("banner", (lx, 0.0, 2.94), 0.10, 0.10, 0.28, segs=8, ao_bot=0.96, ao_top=1.14)
        b.add_box("gold", (lx, 0.0, 3.09), (0.12, 0.12, 0.05))
        b.add_box("gold", (lx, 0.0, 2.79), (0.11, 0.11, 0.05))
    b.finalize_and_export("V_garland")


def build_wall_short(mats):
    """Short sealed plaster & curved dark-tile connector wall (3.0 x 0.7 x 2.4m, zero distortion)."""
    b = ArchBuilder(mats)
    b.add_box("stone", (0.0, 0.0, 0.30), (3.06, 0.74, 0.60), uv_scale=0.5, ao_bot=0.70, ao_top=0.98)
    b.add_box("plaster", (0.0, 0.0, 1.44), (3.04, 0.58, 1.72), uv_scale=0.36, ao_bot=0.82, ao_top=0.72)
    b.add_curved_chinese_roof(
        center=(0.0, 0.0, 0.0),
        w_eave=3.20,
        d_eave=1.28,
        z_eave=2.26,
        rise=0.50,
        sag=0.18,
        corner_lift=0.06,
        thickness=0.10,
        uv_scale=0.52,
        gabled=True,
    )
    b.finalize_and_export("V_wall_short")


def build_corner_pier(mats):
    """Dressed-stone & plaster 90-degree courtyard wall corner pier with pitched dark-tile cap (0.95 x 0.95 x 2.85m)."""
    b = ArchBuilder(mats)
    b.add_box("stone", (0.0, 0.0, 0.34), (1.02, 1.02, 0.68), uv_scale=0.55, ao_bot=0.68, ao_top=0.98)
    b.add_box("plaster", (0.0, 0.0, 1.48), (0.86, 0.86, 1.66), uv_scale=0.42, ao_bot=0.80, ao_top=0.74)
    b.add_box("stone", (0.0, 0.0, 2.38), (0.98, 0.98, 0.20), uv_scale=0.6, ao_bot=0.85, ao_top=1.04)
    b.add_curved_chinese_roof(
        center=(0.0, 0.0, 0.0),
        w_eave=1.42,
        d_eave=1.42,
        z_eave=2.44,
        rise=0.54,
        ridge_ratio=0.05,
        sag=0.22,
        corner_lift=0.14,
        thickness=0.09,
        uv_scale=0.65,
        gabled=False,
        add_ridge=False,
    )
    b.add_box("gold", (0.0, 0.0, 3.04), (0.18, 0.18, 0.18), ao_bot=0.92, ao_top=1.15)
    b.finalize_and_export("V_corner_pier")


def build_courtyard_pad(mats):
    """Flush weathered stone courtyard paving tile (unit 1.0 x 1.0 x 0.04m for instanced yard floors)."""
    b = ArchBuilder(mats)
    b.add_box("stone", (0.0, 0.0, 0.02), (1.0, 1.0, 0.04), uv_scale=0.28, ao_bot=0.88, ao_top=0.96)
    b.finalize_and_export("V_courtyard_pad")


def main():
    builders = [
        build_house_1,
        build_house_2,
        build_house_3,
        build_house_4,
        build_house_5,
        build_wall_1,
        build_wall_short,
        build_wall_gate,
        build_corner_pier,
        build_well_1,
        build_cart_1,
        build_tower_1,
        build_hall_1,
        build_pagoda_1,
        build_flagstone,
        build_courtyard_pad,
        build_clutter_1,
        build_lantern_post,
        build_stall,
        build_garland,
    ]
    for fn in builders:
        clear_scene()
        mats = create_materials()
        fn(mats)
    print("All 10 Chinese village architecture assets exported cleanly to", OUT_DIR)


if __name__ == "__main__":
    main()
