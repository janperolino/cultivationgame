# T-pose measure sheets

The base bodies (`public/fig3d/basebody-f.vrm`, `basebody-m.vrm`) in their rest T-pose, rendered front-on and
orthographic, scaled so head top to soles is 1275 px (y 154 to 1429), the same frame as `lines-reference.webp`.

- `render.py`: `blender -b --factory-startup -P render.py -- <body.glb> <out.png>` (copy the .vrm to .glb first).
- `compose.py`: the female sheet, the reference's labels and line rows as they are.
- `compose-moved.py`: the male sheet, the labels moved to new rows (`name=row` arguments).
- `bones.py`: bone heights and torso widths in sheet pixels.

On the female the reference lines sit on bones: neck = J_Bip_C_Neck, shoulder = UpperArm, bust = UpperChest,
knee = LowerLeg, ankle = Foot (each within 2 px); waist is the narrowest torso row, hips the widest, underbust
the bottom of the breasts. The male rows use the same rules (take three, Tripo's T-pose male): neck 331, shoulder 371, bust 442 (fullest
chest), underbust 462 (bottom of the pecs), waist 570, hips 734, knee 1008, ankle 1362. `male-v2-tripo-apose/` is
take two (made in an A-pose): its bulging T, and the smoothed fix that was passed over.
