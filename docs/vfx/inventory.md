# Every effect in the game, 2026-12-09

Made at Jan's ask ("look through our vfx and make a list of everything rn"), the first piece of the VFX library (`docs/vfx/`). Read from the code as it is today; paths are under `src/ui/realtime/` unless they say otherwise, and line numbers drift. It replaces the effect list in `docs/mockups/r5-10-8-effects.md` (which keeps its costs and profiling) as the list of what exists.

Effects are drawn in four places:

| Where | What draws there |
|---|---|
| **The 3D scene** (three.js) | the fire, Kindling Ring, the ground's marks, rock breaking, the light and the look, the figures |
| **The 2D layer over it** (Pixi, the `Batch` and Graphics) | eight of the nine technique looks, hits, movement, debris, scars, auras, fog, vignette |
| **The fight's DOM** | the HUD |
| **The idle game's screens** (canvas 2D, CSS, SVG) | the glass, the seat's qi and sun, the craft scenes, the old combat screen, the map |

## The fight, in 3D

### Fire (`world3d/flames.ts`, `world3d/tongues.ts`)

All in one `Flames3d`, one draw a kind, capped at 2,400 flame pieces, 160 glows, 200 smoke puffs and 320 embers. A burning cell of the fire grid feeds two clumps, and a burning thing 2 to 6 spots up its height.

| Effect | Looks like | Drawn as |
|---|---|---|
| Flame tongues (the default) | twisted tapered spindles with a round foot, turning, leaning back to the eye, pale yellow to deep red with age | one instanced mesh, depth written, unlit |
| Flame chunks (`&fire=chunks`) | small turning hexagons shaded as a cube corner-on, soft glow | instanced cards with `aLift` (drawn up the screen, depth as if upright) |
| Glow | a soft warm flickering halo round each source | additive cards |
| Embers | tiny bright spinning squares rising and flickering out | additive cards |
| Smoke | grey hexagon cubes tumbling up, tinted by the hour | alpha cards |
| The fire's light | a warm pool on the ground two cells out, flickering | painted in the ground shader (`marks.ts`); **no real light** |
| Burnt things | a charred dark copy of the thing, the tree's crown gone | material swap (`things.ts`) |

### Kindling Ring (`world3d/arts.ts`, the only art in 3D: `IN_3D`)

Built from the fire's pieces, so it draws as tongues by default.

| Phase | Looks like |
|---|---|
| Gather | pieces rush in from a ring 0.9 to 1.7 m out to a ball at the hand, a growing glow |
| Release | a 3.6 m flash, 60 sparks arcing down, a low ring of 40 pieces rolling out |
| Rune in flight | a comet of pieces at the rune's true height, with a glow |
| Strike | a column of 120 pieces shooting up, 45 sparks, a 4.5 m flash, 7 smoke puffs |
| Burning foe | flames lick up the body for 2.2 s |

### The ground's marks (`world3d/marks.ts`, in the ground shader, approved)

A 128² texture of the fire grid (wet, char, embers, standing water), read by both ground materials.

- **Wet**: a third darker, drying back from its edge.
- **Puddles and standing water**: pools where it is wettest, the hour's sky in them, a lighter rim, sun glints. The only water in 3D.
- **Char to ash**: near-black char that turns to flaky grey ash once its embers die. The ash stays.
- **Embers**: flickering orange specks fading over 4 s.

### Rock breaking (`world3d/hybrid.ts`, `things.ts`)

- **Crumble**: a broken model split into 4 to 9 pieces that fly, tumble, bounce, lie for 1.6 s, then sink. 3 to 6 rubble stones are left. There is no dust and no particles.
- **Falling trees and pillars**: they lean, then fall.

### Light and the look (`world3d/world.ts`, `light.ts`, `look.ts`, `style.ts`, `edges.ts`)

- **Sun**: a directional sun with a 2,048 shadow map and a sky light. A moon replaces it at night.
- **Light by the hour**: five keyframes setting the sun, the shade, the sky, the four-colour light ramp, mist, clouds, god rays and the grade. Switches: `&hour=`, `&light=before`, **K**.
- **Cloud shadows**: drifting soft blobs about 40 m across, on the ground and the figures.
- **God rays**: 10 steps per pixel through the sun's shadow map.
- **Styles**: `dramatic` (the default), `soft` and `off`, each with its edge lines (bright ridges, dark creases) and Jan's painted canyon textures. Switches: `&style=`, **I**.
- **Post**: 4× MSAA, the ghost pass, then a grade (exposure, split tone, saturation, contrast). **No bloom, and tone mapping is off.**

