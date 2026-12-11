# Seeded painted village preview

Open `/docs/mockups/pcg-village.html?seed=reedwater` through Vite.

Use **Reroll village** to generate a new seed, enter any seed and press **Generate**, or compare the three preset seeds. **Previous seed** restores the last layout, and **Copy seed link** copies a reproducible URL. Drag to pan, scroll to zoom, and click a building to inspect it. The optional lot and road overlay shows the underlying layout.

This is an actual deterministic layout generator, not a gallery of generated village pictures. A seed controls the river course and bank, a crossroads/riverside/hamlet road pattern, the shared square, building lots and variants, field shapes, tree clusters, rocks, and a bridge aligned to the river. Homes avoid water, main roads, neighboring lots and the square. Inn, shrine, granary, well and market are placed as functional landmarks. Residents are an illustrative estimate from household count.

The painted valley backdrop is shared between seeds. The distant ridge and the framing forests are fixed artwork; the river, settlement, fields and added vegetation are regenerated. This prototype tests modular 2D assembly, rather than generating a unique seamless painting or an entirely new region on every reroll. The water, roads, bridge and fields are procedural brushwork, and may still benefit from more dedicated painted assets. It is separate from game saves and the world atlas.

Generation lives in `src/dev/village-preview/generate.ts`; the Canvas renderer is `docs/mockups/pcg-village.ts`. Automated checks cover seed reproducibility, changed geometry across seeds, minimum household count, essential landmarks, dry lots, non-overlap, road access and bridge registration across 18 seed cases.

Artwork was generated once with the **built-in imagegen tool**, using the River-Bend painting as a style reference. There are no image-generation requests when the user rerolls. The original generated outputs are retained in the Codex generated-images directory; copies consumed by this project are:

- [16-piece transparent atlas](../../output/imagegen/pcg-village/village-atlas.png)
- [Empty valley painting](../../output/imagegen/pcg-village/valley-ground.png)
- [Complete atlas prompt](../../output/imagegen/pcg-village/atlas-prompt.txt)
- [Complete ground prompt](../../output/imagegen/pcg-village/ground-prompt.txt)

The atlas contains four small home variants, an inn, shrine, granary, courtyard, broadleaf trees, pines, rocks, plum orchard, well, market stalls, hay barn and reeds. The renderer calculates opaque bounds within each atlas cell to align object feet. Transparent RGB fringe colors are ignored through alpha compositing.
