# Canyon kit handoff — 2026-12-05

Made the seven currently requested assets with the built-in image_gen tool, using all three reference images on every generation and revision. Final files are in `outputs/`.

| File | Export size | Content |
| --- | --- | --- |
| `strata.png` | 2048 × 1024 | Ochre/rust sandstone layers, fractures, chipped lips and hollows; face-on material |
| `strata-height.png` | 2048 × 1024 | Grayscale companion relief interpretation of that same face |
| `top-1.png` | 1024 × 1024 | Cracked pale sandstone |
| `top-2.png` | 1024 × 1024 | Dusty earth and small pebbles |
| `top-3.png` | 1024 × 1024 | Dry gold grass patches over earth |
| `rubble.png` | 4096 × 1024 | Eight rubble piles; 4 × 2 cells of 1024 × 512 |
| `scrub.png` | 2048 × 1024 | Four grass sizes, two bushes, two moss/stone patches; 4 × 2 cells of 512 × 512 |

Cliff chunks are retired by the updated brief. Rim dressing, flat rocks, and the older floor/top/scree tiles remain on hold as requested.

## Checks

- Inspected both strata maps and all three ground materials as 2 × 2 repeats. Previews are in `checks/*-2x2.png`. No strong hard seam at that review scale, but this is a visual tiling check, not proof of mathematically periodic pixels.
- Verified exact final image sizes. Material color tiles are opaque, the height export is grayscale, and the sprite sheets have real alpha transparency.
- Checked all sixteen sprite cells numerically: zero alpha on either side boundary, nonzero alpha at each cell's bottom baseline. No piece crosses a cell side. Placement coordinates and widths are in `outputs/placements.json`.
- Packed sprites at approximately 49 px/metre: rubble widths 196–392 px; grass widths 25–98 px; bushes and moss widths 74–98 px. The generous unused cell space is intentional. The runtime should halve this scale as the brief specifies.
- Visually compared color, brush finish and lit sprite facets with the canyon reference. Corrected both source sheets to give every piece safe clearance before packing. Detail contact sheets are in `checks/`; they enlarge the small exported sprites, so the smallest grass looks soft when enlarged.
- The old stacked-cliff-chunk check does not apply to the procedural-cliff revision.
- No runtime code was changed; these files are delivered for the material/sprite integration. No game-lighting or in-engine blending acceptance test was performed.

## Off-brief / limits to review

- The height map follows the albedo's main cracks, blocks and ledges, but is an image-generated relief interpretation. Fine details are not verified to match pixel for pixel, and it is not calibrated physical displacement. Test with a low relief strength before replacing the procedural relief.
- The strata tile retains tiny grass/moss details in a few cracks and local painted lip/undercut contrast. These are visible in the reference style but are less strictly neutral than an ideal bare-rock albedo. The ground variants also retain small-scale painted crevice contrast.
- Opposite borders are not pixel-identical. Mean absolute 8-bit border differences range from about 10–14 for the color tiles and 17–24 for the height map; the height map's vertical repeat deserves particular attention under strong relief lighting. See `checks/validation.json` for measurements. Do not treat the visual repeat review as an exact seamless-data certification.
- Some rubble backs are slanted/irregular rather than a straight wall contact; tuck their rear portions into the cliff when placing them.
- Generated originals were below the requested export sizes for strata and rubble, so those final exports include upscaling. Originals are preserved in `sources/`, including first sprite passes.

## Reproduction

`prompts.json` contains the full initial prompt set and reference paths; `revisions.json` contains the cell-clearance edits. Generation used built-in image_gen, not the API/CLI fallback. `export.cjs` only performs mechanical size conversion, grayscale export, alpha-bound cropping, cell packing and preview generation using the project's installed `sharp` dependency. Run from the repository root:

```powershell
node 'art/terrain/To paint/canyon-kit/export.cjs'
```

For alpha crop bounds, values at or below 8/255 are treated as nearly invisible background dust. Alpha within the selected crop is preserved. The export does not repaint or automatically heal texture seams.
