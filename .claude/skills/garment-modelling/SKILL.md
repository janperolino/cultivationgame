---
name: garment-modelling
description: Making, fitting, checking or rigging clothes for the base bodies (basebody-f, basebody-m) from Jan's blueprint pictures. Use when drafting a garment in Blender by script, laying it over its blueprint views to measure the fit, chasing skin that pokes through, or rigging it with spring bones and exporting a VRM for the wardrobe.
---

# Garment modelling

Garments are separate meshes on the base body's own skeleton, made in Blender by script, rigged by script, and
exported as VRMs the game's wardrobe can put on. No cloth sims, no Marvelous Designer (dropped 2026-12-06): what
should flutter (sleeves, skirts) gets VRM spring-bone chains with colliders.

Worked example: the bell-sleeve dress, drafted (`tools/blender/garment-draft-bell-dress.py`), rigged
(`garment-rig-bell-dress.py`), spring-checked (`garment-spring-check.py`) and exported to a VRM; the README sections
"Garments on the base bodies", "The bell-sleeve dress draft" and "The bell-sleeve dress refit" in
`tools/blender/README.md`. Read those first; the next garment is mostly the same parts with new measures.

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
   renders the underlays). Don't fit cloth to a shape her body can't wear.
   A blueprint drawn on those underlays shares their camera (ortho 1.95 m, 1024x1536, centred at z 0.84, arms as
   posed there), and its `left.png` faces the same way as our left view. Render the draft's checks through that
   same camera and compare pixel for pixel: no collar-to-hem scaling, no waist centring. The first bell dress's
   blueprint (`blueprint-v1/`, drawn on a stranger mannequin) needed both, and its right.webp went with our left.
2. **Talk with Jan first**: what each layer is, what flutters, what sits over what. Then draft.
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
6. **Rig**: weights carried from the body's nearest skin (trunk parts from the trunk's skin only, sleeves from the
   same arm's skin in the pose they were built in, loose flare mostly on the upper arm). Spring-bone chains for the
   sleeves and skirt (`garment-rig-bell-dress.py`: chains added to the skeleton, cloth blended into them, settings and
   colliders stored on the armature as `arm['springs']`). Check on `Stand` and `Walk_Loop`: bake the clip with
   `base-clip.py`, then `garment-spring-check.py` plays the springs as three-vrm will and renders red-skin frames.
7. **Export**: `garment-export.py` (writes `<glb>.springs.json` too) then `tools/fig3d-vrm.py` (turns it into
   `secondaryAnimation`). Materials named `<Name>_<Part>_CLOTH` so the wardrobe picks them by fragments. Load the VRM
   with three-vrm in Node to be sure it parses and steps. Game code in `src/ui/realtime/` belongs to R5.10: hand
   over the VRM and a note, don't edit it.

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

How the overlay aligns: a blueprint drawn on her underlays (`blueprint/*.png`) shares the draft's camera, so the two
are compared pixel for pixel and every row is a height (bands and widths are printed in z, every 5 cm, with each
edge's miss). An old blueprint on another mannequin (`*.webp`) is scaled collar-to-hem and centred on the waist.
Dark parts are taken inside the dress's outline only (darker than lum 150): the backdrop itself is darker than the
band's ribs.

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
- Cloth spans hollows vertically too: above the bust, take the outer hull of the front's profile (collar to bust in a
  straight line), as the skirt does over the hips.
- Design lines (trim, openings) can be measured straight off a same-camera blueprint's rows; fit lines (band, bar,
  hem) come from `landmarks.json`.

**Look at the pictures every round**
- The outline IoU stayed at 0.94 while the bells wrapped round the front of her hips. Look at the shaded renders and
  the red-skin views after every change, not only the scores.

**Loose sleeves: build them with the arms down**
- Loose sleeves are the one case where modelling in the T-pose fails. Built in the T-pose, the bell's long drape
  hangs under a level arm; when the arms come down that underside swings round against the body and fills the gap
  the blueprint shows between sleeve and waist. No parameter tuning fixes it (two tries failed, 2026-12-06; on the
  bell dress her hips also sat in that gap, see step 1).
