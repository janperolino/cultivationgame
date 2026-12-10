# PCG study A: how shipped top-down/2D games build levels (2026-12-09)

Tags: **[V]** checked in a source I read (paraphrased). **[S]** seen only in a search snippet or secondary/fan source. **[I]** my own inference for the canyon arena.

## Diablo (II, III, IV, V)

- **[V] D4 dungeons are built from "tile-sets":** reusable modules combined with props, interactives and lighting so 150+ dungeons share base art. Special "transition" scenes join two tile-sets, e.g. a crypt opening into caves. To fight repetition, one tile-set carries themed dressing layers that switch on or off, so the same cave can be a burial site or an empty cave (Brian Fletcher). https://news.blizzard.com/en-us/article/23788294/diablo-iv-quarterly-updatemarch-2022
- **[V] D4 outdoor zones are hand-built from biomes** (coast, steppe, salt flat), with landmarks chosen for contrast: blue alkaline lakes, tufas, geothermal pools (Matt McDaid). Same source.
- **[V] Camera rule, D4:** the team works to the fixed "Diablo camera" and decides per spot where to add or remove detail for readability (Chris Ryder). Because the camera is fixed, artists can place foreground assets that never block the play space, and they tune composition, vistas and foreground per shot (Fletcher). They also silhouette the play space against its surroundings to help navigation and visibility (Ben Hutchings). Same source.
- **[S] D4 fade rule:** large trees and rocks fade when they block the player character. Source is a level designer's portfolio, not Blizzard. https://yunglads.github.io/diablo-4.html
- **[S] D3 surface areas:** the overall shape and perimeter are fixed. Designers cut small, medium and large holes in the hand-made outdoor map, and random "adventure" sets fill those slots. Dungeons use random tiles that snap to each other. Fan wiki: https://www.diablowiki.net/Random. Bashiok's explanation, via PureDiablo: https://www.purediablo.com/?p=32583
- **[V] D2 levels come in three generation modes** (DrlgType): maze rooms (LvlMaze), fixed presets (.ds1), and "random area with preset size" for the wilderness. Outdoor maps carry their own flag. https://www.d2mods.info/forum/kb/viewarticle?a=232
- **[V] D2 occlusion is authored as data.** "Pop" tiles mark a square of wall or roof tiles. When the player steps on a trigger pad, offset to the south-west, that square is removed to show the layer underneath. A "Logicals" flag turns on wall transparency, but only for maps built to extra rules. https://www.d2mods.info/forum/kb/viewarticle?a=367
- **[V] Diablo V** (80.lv, 16 Sep 2026): the game returns to a procedural world. Areas keep recognisable anchors, such as a ruined church, while terrain and points of interest change around them (Joe Shely, Matt Zitterman). https://80.lv/articles/diablo-v-developers-explain-how-its-procedural-open-world-works
- **[I] Takeaway:** Blizzard never generates the macro shape of an outdoor zone. The shape is authored (D3, D4), or a fixed-size frame (D2), and randomness fills slots inside it. Occlusion is solved twice: by placement (foreground only where play never happens) and by a runtime fade or pop as a backup.

## Path of Exile

- **[V] Two generators.** Indoor areas (Prison, Crypt) are assembled room by room. Outdoor areas (Cemetery) are assembled tile by tile, which is more flexible and less predictable. https://www.pathofexile.com/forum/view-thread/1998012
- **[V] Outdoor areas are defined by tile edges.** The generator places a graph of nodes and draws connections between them. Each connection has an edge type, such as an outer wall or a cliff, and a run of tiles is laid along it. Ground that runs off the area's edge is automatically unwalkable. Same thread.
- **[V] Failure case and fix.** The Cemetery's outer-wall loop could snap inward when optional entrance and exit nodes failed to appear, which made most of the map unwalkable. GGG fixed it by making those nodes always present, so the wall's direction and the map's size stay stable. Same thread.
- **[S] Room overlap.** Rooms share a one-tile overlap, so a 3x3 room is 13x13 tiles. Hand-designed rooms, "tile keys" and custom rules settle conflicts where rooms overlap, which gives more organic layouts. Sources: a GGG forum reply and a resource-list summary of Rhys Abraham's ExileCon 2019 talk (I did not watch the video). https://www.youtube.com/watch?v=EXnoHTqO7TE, https://github.com/kchapelier/procedural-generation
- **[I] Takeaway:** the macro step is a graph of nodes plus typed edges. Detail tiles are then chosen to match the edge type. The boundary of the walkable area is a generated line, not a ring of scattered props.

## Hades (Supergiant)

