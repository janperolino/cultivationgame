# R5.7 cliff study: irregular painterly cliffs on a procedural canyon

2026-12-05. A study, not a build. The question: how to draw irregular, painterly cliff faces for a procedurally laid-out
canyon, at the fight's fixed 40° orthographic camera with fixed light, close to the painted canyon
(`art/terrain/To paint/canyon-190m/outputs/`). Every picture is the same layout (print `canyon-m0w8e1`, the dev fight's
default arena) at the duel's zoom (24.5 px a metre), beside the painting's tile of the same place.

**Jan's call, on seeing prototype A:** procedural it is ("WE ARE ABSOLUTELY GOING PROCEDURAL IF YOU CAN DESIGN TERRAIN
LIKE THIS"). He expects the unique and weird terrain to be the hard part, and simpler kinds (forest, fields, villages
and cities) to come easier.

## Survey: how shipped games get irregular cliffs

| Way | Shipped examples | What makes it read as irregular | Cost to us |
| --- | --- | --- | --- |
| A 3D scene rendered, then painted over | Pillars of Eternity (Maya passes, then a paintover; [80.lv](https://80.lv/articles/how-isometric-environments-are-made/)), Disco Elysium (a 3D block-in rendered and cut into camera-projected tiles; [devblog](https://discoelysium.com/devblog/2016/08/18/tiling-of-the-world)), Diablo II (pre-rendered in 3ds Max) | One continuous render under one light, so there are no seams; the form is real geometry | A painting per layout. It doesn't fit a procedural layout, but its first half (real geometry under one light) transfers. |
| Autotile, Wang or dual-grid pieces | Factorio's cliffs, segments placed on cell edges where the height crosses a level, runs kept to clean lines ([FFF #219](https://cf-www.factorio.com/blog/post/fff-219)); blob and dual-grid sets ([boristhebrave](https://www.boristhebrave.com/2023/05/31/quarter-tile-autotiling/)) | Every piece meets its neighbour at fixed join points, so pieces always join; the art inside is as ragged as you like | About 16 pieces × 3–4 variants per tier, painted to match at the joins. Our walls run in any direction, so they would have to be snapped to a grid first. |
| Kitbashed rock meshes | Horizon Zero Dawn's GPU placement of 500+ asset kinds ([Guerrilla](https://www.guerrilla-games.com/read/gpu-based-procedural-placement-in-horizon-zero-dawn)) | Overlapping meshes break the silhouette, and each face takes its own light | High without a 3D artist. Scanned rocks are photoreal and fight a painted look. |
| Rules placing meshes along terrain | Far Cry 5 and Ghost Recon Wildlands, cliffs and rocks placed by Houdini rules ([SideFX](https://www.sidefx.com/learn/talks/procedural-world-generation-far-cry-5/), [80.lv](https://80.lv/articles/procedural-technology-in-ghost-recon-wildlands/)) | Rules place the pieces and noise varies them | The logic is portable; the tool (Houdini) isn't needed. |
| Triplanar texturing | Standard in 3D terrain ([Ben Golus](https://bgolus.medium.com/normal-mapping-for-a-triplanar-shader-10bf39dca05a)) | Only with real geometry under it: on a smooth heightfield it smears | Hours. It is our earlier GPU shader's failure mode when used alone. |
| Real 3D kept live under an orthographic camera | Tunic (orthographic, [Unity blog](https://blog.unity.com/games/smoke-mirrors-and-scrolling-textures-behind-the-scenes-of-tunic)), Octopath's HD-2D ([Unreal](https://www.unrealengine.com/spotlights/octopath-traveler-s-hd-2d-art-style-and-story-make-for-a-jrpg-dream-come-true)) | Real faces each catch the light their own way, and the outline is the actual geometry | Medium. It joins seamlessly because the cliff is one mesh, and three.js is already in the game for the figures. |
| Stratified rock by rule | Gaea's Stratify and Terrace ([docs](https://docs.quadspinner.com/Reference/Erosion/Stratify.html)), Houdini Strata | Bands by world height with hard steps and grooves | A day as a shader. It only helps on top of a stepped, broken shape. |

The pattern across all of them: **no shipped game makes a heightmap be the cliff.** The cliff is either real geometry
under one light (rendered live or baked) or art pieces placed along the edges by rules. Our earlier tries shaded a
heightfield (flat) or laid flat texture on rectangles (cardboard). Both are the thing nobody ships.

Prototyped: **A, real geometry** (recommended by the survey, and three.js is already here) against **B, painted pieces**
(the kit already built on the R5.7 branch, captured at the same crops as the baseline).

## A: rock columns built from the layout, in three.js

`tools/cliff-study/blocks.ts`, a page served by the study server (`tools/cliff-study/vite.config.ts`).

- **Columns.** The ground is cut into Voronoi cells about 2 m deep and 3.6 m wide, stretched east to west along most of
  the canyon's walls. Each cell is a flat-topped prism at the layout's height under it (`GroundView.height`, saved from
  the fight). A cell straddling a cliff takes the plateau its seed stands nearer, so a cliff is one full-height wall and
  not a staircase of cells. The walls break along the cells' edges, which gives faceted corners with no right angles.
- **Where it stays soft.** On gentle ground, and where the ground drops away from the eye (to the north), a cell's top is
  the layout itself, so the banks round over the way the painter drew them.
- **Strata.** Each wall is a stack of slabs, one per stratum. The bands are at absolute heights, so a layer runs the
  whole canyon. A few strata jut out or are worn back.
- **Ribs.** Vertical ribs: a piecewise-flat offset by world position, so each wall is fluted top to bottom, every rib
  with a lit left facet and a dark right one.
- **Lip.** A chamfered lip catches the light and lights the top 1.7 m of each wall warm. The foot of the wall is
  darkened over 5 m.
- **Rubble** at the feet: faceted rocks.
- **Paint.** The painted face strip (`face-body.png`) with its broad light taken out, projected from the two horizontal
  axes. The tops wear the painted ground (`top-ground.png`). The canyon floor is tinted darker and cooler, the depth
  study's measured band.
- **Relief.** A per-pixel strata relief in the shader, a procedural normal map. Each layer, 0.55 to 1.5 m thick, has a
  rounded lit ledge at its top and a dark undercut below. Blocks 1.2 to 3 m wide between crack grooves step their layers
  up or down.
- **Light.** A warm sun from the front-left (the painting lights west and south faces), a cool sky, soft shadows at 0.6,
  and ambient occlusion in screen space (GTAO).

**Cost, measured in the pane:**
- The whole 218 m arena is 650k triangles in one draw call.
- It builds in 1.5 s, as unoptimised study code.
- A frame takes under 10 ms. That was measured once, in a background pane, so treat it as rough.
- A duel-sized crop is 160k triangles, built in 0.3 s.

![The north terraces](r5-7-cliff-study/compare-r2c2.webp)

![The lower terraces and the canyon floor's stacks](r5-7-cliff-study/compare-r3c3.webp)

![Close-up of the north terraces: every variant](r5-7-cliff-study/closeup-r2c2.webp)

![Close-up of the lower terraces](r5-7-cliff-study/closeup-r3c3.webp)

![The whole arena: the master beside A](r5-7-cliff-study/compare-arena.webp)

**Verdict on A: the right base.** For the first time a procedural ground has the painting's structure:
- **Walls exactly on the layout,** seamless, because the whole ground is one mesh.
- **Every facet lit by the way it turns.**
- **Crisp, irregular silhouettes.**
- **Stacked strata with lit ledges,** and fluted columns.
- **Rubble at the feet.**
- **It works on any layout,** at any size.

What it still lacks:
- **The surface.** It reads pinkish, CG and too regular. The relief's strata are masonry-even where the painter's are
  irregular and chunky. The painter's blocks are bigger (3–5 m) with rounded, chipped edges.
- **Simplification.** The painter simplified the layout into long, clean terrace bands. A honours every kink, so it
  inherits the layout's busyness (see the whole-arena picture). That busyness is in the layout, not the renderer.
- **The tops.** They tile visibly (one 16 m patch) and lack the painting's tufts and stones.
- **The floor.** It lacks the mist.

**Tried on A and dropped:**
- A brush filter (Kuwahara, `tools/cliff-study/post.ts`) makes it mushy, not painted.
- A colour grade moved to the painting's palette (Lab mean and spread, measured on neighbouring tiles) dragged the hue
  grey.

## B: painted pieces, as built

The randomizer (`src/ui/realtime/cliffKit.ts`) laying six chunks cut from the painted tiles along every lip, over the
GPU ground shader, captured from the fight at the same crops.

**Verdict on B: the painting's surface, the wrong structure.** Close up it has what A lacks: painted layers, crisp
broken lips, real brushwork. But:
- The pieces don't follow the walls: they float, repeat, and cover lips that aren't there.
- The seams show where pieces meet.
- Walls under 3 m get nothing.
- Fixing the joins the shipped way (Factorio-style pieces with matching ends) means snapping our free-running walls to a
  grid and painting about 50 pieces per tier.

## Recommendation: A, with the effort going into its surface

Keep the geometry from the layout, and make the surface painted rather than computed:

1. **A painted material, not a procedural one.** Codex paints tileable cliff strata with the light taken out, plus a
   height map, the standard 3D recipe. The shader lights the relief from that height map instead of from the procedural
   one, and the strata become irregular and painted. Same for the tops: two or three ground patches blended by noise, so
   nothing tiles.
2. **Bigger, broken blocks.** Cells and ribs at 3–5 m, corners chipped, the lip bevelled with noise.
3. **The painter's light, not physics.** The depth study's curves (lit lip +23% warm, a dark cool seam at the foot, the
   floor a third darker and cooler, cast shadows only 6%) as a light ramp in the shader, in place of plain Lambert.
4. **Dressing as painted sprites.** Rubble, scrub, stones and tufts scattered by rule: the kit's pieces, kept for scatter,
   where joins don't matter.
5. **Simplification is a layout question for Jan.** Should the layout's cliff lines be smoothed into longer, cleaner
   runs, as the painter did? That changes gameplay shapes, so it's a call, not a render setting.

A cheap side bet for the painted-arena path: hand Codex A's render as the blockout in place of the greys. It already has
the light, facets and strata, so a painting over it should drift less from the layout (the drift `done.md` reports).

## What building it into the fight would take

- **Mesh at load.** Build the columns from `GroundView.height` at load. It's about 1.5 s for the whole arena today;
  typed arrays, no per-triangle allocations and a worker would bring it down a lot.
- **Rendering.** Two ways:
  - **Live:** the mesh in three.js under the fight's orthographic camera, composited under Pixi the way the 3D figures
    already are. Real depth comes for free.
  - **Baked:** rendered once into textures at the duel's resolution and worn as the ground sprite, redrawn per region
    when rock breaks.

  Live is simpler and keeps hiding exact. Baked costs nothing per frame.
- **Hiding.** The fight hides figures behind rock by a depth texture from the column walk (`GroundView.depth`, R5.2).
  With A, that comes from the mesh's own depth buffer: the same idea, now matching what is drawn.
- **Walking and collision are unchanged.** Ground is still one height per point. The columns are drawn from the layout's
  heights and never add overhangs, so `groundAt` and the layout stay the truth. The walls only shift where the layout
  steps by up to about one cell (2 m): fine for drawing. A wall within that distance can look a little off from where
  movement stops.
- **Breaking.** The breakable stacks and mesas rebuild their cells when a chunk breaks: local, a few hundred
  triangles.
- **Other terrain kinds.** The same generator takes other materials and rules: rounded hills, terraced fields, and
  stone-built village walls are the same columns with different bands, ribs and paint. Terrain that isn't one height
  per point (arches, overhangs, caves) would need meshes beyond a heightmap, plus their own walking and hiding.

## Built into the fight (2026-12-05)

Jan approved the recommendation, and A is now the canyon's ground in the fight (`plan.md`, Log 2026-12-05):

| Part | Where | How |
| --- | --- | --- |
| The rock | `src/ui/realtime/rockGround.ts` | The study's columns ported to typed arrays, in 24 m sectors, bigger (4.2 by 2.6 m) with chipped lips. A gentle cell drops a skirt to a lower column beside it. Rubble is heaped where rock has broken. |
| The build | `src/ui/realtime/rockGround.worker.ts` | In a worker, about 0.6 s for the whole canyon, off the page's thread. |
| The drawing | `src/ui/realtime/rockBake.ts` | three.js in its own module, **baked**: nine 2048 px tiles at 24.5 px a metre, plus a depth pass written into the rock depth. One piece a frame, with buffers uploaded and shaders compiled ahead. The worst piece is about 55 to 90 ms, once at load. |
| Wearing it | `GroundView` (`groundView.ts`) | The tiles sit over the column walk. The mesh's depth replaces the column walk's for hiding. A broken chunk's sectors are built again and their tiles re-baked. P cycles rock, painting, study, faces, code ground. |
| The light | `rockBake.ts` | The painter's ramp from the depth study's numbers (warm lip, cool dark foot, warm rim, darker floor), faint shadows, GTAO. |
| Dressing | `rockBake.ts` (`dressSprites`) | Tufts and scrub brushed in code, scattered by rule, drawn into the tiles where the rock's depth shows them. These are stand-ins for Codex's sheet. |
| Paint | `art/terrain/To paint/canyon-kit/request.md` | The new first section asks for a flat-lit, tiling strata material and its height map, plus three ground patches. |

![The fight's own ground at the study's two crops, beside the painting](r5-7-cliff-study/fight-compare.webp)

![Two stacks broken: the rock rebuilt with rubble on their footprints](r5-7-cliff-study/break-pair.webp)

**Not yet checked:** the frame time in a visible window, against R5.6's ~9 ms for 16 figures. This session had no
window, and a hidden pane throttles everything. The rock's own share is nine static sprites, about 0.1 ms of the
page's time. To check it, open `?rt&f3d&dummy&ground=canyon&foes=8&allies=7` and read the frame counter.

**Open question for Jan:** should the layout's cliff lines be smoothed into longer, cleaner runs, as the painter did?
The rock follows every kink in the layout, so it inherits the layout's busyness. Changing the layout changes gameplay
shapes.

**Known flaws:**
- One or two dark shards where a gentle cell meets a steep one.
- The stacks read a little like hollow boxes.
- The rubble is sparse and grey.
- The tops tile at 16 m.
- The code's grey boulders still sit on top of the rock.

## Re-running the study

1. Serve the study: `node node_modules/vite/bin/vite.js --config tools/cliff-study/vite.config.ts --port 5181`, or
   `cliff-study` in `.claude/launch.json`.
2. Open `/?rt&f3d&dummy&ground=canyon` and save the layout's heights (`__rtScene.groundView.field`) to
   `/__study/save?name=field.bin`, with its `field.json` (`half`, `FN`).
3. Render: `/tools/cliff-study/blocks.html?tile=r2c2&tex&ao&relief=1&save=<name>`. Other flags:
   - `x`, `y`, `w`, `h` take any rect of the 4× sheet instead of a tile;
   - `cell`, `stretch` and `rib` change the block sizes;
   - `sun`, `sky` and `shadow` change the light.
4. Lay renders side by side with `npx tsx tools/cliff-study/compose.ts`, and try the finishes with
   `tools/cliff-study/post.ts`.

The raw renders and the heights are git-ignored and made again by these steps. The painted tiles come from
`npx tsx tools/arena-tiles.ts canyon-190m`.
