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

- ~~Nothing breaks yet.~~ Done later the same day: see "The canyon's terraces, stacked from rock, and rock that
  breaks" below.
- **The trees are the rules' own faceted stand-ins** (`things.ts`). Quaternius' pines and twisted trees are in
  `art/free/`, waiting on a material that keeps a model's own colours (R5.10.7) and on the twisted trees being
  decimated.
- **The floor is open and bare between the rocks.** The next layers are grass, scrub and small stones, as cards or
  models, on the rolling ground's swells and at the rocks' feet.
- **R5.4's talk starts from here.** Slopes are walked, a butte is a wall where it is steep, and a ledge is leapt.
- **The arena editor (R5.10.11)** still paints tiers. For the hybrid it would paint the ground's height and place
  models.
- **The other kinds (R5.10.14)** are entries in `RT_HYBRID`, from the same models and the packs in `art/free/`.

## The canyon's terraces, stacked from rock, and rock that breaks (2026-12-08, later)

Jan: "Now try to recreate the canyon kind of terrain by stacking the rocks on top of each other", then "We can still make
rocks break too. Each one will have its own hp based on size and type", and "make the asset split and crumble when
they run out of hp".

![The terraces](r5-10-13-hybrid/terraces-wide.webp)

![A wall rock crumbling: its shards tumbling off the face onto the floor](r5-10-13-hybrid/crumble.webp)

