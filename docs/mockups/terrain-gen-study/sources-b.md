# PCG study B: how shipped games generate terrain and place rock

Researched 2026-12-09. Tags: **[V]** read in the source itself, **[S]** from a secondary write-up or search summary, **[I]** my inference for our arena.

## 1. Horizon Zero Dawn: GPU procedural placement (van Muijden, GDC 2017)
Slides: https://www.slideshare.net/slideshow/gpubased-procedural-placement-in-horizon-zero-dawn/72897079 , PDF https://www.guerrilla-games.com/media/News/Files/GDC2017_VanMuijden_GPUBasedProceduralPlacementInHorizonZeroDawn.pdf , Vault https://www.gdcvault.com/play/1024120/
- [V] The goals were quick iteration, variety, a believable look, art direction, determinism and **local stability**, so a local edit never reshuffles the rest of the world.
- [V] An **ecotope** (a kind of environment) sets which assets appear and in what mix. Its design is a hierarchy of groups, for example forest > tree groups > plants, with assets at the leaves.
- [V] **Density logic:** a node graph of curves and math over world maps outputs **one density map per asset or group**. Exclusion is multiplication by inverted masks: tree density = Placement_Trees x (1-rocks) x (1-water) x (1-roads). A painted "clearing" map is inverted and multiplied in the same way.
- [V] Density graphs are reused: another layer can read the "where trees could grow" graph.
- [V] A hand-painted map whose values set edge versus interior (near 0 makes edge trees, near 1 inner trees) let artists control silhouettes without a programmer.
- [V] **Footprint:** each asset has an effective spacing diameter (trees about 6 m, undergrowth about 1 m). The dither pattern is scaled so its point spacing equals the footprint.
- [V] **Discretization by ordered dithering:** a hand-made point pattern in which each point has a threshold. The thresholds are spread evenly over 0..1, and points that follow each other in threshold order sit far apart. A point is placed where density > threshold.
- [V] **Layered dithering:** several layers with the same footprint stack into ranges [min,max] of one threshold. Each sample falls into exactly one range, so layers never overlap and no collision readback is needed. The stack works as a probability distribution over assets.
- [V] **Repetition:** at high density the pattern showed as rows of trees. A user-set **noise offset** fixed it; Wang tiling was planned and turned out not to be needed.
- [V] Placed rocks are themselves an exclusion mask, and the logic can define zones such as "next to a rock". Rock colour has its own variance map.
- [I] For us: give each rock tier a density field = macro mask x slope or height curve x (1 - exclusion from the tiers above), then sample it with a footprint-scaled blue-noise or dither pattern.

## 2. Minecraft 1.18 terrain (Kniberg talks; wiki)
https://minecraft.wiki/w/Terrain , https://minecraft.wiki/w/Tutorial:Custom_world_generation , https://dawnosaur.substack.com/p/how-minecraft-generates-worlds-you , https://www.alanzucconi.com/?p=13702
- [V] Three low-frequency 2D fields act as macro parameters: **continentalness** (inland versus coast, overall altitude), **erosion** (low means high and rugged, high means flat or windswept with cliffs) and **peaks-and-valleys**, which is weirdness folded, roughly 1-|3|w|-2| ([S] on the exact formula).
- [V] **Splines** map those parameters to **offset** (surface height), **factor** (how strongly 3D noise is allowed to deform the surface; low factor gives shattered terrain) and **jaggedness** (only where continentalness is high, erosion low and PV high). Raw noise never sets height directly; the curve does.
- [V] Plateaus come out flattened at a fixed height band. Steep cliffs form where terrain types meet.
- [V] **Biomes are picked by nearest match:** each biome has ideal values for temperature, humidity, continentalness, erosion and weirdness, and every cell takes the closest one.
- [S] Kniberg's main point, as summarised by the write-ups: splines make sharp, art-directable elevation changes that smooth Perlin noise cannot, and the hard work is tuning the curves, not the noise.
- [I] For us: one or two very low-frequency fields (a "canyon axis" and a "ruggedness" field) pass through hand-drawn curves that have flat plateaus and steep steps, giving terraces by construction. Rock tiers then key off the curve's step locations.

## 3. Townscaper, Planet, Bad North (Stålberg) and dual grids
https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making , https://boristhebrave.com/2022/12/18/how-does-planet-work , https://www.boristhebrave.com/2023/05/31/quarter-tile-autotiling/ , https://boristhebrave.com/docs/sylves/1/articles/tutorials/townscaper.html
- [V] **Irregular grid:** start from a hex grid, triangulate, randomly merge triangles into quads, subdivide so every cell is a quad, then relax the points. Modules are skewed to fit each cell, and Stålberg says they can skew a lot before it shows.
- [V] **Corner-based (dual-grid) selection:** the data (solid or empty, height, terrain type) lives on grid **vertices**, and a tile is chosen from its cell's corner values, marching-cubes style. Tiles become **corner pieces**, not whole blocks, which is why any outline closes cleanly.
- [V] Planet: a full corner-combination set explodes ((8x4)^3 tiles), so heights become a 3D lattice where one module reuses at every level, plus wall segments for jumps of 2 or more. Separate **cliff tiles** handle height jumps of 2+. Forests and city centres are **vertex meshes** placed per vertex to break the grid.
- [V] Marching squares needs **6 tiles with rotation (16 without)**, and the dual grid is the half-cell-offset grid.
- [V] Bad North: over 300 tiles. Hard rules ban identical or mirrored neighbours, and **2-cell tiles** cut the grid look and add cliff variety. Each level gets a **biome** that turns some tiles off (for example no cliffs). Navigability is stored per tile and validated, with a retry from a saved state when validation fails.
- [V] Townscaper quote (paraphrase): large shapes should feel predictable and small shapes may vary a lot. Module selection runs first and decoration after; windows are cut by stencil, not baked into tiles.
- [I] For us: the L-shaped cliff piece reads as a repeated corner because it is a whole corner baked into one mesh. Instead, define the cliff rim on a coarse vertex grid (inside or outside the terrace) and pick **corner modules** (outer corner, inner corner, straight, end), each with 2-4 interchangeable variants, a 2-cell long piece, and banned identical neighbours.

