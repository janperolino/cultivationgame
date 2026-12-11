# Eight-category painted POI atlas

Generated with the **built-in imagegen tool**, using `output/imagegen/map-style-study-2026-12-10/12-riverbend-close.png` as a style reference. The source output is retained in Codex generated images; the project consumes [painted-poi-atlas.png](painted-poi-atlas.png). The complete final prompt is [prompt.txt](prompt.txt).

The transparent atlas is arranged in four columns and two rows. The renderer discovers opaque bounds within each cell and uses the existing cached normal/atlas paint treatment. It does not edit terrain pixels.

| Cell | Category | Defining silhouette | Approximate width at 1× / 8.5× |
| --- | --- | --- | --- |
| 1 | City | Broad low walled roof cluster | 46 / 102 px |
| 2 | Sect / faction seat | Tall ascending temples on a ridge | 34 / 72 px |
| 3 | Village / town | Open group of three humble roofs | 29 / 57 px |
| 4 | Ruins | Broken arch and roofless pillars | 30 / 58 px |
| 5 | Fort / outpost | Compact square battlements | 37 / 76 px |
| 6 | Cave / mine | Dark entrance in low rock | 29 / 54 px |
| 7 | Shrine / realm | Solitary shrine, stele and tree | 29 / 55 px |
| 8 | Wild landmark | Organic rock spires and pines | 26 / 48 px |

Importance and the review size slider adjust these widths within an 18–150 px bound. Tall sprites are also bounded to 125 px height. Guarded Mouth has a 1.18 importance multiplier; River-Bend has 1.1. These are readability tiers, not literal city footprints or an implemented population/prosperity simulation.

Classification uses the existing MapPlace kind, sub-kind, ID and descriptive name. Fort/checkpoint/camp, ruin/tomb/stele, cave/den/mine, shrine/realm and settlement categories take precedence over generic power/landmark fallbacks as appropriate. Generic powers share the sect/faction-seat motif; this does not assert that every organization is a mountain sect. Wild landmarks share one rock-and-tree motif for this prototype. Site-specific artwork and variants remain future refinement.

Unknown places and charted hidden places are not exposed merely by selecting a legend category. **Reveal all sample POIs** explicitly switches the preview-only knowledge state to fully explored. Overlapping icons are suppressed by priority, retaining the selected location first. No settlement coordinates are moved to avoid overlap.

This is a review candidate in the existing stylized-map preview. It does not replace game assets or imply final visual approval. The old city artwork and frozen terrain snapshot are preserved.
