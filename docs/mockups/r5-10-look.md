# R5.10 look study: a painterly canyon in live 3D

2026-12-05. R5.10's box names the look as its first risk, so this study opens the phase. The question it answers:
can the canyon's rock, drawn live in three.js under the fight's fixed camera, read like the anchors (the painted
canyon, the travel map, the screens' scenes) rather than like cheap low-poly 3D?

## Survey: how stylized 3D games get a painted look

| Game | What makes it read as painted | Sources |
| --- | --- | --- |
| Diablo IV | Lighting is physically based, but the art direction is old-master painting: controlled detail, a narrow tonal range, a strong grade, heavy shadow, volumetric fog. Concept paintings set the target, and the 3D is graded toward them. | [Blizzard, graphics of Diablo IV](https://news.blizzard.com/en-us/article/23964183/iv), [quarterly update, March 2022](https://news.blizzard.com/en-us/article/23788294/diablo-iv-quarterly-updatemarch-2022), [ArtStation, environment art](https://magazine.artstation.com/2023/07/blizzard-entertainment-diablo-iv-environment-art-blast/) |
| Path of Exile | Painted tiling materials and decals over modular rock, with a dark grade and heavy fog of war at the edges. | (known; no new source this session) |
| Death's Door | Simple models with hand-painted textures (3D Coat), strong directional light, fog and a tight palette. | [Unity blog](https://blog.unity.com/games/crafting-intricate-environments-deaths-door) |
| Tunic | An orthographic camera over real 3D, flat painted colour, strong baked light, and tricks with scrolling textures. | [Unity blog](https://blog.unity.com/games/smoke-mirrors-and-scrolling-textures-behind-the-scenes-of-tunic) |
| Octopath's HD-2D | Real 3D under a fixed camera, finished in post: tilt-shift blur, bloom, vignette and a grade. | [Unreal spotlight](https://www.unrealengine.com/spotlights/octopath-traveler-s-hd-2d-art-style-and-story-make-for-a-jrpg-dream-come-true) |
| Lunarium, Season, Clash | Painted textures with the light already in them; light remapped through a colour ramp; normal maps painted over; a final paintover in screen space. | [80.lv, Lunarium](https://80.lv/articles/how-lunarium-blends-hand-painted-2d-art-with-3d-environments), [Unreal, Season](https://www.unrealengine.com/tech-blog/creating-the-illustrative-look-of-season-using-unreal-engine), [Xbox, Clash](https://news.xbox.com/en-us/2023/02/09/clash-artifacts-of-chaos-art-style/) |

Warm Snow and Tale of Immortal turned up nothing on how they were made. Both are drawn 2D (painted sprites and
painted maps), so what they give us is the target palette and brushwork, not a technique.

**What they share:**
- The detail is painted into the textures. Light and post-processing tie the picture together; neither makes the
  surface.
- The light comes through a ramp, not physics: shadows that are coloured and never grey, a soft wide turn from
  light to shade, and a warm key light.
- Atmosphere: fog, mist and a vignette, with a grade applied last.
- No realistic materials: no specular highlights, no metal.
- None of them uses a brush filter over the whole screen. R5.7 tried Kuwahara and dropped it as mushy, which
  matches.

## The take: live 3D with the painterly look

The rock is R5.7's: the game's own builder (`rockGround.ts`), from the fight's layout (print `canyon-m0w8e1`). Here
it is drawn live under the fight's camera by `tools/look-study/`, through the new material
`src/ui/realtime/world3d/look.ts`:

- **A light ramp.** three.js lights each point as usual (sun, sky and shadows). How lit the point is then gets
  remapped through four painted tones:
  - deep shade, a warm-dark mauve;
  - shade, a dusty rose-grey;
  - half-light, a warm sand;
  - sun, gold.
- **A brushed terminator.** The ramp is read with world-fixed noise added, so the edge between light and shade
  wanders like a brush stroke.
- **The low ground in cool slate**, desaturated under the warm walls, as in the painting.
- **Mist in the low ground**, in drifting wisps that move with time.
- **Strata hue bands** by height, ochre to pale, so each layer reads across the canyon.
- **A grade and a vignette:** cool shadows, warm light, a little more saturation and contrast, dark edges like the
  anchors'.
- **The dressing as painted cards**, sprites standing in the scene (R5.7's brushed stand-ins).

![Take 3 beside the anchors and R5.7's light](r5-10-look/board-take3.webp)

**What it fixes over R5.7's light:**
- The palette is the painting's, warm rock over a cool floor, where R5.7's was all one tan.
- The mist.
- The dark edges.
- Shadows that are coloured, not grey.

**What it doesn't fix:**
- **The structure.** The rock follows every kink in the layout, so it is busy and boxy where the painter drew long
  terrace bands. That is the layout question R5.7 left open (`&smooth=1`).
- **The surfaces at duel zoom.** At the fight's own zoom (about 60 px a metre, bottom right of the board), the
  stand-in textures smear. The ground patch is one 16 m picture, and the face strip is the painting's own, blurred.
  The anchors' detail comes from painted textures, and so does every game in the survey's. That is the first part
  of `art/terrain/To paint/canyon-kit/request.md`: a tiling strata material with its height map, and three ground
  patches. Codex hasn't painted them yet.

**The cost, rough** (a background pane, which throttles, so read these as an upper bound):
- A duel's view is 165k triangles in 18 sectors, built in about 0.2 s. The crop is 242k triangles.
- A frame is 12 to 20 ms with screen-space occlusion (GTAO) at full 1920 × 1080.
- R5.6's budget is about 9 ms for 16 figures, so the occlusion will have to run at half size or be baked into the
  vertices.

## Re-running

1. Serve: `look-study` in `.claude/launch.json`, port 5187.
2. Open the dev fight on it: `http://localhost:5187/?rt&f3d&dummy&ground=canyon`. Save the layout by POSTing
   `__rtScene.groundView.field` to `/__study/save?name=field.bin`, with `field.json` (`half`, `FN`, `peak`).
3. Render: `/tools/look-study/look.html?cx=&cy=&ppm=&w=&h=&save=<name>`.
   - The two comparison crops: `cx=25.9&cy=0&gz=0&ppm=24.5&w=1536&h=1024` is the painted tile r3c3, and
     `cx=-25.9&cy=-40.9` is r2c2.
   - Other flags: `plain` (R5.7's light), `noramp`, `nomist`, `nograde`, `nofig`, `nodress`, `noao`, `sun`, `sky`,
     `shadow`, `brush`, `misttop`, `vig`.

The renders and the layout are git-ignored; the board is kept.

## Built into the fight (2026-12-05)

Jan took the look, and the fight is now drawn in 3D (`plan.md`, Log 2026-12-05).

| Part | Where | How |
| --- | --- | --- |
| One canvas | `FightScreen.tsx`, `world3d/world.ts` | three.js makes the canvas. Pixi starts on its WebGL context with `clearBeforeRender: false`. Each frame, the scene draws first under the Pixi world's camera, then Pixi resets its state and draws the effects, marks and UI over it. |
| The rock | `world3d/world.ts`, `look.ts` | R5.7's sectors from the worker, drawn live through the look's material. The dressing is painted cards standing in the scene. The sun's shadow map follows the view. |
| The things | `world3d/things.ts` | Boulders, stones, spires and trees as chiselled pieces: a smooth form with a few broad flat cuts, painted from three sides. They lean, fall and lie as rubble, as the rules say. |
| The figures | `fig3d/layer.ts` (live) | Posed as before, placed in the scene where their fighter is. Rock hides them by the depth buffer, and your own shows through rock faintly (a second pass that draws only where something is nearer). |
| Breaking | `groundView.ts` | A broken chunk's sectors are rebuilt in the worker (about 70 ms) and swapped into the scene. |
| The 2D layer's hiding | `depth.ts` | Debris, scars, marks and the fire still hide behind rock by the depth picture, now rendered from the scene, until R5.11 moves them in. |

![The fight in 3D: the duel, broken rock, hiding behind a cliff, 16 fighters](r5-10-look/board-fight.webp)

**Not yet checked:** the frame time in a visible window. In the hidden pane, a 16-fighter frame cost about what R5.7's
path did there (164 against 156 ms), with everything slowed about fifteen times, so that says nothing about the real
milliseconds. Read the fight's counter at `?rt&f3d&dummy&ground=canyon&foes=8&allies=7`: `world` is the 3D scene's
draw on the page's thread, and `3D` is the figures' posing.

**Known flaws:**
- At the duel's zoom, the ground smears. Its paint is the 16 m stand-in patch, waiting on Codex's ground patches.
- The cliffs carry R5.7's flaws:
  - flat shards where a gentle cell meets a steep one, now lit and checkered by the stretched strip;
  - stacks that read a little hollow;
  - walls that follow every kink of the layout.
- The figures are the physically lit ones of R5.6, not yet under the ramp.
- The floating swords, effects and marks are still 2D over everything (R5.11).
