---
name: garment-modelling
description: Making, fitting, checking or rigging clothes for the base bodies (basebody-f, basebody-m) from Jan's blueprint pictures or Tripo garment models. Use when drafting a garment in Blender by script, binding a hand-fitted Tripo garment (weights, cloth swing map, solver copy), laying it over its blueprint views to measure the fit, chasing skin that pokes through, or rigging it with spring bones and exporting a VRM for the wardrobe.
---

# Garment modelling

**Tools from blender-clothing (vendored, `.claude/skills/blender-clothing/`):** tights and other fitted layers
under the gowns come from `garment.py` (the body's own faces pushed out 2–8 mm, weights copied from the body, the
body hidden under them), not from Tripo. `garment.py --check <Garment> --body Body` measures poke-through in the
current pose for any garment, Tripo ones included: pose the rig (a Sprint frame) and run it before and after a fix.

Garments are separate meshes on the base body's own skeleton, made in Blender by script, rigged by script, and
exported as VRMs the game's wardrobe can put on. No Marvelous Designer (dropped 2026-12-06).

**Where this is going (planned 2026-12-06, `plan.md` R5.12 to R5.14):** Chaos-style clothes. Garments come two ways,
both kept (Jan's call): **Tripo** (Jan designs the outfit on the body, gets each garment as its own Tripo model and
fits it to the body by hand in Blender) or **the scripted draft** below. Either goes through one bind command
(`garment-bind.py`, R5.12): push skin pokes out, copy the body's skin weights, paint a default `cloth` swing map
(0 follows the skin, 1 swings freely) that Jan touches up, build a coarse copy for the solver, and export. Then the
game's own cloth solver (R5.13) swings it within that painted max distance, with limb capsules and a backstop.
Spring-bone chains (below) are the old route for what flutters, until R5.14 moves the robes over. Hair keeps its
springs unless R5.13's talk moves it. R5.12 is built (2026-12-06): `tools/blender/README.md`, "The garment bind",
has the commands; until R5.13's solver runs in the game, a bound garment wears with plain skinning, and the spring
steps below are still how what flutters is rigged.

