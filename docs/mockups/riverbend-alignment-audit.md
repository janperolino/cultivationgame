# River-Bend alignment pilot — 10 December 2026

Status: comparison tooling complete; production geography registration incomplete.

Open `stylized-map-preview.html`, expand **Geographic alignment pilot**, and choose **Inspect River-Bend alignment**. Compare the original painting or canonical atlas guide underneath the new art with the opacity slider. Experimental fitting is off by default. Inspection hides fog temporarily; leaving inspection restores the selected fog settings.

## Findings

- River-Bend City's atlas position is **182,300, 220,300 li**. The new paintings place ridges around that pin and do not depict the required city or a legible river bend.
- Its lore describes markets running fifty li along the bend, wharves loading levy barges, grain and iron traffic, and muster yards. Those are requirements for the landmark treatment.
- There is no local river polyline for this city in the atlas. The northern Imperial River does not establish this local course. A proposed local course must be identified as a new geographic design decision, then recorded before generating city art.
- Interior mountains and forests in the generated paintings have not been verified against the original geography. Matching the image frame alone does not establish geographic continuity.

## Experimental fit

Run `node --import tsx tools/map-pilot-register.ts` from the repository root. It reads existing images and atlas data, and writes the preview registration manifest plus `output/map-registration/riverbend-audit.json`. It never edits atlas coordinates or source rasters.

The global fit uses edge-connected blue/cool pixels as an ocean proxy. This is an experimental color classification, not a surveyed coastline. Mist and shadow can contaminate it. Approximate ocean-mask intersection-over-union scores:

| Layer             | Before | After | Interpretation                                   |
| ----------------- | -----: | ----: | ------------------------------------------------ |
| Overview          |  0.596 | 0.690 | Better mask overlap; requires visual review      |
| Regional painting |  0.274 | 0.282 | Weak result; unsuitable for automatic acceptance |

Local fitting compares blurred luminance and color features with each exact parent crop. Feature error fell from 0.252 to 0.231 for March and 0.132 to 0.124 for the nested tile. These are image similarity scores, not geographic accuracy scores. Child corrections inherit their parent's transform. Transformed coverage checks, boundaries and focus shortcuts use the same matrices as the painting; world pins and roads never inherit art corrections.

No correction is enabled by default or applied to the shipped map.

## Next authored slice

1. Trace stable coastline and named ridge anchors from the original painting and guide. Review interior silhouettes at overview, March and nested scales. Replace the weak global color fit with explicit landmark correspondences.
2. Draft River-Bend's local river course and city footprint around its fixed pin. Preserve existing routes and approaches; specify new geography separately from existing atlas geometry. Check the footprint against its fifty-li lore and the region's enormous scale.
3. Produce one terrain/landmark correction image at a time from that locked guide. Check it against the parent and neighboring sections, with names, roads and fog enabled.
4. Once the map treatment holds, derive a matching place banner and one entrance view from the same architecture and terrain brief.

## Verification

Three registration-math tests passed, covering inverse transforms, lifted crop corrections and recovery of a bounded sampling translation. Targeted TypeScript checks and the standalone Vite build passed. Browser checks confirmed original/guide comparison, opacity control, experimental-fit toggling with unchanged city coordinates, and restoration of third-level detail at 7.2× with real fog active.