- **[V] Every chamber is hand-made,** and each biome has its own rules. Tartarus chambers are medium-sized and nearly always fully walled, which suits learning the Cast and adds wall-slam damage. Chambers get bigger later in a biome as encounters escalate. Asphodel rooms are islands in magma, and each enemy has its own way of crossing it. Designer Ed Gorinstein: https://threadreaderapp.com/thread/1311777010239193088 and https://kotaku.com/hades-level-design-is-less-random-than-it-seems-1845254545
- **[V] Chambers are flipped** so that the entrance faces the way the player left the last room. That gives free mirrored variants. Same thread.
- **[V] Collision comes in two classes:** full cover blocks movement and projectiles, half cover blocks movement only. The greybox has almost no temporary art or lighting, so gameplay objects stay readable. Art is painted over the design pass afterwards. Same thread.
- **[V] Traps support encounters, never lead them.** They escalate wave by wave, for example magma splashes and smoke traps switching on in Asphodel. Same thread.
- **[V] Modular rooms cost more than extra rooms.** Gorinstein said making a room modular was harder than making more rooms and getting variety from combat. https://digipen.edu/showcase/news/eduardo-gorinstein-delivers-challenge-and-fun-hades
- **[S] Foreground occlusion:** I found no Supergiant source. Developers on forums cite Hades and D4 as good examples of handling it. https://automaton-media.com/en/news/do-you-make-the-tree-fade-or-show-the-characters-silhouette-game-developers-discuss-best-way-to-depict-foreground-objects/
- **[I] Takeaway:** variety comes from a fixed library of authored arenas, mirroring and encounter mix, not from noise. A chamber is a walled arena whose walls are gameplay objects.

## Spelunky (Derek Yu; generator read from the released Spelunky Classic source)

- **[V] Macro grid first.** Each level is a 4x4 grid of rooms. The solution path starts at a random room in the top row. Each step rolls 1 to 5: 1-2 goes left, 3-4 goes right, 5 goes down. At a grid edge the path drops a row and turns around. Moving down retypes the current room to "has a bottom exit". Dropping from the bottom row places the exit. https://tinysubversions.com/spelunkyGen/
- **[V] Room types guarantee exits:** type 1 has left and right exits, type 2 adds a bottom exit, type 3 adds a top exit. Rooms off the path are type 0 and carry no guarantees. Special set pieces, such as a snake pit, are recognised from patterns in that filler (a vertical line of 3-4 type-0 rooms). Same source.
- **[V] Three nested levels of variation.** (1) 8-16 hand-made 10x8 templates per room type, randomly mirrored. (2) Each template has fixed slots for 5x3 "obstacle blocks", one kind on the ground and one in the air, each drawn from its own pool. (3) Probabilistic cells inside both, such as a 33% spike or a 50/50 block or air. The layout's character stays fixed while the detail rolls freely. https://tinysubversions.com/spelunkyGen2/
- **[I] Takeaway:** the guaranteed playable path is chosen first and is never left to chance. Randomness only fills what the path does not need.

## Dead Cells (Sébastien Bénard, Motion Twin)

- **[V] The frame is fixed.** The island map, how biomes connect and where the keys sit never change. https://deepnight.net/tutorial/the-level-design-of-dead-cells-a-hybrid-approach/ (also on Game Developer: https://www.gamedeveloper.com/design/building-the-level-design-of-a-procedurally-generated-metroidvania-a-hybrid-approach-)
- **[V] Each biome has a hand-written "concept graph".** It places the entrance and exit first, then special rooms (merchant, treasure), then fills the gaps with combat and exploration tiles. The graph sets level length, the number of special rooms, how labyrinthine the level is, and the minimum distance from entrance to exit. Ramparts is linear, Sewers is mazy. Same source.
- **[V] Rooms are hand-made tiles** tagged with entrance count, exit count, purpose and biome. A random tile is tried against each graph node and rejected until one fits. The shipped version uses edge matching. Same source.
- **[V] Content scales with space.** Monster count follows the length of combat tiles, for example one monster per 5 tiles. A dangerous monster counts as 10. Some monsters are capped per room, some may not share a platform, and some need a large open area. The pacing alternates peaks and breaks (a cut-down version of the Left 4 Dead "AI director"). Same source.
- **[I] Takeaway:** a small graph grammar per biome is the macro step. It is authored per biome, so biomes differ in structure and not just in texture.

## General isometric and top-down rules

- **[S] Tall near-side walls are the classic isometric problem.** The usual fixes: don't draw them, draw them semi-transparent, cut them away (show only the far or upper wall), or design levels so nothing important sits behind a wall. https://gamedeveloper.com/design/the-curse-of-the-camera, https://gamedev.net/forums/topic/542174/, https://www.moddb.com/games/office-management-101/features/rotating-a-25d-isometric-map
- **[S] Fade versus silhouette.** Developers argue over fading or dithering the occluder versus drawing the character's silhouette through it. Fade is the most common choice because the player keeps sight of their character. https://automaton-media.com/en/news/do-you-make-the-tree-fade-or-show-the-characters-silhouette-game-developers-discuss-best-way-to-depict-foreground-objects/
- **[I] Rules for the arena:**
  - Lay out the macro shape in screen space, not radially. North (top of screen) is the tall backdrop: cliffs and terraces. South (bottom of screen) gets only low lips, debris and edges that drop away. East and west are medium.
  - Allow nothing taller than about fighter height in a strip below the play area, plus a fade or dither on anything that still crosses the camera-to-fighter ray, as D4 does.
  - Choose the layout from a few authored "arena archetypes" or a node graph with typed edges (wall, cliff, ramp, pillar cluster), not from noise bands. Then fill fixed slots with prop sets (Spelunky's obstacle blocks, D3's adventure cutouts). Mirror east-west for free variety.
  - Use one or two landmarks per arena, a big rock arch or a monolith, always on the north or side edges.
  - Guarantee the open floor first (Spelunky's path, Dead Cells' combat tiles), then place props only outside it, scaled to its size.