Worked examples: `tools/blender/garment-draft-pink-robe.py` (layers, an open coat, lined petal sleeves; README "The pink
robe"), `tools/blender/garment-draft-black-gold-robe.py` (the black-and-gold robe: the whole pipeline,
draft in the blueprint's pose, texture, spring bones, VRM) on `garment_lib.py`'s shared parts, and the older
`garment-draft-bell-dress.py`. README sections "The black-and-gold robe", "The bell-sleeve dress draft" and "Garments
on the base bodies" in `tools/blender/README.md`. Read those first; the next garment is mostly the same parts with
new measures.

Where the tools are (2026-12-06, until Jan merges): the three garments were built on their own branches, which aren't
merged. `garment_lib.py`, `garment-springs.py` (with `slit=`, `legroot=`, `shin=`, `ride=`), `garment-texture.py`,
`garment-decals.py`, `garment-compare.py` and the pink and black-and-gold drafts are on `c-/pink-robe-fb3422` (the
fullest set); the black-and-gold robe's own copies, with the `legs|colliders` skirt variants, are on
`c-/black-gold-robe-48d4fa`; `garment-rig-bell-dress.py` and the bell dress's refit are on `c-/bell-dress-refit-cbbad8`.
The branches overlap in `garment-export.py`, `garment-spring-check.py` and `tools/fig3d-vrm.py`. Start a new garment from
the pink robe's branch, or ask Jan which to merge first.

**Status: paused until VRM 1.0** (Jan, 2026-12-06). VRM 0's springs can't keep legs inside a long skirt at a run (no
capsules, no angle limits), so the three garments are "finished for now" with known problems (see "Open problems" at
the end). Moving to VRM 1.0 (capsule colliders, per-joint settings, constraints) is its own session. (2026-12-06: still
happening, the figures move to VRM 1.0; what flutters moves to the cloth solver, R5.12 to R5.14, which uses VRM 1.0's
capsule colliders, and R5.14 rebinds the three garments on it.) The figures moved to VRM
1.0 that evening (R5.15, like for like: the garments' springs are the same springs, now carried by the wardrobe).

## The workflow

1. **Blueprint.** Jan gives four ghost-mannequin views (front, back, left, right), with no body inside. Copy them
   into the garment's folder as `art/source/3d/garments/<name>/blueprint/{front,back,left,right}.webp`.
   Our renders face -Y with her left at +X. **Our "left" view (camera at +X) goes with the blueprint's
   `right.webp`**, the picture that faces the same way. Check this by eye before trusting any score: a side view
   compared against the mirror picture is meaningless.
   **Then lay her body over the blueprint before any cloth** (her flat silhouette, arms posed like the mannequin,
   scaled and centred like the overlay). The blueprint's mannequin is not her: on the bell dress her hips filled the
   backdrop the blueprint shows between sleeve and waist, and her shoulders were narrower, so that part of the fit
   was impossible and two tries were wasted on it. Where body and blueprint disagree, the blueprint changes, not
   the body (Jan, 2026-12-06): Jan regenerates it with the image model on her silhouette (`base-silhouettes.py`
   renders the underlays). Don't fit cloth to a shape her body can't wear. `blueprint-body-check.py` does this
   check: red where her body shows outside the dress; only what the design leaves bare should be red.
   A blueprint drawn on those underlays shares their camera (ortho 1.95 m, 1024x1536, centred at z 0.84, arms as
   posed there), and its `left.png` faces the same way as our left view. Render the draft's checks through that
   same camera and compare pixel for pixel: no collar-to-hem scaling, no waist centring. The first bell dress's
   blueprint (`blueprint-v1/`, drawn on a stranger mannequin) needed both, and its right.webp went with our left.
   Also check the blueprint against Jan's original reference: the image model can redraw a design detail away (the
   bell dress's blueprint closed the reference's open neckline, and a whole refit followed it). Where they differ,
   the reference wins; ask.
2. **Talk with Jan first**: what each layer is, what flutters, what sits over what. Then draft.
   **Always ask whether Jan wants slits up the forearm sleeves** (Jan, 2026-12-06). Long or loose sleeves are
   where the rigging struggled on every garment so far (cloth clipping the forearm when the elbow bends or the
   arms swing). A slit opens the sleeve below the elbow, so the halves hang free on spring bones instead of
   wrapping a bending arm. Ask before drafting the sleeves; a slit changes how they're built. (The pink robe's
   petal sleeves: Jan chose none, and the forearms come out of them at a run.)
   **For a floor-length skirt, plan front and back slits from the start** (to the hips or the thigh). On VRM 0 they
   were the only thing that kept legs inside at a run (bell dress, pink robe); ask Jan where they may go.
3. **Scripted draft on the body**, at rest (the T-pose, like VRoid) for trunk parts, from the body's own shape:
   cross-sections of the trunk's skin per height, convex hulls, margins per layer, clean rings of quads for Jan to
   tidy by hand. Content is measures at the top of the script (heights, widths, hem, flare), not new code each time.
   ```
   blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-draft-<name>.py -- \
     art/source/3d/garments/<name>/<name>-draft.blend art/source/3d/garments/<name>
   python -I tools/blender/garment-overlay.py art/source/3d/garments/<name>
   ```
4. **Check** (below) and iterate until the numbers and pictures say it fits. Send Jan before/after pictures.
5. **Jan tidies** the draft by hand when Jan wants to.
5b. **Texture** (`garment-texture.py`): the blueprint's four views projected onto the posed draft and baked into
   each part's UVs; repeating borders (hems, cuffs) as a clean tile cut from the blueprint. Embroidery, prints and
   painted trim are texture; bands, slits, rolled edges and anything that changes the outline are geometry.
