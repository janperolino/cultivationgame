# Paused work: where the 3D lines stopped (2026-12-07)

On 2026-12-07 the hub archived its sessions: the terrain line (R5.10), the base body, the clothes and the hair. Their
work is in main, except the one branch named below. This page says what each left unfinished, so a fresh session
can pick it up. Read it with `plan.md`, which keeps the phases: since the plan audit (2026-12-07) every item below
has a box or a line there, under Status, The real-time line.

## Handover, 2026-12-09: shaders, terrain and the frame rate

Three sessions ran on 2026-12-08 and 2026-12-09. All their work is in main as of the merge `acbb5e6`, pushed, so it
can go on from another machine. Their full Log entries are in `plan.md` under the real-time line, dated 2026-12-08.
Below is where each stopped and what to continue. Where this section and the older ones below disagree, this one is
newer.

### Shaders and light (R5.10.7, begun, not ticked)

**Built:**
- Five figure looks on one MToon patch (`src/ui/realtime/fig3d/shade.ts`), switched with **L** in the fight: painted
  (the recommended one), cel, gouache, ink and before.
- The light by the hour (`src/ui/realtime/world3d/light.ts`, `core/sun.ts dayAtClock`): the fight is lit by the moment
  of the world day it began at. **K** moves the hour on, and `&hour=17` sets it. There are cloud shadows and god rays.
- The blank clay terrain lit through the same ramp, clouds and god rays (`a383503`).
- The figure's shadow cast upright, with no glide bank or tip (`0961a54`).
- Off the canyon, figures are drawn as tiles. The robes there were being flung up; they're fixed (`bda7d31`): a
  figure's bones are put back after its tile's flat shadow pass.
- Flight, done out of this phase's scope at Jan's call: a glide with heading and speed, coasting, a straight brake,
  banking, wind streaks, the camera easing back with speed, and climbing early before high ground.

**To continue:**
- **Jan picks the figure look** (L) and judges the hours (K). Noon is still the palest hour. The phase stays unticked
  until then.
- **Flight's feel was never checked by hand**, because the hidden preview pane ran too few frames. Jan plays it.
- **The style direction.** From Jan's concept images, he leans to the high-contrast, gritty look: deep warm-brown
  shadows, colour drained in the shade, hard lit edges, grime in cracks, darkened corners. The soft pastel look with
  violet shadows is the other way. Each maps to a control:
  - contrast and shadow colour: the setup's ramp and grade
  - colour in the shade: a saturation setting in the ramp
  - hard edges: an edge-highlight pass, not built
  - grime: ambient occlusion, not built
  - grit: the painted textures
  - framing: a vignette in the grade

  The session suggested making paired test images where only the style changes, so mood, biome and time of day stay
  out of the comparison.
- **The canyon's materials** come from its own reference, not concept 1's snow-white:
  - the references: `art/terrain/To paint/canyon-190m/` and the atlas entry for the red badlands
  - tops: dry ochre earth, tufts of dry grass and stones
  - faces: red-brown rock in horizontal bands

  Textures come back **one at a time** on the blank clay (Jan: shapes first). `&painted` still shows the old textured
  look.

### Terrain (R5.10.12 and R5.10.13 ticked, still being added to)

**Built:**
- **The hybrid ground:** rolling ground with rock models stamped into the rules' heights (`src/core/realtime/hybrid.ts`,
  `src/content/realtimeHybrid.ts`, `src/ui/realtime/world3d/hybrid.ts`; footprints from `npm run props:footprints`).
  It's on in the dev fight, and `&kit` lays the old tier kit.
- **The canyon at a grand scale:** giants, a backdrop of peaks past the edge, rock in groups rather than sprinkled, and
  about 66 m of open floor in the middle.
- **Rocks:** every steep place is under rock. Thick, lumpy pillars, some toppled into drums, are made by rule in
  Blender (`tools/blender/make-rocks.py`). Jan's Tripo pieces were smoothed (`tools/blender/smooth-props.py`, which
  replaced `decimate-props.py`). Rock breaks and crumbles.
- **Movement and aim:** the body's whole circle stops at rock, with a 0.55 m pad. Feet walk a smoothed top on each
  rock and step up ledges to 1.3 m with a small bounce (`c9cc799`). The cursor moves up a steep face to ground you can
  stand on.
- **Look and assets:** the terrain is blank clay by Jan's call. The free CC0 packs, with credits, are in `art/free/`:
  KayKit forest, the Quaternius Stylized Nature MegaKit, Ultimate Stylized Nature part 1 and the watercolor terrain
  textures. Their geometry-only copies are in `public/kit/dress/`.
