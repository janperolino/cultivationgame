# Framed POI map architecture

**Latest state: rollback requested by Jan.** The later geography/camera experiments below are reverted from the active preview. Earlier stylized artwork, its earlier zoom behavior, and gold/bronze frames are restored. Treat those later notes as historical, not instructions to reapply them.

**Latest geography pass:** default terrain is the new atlas-aligned stylized draft, using direct world rectangles and canonical coastline clipping. See [the layer production plan](../map-layer-production-plan.md). Zoom-in now respects native draft resolution at the current location. All HQ layer replacements remain pending. Earlier terrain and original terrain remain comparison options.

December 10, 2026. Working preview experiment requested by Jan. No production-map or live-save changes.

**Camera correction:** preserve the stylized artwork; Jan explicitly rejected replacing it with the original rendering. Original terrain is available only as an optional comparison. The real atlas supplies place/road coordinates and world scale. Camera policy is now shared with production in `src/ui/map/camera.ts`: maximum .16 stage px/li, default place focus .03, farthest view fits charted bounds with 15% room. Resizing preserves world scale. The former 8.5× art-study cap no longer limits the camera. Earlier relative zoom figures below describe visual blend tuning, not current camera limits. Blends use a fixed .004 stage px/li reference, independent of viewport and how much is charted: majors .0066–.014, minors .0152–.0232 stage px/li. Terrain-detail transitions use that same fixed reference. The existing stylized paintings still have provisional geographic registration and limited authored detail coverage; camera parity does not establish terrain-registration accuracy.

## Three visual bands, continuous camera

| Band | Terrain | Major POIs | Minor POIs |
| --- | --- | --- | --- |
| Overview (about 1–1.65×) | Broad region, ranges, fog and charted routes | Gold category marks; important names where space permits | Smaller subdued category marks; names on hover or selection |
| Regional (about 1.65–4.8×) | March relief gradually resolves | Symbols fade into large gold diamond portraits between 1.65 and 3.5×; name ribbons | Stay as symbols through 3.8×; small bronze portraits begin resolving thereafter |
| Close regional (about 4.8–8.5×) | Close terrain detail fades in; view remains aerial and distant | Large portraits, ribbons, bounded screen size | Bronze portraits fully visible by 5.8×; remain substantially smaller; outside labels on hover, selection, or when close enough and space permits |

Minor labels can appear automatically from 6.5× when collision checks allow. Known symbols remain clickable at overview. Revealing a picture never reveals an unknown or hidden location.

Terrain is independent: March detail fades from 2.4–4.4×, nested detail from 4.8–7×. Detail coverage remains the existing authored sample patches. Maximum camera zoom remains 8.5×. These values are prototype tuning, not fixed world rules.

## POI data and rendering

1. **Location and knowledge:** canonical coordinates, fog, discovery and hidden-site state.
2. **Category:** chooses one of eight reusable first-pass pictures and one chart glyph. Unique major-place pictures are deferred.
3. **Importance tier:** determines gold versus bronze, portrait size, label treatment and reveal thresholds. Initially, canonical named atlas POIs, famous places and Pacified Fort are major. Other generated sites and ordinary towns/villages are minor. This rule is independent of category and selection; authored overrides can replace it later.
4. **Picture:** independent raster image, clipped to a diamond over a painted-tone backing. Existing transparent artwork stays intact on disk.
5. **Frame and name:** runtime Canvas geometry; large double gold edges and small geometric ornaments plus dark ribbon for major portraits; thin muted bronze edges for minor portraits. Labels come from place data, not generated pixels.
6. **Anchor and selection:** bottom diamond tip points toward the true map location. Selection adds a fine highlight and retains the existing location ring; it does not upgrade a minor place to major.

At 100% size, major portraits range roughly 110–270 screen pixels across as you approach, and minor portraits roughly 40–77px. Actual sizes depend on category, importance and zoom; the user size slider is still available.

Pictures crossfade with marks. Size remains bounded rather than expanding indefinitely with world scale. Major locations win placement priority. If a minor portrait would collide, its small category symbol is tried instead; if even that collides, it is omitted until there is room. Name placement also checks overlap.

## Scope

- Working source: `stylized-map-preview.ts`, `map-poi-pictures.ts`, `map-poi-frames.ts`.
- New frames can be toggled off for comparison using **Diamond portrait frames**.
- Generated category art: `output/imagegen/poi-picture-set-2026-12-10/`; exact prompts are preserved there.
- Frozen terrain reference remains unchanged.
- Permanent terrain-integrated places and separate enterable city maps remain deferred.
