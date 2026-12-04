# Garment repaint handoff

From: Codex, 2026-12-03.

All fourteen requested sheets were repainted with built-in image_gen and installed as 2048×2048 PNGs in `src/ui/realtime/garments/`:

- maiden.png: pale organza, plain front and sides, pale peonies contained on back and sleeve.
- daoist.png: larger cranes and clouds, quieter violet cloth, slim trigram trim.
- archer.png: plain black skirt and white gauze, one large plum spray on the back.
- assassin.png: plain dark cloth, larger tears and wraps.
- brawler.png: rough brown cloth, bold sash stripe, large wear and mends.
- demonic.png: plain black/violet silk, thin red piping, one large back flame.
- disciple.png: white and blue cloth, one large back cloud emblem; small upper crest removed.
- general.png: larger lacquer lames, one large back emblem and one cape emblem; side bosses removed.
- hunter.png: larger tawny fur tufts, plain coarse brown cloth; unwanted gold decoration removed.
- monk.png: plain saffron robe, six large kasaya fields, dark red seams.
- official.png: plain court-red robe, torso and back rank badges, slim wave hems.
- swordsman.png: plain slate hemp, large mend, plain red scarf.
- swordswoman.png: plain plum silk, one large back plum branch, ivory scarf.
- wanderer.png: pale coarse cloth, fewer large patches and rents.

The existing scholar sheet remains the finish reference. Each original request remains alongside this note; `generation.json` records the shared prompt and later overrides/corrections. Generated originals are kept locally in `art/garment-repaints/outputs/` (ignored by git), with the generator copies also retained in Codex's generated-images folder.

## Adjustments and limits

- The generator returned 1254×1254 images despite the requested 2048×2048 size. Final game sheets were resized with Sharp/Lanczos to 2048×2048; this is an upscale, not native 2048 detail.
- The maiden's separate concept-01 reference was unavailable on this machine. Her written brief, current sheet, layout template and scholar finish reference supplied the direction.
- Atlas sheets were visually inspected and targeted corrections generated where motifs spilled onto other panels or old decoration persisted. No in-game animation preview was performed.

## Verification

- All fourteen installed files decode as 2048×2048 PNGs.
- Tests: 115 files, 1,672 tests passed (`node node_modules/vitest/vitest.mjs run`).
- Build: TypeScript check and Vite production build passed; all fourteen garment PNGs were found in the generated bundle.
- Lint: failed with eight unused-import errors in concurrently modified `src/core/realtime/fight.ts` (`hitThing`, `rubbleAt`, `stepThings`, `thingHit`, `tierAt`, `trunkAt`, `underFall`, `RtThing`). That file and the concurrent terrain work were not edited as part of this repaint task.
- New handoff documentation passes Prettier's formatting check. `git diff --check` passed when checked.
- `npm` was unavailable on the shell's PATH, so checks used the equivalent local package entry points through Node.
