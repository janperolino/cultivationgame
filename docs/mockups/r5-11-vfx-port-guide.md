# R5.11: carrying the Starsector looks into the 3D scene (a converter guide)

> **The starting point for R5.11b, the technique converter (plan.md).** Its two pieces (the look-file porter, the primitives in 3D) stand; the primitives' style comes from R5.11a, and must be real 3D, not flat cards (route A below, the 2D batch drawn in the 3D scene, is at most a stopgap for sorting).

Written 2026-12-09 at Jan's ask ("lets maybe do a vfx study … should also include maybe a converter guide for the starsector moves to 3d"). Widened the same day (Jan: "i also just meant in general yknow? Since we hve a lot of techniques we can move? And we're gonna be moving shi from it primaarily"): not only the nine looks already here, but any of the mod's, since the library comes from it (133 techniques, `docs/technique-port.md`; design § Porting the mod's library). This half is the engineering: how a look from the Starsector mod's Technique Studio gets into the 3D scene, the nine already ported (`src/ui/realtime/ss/`) and every one still in the mod. The other half, which look they should have once there, is `r5-11-vfx-study.md`. Every effect and its cost is listed in `r5-10-8-effects.md`.

## What the looks are today

The looks are the mod's Java brought over line for line (`ss/engine.ts`'s header): immediate-mode 2D drawing in the mod's units (`U` = 22.2 u a metre), through a stand-in for its engine:

