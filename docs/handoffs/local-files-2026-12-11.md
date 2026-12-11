# What was only on the main PC (2026-12-11)

This branch, `local/main-pc-2026-12-11`, is a snapshot of everything that sat uncommitted in Jan's main checkout (`C:\Users\janpe\CMPTProjects\cultivationGame2`, branch `map-preview-feel`) when the map work moved to another machine. It's cut from main at dfee0d3. It is a parking place, not work to merge as-is: take what you need from it onto a real branch.

The live map work is on `wm-world-map`. Read [maps-2026-12-11.md](https://github.com/janperolino/cultivationgame/blob/wm-world-map/docs/handoffs/maps-2026-12-11.md) and `wm-world-map.md` there first. This branch holds what that one doesn't.

## What's here, and what it's for

**The seeded village, PM2's starting point.**
- `src/dev/village-preview/generate.ts` and `generate.test.ts`: the deterministic layout generator (river, roads, square, lots, landmarks).
- `docs/mockups/pcg-village.{html,ts,css,md}`: its preview, at `/docs/mockups/pcg-village.html?seed=reedwater`.
- `output/imagegen/pcg-village/`: its art, force-added because `output/` is gitignored. That's the 16-piece building atlas, the valley ground and both prompts.

PM2 ("every city, town and village laid out from a seed") grows this up and restyles it in the world map's look.

**The December 10 map decisions.** These lead to WM and the place maps.
- `docs/handoffs/map-art-2026-12-10.md`: the session hand-over. Symbols over literal city scale, cities separate from terrain because they change, Enter City as its own map.
- `docs/handoffs/poi-picture-set-2026-12-10.md` and `map-art-approved-assets-2026-12-10.json`: the POI picture set and the approved asset list.
- `docs/map-art-revamp-plan.md`, plus `docs/mockups/poi-map-architecture.md` (the framed POI tiers and sizes).
- `docs/map-layer-production-plan.md`: marked rejected by Jan, kept as history only.
- `docs/mockups/approved-map-direction.html`: the approved terrain direction.

**River-Bend city studies, earlier tries at the city's look.** They're reference for PM1's art, not the direction.
- `docs/mockups/riverbend-3d.*`, `riverbend-hybrid.*`, `riverbend-painted-3d.*`, `riverbend-city-overlay.*`
- `riverbend-surface.ts`, `riverbend-footprint-brief.md`, `riverbend-modular-grounding.md`
- `tools/riverbend-surface-guide.ts`

**Other map mockups and tools.**
- `docs/mockups/border-wilds-3d.*`, `painted-relief.ts`, `map-geography.ts`
- `tools/map-geography-guide.ts` and `map-geography.test.ts`
- The preview's old helpers and their tests: `docs/mockups/map-camera.ts`, `map-poi-{frames,labels,pictures}.ts`, `tools/map-camera.test.ts`, `tools/map-poi-{labels,pictures}.test.ts`. These are superseded on `wm-world-map`, where they moved into `src/ui/map/camera.ts` and `poi.ts`.

**Terrain notes and edits.**
- `docs/terrain-materials/concepts/{border-wilds-study,border-wilds-style-reset,terrain-roster-study}.md`.
- Uncommitted edits to tracked files:
  - `docs/art-pipeline.md`
  - `docs/terrain-materials/preview.{html,ts}`
  - `docs/design.md` and `plan.md`, one paragraph each pointing to the December 10 art direction
- `outputs/`: texture tests, prompts and check metrics.

**The parked canyon work.** `docs/wip/canyon-slabs/` holds the canyon-slab and cliff-mesh edits, moved out of `src/` because upstream replaced the 2D ground they were built on. The full set, with its `ground.ts` and `groundView.ts` changes, is on its own pushed branch, `wip/canyon-slabs-before-pull`.

**Loose:** `done.md`.

## Not here

- `docs/art-direction.local.md` (the December 10 art direction) is on `wm-world-map`, waiting to be folded into `docs/art-direction.md`.
- The stylized map preview (`docs/mockups/stylized-map-preview.*`) and its study art are on `wm-world-map` too.
