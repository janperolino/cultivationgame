# R5.10.8: every effect in the fight, and what it costs

Made 2026-12-08 for the frame-rate work (plan.md, R5.10.8 and R5.10.15), from reading the code (`src/ui/realtime/`, `ss/`, `world3d/`) and profiling a 16-fighter canyon skirmish (`?rt&f3d&dummy&ground=canyon&foes=8&allies=7`) on Jan's GTX 1650 laptop. Line numbers are as of commit e6c63ad. Where a claim rests on how PixiJS v8 or three.js behave rather than on this code, it says so.

## How effects are drawn

- **Two batches.** Nearly every technique and scene effect goes into two hand-built meshes, `Batch` "under" and "over" (`ss/engine.ts:307-572`). Both use one shader, `jlax-studio-batch` (`engine.ts:186-226`), which reads the rock-depth texture on every fragment and may discard it. Each batch is rebuilt on the CPU from nothing every frame (`begin()` 381, `end()` uploads 386-391), one draw call a layer. Additive light is written as alpha 0 under normal blend, so blend changes never split a batch.
- **Sizes.** A blob or sprite is one quad: 6 vertices of 11 floats. `M.seg` is 4 to 6 triangles (2 below `DETAIL.k` 0.6). `M.ring` is 3 bands of 2n triangles (n 56 in a duel, 34 at 16 fighters). `M.line` is 3 strips.
- **`depthAt`.** Every quad and every triangle of a hand-built shape calls `depthAt` (`engine.ts:436-453`, called at 518 and 557). It loops over every depth mark: each live fighter and each body in flight (`scene.ts:1391-1414`). Only with terrain and a tilted view.
- **Detail at 16.** `DETAIL.k = sqrt(6/16) = 0.612` (`scene.ts:855`), just above the 0.6 cut, so 16 fighters still get full 3-strip lines and Iron Fist's pixel-quad Qi sprites; at 17 or more both drop to their cheap versions.
- **No Pixi filters**, no `cacheAsTexture` and no RenderTexture anywhere in `src/ui/realtime`. The one odd blend mode is the painted arena's multiply cracks sprite (`groundView.ts:443`). `fx.ts` (FxPool, ParticleContainer) is dead code: nothing imports it.

## Every effect

