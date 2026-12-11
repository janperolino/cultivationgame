# Current preview: how the map handles

December 11, later: a pass on how the map feels in the hand, ahead of moving it into the game. The art, the three detail levels, the POI sizes and the fog are unchanged.

- **One camera.** All movement goes through `map-camera.ts`, which has no DOM and no clock of its own and is tested in `tools/map-camera.test.ts`. Its tunables sit together in `FEEL` at the top: wheel step, zoom ease, glide, flight length, edge slack.
- **Wheel** eases to its target and holds the point under the pointer still; notches that arrive while it eases add up. A pinch on a trackpad is read as a finer zoom. Zoom stops at the fitted view (it used to run out to 0.7×, past what **All** shows).
- **Drag** holds the grabbed point under the pointer, starts after 4 px so a click never nudges the map, and glides on when let go while moving. Pressing a moving map stops it without selecting anything. The map can no longer be dragged off the screen.
- **Every button travels** rather than cutting: All, You, the zoom buttons, Go to place and the study shortcuts. A flight is one zoom about a fixed point, 0.26 to 0.95 s by distance.
- **Click** a place to read it; if it sits under the panel or at the edge, the map slides just far enough to clear it. **Double-click** a place (or Go to place) to travel to it, close enough that its picture has resolved (4.5× major, 6.2× minor) and never zooming out from somewhere closer. Double-click open ground to zoom in there.
- **Hover** lights the place under the pointer: its ring, its frame and its name.
- **Places fade** in and out over 170 ms as room opens and closes, and run off under the panel and the screen's edge instead of blinking out when their name touches it.
- **Keys** work without clicking the map first: arrows move, + and − zoom, 0 shows the whole region. They are left alone inside the panel and its controls.
- **The panel** is the place card, with the study's controls folded under it in four groups (Landmarks, Exploration, Artwork, Geographic alignment pilot), closed on load. Every control keeps its id.

`window.mapPreviewState` gains `moving` (`zoom`, `glide`, `fly` or null), `visiblePlaces` and `drawMs`. A smoke test that clicks a shortcut should wait for `moving` to be null before reading the camera.

The standalone bundle at `output/interactive-map-preview/` has not been rebuilt for this pass.

## Earlier revision: framed POIs and responsive controls

December 11 update: major portraits are 28% smaller and minor portraits 40% smaller at the default size setting. Zoom now reaches 18×. Every displayed place has a centred name below its anchor when **Place names** is enabled. Major portrait ribbons sit entirely below the diamond. Names wrap, are clickable, and reserve collision space together with the symbol; they no longer move to either side or depend on hover. Crowded places resolve as space becomes available on zoom. Portrait size stays bounded at deeper zoom.

The active preview is **http://127.0.0.1:5192/docs/mockups/stylized-map-preview.html#riverbend**. It retains the earlier stylized terrain and gold/bronze diamond portraits described in [the latest handoff](../handoffs/poi-picture-set-2026-12-10.md), with the size, zoom and name changes above. Later geography/camera experiments remain reverted.

The place panel can now be hidden to inspect the map. At widths of 700px or less it starts closed and opens over the map without changing its framing. Map placement and label clipping follow the available space instead of a fixed 400px left margin. Disabling painted symbols no longer suppresses major place names. Invisible overview portraits no longer reserve full diamond height. The standalone bundle at `output/interactive-map-preview/` has been rebuilt.

This completes a controls/layout pass; final high-resolution terrain coverage, geographic registration and game integration remain separate unfinished work. The following notes document prior iterations.

## Earlier revision: eight painted POI categories

The existing `stylized-map-preview.html` now uses a single matching painted symbol atlas for cities, sect/faction seats, villages/towns, ruins, forts/outposts, caves/mines, shrines/realms, and wild landmarks. This is a new visual revision for review, not an approved final art set. The previous terrain images, three zoom levels, geography and fog implementation remain in place.

The expanded **Painted POI legend** shows all eight silhouettes and focuses a known example when clicked. **POI type** filters the map by category. **Reveal all sample POIs** explicitly changes the isolated sample to Region explored; unknown places otherwise stay hidden. The previous River-Bend city treatment remains available for comparison.

