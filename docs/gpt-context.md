# Severed Heaven 断天: context for GPT

Paste or attach this at the start of a chat. It tells you what the game is, what it looks like and what your part in it is. The rules live in `docs/design.md` and the world in `content/atlas/entries.json`; this is a summary of both as of 2026-10-17.

## What the game is

Severed Heaven is a xianxia cultivation idle game for PC monitors, made by Jan for Jan and friends. It is a web game (TypeScript, React, Vite) with no backend. It has two halves that are one simulation:

- **Seclusion (idle).** You sit in your cave abode and your day's twelve double-hours turn time into qi, body, soul and insight. It runs while you are away, and pays more while you are there and drawing qi in by hand.
- **The world (go in).** You travel a hand-written map, enter towns and shops, meet people, fight and find things seclusion can't make: pills, manuals, methods, epiphanies and connections. An AI narrator (GLM 5.2) writes the prose. The code owns every number and the AI only narrates what the rules decided.

The tone is literary and cutthroat: warmth is earned, the rules (not the prose) decide who betrays whom, and saves are ironman by default. It reads as a life, not a spreadsheet: words first, numbers behind a small "?".

## Your part: GPT draws, Claude builds

You paint **concept screens and still art**. Claude (in Claude Code) writes every line of code. You write none.

- **Concept**: one whole screen at 16:9, used only as the reference the build is held to. Never shipped.
- **Assets**, drawn to match a picked concept: **frames** (9-slice panel borders, ornament only in the four corners), **surfaces** (seamless tiles), **scenes** (one painted place per screen, behind the UI), **ornament sheets** (seals, dividers, studs, map markers on an even grid, on transparent or flat #00FF00).
- Art is still. Nothing you draw animates, and nothing you draw carries text the game uses.

**Always code, never paint:** all text and numbers (yours are placeholders), bars and buttons, icons, the accent on anything clickable and the qi cyan on qi (players recolor both), the seated figure and its qi, the map's geometry, roads, fog and labels, the day wheel, the trees, the Chronicle's line and the glass cracks.

**Scenes paint the place, never the cultivator.** At most a featureless black silhouette on a seat, which the code lines its qi up with. No faces, no recognisable bodies, no people or creatures unless the prompt names them.

## The look: the gilded void

Sleek, thin and dark. Keep this look and make it richer; don't propose a different style (jade, parchment and fog were all tried and passed over).

- A black void with a very quiet starry sky. Over it, a sheet of **cracked glass**: a few long fractures from impact points, a fine web only near the impacts, faint qi light leaking through every crack.
- **Panels** are obsidian, a little see-through, edged by a single gilt hairline with a small radius. A panel inside a panel is lighter. Text never sits on a crack.
- **One painted scene per screen**, the panels floating over it on still gradient scrims, never a blur.
- **The card that waits on you** is dark like the panels, its title in the display face, each choice a row with a chevron, the first edged in the accent.
- Gold marks what you can act on or just gained. Cyan is qi and only qi.
- Type: Cormorant Garamond (serif display: names, titles, numbers that stand alone), Inter (body and controls), Ma Shan Zheng (brush hanzi, as flavor beside English).

| Token | Color |
|---|---|
| Background | #040507 |
| Panel | rgb(7, 8, 11) at 84% |
| Text | #e9e5da (warm ivory) |
| Muted | #8d949d |
| Accent (act on this) | #d6ab4c |
| Gilt (hairlines, ornament) | #d9b46a |
| Qi / crack light | #7fc7d9 |

**Rarity** has its own palette: gray, white, green, blue, purple, amber gold with a soft glow, deep crimson red, and pristine (near-white glass with a faint rainbow sheen, the one glass in the world without a crack).

**Paint cost matters.** No live blur, no looping animation on anything bigger than a button. Keep paintings calm, not hazy or glowing over panels.

### The style block

Every prompt carries this word for word, so the assets agree:

> STYLE: SEVERED HEAVEN, GILDED VOID. Deep void black #040507 with a very quiet cosmic sky: sparse fine stars and faint dark nebula, never behind text. Panels are obsidian, near-black with a subtle lacquer sheen, framed in antique gold filigree #d9b46a: fine double rules, cloud-scroll and fretwork corners, small gold diamond studs. Qi is a muted cyan light #7fc7d9, used sparingly, like light leaking through hairline cracks. Warm ivory #e9e5da type, a refined serif display face with small brush hanzi beside English. Painted Chinese fantasy game art: rich detail in the ornament, calm restrained lighting, no neon, no glow haze over panels. Straight-on, orthographic, no perspective, no device frame, no watermark.

## The stage

Every screen is laid out on a **1920×1080 stage** that scales to the window as one. Everything the player needs sits in the **centre 1728×1080**; the outer edges (on 16:9 and wider) carry only scenery. No phone or tablet layouts. Assets ship at twice their on-stage size so the gold stays sharp at 4K.

The shell: a narrow **icon rail** on the left (72 px), a glyph per screen. **No top bar**: the brand floats top left, and the season, hour, spirit stones and insight float top right. Toasts stand at the top right under them.

## The screens

| Screen | What it is |
|---|---|
| **Cultivate** 修炼 (home) | The cave abode: a hall cut in a cliff, its mouth open on misty peaks under the void. A black silhouette sits cross-legged on its dais, low in the middle; qi motes drift in and settle in the dantian; orbs to catch by hovering; focus and heat as a faint ring round the figure; the hour as sunlight and shadow on the floor. A thin dark band along the foot: you (name, realm, age, qi/body/soul) on the left, the one thing waiting on you in the middle, Recent on the right. Nothing scrolls. |
| **Routine** 日课 | The same cave, darker toward the right. A gilt-bezelled ring on the left (the day wheel of twelve double-hours, or the book being read), a column on the right with tabs Day, Practice and Study. A small gilt star circles the bezel at the hour. |
| **Trees** | Skill trees as gilded fans opening upward from a hub, one band per realm. Learned nodes gilt rings, buyable ones in the accent, locked ones dark iron. Manuals are jewels set in the bands. A Manuals tab is a bookcase of hanzi spines. |
| **Map** | A zoomable world map with fog of war (seen, sketched, rumored, unknown as cracked fog), a bar under the map, a trail band. Art gives it terrain surfaces, cloud stills and marker sprites only. |
| **Places** | Entering a town: doors on the left, the shop counter beside them, a gate strip. |
| **Bag** | A grid of squares, names in rarity colors, gear squares beside a figure, the abode's store as a second grid. |
| **Character** | Talents, six attributes, fame and standing. |
| **People** | Everyone met, as circles grouped by where you met them, or as a web of qi-light threads with you at the centre. Until portraits exist, a person's seal is their surname in brush in a carved square. |
| **Chronicle** | Your life as a river: one fine gold line, milestones as stations on it, prose beside it, a chapter per realm. |
| **Go In** | The narrated adventure: prose streaming down the middle, suggested actions as buttons, a free-text box, a scene panel with where you are and who is present. |
| **Combat** | Text-first, turn-based. |
| **Settings** | Key, saves, clock speed, colors and glass, text size, reduced motion. |

The art overhaul runs phase by phase: A1 (stage and pipeline), A2 (shell), A3 (Cultivate) and A4 (Routine) are done. Next are **A5 the Map**, A6 Places and shops, A7 the Trees, A8 Bag, Character and People, A9 Chronicle, Settings, creation and Combat.

## The world: Severed Heaven

A **middle thousand world**: a flat disc about 1,000,000 li across (1 li is half a kilometer), prosperous, qi-rich and crowded. Six continents ring the **Shattered Sea** (碎海), where the central continent stood until the Heaven Ladder to the great world broke 66,000 years ago (the Severance). In the night sky hangs **the Mirror** (天鉴), the great thousand world Severed Heaven circles: a pale disc three times the moon's width, slowly growing. The world is near the peak of a **High Tide**, the richest qi in 66,000 years, under a seal that has started to strain. The current era is the **Sealed Era** (封纪); a first life starts in year 3,127.

| Continent | Character |
|---|---|
| Morning Star | the human heartland: river plains, cloud-wrapped sect peaks, countless kingdoms. Most lives start here. |
| Floating Peak | mountains so steeped in qi the highest float free; ancient clans and array masters |
| Myriad Sands | a temple plateau above a sea of sand; monasteries, oasis kingdoms, the greatest market |
| Vast Wilds | jungle, miasma marsh and stone forests ruled by spirit beasts; gu clans, half-bloods |
| Long Dusk | endless twilight under the fallen Ladder; ghost courts, corpse refiners, rich graves |
| Black Frost | ice, steppe and black volcanoes under a long polar night; demonic sects, body tribes, a frozen outer demon army |

The first region built is **the Border Wilds** (边荒): karst hills on Morning Star's southwest coast, where the island chain to Vast Wilds begins. Beasts raid, smugglers cross at low tide, and every family owes a child to the wall. It sits under the Great Jing Dynasty.

**Races:** humans, spirit beasts, sea clans (dragon bloodlines at the top), ghosts, spirit plants, half-bloods, and outer demons from beyond the world barrier. The player is human.

**Money** is spirit stones, low, mid, high and top grade, each worth 1,000 of the one below. Mortals use silver taels; one low-grade stone is a small fortune to them.

**Names** are translated English first, with pinyin and hanzi under them as flavor: Clear Heaven Sword Sect (Qingxiao Jianzong, 清霄剑宗). People keep pinyin names: Elder Mo, the Huyan clan. Shops use xianxia terms: refiner, alchemy shop, black market, merchant guild, never smith or apothecary.

## Cultivation

Three paths, **Qi, Body and Soul**, each a ladder. Your realm is your highest ladder. Qi is the main one and sets your lifespan.

| Realm | Stages | Lifespan |
|---|---|---|
| Qi Condensation 炼气 | layers 1–9 | 120 |
| Foundation Establishment 筑基 | early, middle, late, peak | 200 |
| Core Formation 结丹 | 4 stages | 500 |
| Nascent Soul 元婴 | 4 stages | 1,000 |
| Deity Transformation 化神, Void Refinement 炼虚, Body Integration 合体, Mahayana 大乘, Tribulation Transcendence 渡劫 | 4 each | 2,000 and up |

The gap between realms is huge and widens as you climb (ninefold to Foundation, thirtyfold to Core, a hundredfold from Nascent Soul up). A Qi Condensation cultivator shatters a house; a Core Formation one levels a town; a Deity Transformation one, a mountain range. Keep scale in any painting: a Qi Condensation frontier is villages, walls and karst hills, not floating palaces.

- **The day** is twelve double-hours (子 to 亥), each set to one activity: cultivate qi, temper the body, nourish the soul, study, practice a technique, sleep, and later crafts and duty. Each hour carries an element (wood, fire, earth, metal, water); matching work pays more. Dawn's purple qi comes at 卯.
- **Methods** climb a ladder, **techniques** are practiced to mastery, **manuals** are books you read and graft onto trees, **insight** buys tree nodes. **Daos** (sword, fire and so on) and **Ways** are trees too.
- **Breakthroughs** happen at the seat: a full bar, a check, and for a new realm a gate item (a Foundation Pill, later tribulations and heart demons). Offerings can be laid on an attempt.
- **Rarity** is one scale for everything: gray, white, green, blue, purple, gold, red, pristine. **Tier** is the realm a thing belongs to, written as a word ("Foundation").

## Things to keep in mind

- One concept per screen, with the screen's real content. When a concept invents a stat, a number or a mechanic the game lacks, the game wins.
- No text, letters or numbers in assets. Frames: plain even edges between the corners, an empty centre, transparent outside. Surfaces: seamless on all four sides, no focal point, no vignette.
- No people in scenes unless named. No device frames, no perspective, no watermarks.
- Calm, restrained light. The richness is in the ornament and the painted place, not in glow or haze.