| The mod's call | Here (`ss/`) | What it draws |
|---|---|---|
| `GL11` `glBegin` / `glVertex2f` / `glColor4f` / `glEnd`, blend funcs | `engine.ts` `GL11`, into `Batch` | triangles, strips, fans; additive or normal |
| `SpriteAPI.renderAtCenter` | `engine.ts` `SpriteAPI` | a textured quad from the atlas (`glow`, `rune_ring`, `ice_shard`, `white`, `smoke`, `nebula`) |
| `addHitParticle` and kin, `spawnExplosion` | `engine.ts` `Particles` | pooled quads that move, shrink and fade |
| `Studio.shake` | `engine.ts` `Shakes` | the camera's kick |
| the style guide (fam_style.js) | `motion.ts` `M` | `blob` (soft additive quad), `ring` (an upright ring, 3 bands), `uprightArc`, `line` (3 soft strips), `seg`, `trail` / `along` / `back` (a path's last metres), eases (`out`, `pop`, `launch`) |
| shared parts | `fxkit.ts` `Kit` | form motes, muzzle, strike, rime, rings |
| each art | `ironEdge.ts`, `iceShard.ts`, `kindling.ts`, `water.ts`, `emberBolt.ts`, `bloodNeedle.ts`, `ironFist.ts`, `waxingMoon.ts`, `mountainRam.ts` | the look, a `Look` subclass: `step(dt)`, `draw(a, below)`, `onEvent(e)`, `busy()` |

Everything a frame draws goes into two meshes, "under" and "over" (`engine.ts` `Batch`), rebuilt on the CPU each frame, drawn by Pixi over the 3D canvas, and hidden behind rock by testing each vertex against a picture of the rock's depth (`DEPTH`, `depthAt`, the 8 MB readback after any rock change: `world.ts` `depth()`). That last part is what costs (`r5-10-8-effects.md`, items 1 and the spikes).

## The general converter

The mod keeps each technique's look as a file of drawing code, `docs/atlas/fam_*.js` (123 of them, in `C:\Program Files (x86)\Fractal Softworks\Starsector\mods\jlaxionships-main`). Across all 123 the vocabulary is small (counted 2026-12-09):

| Call | Uses |
|---|---|
| `M.blob` | 2,213 |
| `GL11` immediate mode (`glBegin`, `glVertex2f`, `glColor4f`, blend funcs) | ~800 |
| `M.out`, `M.inout`, `M.ramp`, `M.pop`, `M.launch` (eases) | ~660 |
| `addHitParticle`, `addSmoothParticle`, `addSmokeParticle`, `spawnExplosion` | ~530 |
| `M.line` | 317 |
| `M.ring`, `M.uprightArc` | ~300 |
| `renderAtCenter` (atlas sprites) | 223 |
| `M.along`, `M.back` (trails) | ~50 |

So a converter for the whole library is two pieces, built once:

1. **The look file, ported mechanically.** Every `ss/` look so far was a `fam_*.js` file brought over line for line, because `ss/engine.ts`, `motion.ts` and `look.ts` stand in for the mod's `GL11`, `SpriteAPI`, particles, `Studio` and `JlaxMotion` under the same names. That makes most of a port mechanical: a tool (`tools/port-looks.cjs`, beside the rules' planned `tools/port-techniques.cjs`) can wrap a file's `Studio.define` body as a `Look` subclass, rename the Studio's hooks to the look's (`step`, `draw`, `onEvent`), type its locals, and carry its knobs (`look: {…}`) into `ss/saved/`. What it can't do is left as a marked draft for a session: what the Studio simulated that the rules now decide (where a shot is, whom it hit), the choices made for space (the mod drew with no floor; Kindling's file says so), and the screen flashes the mod forbade.
2. **The primitives, drawn in 3D.** The ten-odd calls above, given a 3D backend once (route A, then B, below), so every look the tool ports lands in the 3D scene with no work of its own, and a restyle (painted textures, Blender's fire and smoke: `r5-11-vfx-study.md`) is done at the primitive and reaches every look at once.

With both, porting a technique's look is: run the tool on its `fam_*.js`, finish the draft against the rules' events, check it in the fight. The nine already in `ss/` need only piece 2.

## The one fact that makes a port cheap

The 2D layer and the 3D camera are the same projection (`world3d/world.ts` `view()` copies Pixi's). The 2D layer draws a point of height `h` lifted up its leaned plane by `h · k` (`k` the view's lean, `scene.ts` `lean`). So a point a look draws at `(x, yL)` (in metres, `u / U`) is, in the 3D scene, any point on the view ray

    (x, h, yL + h · k)        for any height h

and all of them land on the same pixel. Choosing `h` only chooses the depth it sorts at. So the looks' own drawing can be put into the 3D scene without changing a line of any look: pick, per look, the height it stands at (its caster's chest, its body's `z`, the ground for a ground mark), and send its vertices there. It then sorts with the rock and the figures by the real depth buffer, and `depthAt`, `DEPTH`'s marks and the rock-depth readback go.

## Three ways to port, cheapest first

**A. The batch drawn in 3D, looks untouched.** A 3D backend for `Batch`: the same `quad` / `tri` / `flushPrim` calls write into a three.js `BufferGeometry` instead of Pixi's, each vertex mapped by the rule above with the drawing look's anchor height (set by the scene before each look draws: `chest` for what leaves the body, `body.z` for a shot, 0 over the ground for a mark). Two materials, as now (additive and normal), with the atlas as a `THREE.Texture`, depth test on and depth write off, `renderOrder` after the figures. The particles likewise (`Particles.render` already goes through the batch). What it fixes: sorting with rock and figures for every art at once, the depth readback and the per-vertex `depthAt` loop. What it doesn't: the looks still look as they do in 2D (flat, drawn for a 2D screen), and a shot's look sits on a plane at one height, so a long trail crossing a cliff sorts as one piece. Effort: one session; the looks need nothing.

**B. The primitives remade in 3D, the looks' structure kept.** Keep each look's `step` / `draw` / `onEvent` and its numbers (Jan's saved knobs), and give `M`, `SpriteAPI`, `Particles` and `poly` 3D versions:

| Primitive | 3D version |
|---|---|
| `M.blob`, `SpriteAPI.renderAtCenter` | a camera-facing card (`world3d/flames.ts` `Cards`, whose `aLift` draws height up the screen as the figures lean, depth upright) with the atlas texture |
| `M.seg`, `M.line`, `M.trail` | a ribbon mesh along the path, camera-facing, with a soft-edged texture that scrolls along it; its points carry their own heights |
| `M.ring`, `uprightArc` | an upright ring mesh (or a camera-facing card with a ring texture); a ground ring as a decal laid on the ground |
| `poly` (fans: shards, stones, arms) | a small mesh, or a card with a shaped texture |
| `Particles` | instanced cards (as `flames.ts` does: one draw a kind) |
| a ground mark (scorch, rime, gash) | the ground's own shader, through a mask like `marks.ts`, or a projected decal |
| `Shakes` | unchanged (the camera) |

What it fixes, besides A's: every piece at its own height (a trail rises and dives with its shot), real 3D shapes where wanted, the atlas swappable for painted textures. What it costs: the primitives once (`motion.ts`, `engine.ts`, `fxkit.ts`), then each look checked by eye; a look that leans on a 2D trick (a ring drawn flat to read as upright) is retuned. Effort: two or three sessions for the primitives, then a short pass a look.

**C. Each look rebuilt natively.** As Kindling Ring was today (`world3d/arts.ts`): read the rules (the cast, the bodies at `z`, `release`, `pop`, `hit`) and build the look from 3D effects of its own. The most freedom and the most risk: seven looks for fire and Kindling in a day, none of them right by the second try, because there was no agreed style to build to (`r5-11-vfx-study.md`).

## Recommendation

**A first, then B, and C only for the art that needs it.** A puts every look into the 3D scene as Jan already knows them (he liked Kindling's 2D runes), fixes the sorting and takes out the depth readback, in one session, with no look changed. Then the style is chosen in the study (`r5-11-vfx-study.md`) before anything is restyled, and B carries that style into the shared primitives so it reaches all nine looks at once rather than one at a time. C is for a look whose idea is 3D (a column of fire that stands up, a ring of runes that orbits in depth).

## Notes for whoever builds A

- The anchor: `scene.ts` already lifts the fighters to their chests while the looks step and draw (`liftToChest`, `STAND`, `FIGS.up`), which is the 2D form of choosing the height. In 3D, set the anchor height to the caster's `z + chest` while its look draws, the body's `z` for what is drawn at a shot (the looks draw a shot at `L.last`, the body's place), and the ground's height for `below` (marks).
- The water's look is drawn on the ground (`water.draw(1, false)` before the lift); keep it at ground height.
- Keep `DETAIL.k` (the looks thin themselves at 16 fighters).
- The atlas (`engine.ts` `drawAtlas`) is a canvas: one `THREE.CanvasTexture`.
- The 2D batch's shader reads the rock's depth (`ROCK_FRAG`); the 3D one doesn't need it.
- Measure the brawl before and after (`r5-10-8-effects.md`): the readback and `depthAt` should leave the profile.
