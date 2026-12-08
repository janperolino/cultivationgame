# Archived garments (2026-12-07)

Jan set these aside on 2026-12-07 ("might come back to them when I'm more skilled"): the **white dress** (the first
Tripo garment, fitted by `garment-fit.py` and rigged by `garment-rig.py`), the **bell-sleeve dress** (scripted, with
its own rig and spring check) and **Robe 1** (Jan's Marvelous Designer dress). Their sections from
`tools/blender/README.md` are below as they were, with paths moved to where things are now:

- Scripts: here, `tools/blender/archive/`. The Marvelous Designer tools Robe 1 was made with
  (`garment-md-import.py`, `garment-md-rig.py`) stay in `tools/blender/`, since `tools/md/` still uses that route.
- Art (gitignored, main checkout): `art/source/3d/garments/archive/<bell-dress|robe1|white-dress>/`, Robe 1's MD
  export (`robe1-try.obj`) moved in with it.
- VRMs: `art/source/3d/garments/archive/<name>/vrm/`, out of `public/fig3d/` so the game no longer serves them.

To bring one back: copy its VRMs into `public/fig3d/`, add it to `PIECES` in `src/ui/realtime/fig3d/wardrobe.ts`
(the bell dress was `{ id: 'bell-dress', file: 'bell-dress.vrm', slot: 'over', mats: ['BellDress_'], bodies: ['female'] }`,
also in `GOWNS` in `look.ts`), and rebuild it on today's body: all three were fitted to basebody-f as it was on
2026-12-06.

## Garments on the base bodies: the white dress (2026-12-05)

Garments are separate meshes on the body's own skeleton, rigged here by script; no generator's auto-rig. The first
is Jan's: a white dress with flared sleeves and a grey sash, made in Tripo from four ghost-mannequin views (no body
inside), in `art/source/3d/garments/archive/white-dress/` (gitignored, with the views as `view-1..4.png`). Tripo split it
into seven parts, each a closed shell about 1 cm thick (an outer and an inner face): skirt, two sleeves, bodice, two
sash layers and a neckline strip. Its mannequin was slimmer than basebody-f (hips, seat, bust).

```
blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/archive/garment-fit.py -- "art/source/3d/garments/archive/white-dress/white dress 3d model.glb" art/source/3d/garments/archive/white-dress/white-dress-fit.blend Skirt,SleeveR,SleeveL,Bodice,SashA,SashB,Trim
blender -b art/source/3d/garments/archive/white-dress/white-dress-fit.blend -P tools/blender/archive/garment-rig.py -- art/source/3d/garments/archive/white-dress/white-dress.blend WhiteDress "Sash=0.30,0.31,0.36"
blender -b art/source/3d/garments/archive/white-dress/white-dress.blend -P tools/blender/base-clip.py -- public/fig3d/clips.glb Walk_Loop art/source/3d/garments/archive/white-dress/white-dress-walk.blend straight
blender -b art/source/3d/garments/archive/white-dress/white-dress.blend -P tools/blender/garment-export.py -- art/source/3d/garments/archive/white-dress/white-dress-export.glb
python tools/fig3d-vrm.py art/source/3d/garments/archive/white-dress/white-dress-export.glb public/fig3d/white-dress.vrm white-dress
```

