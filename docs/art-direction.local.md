# Current unified art direction

**Later December 10 update:** Jan chose airy, borderless picture-vignettes for modular POIs and requested them across the preview, with importance-based sizes and simple symbols at overview zoom. Large terrain-integrated landmarks are allowed in principle but deferred. See [the modular POI handoff](handoffs/poi-picture-set-2026-12-10.md). This supersedes the earlier unresolved symbol direction below; the full new category set remains a first visual pass.

**Session close, December 10:** terrain direction remains approved. Current symbol experiments, including the revised painterly city and atlas treatment, are **not approved**; Jan still dislikes them. See [the handoff](handoffs/map-art-2026-12-10.md) and saved terrain-only bundle `output/approved-map-direction-2026-12-10/`. Symbolic world-map landmarks and separate city maps are chosen in principle; visual execution is unresolved.

Decision: December 10, 2026, Jan. This is the current visual direction for Severed Heaven across the world map, real-time environments, place illustrations and future UI art review. A unified art direction is a priority, not an optional polish pass.

**Approved reference:** Jan explicitly chose the interactive three-level map after the camera was pulled back: "Yep this is what we're gonna revamp it too." The reference is the working [stylized map preview](mockups/stylized-map-preview.html), including its faint overview, increasingly detailed painted terrain, fog and distant regional framing even at level three. Follow that tested combination, rather than an older isolated still. This is the direction for the revamp; production assets, geographic registration and rollout still need work.

## Chosen direction

**A painted, sculptural xianxia world: strong natural forms, grouped vegetation, restrained surface detail and atmospheric depth.**

Jan chose the stylized map studies over the earlier realistic world-map painting. Bring the map and other illustrations toward the chosen stylized environments, so real-time maps do not have to chase the old painting's intricate realism. Keep one visual identity across different viewing distances.

- Broad rock planes with softened painted transitions, convincing weight and clear silhouettes.
- Warm selective light and cool filled shadows; colour and value differences that make local terrains distinct.
- Preserve an ancient, mysterious atmosphere through selective concealment: deeper ravines and forest interiors, mist around low valleys and formation bases, and clear warm-lit areas beside them. Do not achieve mystery by darkening everything or flattening the map beneath uniform haze.
- Vegetation arranged in deliberate groups with varied silhouettes, sizes and spacing.
- Richness through large and medium shapes, with quiet surfaces between them. Avoid both empty arena-like scenes and texture noise everywhere.
- Different geological families and landforms. Do not reuse the same rock shape or repeated tree cluster throughout a region.
- Ancient Chinese cultivation atmosphere, without defaulting every place to the same palette or decorative symbols.

## Same identity at different scales

**Latest map decision, December 10:** use illustrative painted landmark/POI symbols on the regional world map. Jan explicitly prefers readable symbols over literal city scale; even the earlier landmarks were intentionally exaggerated. Preserve the approved terrain, atmosphere and regional framing. Symbols may vary within bounded visual sizes by settlement importance, size/prosperity and state, and remain independent of terrain. Entering a city should eventually open its own city map with visitable destinations; this is a chosen direction, not an implemented city-map system. The literal fifty-li overlay and extreme zoom experiment are superseded in the main preview. Preserve those studies for reference rather than continuing to blend their rectangular terrain patch into the region.

**Living-world clarification, December 10:** Jan chose a hybrid map treatment because cities may grow, shrink or disappear over time. Keep settlements and other mutable built features separate from base terrain. Use matching painted overlays, with independently changeable districts/state variants as the world simulation requires. Rivers and durable landforms can live in terrain art; cities, their walls, wharves and changing routes must not become permanent terrain pixels. The [River-Bend placement preview](mockups/riverbend-city-overlay.md) demonstrates visual separation, not the final growth system. This supersedes earlier plans to bake every fixed-coordinate city into terrain tiles; a fixed atlas coordinate does not imply a permanent settlement appearance.

The approved preview has three authored detail levels:

1. **Far view:** faint painted cartography, small terrain markings, broad regions and legible place/road overlays. It should feel like a painting of a vast region, with terrain partly glimpsed beneath the chart and fog.
2. **Regional detail:** more sculptural painted terrain, smaller ridge branches, woodland structure and local landforms appear as the view moves in.
3. **Deeper detail:** smaller rock formations, ledges, trees, gullies and talus resolve while the camera remains distant enough to show a substantial landscape. Detail increases information, not the apparent size of giant foreground rocks.

The current approved prototype completes level three at 7×, focuses it at 7.2× and limits the deepest zoom to 8.5× relative to the fitted overview. These are prototype framing settings, not immutable production scale requirements. Preserve the perceived distance when adapting to other viewports and regions.

The overview, detail sections and fog must share the same geography and coordinate system. The preview implements the zoom-dependent blend separately from the shipped game; the production map still needs its transition logic and registered replacement assets. Resolution pyramid levels are not additional authored art layers. Total tile count is determined by coverage, overlap and desired zoom, not biome count; no fixed 1/9/18 asset count is chosen. The existing proof covers one March tile and one nested close tile, not the whole region at every level.