- The rule (how shipped games and modders do it): build or fit loose sleeves with the arms lowered (an A-pose
  matching the blueprint's mannequin), keep them snug at the armpit, let the drape hang toward the ground, then
  rig with sleeve bones and spring bones (colliders on the arms). The trunk parts can stay built at rest.
- How it's done (bell dress, 2026-12-06): pose the arms, build the sleeve on the posed skin, weight it from the posed
  arm's skin, then put each vertex at rest by the inverse of its blend of the bones' turns. Print the round trip
  (pose it again, compare): it must be 0.00 mm. It was 3 cm off once because weights under 1 % were dropped after
  normalising, so they summed to 0.99; Blender divides by the sum, so the inverse must too.
- A bell is a flounce, not a cone round the arm: each column of cloth leaves its seam along the forearm and falls at
  a fixed angle out from straight down (18 degrees for the bell dress), for its own length (short outside, long
  inside and behind). Two tries of a cone (rim sizes, lengths) couldn't put the corner and the tail where the
  blueprint has them; the flounce did at once. Keep it off the skirt by pushing **sideways**, away from her: pushed
  straight out from the skirt's middle, the inside of the bells wrapped round the front of her hips and the outline
  score didn't notice.
- Keep the bell off the hand's own posed skin (the thumb isn't on the arm's line); a ring round the arm's line made
  a kink across the bell.

**Parts that follow the arms**
- Her shoulder's skin follows the arm and rises through a trunk-weighted layer when the arm comes down. Push the
  overlay, bodice and collar off her posed skin (nearest skin face, along its normal, spread to neighbours without
  weakening), then carry them back, in the blueprint's pose **and** the game's stand (straighter arms, worse). Never
  push the sleeves in the second pose: their heads stood up as flaps in the first.
- The overlay follows the arm only out from the shoulder joint (blend over ~5 cm); toward the neck it stays on the
  trunk, or lowering the arm drags it off the top of her shoulder and opens a hole by the collar.
- Start the sleeve head over the top of the shoulder, under the overlay, and tuck it as deep as needed to sit 4 mm
  under the overlay (never nearer than 3 mm to her skin). Past the overlay's edge lay it on her skin: the head's hull
  bridges out and stands up as a flap. Test "the overlay is over it" by the overlay's facing against the probing
  ray, not against the arm's line: with the arm down, the top of the shoulder faces along the arm, like an armhole wall.
- Measure trunk sections for anything near the shoulders from the trunk's skin alone: sections that include the arm
  roots (made at rest, arms out) give a collar foot or a clearance that sticks out sideways when the arms come down.
- To find what's missing over a patch of skin, cast rays down onto it from above in the posed file and print which
  part each hits first. Crisp-edged red patches are holes between parts, not cloth sinking.

**Spring bones (VRM 0, three-vrm)**
- Hang skirt chains from just under the waist band, as VRoid's do. Chains from her hips' line pinned the cloth exactly
  where a striding thigh comes through.
- Size skirt colliders to the garment, not the limb: spheres on the hips, thighs and shins as big as the skirt's
  clearance round each leg at rest (so nothing bulges standing), never smaller than the leg. Leg-sized colliders
  never reach the chains, which sit on the cloth 10-20 cm out, and the leg went straight through. With that, 8 chains
  did as well as 12. VRM 0 lets each spring group keep off its own collider groups: the bells keep off spheres just
  outside the skirt, and the arms and fists.
- `base-clip.py` keys every bone, chains too: drop the chains' keys before simulating, or each update resets them.
- At a run (Sprint_Loop, Jog_Fwd_Loop: the knee lifted nearly level, a stride of over a metre) no chains close a
  floor-length skirt: the knee pushes between two chains and they part sideways. Slit it where the legs go, front and
  back up to the hips (side slits did nothing), the edges split but closed at rest, the chains turned so each slit
  falls between two and each side of it on its own chain: the legs then come out through the openings.
- Some leg will still show while walking: the trailing ankle under the back hem, a fist leading out of a bell. Those
  are how long skirts and hanging sleeves move; say so rather than tuning them away.

- Check a blueprint against Jan's original reference before fitting to it: the image model can redraw a design
  detail away (the bell dress's blueprint closed the reference's open neckline, and a whole refit followed it).
  Where they differ, the reference wins; ask.
- A part another part covered (a collar's foot over the top of the shoulders) leaves skin showing when removed:
  run the push-off-her-skin pass at rest too, not only in poses.

## Working rules from Jan

- Measure against the reference with a picture overlay before claiming a fit. "Looks close" isn't a fit.
- Send pictures often, and before/after pictures when a round of fixes is done.
- After two failed tries at one problem, stop tuning: search how others solve it, and tell Jan that you did.
- Don't touch Jan's live Blender (switch files, change scenes) without asking; use headless runs.
- `.blend` files and pictures stay under `art/source/3d/` (gitignored). Scripts go in `tools/blender/` and get a
  README section.
- Never commit API keys.
- Jan works on Windows: commands must also run in PowerShell.
