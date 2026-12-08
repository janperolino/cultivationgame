# R5.10.13 The hybrid ground: rolling ground, models as the height (2026-12-08)

Jan: "what do you think about just abandoning the layered heights and just using the hybrid properly, while we use
assets for mountains and stuff like that?", then "Okay lets do that ... just do it all here".

![The tier kit and the hybrid, the same seed and view](r5-10-13-hybrid/board-wide.webp)

![The hybrid, closer](r5-10-13-hybrid/hybrid-close.webp)

The stills are from the hidden pane. The view is `?rt&f3d&dummy&ground=canyon&tilt=40`, with `&kit` for the left
picture. The fighter stands at (−6, 10) for the wide view and (−6, 22) for the close one.

## Why

Snapping the ground to 4 m tiers caused the grid stairs, the masonry look and the ruler-straight lips. Every box
after R5.10.1 worked around that: the column look, the diagonal pieces, the terrace bands, and R5.10.12's dressing,
which couldn't stand in front of a wall. Shipped open worlds (Genshin, Breath of the Wild, Diablo IV outdoors) build
the other way round: smooth ground you walk, with rock models sunk into it and overlapping.

## How it works

- **Rolling ground.** Two octaves of smooth value noise, up to 3 m high in swells about 34 m across. It's held level
  within 6 m of each start and laid as one solid rock layer. The rules already walk a fine height grid: a rise of
  more than a step (`RT_GROUND.step`, 0.55 m) is a wall, and so is a slope steeper than `steep` (0.9). So slopes need
  no new movement code. The kit's grid is off on this ground (`g.kit` unset).
- **Models as the height.** `src/content/realtimeHybrid.ts` holds the canyon's layers, biggest first:
  - the **rim**: big masses at the map's edge, overlapping;
  - **buttes**: Jan's Tripo buttes and terraces, 7–16 m;
  - **stacks**: KayKit's stepped stacks, 4–9 m;
  - **boulders**;
  - **stones**.

  Each layer has its own band of the map, density, height range, gap, distance from the starts and sink, plus a heap
  of smaller models round each foot. `src/core/realtime/hybrid.ts` places them, one seeded stream per layer. Each model
  is scaled evenly to its height, so it keeps its own shape.
- **Solid where drawn.** `tools/prop-footprints.mjs` (`npm run props:footprints`) reads every glTF in `public/kit/dress/`
  and `public/kit/tripo/`. For each one it writes the highest its surface stands over a 32 × 32 grid to
  `src/content/realtimeFootprints.ts`. `makeGround` stamps each placed model into the heights through that footprint,
  turned and scaled as the view draws it. So a body stops at the rock as drawn, stands on a flat top, and can leap a
  ledge lower than a leap.
- **Drawn** by `world3d/hybrid.ts`. The floor is drawn from the rolling ground, in quads two rules cells across. Each
  model is set through the kit's own `putPiece`, merged a sector a mesh, in the clay (or the painted look under
  `&painted`).
- **What else changed:** the rules' own boulders, stones and stone spires aren't placed on this ground, since the
  models are the rock. Trees still are.
- **Switches:** `&kit` lays the tier kit as before, with R5.10.12's dressing. `&cliffs=r57` lays R5.7's layout. The
  switch lives in `CANYON_SHAPE.hybrid`, which is off in the rules by default and on in the dev fight. So the sims and
  tests that want the kit keep it.

**Tests** (`hybrid.test.ts`, six of them):
- the same layout from the same seed;
- slopes a body can walk;
- every model's stamp is the rules' rock under it;
- the starts are on even ground and clear of every model;
- a fighter walked into a butte stops at it and never stands inside the rock;
- the kit still lays with the switch off.

**Cost**, in the hidden pane, so relative only: about 740 models and 440k triangles on a 190 m canyon, against the
kit's 11,200 pieces and 1.55M. With 16 fighters, the world drew in 22.7 ms against the kit's 20.8–23.2 earlier,
within the noise. The 3D draw was 25.2 ms against 31–37. R5.10.8 still measures it in a visible window.

## Left

- **Nothing breaks yet.** The models are solid. The kit's mesas broke block by block. Breakable rock on the hybrid
  could have a model's footprint cut into chunks, or a model swapped for its cracked and rubble states (model sheet 3).
- **The trees are the rules' own faceted stand-ins** (`things.ts`). Quaternius' pines and twisted trees are in
  `art/free/`, waiting on a material that keeps a model's own colours (R5.10.7) and on the twisted trees being
  decimated.
- **The floor is open and bare between the rocks.** The next layers are grass, scrub and small stones, as cards or
  models, on the rolling ground's swells and at the rocks' feet.
- **R5.4's talk starts from here.** Slopes are walked, a butte is a wall where it is steep, and a ledge is leapt.
- **The arena editor (R5.10.11)** still paints tiers. For the hybrid it would paint the ground's height and place
  models.
- **The other kinds (R5.10.14)** are entries in `RT_HYBRID`, from the same models and the packs in `art/free/`.
