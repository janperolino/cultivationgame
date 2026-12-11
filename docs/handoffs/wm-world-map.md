# WM hand-over (2026-12-11, paused mid-build; finished the same day on the new machine)

Branch `wm-world-map`, cut from local main at 217bb05. Paused at Jan's request to move to another machine.

The wider picture (the place maps after WM, the city map that exists, and the files still only on Jan's main PC) is in [maps-2026-12-11.md](maps-2026-12-11.md).

## To pick up on another machine

```powershell
git fetch origin
git switch wm-world-map
npm install
```

Then tell the session: "continue phase WM from docs/handoffs/wm-world-map.md". The talk with Jan is done (below), so don't hold it again: go straight to *Left to do*. The phase spec is in `plan.md` (Docs and art, The maps; the spec is under Backlog, The maps). Everything WM needs is on this branch: the preview (`docs/mockups/stylized-map-preview.*`), the study art and its prompts (`art/map/stylized-study/`), and Jan's December 10 notes (`docs/art-direction.local.md`). The cross-agent comms folder is local to Jan's main PC. If it isn't on this machine, write the Codex job to `docs/handoffs/wm-codex-job-1/` instead and tell Jan.

## Settled with Jan in the opening talk

- **Reference files:** copied into this branch from the `map-preview-feel` checkout: the preview, its camera, the POI helpers, their tests and the study art (`art/map/stylized-study/`). `docs/art-direction.local.md` (copied into this branch) still has to be folded into `docs/art-direction.md`, then deleted.
- **Levels:** three authored levels over land. The overview with the faint relief under it, 8 regional tiles (the 2×4 grid), and about 45 close tiles (3×3 inside each regional tile, open sea skipped). Max zoom 18× the fitted view (`STYLIZED_MAX_K`, where the close tiles draw pixel for pixel), as the preview has it now.
- **Alignment:** repaint every layer from the atlas guide (guide crop as layout, the preview art as style), then fit and overlay-check. No warping of the preview art.
- **Painter:** **Codex paints and fits** (Jan's pick). Jobs go through `C:\Users\janpe\CMPTProjects\cross-agent comms\`, one job per level or row, and Jan starts each one. Claude checks every tile against the guide before it goes in. The first job is the overview and the relief, then the March row.
- **Column:** keep the 430 px column and its tabs as they are, no polish (the UI revamp comes later).
- **Clicks:** a click on a place reads it: it lights up, the map slides it clear and its tip should stay pinned. A double-click sets the course there and flies in. A click on open ground still sets a course, and right-click keeps its menu.

## Built so far (not yet run in the browser)

- `tools/map-stylized.ts`: takes `art/map/<region>/stylized.json` and ships `public/map/<region>/stylized/` (overview and relief as webp, tiles feathered and cut into chunk pyramids), then writes each pyramid back into the manifest. It has been run for qm-bianhuang with the preview's study art standing in.
- `src/ui/map/camera.ts` (moved from the mockup) with `camera.test.ts`.
- `src/ui/map/poi.ts`: kinds, marks, frames, names, sizes and `ZOOM_1` (0.0061 px/li, the preview's fitted view), with `poi.test.ts`. The mockup now imports these from here.
- `src/ui/art/map/poi/*.webp`: the eight portraits.
- `src/ui/map/places.ts`: `PlaceLayer`, the preview's layout by priority, fades, hover, and hit boxes.
- `src/ui/map/art.ts`: draws the stylized regions in three blended levels (`stylizedBlend`), through the shared `drawChunks`.
- `src/ui/map/draw.ts`: the pieces, the A5.3 painted places, the landmarks and the seals are gone, and the place layer draws instead. `pickAt` reads the layer. `placeLabels` keeps out of the room the places hold. `src/ui/map/landmarks.ts` is deleted.
- `src/ui/MapScreen.tsx`: the camera is wired in (a rAF `kick` loop, wheel, glide, keys, flying buttons, `reveal`, `onDouble`).

## Finished on the new machine (2026-12-11)

All six below are done: the lint fixed (the camera and the place layer kept in `useState`, the reframe in a layout effect, the view a snapshot the frame loop sets), the selected place's tip pinned beside it, the captures taken, the art direction folded into `docs/art-direction.md` and `art-direction.local.md` deleted, the pipeline section written, and the first Codex job written to `docs/handoffs/wm-codex-job-1/` (the comms folder isn't on this machine). Next: Jan starts the Codex job; Claude checks what comes back and writes job 2, the March row.

## Left to do (as it stood when paused)

1. `npx tsc --noEmit` passes. `npx eslint src/ui` has 5 errors in `MapScreen.tsx`, all react-hooks `refs`/`immutability`: the camera, the place layer and the `kick` loop are read from refs during render (`cam.current`, `layer.current` in `scene`, `camera.reframe` in render). Fix by keeping the camera and layer in `useState(() => …)` (stable objects), doing the reframe in a `useLayoutEffect`, and reading the view from a state snapshot the rAF loop sets.
2. Pin the selected place's tip (it shows on hover only so far).
3. `npm run capture` the map: far, mid (March) and close (River-Bend). Check fades, hover, a double-click, and the fog strength over the unlifted art.
4. Fold `art-direction.local.md` into `docs/art-direction.md`. Add an art-pipeline section for the stylized map (manifest, tool, Codex job flow).
5. Write the first Codex job (overview and relief from `art/map/qm-bianhuang/guide.png`, with the study art as style, then fit) into cross-agent comms.
6. `npm test`, `npm run lint`, `npm run build`; tick WM in plan.md, add a Log entry under Main line, commit as `WM: …`. Squash or replace the WIP commit.

Note: the full Border Wilds paint-over comes after the Codex jobs. WM's "Done when" needs those tiles in; until then the preview's study art stands in.
