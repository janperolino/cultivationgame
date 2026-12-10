# The VFX reference library

What every effect is built against and judged beside (`docs/vfx/`). One section an effect kind, each reference with what to take from it and its camera where known; ours is nearly overhead, about 20° from straight down, so a high isometric or top-down reference counts for more than a side view. Links only, no copied frames. Gathered 2026-12-09 by a web search (80.lv answers every address, so its links came from search indexes; ArtStation refuses automated reads; anything not opened is marked *unverified*). **[X]** marks a xianxia reference.

To add one: a line under its kind, `title`: link. What to take. Camera. Jan's own picks go first in their kind and are marked **Jan**.

## Jan's own

- **Jan**: an anime fire FX pack (ducvu_fx): bright curling shapes and sparks.
- **Jan**: a Blender geometry-nodes fire of many small flickering licks (Kenan Proffitt).
- **Jan**: a low-poly campfire (Vinters 3D): a bright soft mass of small chunks, a column of small square sparks, grey faceted smoke tumbling up. The only look approved in the day of fires (the ground fire's chunks).
- His reactions to the nine fires are R5.11's Log, 2026-12-09.

## The rules a library keeps

- [Riot: League's VFX style guide](https://nexus.leagueoflegends.com/en-us/2017/10/dev-leagues-vfx-style-guide/) ([the PDF](https://nexus.leagueoflegends.com/wp-content/uploads/2017/10/VFX_Styleguide_final_public_hidpjqwx7lqyx0pjj3ss.pdf)). Clarity first, a primary over softer secondaries, saturation ranges.
- [Riot: clarity in League](https://www.leagueoflegends.com/en-au/news/dev/clarity-in-league/). A mark must match the real danger; noise adds up. Top-down.
- [Riot: Elementalist Lux, ten skins in 30 MB](https://www.riotgames.com/en/news/elementalist-lux-10-skins-30-megabytes). Greyscale masks three to a texture, coloured by a shared palette: one effect, many elements.
- [Diablo IV, December 2021 update](https://news.blizzard.com/en-us/article/23746639/diablo-iv-quarterly-updatedecember-2021). Effects give off their own light; hits follow the attack's direction; size, intensity and duration are parameters; marks read in any light. High isometric.
- [GDC 2023: World of Warcraft's VFX pillars](https://gdcvault.com/play/1029418/Visual-Effects-Summit-World-of). Style guides and curated VFX hubs.
- [GDC 2023: Naraka Bladepoint's combat effect budget](https://www.gdcvault.com/play/1029414/Visual-Effects-Summit-NARAKA-BLADEPOINT). **[X]** Wuxia effects budgeted for many fighters at once: our 16-fighter brawl.
- [GDC 2023: The VFX Toolkit](https://gdcvault.com/play/1029417/Visual-Effects-Summit-The-VFX) (VFX Apprentice and Last Epoch's studio). The working set of a VFX artist.
- [GDC 2016: Juicing your cameras with math](https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing). Trauma-based shake: squared, decaying.
- [Sakurai on hit-stop](https://nintendowire.com/news/2022/12/12/this-week-in-sakurai-12-5-12-11-fine-tuning-hit-stop-and-cheating-the-system/). Both freeze together; how long.
- [realtimevfx: the uber shader's layers](https://realtimevfx.com/t/uber-shader-how-do-you-handle-your-layers-textures-blending-amount-distortion/19655), [the bread-and-butter shaders](https://realtimevfx.com/t/most-common-bread-butter-shaders-and-materials-techniques/19127). One master shader covers most effects: panning, two noises offset per particle, erosion by age, distortion, depth fade, a gradient lookup.
- [NOVA Shader](https://github.com/CyberAgentGameEntertainment/NovaShader) (open source). A readable uber particle shader to port from.
- [Abstract noise pack](https://screamingbrainstudios.itch.io/abstract-noise-pack) (CC0), [free VFX noise textures](https://80.lv/articles/free-noise-textures-for-vfx). The texture set.

## Fire

- [Charles Boury: making fire](https://charlesboury.fr/articles/fire-fx-breakdown.html). A ground mark, a fire mesh, embers, smoke and a light; three posterized greyscale textures. Top-down RTS.
- [Magic fire in Unity, after Hades](https://80.lv/articles/breakdown-magic-fire-effect-in-unity). Four shapes, a dissolve, overexposed trails.
- [Path of Exile 2's fire spells, Gabriel Sanches](https://akashenen.artstation.com/projects/mA5ZLe) (*unverified*, ArtStation). Shipped Sorceress fire, Solar Orb. High isometric.
- [Ignitement's fire](https://unity.com/blog/real-time-fluid-simulation-fire-vfx-ignitement-breakdown). Embers carried on a flow; the full fluid is too heavy for us. Top-down.
- [Riot's Infernal Vel'Koz fire](https://realtimevfx.com/t/about-fire-from-infernal-velkoz/13491). Erosion painted in steps so a shape jumps like drawn animation; a yellow core to a red edge.
- [VFX Apprentice: stylized flames](https://www.vfxapprentice.com/blog/how-to-draw-stylized-fire-flames). S-swoops, C-cuts, hooks, a strong base and tapering tips.

## Smoke

- [A stylized smoke puff, Flávio Villalva](https://80.lv/articles/making-a-stylized-equalizer-effect/). Puffs with a smoothstep edge from a distance field, distorted UVs instead of overdraw.
- [Pseudo-volumetric smoke for low-end](https://80.lv/articles/unity-made-pseudo-volumetric-smoke-optimized-for-low-end-mobile-devices). Sphere meshes, an inverted fresnel, scrolling noise, a depth fade: real 3D puffs that are cheap. **The library's puff.**
- [Stylized smoke texture in Substance Designer](https://realtimevfx.com/t/stylized-smoke-texture-substance-designer-breakdown/30038). Painted smoke shapes for the texture set.

## Water and splash

- [Jedi: Fallen Order's water, Simon Trümpler](https://80.lv/articles/jedi-fallen-order-s-water-effects-explained). A splash is about 95% mesh particles, almost no textures.
- [Layered water after Avatar](https://80.lv/articles/making-layered-water-vfx-inspired-by-avatar-the-last-airbender) (*unverified*). Water shapes in layers.
- [The effects of Hades](https://80.lv/articles/a-behind-the-scenes-look-at-the-effects-in-hades). Poseidon's waves, Zeus's thunder, Artemis's arrows: shipped looks. High isometric.

## Ice

- [Ice spikes, David Dessantis](https://80.lv/articles/ice-spikes-vfx-production-tips-and-tricks). Modular spike meshes, a decal growing out under them, a shake a spike.
- [Ice and frost, Vladyslav Horobets](https://80.lv/articles/check-out-these-chilling-ice-frost-vfx-unveiled-by-3d-artist). Frost in layers.
- [Gabriel Sanches's portfolio](https://akashenen.artstation.com/) (*unverified*). Path of Exile 2's cold and lightning. High isometric.

## Lightning

- [From concept to VFX: stylized lightning in UE5](https://forums.unrealengine.com/t/community-tutorial-from-concept-to-vfx-stylized-lightning-in-unreal-engine-5-niagara/2839603). Shape, timing, glow, trails.
- [Stylized lightning in Blender](https://80.lv/articles/stylized-lighting-vfx-created-in-blender-with-procedural-textures). Procedural bolts.
- Hades's Zeus (above). Chunky shapes that read from above.

## Earth and rock

- [A spike attack, Riot style](https://realtimevfx.com/t/vfx-spike-attack-riot-style-using-popcorn-fx/802). Spikes that read in a MOBA, with critique. Top-down.
- [An earth slam in Unity](https://80.lv/articles/creating-earth-slam-attack-vfx-in-unity). A slam to reuse.
- [Procedural earth spikes](https://iamam_ayem.artstation.com/projects/zxokwq) (*unverified*). Random spike meshes dissolving in.

## Wind

- [A tornado in Unity, Maxime Catel](https://80.lv/articles/creating-a-tornado-in-unity/). Bent cylinders, a cloud shell.
- [A stylized tornado from a torus](https://forums.unrealengine.com/t/community-tutorial-simple-stylized-tornado-vfx-in-ue5-niagara-torus-mesh-erode-dynamic-params/2835257). The cheapest mesh setup.
- [Airbending, Thomas Corvee](https://realtimevfx.com/t/thomas-corvee-sketch-66-airbending/29949). Wind streaks.

## Slash and sword arc

- [Sword slash help](https://realtimevfx.com/t/sword-slash-help/9407). A ribbon trail against a swept arc mesh with scrolling UVs. **The library's arc.**
- [Trail and impact production, Guillermo Rossell](https://80.lv/articles/trail-impact-vfx-production). Extra bones that only spawn trails.
- [Ink-style VFX in UE5, Aiden Farmer](https://80.lv/articles/impressive-ink-style-vfx-created-in-unreal-engine-5). **[X]** Slashes as Chinese and Japanese ink painting.
- [Lost Ark InFighter skills](https://www.artstation.com/artwork/Xgxeay) (*unverified*). Shipped skills. High isometric.

## Projectile

- [Stylized combat VFX in the Zelda style](https://80.lv/articles/creating-stylized-combat-vfx-in-the-zelda-style/). Muzzle, projectile, impact and explosion as one chain, flow maps.
- [League's arrow reinvented](https://80.lv/articles/reinventing-arrow-vfx-from-league-of-legends). A head and a tail that read from above. Top-down.
- Hades's Artemis (above).

## Impact and hit

- [Hit impacts after Honkai: Star Rail, DoubleCats](https://80.lv/articles/get-these-honkai-star-rail-inspired-hit-impact-unity-made-vfx). 3D impacts that read as anime frames.
- Diablo IV's update (above). Hits follow the attack, effects light their surroundings.
- The camera talk and Sakurai (above).

## Aura and charge

- [A Kamehameha-like charge, Harry Alisavakis](https://80.lv/articles/crafting-a-kamehameha-like-vfx-001agt/). A charging sphere, dust rings, a dissolve master shader.
- [A magic explosion spell](https://realtimevfx.com/t/magic-explosion-spell-breakdown/19039). A charge is mostly streaks pulled into the centre.
- [Chinese immortals' auras](https://assetstore.unity.com/packages/vfx/particles/spells/triple-a-chinese-immortals-auras-for-3d-anime-and-games-315469) (*unverified*). **[X]** A cultivator's auras.

## Buff

- [Chinese-inspired buff VFX, DoubleCats](https://80.lv/articles/beautiful-chinese-inspired-stylized-buff-vfx-for-unity). **[X]**
- [Blightbound: 2D and 3D together](https://www.gamedeveloper.com/art/vfx-breakdown-combining-2d-and-3d-in-blightbound). A warcry is a ground circle and a vertical swirl; flat art tilted to the camera, as our figures lean. Low isometric.
- [Tunic's scrolling textures](https://web.archive.org/web/20231227030044/https://blog.unity.com/games/smoke-mirrors-and-scrolling-textures-behind-the-scenes-of-tunic) (archived). A scrolling texture on a ring, on a rising cone. High isometric.

## Ground marks

- Riot's clarity and Diablo IV (above).
- [Telegraph decals in Godot](https://godotshaders.com/shader/constructive-telegraph-decals/). A circle filling, a noisy rim; easy to port.

## Qi and energy, the xianxia set

- [Mythforge: qi and shrine magic](https://forums.unrealengine.com/t/mythforge-games-qi-and-shrine-magic-vfx/2870372). **[X]** Qi as a brushstroke, a gold or jade edge on ink that dries and cracks; sword-qi crescents; flying swords.
- [Mythforge: talisman magic](https://forums.unrealengine.com/t/mythforge-games-talisman-magic-vfx/2860920). **[X]** Paper talismans that fly, stick, flutter and burn; cinnabar, seals, coins.
- [Ink scrolls in Unreal, after Justice Online](https://80.lv/articles/see-how-to-set-up-stylish-ink-scroll-vfx-in-unreal-engine/). **[X]** Text written out in ink.
- [Xianxia VFX, 37 cultivation effects](https://www.artstation.com/marketplace/p/L8Ga0/xianxia-vfx-37-cultivation-effects-for-godot-4-2d-sprite-sheets-rpg-maker-mz-animations) (*unverified*). **[X]** A checklist of moves: flying sword, sword rain, sword domain, thousand swords.
- Wuthering Waves and Genshin read frame by frame by a fan ([Zenn](https://zenn.dev/kurie/articles/62049e2d3808b4), [Zenn](https://zenn.dev/kurie/articles/c06bdd7728db12), in Japanese). A light cross breaking into dashes, ground rings, a palette drifting yellow to blue; cross-shaped stars.

## Explosion

- [A League-inspired explosion in UE5](https://80.lv/articles/creating-league-of-legends-inspired-explosion-vfx-with-ue5). A blast that reads from above.
- [Anime explosions in EmberGen](https://80.lv/articles/making-anime-inspired-stylized-3d-explosions-with-jangafx-s-embergen). Simulations baked to stylized flipbooks.
- [An explosion shockwave in three.js](https://discourse.threejs.org/t/explosion-shockwave-vfx/54742). A depth-aware shockwave, in our own engine.

## Healing

- [A stylized healing aura, VinceVFX](https://80.lv/articles/stylized-colorful-healing-aura-vfx-in-unity). A heal aura on the GPU.
- [World of Warcraft's VFX, Luis Aguas](https://80.lv/articles/world-of-warcraft-vfx-overview-from-luis-aguas/). What the player needs to know first; silhouette-led.
- [Magical healing, Lily'z Games](https://forums.unrealengine.com/t/lilyz-games-virtual-fx-pack-magical-healing-vfx/2702605). Rising runes, soft swirls, a glow burst.

## Not found

No public breakdown from Genshin, Wuthering Waves, Black Myth, Tunic's own team past the blog, Last Epoch, Torchlight or Where Winds Meet, and no GDC talk on Path of Exile 2's effects. Artists' portfolios are the lead: Diablo IV's shipped work ([one](https://www.artstation.com/artwork/5Webo8), [two](https://www.artstation.com/artwork/Zaxzrx)), Path of Exile 2's bosses ([Tyler Parkinson](https://tyler_parkinson.artstation.com/)), all *unverified*.
