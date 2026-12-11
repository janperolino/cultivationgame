# Border Wilds terrain study

Current Needle Peaks adjustment: standalone version 11 was too empty. The user requested a middle density between that scene and the busy version, specifically more bushes and grass clusters while retaining simple shapes and avoiding texture everywhere. Version 12 edits version 11 only, adding grouped medium-scale plants while preserving camera, large forms and quiet materials. Keep reviewing this one scene before proceeding to other places. Output: `12-needle-peaks-medium-plants.png`; exact prompt saved beside it. Previous images remain preserved.

Latest correction: version 3 was too noisy. The user requested one scene at a time. Proceed with standalone Needle Peaks first, keeping the approved version 2 style and large shapes, using a small number of medium-sized secondary clusters and quiet surfaces. Do not regenerate the other locations until this scene has been reviewed. `11-needle-peaks-single.png` is the next study; its exact prompt is saved beside it.

## Latest feedback: December 10, 2026

The user explicitly approved version 2's art style and big shapes: "this is definitely the art style" and "you got the big shapes down". The requested next changes are rock variety (the rocks currently look alike) and busier, less empty environments. Version 2 is now the approved style and primary-shape reference; earlier rejection notes below describe earlier stages.

Version 3 edits the three version 2 sheets directly, keeping the camera, panel identities, main landforms and stylized rendering. Density should come from grouped medium-sized vegetation, debris and secondary forms distributed through the scene, with winding connected gaps. The earlier prescription for large empty arena centres is superseded. Increased density must preserve the approved simplified style.

Proposed rock distinctions: solution-weathered limestone at Needle Peaks; porous rounded karst pavement at Sinkhole Country; embedded rounded granite on the downs; thin splitting slate ribs at Broken Teeth; mossy rounded boulders in the pines; smooth water-worn stones in bamboo; nearly stone-free crumbly clay in the barrens; root-bound peat in marshes; rounded beach cobbles on tidal flats; flatter wave-cut sedimentary shelves at Tidewrack Shore. These are art proposals, not an alteration to canonical geology.

- Version 3 stone: `output/imagegen/border-wilds-study-2026-12-09/08-local-stone-v3.png`.
- Version 3 vegetation: `output/imagegen/border-wilds-study-2026-12-09/09-local-vegetation-v3.png`.
- Version 3 wetlands and shore: `output/imagegen/border-wilds-study-2026-12-09/10-local-water-v3.png`.
- Exact edit prompts: `output/imagegen/border-wilds-study-2026-12-09/local-v3-prompts.json`.

Earlier images are preserved. Version 3 awaits user review.

Current direction: the user rejected the regional/local passes as losing the stylized look of the original supplied comparison and requested stronger local differences. Earlier files remain as history, not approved regional art direction. The four initial wider-world sheets are explicitly retained at the user's request.

The next pass uses the original supplied comparison directly as its only visual style reference: sculpted chunky forms, broad clean planes, soft painted shading, restrained surface detail and quiet ground. It does not use the intervening generated sheets as style references. Local place designs remain proposed visual interpretations.

- `05-local-stone-v2.png`: Needle Peaks, Sinkhole Country, Howling Downs, Broken Teeth Hills.
- `06-local-vegetation-v2.png`: Blackpine Forest, Mistbamboo Hollows, the Long Grass, Redclay Barrens.
- `07-local-water-v2.png`: Marsh of Drowned Lanterns, Ghost-Lamp Fens, Saltreed Flats, Tidewrack Shore.
- Exact prompts: `output/imagegen/border-wilds-study-2026-12-09/local-v2-prompts.json`.

These version 2 studies are awaiting user review; file numbering records iterations, not approval.

December 9, 2026. First regional concept pass, for iteration.

## Scope

This study covers the Border Wilds only. The earlier four world-wide sheets remain separate and preserved in `output/imagegen/terrain-study-2026-12-09/`. Their full-world terrain roster is not a list of biomes inside the Border Wilds.

The regional baseline is karst. The written local terrain types are karst, hills, forest, plains, marsh and coast, from `src/content/map/border-wilds.ts` and the Border Wilds descendants in `content/atlas/entries.json`. Villages, cities, sect compounds, caves and ruins are sites within those terrains. A local ravine or pass need not become its own regional biome.

## Version 01 panel brief

| Panel | Local anchor | Main distinction |
| --- | --- | --- |
| Karst | Needle Peaks | Eroded grey limestone towers, caves, vertical grooves; the regional signature |
| Hills | Howling Downs | Low rounded slopes, shallow saddles and broken low ridges; gentler than the prior highlands study |
| Forest | Blackpine Forest | Dark irregular pines, roots, needle litter, cool moss and open glades |
| Plains | The Long Grass | Broad open grassland, sparse stone, exposed red earth, little vertical enclosure |
| Marsh | Marsh of Drowned Lanterns | Reeds, shallow pools, peat and connected raised silt; subdued haunted mood |
| Coast | Saltreed Flats | Tidal sand and silt, salt reeds, limestone outcrops and open slate-jade water |

