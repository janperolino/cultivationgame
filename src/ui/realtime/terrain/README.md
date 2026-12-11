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

## Rectangular cliff slabs

The narrow contour-following shoulders are replaced by two staggered courses of large rectangular slabs along every shelf. Seeded blocks vary independently in width (5–16 m), outward projection and flat top height. Each block extends back into the bank; lower and upper courses overlap to produce substantial ledges and corners. A central floor corridor and the fighter starts stay clear. These are physical, destructible terrain layers. The existing preview uses the revised layout when reloaded.

## Continuous cliff mesh study

The canyon now uses `canyonGeometry.ts` and `canyonView.ts` through GroundView. The geometry extractor solves the procedural layer boundaries between simulation samples, so angled slab edges are not extruded square grid cells. Exposed walls are split into sediment-height bands and displaced in world space: staggered fracture blocks, broader bulges/recesses and finer bedding relief. Top and bottom joins stay fixed. Wider bed setbacks were reduced so the walls read as one tall rock mass rather than a staircase of flat platforms.

Three renders the mesh offscreen with directional shadows, sandstone variation, sediment beds, fracture patches, surface relief and contact occlusion. Its image and world-y depth feed the existing Pixi terrain sprite and fighter occlusion mask. Intact hits refresh the stress material; broken chunks rebuild the geometry from the live terrain. This displacement is a visual rock skin around the collision field, not an overhang collision system.

The requested scope is cliff shape and texture. Additional grass and loose-rock generation has been saved in `canyonDressing.ts` for later; it is not imported or rendered. Existing game props are separate. The preview offers close/whole-canyon views and the previous renderer for comparison. Its old crop assumed a 720 px texture; that has been corrected for the actual texture size.

Browser iterations were inspected on seeds 42 and 43, and the renderer was smoke-tested with fighters at multiple camera tilts. Focused tests cover connected starts, deterministic layouts, destruction, exact oblique mesh contours and GPU-to-game depth orientation.

Final checks: production build passed and all 37 focused terrain, stress and mesh tests passed. Broader face displacement was increased after the close-up review so the cliff bulges are easier to read; the surface remains a prototype rather than a match for the painted reference.

## Fractured sandstone reference pass

The later close-up reference calls for angular upper masses, recessed lower faces, deep vertical faults and chipped caps. `canyonRock.ts` defines that sandstone cross-section separately from mesh extraction. Unevenly spaced fracture columns continue through multiple sediment beds; the material uses the same columns for weathering and fissures. Wall faces now have long planar sections below a projecting shoulder instead of repeated smooth bulges. Cap bevels and small cuts change the silhouette, while staying joined to the top and floor meshes. Unsculpted extraction remains available for checking the underlying collision contour.

Colour now renders at 2880 px with Pixi texture resolution 2. Its logical size remains 1440 px, so the existing depth mask and fighter UV mapping stay aligned. The plain blockout renders to a separate canvas. No scene dressing is enabled.

A continuous eroded core sits behind the sculpted skin, keeping deep joints backed by rock. The core follows the live height field and also rebuilds after destruction. Browser checks covered two seeds and the in-game 50-degree camera; the new fracture shaping and lip bounds have dedicated tests.

