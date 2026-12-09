# Rejected pilot, kept for the VFX study's redo (Jan, 2026-12-09: "it sucks"; its game code and sheet removed).
# R5.11, the VFX study's pilot (docs/mockups/r5-11-vfx-study.md, Blender's smoke and fire; Jan: "Yes, bake a
# pilot"): a small fire simulated in Blender (Mantaflow), shaded soft and warm, rendered from the side as the game's
# cards stand (they face the eye and draw height up the screen, as the figures lean), and packed into looping 8 x 8
# flipbook sheets: the flame (public/fx/fire-loop.png) and its smoke (public/fx/smoke-loop.png).
#
# Run headless (never in someone's open Blender):
#   blender -b --factory-startup --python-exit-code 1 -P tools/fx-bake-fire.py -- --out public/fx --frames C:/tmp/fx
import argparse
import os
import sys

import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--out", default="public/fx")
ap.add_argument("--frames", default="fx-frames")
ap.add_argument("--res", type=int, default=96)
ap.add_argument("--size", type=int, default=256)
ap.add_argument("--start", type=int, default=70)
args = ap.parse_args(argv)

N = 64  # frames in a sheet (8 x 8)
FADE = 16  # frames cross-faded so the loop has no seam
SIDE = 8

scene = bpy.context.scene
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)

# the domain: 1.2 x 1.2 x 2.4 m, its floor at z = 0
bpy.ops.mesh.primitive_cube_add(size=1)
domain = bpy.context.active_object
domain.name = "FireDomain"
domain.scale = (1.4, 1.4, 3.0)
domain.location = (0, 0, 1.5)
bpy.ops.object.transform_apply(scale=True)
mod = domain.modifiers.new("Fluid", "FLUID")
mod.fluid_type = "DOMAIN"
ds = mod.domain_settings
ds.domain_type = "GAS"
ds.resolution_max = args.res
ds.cache_type = "REPLAY"
ds.cache_directory = os.path.abspath(os.path.join(args.frames, "cache"))
ds.use_dissolve_smoke = True
ds.dissolve_speed = 18
ds.vorticity = 0.45
ds.burning_rate = 0.95
ds.flame_smoke = 0.4
ds.flame_vorticity = 1.3
ds.alpha = 0.0
ds.beta = 1.2

# the fuel: a disc 0.5 m across on the floor
bpy.ops.mesh.primitive_cylinder_add(radius=0.34, depth=0.05, location=(0, 0, 0.08))
flow = bpy.context.active_object
flow.name = "Fuel"
fm = flow.modifiers.new("Fluid", "FLUID")
fm.fluid_type = "FLOW"
fs = fm.flow_settings
fs.flow_type = "BOTH"
fs.flow_behavior = "INFLOW"
fs.fuel_amount = 1.15
fs.surface_distance = 1.2
flow.hide_render = True

# the shading: one material whose flame or smoke part is turned on by a value node, so both sheets come from one sim
mat = bpy.data.materials.new("FireVolume")
nt = mat.node_tree
for n in list(nt.nodes):
    nt.nodes.remove(n)
out = nt.nodes.new("ShaderNodeOutputMaterial")
info = nt.nodes.new("ShaderNodeVolumeInfo")
pv = nt.nodes.new("ShaderNodeVolumePrincipled")
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.interpolation = "EASE"
els = ramp.color_ramp.elements
els[0].position = 0.0
els[0].color = (0.0, 0.0, 0.0, 1)
els[1].position = 1.0
els[1].color = (1.0, 0.96, 0.82, 1)
els[1].color = (1.0, 0.88, 0.55, 1)
for pos, col in ((0.1, (0.4, 0.05, 0.02, 1)), (0.28, (0.85, 0.2, 0.04, 1)), (0.5, (1.0, 0.45, 0.08, 1)), (0.75, (1.0, 0.7, 0.22, 1))):
    e = els.new(pos)
    e.color = col
fire_on = nt.nodes.new("ShaderNodeValue")
fire_on.name = "FireOn"
smoke_on = nt.nodes.new("ShaderNodeValue")
smoke_on.name = "SmokeOn"


def math(op, a, b):
    m = nt.nodes.new("ShaderNodeMath")
    m.operation = op
    for i, v in enumerate((a, b)):
        if isinstance(v, (int, float)):
            m.inputs[i].default_value = v
        else:
            nt.links.new(v, m.inputs[i])
    return m.outputs[0]


