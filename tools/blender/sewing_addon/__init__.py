# Sewing: garments made the way Marvelous Designer makes them, in Blender's own cloth. Flat panels on a pattern
# board, their edges paired as seams, each panel given a place round the avatar, then joined and draped as cloth
# that the seams pull shut. Built on tools/blender/sew.py. Install and use: tools/blender/README.md.
bl_info = {
    'name': 'Sewing (cultivation game)',
    'author': 'Jan, with Claude',
    'version': (0, 1, 0),
    'blender': (4, 2, 0),
    'location': 'View3D > Sidebar (N) > Sewing',
    'description': 'Pattern panels sewn together and draped on the avatar as cloth',
    'category': 'Object',
}

import bpy, bmesh
from bpy.props import (BoolProperty, CollectionProperty, EnumProperty, FloatProperty, IntProperty, PointerProperty,
                       StringProperty)
from . import core, draw

# ---- data ----

PLACES = [
    ('NONE', 'On the board', 'Not draped: stays on the board'),
    ('FRONT', 'Front', 'Its middle at the front of the body'),
    ('BACK', 'Back', 'Its middle at the back'),
    ('LEFT', 'Left side', "The figure's left side (-x)"),
    ('RIGHT', 'Right side', "The figure's right side (+x)"),
    ('SLEEVE_L', 'Left sleeve', "Round the figure's left arm: shoulder at the panel's right end"),
    ('SLEEVE_R', 'Right sleeve', "Round the figure's right arm: shoulder at the panel's left end"),
]
TOPS = [
    ('NECK', 'Neck', ''), ('SHOULDERS', 'Shoulders', ''), ('CHEST', 'Chest', ''), ('WAIST', 'Waist', ''),
    ('HIPS', 'Hips', ''),
]
_preset_items = []


def preset_items(self, context):
    _preset_items.clear()
    try:
        _preset_items.extend((k, k.title(), f'mass, tension, bending {v}') for k, v in core.sew().CLOTH.items())
    except Exception:
        _preset_items.extend((k, k.title(), '') for k in ('silk', 'robe', 'stiff'))
    return _preset_items


class SewingSeam(bpy.types.PropertyGroup):
    panel_a: PointerProperty(type=bpy.types.Object)
    panel_b: PointerProperty(type=bpy.types.Object)
    path_a: StringProperty()
    path_b: StringProperty()
    flip: BoolProperty(name='Flip', description='Sew the second run the other way round')


class SewingPanel(bpy.types.PropertyGroup):
    is_panel: BoolProperty()
    place: EnumProperty(name='Place', items=PLACES, default='NONE')
    top_at: EnumProperty(name='Top at', items=TOPS, default='WAIST',
                         description="Where the panel's top edge sits on the body (from the base's bones)")
    top_offset: FloatProperty(name='Raise', default=0.0, unit='LENGTH', step=1,
                              description='Moves the top up (or down) from there')
    gap: FloatProperty(name='Gap', default=0.02, min=0.0, unit='LENGTH', step=0.5,
                       description='How far out from the skin it starts')
    shift: FloatProperty(name='Shift', default=0.0, unit='LENGTH', step=1,
                         description='Slides it round the body (or the arm)')
    radius: FloatProperty(name='Radius', default=0.0, min=0.0, unit='LENGTH', step=1,
                          description='Wrap round a circle this wide instead of the body (0: the body)')


class SewingScene(bpy.types.PropertyGroup):
    seams: CollectionProperty(type=SewingSeam)
    seam_index: IntProperty()
    show_seams: BoolProperty(name='Show seams', default=True)
    width: FloatProperty(name='Width', default=0.6, min=0.01, unit='LENGTH', description='Width (bottom width)')
    height: FloatProperty(name='Height', default=0.5, min=0.01, unit='LENGTH')
    top_width: FloatProperty(name='Top width', default=0.4, min=0.01, unit='LENGTH')
    t_span: FloatProperty(name='Span', default=1.4, min=0.01, unit='LENGTH', description="The T's arms, end to end")
    t_depth: FloatProperty(name='Arm depth', default=0.3, min=0.01, unit='LENGTH', description="The T's arms, top to bottom")
    res: FloatProperty(name='Resolution', default=0.02, min=0.004, max=0.2, unit='LENGTH', step=0.1,
                       description='Distance between the cloth\'s points (smaller: finer folds, slower)')
    arm_degrees: FloatProperty(name='Arms down', default=42, min=0, max=80, description='A-pose: arms let down from the T-pose')
    body_xmax: FloatProperty(name='Body width', default=0.2, min=0.05, unit='LENGTH',
                             description='Skin further out than this (the arms) is not body when wrapping panels')
    garment_name: StringProperty(name='Garment', default='Garment')
    preset: EnumProperty(name='Cloth', items=preset_items)
    frames: IntProperty(name='Frames', default=60, min=2, max=1000)
    quality: IntProperty(name='Quality', default=6, min=1, max=40)
    sewing_force: FloatProperty(name='Sewing force', default=8, min=0, description='Max pull of a seam (0: no limit)')
    self_collide: BoolProperty(name='Self collision', default=False)
    collide_garments: BoolProperty(name='Over frozen garments', default=True,
                                   description='Falls over the garments already frozen (layers)')


