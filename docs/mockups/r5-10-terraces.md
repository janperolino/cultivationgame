# The canyon laid out as terrace bands (2026-12-06)

Jan, of the kit's look study: the pieces got better, but "it still doesnt fix the terrain gen". The painted arena
(`art/terrain/To paint/canyon-190m/outputs/canyon-190m.png`) has three to five thin bands stacked roughly parallel
across the arena's width, a broad open floor with a handful of stumps, and a rolling upland in front with no cliffs.
Today's layout scatters plateau blobs, stubs, lone pillars and square mesas (`model-sheets.md`, "what the painting
still has").

## How others get banded ground

- **Terracing a smooth field** (the terrain tools). Gaea's Terrace node (count, uniformity, steepness) and
  FractalTerraces (spacing, octaves, intensity, shape) step a height field; World Machine's Terrace device does the
  same within a height band chosen by a mask; Houdini's HeightField Terrace takes a min and max height and either a
  step size with a random step or an exact number of terraces, and splits the result into flat (mesa) and vertical
  (cliff) layers. Every ledge is a contour of one field, so the bands are parallel by construction.
- **Domain warping** (Inigo Quilez) bends that field: sample the noise at a point pushed by more noise, which gives the
  long wandering curves without the bands crossing.
- **Contour cliffs from tiles** (Boris the Brave's Planet, marching squares over a height grid): neighbours one
  level apart take a slope tile, two or more a cliff tile, so a grid can hold both cliffs and walkable slopes.
- **Arena readability** (Diablo III's art talk; level design for melee combat): open space to fight in, with the
  height at the edges as landmarks, not scattered through the fighting ground.
- Other ways weighed: ledge lines drawn one by one (today's, and the bands done by hand), hand-made arenas in the
  editor (R5.10.6: exact, but each one is Jan's time), a few authored templates varied by seed (readable, repeats
  fast), erosion simulation (gullies, not ledges).

Recommended and taken (Jan: "just stay with the bands then. and yeah slopes"): the terraced field.

## The study

`src/core/realtime/terraces.ts` lays it out from the seed on its own stream (`realtime/terraces/<seed>`), its shape
as data (`RT_TERRACES` in `src/content/realtimeGround.ts`):

- The field is the warped distance from a floor line that wanders across the width. The floor is open ground, 30% of
  the arena's depth, with the duel's starts on it.
- North of it, five bands. Each band's ledge depth is rolled (4 to 10 m, deeper further up) and its wall rolled
  (5 to 10 m, rounded to whole tiers). Each ledge line has its own wobble, long and short, so bands pinch and now and
  then two meet as one taller wall.
- South of it, the upland: a slope, 8 m at most over a 16 m rise, rolling, its foot running out in spurs toward the
  floor. It is not a tier: the study holds it as a height at each kit cell's corners, a slope between them.
- Four to six stumps on the floor, 20 m apart, clear of the starts, one or two tiers, breakable (the kit's blocks).

The bands go through the kit's `snapKit` unchanged (median, majority vote, small patches merged), so the walls and
collision come from the one grid, and the stumps become the kit's blocks.

`tools/look-study/terraces-dump.ts` dumps today's layout and the bands at 0.25 m; `tools/look-study/terraces-render.py`
draws them at the painting's 40° view in flat colours (sun upper left, cast shadows, strata, mist), shapes only.

![board](r5-10-terraces/board.webp)

`r5-10-terraces/board.webp`: the painting, today's layout, and the bands at 3 m tiers (three seeds) and at 4 m.

## What the build needs (the rules change)

- **Slopes in the rules.** A kit cell either holds a tier or is a slope cell with four corner heights; `groundAt`
  reads the bilinear height on a slope cell, bodies walk it (no leap), and the climb, leap and fall numbers read the
  slope. Collision still comes from the one grid: a slope cell beside a tier more than its corner height below is a
  wall as now.
- **Slope pieces** in the kit's view (Planet's rule: one step apart is a slope, more is a cliff); Jan is making
  slope reference pictures in Tripo.
- **The canyon plan replaced** by `terraceLayout` in `makeGround`, the old plan kept behind a switch until Jan has
  played it. The arena editor (R5.10.6, its own branch) seeds from this layout once both are in.
- Open: the tier (3 m reads nearest the painting with walls of two or three tiers; 4 m keeps today's pieces at size),
  the stumps' shape (today the kit's square blocks), a butte on the upland as the painting has.