| Effect | Where | Trigger | How it's drawn | How many | Allocation, first-use cost |
|---|---|---|---|---|---|
| Engine particles (hit, smooth, smoke, nebula, dust) | engine.ts:739-975, drawn scene.ts:912 | many | batch quads; a hit particle adds a white-core quad (959-972) | pool 6000, overwritten in turn when full; thinned at spawn by DETAIL | `new Particle` until the pool is full |
| Aura under each fighter | scene.ts:1044-1057 | always | 2 blobs a fighter | 32 quads | none |
| Soft-target ring | scene.ts:1103-1111 | always | `M.ring` | 1 | none |
| Windup charge (arts without a look) | scene.ts:950-980 | windup | ring and 1 or 2 blobs | per caster | none |
| Spell basic's circle | scene.ts:987-1037 | windup, release | 2 rings and a blob | per basic | `filter` each frame |
| Plain projectile | scene.ts:924-943 | arts without a look | seg and 2 blobs | per body | none |
| Rune tell | scene.ts:1114-1124 | tell event | blob | per tell | `filter` |
| Far-zoom symbols | scene.ts:1063-1100 | zoomed out | blobs, segs, realm+1 rings a fighter | up to ~16k triangles | none |
| Break, link, clash, fall bursts | scene.ts:742-809 | events | engine particles | 10 to 18 | none |
| Plain hit flash | scene.ts:811-821 | hit by an art without a look | 1 particle | | none |
| Footfall dust | scene.ts:1220-1232 | steps above 1.5 m/s | smoke particles | 2 or 3 a step | none |
| Step speed streaks | scene.ts:1233-1265 | steps above 6.6 m/s | Pixi Graphics cleared each frame, a stroke a streak | 2 a step, 0.2 s | `filter` |
| Dust, blast | scene.ts:1268-1328 | ground events | dust particles | 8 to 21 | none |
| Fire smoke wisps | scene.ts:1366-1379 | anything burning | smoke particles | up to 2 a frame | object literal |
| Shot shadows | scene.ts:1387-1415 | each flying shot | Graphics cleared each frame, an ellipse a shot | per body | none |
| Off-screen arrows | scene.ts:1712-1754 | foes off screen | Graphics cleared each frame | up to 15 | array literal |
| Cursor mark | scene.ts:1757-1782 | always | Graphics cleared each frame, 4 circles and a tick | 1 | none |
| HP bars | scene.ts:654-679, 1615-1632 | always | 3 sprites a fighter | 48 | made at load |
| Wind streaks | streaks.ts:84-155 | fighters flying or dashing | one Graphics cleared each frame, 3 round-capped strokes a line | up to 400 lines, 1200 strokes | an object a fighter, an array |
| Edge fog | edgeFog.ts:122-174 | always on terrain | ~96 cloud sprites, a mist sprite twice the arena wide, a Graphics ring, built once; drift moves sprites | ~97 large alpha sprites: overdraw near the edge | first fight builds 8 textures from canvases; a mist texture a load, likely never destroyed (guess) |
| Floating swords | floatSword.ts:151-241, 412-438 | a sword art on the bar | 2 Graphics cleared each frame, 2 polys and 3 strokes a sword | up to 16 | new objects from `pose()` |
| Debris chunks | groundView.ts:1443-1594 | breaks, chips, rockfall | Graphics cleared each frame, a poly and a shadow a flying chunk; resting pebbles appended to a kept Graphics | 260 flying, 1600 resting | each pebble added likely re-tessellates the whole Graphics (Pixi, guess) |
| Scars | scene.ts:1502-1509, groundView.ts:2044-2078 | scar events | appended to the decals Graphics | 160 | same re-tessellation concern |
| Things, crowns, landing strips (2D) | groundView.ts:1698-1991 | rebuilt every frame while anything leans or falls | Graphics, rubble up to 46 polys and 46 circles each | all things | a key string every frame; **still runs in 3D, where it is hidden** (scene.ts:1358-1361) |
| Fire flames | groundView.ts:2198-2252 | anything burning | Graphics cleared each frame, 2 circles a burning cell | 150 cells and 8 slices a thing | a closure, an array |
| Water, ash, wet stains | groundView.ts:2159-2197 | fire, water, rock changes | Graphics, 5 row passes over the grid | at most every 0.2 s (R5.10.8) | none |
| Ground texture upload (2D grounds only) | groundView.ts:735-772 | rock changes | re-uploads the 1440² canvas and depth texture | 3 ms budget a frame | ~8 MB |
| Iron Edge: the cut | ironEdge.ts:877-1041 | crescent release | strips and ribbons | ~2600 triangles a cut (~1860 at 16), 0.76 s | 1000 to 1500 small arrays a cut a frame |
| Iron Edge: forming, glint, bursts | ironEdge.ts:818-876 | windup, release | ~22 blobs and kit motes | | `loc()` objects |
| Iron Edge: sparks, flecks | ironEdge.ts:1043-1113 | release, cut end, hit | `M.seg` | 44 sparks, 16 flecks | `filter` 8 times a step |
| Iron Edge: splashes, embers, flashes, gashes | ironEdge.ts:1054-1200 | hit | fans, ember pairs, streak fans, gash line | gash 0.9 s | point arrays |
| Shared kit (strike, muzzle, motes, rime, rings) | fxkit.ts:129-505 | Iron Edge, Blood Needle, Waxing Moon | blobs, polys, rings | strike: 16 blobs, 3 polys, 12 grit, 3 mist | arrays, `filter` |
| Ice Shard: circle, motes, shard, trail | iceShard.ts:411-565 | windup, flight | 3 rune-ring quads, 6 to 46 motes/s, trail up to 29 segs | per caster, per shot | an array a shot, a literal each frame |
| Ice Shard: muzzle, hit, rime | iceShard.ts:177-338, 566-656 | release, hit | blobs, ring, grit, polys; rime held through the chill | per hit | arrays |
| Ember Bolt: ball, tail, puffs | emberBolt.ts:408-591 | flight | ball ~19 blobs, tail up to 29, a puff each 4 u | per bolt | **2 new Colors a puff a frame** (`heat()`) |
| Ember Bolt: gather, hit, burn | emberBolt.ts:511-685 | windup, hit | rings, motes, 14-blob star, burn 9 blobs | ~26 embers/s and smoke | |
| Blood Needle: orb | bloodNeedle.ts:611-798 | gather, flight | 30 rim segs, up to 75 current segs, ~25 blobs | **each joining bead is a whole small orb** (887) | objects a step |
| Blood Needle: streaks, tail | bloodNeedle.ts:894-946 | flight | 5 lines of up to 39 segs and 7 beads | ~1500 triangles a needle | arrays |
| Blood Needle: drops, burst, star, wound | bloodNeedle.ts:578-605, 948-1094 | release, hit | quads, lobes, spikes, arcs | drops up to 300 a fighter | |
| Kindling Ring: gather, release | kindling.ts:755-865 | windup, release | streaks at 120/s, blobs, rings | release: 116 hit particles | `filter` |
| Kindling Ring: runes | kindling.ts:696-753 | flight | trail up to 29 segs a rune | 8 runes | arrays |
| **Kindling Ring: column eruption** | kindling.ts:262-299, 586-693 | each rune pops | 13 slices of ~16 blobs and a crown: ~240 quads (~150 at 16) | 8 columns a cast, 0.45 s; **70 hit particles an eruption** | an object a slice |
| Kindling Ring: fire puffs, burns | kindling.ts:331-569 | columns, runes, burns | 2 to 4 blobs a puff | ~190 puffs/s a column, 24/s a burn | smoke when puffs die |
| Water Escape | water.ts:436-565 | dash | ~108 hit particles a dasher; tide bands; shed drops | 260 bits | a new object a flow |
| Iron Fist: arms | ironFist.ts:680-717 | stance held, any blow | 8 polygon fans and a blob an arm, every frame | per fist user | 2 new Colors an arm |
| **Iron Fist: Qi fist, palm sprite** | ironFist.ts:222-255, 732-796 | every punch | **a quad per lit pixel**: 188 (fist), 390 (palm), drawn twice | 0.3 s, prints 0.7 s | |
| Iron Fist: impact | ironFist.ts:522-561, 770-782 | hit | 2 rings, 2 blobs, chips | | |
| Waxing Moon: crescents | waxingMoon.ts:132-246 | forming, chop, wave, hit marks | gradient strips, ribbons | ~1200 triangles (~750 at 16) | **7 mapped arrays a crescent a frame** |
| Waxing Moon: motes, flecks, sparks | waxingMoon.ts:985-1064, 101-109 | hit, flight, fade | blobs, segs | 24 a hit, 26/s, 70/s | objects |
| Mountain Ram | mountainRam.ts:538-683 | brace, charge, blow | 12 rocks of 2 fans, slabs, stones, rings | grit 10 to 50/s, chunks, smoke, skid 40/s | arrays |
| 3D crumble fragments | world3d/hybrid.ts:167-285 | a placed rock breaks | **4 to 9 new meshes a break**, shadow-casting; the sector's merged mesh rebuilt | 3 to 4 s, no cap | new geometry uploaded on first draw |
| 3D kit blocks (`&kit`) | world3d/kit.ts:592-627 | any rock change | rebuilds every mesa block into one new mesh | the whole map | full rebuild and upload |
| Rock depth for the 2D layer | world3d/world.ts:565-607, groundView.ts:913-935 | the rock changed (3D) | renders the scene into a 1440² target, reads back 8.3 MB, loops 2.07M texels on the CPU, uploads the depth texture | one at a time | new camera and arrays each time |
| God rays and the post passes | world3d/look.ts:106-135, world.ts:460-497 | always (3D) | 10 shadow-map taps and cloud noise a rock pixel; 4× MSAA half-float composer, output, grade | full screen | cheap since R5.10.8 (GPU ~12 ms in all) |