The regional map is this world seen from much higher up: ranges, woodland masses, valleys, coastlines and settlements. Real-time terrain shows individual formations and vegetation groups. Place portraits and interiors can have closer architectural detail while sharing the same shapes, material treatment, palette and light. Do not treat map scale as an enlarged combat clearing.

Existing geography remains authoritative. Style studies may reinterpret individual peaks or shoreline details and are not automatically registered replacement map tiles. Check location, coastline, tile-edge and overlay alignment before integration.

## References and approval scope

### Border Wilds scale must inform the painting

Jan found the full-region study unsatisfactory and asked to compare it with the original and recover the lore establishing its size. The stylized direction remains chosen; the full-base study is not an approved final painting.

Existing canon in `content/atlas/entries.json` and the unit definition in `content/atlas/README.md`:

- Border Wilds: 60,000 li across (about 30,000 km at the project's 0.5 km per li), with 110 million mortals. Its three kingdoms hold only a sliver; beasts hold most of the region.
- The region's `fromAbove` describes stone pillars by the hundred thousand under a sea of cloud, the bone-white coastal Wall and the island chain across the Jade Strait.
- Soul-Lost Stone Forest: 12,000 li across; each pillar is a peak, with hundreds of thousands beneath persistent mist.
- Wall of Piled Bones: 9,000 li long, with cliff-high stretches and hill-sized beast-king skull gatehouses.
- City of the Guarded Mouth: eight million mortals, a fortress footprint 150 li across.
- Stone Eyes: 9,000 li of karst; great sinkholes are tens of li across and contain towns, with caves running thousands of li.
- Spirit Herders: 9,000 li of grasslands, with herds that take days to ride past.

Art interpretation to review: the whole base should read as a vast region containing ranges, karst provinces, woodland belts and settled territories, rather than one countable chain of peaks and a few person-scale groves. Regional tree/rock marks are symbolic groups, not literal individual-scale assets. Preserve mystery through partially concealed large land systems. Retain canonical geography; do not solve scale by inventing new land or enlarging cities indiscriminately. Production location markers may exaggerate important places for readability, but the landscape hierarchy must still convey the region's scale.

- [Core environment reference sheet](../output/imagegen/terrain-study-2026-12-09/01-core-grounds.png).
- [Karst, marsh, jungle and coast reference sheet](../output/imagegen/terrain-study-2026-12-09/02-wet-grounds.png).
- [Painted cartographic overview](../output/imagegen/map-style-study-2026-12-10/09-full-border-wilds-small-symbols.png).
- [Regional painted terrain](../output/imagegen/map-style-study-2026-12-10/06-full-border-wilds-regional-scale.png).
- [March detail section](../output/imagegen/map-style-study-2026-12-10/11-march-detail.png).
- [Nested River-Bend detail](../output/imagegen/map-style-study-2026-12-10/12-riverbend-close.png).
- [Interactive preview and controls](mockups/stylized-map-preview.md).
- [Regional map study notes](../output/imagegen/map-style-study-2026-12-10/README.txt).

The combined visual direction, zoom relationship and pulled-back framing are chosen. Individual assets remain subject to refinement, especially geographic alignment, repeated shapes and coverage. Approval does not make incidental generated river branches or moved peaks canonical. Preserve earlier images for comparison. Iterate one image or scene at a time, review it, then continue.

## Follow-up work to plan

Production sequence and landmark coverage are in [the unified art revamp plan](map-art-revamp-plan.md). Start with a registered March/River-Bend slice, including its map appearance and matching place illustration, before expanding across the region.

- [x] Establish one regional detail section and one nested third-level section in an interactive preview; approve the overall appearance, transitions and distant framing.
- [ ] Register the overview and detail art against canonical geography, place/road overlays and shared edges before production integration; plan coverage and continue the remaining map sections one at a time.
- [ ] Establish a small reusable real-time environment example consistent with this direction; evaluate it in the actual gameplay camera with a fighter.
- [ ] Review the UI against the new direction: panels, framing, ornaments, backgrounds, icons, typography and how illustrations meet controls. Decide which existing elements still fit before redesigning them. No replacement UI palette or layout has been selected yet.
- [ ] Revisit current city/place portraits, banners, doors, interiors and related location illustrations. Many were produced quickly in the older world-map-adjacent style; treat them as provisional, not as the visual authority that future terrain must match. Rework them toward this direction in manageable groups.
- [ ] Audit other illustrated surfaces as they are touched so the game does not accumulate separate visual identities. Approve a small shared reference set and use it consistently in generation and implementation briefs.

These are recorded follow-ups, not a claim that the UI or shipped art has already changed. This decision supersedes older conflicting appearance targets in art briefs; it does not change game mechanics, world geography, accessibility requirements or production asset constraints.