Cities use a broad walled roof mass, sects a tall terraced ridge, villages a low open group, and ruins roofless broken stone. Symbols have bounded zoom-dependent sizes, restrained atlas wash, soft contact shading and terrain reflection. Priority-based collision handling keeps neighboring symbols apart. Labels avoid symbol silhouettes and other labels; rectangular hit areas cover every visible symbol. Clicks retain the real place ID and lore.

The bundle at `output/interactive-map-preview/` has been rebuilt. The existing server serves it at **http://127.0.0.1:5182/docs/mockups/stylized-map-preview.html#riverbend**; refresh an already-open tab to get the new bundle.

Artwork, full prompt, category caveats and dimensions are documented in [the atlas notes](../../output/imagegen/poi-symbols-2026-12-10/README.md). Generation used built-in imagegen. Checks: category/size tests, targeted and project TypeScript, standalone Vite build, and browser review at the same URL. No live-game renderer, atlas coordinates, save formats, or frozen approved-terrain bundle are replaced.

## Earlier landmark experiments (history)

**Not visually approved:** Jan ended this session dissatisfied with the current symbols. Details below describe experiments. Start the next session from [the handoff](../handoffs/map-art-2026-12-10.md) and the saved terrain-only snapshot.

Latest revision: River-Bend now uses a single more painterly city image. Default symbols are larger (River-Bend about 48px far / 165px close / 175px maximum). A toggleable atlas paint treatment mutes colors and applies restrained brush grain at far zoom, fading away completely by 5.8×. **Compare earlier river-city icon** provides a direct artwork comparison. The fort and sect images remain earlier references. See `output/imagegen/map-symbols-2026-12-10/02-painterly-notes.md` for implementation/provenance. This supersedes earlier default symbol-size values below.

The main world-map preview has returned to the approved three-level painted region and 8.5× zoom limit. The literal city footprint/terrain patch experiment below is superseded and retained as history. **Focus River-Bend landmark** centers its separate painted symbol at regional scale. Toggle **Painted landmark symbols**, adjust **Symbol size**, or expand **Example landmark symbols** for river-city, fort and sect prototypes. Examples can focus their corresponding real locations. Discovered symbols stay readable above fog; sketched symbols are dimmer; unknown places remain hidden.

Symbols intentionally exaggerate scale and have provisional importance tiers. Automatic growth/prosperity rendering and Enter City maps are future work. The terrain images, world coordinates and saves are unchanged. See `output/imagegen/map-symbols-2026-12-10/README.md` for source frames and prompt provenance.

# Interactive stylized map study

Open `/docs/mockups/stylized-map-preview.html` on a Vite development server. The standalone build is under `output/interactive-map-preview/`; serve the repository locally and open `/output/interactive-map-preview/docs/mockups/stylized-map-preview.html`.

## Controls

- Drag to pan; scroll or use +/− to zoom. Keyboard: focus the map, then use arrows, +/−, and 0 to fit.
- **Zoom blend** keeps the cartographic overview with faint regional relief beneath it; the local March tile fades in between 2.4× and 4.4× relative to the fitted overview. **Overview** pins the cartography; **Detail area** shows the full local tile within its coverage.
- **Try the March detail section** jumps to the one available high-resolution tile. **Detail boundary** shows its exact source-crop footprint. Other areas still use the provisional full-region artwork.
- **Try third-level detail** shows the nested higher-resolution tile at a wider 7.2× framing, rather than the earlier 11× close-up. It fades in from 4.8× to 7× zoom. The March shortcut is also wider at 4.5×. Toggle **Third level on zoom** to compare the parent image at the same zoom. **Detail boundaries** shows the parent footprint in gold and nested footprint in blue-green. **Detail area** pins level two, while **Zoom blend** enables all three levels. Maximum zoom is now 8.5× instead of 16× so even the deepest view retains regional distance.
- **All** fits the full artwork; **You** focuses the sample traveller.
- Click a place to read its actual lore. **Focus place** centres it; **Scout here** reveals it in this preview only.
- Switch exploration presets, toggle fog/clouds, change fog opacity, or hide names and roads.

