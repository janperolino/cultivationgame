# Unified art revamp: production plan

**Handoff status:** terrain direction approved; latest symbol art and atlas treatment rejected. See [session handoff](handoffs/map-art-2026-12-10.md). Resolve symbol visual direction before expanding the set or implementing city maps.

December 10, 2026. Implementation proposal following Jan's approval of the pulled-back three-level interactive map. Visual authority: [current art direction](art-direction.md). This plan does not approve incidental generated geography or replace runtime assets.

## Outcome

One coherent painted/sculptural xianxia identity across the regional map, its landmarks, place banners/doors, real-time terrain and UI. The map gains detail at closer zoom while retaining regional distance and mystery. Preserve atlas geography, save compatibility, roads, fog knowledge and place identity.

## Existing foundation

- The interactive proof has an overview, one March detail tile, one nested River-Bend close tile, actual region data/roads and the game's fog. It establishes the look and zoom relationship, not complete regional coverage or exact registration.
- The shipped pipeline already has a base painting, overlapping fitted/toned tiles, feathered edges and resolution pyramids. Border Wilds currently has eight detail tiles. The new three-level art coverage must be planned independently; eight is an inventory reference, not a promised final count.
- Seven fixed locations are currently painted into the map: Pacified Fort, City of the Guarded Mouth, Wall of Piled Bones, Heaven's Eye, Ape-Cry Peaks, Beast-Butcher Gate and Lamp-Keeper Sect (`art/map/qm-bianhuang/places.json`). Their old paintings/footprints need review, not automatic reuse.
- Fixed map-place artwork is already fitted and composited into the terrain by `tools/map-crop.ts`, `tools/map-prompt.ts` and `tools/map-place.ts`. Hover/selection glow and footprint data are generated separately.
- Place banners and door scenes already have their own asset/brief pipeline (`tools/place-brief.ts`, `src/ui/placeArt.ts`). Those are different views of a location from its small appearance on the map.

## 1. Establish the production geographic master

- Freeze the approved visual references and document style, local rock/vegetation families, viewing distance, shadow/mist treatment and label readability.
- Fit/check the new base against canonical coastlines, rivers, land boundaries and actual place/road overlays. Correct invented tributaries and moved features. The latest generated image must not silently redefine geography.
- Record source dimensions and transforms once, and derive all section crops and nested crops from that master. Shared edges and fixed geographic anchors are constraints, not approximate inspiration.
- Update generation briefs/templates to the current art direction so older realistic/take-D instructions do not steer new assets back to the old look. Keep the existing technical asset budgets and ingestion discipline.

Exit: the overview's geography and overlays are trustworthy at full-region view, with no unexplained marker/coast mismatch.

## 2. Finish one representative location across views

Use River-Bend City/the March, where the interactive terrain proof already exists:

- Register its regional and nested close-detail images against the master, then review the zoom transitions, shared edges, source resolution and fog at the approved distant framing.
- Paint a distinctive map-scale River-Bend location into its actual footprint using its lore and `fromAbove` brief. Keep its silhouette visible at the appropriate zoom without turning the entire region into giant city icons.
- Produce/rework that place's banner and a representative door/interior illustration in the same identity. Reuse the approved architecture and natural setting across the views.
- Compare the result in the real UI with markers, roads, selection/hover, fog and multiple zooms. Review one image at a time.

Exit: one place feels like the same place from regional overview to map close-up to entering it. This is the production template before broad asset work.

## 3. Integrate the production zoom system

- Move the approved artistic transitions into the actual map renderer; the current preview is separate from the shipped game.
- Store authored level, frame/transform, coverage and resolution data per tile. Load only relevant sections and resolutions; do not load every large PNG as the preview does.
- Use the existing feathering/chunk-pyramid machinery where suitable, and preserve fog and overlays in world coordinates at all levels.
- Handle missing finest-level coverage gracefully with its parent image. Preserve the distant scale of level three rather than requiring a close camera to see detail.
- Verify zoom anchoring, dragging, memory, asset loading, fog edges and marker selection. Run the appropriate project checks for runtime changes.

Exit: the pilot works in game, with no visible gaps, duplicate landforms, knowledge leaks or save changes caused by art replacement.

## 4. Expand terrain coverage and fixed landmarks together

