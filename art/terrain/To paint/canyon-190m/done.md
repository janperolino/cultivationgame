# Canyon 190 m — painting handoff

Generated December 5, 2026 with the built-in image_gen tool. All 28 requested paintings are saved in this worktree. This is an art handoff with known registration and overlap drift; it is not certified as an exact, seamless match to the blockout.

## Made

- `outputs/canyon-190m.png`: intact master.
- `outputs/canyon-190m-broken.png`: shattered-rock master.
- `outputs/tiles/r1c1.png` through `r5c4.png`: all 20 detailed intact tiles.
- `outputs/tiles/{r3c1,r3c2,r3c3,r3c4,r4c2,r4c3}-broken.png`: all six requested broken tiles.
- `tiles/`: regenerated blockout, intact-master and broken-master crops, plus `tiles.json`, using the supplied cutter. The runtime had no `npx` command, so the equivalent `node node_modules/tsx/dist/cli.mjs tools/arena-tiles.ts canyon-190m` was used.
- `outputs/prompts.json`: exact generation prompts, correction prompt, and output provenance.
- `inspect.cjs`: repeatable asset inspection script; run `node "art/terrain/To paint/canyon-190m/inspect.cjs" qa` from this worktree.

Both style references were supplied to every generation. Each tile used an independent generation call with explicit local references; separate user-visible chats were not created. No game source or runtime integration was changed.

## Dimensions check

PASS: all 28 paintings are PNGs at exactly 1536 × 1024. See `outputs/qa/validation.json` for the per-file results.

## Blockout overlay check

Half-opacity overlays were generated for every painting in `outputs/qa/overlays/`. The masters and tile contact sheets were visually inspected. Major terraces, central floor rocks and the foreground mesa retain their general placement. Fine cliff-top and cliff-foot contours, rock silhouettes, shadow boundaries and scattered surface details are reinterpreted in places; the hard requirement that every shape remain exactly fixed is not fully satisfied.

The master also treats the broad bottom foreground wall and the large right foreground face as nearly black rather than giving them the layered rock detail of the interior cliffs. This carries into their tile crops. Side bands remain dark.

## Neighbour overlap check

All 31 immediately neighbouring intact-tile pairs were compared at their actual coordinates from `tiles.json`. See `outputs/qa/overlap-pairs.png` and the per-pair measurements in `validation.json`. Their shared landforms broadly correspond, but grass tufts, stones, cracks, mist and some edge contours differ. The average absolute channel difference across the pair means is 16.51 on a 0–255 scale; this is a diagnostic, not a pass threshold or proof of geometric registration.

The largest differences are `r4c2` / `r5c2` (21.75), `r4c1` / `r5c1` (21.72), `r3c4` / `r4c4` (20.57), `r3c1` / `r4c1` (20.44), and `r4c1` / `r4c2` (20.25). Some row transitions are visible in the unblended assembly. These tiles need seam fitting/blending or further targeted repainting before claiming a seamless close-up ground surface. The current preview uses opaque overlapping placement, not a finished blend.

## Broken-state check

The requested rocks have fractures, pale exposed faces, rubble and nearby disturbed earth. The first `r3c1-broken` generation incorrectly fractured the connected foreground terrace; a targeted image_gen correction restored that terrace and the corrected result is the saved deliverable. Some small details away from damage still change between intact and broken paintings. Broken-state overlap equality has not been numerically certified. The mesa extends into the bottom row; only the six variants requested in request.md were generated, so a future runtime state switch should check that boundary explicitly.

## Review files

- `outputs/qa/assembled-preview.png`: intact tile assembly at the specified coordinates, downsampled for review.
- `outputs/qa/intact-contact.png`: all 20 intact tiles, with their overlaps still present in each cell.
- `outputs/qa/overlay-contact.png`: all intact tiles over their blockouts at half opacity.
- `outputs/qa/broken-review.png`: the six broken variants in their grid positions.
- `outputs/qa/master-overlay.png` and `broken-master-overlay.png`: master registration previews.

The supplied request says the masters are discovered automatically by the dev fight. Their exact filenames are in place, but the live fight was not launched or visually tested. Tile runtime integration remains the separate session described in request.md.