class SewingPrefs(bpy.types.AddonPreferences):
    bl_idname = __package__
    sew_path: StringProperty(name='sew.py', subtype='FILE_PATH',
                             description="tools/blender/sew.py in the repo (empty: beside this add-on's folder)")

    def draw(self, context):
        self.layout.prop(self, 'sew_path')
        try:
            self.layout.label(text=f'Using {core.sew_path()}')
        except Exception as e:
            self.layout.label(text=str(e))


# ---- operators ----

def _fail(op, e):
    op.report({'ERROR'}, str(e))
    return {'CANCELLED'}


def _object_mode(context):
    if context.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')


class SEWING_OT_add_panel(bpy.types.Operator):
    bl_idname = 'sewing.add_panel'
    bl_label = 'Add panel'
    bl_description = 'Adds a flat panel to the pattern board (edit its outline with Blender\'s own tools)'
    bl_options = {'REGISTER', 'UNDO'}
    shape: EnumProperty(items=[('RECT', 'Rectangle', ''), ('TRAPEZOID', 'Trapezoid', ''), ('T', 'T-shape', '')])

    def execute(self, context):
        _object_mode(context)
        name = {'RECT': 'Panel', 'TRAPEZOID': 'Panel', 'T': 'Sleeves'}[self.shape]
        o = core.add_panel(name, core.shape_outline(self.shape, context.scene.sewing))
        for x in context.selected_objects:
            x.select_set(False)
        o.select_set(True)
        context.view_layer.objects.active = o
        return {'FINISHED'}


class SEWING_OT_remesh(bpy.types.Operator):
    bl_idname = 'sewing.remesh'
    bl_label = 'Remesh'
    bl_description = 'Fills the selected panels with cloth at the resolution now (they are filled anyway when draped)'
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        _object_mode(context)
        try:
            for o in context.selected_objects:
                if o.type == 'MESH' and o.sewing.is_panel:
                    core.remesh(o, context.scene.sewing.res)
        except Exception as e:
            return _fail(self, e)
        return {'FINISHED'}


class SEWING_OT_sew(bpy.types.Operator):
    bl_idname = 'sewing.sew'
    bl_label = 'Sew'
    bl_description = ('Sews two selected runs of outline edges together (on two panels, edited together, or on '
                      'one): starts meet starts, top first')
    bl_options = {'REGISTER', 'UNDO'}

    @classmethod
    def poll(cls, context):
        return context.mode == 'EDIT_MESH'

    def execute(self, context):
        runs = []
        try:
            for o in context.objects_in_mode:
                bm = bmesh.from_edit_mesh(o.data)
                bm.verts.index_update()
                runs += [(o, r) for r in core.edge_runs(bm)]
        except Exception as e:
            return _fail(self, e)
        if len(runs) != 2:
            self.report({'ERROR'}, f'select two runs of outline edges (found {len(runs)})')
            return {'CANCELLED'}
        (a, ra), (b, rb) = runs
        core.add_seam(context.scene, a, ra, b, rb)
        self.report({'INFO'}, f'seam {len(context.scene.sewing.seams)}: {a.name} to {b.name}')
        return {'FINISHED'}


class SEWING_OT_seam_remove(bpy.types.Operator):
    bl_idname = 'sewing.seam_remove'
    bl_label = 'Delete seam'
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        st = context.scene.sewing
        if 0 <= st.seam_index < len(st.seams):
            st.seams.remove(st.seam_index)
            st.seam_index = min(st.seam_index, len(st.seams) - 1)
        return {'FINISHED'}