- **Fit** (`garment-fit.py`): the body posed into the garment (the `straight` posture, each arm aimed down its
  sleeve), the garment scaled to the body's shoulders, then pushed off the skin by cylinders about the spine and the
  arms (each height and angle: skin's outermost against cloth's innermost, grown and smoothed, so the cloth bridges
  the cleavage and the seat and keeps its folds), then the last millimetres along a smoothed body's normals. Tried
  and dropped: pushing along the nearest skin's normal (pulls cloth into the clefts), along the cloth's normals
  (Tripo's shells face both ways), a cloth sim with the body growing from a slim shape key (pulled the parts apart).
- **Rig** (`garment-rig.py`): the body's weights from the nearest skin, the trunk's for the trunk's parts and the
  arm's for each sleeve; the flare of a sleeve hangs from the upper arm (85 %), so it keeps hanging when the walk
  raises the forearm (on the forearm it swung up flat and crushed); a skirt blends from the hips into both thighs,
  each vertex leaning to its nearer leg, a little calf below the knee. Brought back to the T-pose rest by the
  inverse of each vertex's blend, as base-import.py made the body's rest.
- **Export** (`garment-export.py` + `fig3d-vrm.py`): the skeleton and the garment, no body, as a VRM 0 whose mesh
  keeps its name and whose materials are `<Name>_<Part>_CLOTH` (MToon from the donor's cloth), for R5.8's wardrobe
  to pick by fragments and bind to the wearer's bones of the same names. 826 KB.
- **Checked**: `Stand` (straight) clean. `Walk_Loop`: sleeves and bodice clean; the skirt can't both stay whole and
  cover the legs with weights alone at this walk's stride: leaning each panel hard to its leg keeps the front
  covered but the back leg comes through at the heel kick; leaning softly lets the front thigh through. The shipped
  answer (VRoid's) is skirt bone chains with spring bones and colliders on the legs; the game runs `vrm.update(dt)`.

## The bell-sleeve dress draft (2026-12-06)

From Jan's blueprint (four views: gathered floor-length skirt, dark corset band, square-necked bodice, open over-layer
with a stand collar and keyhole trim, bell sleeves hanging to the knee). `garment-draft-bell-dress.py` builds it on
basebody-f at rest (T-pose, as VRoid models garments) from her own shape, as rings of quads in separate meshes
(Overlay with collar and trim, Bodice, Corset, Skirt, SleeveL/R), for Jan to tidy by hand; then rigging with
spring-bone chains for the bells and skirt. Draft and pictures (T-pose, and arms down on quick carried weights):
`art/source/3d/garments/archive/bell-dress/`.

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/archive/garment-draft-bell-dress.py -- \
      art/source/3d/garments/archive/bell-dress/bell-dress-draft.blend art/source/3d/garments/archive/bell-dress

Measures are named at the top of the script (neckline, corset, keyhole widths, hem, folds, bell length).

Iterated against the blueprint (2026-12-06): the script now also writes `checks/` (body painted red, seven views per
pose, collar and shoulder close-ups) and prints `EXPOSED <pose>`: body vertices that should be covered whose
outward normal meets no cloth. What it took: the skirt falls in a straight line from a gather under the corset (the
outer hull of its profile, so it doesn't hug the hips); the corset is shorter (1.09-1.195); the overlay's margin is
offset along the surface where the body narrows going up, so it rides over the shoulder tops instead of skimming
them; the overlay's cross-sections take the arm roots (the armhole wall); the sleeve head takes the clavicle's
skin, tucks under the overlay, and past the head the overlay goes under the sleeve (shingled seam); the collar
tapers into the trim over its last 7 cm; the keyhole edge is tested at each point's own height. The arms-down
pictures ride on quick preview weights (overlay from the skin incl. arm roots near the shoulders, trunk-only below
1.20 and further than 15 cm from the shoulder joint); the real rig gets its own.
Left: four body vertices count as exposed, all under the skirt (crotch, back of the ankles), seen only from below;
the corset's top flares with her ribcage, a little more than the blueprint's.

Fitted to the blueprint by overlay (2026-12-06, after Jan: "overlay your current silhouette over the reference"):
`garment-overlay.py` lays the draft's flat silhouette over each blueprint view (red ours only, blue blueprint only)
and prints IoU. From 0.46-0.48 to front 0.96, side 0.90, back 0.96: the preview's arms hang like the mannequin's
(ARMS_OUT, ~18 degrees, not Tripo's 28), the skirt flares late (FLARE_P) to a smaller hem, the bell opens from
above the elbow (T_FLARE, BELL_P) to a nearly level rim (BELL_EVEN). What the side view still shows is her body:
deeper bust and hips than the mannequin.

Inside the outline too (2026-12-06, Jan: "things within the outline can run away"): the draft also renders
`checks/draft-parts-<view>.png` (cloth white, trim red, corset blue, on green), and `garment-overlay.py` now writes
`overlay-parts.png` (our part edges drawn on the blueprint; magenta dark on ours only, green dark on the blueprint
only), `overlay-blend.png` (ours half see-through over the blueprint) and prints a dark-parts IoU, the dark bands
straight down the middle and the widths every 5% of the height, in cm. Only small holes in the blueprint's mask are
filled now: filling all of them had counted the backdrop between sleeve and body as dress, which flattered the
outline scores (they are front 0.92, side 0.90, back 0.90 with that fixed).
Fixed from those checks: the corset lowered to 1.05-1.168 (28-40 cm below the collar top, as the blueprint) and made
a straight band; the neckline bar lowered to 16 cm (NECKLINE 1.285); the collar white with trim only along its top.
Dark-parts IoU front 0.35 to 0.48, back 0.41 to 0.51. Not fixed: the blueprint shows backdrop between each sleeve and
the body from armpit to hip; ours hangs against her side. A smaller rim on the bell's long side changed nothing, and
the upper arm angled out further (27 degrees) dropped the front outline to 0.74, so both were reverted.

Base-body silhouettes for blueprints (2026-12-06): the bell dress's blueprint was drawn on a slimmer mannequin
(narrower hips, broader shoulders), so part of its fit was impossible on her; Jan regenerates blueprints on her
figure. `base-silhouettes.py` renders the underlays (flat, flat with labelled landmark lines, and shaded like a
dress form with the lines), arms posed like the mannequin, front,
side and back at 1024x1536 on grey, and writes landmarks.json: her neck, shoulder, bust, underbust, waist, hips,
knee and ankle heights, with widths and depths, measured where the trunk's edges cross each height.
  blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/base-silhouettes.py -- art/source/3d/garments/silhouettes-f
The male's (2026-12-06, for Jan's men's blueprints), his pictures labelled chest for bust and without underbust (his
landmarks.json keeps the same keys): shoulders 1.44 m, chest 1.37, waist 1.20, hips 0.94.
  blender -b art/source/3d/base/male/basebody-m.blend -P tools/blender/base-silhouettes.py -- art/source/3d/garments/silhouettes-m
The lessons from the dress are in the project skill `.claude/skills/garment-modelling/SKILL.md`.

Blueprint check (2026-12-06): `blueprint-body-check.py` lays her silhouette over a new blueprint before any cloth
(red = body outside the dress). The black-and-gold robe passed: only head, neck and upper chest above its
off-shoulder neckline show.

## The bell-sleeve dress refit (2026-12-06, blueprint v2, rigged and exported)

Jan's bell dress refitted to the new basebody-f (Tripo, T-pose, saved 2026-12-06 14:30) and a new blueprint the image
model drew on her own underlays, so it shares their camera (ortho 1.95 m, 1024x1536, centred at z 0.84, arms 18/16/14
degrees out). Before/after: `art/source/3d/garments/archive/bell-dress/before-after.png`; the old draft's pictures are in
`v1-old-blueprint/`.

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/archive/garment-draft-bell-dress.py -- \
      art/source/3d/garments/archive/bell-dress/bell-dress-draft.blend art/source/3d/garments/archive/bell-dress
    python -I tools/blender/garment-overlay.py art/source/3d/garments/archive/bell-dress
    blender -b art/source/3d/garments/archive/bell-dress/bell-dress-draft.blend -P tools/blender/archive/garment-rig-bell-dress.py -- \
      art/source/3d/garments/archive/bell-dress/bell-dress.blend BellDress
    blender -b art/source/3d/garments/archive/bell-dress/bell-dress.blend -P tools/blender/base-clip.py -- public/fig3d/clips.glb \
      Walk_Loop art/source/3d/garments/archive/bell-dress/bell-dress-walk.blend straight
    blender -b art/source/3d/garments/archive/bell-dress/bell-dress-walk.blend -P tools/blender/archive/garment-spring-check-bell-dress.py -- \
      art/source/3d/garments/archive/bell-dress/checks walk
    blender -b art/source/3d/garments/archive/bell-dress/bell-dress.blend -P tools/blender/garment-export.py -- \
      art/source/3d/garments/archive/bell-dress/bell-dress-export.glb
    python tools/fig3d-vrm.py art/source/3d/garments/archive/bell-dress/bell-dress-export.glb \
      art/source/3d/garments/archive/bell-dress/bell-dress.vrm bell-dress

- **Draft** (`garment-draft-bell-dress.py`): heights from `landmarks.json` (the band from the underbust to as far
  again past her waist; the chest bar at bust + 31 % of the way to the shoulder); the opening's trim lines measured
  off the blueprint's front, in its rows. New parts: a closed stand collar, a bodice up to the collar (the new
  blueprint has no bare neckline). Above the bust the front spans collar to bust in a straight line (the profile's
  outer hull), as the blueprint's side view.
- **Sleeves built with the arms posed** like the blueprint, then carried back to the T-pose rest by the inverse of each
  vertex's blend of bone turns (weights from the posed arm's skin; posed again they land within 0.00 mm). The bell is
  a flounce sewn on at mid-forearm: each column falls at 18 degrees out from straight down for its own length (39 cm
  outside, 58 cm at its long point, inside and behind), kept off the forearm's sleeve and the hand's skin, and pushed
  sideways off the skirt (pushed straight out from the skirt's middle it wrapped round her hips). The sleeve head
  reaches over the top of the shoulder and tucks under the overlay (the tuck tests the overlay's facing against the
  probing ray: with the arm down, the arm's line can't tell the shoulder's top from the armhole wall).
- **Posed clearance**: the overlay, bodice and collar are pushed off her posed skin in the blueprint's pose and in the
  game's stand (base-clip.py's Stand), then carried back; her shoulder's skin follows the arm and rises through a
  trunk-weighted layer otherwise. The overlay follows the arm only out from the shoulder joint.
- **Checks** (`garment-overlay.py`, the same camera, pixel for pixel): outline IoU front 0.946, side 0.937, back
  0.934; dark parts front 0.69 (the band and bar within 2-5 mm), back 0.60, side 0.37. `EXPOSED` arms down 9 (five
  under the skirt, four on top of the shoulders), T-pose 11.
  Left, explained: her elbows stand out past the blueprint's sleeve (+1-2 cm a side at z 1.08-1.18); the bells' rim
  within 2 cm but for 3-4 cm just above the long point; the blueprint draws the collar's foot as a funnel and its
  trim standing 3 cm off her upper chest (side view, and the side's low dark-part score); a thin strip at the hem
  where the blueprint looks down on it.
- **Rig** (`garment-rig-bell-dress.py`): the draft's weights kept; the skirt 8 chains of 4 from just under the band,
  each bell 3 chains of 3 from the flounce's seam (Jan: "medium"); joined into one mesh, `BellDress`, materials
  `BellDress_{Cloth,Trim,Corset}_CLOTH`. Colliders in two sets: the skirt's chains keep off spheres on the hips,
  thighs and shins as big as the skirt's clearance round each leg (never smaller than the leg); the bells keep off her
  arms and hands (fists) and off spheres reaching just past the skirt. Settings: skirt stiffness 0.75, gravity 0.15,
  drag 0.4, hit 4 cm; bells 0.6, 0.25, 0.35, 3 cm.
- **Spring check** (`garment-spring-check-bell-dress.py`): plays the springs as three-vrm does (VRM 0, bones unturned at rest)
  over a baked clip (drops the clip's keys on the chains first: base-clip.py keys every bone) and renders red-skin
  frames: `springs-stand-walk.png`. Stand: 12 exposed (under the skirt). Walk_Loop: 68-169, the trailing ankle under
  the back hem and fists leading out of the bells on the forward swing. Chains from her hips' line, or leg-sized
  colliders, let her thigh straight through the skirt; 12 chains did no better than 8 once the chains hung from the
  waist.
- **Export**: `garment-export.py` now writes `<glb>.springs.json` (chains, settings, colliders in glTF's terms);
  `fig3d-vrm.py` turns it into `secondaryAnimation`, one collider group per bone and set, each spring group keeping
  off its own sets (the hair branch's springs.json, without sets, still works). `bell-dress.vrm`: 933 KB, 54 humanoid
  bones, 50 spring joints, 35 colliders; three-vrm loads and steps it.

Then to Jan's original reference (2026-12-06, "It sucks. Fix it. The front should be open"; the blueprint had
covered the reference's open front by accident; the reference picture is Jan's, not in the repo): no collar; the
over-robe's lapels go round the back of the neck, just up it, and sweep wide round the outside of the bust down to
the band (`W`, half-widths at her landmarks); the strapless bodice stops at its dark top edge across the lower bust
(`NECKLINE`), cleavage bare above it. Jan then: "her bust is popping out. It should be only the top half of the bust
showing": the edge moved to just over the bust's fullest line (bust + 12 % of the way to the shoulder), and the bodice
wraps further round the bust's sides (to 97 % of the body's width, not 85 %), well under the lapels. Lapels keep the
blueprint's dark trim (Jan). The sleeves are sewn on 2 cm past the
shoulder joint (`SLEEVE_TOP`, halfway down the shoulder), the over-robe covering the shoulder's top; the bell keeps
its long drape, its opening at the forearm. With no collar to stay joined to, the overlay's shoulders follow her
skin's own weights, and it is pushed off her skin at rest too (her trapezius bumped up through its flat top rows
once the collar's foot no longer hid them). The checks skip skin inside the opening (`arm['open_front']`, at rest).
The blueprint's scores no longer apply to the neckline (outline front 0.944, side 0.932, back 0.932). EXPOSED arms down
38: 20 under the bust and 7 under the skirt are rays running down inside the dress and out of the hem, 11 on the
shoulders. `refit2-vs-reference.png` sets the draft beside the reference. VRM rebuilt: 768 KB, same chains.

Tried in the game (2026-12-06, Jan: "test it on the duel"), on a scratch copy of main, not committed: the wardrobe
binds a piece's meshes but not its spring bones, so the test wears `basebody-f-bell-dress.vrm` (`garment-export.py
... body`: her body and the dress in one file, springs and all) as each fighter's body, with
`vrm.springBoneManager.reset()` after `rotateVRM0` (the black-gold-robe hand-over's line) and the springs stepped in
1/60 s. In the gallery (`?rt&fig3d&clip=Idle_Loop`) the game's idle bends her elbows and stands her feet wide, which
the Blender checks never did: the bells stood out like wings (stiffness 0.6 over gravity 0.25, and leg spheres sized
to the skirt moving out with the stance). Now the bells are soft (stiffness 0.2, gravity 0.6) and keep off her arms,
fists and hips only. Left open: in that wide idle the skirt parts round her legs (the black-gold robe's too).

The running clips (Jan's rule: Sprint_Loop, then Jog_Fwd_Loop, before Walk_Loop and Stand): unslit, the lifted knee
split the front between two chains and the trailing leg left by the back (`springs-sprint.png`, `springs-jog.png`). No
set of chains and colliders closes a floor-length skirt round a stride of over a metre. Jan chose slits: side slits
didn't help (the knee goes through the front, not the sides), so the skirt is cut at the front and the back from her
hips' line (`SLIT_TOP`, `SLITS`) to the hem, closed at rest (the vertical edges split, each panel keeping its own
copy). Below the hips the skirt is a left and a right half, each riding its own leg: the rig turns the chains so each
slit falls midway between two, and below a slit's top the cloth either side of it follows only its own side's chain
(the 'grid' vertex attribute keeps every vertex's place in the grid for the rig). Running, the legs now come out
through the slits (`springs-slits-*.png`); walking, a knee sometimes presses through beside the front slit; standing
the slits stay closed. The gown-wearer's gliding run (Jan liked it) is noted for R5.10 in the hand-over.

## Robe 1 (2026-12-06): Jan's own Marvelous Designer dress, brought in and rigged

Jan draped this dress by hand in Marvelous Designer 2026 on basebody-f at rest (the T-pose), and exported it as CLO's
OBJ (millimetres, Y up, one material per pattern group, MD's avatar along as an unnamed material). It's Jan's
design, kept as draped: a short bodice (the midriff bare), wide straight sleeves with cream cuff bands, a pleated
underskirt with its waistband, and a wrap overskirt open at the front. Colours are Jan's call ("cool, purples"):
a violet bodice, lavender sleeves, lilac cuffs and underskirt, a deep indigo wrap. Rest pose = draping pose, so
there's no unposing.

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-md-import.py -- \
      art/source/3d/garments/archive/robe1/robe1-try.obj art/source/3d/garments/archive/robe1/robe1-import.blend \
      art/source/3d/garments/archive/robe1/checks [art/source/3d/garments/md/basebody-f-avatar-tpose.obj]
    blender -b art/source/3d/garments/archive/robe1/robe1-import.blend -P tools/blender/garment-md-rig.py -- \
      art/source/3d/garments/archive/robe1/robe1.blend Robe1 uslit=270:0.80,90:0.75 wslit=90:0.70 utop=1.02:0.86
    blender -b art/source/3d/garments/archive/robe1/robe1.blend -P tools/blender/base-clip.py -- \
      public/fig3d/clips.glb Sprint_Loop art/source/3d/garments/archive/robe1/robe1-Sprint_Loop.blend
    blender -b art/source/3d/garments/archive/robe1/robe1-Sprint_Loop.blend -P tools/blender/garment-spring-check.py -- \
      art/source/3d/garments/archive/robe1 sprint 0,4,8,12
    blender -b art/source/3d/garments/archive/robe1/robe1.blend -P tools/blender/garment-export.py -- \
      art/source/3d/garments/archive/robe1/robe1-export.glb            (add `body` for basebody-f wearing it)
    py -3 -I tools/fig3d-vrm.py art/source/3d/garments/archive/robe1/robe1-export.glb \
      public/fig3d/robe1.vrm robe1     (VRM 1.0, no donor)

- **`garment-md-import.py`**: imports the OBJ with the axes `garment-avatar.py` exported the avatar with (scale 0.001,
  forward -Z, up Y), so it lands where it was draped, and splits it into one object per material. For each piece it
  prints the vertices inside the skin and the cloth's median gap to it, against the current body (and against MD's
  avatar OBJ, if given). It saves, then renders red-skin views (`import-{front,left,back,right}.png`). A piece lying on
  the skin (median gap under 1 mm) is MD's avatar: hidden. robe1: nothing inside today's body, so Jan had already
  draped it on the 14:30 sculpt (the old avatar OBJs are 7 mm off it in the median and 86 mm at most).
- **`garment-md-rig.py`**: `garment-springs.py` for any mesh. MD's triangles have no rows and columns, so everything
  goes by position: angle round the hips or the arm, and each face's side of the body. `parts=` names each MD
  material's role (Bodice, Sleeve, Underskirt, Wrap; `+Cuff` for its small islands). Steps:
  - *Budget*: collapse decimation, the same share for every piece (`tris=8000`): 28,274 to 8,159 tris.
  - *Slits*: a vertical half-plane at an angle round the hips, from the hem up, bisected into the mesh and split.
    Vertices within 4 mm of the plane are snapped onto it first, or the cut leaves slivers that get both legs' weights.
  - *Bodice*: the trunk and arm roots. *Sleeves*: the same arm's skin. Within 2-6 cm of the bodice they take the
    bodice's weights, so the armhole seam never opens. The loose cloth (over 5 cm off the arm) hangs on 6 chains of
    4 round the arm. *Cuffs*: the nearest sleeve vertex.
  - *Underskirt*: no springs (Jan): skinned like a hakama. The trunk above `utop` z0, legs below z1, each half on its
    own thigh. Below the knee, 85 % on the shin (`ushin`). Slits at the centre front (to 0.80) and back (to 0.75).
  - *Wrap*: 7 chains a side under the waistband, none across the front opening or the back slit (to 0.70). The
    cloth's angular coverage is found by rays from the hips' axis. A side's cloth is clamped into its own half before
    picking its two chains: unclamped, cloth just past the back centre wrapped round to the chain at the far front and
    the hem shredded. Half the cloth is on its own leg (`legshare`). **Where it lies within 1.5 + 4 cm of the
    underskirt it takes the underskirt's weights** (`layer=`), the outer layer following the one under it, or the
    underskirt came through at the seat.
  - *Colliders*: as `garment-springs.py`. The leg spheres are as big as the wrap's clearance at rest allows.
  - Springs: wrap 2.0 / 0.05 / 0.4 / 0.04; sleeves 0.5 / 0.5 / 0.5 / 0.03 (soft, so the T-pose-built sleeves hang when
    the arms come down; untuned, waiting for Jan's run clip).
- Checks (raw clips; pictures in `checks/`, `robe1-result.png`): **Idle_Loop** and **Walk_Loop** clean (a few cm² at the
  hip, the trailing calf through the back slit walking). **Sprint_Loop** and **Jog_Fwd_Loop**: legs stay covered, but
  each underskirt half turns rigidly with its thigh and stands out like a board, and the wrap folds over it. Two tries
  (more shin; a 55 % leg share, which let the whole leg out of the front slit) didn't fix it. Shipped games use helper
  bones that follow the thigh part way, which needs VRM 1.0's node constraints; Jan chose to keep it on the legs until
  then. The `through` counts at a run (~100-270) mostly count skin under the stiff panels' far side, not bare skin:
  read the pictures.
- In three-vrm 3.6.1 (Node): `robe1.vrm` (364 KB, 5 MToon materials `Robe1_{Bodice,Sleeve,Cuff,Underskirt,Wrap}_CLOTH`)
  and `basebody-f-robe1.vrm` (958 KB) parse. 132 spring joints, 39 colliders, 120 steps with a raised thigh, no NaN.