## What is real and what is provisional

This study imports the existing Border Wilds region generation, canonical places/roads, and `src/ui/map/fog.ts`. Fog is generated from an isolated sample exploration state. It never imports the live game store or reads/writes saves.

The overview uses `09-full-border-wilds-small-symbols.png`, with `06-full-border-wilds-regional-scale.png` as a faint regional-relief backdrop. One genuine local detail image, `11-march-detail.png`, adds smaller ridge branches, canopy groups and karst formations within a crop of source painting pixels x=288, y=576, width=384, height=288. It is mapped to that exact footprint and feathered by 10% of its short side. The generated tile is 1448×1086, providing about 3.77 times the source crop's linear resolution. The crop manifest and exact image-generation prompt are saved beside it.

This is one prototype tile, not a full detail set. The overview and full-region painting still differ geographically. The local generated painting preserves major features approximately but also reinterprets some internal relief; crop registration and edge feathering do not prove feature-perfect alignment. Actual place/road positions and original guide fitting are reused without modifying the atlas. Close zoom outside the March tile still exposes the full-region painting's limited resolution. The preview is intended to reveal these transition limitations before broader asset work.

The third level uses `12-riverbend-close.png`, generated from an exact 544×408 crop of the March image at parent-image pixels (360, 360). Its `12-riverbend-close-frame.json` maps that crop through the parent frame into the original 1024×1536 painting coordinates. It resolves smaller ledges, gullies, talus, trees and vegetation groups. It is also feathered by 10% of its short side and inherits the same registration caveat; the high-resolution third level exists only within this nested footprint.

Cloud sprites are the existing game's fog artwork. This helps judge their compatibility with the new cartographic treatment; the cloud toggle allows comparison without them.

No runtime map, game UI, source painting or save is replaced. The controls and sample scouting are for visual review, not a new game mechanic.

## Build

From the repository root:

```powershell
node --input-type=module -e "import {build} from 'vite';await build({configFile:false,base:'./',build:{outDir:'output/interactive-map-preview',emptyOutDir:false,rollupOptions:{input:'docs/mockups/stylized-map-preview.html'}}});"
python -m http.server 5180 --bind 127.0.0.1
```

The dedicated build avoids running the full game's development configuration and emits a static preview with its artwork and cloud assets bundled locally.
# Geographic alignment controls

## City layer on the world map

The main preview now loads the separate dense River-Bend city and the proposed terrain-only river-bend plate. **Zoom to River-Bend city** stays in the same world-map canvas and moves to the actual atlas pin at 182,300 / 220,300 li; **All** returns to the full region. Scroll/pan continue across these scales. Append `#riverbend` to start at the city. **Separate city layer** and **Proposed river-bend terrain** are independent controls; neither is baked into the other.

The city raster is placed at 50 li bounding width. Using the earlier local composition, the 1448px terrain plate consequently covers approximately 81.6 li horizontally, rather than its earlier requested (but not achieved) 240-li concept framing. This is a provisional local design anchored to the city pin, not a surveyed river course. It does not alter canonical atlas data. The original regional art and its three transitions remain available at their approved framing; the extended zoom exists to inspect the city footprint.

At the prior 7.2× regional detail view, the city is about 1–2 screen pixels across depending on viewport. Keep the region marker/name visible rather than silently enlarging the city thousands of times. The local terrain fades in as the real city footprint grows from 2 to 14 pixels; its edges are feathered. Surrounding artwork becomes visibly blurred between the regional and site scales: intermediate geographic coverage, river continuity, road approaches and terrain-edge blending remain unfinished. This prototype makes that gap visible; it does not establish a finished seamless map.

Verified: targeted TypeScript check, standalone Vite build, full-region view, original third-level framing, city-focus shortcut, and independent city/terrain visibility in the browser. No game saves or shipped map assets are changed.

Expand **Geographic alignment pilot** and choose **Inspect River-Bend alignment** to compare the art against the original painting or canonical atlas guide. Use opacity to inspect drift. The experimental fit is off by default; the atlas locations never move. Inspection temporarily hides fog. See [findings and limitations](riverbend-alignment-audit.md).

