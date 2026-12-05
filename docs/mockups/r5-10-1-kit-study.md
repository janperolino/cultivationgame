# R5.10.1 kit study: the canyon from authored pieces

2026-12-05, a planning study branched from R5.10 (`c-/r5-10-fight-3d-e7903e`, not merged yet).

The question: now that the fight is real three.js 3D, should the canyon's ground be built from authored 3D pieces
instead of geometry computed from the layout, and should collision come from the same pieces?

Jan raised two problems:
- **The look.** "The look could use A LOT of work. Since its 3d are we able to do different implementations or ways?
  Since arent completely limited to code now?"
- **Collision feels off.** The rules (`fight.ts`, `footing`) test the body's centre point against the 256-cell
  height grid. The drawn walls come from R5.7's coarser, chipped Voronoi columns (about 4.2 × 2.6 m) on a softened
  field. So a drawn wall and the real stop can be a metre or two apart.

**Short answer: yes, to both.** A small kit of cliff pieces sized to a grid, set by rules along the edges of a layout
snapped to that grid. Collision comes from the same snapped grid, so the walls and the stops agree by construction.
The painting is the look's material, plus the Codex textures R5.10 is already waiting on.

## 1. How shipped isometric ARPGs build their levels

Web survey, every claim tied to a source. Where two searches in a row found nothing, the search stopped, and the
table says so.