class SEWING_OT_pin(bpy.types.Operator):
    bl_idname = 'sewing.pin'
    bl_label = 'Pin'
    bl_description = 'Holds the selected points where they are placed (the `pin` group); an edge between two ' \
                     'held points is held all along'
    bl_options = {'REGISTER', 'UNDO'}
    unpin: BoolProperty()

    @classmethod
    def poll(cls, context):
        return context.mode == 'EDIT_MESH'

    def execute(self, context):
        for o in context.objects_in_mode:
            g = o.vertex_groups.get(core.PIN) or o.vertex_groups.new(name=core.PIN)
            bm = bmesh.from_edit_mesh(o.data)
            dl = bm.verts.layers.deform.verify()
            for v in bm.verts:
                if v.select:
                    if self.unpin:
                        v[dl].pop(g.index, None)
                    else:
                        v[dl][g.index] = 1.0
            bmesh.update_edit_mesh(o.data)
        return {'FINISHED'}


class SEWING_OT_pose_arms(bpy.types.Operator):
    bl_idname = 'sewing.pose_arms'
    bl_label = 'Pose arms'
    bl_description = "Lets the base's arms down into the A-pose garments are draped in"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        try:
            core.avatar()
            core.sew().pose_arms(context.scene.sewing.arm_degrees)
        except Exception as e:
            return _fail(self, e)
        return {'FINISHED'}


class SEWING_OT_drape(bpy.types.Operator):
    bl_idname = 'sewing.drape'
    bl_label = 'Drape'
    bl_description = 'Joins the arranged panels round the avatar, sews them and lets them fall as cloth'
    bl_options = {'REGISTER', 'UNDO'}
    simulate: BoolProperty(default=True)

    def execute(self, context):
        _object_mode(context)
        st = context.scene.sewing
        try:
            context.scene.frame_set(1)
            o, n, missing = core.build_garment(context)
            core.setup_cloth(context, o)
            for x in context.selected_objects:
                x.select_set(False)
            o.select_set(True)
            context.view_layer.objects.active = o
            if self.simulate:
                t = core.simulate(context, o, st.frames)
                msg = f'{o.name}: {n} sewing edges, fell {st.frames} frames in {t:.1f} s'
            else:
                msg = f'{o.name}: placed, {n} sewing edges (play the timeline, or Drape)'
        except Exception as e:
            return _fail(self, e)
        if missing:
            self.report({'WARNING'}, msg + f'; seams {missing} found no edge: sew them again')
        else:
            self.report({'INFO'}, msg)
        return {'FINISHED'}


class SEWING_OT_freeze(bpy.types.Operator):
    bl_idname = 'sewing.freeze'
    bl_label = 'Freeze'
    bl_description = 'Keeps the active garment as it hangs at this frame (the next layer falls over it)'
    bl_options = {'REGISTER', 'UNDO'}

    @classmethod
    def poll(cls, context):
        o = context.active_object
        return o and any(m.type == 'CLOTH' for m in o.modifiers)

    def execute(self, context):
        _object_mode(context)
        core.freeze(context, context.active_object)
        return {'FINISHED'}


class SEWING_OT_export(bpy.types.Operator):
    bl_idname = 'sewing.export'
    bl_label = 'Export piece'
    bl_description = "Rigs the frozen garment and exports it as a wardrobe piece (sew.py's export_piece)"

    @classmethod
    def poll(cls, context):
        return context.active_object and context.active_object.type == 'MESH'

    def execute(self, context):
        try:
            done = core.export(context.active_object)
        except Exception as e:
            return _fail(self, e)
        if not done:
            self.report({'WARNING'}, 'export_piece is not in sew.py yet')
            return {'CANCELLED'}
        return {'FINISHED'}


# ---- the sidebar ----

class SEWING_UL_seams(bpy.types.UIList):
    def draw_item(self, context, layout, data, item, icon, active_data, active_propname, index):
        a = item.panel_a.name if item.panel_a else '?'
        b = item.panel_b.name if item.panel_b else '?'
        row = layout.row(align=True)
        row.label(text=f'{index + 1}   {a}  -  {b}')
        row.prop(item, 'flip', text='', icon='ARROW_LEFTRIGHT')


class Base:
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = 'Sewing'


class SEWING_PT_main(Base, bpy.types.Panel):
    bl_label = 'Sewing'

    def draw(self, context):
        st = context.scene.sewing
        col = self.layout.column()
        ok = bpy.data.objects.get('Base') and bpy.data.objects.get('Skin')
        col.label(text='Avatar: Base and Skin' if ok else "Avatar: needs 'Base' and 'Skin'",
                  icon='CHECKMARK' if ok else 'ERROR')
        row = col.row(align=True)
        row.prop(st, 'arm_degrees')
        row.operator('sewing.pose_arms')


