# Stylized world-map layers: geography and HQ production

**REJECTED / REVERTED:** Jan rejected this geography draft and requested restoration of the earlier stylized map. This file is historical, not an active implementation plan. HQ versions of the accepted earlier art still remain future work.

December 10, 2026. Preserve the stylized painterly identity shared with real-time terrain. The earlier original-map rendering is a reference, not the target style.

## Current geography draft

Source bundle: `output/map-geography-2026-12-10/`. `manifest.json` stores one atlas/world frame, coastline geometry, all 239 sample POI anchors and every layer's world rectangle. `draft-images.json` records actual native raster sizes and explicitly marks every HQ replacement **pending**. `prompts.txt` preserves all four built-in imagegen prompts.

The new drafts use a fresh atlas guide and exact parent-crop references. They do not inherit `guide.fit`, which belongs to the original painting. The renderer clips land to the atlas coastline; roads and POI anchors remain in canonical world coordinates. Region-level terrain zones are guided by atlas polygons. Individual painted ridges, vegetation and small features remain artistic approximations requiring visual review before final production. No new canonical river was invented for River-Bend.

| Layer | World coverage | Current native size | HQ target / remaining work |
| --- | --- | --- | --- |
| Overview | 78,372 × 117,558 li authoring frame, including neighboring context | 1024 × 1536 | 2048 × 3072; cleaner cartographic treatment, coast and biome review |
| Regional | Same frame and origin | 1024 × 1536 | 3072 × 4608 composite, produced in overlapping tiles; matching broad relief throughout |
| March pilot | x=166,300; y=208,300; 32,000 × 24,000 li | 1448 × 1086 | 3072 × 2304, then extend equivalent coverage to other regions as needed |
| River-Bend pilot | x=176,300; y=215,800; 12,000 × 9,000 li | 1448 × 1086 | 3072 × 2304 with finer painted structure; extend close coverage after validating this slice |

These drafts are not upscaled and relabeled as final HQ art. HQ production remains unfinished.

## Scale and camera

- Camera and art use world li, with the project's established 0.5 km per li. UI stage scaling is separate from world scale.
- Regional, March and close drafts provide approximately .0131, .0453 and .1207 native pixels per li.
- Explicit zoom-in is limited to 125% native sampling in the detail coverage available at the camera center, capped by production's .16 stage px/li. Current local ceilings are .0163, .0566 and .1508 respectively. Coverage checks exclude the feathered outer 10% of child tiles.
- Panning does not cause an abrupt camera zoom when crossing a coverage edge. Further zoom-in waits for detail coverage; zoom-out stays available.
- **All** fits charted territory and collapses portraits to category symbols. Focus restores portrait presentation. Major/minor sizes, discovery and frame tiers remain independent of terrain art.
- **Show coast and detail coverage** displays canonical shore and world rectangles for inspection. Earlier stylized sheets are retained for comparison.

## HQ replacement procedure

1. Use the exact manifest rectangle and matching guide for each replacement; never refit the new raster using the old painting transform.
2. Preserve parent silhouettes, coast, passes and biome footprints. Add smaller information inside existing forms rather than changing composition on zoom.
3. Keep mutable POI pictures and frames separate. Unique major-POI portraits are still pending separately.
4. Generate native detail at the required scale; review adjacent overlaps and fades with atlas roads/pins visible.
5. Record native dimensions and coverage, then raise local zoom ceilings from the new metadata. A new resolution does not imply more authored terrain coverage.
6. Test whole-region framing, known coastal anchors, parent-child continuity, dense POIs, fog and resize behavior before production integration.

## Validation / scope

Fourteen focused tests cover coordinate preservation for every sample POI, world/pixel round-trips, child rectangles, coverage-aware zoom, camera bounds and POI sizing. These verify coordinate/rendering mechanics, not pixel-perfect correspondence of every generated terrain feature. Atlas coordinates, source geography and live saves were not changed. The frozen approved-terrain reference is preserved.