# (the flame curved before the ramp: most of the body orange and red, only the hottest heart pale)
nt.links.new(math("POWER", info.outputs["Flame"], 2.2), ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], pv.inputs["Emission Color"])
nt.links.new(math("MULTIPLY", math("MULTIPLY", info.outputs["Flame"], 4.5), fire_on.outputs[0]), pv.inputs["Emission Strength"])
# density: a little of the flame (so the fire has a body and an alpha), and the smoke when the smoke is on
flame_body = math("MULTIPLY", math("MULTIPLY", info.outputs["Flame"], 10.0), fire_on.outputs[0])
# (smoke kept out of the flame: thinned where the flame is)
no_flame = math("MAXIMUM", math("SUBTRACT", 1.0, math("MULTIPLY", info.outputs["Flame"], 4.0)), 0.0)
smoke_body = math("MULTIPLY", math("MULTIPLY", math("MULTIPLY", info.outputs["Density"], 3.0), no_flame), smoke_on.outputs[0])
nt.links.new(math("ADD", flame_body, smoke_body), pv.inputs["Density"])
pv.inputs["Color"].default_value = (0.82, 0.78, 0.74, 1)
pv.inputs["Absorption Color"].default_value = (0.3, 0.27, 0.25, 1)
nt.links.new(pv.outputs["Volume"], out.inputs["Volume"])
domain.data.materials.append(mat)

# the camera: orthographic, from the side and a little above, framing the fire's lower 2 m
cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 1.9
cam = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam)
import math as m

tilt = m.radians(15)
cam.location = (0, -10 * m.cos(tilt), 0.88 + 10 * m.sin(tilt))
cam.rotation_euler = (m.radians(90) - tilt, 0, 0)
scene.camera = cam
# a soft key light for the smoke
sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
sun.data.energy = 3.0
sun.rotation_euler = (m.radians(50), m.radians(20), m.radians(30))
scene.collection.objects.link(sun)
world = bpy.data.worlds.new("World")
scene.world = world
world.color = (0.35, 0.36, 0.4)

r = scene.render
try:
    r.engine = "BLENDER_EEVEE"
except TypeError as e:
    print("engine:", e)
r.resolution_x = args.size
r.resolution_y = args.size
r.film_transparent = True
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
ev = scene.eevee
for k, v in (("volumetric_tile_size", "2"), ("volumetric_samples", 96), ("volumetric_end", 40.0), ("taa_render_samples", 16)):
    try:
        setattr(ev, k, v)
    except Exception as e:  # noqa: BLE001
        print("eevee", k, e)

os.makedirs(args.frames, exist_ok=True)
first = args.start
last = first + N + FADE - 1
scene.frame_start = 1
scene.frame_end = last


def render_pass(tag, fire, smoke):
    fire_on.outputs[0].default_value = fire
    smoke_on.outputs[0].default_value = smoke
    paths = []
    for f in range(first, last + 1):
        scene.frame_set(f)
        p = os.path.abspath(os.path.join(args.frames, f"{tag}_{f:04d}.png"))
        r.filepath = p
        bpy.ops.render.render(write_still=True)
        paths.append(p)
    return paths


def load(p):
    img = bpy.data.images.load(p)
    a = np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4)
    bpy.data.images.remove(img)
    return a


def sheet(paths, name):
    frames = [load(p) for p in paths]
    S = args.size
    big = np.zeros((S * SIDE, S * SIDE, 4), dtype=np.float32)
    for k in range(N):
        a = frames[k]
        if k < FADE:
            w = (k + 0.5) / FADE
            a = a * w + frames[N + k] * (1 - w)
        col, row = k % SIDE, k // SIDE
        # (row 0 at the top of the sheet; Blender's pixels run bottom-up)
        y0 = (SIDE - 1 - row) * S
        big[y0 : y0 + S, col * S : (col + 1) * S] = a
    img = bpy.data.images.new(name, S * SIDE, S * SIDE, alpha=True)
    img.pixels = big.ravel()
    os.makedirs(args.out, exist_ok=True)
    img.filepath_raw = os.path.abspath(os.path.join(args.out, name + ".png"))
    img.file_format = "PNG"
    img.save()
    return img.filepath_raw


# (the sim must run from frame 1: replay mode simulates as the frames advance)
for f in range(1, first):
    scene.frame_set(f)
fire_paths = render_pass("fire", 1.0, 0.0)
print("@@JSON@@", {"fire_sheet": sheet(fire_paths, "fire-loop")})
# a second pass needs the sim again from the start
for f in range(1, first):
    scene.frame_set(f)
smoke_paths = render_pass("smoke", 0.0, 1.0)
print("@@JSON@@", {"smoke_sheet": sheet(smoke_paths, "smoke-loop")})