The named places and terrain assignments come from the repo. Specific colours, geology treatment, vegetation placement and mood details are proposed art direction. Sparse marsh lights are an interpretation of the name, not new world canon.

## Shared visual direction

Use the earlier painterly concepts as the visual baseline: high overhead three-quarter camera, very small dark cultivator, quiet readable central ground, substantial angular rocks, upper-left warm sunlight and cool filled shadows. Preserve regional cohesion while changing terrain silhouettes. No winter snow, volcanic ground, desert dunes or twilight palette in this initial regional pass.

The concept camera is a comparison target; it still needs validation against the actual live character rig and renderer before production. No new terrain mechanics are implied.

## Iteration candidates

After reviewing the six principal directions, useful local variations are Mistbamboo Hollows (bamboo forest), Redclay Barrens (sparser red-earth plains), Sinkhole Country (karst depressions), Broken Teeth Hills (rockier low hills), Ghost-Lamp Fens (marsh mood), and Tidewrack Shore (rougher shore). These names and terrain assignments already exist in the regional data; their detailed visual treatment remains open.

## Deliverables

- [Version 01 comparison sheet](../../../output/imagegen/border-wilds-study-2026-12-09/01-border-wilds.png)
- [Exact generation prompt](../../../output/imagegen/border-wilds-study-2026-12-09/01-border-wilds-prompt.txt)

## Local differences: paired studies

The follow-up explores two locations within each of the six regional terrain families. Locations are named in the repo; the detailed visual distinctions below are proposed art direction, not new canonical descriptions. Earlier images are preserved.

| Terrain | First location | Second location | Difference to judge |
| --- | --- | --- | --- |
| Karst | Needle Peaks | Sinkhole Country | Tall narrow pinnacles versus broad concave depressions, talus and recessed cave edges |
| Forest | Blackpine Forest | Mistbamboo Hollows | Heavy pine crowns, roots and dry needles versus slim bamboo groups, fine leaves and damp sheltered hollows |
| Hills | Howling Downs | Broken Teeth Hills | Smooth long grassy slopes versus jagged low tilted rock ribs and scree |
| Plains | The Long Grass | Redclay Barrens | Flowing grass cover versus exposed red-clay hardpan, erosion rills and sparse scrub |
| Coast | Saltreed Flats | Tidewrack Shore | Sheltered mudflats and tidal reeds versus exposed rock shelves, shingle, wrack and surf |
| Marsh | Marsh of Drowned Lanterns | Ghost-Lamp Fens | Drowned bare trunks and flooded peat islands versus low open sedge hummocks and sinuous channels |

Keep light and camera similar so these comparisons test landform and material differences. Any small marsh lights are a mood interpretation of the names. They do not establish a supernatural event or game mechanic.

- [Local stone and forest pairs](../../../output/imagegen/border-wilds-study-2026-12-09/02-local-stone-and-forest.png)
- [Local grass and water pairs](../../../output/imagegen/border-wilds-study-2026-12-09/03-local-grass-and-water.png)
- [Exact local-variation prompts](../../../output/imagegen/border-wilds-study-2026-12-09/local-variation-prompts.json)

These twelve panels are a selected comparison set. Grey Karst Reaches, the Southern Karst and Bonefields remain available for further exploration; no visual treatment is claimed for them here.

Visual review of the paired sheets: all twelve location labels and intended subjects are present. Pine versus bamboo, smooth downs versus tilted stone ribs, and grass versus eroded red clay show the strongest immediate contrast. Sinkhole Country reads as a recessed basin with a darker side opening rather than a second tower field. Coastal flats and exposed shore differ in sediment, reeds, rock density and surf. Marshes separate drowned tree silhouettes from low open hummocks. Both marsh panels include small generated lights, which remain optional mood details. Red-clay erosion is visually strong and could be made shallower when checking real movement and character scale. These are concept references, not collision or traversal specifications.

Generated with the built-in image generation tool. The previous core-grounds sheet is a style reference only. This adds concept references and does not change runtime terrain or the earlier four world studies.

Visual review: all six labels and regional terrain subjects are present. Low hills are distinct from the tall karst, forest ground stays visible, marsh pools differ from the open coast, and plains retain an open silhouette. Fine stairs at the karst cave entrance are incidental generated dressing, not a canonical site detail. Hills and plains use similar colours; further iterations can strengthen their slope and vegetation differences. The camera remains illustrative rather than an exact live-renderer match. The four earlier image files were verified unchanged by SHA-256 comparison.