6. **Rig**: weights carried from the body's nearest skin (trunk parts from the trunk's skin only, sleeves from the
   same arm's skin in the pose they were built in, loose flare mostly on the upper arm). Spring-bone chains for the
   sleeves and skirt, colliders on the arms and legs. `garment-springs.py` adds the chains and colliders (the bell
   dress's own `garment-rig-bell-dress.py` stores them on the armature as `arm['springs']`); bake a clip with
   `base-clip.py`, then `garment-spring-check.py` plays VRM 0's springs as three-vrm will and renders red-skin frames.
   **Check the clips the game actually plays, running first** (Jan, 2026-12-06): `Sprint_Loop`, then `Jog_Fwd_Loop`,
   then `Idle_Loop` (the game's fighting stance: feet wide apart and elbows bent, which can reach a long hem and stand
   bells out like wings without moving), then `Walk_Loop` last. Report them in that order. The game hardly walks
   forward: the walk only plays for a moment as a fighter starts moving (below 2.6 m/s) and, played backward, when
   backpedalling (`src/ui/realtime/fig3d/layer.ts`, GAITS and BACK). Running is the hardest case: the black-and-gold
   robe looked fine standing and walking while the legs went out the back of the skirt at a run.
   **The raw clip isn't the game's run.** `layer.ts` reshapes the run on top of `Sprint_Loop`: a forward lean (pitch,
   a hinge at the hips, a slant), a sink of up to 14 cm, the arms swept straight back and drawn ~40% longer, the trunk
   steadied. Neither `base-clip.py` nor the gallery (`?rt&fig3d`) does that. Jan is animating the game's run in
   Blender, with the lean and the arms in the clip; until it exists, fix what doesn't depend on the arms (legs through
   the skirt, the hem at the feet) on the raw clips, and leave sleeve tuning (spring stiffness and drag, arm
   colliders, where a sleeve clips, slit placement) for Jan's clip.
7. **Export**: `garment-export.py` (writes `<glb>.springs.json`; with `body` it writes her body and the garment in one
   file) then `tools/fig3d-vrm.py <glb> <out.vrm> <title>` (a VRM 1.0: `VRMC_springBone`, a tail node past each
   chain). Materials named `<Name>_<Part>_CLOTH` so the wardrobe
   picks them by fragments. Load the VRM with three-vrm in Node to be sure it parses and steps. Game code in
   The wardrobe (`wardrobe.ts`) carries a piece's spring bones and colliders onto the wearer
   (`carrySprings`, since the VRM 1.0 move), and `layer.ts` steps them in 1/60 s slices with the figure's Root as
   their center; a new piece is an entry in `PIECES`.

## The checks, and what each catches

Run them all after every change. Read the numbers to decide which measure to move; don't nudge by eye.

| Check | Where | What it catches |
|---|---|---|
| Red-skin renders | `checks/` (7 views per pose, plus collar and shoulder close-ups), body painted red | Skin poking through anywhere, in the T-pose and arms down |
| `EXPOSED` count | printed by the draft | Body vertices that should be covered whose normal ray meets no cloth within 0.6 m. Known false positives: under the skirt (crotch, back of the ankles) |
| Outline IoU | `overlay.png` (red = ours only, blue = blueprint only) | The silhouette: skirt flare, hem, bell length, shoulder width |
| Part edges and dark-part IoU | `overlay-parts.png` (cyan/yellow lines = our part edges; magenta = dark only on ours, green = dark only on the blueprint) | What sits inside the outline: corset height, collar colour, trim bars, keyhole lines |
| Dark bands down the middle | printed, cm below the collar top, blueprint vs ours | A band too high, too low, too thin. E.g. "corset 25-35, blueprint 28-40" means lower it 3 cm and make it taller |
| Widths every 5% of height | printed, cm, blueprint / ours / difference, plus the three widest misses | Exactly which height is too wide or narrow, so you know which parameter |
| See-through blend | `overlay-blend.png` (ours half transparent over the blueprint) | Everything at a glance, for you and Jan |

How the overlay aligns: our flat render is scaled collar-top-to-hem to the blueprint and centred on the waist row's
torso run. Heights in cm are in our body's metres (render: ortho 1.8 m over 1000 px).

What remains in a good fit and isn't a bug: her body is deeper front to back than the mannequin (the side view
can't get thinner than her), and the blueprint looks slightly down at the hem (a thin strip along the bottom).

## Lessons (each cost us time once)

**Tooling**
- Headless Blender resolves relative output paths against its own folder: renders landed in `C:\art\...`. Always
  `os.path.abspath` the pictures folder.
