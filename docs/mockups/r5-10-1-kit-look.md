# R5.10.1 kit look study: why the kit reads as masonry, and what fixes it

2026-12-05, a look study branched from R5.10.1 (`c-/r5-10-1-canyon-kit-f4cc11`), after the kit's look failed twice:
first the stand-in pieces in R5.10's stand-in paint, then the same pieces in Codex's painted strata and ground tiles.
Jan: "its not it bruh. its worse than i expected". By CLAUDE.md, tuning stopped and this study started with a search.

The kit's rules stay as built: the canyon snapped to 2 m cells and 4 m tiers (`src/core/realtime/kit.ts`,
`ground.ts`), and fighters stopping on the wall line. Nothing in `src/core` changed here.

Jan's steer: "remember, the target is how the painted arena looked like". So every still here is judged against the
painted canyon itself (`art/terrain/To paint/canyon-190m/outputs/canyon-190m.png` and its close-ups in `fitted/`), not
against the genre. The survey is only there to find how to get the kit to read like that painting.

![The painted arena's close-ups over: now, A+B with rounded columns, A+B with angular columns](r5-10-1-kit-look/board-painting.webp)

![Duel view: now, R5.7, the painting; then take A, take B, A+B](r5-10-1-kit-look/board-duel.webp)

The same at 0.6 zoom: [board-wide.webp](r5-10-1-kit-look/board-wide.webp). R5.7's panels come from its own layout
(`&cliffs=r57` lays the canyon out the old way), so only its look is comparable, not its walls.

## 1. Survey: painted cliffs from modular pieces under a fixed camera

The full notes, with every source, are in the session's notes folder (`kit-look-survey.md`). Most of the games on the
list publish nothing on how they build their cliffs. Each of these got two searches that found nothing usable:
Path of Exile 2, Last Epoch, Warm Snow, Tale of Immortal, Hades. Diablo IV's GDC 2024 art talk is locked in the
Vault, and Death's Door's Unity case study is now a 404. The usable sources come from games just off the list.

**The pieces' shapes**

- Big masses carry the shape, and the texture carries the detail. Fine noise in the geometry pushes a stylized world
  toward realism ([WoW, Fanny Vergne](https://80.lv/articles/the-strings-of-environment-design/);
  [stylized cliff kits on 80.lv](https://80.lv/articles/stylized-meshes-and-textures-for-games)).
- Modules overlap heavily and are never butted edge to edge. Survival Kids has 8 cliff side and corner meshes in
  several sizes, and most of each one ends up hidden inside its neighbours
  ([Unity blog](https://unity.com/blog/level-layout-and-terrain-workflows-in-survival-kids)).
- Rotated variants hide the repeat, and every stair combination gets its own piece
  ([Shardbound, 80.lv](https://80.lv/articles/technical-challenges-of-game-environment-production/)).
- An isometric camera is close, so pieces need more real geometry than a blockout suggests
  ([Pillars of Eternity's Paul Fish, 80.lv](https://80.lv/articles/how-isometric-environments-are-made)).

**How the textures are projected**

- Unity's production rock shader projects colour in world space, so a cluster of separate rocks reads as one
  formation. A deposition layer puts moss or sand on the faces that look up
  ([Unity docs](https://docs.unity3d.com/Packages/com.unity.shadergraph@17.2/manual/Shader-Graph-Sample-Production-Ready-Rock.html)).
- Skylar & Plux's one stone shader adds a top-down gradient in world space "making multiple meshes blend together",
  and grass on whatever faces up ([80.lv](https://80.lv/articles/working-on-stylized-shaders-for-an-unreal-game)).
- Genshin's Gradient Tint Rock tints mountains by height, modelled on shan shui ink painting
  ([Gematsu](https://www.gematsu.com/2024/01/genshin-impact-version-4-4-update-vibrant-harriers-aloft-in-spring-breeze-launches-january-31)).
- Epic's stylized demo puts painted grass on flat ground and rock on slopes. A second, tighter blend draws a thin band
  of outline colour at the lip (from a search excerpt:
  [Unreal docs](https://docs.unrealengine.com/4.26/en-US/Resources/Showcases/Stylized/Landscape)).
- AO is baked under the paint, into terrain vertex colour in Survival Kids and into the base texture in WoW
  ([Unity blog](https://unity.com/blog/level-layout-and-terrain-workflows-in-survival-kids),
  [Polycount](https://polycount.com/discussion/125737/texturing-siege-of-orgrimmar-wow)).

**Hiding the grid's seams and stairs**

- Pieces are picked from a cell's four corner heights, not one wall per cell edge. A diagonal then gets a piece of
  its own, and cliffs get start and end tiles (Stålberg's
  [Planet](https://boristhebrave.com/2022/12/18/how-does-planet-work) and
  [Townscaper](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making);
  Warcraft III's cliffs come from the four corners' layers, per the
  [Hive wiki](https://wiki.hiveworkshop.com/index.php/War3map.w3e_-_Terrain)). Townscaper skews its pieces a lot
  before it shows.
- Dressing is laid by rule along the edges: Dota 2's tile editor drops prop clumps along cliff edges, each slot with
  its own odds (search excerpt:
  [Valve wiki](https://developer.valvesoftware.com/wiki/Dota_2_Workshop_Tools/Level_Design/New_Tilesets)).
  Torchlight II brushes on grass, bushes and rubble
  ([Runic](https://www.runicgames.com/blog/2011/05/20/level-design-q-a/)).
- Curved transparent planes soften where rock meets the cliff plane
  ([Shardbound](https://80.lv/articles/technical-challenges-of-game-environment-production/)).

**Light and post**

- Value is set by height, light on top and dark at the foot. Valve's guide says so for heroes
  ([Dota 2 texture guide](https://support.steampowered.com/kb/8700-SJKN-4322/dota-2-character-texture-guide)).
  Genshin's height tint and Skylar & Plux's gradient do the same for rock.
- Diablo III dims the background so the action stands out
  ([GDC 2012](https://gamedeveloper.com/design/gdc-2012-diablo-iii-s-art-director-shows-off-design-process)).
  Riot clamps the environment's value range for the same reason
  ([PCGamesN](https://www.pcgamesn.com/how-riots-summoners-rift-update-is-improving-clarity-in-league-of-legends)).
- No Rest for the Wicked uses chiaroscuro with strong rim light, and starts each texture by projecting the concept
  painting onto the model
  ([80.lv](https://80.lv/articles/interview-inside-the-tech-and-artistic-inspirations-of-no-rest-for-the-wicked-from-moon-studios)).
- No shipped game was found using a Kuwahara or brush filter. R5.7 dropped one as mushy.

**What they share:** the shape is in big, overlapping masses. One world-space pass of colour and value runs over all
the pieces, dark at the foot and light at the rim, so seams vanish. The tops get their own grass or moss and a drawn
lip. Diagonals and corners get pieces of their own. Dressing gathers at the foot and the rim by rule.

## 2. Diagnosis: what makes our frame read worse

From the stills at the same spot (`?rt&f3d&dummy&ground=canyon&tilt=40`, with `&clay` and `&cliffs=r57`), against the
painted canyon's tile r3c3. In order of how much each costs the picture:

1. **No value structure between the levels.** In the painting, the high ground is warm, light and grassed, the canyon
   floor is cool and dark, and each cliff has a sunlit rim and a shadowed foot. That split is what reads as depth. The
   painted kit lays Codex's three ground tiles, which are all one mid tan, over every top at every height, so the floor
   and the plateaus are the same value. R5.7 still reads better mostly because it cooled and darkened the floor hard.
2. **The pieces are the wrong shape.** The stand-ins are slabs stacked and chipped by random planes (`&clay`): many
   small facets at random angles, flat tops and fronts, square ends. The painting's cliffs are *jointed columns*:
   angular vertical columns a metre or two wide running the full height, flat-faced with deep dark joints, shallow
   strata ledges across them, and a chipped crown that catches the sun. Our pieces read as masonry because they are built like masonry.
3. **The paint follows the pieces, not the cliff.** Each facet takes the strata along its own tangent, so neighbouring
   facets show different slices and every module edge shows. The foot shading is per piece, so a two-tier drop gets a
   dark band halfway up, at every 4 m, which reads as courses of blocks.
4. **The top edge is a ruler line.** The tops are square cells that run 0.3 m past the wall faces, so every cliff top is
   a straight shelf with a cut edge. In the painting, the lip follows the columns.
5. **The grid's stairs.** A diagonal edge is a run of 2 m steps, each an outer and an inner corner piece. Nothing in the
   look hides them.
6. **Mist and dressing.** The mist lies in broad pale blobs where the painting has thin wisps, and the scrub cards are
   too few to break the foot and rim.

## 3. The takes

Both are behind a flag, view only. `&kitlook=a`, `&kitlook=b` or `&kitlook=ab`, with or without `&clay`.

**Take A: paint by the kit's tiers** (`look.ts`'s `KITA` branch; the tiers handed to the shader as a small texture by
`world.ts`). The survey's first pick: one world-space pass over every piece.

- A top knows its height. The floor goes cool slate and darker. Raised ground goes warm and lighter, with patches of
  grass by noise.
- A top knows its distance to a drop. The lip catches the sun, and a grass fringe gathers just behind it. Where a top
  meets a wall rising above it, a cool shadow pools.
- A wall knows its own foot and crown from the cells on either side. The foot darkens once down the whole drop, and
  the crown brightens, not once per stacked piece.
- The strata run along the wall's axis, not each facet's, so they carry on across modules. Soft vertical joints are
  painted in every metre or two.
- The mist is about half as thick.

On the old pieces, A fixes the value structure (problem 1) but not the masonry (2).

**Take B: jointed-column pieces** (`tools/look-study/kit-columns.py`, headless Blender, writing
`public/kit/canyon-columns/`; `CANYON_KIT_COLUMNS` in `realtimeKit.ts`). The piece sheet's names, sizes and pivots
are unchanged, so the rules set them as before.

- Each wall is a row of angular columns, five-sided prisms 0.8 to 2.2 m wide with flat faces and sharp vertical
  edges, as the painting's close-ups have them. They overlap, each is set back a little at random, a third stop short
  of the top, and they have shallow ledges at the strata and a chipped crown.
- The shape took three tries, judged against the close-ups (top board). Rounded columns read as organ pipes or tree
  stumps. Five-sided prisms give the painting's faceted faces and dark joints, though busier. Four-sided blocks with
  one broad face read as masonry again. Per CLAUDE.md, the tuning stopped there and the five-sided prisms stay.
- A plain body sits behind the columns, so nothing is hollow from above.
- Corners, caps and mesas are clusters of columns, like the painting's stumps (r3c3). The boulders are rounded.
- The pieces bring smooth normals, sharp only at the crowns (`kit.ts`'s loader now keeps a piece's own normals).
- There are no lip slabs: as rounded plates they read as sandbags, and the crowns are the rim now. A top stops 0.7 m
  short of each drop (`topInset`), so the columns' crowns make the edge (problem 4).

**A+B** together answer problems 1 to 4.

**Cost.** In a duel, the world drew in 9.0 ms against 8.8 ms for today's kit (hidden pane, the fight's `world`
readout, relative only). The arena's merged triangles went from 1.1M to 4.2M, which sector culling absorbs at a duel's
view. A real kit would want instancing or a lower column count before Core Formation arenas.

**What neither take fixes:**

- **The stairs on diagonals** (problem 5). This is the survey's second pick: pieces chosen from a cell's corners, with
  a 45° piece for a diagonal. Not prototyped.
- **Long runs are still ruler-straight in plan.** The painting's cliffs wander.
- **A module's square body end** shows as a straight vertical line where a run ends.
- **The fight's own boulders** (`things.ts`) don't take the kit's paint yet.
- **The dressing** stays as R5.10.1 has it (problem 6).

## 4. Judged against the painted arena

Side by side with the painting's close-ups (the top board), A+B fixes the masonry and the levels' value split. It is
still far from the painting. What separates them now, biggest first:

1. **The light.** The painting is high-key golden hour: lit faces glow orange, the tops are pale sunlit tan, and only
   the canyon floor and the joints are dark. Our frame is dark and murky overall, from the ramp's deep tones, the
   grade's vignette and the mist. Neither take touched this, and it is the first thing the eye sees.
2. **The tops' dressing.** The painting's tops are thick with grass tufts, low scrub and scattered stones, all the way
   to the lip and onto the ledges. Ours are bare texture with a card every few metres.
3. **The plan.** The painting's cliff lines wander at every angle, with many small outer corners. Ours run straight
   along the grid, with stairs on the diagonals.
4. **The ledges.** The painting's tall walls step down in narrow grassy ledges a metre or so deep, partway down a drop.
   Ours are one face per tier.
5. **The columns.** The painting's columns are chunkier and deeper-jointed than any script primitive here. That is
   sculpting: Jan's pieces from Blender, or from Tripo or Meshy on a concept cut from the painting itself.

## Recommendation

**A+B as the base, then the gaps in section 4 in order.** A+B is what the survey's games share (one world-space pass
of value over big overlapping masses) and keeps every rule and piece name R5.10.1 built. Side by side with the
painting, it is the first kit frame that reads as terraces rather than stacked blocks, but the painting's light and
dressing matter as much as the shapes.

1. **Take A becomes the kit's paint** (no flag), tuned against the anchors. Codex's textures stay as the surface. A
   later request asks for a warmer, grassier top tile and a cooler floor tile, so the split is painted in, not only
   tinted.
2. **The pieces take the column shape.** The piece sheet gets the column brief. Jan's own pieces, from Blender or from
   Tripo/Meshy on a Codex concept, are judged against B's stand-ins. Until they land, B's stand-ins replace the slab
   ones.
3. **Diagonal and corner pieces picked from the cell's corners**, so a diagonal tier edge is one 45° wall instead of
   a stair. Collision is still the grid's stair, so the diagonal face must stand behind the stair's inner corners
   (up to 1.4 m behind the stop line, at the stair's outer corners). Or the rules learn diagonal edges, which is a `src/core` change and
   Jan's call.
4. **Dressing by rule** (Dota's proxies): grass and stones dense on the tops, the lips and the ledges, as the painting
   has them, and rubble at the feet.
5. **The light raised to the painting's key:** a lighter ramp on lit faces, a lighter vignette, thinner mist, checked
   against the close-ups. This is the whole fight's look (`look.ts`), not only the kit's, so it is its own small
   study.
6. **Ledges** (a narrow step partway down a two-tier drop) as a piece variant.

Steps 1 and 2 are one session. Steps 3 and 5 are a session each. Steps 4 and 6 ride with whichever lands last.

**Jan's call:** pending.

## Re-running

1. Serve the worktree's dev server on its own port (`dev-kitlook` in `.claude/launch.json`, uncommitted in this
   worktree: node and `../../../node_modules/vite/bin/vite.js --port 5189`). Copy `public/fig3d/*.vrm` from the main
   checkout.
2. `?rt&f3d&dummy&ground=canyon&tilt=40` plus `&kitlook=a`, `b` or `ab`, with `&clay` for the shapes alone.
3. The stills: in a hidden pane, step with `__rtStep(n)` and take with `__rtShot()`. The two views were `zoom` 0.6 with
   your figure at (−16, −8), and `zoom` 1 at (−14, −14).
4. The column pieces: `"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python
   tools/look-study/kit-columns.py`.
