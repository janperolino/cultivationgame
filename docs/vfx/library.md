# The VFX library

Begun 2026-12-09 (Jan: "lets establish a vfx library", the building blocks with a viewer, and "maybe build the 2nd one too", the references). The library is four things:

| | Where | What |
|---|---|---|
| **The list** | `docs/vfx/inventory.md` | every effect in the game today, where it draws, and the ten kinds of piece they are all made of |
| **The references** | `docs/vfx/references.md` | what effects are built against, by kind, from shipped games and breakdowns, camera noted |
| **The blocks and effects** | `src/ui/realtime/vfx/`, `src/content/vfx.ts` | the building blocks in the 3D scene, and effects as data built from them |
| **The lab** | `?rt&f3d&vfx` (`vfx/VfxLab.tsx`) | every effect and block played in a real fight, moving, with slow motion, 16 at once and a clip recorder |

## How shipped games organise one (the look-up, 2026-12-09)

Unreal's Niagara and Unity's VFX Graph are both three levels: small behaviours (modules, blocks), a layer of an effect that uses them (an emitter), and the effect, a set of layers kept as data (a system). Studios add one shared "uber" shader that most effects use (panning, two noises offset per particle, erosion by age, a gradient lookup, a depth fade), greyscale masks coloured by a shared palette so one effect serves many elements (Riot's Elementalist Lux), and a style guide (Riot's, Blizzard's pillars). Effects are judged in isolation in a preview or a test level. Sources: `references.md`, The rules a library keeps.

Ours is the same shape: the **blocks** are the behaviours and the shared shader (`blocks.ts`), a **layer** is an emitter (`VfxLayer`), an **effect** is a system as data (`VfxEffect` in `content/vfx.ts`), the **palettes** recolour any effect, and the **lab** is the preview.

**A library or our own.** three.quarks (MIT, 0.18, built against our three 0.187, batched, billboards, mesh particles and trails) is the maintained option and the research's pick for the runtime. Ours is written instead, for now: our effects need what quarks doesn't do (depth as if upright, the hour's sun on a puff, a fixed pool of real lights, the fight's own fire tongues as a block), the effects must replay from a seed, and the blocks are a few hundred lines on what `flames.ts` already does (instanced draws, one a kind). quarks stays the fallback if the blocks grow into a general particle system; its editor is a paid cloud product.

## The blocks

Every block is real 3D in the scene: a volume, a solid, a band or a swept arc, never a flat card turned to the eye (R5.11a's first rule), except the spark. One instanced draw a block for every effect playing. Each piece carries its place, turn and size, its age, a seed, its palette, its strength and its shape.

| Block | What it is | For |
|---|---|---|
| **glow** | a sphere bright at its heart, fading to its rim, additive | flashes, hearts of casts, auras |
| **puff** | a lumpy sphere (vertices pushed by noise) lit by the hour's sun wrapped round it, eaten by rising noise as it ages | smoke, dust, steam, a fireball's body |
| **shard** | a stretched, crooked octahedron, faceted, lit, tumbling | ice, steel, rock, debris |
| **ring** | an open band standing round a point, brightest at its middle height, noise scrolling round it, eaten as it ages; on the ground or upright (a hoop facing the way, tipped back so the camera sees it as a hoop) | shockwaves, casting circles, dust rings |
| **arc** | a crescent swept round its middle, widest halfway and tapering to horns, bowed out of its plane; its head runs along it and its tail eats it; flat or upright | slashes, sword qi, moon edges |
| **spark** | the one card: a point stretched along its speed on the screen | sparks, motes, embers |
| **mark** | a disc on the ground with a ragged edge, a hot heart cooling, fading at its end | scorch, frost, stains |
| **light** | a real point light, flickering, from a pool of four that never grows (three recompiles every lit material when the count changes) | every effect's light on the ground, rock and figures |
| **flame** | the fight's own fire pieces (`world3d/flames.ts`), so the flame tongues | fire |
| **beat** | not drawn: a camera kick, a hit-stop and a white flash on the figures near it, by its weight | every hit's weight |

The palettes (`VFX_PALETTES`) are a core, a body and an edge each: fire, ember, ice, water, blood, qi, jade, moon, steel, earth, dust, smoke, scorch, frost.

## Effects as data

An effect is a list of layers; a layer throws `count` pieces of one block at `at` seconds (over `over` seconds), each with a life, a size and its growth, where it starts (`radius`, `lift`), how it moves (`dir` out, in, up or forward, `speed`, `up`, `gravity`, `drag`, `spin`), how it lies (`face`), its `strength` and its `shape`. A new effect is an entry in `VFX_EFFECTS`; a new palette is a line. The starters (impact, casting circle, sword slash, qi explosion, ice burst, hard landing, campfire) are there to try the blocks together, not the game's final looks.

## The lab

`?rt&f3d&vfx` (add `&ground=canyon` or any ground, `&hour=`). The fight opens with the foe standing still; the panel at the left plays the picked effect or block at the foe's feet when it stands within 8 m (a figure for scale), else 4 m before you toward it, facing away from you, on a loop, with ×1, ×0.5 and ×0.25 speed, 1, 4 or 16 at once (the brawl's budget: the frame time is in the corner), and **Record**, which saves a WebM clip of the canvas to put beside its reference. Keep the window visible: a hidden pane runs too few frames to judge motion.

## Where it touches the rest

- `world3d/world.ts` (the shader session's file): the library is made the first time the lab plays (`World3d.vfx`), added to the scene, stepped in `render`, given the sun's direction, hidden from the rock-depth readback and handed the fire for flame layers. A fight that plays no effect never makes it, so nothing in a normal fight changes.
- `FightScreen.tsx`: `&vfx` mounts the lab.
- Nothing in the game plays a library effect yet. R5.11b's converter is where the techniques' looks start drawing through the blocks.

## The gaps closed (2026-12-09, Jan: "why dont you fix those all?")

- **The lights keep their colour on the ground.** The clay's and the rock's shaders (`look.ts`, `FX_LIGHT_GLSL`) take the point lights out of the light they read through the ramp and add them back after it in their own colour, so a fire's light is orange on the ground. The figures' MToon already lit them in colour.
- **Marks lie on the ground**: a mark sits at the ground's height where it falls and turns to its slope (`Vfx3d.groundAt`, the fight's ground).
- **Puffs are drawn far to near** (sorted along the camera's way to the eye each frame), so one behind never shows through one in front.
- **The beat block**: a layer `{ block: 'beat', strength: weight, size: reach }` kicks the camera, holds the fight a few frames when hit-stop is on (R2b's, by the same weight) and flashes white the figures within its reach. The world hands it to the fight (`World3d.onBeat`, set in `FightScreen.tsx`).
- **An effect plays at a size**: `VfxAt.scale` scales its pieces, reaches, speeds and lights (a big rock's dust).
- **The lights cost nothing until used**: the pool of four is made the first time an effect has a light, or as the fight loads if anyone's bar has an art drawn in 3D (Kindling Ring), so the lit materials' one recompile is under the loading screen.
- In the game, not only the lab: **rock dust** (`rock-dust`, played by `World3d.syncGround` for each model that crumbles, at its size), **Kindling Ring's real light** (`fire-light`, its release and each rune's column, `arts.ts onLight`), and **a hit flash on the 3D figures** (`fig3d/shade.ts flashFigure`: the scene's `fig.flash`, which only the 2D bodies showed).

## Seen moving (2026-12-09)

Every effect and block was played in the lab and looked at frame by frame, magnified. What it turned up, and fixed:

- **Black specks round the rings**: at the band's edge `sin` went a hair below 0, its `pow` was NaN, and a NaN in the float picture draws black. Clamped.
- **Puffs read as cream popcorn**: smooth, opaque, near-white balls. Now two sizes of lump, a see-through rim, eaten from the rim in as they age, lit in the palette's body (the near-white core is for a fire's glow). They read as one cloud.
- **An upright hoop or cut facing across the screen was a line**: the camera is nearly overhead, so a hoop standing straight is edge-on to it. Upright rings and arcs are tipped back 43° (`TIP`), like a shield held up.
- **The lights blew the sunlit ground out to white**: their strengths halved.
- **The explosion's smoke stacked into one slate ball**: spread out. **The scorch** was a hard black hole: a soft falloff.
- The beat flashes the figure white for a sixth of a second and kicks the camera. Sixteen qi explosions at once held 13 ms a frame on Jan's machine.

## Not yet

- **Rock dust, Kindling's light and the hit flash in a real fight** are the same code the lab plays, but were not caught breaking a rock or casting Kindling Ring on camera.
- **The techniques' looks are still 2D** (eight of the nine): R5.11b's converter draws them through the blocks.
- **The fire study (R5.11a) is set aside**, not done (Jan: "just drop it for now"); its rules stand, and a fire pilot can be a block or an effect in this library when it comes back.