- **Stats:** `sim/hybrid-stats.ts` measures the ground. It's committed but has never been run.

**To continue:**
- **Jan plays the step-up and bounce.** Nobody has seen it live; it was checked by test and by 200 simulated walkers
  only.
- **The walls and mesas still use the old Tripo pieces.** The session's advice is to generate new pieces in Tripo, each
  piece separately rather than one big model split up, which fixes the repetition and the crumpled look of stretched
  rock. Jan is low on Tripo credits, so the Blender rule-made pillars are the stopgap.
- **The grand-terrain plan:**
  - a few huge landmarks, everything else in clusters with open ground between, a giant backdrop past the arena
  - each terrain a real landform made much bigger than life ("grand cultivation versions"; Jan: not believable, the
    sense of scale is what matters)
  - the session's reference table: Zhangjiajie's pillars, Danxia's banded rock, and others

  The canyon has a first pass; the other kinds are R5.10.14.
- **Textures one at a time**, with the shader session's material notes above.

### Effects into 3D (R5.11, begun, not ticked; R5.11a and R5.11b boxed)

**Built** (same branch, after the frame-rate work):
- The ground's wet, char and ash marks drawn by the ground's own shader (`world3d/marks.ts`): approved.
- The fire as 3D flame tongues (`world3d/tongues.ts`, `flames.ts`), the default, `&fire=chunks` the earlier cards. Jan: still bad, settled for now.
- Kindling Ring in 3D, in chunks (`world3d/arts.ts`): Jan finds it too low-poly.
- A VFX study and a converter guide (`docs/mockups/r5-11-vfx-study.md`, `r5-11-vfx-port-guide.md`), both marked.