### The figures (`fig3d/`)

- **Outline**: 1.25 px, coloured from the cloth.
- **Looks**: `&figlook=` painted (the default), cel, gouache, ink or before, cycled with **L**. Each has a brushed edge between light and shade, a warm rim and cloud shadows.
- **See-through ghost**: your own figure, a faint cool blue silhouette where rock is in front of it.
- **Shadow**: a real sun shadow, cast as if the figure stood upright.
- **Older paths**: `&fig=lit` (physically lit, ACES) and the separate-canvas path's oil-paint filter (`&brush=`, `&grain=`).

## The fight, still 2D over the 3D scene

### The nine technique looks (`ss/`, ported line for line from the Starsector mod)

All are drawn by the Pixi `Batch` (under, then over), lifted to the chest, cut where rock covers them. Kindling Ring's 2D look still shows in the look viewer and the crowd test.

| Technique | Windup | Release | Flight and trail | Impact | Aftermath |
|---|---|---|---|---|---|
| **Ice Shard** (`iceShard.ts`) | an upright blue rune circle (`rune_ring` sprite), frost motes curling in, the shard growing, a white heart | muzzle: white core, oval, 6-arm star, a puff ring, grit, mist; the circle kicks back | the `ice_shard` sprite and a glint; a thin streak | core, 7-spike star, 3 tumbling glinting shards, grit, mist, shake | rime: frost specks and needles melting in from the edge |
| **Iron Edge Sword** (`ironEdge.ts`) | the floating blade whitens grip to point, motes, a 4-arm glint | glint burst, 12 sparks, shake | a tilted elliptical swing: gradient body, up to 16 steel strokes, inner tongues, a white-hot razor edge, a sheen running down; the tail eats it to a cold line, shavings fly | slash flash, 6 to 7 steel shards, 9 cooling embers, 22 sparks, the kit's strike, shake | a ragged gash cooling white to red, embers rising |
| **Kindling Ring** (`kindling.ts`) | streaks rushing in, a ball of red, gold and white swelling, a closing ring | discs, a cross flare, two rings rolling out, 116 particles | runes as 3 seeded strokes heating dark red to white, fire puffs and embers leaking, a fire trail | a column of stacked leaning fire slices, a crown of tongues, 70 sparks, smoke as it falls | puffs licking on the burning foe |
| **Water Escape** (`water.ts`) | (none) | blue spray round the body | the water body along the real path: 4 bands (glow, body, sheen, foam), a foam head, a rolling crest, drops shed | a splash | it drains from its tail (an optional crown, off) |
| **Ember Bolt** (`emberBolt.ts`) | two upright red and orange rings, motes, a spark swelling to a fireball | a flare ring, embers thrown back | the fireball (tongue pairs, corona licks, churning core); light down the path, puffs cooling to smoke | core, 7-spike star, 9 spill puffs, 6 sparks (a fizzle on a miss) | a burn: a glow and licking flames |
| **Blood Drop Needle** (`bloodNeedle.ts`) | a crimson eddy, a stream palm to orb, small orbs draining in; the orb (dark body, lit rim, current rings, clots, shine) trembles and drips | muzzle, a whip-back stream, a tear flash, drops, shake | the orb pinched to a needle; 5 lanes of streaks, a tail of 7 wagging beads, torn drops | 8-spike star whose longest spikes fly on as crescents, a 9-lobe burst, 18 drops, a jet back out, shake | a wound pulsing, a stain, runnels dripping |
| **Iron Fist** (`ironFist.ts`) | drawn arms (sleeve, cuff, fist); heavy: particles drawn into the fist, a swelling glow | knuckle glow, particles | a qi fist or palm drawn pixel by pixel from bitmaps in the code, an after-image, a streak | two upright rings across the blow, flash, chips, grit, shake | the palm print pulsing on the foe |
| **Waxing Moon Edge** (`waxingMoon.ts`) | a crescent fattening from a thread along the blade, a glint at the point | a snap glint, sparks, shake | the chop: a slim crescent out to the reach. The thrown crescent: waxing, leaning, a leading glint, motes behind; it slows and breaks up into dust at the end | a hot crescent flash, a star, 24 motes, 5 sparks, the kit's strike | a pale scar crescent on the foe |
| **Mountain Ram** (`mountainRam.ts`) | dust spiralling in, 12 rocks flying in to a wedge of two faceted slabs with breathing gold veins | dust thrown back, a dust ring | grit chipping off, dust streaming behind | an explosion, 18 sparks, the wedge shattering into gold-glowing chunks, a gold ring, shake | rebound dust |

