# The terrain line: what's still open (2026-12-06)

On 2026-12-06 the terrain line was gathered onto one branch, `c-/r5-10-fight-3d-e7903e`. Main came in first
(3d19074: R5.8, clothes, hair, VRM 1.0), then the line's sessions' branches. Those sessions are archived; this note
keeps what they left open. The branch was merged into main on 2026-12-07 (a71d5d2), and its session archived.

## What came in

| Branch | What |
| --- | --- |
| `main` (3d19074) | R5.8's figure code (`fig3d/layer.ts`, `look.ts`, `paint.ts`, `wardrobe.ts`), the clothes, the hair, VRM 1.0. Main's own lines for R5.8 and R5.15 were kept in `plan.md`. |
| `c-/r5-10-1-canyon-kit-f4cc11` | R5.10.1, the canyon kit: the 2 m by 4 m grid, the body's circle stopping on the wall line, the pieces placed by rules, the mesas breaking, Codex's paint, and figures that keep their depth as if upright. |
| `c-/friendly-bassi-eb3179` | The kit's look study (`r5-10-1-kit-look.md`, `&kitlook`), the model sheets (`model-sheets.md`, Jan's Tripo pieces behind `&tripo`), and the slope references. |
| `c-/priceless-jemison-43788b` | R5.10.6, the arena editor (`?rt&edit`, saves to `content/arenas`). |
| `exp/canyon-terrain-gen` | The terrace study (`r5-10-terraces.md`, `src/core/realtime/terraces.ts`). It isn't wired into the ground yet. |

## How the conflicts were settled

- **`fig3d/layer.ts`.** R5.8's figure code won, with R5.10's live mode (`figurePlace`, the ghost layer) and the kit's
  upright depth woven in. The upright depth now runs after dressing, so worn pieces get it too.
- **The live figures skip R5.8's paint filter.** It is a pass over the tiles, and the live figures have none. Check how
  a live figure reads beside the tiled ones.
- **`floatSword.ts`.** R5.8's stroke and the kit's level blade are both kept.
- **`world3d/world.ts`.**
  - The kit is picked by ground kind from the editor's registry (`RT_TERRAIN_KITS`), or as take B's columns with
    `&kitlook=b`.
  - The Tripo set pieces are still loaded.
- **`ground.ts`.** A saved arena is laid from its own grid. Otherwise the rules lay the kit, with the set pieces
  kept off the fighters' start spots.
- **`arena.ts`.** An arena's empty grid gained the set pieces' fields, `sets` and `setOf`. It has no set pieces of its
  own yet.

## Open, and whose call

1. **The kit's look: Jan's call, pending** (`r5-10-1-kit-look.md`, the six steps):
   - take A as the paint;
   - the column-shaped pieces;
   - diagonal pieces, or rules that learn diagonal edges (a `src/core` change);
   - dressing by rule;
   - the light raised to the painting's key (`look.ts`, the whole fight);
   - ledges.
2. **The layout as terrace bands** (`r5-10-terraces.md`).
   - To build: slope cells in the rules, slope pieces (Jan's Tripo references), and `terraceLayout` in place of the
     canyon plan, the old one kept behind a switch.
   - Open: a tier of 3 m or 4 m, the stumps' shape, and a butte on the upland.
3. **The frame time in a visible window: never measured.** Read the fight's counter
   (`?rt&f3d&dummy&ground=canyon&foes=8&allies=7`): `world`, `kit` and `3D`. R5.6's budget is about 9 ms for 16
   figures. The zoomed-in lag and the hitch on steps were never profiled either.
4. **The arena editor.**
   - A stroke rebuilds the whole kit (about 350 ms), so a long drag steps. The lever is rebuilding only the sectors
     the stroke touched.
   - The start spots aren't kept clear on a hand-made arena.
   - The scrub and rubble brushes wait on the doodads.
   - The editor should seed from the terrace layout once that's in.
5. **Jan's pieces** (`r5-10-1-kit/pieces.md`, `model-sheets.md`): the wall, corner and column pieces from Blender or
   Tripo, judged against the stand-ins. The Tripo pieces' feet need a finer trim.
6. **Codex's textures.** The ground smears at the duel's zoom. A later request asks for a warmer, grassier top tile
   and a cooler floor tile.
7. **Never looked at in a visible window since the merge.** Check the figures in the live 3D fight again, now that
   they are R5.8's and VRM 1.0, and that the merged fight still reads.
8. **R5.10.2 to R5.10.5** (the highlands, forest, field, pass and village kits) are boxed. They wait on the above.
