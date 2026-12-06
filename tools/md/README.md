# Garments in Marvelous Designer

Jan sews garments in Marvelous Designer (MD); Claude prepares everything around it and takes MD's garment back into
Blender to rig and export (`tools/blender/README.md`, "Garments on the base bodies"). MD has no DXF import, but it
runs Python, so each garment is a script that draws its pieces, sews and drapes them: Jan's part is run, look, fix.

Files (main checkout, gitignored): `art/source/3d/garments/md/`: the avatar `basebody-f-avatar.obj` (mm, Y up, the
straight posture, Tripo's arms ~28 degrees out; made by `tools/blender/garment-avatar.py`, which prints her
measurements) and the posed body `basebody-f-avatar.blend` for the way back. Each garment gets a folder there with
its export and its pattern picture.

## The inner robe (navy-jade sheet, step 1), `inner-robe.py`

Back, FrontL (crosses over to her right), FrontR, SleeveL, SleeveR; 10 seams; mid-thigh, plain sleeves. Picture of
the pieces and seams, numbered: `art/source/3d/garments/md/inner-robe/inner-robe-pattern.png`.

1. Open MD, File > New Project.
2. File > Import > Python Script File > `art/source/3d/garments/md/inner-robe.py`. Press **Run Script** in the editor.
   It imports the avatar, draws and sews the pieces, places them, simulates 200 frames and exports.
3. Look. If something sits wrong (a piece inside out or on the wrong side, a seam twisted), fix it in MD: drag the
   piece in 3D, or select a seam and flip it. Send Claude a screenshot of the editor's printout if a step failed.
4. Press Simulate (space) until it settles. Then set `STEPS = ('export',)` at the top and Run Script again, or File >
   Export > OBJ by hand: garment only (no avatar), Thin, unit mm, not a single object.
5. The export lands in `art/source/3d/garments/md/inner-robe/inner-robe.obj`. Tell Claude.

If the avatar doesn't import by script: File > Import > OBJ, the avatar file, unit **mm**, tick automatic
arrangement points; then run the script with `STEPS` without `'avatar'`.

**Dropped 2026-12-06** (Jan: "i think its not for us. I think we should jsut stick to blender and do rigging instead
of cloth sims ... the only thing that needs to flutter properly are the sleeves and the robes"). Garments are made
in Blender and rigged; what flutters (sleeves, robe tails and hems) gets its own bone chains as VRM spring bones,
which the game already runs (`vrm.update(dt)`). MD's script and avatars stay here in case.