- **The terraces.** An open floor runs along the map's middle, holding the starts. On each side the ground steps up in
  bands: four steps north, two south, ledges 7–13 m deep, steps 4–8 m high. Each step's line wanders with two swells,
  and every 75 m or so a step is a ramp, a way up on foot. Along each step's line stand rows of rock, overlapping
  (each the next's 0.35–0.55 of its width on), stacked to the step's height in rows of up to 6.5 m. Each row is set
  back on the one under it, and the top row rises up to 1.6 m past the ledge above, breaking its lip. This is data:
  `walls` in `src/content/realtimeHybrid.ts`, laid by `stepsOf`, `groundOf` and `layoutHybrid` in
  `src/core/realtime/hybrid.ts`.
- **How it reads.** It took three tries and a look-up:
  1. KayKit's mounds set behind each step read as a row of beads on a dune.
  2. Bigger pieces in the same place read as smooth humps, and the ground's bare steps showed between them. This try
     also doubled the triangles.
  3. The look-up (heightmap ground with rock models covering every steep part, overlapping so most of each is hidden:
     [Survival Kids](https://unity.com/blog/level-layout-and-terrain-workflows-in-survival-kids),
     [gamedev.net](https://gamedev.net/forums/topic/686150-non-heightmap-terrain/5331419)) changed the placing. The
     ground's step now climbs over 2.5 m behind its line, and the rocks stand forward, their faces 0.8 m in front of
     it, so the step is inside them.

  Only Jan's Tripo terrace and buttes read as bedded cliff. KayKit's bevelled blocks at a cliff's size are smooth humps.
  So the faces are Tripo only, as light copies decimated to about 1,500 triangles from about 11,700
  (`tools/blender/decimate-props.py`, `public/kit/dress/T_*`).
- **Breaking.** Every placed model but the map's edge is a chunk of the rules' rock. Its integrity is its own volume
  (from its footprint, `propVolume`) × the ground's rock × its kind's toughness (`RT_PROP_TOUGH`): sandstone stacks 1,
  round boulders 1.6, blocks 1.2, Quaternius' rocks 1.4, the Tripo pieces 0.8. A rock stacked on another (one rising
  into its foot, under its own middle) is held by it and comes down when it breaks. The old rule that a thin chunk left
  standing alone crumbles doesn't apply to models: it brought a whole wall down along its length from one rock.
- **The crumble** (`world3d/hybrid.ts`). A broken model leaves its sector's mesh. Its triangles are gathered round 4 to
  9 seeds into shards that fly out and up, tumble, land on whatever ground is under them now (off a ledge onto the
  floor), lie a moment and sink away. A few small stones are left where it stood.
- **Tests:** nine in `hybrid.test.ts`, the terraces, breaking and stacking among them.
- **Cost:** about 810 models and 695k triangles. With 16 fighters in the hidden pane: world 16.5 ms, 3D 40.5 ms,
  relative only.

**Left:**
- The rocks show no cracks before they break.
- A broken wall rock bares the ground's slope behind it as plain clay.
- Pebbles smaller than a rules cell (0.85 m) aren't stamped, so they can't be hit.
- The faces are three Tripo pieces repeated. More bedded pieces (Jan's model sheets 1 and 2) would vary them.

## At a canyon's scale, rock on what can't be walked, and the cursor (2026-12-08, later still)

Jan, after playing it: "the scale is still a little small tbh. The elevation doesnt feel grand enough and it feels too
simple. Some trees are taller than the mountains/canyons", "there are slopes that are unwalkable up. They should have
rocks then, to especially signify that they are unwalkable", "And genuinely, up the scale bro", and "fix the elevation
targeting of the cursor. I think it hinged on the fixed heights before. Now its a little worse."

![The canyon at its new scale](r5-10-13-hybrid/grand-wide.webp)

![A fighter under the north cliffs](r5-10-13-hybrid/grand-close.webp)

- **Scale.**
  - Steps are 10–18 m now (they were 4–8), with ledges 13–20 m deep, three north and two south. The north rises
    some 40 m over the floor.
  - The face rows stand up to 10 m each and rise up to 3.5 m past the ledge above.
  - The rim is 35–70 m (the peak is 110 m), lone buttes 14–30 m, stacks 8–18 m, boulders 2–5 m.
  - Ramps are 10 m wide and 26 m long, so 18 m rises under the steep rule. With fewer, bigger rocks the triangles hold
    (about 760 models, 920k).
- **The trees.** A pine is 11 m, under any step. The ancient trees (45 m) are left off the hybrid.
- **Rock on what can't be walked** (`walls.cover`, `coverSteep`). After everything else is placed, the ground is
  walked at 1 m. Anywhere steeper than the steep rule that no rock covers by half a metre gets a Tripo rock, as tall as
  the drop across it plus 1.5 m, facing down its slope, 3.5 m at least from the next one. That covers a ramp's sides
  and the gaps a row leaves. About 260 of them on a canyon, and 89% of the steep ground is under rock. The rest is at
  rocks' edges, where a rock's surface comes down to the ground.
- **The cursor** (`standable` in `scene.ts`). On the tiers, a wall was one line, so the cursor found either a top or a
  foot. On the hybrid, rock faces and the ground's climbs run over metres, so it often landed partway up a face, at a
  height nobody stands at, and a movement art aimed there went to that height. Now a point too steep to stand on moves
  up its face, within 6 m, to the first ground that can be stood on. In one view, 57% of cursor positions landed on
  steep ground before and 8% now. The rest are bumps on rock tops.
- **A cost found and cut.** The rules' integrity pass asked every rock layer under every cell of every model (about
  800 × 1,000 × 800), and laying a canyon took several seconds. Models take their volume from their footprints, so
  they skip it: about a second a ground now.
- **A trap for later:** a function put between `import` lines is dropped by the dev server's transform (the cursor's
  helper vanished until it moved below the imports).

**Tests:** eleven in `hybrid.test.ts`. The new ones check that steep ground is covered and that the cliffs stand over
the trees. The tests now lay the dev fight's 95 m canyon.

## Less repetitive, from the same few pieces, and collisions again (2026-12-08, latest)

Jan: "now its looking repetitive. It also might just be we dont hve enough assets. Look for a fix temporarily ... Refer
to mystical terrain/references. Or real life terrain but more exaggerted", "fix collisions. Player can clip through
again. Remember that the player is a leaning more than the camera", and "lets just drop the floating rocks for now".

![Varied: each step its own character, a stone pillar](r5-10-13-hybrid/varied-wide.webp)

![Closer: the north walls](r5-10-13-hybrid/varied-close.webp)

- **Every rock its own.** A placed model is stretched across and deep on its own (each way from its layer's range,
  0.8–1.35 for the walls) and mirrored half the time. A model's scale is now three numbers (`s` up, `sx` and `sz`), read
  the same by the rules' stamp, its volume and the view.
- **Each step its own character** (`walls.styles`), after the landforms xianxia draws on:
  - *bedded*, Danxia's long layered walls (Zhangye, Langshan), mostly the terrace piece;
  - *buttressed*, broad and stepped, now and then a short spire;
  - *spired*, a crown of narrow towers rising 8–22 m past the lip, after Zhangjiajie.
- **Stone pillars** (a `pillars` layer, after Zhangjiajie's Wulingyuan): KayKit's layered stacks drawn up thin
  (0.4–0.65 of their width), 24–52 m tall, on the ledges and at the edge, with rubble at their feet.
- **Floating rocks:** dropped, by Jan's call (no assets or effects for them yet).
- **Collisions.** On the hybrid the rules tested only the ground under a body's middle, so up to half a body stood in
  rock, and the figure leans up to 0.4 m into its way with its sword out. Now the body's whole circle is stopped by
  rock, as the kit's walls do (`bodyOut`), padded by `RT_GROUND.rockPad` (0.55 m) for the lean, the sword and the
  footprint's half-cell. The walker test checks it stops with no rock taller than a step within its radius and pad.
- **What it can't fix:** the light Tripo copies, stretched to a cliff's size, show their decimation as big angular facets
  up close. More pieces, or less-decimated ones for the faces nearest the floor, are the real fix (Jan's assets, later).
- **More open space in the middle** (Jan: "Leave more open space in the middle for this terrain"). The floor is now 30%
  of the map's half width each side of its middle line (about 66 m across, from about 40). The lone buttes, stacks and
  boulders keep off it (`from` 0.4, 0.35 and 0.2).

![The open middle](r5-10-13-hybrid/open-middle.webp)