class SEWING_PT_board(Base, bpy.types.Panel):
    bl_label = 'Pattern board'
    bl_parent_id = 'SEWING_PT_main'

    def draw(self, context):
        st = context.scene.sewing
        col = self.layout.column(align=True)
        col.prop(st, 'width')
        col.prop(st, 'height')
        col.prop(st, 'top_width')
        row = col.row(align=True)
        row.prop(st, 't_span')
        row.prop(st, 't_depth')
        row = self.layout.row(align=True)
        row.operator('sewing.add_panel', text='Rectangle').shape = 'RECT'
        row.operator('sewing.add_panel', text='Trapezoid').shape = 'TRAPEZOID'
        row.operator('sewing.add_panel', text='T').shape = 'T'
        row = self.layout.row(align=True)
        row.prop(st, 'res')
        row.operator('sewing.remesh')


class SEWING_PT_arrange(Base, bpy.types.Panel):
    bl_label = 'Arrange'
    bl_parent_id = 'SEWING_PT_main'

    def draw(self, context):
        o = context.active_object
        col = self.layout.column()
        if not o or not o.sewing.is_panel:
            col.label(text='Select a panel')
            return
        p = o.sewing
        col.label(text=o.name, icon='MESH_PLANE')
        col.prop(p, 'place')
        if p.place == 'NONE':
            return
        if not p.place.startswith('SLEEVE'):
            row = col.row(align=True)
            row.prop(p, 'top_at')
            row.prop(p, 'top_offset')
        col.prop(p, 'gap')
        col.prop(p, 'shift')
        col.prop(p, 'radius')


class SEWING_PT_seams(Base, bpy.types.Panel):
    bl_label = 'Seams and pins'
    bl_parent_id = 'SEWING_PT_main'

    def draw(self, context):
        st = context.scene.sewing
        col = self.layout.column()
        col.label(text='Edit the panels together; select two edge runs')
        col.operator('sewing.sew', icon='LINKED')
        row = col.row()
        row.template_list('SEWING_UL_seams', '', st, 'seams', st, 'seam_index', rows=3)
        side = row.column(align=True)
        side.operator('sewing.seam_remove', text='', icon='X')
        col.prop(st, 'show_seams')
        row = col.row(align=True)
        row.operator('sewing.pin', text='Pin', icon='PINNED').unpin = False
        row.operator('sewing.pin', text='Unpin', icon='UNPINNED').unpin = True


class SEWING_PT_drape(Base, bpy.types.Panel):
    bl_label = 'Drape'
    bl_parent_id = 'SEWING_PT_main'

    def draw(self, context):
        st = context.scene.sewing
        col = self.layout.column()
        col.prop(st, 'garment_name')
        col.prop(st, 'preset')
        row = col.row(align=True)
        row.prop(st, 'frames')
        row.prop(st, 'quality')
        col.prop(st, 'sewing_force')
        row = col.row(align=True)
        row.prop(st, 'self_collide')
        row.prop(st, 'collide_garments')
        col.prop(st, 'body_xmax')
        row = col.row(align=True)
        row.operator('sewing.drape', text='Place').simulate = False
        row.operator('sewing.drape', text='Drape', icon='MOD_CLOTH').simulate = True
        row = col.row(align=True)
        row.operator('sewing.freeze', icon='FREEZE')
        row.operator('sewing.export', icon='EXPORT')


classes = (SewingSeam, SewingPanel, SewingScene, SewingPrefs, SEWING_OT_add_panel, SEWING_OT_remesh, SEWING_OT_sew,
           SEWING_OT_seam_remove, SEWING_OT_pin, SEWING_OT_pose_arms, SEWING_OT_drape, SEWING_OT_freeze,
           SEWING_OT_export, SEWING_UL_seams, SEWING_PT_main, SEWING_PT_board, SEWING_PT_arrange, SEWING_PT_seams,
           SEWING_PT_drape)


def register():
    for c in classes:
        bpy.utils.register_class(c)
    bpy.types.Scene.sewing = PointerProperty(type=SewingScene)
    bpy.types.Object.sewing = PointerProperty(type=SewingPanel)
    draw.register()


def unregister():
    draw.unregister()
    del bpy.types.Object.sewing
    del bpy.types.Scene.sewing
    for c in reversed(classes):
        bpy.utils.unregister_class(c)
