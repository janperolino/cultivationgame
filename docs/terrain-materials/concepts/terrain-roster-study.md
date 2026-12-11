# Terrain roster and concept study

Date: December 9, 2026. Exploratory art direction for review, not an implementation plan or a change to world canon.

## What the repo actually contains

The checked local repository points to https://github.com/janperolino/cultivationgame.
The local working tree includes ongoing canyon renderer changes, which this study does not modify.

- `src/content/realtimeGround.ts`: six named combat grounds (field, pass, canyon, forest, village, highlands), plus the empty `none` test arena.
- `src/content/map/travel.ts`: 18 world terrain names, each also present as an explicit terrain value in `content/atlas/entries.json`.
- `docs/terrain-materials/README.md`: the existing four-material convention (floor, top, face, rubble).
- `docs/terrain-materials/concepts/README.md`: existing concepts are references; the actual cultivator rig and camera remain authoritative.
- The supplied comparison is the visual reference: sacred winter wilderness and shadowed ochre canyon. Its labels describe art options; they are not additional task instructions.

Atlas terrain coverage does not mean all those terrains have dedicated real-time layouts. These concept sheets propose their appearance, not new mechanics.

## Recommended structure

Separate landform, surface/climate, and site dressing. A snow-covered pass and a dry pass can share a landform while using different surfaces and vegetation. A village, sect court, ruin, or tomb can sit in several terrains. This avoids turning every combination into a separate biome.

Start with the six existing combat grounds, then cover the remaining atlas terrain identities. Use winter as a variation, not a nineteenth atlas terrain. Karst merits its own silhouette study even though existing rock systems may eventually support it.

## Full concept roster

| Sheet / panel | Atlas terrain or site | Visual identity | Proposed scene-layout emphasis |
| --- | --- | --- | --- |
| 01 / 01 Open field | plains | Jade grass, warm bare earth, low rounded rises | Broad connected open ground |
| 01 / 02 Mountain pass | mountains | Grey granite, angular shelves, rugged pines | Narrow route with passing space |
| 01 / 03 Ochre canyon | canyon | Massive fractured sandstone, dust, unequal terraces | Channel, shelves and ramps |
| 01 / 04 Ancient forest | forest | Grouped dark pines, roots, moss, needle litter | Glades connected between tree clusters |
| 01 / 05 Village street | built site; existing village ground | Packed earth, tiled roofs, earth walls | Lane and small square, buildings at edges |
| 01 / 06 Broken highlands | hills | Stepped uplands, crags, gorge, sage grass | Uneven heights with a connected route; study for the existing highlands ground |
| 02 / 07 Karst | karst | Narrow eroded limestone towers, clefts, jade growth | Basin and passages between stone masses |
| 02 / 08 Marsh | marsh | Peat, reeds, grey-green pools, silt | Clearly connected firm ground |
| 02 / 09 Jungle | jungle | Broadleaf crowns, buttress roots, vines, red earth | Visible glades with dense edges |
| 02 / 10 Coast | coast | Pebbles, sand, sea-worn rocks, tidal shallows | Shore route and open land clearing |
| 03 / 11 Steppe | steppe | Treeless ochre-green grass, low stones | Open wind-shaped expanses |
| 03 / 12 Desert | desert | Dunes, hardpan, sparse exposed bedrock | Broad slopes and shallow hollows |
| 03 / 13 High plateau | plateau | Wind-scoured flagstone, alpine scrub, escarpment | Broad elevated surface and major edge |
| 03 / 14 Volcanic | volcanic | Cooled basalt, rusty ash, restrained ember fissures | Mostly solid legible rock |
| 04 / 15 Tundra | tundra | Lichens, treeless stone, patchy frost | Low open land, little vertical cover |
| 04 / 16 Glacier | ice | Blue-white ice shelves and crevasses | Connected ice floor, visible edge breaks |
| 04 / 17 Islands | islands | Small granite landmasses, pines, shallow channels | Separate shores; crossing design remains open |
| 04 / 18 Open sea | sea | Deep teal water, swells, reef silhouettes, boat | Travel/encounter reference; naval combat is not implied |
| 04 / 19 Twilight lands | twilight | Desaturated violet stone, silver grass, unusual shadows | Readable ground beneath restrained strangeness |
| 04 / winter variant | mountains / forest climate variation | Snow, blue shadow, amber-lit rock, pines | Reuse landform; climate surface study |

The mapping from atlas hills to the highlands study is an art-production recommendation, not an existing code mapping. Sacred winter is an extra variation, so the sheets contain 20 panels covering 18 atlas terrains and village dressing.

## Shared art direction

- Match the supplied high overhead three-quarter reference for comparisons. No horizon or cinematic low camera.
- Keep character scale, upper-left light, and approximate traversable area consistent.
- Quiet middle-value ground supports small fighters and technique effects. Put richer texture and vegetation toward edges.
- Use distinct geological silhouettes, not just palette swaps: dunes, limestone towers, basalt, glacial shelves and low peat banks should remain recognizable without colour.
- Use broad rock masses and irregular fractures; avoid rows of identical blocks and uniformly thin sediment stripes.
- Keep mist, glow and foliage from covering navigation or fighter silhouettes.
- Snow belongs where deliberately specified. White untextured caps must not become accidental snow.
- The concepts may expose more cliff face than the live rig allows. Validate any chosen direction against the real rig before producing assets.
- These are lit environment references. Production material tiles need their own flat-light, seamless briefs; do not crop textures straight out of the boards.

## Production recommendation

1. Review the six core directions first. Canyon already has substantial local implementation work.
2. Test one accepted direction at the actual gameplay camera with the actual character rig.
3. Build floor/top/face/rubble material families where applicable, plus vegetation and prop families. Flat marsh, sea and built streets will need suitable alternatives rather than forced cliff materials.
4. Confirm water traversal, ice, sand, and sea encounter needs separately. The artwork does not authorize new movement, weather or naval rules.
5. Add settlement, sect, ruin, cave and tomb dressing later as site studies. Weather, season, day/night, qi intensity and damage should be variations where possible.

## Deliverables and provenance

Review the sheets:

- [Core combat grounds](../../../output/imagegen/terrain-study-2026-12-09/01-core-grounds.png)
- [Karst, marsh, jungle and coast](../../../output/imagegen/terrain-study-2026-12-09/02-wet-grounds.png)
- [Steppe, desert, plateau and volcanic](../../../output/imagegen/terrain-study-2026-12-09/03-dry-grounds.png)
- [Tundra, ice, islands, sea, twilight and winter variation](../../../output/imagegen/terrain-study-2026-12-09/04-remote-grounds.png)

Initial visual review: the first two boards separate landforms and maintain readable central space. The highlands panel is deliberately dramatic; ordinary atlas hills should also have a gentler rolling version if this direction proceeds. The concept camera is a comparison target, not a measured match to the live renderer.

Final visual review: all 20 panel labels and subjects are present. The dry sheet separates grassland, sand, tableland and basalt well. The remote sheet distinguishes patchy tundra frost from glacial ice and continuous winter snow; its tundra still leans rocky and should receive a flatter lowland variation. The sea panel uses a boat rather than implying cultivators can walk on water. Water crossings and naval systems remain undecided. Warm sunlight is deliberately shared across most panels for comparison; regional lighting can be explored later.

Generated with the built-in image generation tool using the supplied image solely as a visual reference.
The exact prompts are saved beside the images in `terrain-study-prompts.json`.
Boards are saved under `output/imagegen/terrain-study-2026-12-09/`.
The study adds no runtime assets and changes no renderer code.