## The likely costly ones in a 16-fighter brawl

Measured (stepped, synced, a 2,600-particle brawl): the Pixi scene's own logic ~9 to 12 ms a frame, Pixi's render ~15 ms (of it ~4 ms re-tessellating Graphics), each technique's drawing 0.4 to 1.5 ms. Live in Edge, the counter's draw (scene, Pixi and world) 30 to 60 ms with 16 standing. Read from the code, in order:

1. **The batch build, and `depthAt` above all**: every quad and triangle loops over all depth marks (16 fighters plus every body in flight), and 44 bytes a vertex are uploaded every frame. It multiplies everything below it.
2. **Particles at 1000 to 2500**: up to ~5000 quads, many large additive blobs (overdraw), each fragment reading the depth texture. One Kindling cast spawns ~116 + 8 × 70 hit particles (~410 after thinning).
3. **Shapes rebuilt every frame with heavy allocation**: Iron Edge's cut, Waxing Moon's crescents, Blood Needle's orb and beads, Iron Fist's pixel quads.
4. **Pixi Graphics cleared and rebuilt every frame**: wind streaks (up to 1200 strokes), debris (260 polys and shadows), flames (300 circles), floating swords, and the 2D things, rebuilt while anything falls even in 3D where they are hidden.
5. **Kindling Ring's columns**: 8 columns of 150 to 240 quads a cast, puffs at ~190/s a column.

Spikes rather than steady cost, the likely cause of the mid-fight stalls (a 375 ms one ~6 s in, seen live): the rock-depth readback after rock changes (an 8 MB readback and a 2M-texel loop on the page's thread), crumble fragments as new shadow-casting meshes, the batch buffers doubling the first time a layer passes 16k vertices, the particle pool filling with `new Particle`, and constant garbage (`filter` on every look's lists each step, new Colors in Ember Bolt and Iron Fist).