Plan coverage by geography and useful zoom, not one tile per biome. Use the current eight-tile layout as a starting reference, then determine actual coverage, overlap and image counts. Start finest-level work around starting places, travelled corridors and important landmarks. A complete finest-level image set across the whole world is not a prerequisite for the first rollout.

For each new section: source crop/anchor guide → one painting → register/compare → check adjacent sections and zoom → add its fixed landmark treatments → inspect with fog and actual labels → ship through the asset pipeline. Preserve earlier versions for rollback.

Map landmark treatment by scale:

| View | Treatment |
| --- | --- |
| Far overview | Small seals/markers, readable names and only exceptionally large landmark silhouettes. Ordinary towns need not have distinct full illustrations at this height. |
| Regional detail | Distinctive cities, sect peaks, forts and natural landmark silhouettes integrated into the terrain. |
| Finest map detail | Local architecture, walls, terraces, docks, entrances and surrounding terrain within the same registered footprint. |
| Entering a place | Its own banner, doors and relevant interior views, composed for the place UI rather than cropped from a tiny map icon. |

Not every place needs three separately generated map paintings. Important places need coordinated views; minor locations may remain markers until closer zoom. Fixed landmarks can be authored in local crops and baked into covering tiles, so they belong to the terrain rather than appearing as detached stickers. Preserve separate code-driven markers/glows and regenerate footprint data as needed.

Distinctive lore anchors include the cliff-high Wall of Piled Bones, sea-cliff walls and harbour of the City of the Guarded Mouth, Beast-Butcher Gate's sheared peaks, Stone Eyes' sinkhole towns, Soul-Lost Stone Forest's cloud-covered karst, Ape-Cry Peaks' storm, the Field of the Broken Tide's enormous remains and Starfall's broken mountain/crater. Long features such as the Wall need a continuous route/footprint across section boundaries, not isolated repeated stamps.

Conditional places require conditional presentation: sleeping secret-realm gates must not be permanently painted as active light columns. Retain stateful effects as overlays. Seeded sites that move between worlds also stay data-positioned markers or reusable terrain-compatible variants; do not bake them into fixed geography. Place illustrations remain place-specific under the existing pipeline.

## 5. Convert real-time environment assets

Build one reusable terrain/vegetation family from the same approved shapes, materials, palette and light, and validate it with an actual fighter, effects, occlusion and destruction. Expand to the six Border Wilds terrain identities after that proof. The goal is a shared visual identity, not identical information density at strategic and combat scale. Do not attempt every terrain family at once or rely on procedural noise to replace authored form design.

## 6. Rework remaining place art and review UI

Continue city/place banners, doors, interiors and related illustrations in sensible groups, prioritising starting locations and frequently visited hubs. Keep each place's architectural identity consistent with its map treatment. Current images made quickly in the old style are provisional.

Review UI alongside the pilot and expand changes after the environment/portrait reference holds: backgrounds, panel/frame weight, ornaments, icons, typography and how images meet controls. Preserve legibility, accessible contrast and familiar interactions. Dark/gold UI elements can remain where they fit; the approval does not select a wholly new palette or justify a blind UI replacement.

## Next concrete production slice

Latest scope change: the regional map now uses deliberately illustrative painted landmark symbols, with a restored 8.5× maximum zoom. The literal city-scale terrain-patch experiment is superseded. River city, fort and mountain-sect symbols are implemented as independent prototype overlays in the world-map preview; their size control and example focus buttons are review tools. Settlement size/prosperity will eventually select bounded symbol variants/sizes. Enter City is planned as its own map with visitable destinations. Do not continue the prior city-terrain blending slice or bake mutable cities into regional terrain. Review these symbols in the approved regional art first, then design one city-map pilot.

The first implementation is now available in the standalone preview: an original/atlas comparison mode, opacity control, fixed-coordinate overlays, and opt-in experimental registration. See [the alignment audit](mockups/riverbend-alignment-audit.md). Registration is **not complete**: the regional coastline detector is unreliable, and River-Bend's local river course and city footprint still need an authored guide. The approved default appearance remains intact.

Registered March/River-Bend terrain + River-Bend's map presence + matching place banner/one door + a real-game zoom/fog review. Complete that small coherent slice before generating the remaining region's terrain or place artwork in volume.
