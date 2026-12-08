# R5.10.12 Dressing by rule: free assets and the canyon's rock along its cliffs (2026-12-08)

Jan: the fight's terrain is boring. This session looked for free terrain assets, then built a seeded placer that dresses the kit
by rule, starting with rock along the cliffs (Jan's pick). Jan's other call, the same day: "remove all the textures of
the terrain for now and leave it as blank ... we need the shape to look first". So the ground is plain lit clay by
default now, and `&painted` shows the old textured look.

![Wide: the kit bare, and dressed](r5-10-12-dressing/board-wide.webp)

![Close: the kit bare, and dressed](r5-10-12-dressing/board-close.webp)

These stills come from the hidden browser pane. Each pair is `?rt&f3d&dummy&ground=canyon&tilt=40`, with and without
`&nodress`, with the fighter set at (−30, 25) for the wide view and (−20, 10) for the close one.

## How shipped games dress procedural terrain

- **Horizon Zero Dawn** places every piece of nature at run time, from 500+ asset types. Each biome (an "ecotope") is
  a stack of layers. A layer reads painted world maps, makes a density map from them, turns that into points with
  dithering, and settles collisions between layers. Artists steer it with soft brushes: edge trees go where a value is
  near zero and inner trees where it is near one
  ([GDC 2017, van Muijden](https://www.guerrilla-games.com/read/gpu-based-procedural-placement-in-horizon-zero-dawn)).
- **Ghost Recon Wildlands** sets materials by slope, height, flow, deposition and curvature. Houdini places
  vegetation and rocks by rule over the terrain splat, and keeps rocks out of camps and paths so they don't block
  movement ([80.lv](https://80.lv/articles/procedural-technology-in-ghost-recon-wildlands/),
  [80.lv](https://80.lv/articles/landscape-and-material-pipeline-of-ghost-recon-wildlands/)).
- **Dota 2's tile editor** drops clumps of props along cliff edges, each slot with its own odds. **Unexplored 2**
  sets small pieces around big ones to make the change between them. **Diablo IV** reuses its tilesets with
  different props on top ([Blizzard](https://news.blizzard.com/article/23788294/iv-20223)). The kit's look study
  already covers these (`r5-10-1-kit-look.md`).
- **Bad North and Townscaper** (Stålberg) pick their modules from the grid's corners rather than its cells. That is
  how the diagonals stop reading as stairs ([Boris the Brave](https://boristhebrave.com/2022/12/18/how-does-planet-work)).

**Taken:** HZD's layers, each reading where it may stand off the kit's grid instead of a painted map, with Dota's
clumps on the edges and Unexplored's small pieces round the big. One terrain kind's dressing is a list of layers in
`src/content/realtimeDress.ts`. `src/core/realtime/dress.ts` places it, seeded, one stream per layer.

## Free assets: the shortlist

Each licence was checked on the pack's own page, and Sketchfab's through its API. Nothing CC-BY was downloaded this
session.

| Pack | Licence | Status |
| --- | --- | --- |
| [KayKit Forest Nature Pack, free tier](https://kaylousberg.itch.io/kaykit-forest) | CC0 | **In** (`art/free/kaykit-forest/`, its rocks in `public/kit/dress/`) |
| [Quaternius Stylized Nature MegaKit](https://quaternius.itch.io/stylized-nature-megakit) (free "Standard") | CC0 | **In** (`art/free/quaternius-stylized-nature-megakit/`, its glTF only, 37 MB; Jan said yes to the 99 MB zip) |
| [Quaternius Ultimate Stylized Nature](https://quaternius.com/packs/ultimatestylizednature.html) | CC0 | **In, part 1 of 2** (`art/free/quaternius-ultimate-stylized-nature/`): the pane's download landed late. Part 2 (pines, palms, rocks) never came |
| [Quaternius bamboo, Poly Pizza](https://poly.pizza/m/xBPj13w3JQ) | CC0 | Approved, not fetched (plants come after rock) |
| [Voxel Core Lab watercolor terrain textures](https://voxelcorelab.itch.io/watercolor-terrain-textures) | CC0 | **In** (`art/free/watercolor-terrain/`): the pane's download landed late |
| [yadrogames sandstone cliffs](https://sketchfab.com/3d-models/sandstone-cliff-d1638530b12343748e9f38586009cb75), [gamesastoater pillars](https://sketchfab.com/3d-models/stylized-sand-stone-pillar-2-b68e45706b434ce7aa8c3e1db11ecc86), [Bixi](https://sketchfab.com/3d-models/bixi-a-mythological-tortoise-4c803bf4c77b459e813bcb8e246189c5) | CC-BY 4.0 | Not approved this time (they need a Sketchfab login and a credit line) |

Rejected: Poly Haven's rock scans (the crumpled paper again), Kenney's nature kits (faceted low poly), SimplePolygon's
cliffs (ND, or "no redistribution"), and the Free Standard Sketchfab rocks (no redistribution in a public repo).
There are few free Chinese props, so steles, lanterns and gates are better from Jan's Tripo sheets
(`model-sheets.md`, sheets 13 to 17).

To bring a held pack in: download it in a browser, then hand it to a session. It goes to `art/free/<pack>/` with its
licence and a `CREDITS.md`, as `kaykit-forest/` does.

## What was built

- **The layers** (`CANYON_DRESS`), biggest first:
  - corner stacks at the outer corners and stair steps;
  - pocket fills in the inner corners;
  - buttresses along the faces;
  - caps behind the lips;
  - talus at the feet.

  Each layer names where it stands, its odds (a metre of wall, or a corner), the gap it keeps, its size (a share of
  the drop plus a rise past the crown), where its front stands against the stop line, its turn and its sink. Some add
  a heap of small pieces round each one.
- **The pieces:** KayKit's stepped stacks (Rock_1) and chunky blocks (Rock_3), geometry only, and the view's own
  jittered prisms (`block:<n>`, `world3d/dressBlocks.ts`, R5.9's "no new art" rock). A piece is never stretched more
  than 1.4× off its own shape. A tall stack pulled taller reads as a pole (the first try).
- **The rule that binds it:** the rules never see the dressing (view only), so nothing that blocks the eye stands
  forward of the line a body stops at. A heap's piece that lands on the floor shrinks to a pebble (0.35 m at most) and
  stays within 0.6 m of the rock. One that lands inside the rock is kept only where it shows at the face. The test
  checks every piece stands on rock or is a pebble.
- **Drawn** through the kit's own `put`, merged a sector a mesh: no new material and no new draw calls per piece. It
  takes the clay, or the painted look under `&painted`. `&nodress` leaves it off.

**Cost** (hidden pane, so relative only): about 2,300 pieces and 436k triangles on a 190 m canyon (1.11M to 1.55M
merged). With 16 fighters, the world drew in 20.8 ms dressed against 23.2 ms bare, within the noise, since sectors
cull it. The real budget check, R5.6's ~9 ms, needs a visible window: R5.10.8.

## What it shows, and what's next

Two tuning tries, then stopped (CLAUDE.md):
1. KayKit's tall stacks stretched to the drop read as totem poles. The fix was a 1.4× stretch limit, broad stacks at
   the corners, and lower heights.
2. The pieces then sank flush with the tops and vanished from the 40° view. The fix was to size them as the drop plus
   a rise above the crown.

It now reads as rock breaking the crown line at corners and along the faces. It is **not yet** the painting's canyon.

1. **The stop line is the big limit.** The painting's cliffs have talus aprons and buttresses standing out on the
   floor. Ours can't, because the rules don't know about the dressing. The lever is for the rules to read the
   placed pieces as blockers. `dressKit` is pure and lives in `src/core`, so the rules can call it. That is a rules
   change for R5.4's talk: "dressing never reads as a wall" becomes "dressing is a wall where it stands".
2. **The view's own five-sided prisms read as hex pavers** from above at lip-cap size. Cut them from the caps, or bevel
   their crowns.
3. **The kit's stand-in pieces themselves** (the lip slabs' chips, the square mesas) are most of the noise in the clay
   frame. That is R5.10.9's job.
4. **The rules' egg-shaped boulders** (`things.ts`) are scattered over the uplands. They are the rules' things, not
   dressing. R5.9 meant to replace their look.
5. **Next layers**, as data: grass and scrub on the tops and ledges, and trees (Quaternius' pines and twisted trees, now in `art/free/`; the twisted ones need decimating from about 10,000 triangles). Plant layers
   need a material that keeps a piece's own colours, which is R5.10.7's call.