**To continue:** R5.11a, the VFX study redone, in a fresh session (plan.md lists what it starts from: real 3D, the camera, Jan's references first, pilots judged moving); then R5.11b, the technique converter.

### Frame rate (R5.10.8, begun, not ticked; R5.10.15 boxed)

**Built**, measured live in Edge on Jan's GTX 1650 laptop:
- **The skirmish frame:** about 90 ms down to about 43 ms, with nothing changed on screen.
- **The opening 16-fighter brawl:** about 4 fps at first. Cloth springs are now capped at two steps a frame, fire
  stains are throttled on rock changes, and the counter starts with the fight. That gave 8–9 fps. Then every figure
  is drawn once under the loading screen, to warm its shaders, so the worst first frame fell from 507 to 97 ms and the
  brawl now runs at 12–17 fps. Once the fight thins out, it runs at about 29–34 fps.
- **Shared skeletons:** a figure's garment meshes now share one skeleton.
- **All 21 effect kinds** are listed with their files, triggers and costs in `docs/mockups/r5-10-8-effects.md`.

**To continue:**
- **A stall of about 375 ms, about 6 s into the fight.** No shader is built then. The suspects are an effect's first
  use, or the rock-depth refresh, which reads back an 8 MB depth picture and loops over 2 million pixels on the main
  thread after a rock changes.
- **The cheap effect fixes**, which were pending Jan's go-ahead, in the session's order:
  - the depth check of every effect triangle against every fighter and shot, every frame
  - the particles: 1,000–2,500 in a brawl
  - technique shapes rebuilt every frame (Iron Edge, Waxing Moon, Blood Needle, Iron Fist)
  - the 2D rocks still rebuilt while the 3D fight hides them
  - Kindling Ring's fire columns
- **R5.10.15, the figures made cheap to draw.** The 16-figure skirmish is CPU-bound at about 35–43 ms against R5.6's
  budget of about 9 ms. The plan:
  - step the spring bones of far or small figures less often (about a third of the cost)
  - merge a figure's garment parts and atlas their materials, so a figure is two or three draws, not 9–13 meshes
    drawn three times each

  Jan likes the cloth physics, so keep it.
- **Measure only in a visible window.** The hidden preview pane throttles, and its numbers mean nothing. The session
  left Edge windows titled "Severed Heaven" running the fight; close them before measuring.

## Terrain: the fight drawn in 3D (R5.10)

**The full list is `docs/mockups/r5-10-open.md`.** Merged into main as `a71d5d2`: the canyon kit (R5.10.1), the kit's
look study and model sheets, the arena editor (R5.10.6) and the terrace study. In short:

- **Nobody has looked at the merged fight in a visible window.** Open `?rt&f3d&dummy&ground=canyon&foes=8&allies=7`.
  Check the figures (now R5.8's and VRM 1.0) stand right on the kit, then read the frame counter (`world`, `kit`,
  `3D`) against R5.6's budget of about 9 ms for 16 figures. The zoomed-in lag and the hitch on steps were never
  profiled.
- **The live figures skip R5.8's paint filter**, because it runs over tiles and live figures have none. Check how a
  live figure reads beside the tiled ones.
- **The kit's look is Jan's call, still pending** (`r5-10-1-kit-look.md`, six steps): take A as the paint, column
  pieces, diagonal pieces or diagonal rules (a `src/core` change), dressing by rule, the light raised to the
  painting's key, ledges.
- **The terrace layout isn't wired into the ground** (`r5-10-terraces.md`, `src/core/realtime/terraces.ts`). It needs
  slope cells, slope pieces and `terraceLayout` in place of the canyon plan. Still open: the tier height (3 m or 4 m),
  the stumps' shape, a butte on the upland.
- **The arena editor:**
  - A stroke rebuilds the whole kit (about 350 ms), so drags step.
  - Start spots aren't kept clear on hand-made arenas.
  - The scrub and rubble brushes wait on the doodads.
- **Jan's pieces and Codex's textures:**
  - The wall, corner and column pieces are still to judge against the stand-ins, and the Tripo pieces' feet need a
    finer trim.
  - The ground smears at the duel's zoom.
  - A warmer, grassier top tile and a cooler floor tile were asked for.
- **R5.10.2 to R5.10.5** (highlands, forest, field, pass, village) wait on all of the above.
- **Boxed since** (the plan audit, 2026-12-07): the look in a visible window and the frame time are R5.10.8, the
  kit's shapes R5.10.9, the terrace layout R5.10.10 and the editor's leftovers R5.10.11; the paint and the light are
  R5.10.7's.

## The base body (Blender)

The female and male bases are in `art/source/3d/base/` (gitignored, local only; `basebody-f.blend` is the main file)
and in the game as `public/fig3d/basebody-f.vrm` and `basebody-m.vrm`. Their underlay pictures for garments are in
`art/source/3d/garments/silhouettes-f/` and `silhouettes-m/`. Unfinished:

- **Build sliders** (muscle, weight, bust, hips as shape keys) were offered and never made. The VRM 1.0 converter
  carries shape keys through, so nothing blocks them.
- **The male has nothing to wear.** No garment or hair is made for `basebody-m` yet.

## Clothes and hair

In main: the black-and-gold robe, the pink robe (the bell dress, Robe 1 and the white dress archived on 2026-12-07,
`tools/blender/archive/README.md`), and three
hairstyles plus the half-up bun, all VRM 1.0 in `public/fig3d/`. The outfit sheets and reference photos are in
`art/source/3d/garments/designs/`. Unfinished:

- **The black-and-gold robe lets her legs through the skirt at a sprint** (the knee out the front, the heel out the
  back), and its hem bunches over her feet in the wide stance. Two spring fixes failed. The clothes session
  recommended weighting each skirt panel to the thigh and shin like wide trousers, with springs only on the hem (how
  VRoid builds long skirts). VRM 1.0's capsules, per-joint settings and joint limits are now possible but untried.
  Since then (2026-12-07) Jan's call is skirt bones baked into the clips (R5.20), after he redoes the outfits for
  them; the cloth solver (R5.13) is parked half-built as the fallback.
- **R5.12, the garment bind, is in main and ticked.** `r5-12-garment-bind` holds one commit past main (6fccb2d:
  garment-fit sizes a sleeveless gown by its collar; garment-export unhides what it exports).
- **The Blender spring check (`tools/blender/garment-spring-check.py`) still predicts VRM 0 springs.** It only
  matters if clothes stay on spring bones rather than the solver.
- **Hair 3's long side locks press into her chest.**
- **The Figure menu** (switch bodies, garments and hairs in the 3D gallery) was built but left unmerged, as Jan chose:
  branch `experimental/clothes-figure-menu`. It shows one item at a time; a hair with a dress needs the gallery to
  dress her piece by piece.

## Branches kept

- `r5-12-garment-bind`: R5.12, in main but for its last commit (6fccb2d).
- `r5-13-cloth-solver`: R5.13, half-built (the solver runs on the red gown in the gallery). Parked as the fallback.
- `r5-16-skirt-bones`: R5.16, begun (skirt chains on thigh constraints, a headless skirt check, and the garment
  skill's notes on how anime games rig long skirts). Parked: R5.20 bakes the same bones into the clips.
- `experimental/clothes-figure-menu`: the gallery's Figure menu.
- `experimental/r5-8-base-figure`: the MakeHuman/MPFB bases (superseded by the Tripo bases).
- `exp/canyon-terrain-gen`: the terrace study's branch (its work is in main).
- `codex/four-rig-study`: Codex's four-facing rig study.