| Game | How the levels are built | Sources |
| --- | --- | --- |
| **Torchlight 1/2** | **Hand-made chunks placed by a generator.** A rule set gives the tile size, the chunk size in tiles and the chunk counts. TL2 chunks are always 1×1, and an outdoor area holds 18–23 of them. Chunks join by typed **exit tabs** that must match: walls, **cliffs**, roads, rivers, mesas. Inside a chunk, artists snap tileset pieces (floors, walls) together. **Collision is authored per piece** (white shapes block, red shapes are walkable), and path nodes are generated from it. "Jump Down Area" nodes mark ledges. Themes swap props on the same chunks. | [Outdoor chunk tutorial](https://docs.runicgames.com/wiki/Outdoor_Level_Chunk_Tutorial.html), [Rule sets](https://docs.runicgames.com/wiki/Rule_Sets.html), [Chunk types](https://docs.runicgames.com/wiki/Chunk_Types.html), [Runic level design Q&A](https://www.runicgames.com/blog/2011/05/20/level-design-q-a/) |
| **Path of Exile 1/2** | Indoor areas are generated room by room, outdoor areas tile by tile. Designers place nodes, the links between them carry an **edge type**, and tiles fill in along them. An outer wall is "walkable on one side and unwalkable on the other", and ground running off the edge is made unwalkable automatically: **walkability is tile and edge data**, not art. Rooms rotate and flip, tiles have heights, and set pieces are spread by the generator. | [Dan_GGG on generation](https://pathofexile.com/forum/view-thread/1998012), [Level design interview](https://pathofexile.com/forum/view-thread/1654235) |
| **Diablo IV** | Dungeons are built from **reusable tile-sets** with layers that switch on and off, and "tile-set transition scenes" join two sets. Foreground pieces are kept out of the play space. Terrain shaders **blend many tileable textures**, baked into virtual textures, with snow on up-facing rock and wear on edges. The open world is hand-built. | [Quarterly update, Mar 2022](https://news.blizzard.com/en-us/article/23788294/diablo-iv-quarterly-updatemarch-2022), [Graphics of Diablo IV](https://news.blizzard.com/en-us/article/23964183/iv), [GDC 2024, open-world art](https://schedule.gdconf.com/session/diablo-iv-the-art-of-open-world-sanctuary/899417) |
| **Death's Door** | **Hand-built levels**, grey-boxed in ProBuilder, then modelled in Maya and **hand-painted in 3D Coat**. Each area is meant to feel "handcrafted". (From a search summary: the Unity blog post now 404s.) | [Unity blog](https://blog.unity.com/games/crafting-intricate-environments-deaths-door) |
| **Last Epoch** | The one primary source: terrain tools paint wetness and blend dirt into the floor. Two dry searches on how the zones are laid out. | [Convergence level design](https://forum.lastepoch.com/t/level-design-changes-coming-in-convergence/52235) |
| **Diablo III** | Two dry searches. Some areas are fixed and some generated. A BlizzCon 2016 talk on "random generation and rulesets" exists only as a summary. | [BlizzPro summary](https://blizzpro.com/?p=69232) |
| **Tunic** | Two dry searches on its pipeline. The team values "the regularity of the grid" of the isometric view; its Unity post is gone. | [Game Developer interview](https://www.gamedeveloper.com/design/designing-content-for-no-one-an-interview-with-the-team-behind-tunic) |
| **Lost Ark, Torchlight III** | Two dry searches each. Job ads say Substance Painter; the one TL3 article is paywalled. | — |

**What they share:**
- **Authored pieces placed by a generator.** None of the games with real sources builds its cliffs from a height grid.
- **A cliff is an edge type:** the typed seam between two cells, so neighbours always match.
- **Walkability is authored data beside the art,** per piece or per edge, never guessed from the drawn mesh.
- **A small kit used over and over,** with themes or prop layers making one kit into several places, and
  transitions as pieces of their own.
- **The ground is blended tiling textures** painted per area, not a unique painting on every piece.
- **The painterly indies hand-build** from block-outs, then paint (Death's Door). That only works because their
  levels are fixed.

The full notes, with one more source per game, are in the session's notes folder (`kit-survey.md`).

## 2. The options for this game

Jan's tools: Blender (learning), image generation, Tripo and Meshy, and Codex for painting.

| Option | What it is | Look | Collision | Cost to Jan |
| --- | --- | --- | --- | --- |
| **A. Hand-built arenas in Blender** | Each arena modelled and painted whole: Death's Door's way. The rules read its heights from a render of the arena seen from straight above. | The best per arena, if the modelling is good. | Baked from the art, so it agrees, but each arena needs its height render and its breakable parts marked by hand. | **Highest.** Days per arena for a beginner, and every arena is new work. No fresh layout per fight (the canyon's layout is seeded today). Fine for a few hero arenas, wrong for the general case. |
| **B. A modular cliff kit, placed by rules** (recommended) | About 12–20 pieces per terrain, sized to a grid: wall modules one tier high, a taller variant, corners, end caps, a ramp, boulders, and the breakable stacks with their broken variants. The layout is **snapped to the kit's grid** (cells of 2 m, tiers of 4 m), and code sets the pieces along every edge between tiers, stacked to the drop, with rubble at their feet. The look's material paints them, so they need no textures of their own. | Shipped ARPGs' way. The pieces make the silhouette (long terrace bands, the anchor's broad blocks); painted strata carry the detail. As good as the pieces. | **From the same snapped grid**, so the drawn walls and the stops agree. The face stands 0.2 m proud of the line, and the body's radius covers the rest. | **Medium, once per terrain.** Pieces from Blender (block, chip, a few sculpt strokes) or Tripo/Meshy from a Codex-painted concept, then decimated. They must keep their sizes and pivots: the scans tried here failed because they didn't. One rules change: the layout comes out snapped, and footing tests the body's circle. |
| **C. R5.7's computed rock with Codex's textures** | Keep `rockGround.ts`. Codex paints the tiling strata material and the three ground patches (`art/terrain/To paint/canyon-kit/request.md`, part one). | Fixes the smear at the duel's zoom, not the structure: the walls still follow every kink of the layout, with R5.7's flat shards and hollow stacks. | Unchanged unless something else fixes it: walls drawn from columns, stops from points on a finer grid. | **Lowest.** Already asked of Codex. |
| **D. Mixes** | B for every cliff edge, with C's Codex textures as its paint. Hand-made hero props for the things that break (mesas, stacks, spires) and the odd set piece. A later boss arena can be A. | The kit's structure with the painting's surfaces. | B's. | B's, plus a prop now and then. |

**What the textures buy, whichever way:** every route needs Codex's tiling strata material and ground patches. They
are the surface. The question here is only where the shapes come from.

## 3. The mockup

`tools/look-study/kit.ts` renders the canyon from a kit, live at the fight's camera (orthographic, 40°), from the same
saved layout as R5.10's look study (print `canyon-m0w8e1`). It is drawn through the fight's own material, so only the
shapes differ.

1. **The layout is snapped** to a grid of 2 m cells, with heights in tiers of 4 m. Each cell takes the median height
   under it. A majority vote then smooths it, and any patch smaller than 8 cells is merged into its neighbours, so
   there are no lone pillars or pits.
2. **Every edge between tiers gets walls.** They come in runs, as modules 4 m wide (two cells), stacked one per tier
   of the drop. Each module is jittered: a little jut, a few degrees of turn, a 15% stretch, mirrored at random.
3. **A corner chunk** goes at each end of a run, and **boulders** are scattered at the feet.
4. **The tops** are the grid's own flat cells. A base floor sits under everything.
5. **`&grid`** draws the collision: a red band on the low side of every wall line, which is where a fighter would
   stop.

The pieces are **stand-ins modelled by script in Blender** (`tools/kit-blender.py`, headless; moved there, and its pieces to `public/kit/canyon/`, when R5.10.1 built the kit). Each one is
a stack of strata slabs, split by fractures and chipped by random planes. There are three walls, two corners and three
boulders, about 20 to 200 triangles each. They show the method. They are not the art. Jan's pieces would replace them
one for one, keeping the names, sizes and pivots.

![The kit beside R5.10 and the anchors](r5-10-1-kit/board.webp)

**What it shows:**
- **Structure.** The cliffs come out as terraces with straight runs and stepped tiers, the shape the painted arena
  has, where R5.10's rock zig-zags with every kink. The snap and the patch merge are what do this, and they would
  help any route, C included.
- **Collision agrees.** On the board's collision panels, the red band runs along the foot of every drawn wall. In
  R5.10, the stop and the drawn face are separate things.
- **Cost.** A duel's view is 121k triangles in 1,231 pieces, built in about 0.2 s. The wide crop is 278k, against
  R5.10's 156k for its duel. The pieces are merged into one mesh; instancing would cut that further, but needs the
  look's shader to read the instance's matrix.

**What it doesn't show:**
- **Good pieces.** The stand-ins read as stacked masonry: too square, too regular where a wall is tall. Up close, a
  few modules overhang where their slabs are set back. Better pieces are the art job, and the reason Jan's pieces
  matter. The look is only as good as the kit.
- **Surfaces at the duel's zoom.** They smear exactly as in R5.10, on the same stand-in textures, waiting on Codex.
- **Scans don't work as pieces.** Tried first: six Poly Haven CC0 cliff scans, simplified and scaled to each drop
  (bottom middle of the board). They came out as crumpled paper. Their sizes are random, their detail is
  photographic, and stretched to a 4 m tier they fight each other. Pieces have to be authored for the grid.

## Recommendation

**Option D: a modular kit placed by rules on a snapped layout, with collision from the same grid (B), painted by the
look's material with Codex's textures (C's paint). Hand-made props for the things that break.**

- It is what Torchlight, Path of Exile and Diablo IV do, and the survey found no shipped ARPG that computes its
  cliffs from a height grid.
- It fixes collision at the root. Walls and stops come from one grid.
- Walls and terraces never break (Jan's call in R5.7), so the kit can be static. The mesas and stacks that do break
  are already separate things in the rules (`things.ts`), so they become authored props with broken variants.
- Its cost to Jan is per terrain, not per arena: one kit of about 12–20 pieces makes every canyon layout.
- R5.9 (rock-block doodads by rule) becomes the stand-in kit's own method for terrains that don't have their pieces
  yet.

**Jan's call (2026-12-05): the kit.** "lets do the kit. im sure theres a way we can have pieces and rules good enough
that it looks good. ill even step in if i have to." The smear at the duel's zoom waits on the textures and doodads; it is
not the kit's job.

## Re-running

1. Serve: `look-study` in `.claude/launch.json`, port 5187. The layout is R5.10's: copy
   `docs/mockups/r5-10-look/field.bin` and `field.json`, or save them again as `r5-10-look.md` says.
2. The kit: `"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python
   tools/kit-blender.py` writes `public/kit/canyon/`. Those files are kept in git; they are tiny.
3. Render: `/tools/look-study/kit.html?cx=&cy=&gz=0&ppm=&w=&h=&save=<name>`. Pictures go to `docs/mockups/r5-10-1-kit/`
   (the PNGs are ignored by git; the board is kept).
   - The wide crop: `cx=25.9&cy=0&ppm=24.5&w=1536&h=1024` (the painted tile r3c3).
   - The duel: `cx=21&cy=-3&ppm=60`.
   - Flags: `grid`, `solo` (the pieces in a row), `cell`, `tier`, `patch`, `thingpaint`, `nofig`, `nomist`,
     `nograde`, `noao`.
