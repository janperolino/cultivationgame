# Paused work: where the 3D lines stopped (2026-12-07)

On 2026-12-07 the hub archived its sessions: the terrain line (R5.10), the base body, the clothes and the hair. Their
work is in main, except the one branch named below. This page says what each left unfinished, so a fresh session
can pick it up. Read it with `plan.md`, which keeps the phases: since the plan audit (2026-12-07) every item below
has a box or a line there, under Status, The real-time line.

## Terrain: the fight drawn in 3D (R5.10)

**The full list is `docs/mockups/r5-10-open.md`.** Merged into main as `a71d5d2`: the canyon kit (R5.10.1), the kit's
look study and model sheets, the arena editor (R5.10.6) and the terrace study. In short:

- **Nobody has looked at the merged fight in a visible window.** Open `?rt&f3d&dummy&ground=canyon&foes=8&allies=7`.
  Check the figures (now R5.8's and VRM 1.0) stand right on the kit, then read the frame counter (`world`, `kit`,
  `3D`) against R5.6's budget of about 9 ms for 16 figures. The zoomed-in lag and the hitch on steps were never
  profiled.
- **The live figures skip R5.8's paint filter**, because it runs over tiles and live figures have none. Check how a
  live figure reads beside the tiled ones.
- **The kit's look is Jan's call, still pending** (`r5-10-1-kit-look.md`, six steps): take A as the paint, column
  pieces, diagonal pieces or diagonal rules (a `src/core` change), dressing by rule, the light raised to the
  painting's key, ledges.
- **The terrace layout isn't wired into the ground** (`r5-10-terraces.md`, `src/core/realtime/terraces.ts`). It needs
  slope cells, slope pieces and `terraceLayout` in place of the canyon plan. Still open: the tier height (3 m or 4 m),
  the stumps' shape, a butte on the upland.
- **The arena editor:**
  - A stroke rebuilds the whole kit (about 350 ms), so drags step.
  - Start spots aren't kept clear on hand-made arenas.
  - The scrub and rubble brushes wait on the doodads.
- **Jan's pieces and Codex's textures:**
  - The wall, corner and column pieces are still to judge against the stand-ins, and the Tripo pieces' feet need a
    finer trim.
  - The ground smears at the duel's zoom.
  - A warmer, grassier top tile and a cooler floor tile were asked for.
- **R5.10.2 to R5.10.5** (highlands, forest, field, pass, village) wait on all of the above.
- **Boxed since** (the plan audit, 2026-12-07): the look in a visible window and the frame time are R5.10.8, the
  kit's shapes R5.10.9, the terrace layout R5.10.10 and the editor's leftovers R5.10.11; the paint and the light are
  R5.10.7's.

## The base body (Blender)

The female and male bases are in `art/source/3d/base/` (gitignored, local only; `basebody-f.blend` is the main file)
and in the game as `public/fig3d/basebody-f.vrm` and `basebody-m.vrm`. Their underlay pictures for garments are in
`art/source/3d/garments/silhouettes-f/` and `silhouettes-m/`. Unfinished:

- **Build sliders** (muscle, weight, bust, hips as shape keys) were offered and never made. The VRM 1.0 converter
  carries shape keys through, so nothing blocks them.
- **The male has nothing to wear.** No garment or hair is made for `basebody-m` yet.

## Clothes and hair

In main: the black-and-gold robe, the pink robe, the bell dress, Robe 1 (Jan's Marvelous Designer dress), and three
hairstyles plus the half-up bun, all VRM 1.0 in `public/fig3d/`. The outfit sheets and reference photos are in
`art/source/3d/garments/designs/`. Unfinished:

- **The black-and-gold robe lets her legs through the skirt at a sprint** (the knee out the front, the heel out the
  back), and its hem bunches over her feet in the wide stance. Two spring fixes failed. The clothes session
  recommended weighting each skirt panel to the thigh and shin like wide trousers, with springs only on the hem (how
  VRoid builds long skirts). VRM 1.0's capsules, per-joint settings and joint limits are now possible but untried.
  Since then (2026-12-07) Jan's call is skirt bones baked into the clips (R5.20), after he redoes the outfits for
  them; the cloth solver (R5.13) is parked half-built as the fallback.
- **R5.12, the garment bind, is in main and ticked.** `r5-12-garment-bind` holds one commit past main (6fccb2d:
  garment-fit sizes a sleeveless gown by its collar; garment-export unhides what it exports).
- **The Blender spring check (`tools/blender/garment-spring-check.py`) still predicts VRM 0 springs.** It only
  matters if clothes stay on spring bones rather than the solver.
- **Robe 1 isn't in the game's wardrobe**, so the fight doesn't load it. It exists only as a file.
- **Hair 3's long side locks press into her chest.**
- **The Figure menu** (switch bodies, garments and hairs in the 3D gallery) was built but left unmerged, as Jan chose:
  branch `experimental/clothes-figure-menu`. It shows one item at a time; a hair with a dress needs the gallery to
  dress her piece by piece.

## Branches kept

- `r5-12-garment-bind`: R5.12, in main but for its last commit (6fccb2d).
- `r5-13-cloth-solver`: R5.13, half-built (the solver runs on the red gown in the gallery). Parked as the fallback.
- `r5-16-skirt-bones`: R5.16, begun (skirt chains on thigh constraints, a headless skirt check, and the garment
  skill's notes on how anime games rig long skirts). Parked: R5.20 bakes the same bones into the clips.
- `experimental/clothes-figure-menu`: the gallery's Figure menu.
- `experimental/r5-8-base-figure`: the MakeHuman/MPFB bases (superseded by the Tripo bases).
- `exp/canyon-terrain-gen`: the terrace study's branch (its work is in main).
- `codex/four-rig-study`: Codex's four-facing rig study.