## 4. Wave function collapse (Gumin; Boris the Brave; Caves of Qud)
https://raw.githubusercontent.com/mxgmn/WaveFunctionCollapse/master/README.md , https://boristhebrave.com/2020/02/08/wave-function-collapse-tips-and-tricks , https://www.boristhebrave.com/2021/06/06/driven-wavefunctioncollapse , https://gdcvault.com/play/1025913/Math-for-Game-Developers-Tile
- [V] Gumin: collapse the cell with the lowest entropy, then propagate. Tile **weights** set frequencies. **"Easy" tilesets produce little global structure**; WFC is local and struggles with long-range structure unless it is constrained.
- [V] Boris: **drive WFC from a pre-computed coarse field** (user-drawn, heightmap). A vertex's value filters the tiles of every cell touching it. A coarser field (White City constrains only every 8 tiles) leaves room for local style.
- [V] Fix entrances or exits and floorplan outlines before solving, and add a path constraint for connectivity. Add **alternate tiles** with identical connections purely for visual variety.
- [V] **Large maps look samey** because WFC is local. Caves of Qud splits the map into regions and runs WFC with different tilesets and settings per region.
- [S] Bucklew (GDC 2019): early passes lay out the coarse architecture, middle passes fill detail with WFC, final passes handle connectivity and population.

## 5. Rock and cliff composition (AAA and Unreal PCG)
- Unreal PCG / Electric Dreams https://dev.epicgames.com/documentation/en-us/unreal-engine/procedural-content-generation-in-electric-dreams : [V] hand-built **assemblies** (clusters of meshes authored once in a level) are exported as point data with a parent/child hierarchy and placed as units. The **Flat Area Detector** places hero rock assemblies only where 4 samples around the point lie within a height threshold and normal threshold. Points can be **LookAt**-oriented to a spline, such as a riverbed. [S] Common PCG practice: Bounds Modifier then Self-Pruning (randomised) to remove overlaps; large cliffs, then medium rocks, then small scatter as separate passes, each pruned against the passes before it (https://medium.com/@sarah.hyperdense/pcg-basics-your-first-procedural-scatter-system-in-ue5-fab626e1d6f0).
- Far Cry 5 (Carrier, GDC 2018, https://gdcvault.com/play/1025557/ ; https://www.sidefx.com/learn/talks/procedural-world-generation-far-cry-5/): [S] Houdini tools generated **cliff rocks** along steep terrain, plus biomes and freshwater networks, while Ubisoft says the map layout itself was hand-made and procedural generation placed the natural assets. The detailed cliff rules were not reachable (80.lv returned 500).
- Ghost of Tsushima: [S] Sucker Punch artists authored cliffs to have a "clear visual language for navigation" while being minimally obstructive. Cliffs were hand-made, not procedural.
- Frozenbyte level-art composition wiki https://wiki.frozenbyte.com/index.php/Level_Art:_Composition : [V] use primary, secondary and tertiary shapes with large, medium and small within each. Random scatter of similar-sized, evenly spaced objects still reads as repetitive. **Empty areas matter as much as detailed ones.** Vary rhythm and don't let a pattern run too long. Avoid 90-degree rock forms and long straight walls. Long walls facing the camera read too close, so curve them and leave gaps. Overlap layers to break the plane.
- Diablo IV (Blizzard update, via search): [S] they add or remove detail with the fixed camera in mind to keep the play space readable.
- Witcher 3 and Elden Ring: no placement rules found in public talks. Gollent's GDC 2014 talk (https://www.gdcvault.com/play/1020394/) covers terrain streaming and rendering, not cliffs.

## 6. Dormans: missions and spaces
https://pcgworkshop.com/archive/dormans2010adventures.pdf
- [S] Generate the **mission** (a graph of what happens) first with a graph grammar, then build the **space** that fits it with a shape grammar. One mission maps to many spaces.
- [I] For us: the arena's "mission" is a few roles: a fight floor, 1-3 high ledges, 2-4 cover pillars and a flank route. Pick those first, then dress the terrain around them. This replaces radial bands.

## Cross-cutting rules for the arena [I unless tagged]
1. Macro first: choose an asymmetric skeleton (canyon axis at an angle, one dominant wall, a terrace step) from a few low-frequency fields shaped by curves (Minecraft), not rings around the centre.
2. Every tier is a density field times exclusion from the tiers above it (HZD [V]), sampled at that tier's footprint with blue noise and a seeded offset.
3. Three tiers: 1-2 hero or landmark pieces, a handful of medium rocks clustered next to the heroes, small scatter at the bases. Leave deliberate empty zones (Frozenbyte [V]).
4. Cliff rims come from corner modules on a vertex grid, with variants and 2-cell pieces (Stålberg [V]), not baked L-corners.
5. A camera mask (height cap by screen-space distance to the play area) multiplies into the density of every tall tier: nothing tall on the near (south) side of the floor.