- Never name a scratch script like a stdlib module (`inspect.py` shadowed Python's own). Keep helper scripts in a
  separate folder and run Python with `-I`.
- Flat renders for measuring: Workbench, `FLAT` light, `SINGLE` or `MATERIAL` colour, no cavity, `Standard` view
  transform, body hidden. Shaded renders give holes and gradients that break the masks. PIL's `floodfill` did
  nothing useful; use scipy (`binary_fill_holes`, `label`).
- **Fill only small holes in the blueprint's mask** (< ~1500 px). Filling all of them counted the backdrop between
  sleeve and body as dress: the outline looked 0.96 when it was really 0.90-0.92.

- Check that an edit actually landed before reading a run. In Git Bash `python` can resolve to the Windows Store
  stub and fail ("File too large") while the Blender run after it still goes: two "experiments" were really the
  unchanged script. Multi-line `perl -0pi` regex edits failed silently too. Use the Edit/Write tools for scripts,
  and grep the file for the change before a run.
- The base body can change under you (other sessions rebuild `basebody-f.blend`). Note its date before a series of
  runs; if it changed, earlier numbers aren't comparable and the garment needs refitting.

**Measuring**
- One overall IoU hides drift inside the outline: two shapes can cast the same shadow. Always check parts, bands
  and widths too.
- Pose the arms-down preview like the blueprint's mannequin (the bell dress: ~18 degrees out from straight down),
  not the body's default pose (~28): wrong arms make the bells look like wings and fool the outline.

**Shaping**
- **Keep her figure.** Jan gave her an hourglass on purpose. Fitted parts (bodice, corset, the over-layer's
  waist) follow her waist; only loose cloth (a skirt below the hips, bells) falls straight. Take heights and
  widths from `landmarks.json` (`base-silhouettes.py`: neck, shoulder, bust, underbust, waist, hips, knee, ankle),
  not typed numbers, so garments follow her and survive a re-sculpt. The first bell dress bridged bust to hips
  (the skirt's outer hull from the corset up, a straight corset) and read as a box.
- Skirts: the body's profile replaced by its outer hull (cloth falls straight over the hips instead of hugging
  them), then a late flare (`FLARE_P` > 1) to an elliptic hem. A straight A-line from the waist sticks out behind.
- Cross-sections for the overlay layer take the arm roots' skin too (`|x| < 0.18`), so the armhole wall covers
  the armpits.
- On the shoulders, put the margin along the profile's normal, not just outward: where the body is nearly level
  the cloth otherwise skims the skin and it pokes through.
- Smoothing must never pull cloth inward over a corner: `R = max(R, smooth(R))`.
- Stand collars lean in toward the neck and taper over the last ~7 cm into the trim; otherwise they flare out
  behind the neck and the tips are ragged.
- Sleeve head: tuck it under the over-layer with an evenly smoothed tuck, then past the head push the over-layer
  under the sleeve (a shingled seam), except at the armpit. Two surfaces cutting each other make a zigzag.
- A corset sits at her waist line (`landmarks.json`) and cinches to it, centred on the narrowest point; it doesn't
  flare out over the ribcage (a trapezoid) nor become a straight tube that hides the waist.

**Loose sleeves: build them with the arms down**
- Loose sleeves are the one case where modelling in the T-pose fails. Built in the T-pose, the bell's long drape
  hangs under a level arm; when the arms come down that underside swings round against the body and fills the gap
  the blueprint shows between sleeve and waist. No parameter tuning fixes it (two tries failed, 2026-12-06; on the
  bell dress her hips also sat in that gap, see step 1).
- The rule (how shipped games and modders do it): build or fit loose sleeves with the arms lowered (an A-pose
  matching the blueprint's mannequin), keep them snug at the armpit, let the drape hang toward the ground, then
  rig with sleeve bones and spring bones (colliders on the arms). The trunk parts can stay built at rest.
- How it's done (bell dress): pose the arms, build the sleeve on the posed skin, weight it from the posed arm's skin,
  then put each vertex at rest by the inverse of its blend of the bones' turns. Print the round trip (pose it again,
  compare): it must be 0.00 mm. It was 3 cm off once because weights under 1 % were dropped after normalising, so they
  summed to 0.99; Blender divides by the sum, so the inverse must too.
- A bell is a flounce, not a cone round the arm: each column of cloth leaves its seam along the forearm and falls at
  a fixed angle out from straight down (18 degrees for the bell dress), for its own length (short outside, long
  inside and behind). Two tries of a cone couldn't put the corner and the tail where the blueprint has them; the
  flounce did at once. Keep it off the skirt by pushing **sideways**, away from her: pushed straight out from the
  skirt's middle, the inside of the bells wrapped round the front of her hips and the outline score didn't notice.
- Keep the bell off the hand's own posed skin (the thumb isn't on the arm's line); a ring round the arm's line made
  a kink across the bell.

**Look at the pictures every round**
- The outline IoU stayed at 0.94 while the bells wrapped round the front of her hips. Look at the shaded renders and
  the red-skin views after every change, not only the scores.
- Cloth spans hollows vertically too: above the bust, take the outer hull of the front's profile (collar to bust in a
  straight line), as the skirt does over the hips.
