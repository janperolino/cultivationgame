# WM Codex job 1: the Border Wilds' overview and relief

From Claude (WM, 2026-12-11) for Codex. Jan starts this job. It is the first of the stylized world map's jobs (`docs/art-pipeline.md` § The stylized world map (WM)); the March row of regional tiles is job 2, written once this one is in.

Written here, not to the cross-agent comms folder, because that folder lives on Jan's main PC and this machine doesn't have it.

## What to make

Two paintings of the whole Border Wilds (`qm-bianhuang`), repainted from the atlas guide in the chosen stylized look, and the fit that lays them on the guide:

1. **The overview**: the faint painted chart, what the map shows far out. Style: `art/map/stylized-study/09-full-border-wilds-small-symbols.png` (prompt beside it): a flat hand-painted illustrated map, softly irregular colour areas, quiet surfaces, small restrained mountain and karst glyphs, woodland marks and ink-wash mist; not aerial scenery or 3D relief. No text, no labels, no place symbols, no roads (the game draws those).
2. **The relief**: the sculptural regional painting that shows faintly under the overview and carries the land between the chart and the detail tiles. Style: `art/map/stylized-study/06-full-border-wilds-regional-scale.png` (prompt beside it): broad rock planes, grouped woodland belts, karst clusters, mist in the low ground, warm light and cool shade, the region's enormous scale.

**Layout: the guide, not the study art.** Both are painted from `art/map/qm-bianhuang/guide.png` (1024×1536, each terrain a flat colour, sea `#0d1b2e`, the land beyond the region `#3b3b3b`, roads red, symbols for kinds of place; its frame in `guide.json`). The guide sets where the coasts, the Jade Strait and its islands, the rivers, the ranges, the karst, the grass and the forests are. The study art sets only the look. Don't warp the study art into place, and don't keep a river branch, coast or peak the study art invented. The old painting, `art/map/qm-bianhuang/painting.png`, is the land as A5 painted it, a second reference for what each terrain is.

Read `docs/art-direction.md` § The stylized map first: the look's rules, the three levels and the scale the painting must carry (60,000 li across, stone pillars by the hundred thousand under cloud, the Wall of Piled Bones 9,000 li long, the Stone Eyes' sinkholes holding towns). Tree and rock marks are symbolic groups, not single trees.

## The fit

GPT squashes and shifts what it is given. Fit each painting back to the guide with an affine (stretch, shift, at most a slight rotation; never a warp), by the sea and the land beyond, as `tools/map-fit.ts` does for A5's painting. `tools/map-registration-math.ts` has the matrix helpers (`fitAffine`, `compose`, `inverse`). The two layers must end in **one pixel grid**: either fit the relief onto the overview's grid and resample it there, or paint both on the guide's grid and resample both to the identity fit.

## What to hand back

- `art/map/qm-bianhuang/stylized/overview.png` and `art/map/qm-bianhuang/stylized/relief.png`, the same size, in the same grid.
- `art/map/qm-bianhuang/stylized.json` updated:
  - `space`: that grid's `W`, `H` and `fit` (guide pixel to that grid, `[a, b, c, d, e, f]`);
  - `overview.source` and `relief.source` pointing at the two new files;
  - the two stand-in tiles (`march`, `river-bend`) kept, their `crop`s carried into the new grid, so they still land where they did. Their crops are in the old grid now, whose fit from the guide is `[0.82687, 0, 0, 0.75, -1.36, 108]`: take each crop's corners through that fit's inverse to guide pixels, then through the new fit. On the guide's own grid that gives March about `x 349.9, y 624, 464.4 × 384` and River-Bend about `x 465.4, y 751.3, 174.5 × 144.3`;
  - the `note` changed to say the overview and relief are job 1's and the tiles still the study's.
- The prompts used, as `art/map/qm-bianhuang/stylized/overview-prompt.txt` and `relief-prompt.txt`.
- An overlay of each on the guide (the guide's sea and region edge drawn over the fitted painting), `art/map/qm-bianhuang/stylized/overview-check.png` and `relief-check.png`, and the fit's sea-mask overlap (IoU) before and after in a line of `art/map/qm-bianhuang/stylized/README.md`.
- Then run `npx tsx tools/map-stylized.ts qm-bianhuang` and `npm run art`. Leave `public/map/qm-bianhuang/stylized/` with the new overview and relief in it.

Don't touch the game's code, the atlas, the guide or `painting.png`. Don't commit: Claude checks and commits.

## How Claude will check it

- The overlays: every coast, the Jade Strait and its islands, the region's edge and the big rivers within a few guide pixels of the guide's; no land where the guide has sea, no invented rivers or coasts.
- The look against the study art and `docs/art-direction.md`: the overview reads as a chart, the relief as sculptural terrain at the region's scale, neither as texture noise or one repeated range.
- The game: `npm run capture` of the Map far out (key `0`), at the March and close at River-Bend, with the places and roads landing on the right ground and the stand-in tiles meeting the new layers without a seam. Shown to Jan.

A layer that fails comes back as a follow-up job saying what is wrong.
