# Severed Heaven — Overhead Cultivator Combat Reference Library

**Purpose:** Art-direction and animation references for the new real-time battle system. This is a reference brief for Claude or another development collaborator, not a request to implement anything yet.

## 0. Visual target and constraints

- Strict 90-degree bird's-eye camera: directly above the character, looking vertically downward. No isometric or tilted Diablo-style perspective for the final character presentation.
- Move away from pixelated character sprites toward fully rendered, non-pixelated characters and 3D-derived animation.
- Preserve the xianxia/cultivation identity: flowing robes, wide sleeves, long hair, crowns, ribbons, martial weapons, spiritual treasures and Qi effects.
- Martial arts, weapon attacks, spellcasting, movement and flight must be readable from overhead. The crown of the head, shoulders, arms and garment footprint matter more than front-facing costume details.
- References with a different camera angle are useful for choreography or VFX only, not as permission to change the game's camera.

No single reference below solves every requirement. Combine directly overhead character presentation with xianxia styling, motion-captured martial arts and readable combat effects.

## 1. Closest game references: camera and character presentation

### End of Edge — highest priority
- Source: [Steam screenshots and trailers](https://store.steampowered.com/app/2450570/End_of_Edge/)
- Closest thematic reference identified in the initial research for overhead, non-pixelated wuxia-style combat.
- Study the overhead martial artist silhouettes, weapon movement, action readability, slash geometry, and how attacks are presented without a front-facing view of the character.

### The Hong Kong Massacre
- Source: [Steam store search](https://store.steampowered.com/search/?term=The+Hong+Kong+Massacre)
- Ignore the firearms as a thematic reference. Study realistic human proportions from above, dynamic lighting, arm movement, directional changes, dodging and physical volume.
- Useful for making rendered characters appear three-dimensional rather than flat tokens.

### Darkwood
- Source: [Steam store search](https://store.steampowered.com/search/?term=Darkwood)
- Study painterly overhead characters, realistic material definition, lighting, shadows, and how a darker environment can retain readable character silhouettes.
- Especially relevant to Severed Heaven's dark visual identity.

## 2. Character silhouettes, robes and costume design

Tabletop VTT token libraries contain many overhead character illustrations that are useful as static silhouette and costume references. They are not necessarily rigged models or animated game assets, and some use a slightly tilted view. Do not copy those camera deviations.

### Devin Night — Japanese NPCs
- Source: [Collection on Steam](https://store.steampowered.com/app/2803780/)
- Traditional garments, warriors, spearmen, fans and diverse hairstyles.
- Study how loose garments, weapons and hair read from above. Adapt the visual ideas to Chinese cultivation clothing rather than treating Japanese clothing as an exact xianxia reference.

### Forgotten Adventures — Tokens Library
- Source: [Token library](https://www.forgotten-adventures.net/product/tokens/tokens-library/)
- Extensive collection of overhead fantasy characters; the initial research identified over 1,300 unique tokens.
- Study differences in silhouette, body proportions, equipment, clothing materials and colour distribution.

### Top-down VTT spellcasting tokens
- Source: [Original artwork](https://www.patreon.com/posts/top-down-vtt-v-2-89022450)
- Study asymmetrical arm placement, shoulder rotation, garment movement and magical trails that communicate actions without showing the face.

### Jan Loos — Guards and Soldiers
- Source: [Collection](https://janloos.com/products/guards-and-soldiers-2)
- Study material separation between cloth, leather, metal, headwear and weapons; readable costume construction from overhead.

### Berserker Bones — Wuxia Monk Tokens
- Source: [itch.io collection](https://berserkerbones.itch.io/wuxia-monk-tokens)
- Dedicated wuxia-themed static token collection described in the initial research as containing 107 martial artists, wandering swordsmen and sect characters.
- Particularly useful for martial artist clothing and cultivation-adjacent silhouette variety.

## 3. Cultivation combat and VFX references

These games are not necessarily strict overhead references. Use them to study effects and technique identity independently of the camera angle.

### Warm Snow
- Source: [Steam screenshots and trailers](https://store.steampowered.com/app/1296830/)
- Sword Qi, flying swords, sweeping melee slashes, elemental infusion, quick movement and hit effects.
- **Flying swords specifically:** Study sword formations, synchronized projectile releases, trajectories and combat in which the cultivator does not physically hold every weapon.

### Tale of Immortal
- Source: [Steam screenshots and trailers](https://store.steampowered.com/app/1468810/)
- Study spiritual manifestations, elemental spells, summoned beasts, large-scale Dao arts and magical treasures.
- Useful for differentiating cultivation paths through visual technique identity.

### Colorful Katana
- Source: [Steam screenshots and trailers](https://store.steampowered.com/app/2684950/Colorful_Katana/)
- Study weapon trails, sweeping attacks, contact flashes and the relationship between movement of the weapon and its effect.

## 4. Actual 3D martial arts animation libraries

Rather than relying exclusively on videos filmed from overhead, acquire or preview suitable 3D humanoid animations and inspect them from the game's exact 90-degree camera. This reveals the actual silhouette, hand positions, weapon arcs and garment footprint at each stage of a movement.

| Library | What to study |
| --- | --- |
| [Chinese Kung Fu Animation Pack (Fab)](https://www.fab.com/listings/905f3530-40b0-4bee-b44d-2cdeafadae2b) | Described as 47 motion-captured animations, including fist, spear, saber, Shaolin and Tai Chi. Strong thematic match. |
| [Rokoko — 6 free martial arts animations](https://www.rokoko.com/resources/rokoko-mocap-6-free-martial-arts-animations) | Full-body martial arts motion, strikes and movement. |
| [Rokoko — 13 free fight animations](https://www.rokoko.com/resources/rokoko-mocap-13-free-fight-animations) | Additional fight choreography and combat motion. |
| [ActorCore — Film Wirework: Fight Stunts](https://www.reallusion.com/ContentStore/iClone/3d-animation/film-wirework-series-fight-stunts/default.html) | Wire-assisted martial arts, acrobatics and aerial attacks. Especially promising for xianxia. |
| [ActorCore — Aerial Fighter](https://actorcore.reallusion.com/3d-motion/pack/aerial-fighter?info=1) | Hovering, flight, aerial attacks and movement. Particularly relevant to airborne cultivators. |
| [Sword & Spear Animations (Fab)](https://www.fab.com/listings/b1f516af-1ccf-4b2d-b39c-295ec36931cb) | Described as 50 handcrafted combat animations. Study weapon-specific attacks and readable arcs. |
| [Mixamo](https://www.mixamo.com/) | General humanoid motion library and automatic rigging; useful for baseline movements and comparison. |

**Highest-priority animation discovery:** ActorCore's wirework and aerial fighting references. Professional wire-assisted stunt choreography is a particularly promising basis for the supernatural movement and airborne martial arts of cultivation fiction. The Chinese Kung Fu pack is another strong candidate for grounded fist, palm, spear and saber movements.

## 5. Overhead cultivator art direction

The directly overhead view hides much of the face, chest and front of a robe. Design character identity around the features that remain visible.

| Feature | Visual purpose | Reference search |
| --- | --- | --- |
| Wide flowing sleeves | Emphasize palm strikes, hand gestures, spellcasting and motion through broad fabric shapes. | [Hanfu wide sleeves](https://www.google.com/search?tbm=isch&q=traditional+Chinese+hanfu+wide+flowing+sleeves+martial+arts+robes) |
| Long hair and crowns | Distinguish characters and sects through the most visible part of the body: the top of the head. | [Xianxia hair and guan crowns](https://www.google.com/search?tbm=isch&q=xianxia+cultivator+long+hair+golden+guan+hair+crown) |
| Trailing ribbons | Communicate velocity, direction changes, turns and residual movement. | [Xianxia flowing silk ribbons](https://www.google.com/search?tbm=isch&q=xianxia+immortal+flowing+silk+ribbons+character+design) |
| Floating spiritual treasures | Distinguish cultivators even beyond their physical body through orbiting swords, talismans or other artifacts. | [Xianxia flying sword formations](https://www.google.com/search?tbm=isch&q=xianxia+cultivator+floating+flying+sword+formation) |

A sword cultivator, body cultivator and elemental cultivator should ideally be distinguishable while standing completely still, before their techniques activate. These are visual design ideas rather than mandatory changes to the current character system.

## 6. Reference research categories

1. **Character silhouettes:** Body proportions, robes, hair, crowns, weapons and accessories under a true overhead camera.
2. **Cloth and hair physics:** Sleeves, robe hems, ribbons, long hair and their response to acceleration and turning.
3. **Ground movement:** Idle, walking, running, dodging, turning and grounded attack stances.
4. **Aerial movement:** Hovering, flying, acceleration, braking, aerial turns and airborne combat postures.
5. **Martial arts choreography:** Fist and palm strikes, sword, saber, spear and other weapon-specific movement. Distinguish anticipation, release and recovery.
6. **Spellcasting choreography:** Hand gestures, Qi gathering, spiritual manifestations, weapon control and spell release.

## 7. Recommended starting references

- **Camera, character rendering and combat:** End of Edge, The Hong Kong Massacre, Darkwood.
- **Costume and silhouette:** Wuxia Monk Tokens, Forgotten Adventures, Devin Night.
- **Cultivation technique effects:** Warm Snow and Tale of Immortal; Colorful Katana for weapon trails.
- **Grounded martial arts motion:** Chinese Kung Fu Animation Pack and Rokoko.
- **Airborne cultivator movement:** ActorCore Film Wirework and Aerial Fighter.

## Source and usage notes

Compiled from the previous reference research discussion. Linked galleries and trailers replace the inline image previews from the chat. The original source links are retained where available; the two Steam search links and four visual search links are navigation aids. Asset counts and availability are carried over from the initial research and have not been independently rechecked in this compilation. Verify licensing, rig compatibility and animation availability before importing or distributing any third-party asset. Some links may require accounts or payment. No reference has been identified that perfectly combines strict 90-degree overhead camera, non-pixelated cultivators and sophisticated real-time combat, so separate references by the feature they actually demonstrate.

## 8. Second batch: monsters and more tokens (Jan, 2026-12-02)

Jan: "Big emphasis on the top down monsters one. Genuinely such a good find. We're gonna need a wide variety of beasts."

### MCreative — Animated Monster Tokens (highest priority for beasts)
- Source: [itch.io](https://mcreative.itch.io/animated-monster-tokens) ($1.99 or more; buying it is Jan's call).
- Eight monsters straight from above (three dragons, a mimic, a dire wolf, a stone golem, a giant spider, a slime), each with three animated loops (idle, attack, hit) at 512 px and 24 fps, a still token, matched sounds, and the rigged 3D models as GLB with the same animations.
- **The method is the find.** Their own Blender scripts model, rig, animate and render every monster straight down. One scripted pipeline, many models: the way to a wide variety of beasts at one look. With the GLBs we could render our own frames or draw the models live from above.
- Licence (as the page states it): use in your own games, commercial or not; don't resell or share the files as assets; credit optional. Check LICENSE.txt before anything ships.
- Western fantasy creatures: the pipeline and the overhead read carry over; the species are ours to make (design § Beasts: species, realm, bloodline, parts).

### Overhead tokens and animated art (references for look and motion)
| Source | What it is |
| --- | --- |
| [Jan Loos, free tokens (Patreon post)](https://www.patreon.com/onlinetabletop/posts/jan-loos-free-25271003) | Painted overhead characters; material separation (cloth, leather, metal) from above. |
| [Berserker Bones — Yokai Tokens](https://berserkerbones.itch.io/yokai-tokens) | Overhead East Asian spirits and demons, the nearest to xianxia demonic beasts in this batch. |
| [Jinker's Animated Art (JAA)](https://github.com/jinkergm/JAA) | Animated overhead art for Foundry (transparent WebM). No licence stated: reference only. |
| [Devin Night on Moulinette](https://assets.moulinette.cloud/marketplace/creator/devinnight) | A large catalogue of overhead tokens. |
| [Forgotten Adventures](https://www.forgotten-adventures.net/) and its [tokens library](https://www.forgotten-adventures.net/product/tokens/tokens-library/) | Overhead fantasy characters, creatures and map assets in one style. |
| [Beneos Battlemaps library](https://beneos-battlemaps.com/pages/library) | 696 animated overhead creatures, 484 spell effects and 2,263 animated battlemaps, all browsable; the scale of a creature catalogue and its animated spells. |

Most of these are made for virtual tabletops; their licences cover play, not shipping in a game. Treat them as references unless a page says otherwise.