- Design lines (trim, openings) can be measured straight off a same-camera blueprint's rows; fit lines (band, bar,
  hem) come from `landmarks.json`.

**Parts that follow the arms (bell dress)**
- Her shoulder's skin follows the arm and rises through a trunk-weighted layer when the arm comes down. Push the
  overlay, bodice and collar off her posed skin (nearest skin face, along its normal, spread to neighbours without
  weakening), then carry them back, in the blueprint's pose **and** the game's stand (straighter arms, worse). Never
  push the sleeves in the second pose: their heads stood up as flaps in the first. Run the push at rest too: a part
  another part covered (a collar's foot over the shoulders) leaves skin showing when removed.
- The overlay follows the arm only out from the shoulder joint (blend over ~5 cm); toward the neck it stays on the
  trunk, or lowering the arm drags it off the top of her shoulder and opens a hole by the collar.
- Start the sleeve head over the top of the shoulder, under the overlay, tucked to sit 4 mm under it (never nearer
  than 3 mm to her skin). Past the overlay's edge lay it on her skin: the head's hull bridges out and stands up as a
  flap. Test "the overlay is over it" by the overlay's facing against the probing ray, not against the arm's line.
- Measure trunk sections for anything near the shoulders from the trunk's skin alone: sections that include the arm
  roots (made at rest, arms out) give a collar foot that sticks out sideways when the arms come down.
- To find what's missing over a patch of skin, cast rays down onto it from above in the posed file and print which
  part each hits first. Crisp-edged red patches are holes between parts, not cloth sinking.

**Build in the blueprint's pose (the robe, 2026-12-06)**
- With a blueprint drawn through the underlays' camera, build every part on the body posed like the underlays
  (`garment_lib.pose_arms`), weight it from the posed skin, then carry it back to rest with `unpose`. The checks then
  compare pixel for pixel, the loose sleeves hang as drawn, and the off-shoulder band can run over the upper arms.
  First draft: outline IoU 0.95/0.93/0.96 with no tuning.
- Don't tuck a sleeve head under the bodice when a band covers the seam: the tuck pushed it into the arm and the skin
  showed below the band. Keep the sleeve outside, push the bodice under it.
- Strips laid over other parts (bands, lapels): take the surface under them as a grid, smooth it never inward
  (`max` for radii, `min` for front depth), then offset. Raw hits step wherever a part ends and the strip goes ragged.
  Lay the band first and the lapels over its ends, not the other way round (the band's end crumpled over them).
- Pushing a bell off the skirt per vertex zigzags the rim: work out each push, smooth it (never less), then apply.

- Openings a blueprint paints over (a slit's inside drawn ghost-mannequin style) get a `<view>-open.png` mask from the
  hub: build them as real openings where it says, and score outlines outside them (ours sees through to the leg).

**Layers, coats and hanging sleeves (the pink robe, 2026-12-06)**
- After `unpose`, pose it again and measure against the built shape (the draft prints `REPOSED`). Weights that summed
  to 0.98 scaled every vertex about the origin and the re-posed robe crumpled (3 cm off) while the built renders were
  clean: checking only the built pose hides it.
- Anything hung below the hips about the spine's centre line wobbles with her thighs and calves (the line follows the
  legs there): the coat rippled in bands. Hold the axis fixed below the hips, as the skirts do.
- A coat over a folded skirt clears the skirt's envelope (its folds' crests), not the skirt itself, or it copies every
  fold and its edge zigzags.
- An open coat's fronts fall straight from the bust (the outer hull of the front columns), or they follow her under the
  bust and the front opening has nowhere to be at the underbust.
- Trim strips on a coarse grid: give the strip its own exact columns (rows) instead of picking faces by distance, or
  its edge is a staircase. Same for a band round a sleeve: rows at one distance down the arm all round.
- A hanging sleeve's drape must not hang straight down past a flaring skirt or coat: the coat sits where the drape
  hangs and pushing the bell off it folds the bell through its own axis. Slant the drape line out along the flare.
- Two-sided cloth: a second shell a few mm inside, on the same grid (it takes the sleeve's weights vertex for vertex),
  joined by a rim row. The lining is nearer from inside, so it shows plum even with both sides drawn.
- A coat over a skirt: hang the coat on the skirt's own spring chains (`ride=`), so the layers swing together.
- A closed floor-length skirt in Walk_Loop: the giant leg spheres keep every leg in but kick the front panel toward the
  knee; smaller shin spheres let the trailing shin out the back; chains rooted on the thighs tore the front open, half on
  the thighs did both. Kept the giant spheres. The rest is the stride: a dress walk with shorter steps.
- At a run (Sprint_Loop, Jog_Fwd_Loop) no sphere setup keeps legs in a closed floor-length skirt: a rising thigh lands
  under the chains' joints and the spheres push them further under it (VRM 0 has no angle limits or capsules, which
  avatar tools use for this). Chains hung from the thighs (twins on both thighs, each vertex leaning to its leg) carry
  the cloth with the leg, but a closed skirt then tears through at the centre and the folding shin kicks out behind.
  What worked: slits at the front and back centre (a wrap skirt's openings; `slit=`), each half on its own thigh's
  chains, and the cloth behind the shin partly on the shin (`shin=`). Cut the slits in the rig (split the column's
  edges), not the draft, and lean each vertex by the side its faces are on: a slit's two edges share a position.

**Texture from the blueprint**
- Project the whole blueprint (`garment-texture.py`) only when the garment is what it draws. When Jan changed the design
  (the pink robe's plain back, sash under the coat) or its drawn folds would land on different folds, cut each motif
  once and stamp it where the blueprint shows it (`garment-decals.py`, `blueprint/decals.json`): clean, and the rest
  stays flat for MToon to shade. Key a pale print by lightness and clip it to its outline, or the drawing's fold
  highlights come along as streaks.
- Mask the blueprint with small holes filled (scipy, `garment-compare.py` writes `mask-<view>.png`). Light prints on
  dark cloth (grey peonies) are close to the grey backdrop and fell out of a plain colour-difference mask.
- Pick each texel from the view that faces it squarest (facing^8). facing^3 averaged neighbouring views and washed
  fine prints out.
- Where our part sits behind something the blueprint drew wider (its sleeves over the skirt from the side), the
  projection pastes the wrong part. Know which part's motifs can't be there (the skirt's gold is only in front) and
  refuse them.
- The blueprint's own border lands a few cm off ours; lay a clean tile instead and clear the strip above it.

**Spring bones (VRM 0)**
- A flared skirt needs stiffness well above gravity (2.0 / 0.05). At 0.8 / 0.3 the chains fell straight, the hem
  went under the floor and the skirt closed round the legs.
- Springs test only the joints against the colliders. Legs slipped between chains and between joints. More chains
  (12 to 16) and more joints (4 to 6) helped but didn't fix it. VRM skirt tools' **giant colliders** did: leg spheres
  much bigger than the legs (thigh 0.085, calf and foot 0.09), as big as the skirt's clearance at rest allows.
- Put a chain at the back centre; a stepping leg goes right through a gap there.
- Hang skirt chains from just under the waist band, as VRoid's do. Chains from her hips' line pinned the cloth
  exactly where a striding thigh comes through. `base-clip.py` keys every bone, chains too: drop the chains' keys
  before simulating, or each update resets them.
- VRM 0 lets each spring group keep off its own collider groups: the bells keep off spheres just outside the skirt,
  and the arms and fists, never the leg spheres sized to the skirt (in the game's wide idle those moved out with the
  stance and stood the bells out like wings). Bells are soft: stiffness 0.2 over gravity 0.6.
- A slit that a limb comes out through (the robe's bells, Jan): leave the grid's seam open there (edges meeting at
  rest), put it between two chains and never blend weights across it, take the cloth past the joint off the moving
  bone (the bell below the elbow on the upper arm and its chains, not the forearm), and give the limb big spheres.
- **Running in a floor-length skirt (all three garments, 2026-12-06).** At a run (knee lifted nearly level, a stride
  over a metre) VRM 0 can't keep legs inside a closed skirt: the knee pushes between two chains, or lands under the
  joints and the spheres push them further under it. Tried and failed: more chains and joints, giant spheres alone,
  chains hung from the thighs on a closed skirt (tears at the centre), VRoid's leg-weighted skirt (`legs`: worse, the
  knee flings the front far forward), a bigger hit radius with an inner row of leg spheres (`colliders`: about the
  same). Side slits did nothing. What worked: **front and back centre slits** to the hips or thigh, edges meeting at
  rest, each slit between two chains, each half on its own chain (or its own thigh's chains, `slit=` and `legroot=`),
  the cloth behind the shin partly on the shin (`shin=`). The real fix is VRM 1.0 (capsules, angle limits).
- Some leg will still show while walking: the trailing ankle under the back hem, a fist leading out of a bell. Those
  are how long skirts and hanging sleeves move; say so rather than tuning them away.
- In three-vrm, springs remember their tails from load: after placing the model (or turning a VRM 0 with
  `VRMUtils.rotateVRM0`) call `vrm.springBoneManager.reset()`, or chains start where the model loaded, and big
  colliders trap them. In the game they run with the figure's Root as center: in world space a figure redrawn twelve
  times a second while it sprints and wheels flung skirts over the hips. Look in the game, not only in a test page.
- Check springs outside the game too: `garment-spring-check.py` runs UniVRM's update over a clip and counts leg
  skin outside the skirt. In a quick three-vrm page, run fixed steps before rendering (a background tab barely runs
  requestAnimationFrame) and lower the arms with +z on leftUpperArm after `rotateVRM0`.

## Working rules from Jan

- Measure against the reference with a picture overlay before claiming a fit. "Looks close" isn't a fit.
- Send pictures often, and before/after pictures when a round of fixes is done.
- After two failed tries at one problem, stop tuning: search how others solve it, and tell Jan that you did.
- Don't touch Jan's live Blender (switch files, change scenes) without asking; use headless runs.
- `.blend` files and pictures stay under `art/source/3d/` (gitignored). Scripts go in `tools/blender/` and get a
  README section.
- Never commit API keys.
- Jan works on Windows: commands must also run in PowerShell.

## Open problems (paused until VRM 1.0, 2026-12-06)

All three were checked only on the raw clips, not the game's reshaped run, and none is merged.
- **Bell dress** (`c-/bell-dress-refit-cbbad8`): in the game's wide idle stance the skirt parts round her legs; the
  trailing ankle shows under the back hem walking and a fist leads out of a bell; the bells untested against Jan's
  run (arms swept back).
- **Black-and-gold robe** (`c-/black-gold-robe-48d4fa`, kept at 9b95a68): legs come through at a sprint (knee out the
  front 0.6-0.9 m up, heel out the back), no slits by Jan's choice; the wide idle stance tents the hem and the feet
  reach it; sleeves untested against Jan's run. The gallery's spring reset and `&vrm=` switch are uncommitted in that
  session's worktree.
- **Pink robe** (`c-/pink-robe-fb3422`): the front panels fling up high at a full sprint; at one jog frame the shin shows
  under the coat's back; the forearms come out of the petal sleeves at a run (no sleeve slit, Jan's choice); walking
  opens the front slit above the knee.
- **All:** the wardrobe doesn't bind garment spring bones yet (R5.10); sleeve tuning waits for Jan's run clip; the
  branches overlap in `garment-export.py`, `garment-spring-check.py` and `tools/fig3d-vrm.py`, so merge one and rebase
  the others.