Jan's saved settings for each look are in `ss/saved/*.json`.

### Their shared vocabulary (`ss/engine.ts`, `motion.ts`, `fxkit.ts`)

This is what R5.11b's converter remakes in 3D.

| Primitive | Draws | Used by |
|---|---|---|
| `M.blob` (the `glow` sprite) | a soft additive glow, stretched along an angle | every look, mostly built from it |
| `M.line`, `M.seg` | a soft line: a band, a body and a white core | trails, strokes, sparks |
| `M.ring`, `M.uprightArc` | an upright ellipse ring in 3 bands, brighter on its far side | casting circles, puff rings, impacts |
| `poly` | an untextured fan: shards, stones, arms | Iron Edge, Mountain Ram, Iron Fist |
| `renderAtCenter` | an atlas sprite: `rune_ring`, `ice_shard` | Ice Shard |
| GL11 strips | gradient bodies and ribbons | Iron Edge's swing, Waxing Moon's crescents, Water's body |
| Particles | hit (additive, with a white core), smooth, smoke (grows, spins), dust, nebula (unused); a pool of 6,000 thinned in a crowd; `spawnExplosion` | everything |
| `Kit.formDraw`, `muzzle`, `strike`, `ring`, `drawRime` | the shared gather, muzzle flash, impact star, puff ring, rime | Ice Shard, Blood Needle, Waxing Moon, Iron Edge |
| `Shakes` | camera kicks | every impact |

### The scene's own effects (`scene.ts`, `groundView.ts`, `streaks.ts`, `edgeFog.ts`, `floatSword.ts`, `vignette.ts`)

| Group | Effect | Looks like | Drawn as |
|---|---|---|---|
| Hits | hit flash | the aura under the figure flares white (**the only hit flash; the 3D figures get none**) | batch |
| | recoil, stagger | the body jolts back, reels | moves the figure |
| | break, link, clash, fall bursts | white sparks; a gold flash; a spark burst; dark smoke | particles |
| | arts without a look | a streak and core, a closing ring and hand glow, the basic's formation circle, the rune tell | batch |
| Movement | footfall dust | 2 to 3 pale puffs behind a foot | particles |
| | step streaks | short white dashes at a hard step | Graphics |
| | qinggong shock ring and dip | a thin pale ring spreading at takeoff and landing; the figure sinks and springs | Graphics; the figure |
| | jump and land dust | puffs, a blast on a hard landing | particles |
| | wind streaks | tapered pale lines streaming back when flying, falling or dashing | Graphics, up to 400 lines |
| | speed zoom-out | the camera eases back up to 20% on your rush | camera |
| Debris | flying chunks | spinning 4-sided chips with shadows, up to 260 | Graphics |
| | resting pebbles, leaves | still chips; drifting light chips | Graphics |
| | dust blast, small dust | a ring of dust, a plume and a core puff; 3 to 8 puffs | particles |
| | landing strips | a pulsing dark strip where a thing will fall | Graphics |
| | douse steam | puffs where water meets fire | particles |
| Marks | scars | a dark burn with brush cracks, up to 160 | Graphics (**still 2D**) |
| Figure | aura | 2 soft blobs in the side's colour | batch |
| | soft-target ring, far-zoom symbols | a faint ring; a disc, a facing tick and a ring per realm | batch |
| | shot shadows | a dark ellipse under a bolt in flight | Graphics |
| | floating swords | a blade with a qi glow, bobbing and swinging | Graphics |
| | cursor mark | a light pool, a ring, a height tick, the jade diamond where a qinggong leap lands | Graphics |
| | overhead bars | HP and shield | sprites |
| Screen | camera kick, hit shake, hit-stop | a nudge, a jolt, a 3 to 8 frame freeze | camera, loop |
| | edge fog | radial mist, a far ring, about 97 drifting cloud sprites, tinted by the hour | sprites |
| | vignette | darkened corners, from the 3D style | a full-screen sprite |
| UI | HUD | bars, cooldown wipes, the stance underline, the loading bar (the only CSS animation) | DOM |

There are no screen flashes and no hit numbers in the fight.

## The idle game's screens

All canvas 2D or CSS. There is no Pixi or three.js on these screens.

- **Behind every screen**:
  - The cracked glass (`glass.ts`): qi light leaking through cracks. It flares and cracks anew at each breakthrough.
  - The breakthrough dusk.
  - Weather on the glass: rain, a storm flash, snow, mist, gusts.
  - Screen changes: sink and rise.
  - Menu marks, beacon motes and rings, tab glows, toasts.
  - The guide's gold ring.
