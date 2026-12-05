# The seams drawn on the pattern board: each seam's two runs in its own colour, a thin line joining them, and its
# number at both runs (so "3" on the front panel is sewn to "3" on the back).
import bpy, blf, bmesh, gpu
from bpy_extras.view3d_utils import location_3d_to_region_2d
from gpu_extras.batch import batch_for_shader
from mathutils import Vector
from . import core

COLOURS = [(1.0, 0.35, 0.3), (0.3, 0.75, 1.0), (0.45, 0.95, 0.4), (1.0, 0.8, 0.25), (0.85, 0.45, 1.0),
           (1.0, 0.55, 0.8), (0.3, 1.0, 0.85), (1.0, 0.6, 0.2)]
_handles = []


def colour(n):
    return COLOURS[n % len(COLOURS)]


def run_points(seam, side):
    o = getattr(seam, 'panel_' + side)
    if not o or o.type != 'MESH':
        return []
    if o.mode == 'EDIT':
        bm = bmesh.from_edit_mesh(o.data)
        bm.verts.ensure_lookup_table()
        verts = bm.verts
    else:
        verts = o.data.vertices
    path = core.path_of(seam, side)
    if any(i >= len(verts) for i in path):
        return []
    return [o.matrix_world @ verts[i].co for i in path]


def _mid(pts):
    return pts[len(pts) // 2] if len(pts) % 2 else (pts[len(pts) // 2 - 1] + pts[len(pts) // 2]) / 2


def draw_lines():
    sc = bpy.context.scene
    if not hasattr(sc, 'sewing') or not sc.sewing.show_seams:
        return
    shader = gpu.shader.from_builtin('POLYLINE_UNIFORM_COLOR')
    region = bpy.context.region
    shader.uniform_float('viewportSize', (region.width, region.height))
    gpu.state.blend_set('ALPHA')
    for n, seam in enumerate(sc.sewing.seams):
        a, b = run_points(seam, 'a'), run_points(seam, 'b')
        c = colour(n)
        selected = n == sc.sewing.seam_index
        for pts in (a, b):
            if len(pts) > 1:
                shader.uniform_float('lineWidth', 6 if selected else 4)
                shader.uniform_float('color', (*c, 1))
                batch_for_shader(shader, 'LINE_STRIP', {'pos': pts}).draw(shader)
        if a and b:
            shader.uniform_float('lineWidth', 1.5)
            shader.uniform_float('color', (*c, 0.5))
            ends_b = (b[0], b[-1]) if not seam.flip else (b[-1], b[0])
            batch_for_shader(shader, 'LINES', {'pos': [a[0], ends_b[0], a[-1], ends_b[1]]}).draw(shader)
    gpu.state.blend_set('NONE')


def draw_labels():
    sc = bpy.context.scene
    if not hasattr(sc, 'sewing') or not sc.sewing.show_seams:
        return
    region, rv3d = bpy.context.region, bpy.context.region_data
    font = 0
    blf.size(font, 18)
    for n, seam in enumerate(sc.sewing.seams):
        for side in 'ab':
            pts = run_points(seam, side)
            if not pts:
                continue
            p = location_3d_to_region_2d(region, rv3d, _mid(pts))
            if p:
                blf.color(font, *colour(n), 1)
                blf.position(font, p.x + 6, p.y + 6, 0)
                blf.draw(font, str(n + 1))


def register():
    if bpy.app.background:
        return
    _handles.append(bpy.types.SpaceView3D.draw_handler_add(draw_lines, (), 'WINDOW', 'POST_VIEW'))
    _handles.append(bpy.types.SpaceView3D.draw_handler_add(draw_labels, (), 'WINDOW', 'POST_PIXEL'))


def unregister():
    while _handles:
        bpy.types.SpaceView3D.draw_handler_remove(_handles.pop(), 'WINDOW')
