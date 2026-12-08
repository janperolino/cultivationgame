# Garment repaints (R4.3)

Retired 2026-12-08: the drawn 2D figures were removed (Jan's call), and with them the garment sheets in `src/ui/realtime/garments/`. Kept as history.

Completed 2026-12-03: all fourteen repaints are installed in `src/ui/realtime/garments/<id>.png`. See [done.md](done.md) for the handoff and [generation.json](generation.json) for the prompts and targeted corrections.

One request an outfit, to repaint its garment sheet with few large motifs now that the rig folds, tiers and ruffles the cloth itself (plan.md Log, R4.3; Jan: "the shapes in the texture should be bigger and fewer"). Each is the job's `request.md` as written into Jan's job folder (`cross-agent comms/garments/<id>-repaint/`, on the machine it was written on), kept here so it travels with the repo. Jan starts each job; nothing is painted until he does.

To paint one: give ChatGPT `src/ui/realtime/garments/template.png`, the outfit's current sheet beside it (`<id>.png`), `scholar.png` for the finish, and the request's text. Save the result over `src/ui/realtime/garments/<id>.png`; the outfit wears it with no code. The maiden first: hers is the one Jan called a carpet. Its `references/concept-01.png` is `outfit-concept-01.png` in Jan's ChatGPT garments folder.

The scholar has no request: his sheet is the finish the others match.

- [maiden](maiden.md)
- [daoist](daoist.md)
- [archer](archer.md)
- [assassin](assassin.md)
- [brawler](brawler.md)
- [demonic](demonic.md)
- [disciple](disciple.md)
- [general](general.md)
- [hunter](hunter.md)
- [monk](monk.md)
- [official](official.md)
- [swordsman](swordsman.md)
- [swordswoman](swordswoman.md)
- [wanderer](wanderer.md)

## R5.3

- [The trunk, and the skirt's inside](r5-3-trunk.md): the cloth the figures' lean bares; not started, drawn in code until then.