- **Cultivate**, the seat (`sunCanvas.ts`, `qiCanvas.ts`):
  - The sun's wash, the lit floor with the figure's shadow, stars, the sun's hand and the dantian's light.
  - Qi motes, the circulation loop, orbs caught and flown in, the dantian breathing, the breath ring, a rim light.
  - At a breakthrough: the gates, flares, the racing spark, the break's flash, rings and 200 sparks.
  - The seat's flash and shake, "+n" gains rising.
- **Craft scenes**. Each has its own loop and palette, and the gold hand ring is copied into all four:
  - Forge: the fire, seal flashes, rune rings, the piece's glow.
  - Furnace: the floor glow, the heat arc, the pill's glow, specks and ash.
  - Talisman: the vermilion brush and ink, the gold pass, the sheet snapping alight.
  - Tending: glowing sprouts, knots of foul qi.
  - Placing: the vein's currents.
- **The old combat screen** (`combatFx.ts`): a sweeping arc, a streak, a ring burst or jaws, a claw, a ball with a trail, waves, crit sparks, rising damage numbers. A shake at Core Formation, a tint from Nascent Soul.
- **The map**: painted land, place glows, rumour rings, vein seals, baked still fog.
- **Elsewhere**: spinning orbit rings, the day wheel's pulse, people's halos, jewel pulses, the pristine sheen, a chronicle flash, the Go In lines fading in.
- **Shared**:
  - `reducedMotion()` is honoured everywhere, and scrolling pauses every CSS animation (`moving.ts`).
  - Glows are written inline in each file, and the qi canvas's particle helpers are private to it.

## Gaps, dead code and left-behinds

Closed the same day (Jan: "why dont you fix those all?"; `library.md`, The gaps closed):

- **Missing in 3D**, now there:
  - A hit flash on the figures (`fig3d/shade.ts flashFigure`).
  - Real light from Kindling Ring's fire (the library's lights), in its own colour on the ground (`look.ts`).
  - Dust when rock breaks (`rock-dust`).
  - Bloom and tone mapping, as switches: `&bloom` (or `&bloom=0.8`) and `&tonemap=agx` or `aces` (`world3d/world.ts POST`). They change the whole picture, so they stay off until Jan picks.
- **Running hidden**, fixed: with the things drawn in 3D, `drawThings` draws only the landing strips (`warnOnly`).
- **Dead code, removed**: `fx.ts`, `putDepth`, `PAINT_TILT`, `M.trail`, `stacked()`, `Kit.rime`, the nebula particle's spawner (its sprite stays in the atlas), `tools/fx-bake-fire.py`.

Left, on purpose:

- `rockMaterial`'s mist and brushed terminator: unused because only the clay is drawn (Jan: "leave it as blank"), not dead.
- **Still 2D over the 3D scene**: scars, debris, pebbles, landing strips, shot shadows, floating swords, wind and step streaks, edge fog and eight of the nine looks. Moving them in is R5.11b's converter and the phases after.
- **The look viewer** (`?rt&look=<art>`) has no 3D world; the lab (`?rt&f3d&vfx`) is the 3D one.
- Water Escape's clump, mist and flash kinds and Kindling's saved `gap` and `turn`: knobs of the 2D looks, which go with R5.11b.

## What recurs: the seed of the building blocks

Every effect above is made of a few kinds of piece, and these are the library's building blocks to make in 3D. Each kind is followed by where it is used:

1. **Glow**: a soft light at a point, stretched or round. The blob, the fire's glow, auras, flashes.
2. **Streak and ribbon**: a line along a path with a soft body and a hot core. Trails, swings, crescents, the water body, wind and step streaks.
3. **Ring**: upright or laid on the ground, rolling out or closing. Casting circles, puff rings, impacts, shock rings, the target ring.
4. **Shard and chunk**: a small solid piece that tumbles. Ice shards, steel, rocks, debris, rubble, embers.
5. **Flame**: the fire's piece, and the effect with nine misses behind it.
6. **Puff**: smoke, dust and steam.
7. **Spark and mote**: tiny bright points, the one place flat cards belong.
8. **Ground mark**: wet, char, ash, scars, rime, gashes, wounds. In the ground's shader or a decal.
9. **Light**: a real flickering light on what is near. Nothing has one yet.
10. **Beat**: a camera kick, hit-stop, a hit flash on the figure, the zoom-out.

A set of effects is a recipe of these (an impact is a glow, a ring, shards, sparks, a puff, a mark, a light and a beat), so the library is the ten pieces and the recipes that use them.
