# Canyon rendering study

Current direction: `docs/terrain-materials/concepts/05-dry-canyon-channel.png`, also supplied again by Jan as the target on December 4, 2026.

The four generated PNGs in this directory are rejected material studies. GroundView skips them for the canyon. They are kept for provenance, not loaded by the game.

The canyon renderer uses broad procedural sandstone fractures, irregular cliff joints, warm restrained floor colour and fallen chips near banks. It uses the game's existing height/depth buffer and chunk destruction, rather than a painted background. Other grounds retain their existing rendering.

The subsequent layout pass replaces the parallel sinusoidal banks with independent seeded erosion profiles: long bends, asymmetric channel widths, short broken shoulders, shelves that widen or pinch shut, and projecting noses of rock. Ramps follow the new shelf edges. Heights remain in world metres; the simulation uses the same layout as the renderer. The ground tests verify walkable connectivity between the starts across nine seed/radius combinations. Existing canyon replays will use the changed layout.

Open `/docs/terrain-materials/preview.html` on this worktree's Vite server. The default shows the revised renderer; Original shading switches to the baseline shading on the new layout. Both use the same seed and layout. Another layout advances the displayed seed. The preview crops the terrain texture's outer skirt and omits props and fighters. The baseline renderer is selectable only for comparison via GroundView's optional second constructor parameter.

This remains a procedural prototype, not a claim of matching the painted reference. It still needs more natural silhouettes and richer rock detail.

## Surface and damage pass

Intact rock has sparse, larger natural fractures rather than outlining every breakable chunk. After a hit, a cached visual stress field reveals local chunk seams and secondary cracks; severity increases at the existing integrity thresholds. Stress fades outside the affected rock and does not damage neighbouring chunks. The dirty-column renderer refreshes the surrounding stress area as well as the struck chunk. The pure stress-field test checks locality, increasing severity, determinism, and unchanged neighbour integrity.

Rock tops carry mineral washes and shallow scuffs. The floor has exposed bedrock colour, a shallow dry runoff trace, and gravel along the trace and banks. Cliff faces have interrupted uneven sediment bands, brighter bed edges, and vertical weathering. These are world-space procedural surface marks, not the rejected image tiles or additional collision geometry.

The preview's Damage rock button strikes a nearby chunk with the actual damage rules; repeated hits crack it and then break it. Another layout resets the damage with the next seed.

## Chipped edges

Each shelf lip now has its own seeded profile of unevenly spaced, angular shoulders and notches. This separate random stream preserves the existing broad bends and feature rolls. Isolated mesas have more asymmetric lobed outlines, and the canyon view uses less smoothing so it retains the new chips. These are changes to the actual terrain footprint, not just painted edge marks; ramps are still placed from the same revised lip functions.

## Cliff relief

The raised lip rocks were rejected and removed. The shelves themselves now have modest, broad two-dimensional relief: varying elevation along the lip and across the top surface, with no added row of obstacles. Ramp endpoints sample the same relief so they meet the revised shelves. Steep cliff sides still block walking, and the central channel remains clear. The terrain tests check varied surface heights, steep edges, connected starts, and destruction down to the actual uneven supporting ledge.

## Full study comparison pass

- Discontinuous lower shoulders project from the cliff faces below the existing lip height. They are physical, destructible layers, not more rocks raised above the top.
- The edge profile mixes longer quiet stretches with occasional larger fractures.
- Upper lips catch brighter light; cliff orientation affects face lighting, undersides are shaded, and nearby banks darken the ground with contact shadow.
- Pale dusty tops, rusty cliff faces and muted sandy floor have separate palettes.
- Bank rubble is clustered in pockets, using a few larger angular fragments, smaller chips, facet highlights and contact shadows. This small dressing is surface detail, not collision obstacles.
- Runoff splits into shallow branches with varying width and fading intensity. Gravel occurs in broken patches rather than two continuous lines.

All procedural details are anchored in world coordinates and retain the local damage-crack behavior. The 30 terrain/stress tests pass after the shoulder and edge changes. The preview omits the game's existing props and fighters, as its caption states.

## Resolution study

Terrain colour and depth now render at 2048 × 2048 instead of 720 × 720. The visual height field is 1024 × 1024 rather than 512 × 512. Lighting distances retain their previous world-space scale. Colour textures use linear filtering when zoomed; the two-byte encoded depth deliberately remains nearest-filtered. Depth storage and codec alignment are checked by `depth.test.ts`.

Material, shadow and bank queries have caches separate from the native geometry and depth raster. Damage invalidates them; cliff material caching also distinguishes stress so damage does not transfer to unrelated faces. The preview copies a proportional crop at native resolution, renders the comparison shading only when selected, and shows elapsed render time.

Performance remains a limitation: measured seed-42 full render was about 12–13 seconds in the browser, with the preview draining a local damage update in about 2.3 seconds. The game still spreads dirty columns across frames. This is a high-resolution visual study, not a demonstrated real-time performance improvement. No cultivator or outfit code was changed.

