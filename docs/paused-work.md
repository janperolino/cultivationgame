# Paused work: where the 3D lines stopped (2026-12-07)

On 2026-12-07 the hub archived its sessions: the terrain line (R5.10), the base body, the clothes and the hair. Their
work is in main, except the one branch named below. This page says what each left unfinished, so a fresh session
can pick it up. Read it with `plan.md`, which keeps the phases.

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
  The planned cloth solver (R5.12 to R5.14) may make all of this moot.
- **R5.12, the garment bind, is open** on `r5-12-garment-bind` (kept, not merged).
- **The Blender spring check (`tools/blender/garment-spring-check.py`) still predicts VRM 0 springs.** It only
  matters if clothes stay on spring bones rather than the solver.
- **Robe 1 isn't in the game's wardrobe**, so the fight doesn't load it. It exists only as a file.
- **Hair 3's long side locks press into her chest.**
- **The Figure menu** (switch bodies, garments and hairs in the 3D gallery) was built but left unmerged, as Jan chose:
  branch `experimental/clothes-figure-menu`. It shows one item at a time; a hair with a dress needs the gallery to
  dress her piece by piece.

## Branches kept

- `r5-12-garment-bind`: the open R5.12 phase.
- `experimental/clothes-figure-menu`: the gallery's Figure menu.
- `experimental/r5-8-base-figure`: the MakeHuman/MPFB bases (superseded by the Tripo bases).
- `exp/canyon-terrain-gen`: the terrace study's branch (its work is in main).
- `codex/four-rig-study`: Codex's four-facing rig study.
