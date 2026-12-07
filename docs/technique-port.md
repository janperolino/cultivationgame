# The technique port's ledger

Every technique and movement art of the Starsector mod (Jlaxion Ships, parked 2026-11-30), one row each, with where it stands on its way into Severed Heaven's real-time fight. The rules for bringing one over are in `design.md` § Techniques as parts, Porting the mod's library; the phases are `plan.md`'s TP1 to TP8. This file is the list those phases work down and tick.

**Parked** (Jan, 2026-12-01, the day it was written; plan.md, Status). Nothing here is being worked down. It is kept as the list for when the port is picked up.

Eleven of its rows come over ahead of the port, one for each kind still unbuilt (plan.md, RA2 and RA3; design § Techniques as parts, Porting the mod's library): Iron Fist, Waxing Moon Edge, Mountain Ram, Ice Needle Rain, Spark Needle, Twin Frost Rays, Firefly Lamp, Great Iron Pillar, Sinking Earth Field, Verdant Barrier and Ink Serpent. The batches below were drawn before the kinds were cut to thirteen, so a volley, a seeker, a burst, a roamer and the orbs as summons read as design's folds.

Written 2026-12-01 from the mod at commit `58cc7d60` (`C:\Program Files (x86)\Fractal Softworks\Starsector\mods\jlaxionships-main`; the copy under `Projects\jlaxionsships` is an old branch with no Studio). 133 techniques and 13 movement arts.

## How to read a row

- **Realm, colour**: the mod's grade (0 to 6) as our realm, and its rarity.
- **Class**: what the art gets (design § Techniques as parts, Which techniques get a basic string and forms). A series gets a basic string and its heavy form; a spell with a light basic gets a light string and the full cast; a spell is one cast; a summon is cast once and fights by itself; a movement art is a dash.
- **Parts, as the scan read them**: the delivery chain and modifiers read off the mod's fields on 2026-12-01. A first reading: the converter's draft (TP1) replaces it, and the port session corrects it.
- **Budget delivery**: the mod's delivery archetype for the art in `tech_budget.json`, which picks its make-up (Porting the mod's library, The numbers).
- **Look source**: the Studio file the look comes from. A named `fam_style_*.js` file is the reworked look, which wins wherever one exists (Jan, 2026-12-01). "family" means the art has no rework and draws from its family's shared file. Four rows name a style the scan could not find a file for; TP1's converter resolves them.
- **Saved sliders**: Jan's saved Studio values exist for it (the row's `look` block) and come over with the look.
- **Rules, Look, Jan**: the three ticks. Rules: the art is data in `src/content/realtime.ts` and passes the library test. Look: its Studio look runs in the look viewer and the session has checked it side by side. Jan: signed off in a batch review.

## The batches

A batch is the set of rows one phase works down. A row sits in the earliest batch whose parts it needs, so an art that is a volley and also leaves a zone waits for the zone. Inside a batch the order is the realm, lowest first. A phase is done at Core Formation: its rows from Nascent Soul up are TP8's, except a row the phase needs as the model for a part (Three Strokes Sword for the string as data).

| Batch | Rows | Through Core Formation | Nascent Soul and up |
|---|---|---|---|
| TP1, the proof batch | 6 | 5 | 1 |
| TP2, swords | 12 | 4 | 8 |
| TP3, fists and movement arts | 8 and 13 | 3 and 6 | 5 and 7 |
| TP4, shots | 22 | 11 | 11 |
| TP5, areas and marks | 30 | 7 | 23 |
| TP6, beams and roamers | 21 | 7 | 14 |
| TP7, summons | 13 | 7 | 6 |
| Flying swords, after RA7 | 15 | 6 | 9 |
| Passives, with the sheet | 6 | 3 | 3 |

### TP1, the proof batch: arts whose parts exist (6)

| Technique | Realm, colour | Class | Parts, as the scan read them | Budget delivery | Look source | Saved sliders | Rules | Look | Jan |
|---|---|---|---|---|---|---|---|---|---|
| Blood Drop Needle | Qi Condensation, white | spell | bolt; burn, demonic | bolt | `fam_style_dem_blood_needle.js` | yes | done | done |  |
| Ember Bolt | Qi Condensation, white | spell, light basic | bolt; burn | bolt | `fam_style_ember.js` | yes | done | done | done |
| Ice Shard | Qi Condensation, white | spell, light basic | bolt; slow | bolt | `fam_style_water_ice_shard.js` | yes | done | done | done |
| Iron Edge Sword | Qi Condensation, white | series | cut | cut | `fam_style_held_iron_edge.js` |  | done | done | done |
| Willow Wind Blade | Foundation, white | series | cut | cut | `fam_style_held_willow_wind.js` |  |  |  |  |
| Kindling Ring | Nascent Soul, blue | spell | orbit of 8, seekers, blasts; burn | homing | `fam_style_fire_kindling_ring.js` | yes | done | done | done |

### TP2, swords: the wave, the heavy thrust, strings as data (12)

| Technique | Realm, colour | Class | Parts, as the scan read them | Budget delivery | Look source | Saved sliders | Rules | Look | Jan |
|---|---|---|---|---|---|---|---|---|---|
| Crimson Blood Blade | Foundation, white | series | cut; wave (the cut flies on, 2 cuts a foe); demonic | cut | `fam_style_dem_crimson_blade.js` | yes |  |  |  |
| Straight Edge Light | Foundation, white | series | cut (chop, down then up); wave (the cut flies on, 1 cuts a foe) | cut | `fam_style_held_straight_edge.js` | yes |  |  |  |
| Waxing Moon Edge | Foundation, white | series | cut (chop, down then up); wave (the cut flies on, 1 cuts a foe) | cut | `fam_style_held_waxing_moon.js` | yes | done (RA2) |  |  |
| Swallow's Return Edge | Core Formation, green | series | cut; wave (the cut flies on, 3 cuts a foe) | cut | `fam_style_held_swallow_return.js` | yes |  |  |  |
| Cloud-Splitting Sword | Nascent Soul, blue | series | cut; wave (the cut flies on, 3 cuts a foe) | cut | `fam_style_held_cloud_splitting.js` | yes |  |  |  |
| Dawnbreak Sword | Nascent Soul, blue | series | cut (chop, down then up); wave (the cut flies on, 2 cuts a foe) | cut | `fam_style_held_dawnbreak.js` | yes |  |  |  |
| Three Strokes Sword | Nascent Soul, blue | series | cut; authored 3-cut combo; wave (the cut flies on, 1 cuts a foe) | cut | `fam_style_held_three_strokes.js` | yes |  |  |  |
| Star-Piercing Edge | Deity Transformation, purple | series | cut; thrust every 3rd | cut | `fam_style_held_star_piercing.js` | yes |  |  |  |
| Moon-Cleaving Sword | Void Refinement, gold | series | cut; wave (the cut flies on, 3 cuts a foe) | cut | `fam_style_held_mooncut.js` | yes |  |  |  |
| Full Cycle Moon Sword | Body Integration, red | series | cut | cut | family: `fam_style_held_base.js` (style `held_full_cycle_moon`) | yes |  |  |  |
| Nine Lines Splitting Heaven | Body Integration, red | series | cut; authored 3-cut combo; wave (the cut flies on, 2 cuts a foe); blast; delayed hits | cut | `fam_style_held_nine_lines_straight.js` | yes |  |  |  |
| Thousand Peaks Sword Qi | Body Integration, red | series | cut; wave (the cut flies on, 3 cuts a foe) | cut | `fam_style_held_thousand_peaks.js` | yes |  |  |  |

### TP3, fists and movement arts: the strike, the cone, the charge (8)

The 13 movement arts (the mod's `arts.json`; looks in `fam_arts.js`, `fam_arts_looks.js` and `fam_arts_rework.js`, the rework first). Wind Step and Mountain Leap are our placeholders with no row in the mod. RA2 brought Mountain Ram over beside them, in the library and not in the defaults (Jan: the default bar and Space's three stay); TP3's talk says whether Void Step replaces one.

| Movement art | Realm | The mod's motion | Suits | Rules | Look | Jan |
|---|---|---|---|---|---|---|
| Dash | Qi Condensation | dash | any |  |  |  |
| Backstep | Foundation | backstep | ranged |  |  |  |
| Sword Ride | Core Formation | ride | melee |  |  |  |
| Mountain Ram | Core Formation | ram | melee | done (RA2) |  |  |
| Flame Escape | Core Formation | flame | any |  |  |  |
| Water Escape | Core Formation | water | ranged | done | done | done |
| Cloud Step | Nascent Soul | cloud | ranged |  |  |  |
| Meteor Escape | Nascent Soul | meteor | melee |  |  |  |
| Shooting Star Kick | Nascent Soul | starkick | melee |  |  |  |
| Thunder Flash | Deity Transformation | thunder | any |  |  |  |
| Void Step | Deity Transformation | blink | ranged |  |  |  |
| Sword Light Escape | Void Refinement | swordlight | melee |  |  |  |
| Stolen Moment | Body Integration | stolen | any |  |  |  |

The 8 fists:

| Technique | Realm, colour | Class | Parts, as the scan read them | Budget delivery | Look source | Saved sliders | Rules | Look | Jan |
|---|---|---|---|---|---|---|---|---|---|
| Iron Fist | Qi Condensation, white | series | strike string (left, right) | palm | family: `fam_melee.js` |  | done (RA2) |  |  |
| Flowing Water Palm | Foundation, white | series | strike (heavy palm); slow, knockback | palm | family: `fam_melee.js` |  |  |  |  |
| Mountain Palm | Core Formation, green | series | strike (heavy palm); knockback | palm | family: `fam_melee.js` |  |  |  |  |
| Tiger Roar Fist | Nascent Soul, blue | series | strike string (left, right); short cone; knockback | palm | family: `fam_melee.js` |  |  |  |  |
| Blood Demon Claw | Deity Transformation, purple | series | strike string (left, right); short cone; knockback, demonic | palm | `fam_style_dem_demon_claw.js` |  |  |  |  |
| Shooting Star Palm | Deity Transformation, purple | series | strike (heavy palm); knockback | palm | family: `fam_melee.js` |  |  |  |  |
| Sky-Shaking Fist | Void Refinement, gold | series | strike string (left, right); shockwave every 5th through to those behind; knockback | palm | family: `fam_melee.js` |  |  |  |  |
| Mountain-Toppling Palm | Body Integration, red | series | strike (heavy palm); blast; knockback | palm | family: `fam_melee.js` | yes |  |  |  |

### TP4, shots: the volley, pierce, chain, homing and curved paths on any shot, formed and held (22)

| Technique | Realm, colour | Class | Parts, as the scan read them | Budget delivery | Look source | Saved sliders | Rules | Look | Jan |
|---|---|---|---|---|---|---|---|---|---|
| Spark Needle | Qi Condensation, white | spell, light basic | bolt; chain 1, shock | bolt | `fam_style_lightning_spark_needle.js` | yes |  |  |  |
| Ember Scatter | Foundation, white | spell | bolt that splits into 5; curves in from the side, homing, burn | volley | `fam_style_fire_ember_scatter.js` | yes |  |  |  |
| Ice Needle Rain | Foundation, white | spell | volley of 7; slow | volley | `fam_style_water_ice_needle_rain.js` | yes |  |  |  |
| Qi Dart Array | Foundation, white | spell | volley of 6 | bolt | `fam_style_pure_qi_dart_array.js` | yes |  |  |  |
| Chain Lightning | Core Formation, green | spell | bolt; chain 3, shock | arc | `fam_style_lightning_chain.js` |  |  |  |  |
| Falling Leaf Swords | Core Formation, green | spell | volley of 30 formed behind you (cloud), held, then loosed; homing | volley | `fam_style_metal_falling_leaf.js` | yes |  |  |  |
| Fire Sparrows | Core Formation, green | spell | volley of 12; curves in from the side, homing, burn | volley | family: `fam_spell.js, fam_shaped.js` | yes |  |  |  |
| Flame Lotus Array | Core Formation, green | spell | volley of 3; curves in from the side, homing, burn | bolt | `fam_style_fire_flame_lotus.js` | yes |  |  |  |
| Frost Lance | Core Formation, green | spell | bolt; pierce 1, slow | bolt | `fam_style_water_frost_lance.js` | yes |  |  |  |
| Moonlight Qi Blades | Core Formation, green | spell | volley of 3 | bolt | `fam_style_pure_moonlight_blades.js` | yes |  |  |  |
| Vermilion Feather | Core Formation, green | spell | volley of 24 formed behind you (wings), held, then loosed; homing, burn | volley | family: `fam_spell.js, fam_shaped.js` | yes |  |  |  |
| Silent Lotus Bloom | Nascent Soul, blue | spell | volley of 12 formed behind you (lotus), held, then loosed; homing | homing | `fam_style_pure_silent_lotus.js` | yes |  |  |  |
| Twin Tide Lances | Nascent Soul, blue | spell | volley of 2; curves in from the side, homing, slow | bolt | family: `fam_spell.js, fam_shaped.js` (style `twintideheavy`) | yes |  |  |  |
| Cold Moon Ice Rain | Deity Transformation, purple | spell | volley of 120; curves in from the side, homing, slow | volley | `fam_style_water_cold_moon.js` | yes |  |  |  |
| Great Sun Fireball | Deity Transformation, purple | spell | bolt; blast; burn | bolt | `fam_style_fire_great_sun.js` | yes |  |  |  |
| Starfire Scatter | Deity Transformation, purple | spell | volley of 3; each splits into 10, curves in from the side, homing, burn | volley | `fam_style_fire_starfire_scatter.js` | yes |  |  |  |
| Golden Crow Rises | Void Refinement, gold | spell | seeker (one great bird), blast; homing | homing | `fam_style_fire_golden_crow.js` | yes |  |  |  |
| Northern Abyss Ice | Void Refinement, gold | spell | volley of 9; slow | bolt | `fam_style_water_northern_abyss.js` | yes |  |  |  |
| Autumn Gale Leaf Swords | Body Integration, red | spell | volley of 180 formed behind you (cloud), held, then loosed; homing | volley | `fam_style_metal_autumn_gale.js` | yes |  |  |  |
| Four Seasons Turning Storm | Body Integration, red | spell | volley of 180 formed behind you (cloud), held, then loosed; homing | volley | `fam_style_metal_autumn_storm.js` | yes |  |  |  |
| Nine Netherworld Spears | Body Integration, red | spell | 9 piercing bolts, one foe each; burn, demonic | field | `fam_style_dem_blood_moon.js` | yes |  |  |  |
| Vermilion Bird Wings | Body Integration, red | spell | volley of 64 formed behind you (wings), held, then loosed; homing, burn | volley | family: `fam_spell.js, fam_shaped.js` | yes |  |  |  |

### TP5, areas and marks: the zone, the mark, pull, root, the ward, a burst as a cast (30)

| Technique | Realm, colour | Class | Parts, as the scan read them | Budget delivery | Look source | Saved sliders | Rules | Look | Jan |
|---|---|---|---|---|---|---|---|---|---|
| Iron Spike | Qi Condensation, white | spell | bolt; spikes stay and shred armor | bolt | `fam_style_metal_iron_spike.js` | yes |  |  |  |
| Thorn Vine Snare | Foundation, white | spell | targeted root; slow |  | family: `fam_support.js` |  |  |  |  |
| Bone-Rotting Palm | Core Formation, green | series | strike (heavy palm); mark that detonates later; knockback, demonic | palm | `fam_style_dem_rot_palm.js` |  |  |  |  |
| Great Iron Pillar | Core Formation, purple | spell | bolt formed behind you (pillars), held, then loosed; blast; root, spikes stay and shred armor, the spikes burst together | bolt | family: `fam_spell.js, fam_shaped.js` | yes |  |  |  |
| Plum Blossom Sword | Core Formation, green | series | cut; wave (the cut flies on, 1 cuts a foe); 16 drifting petals (lingering) | cut | `fam_style_held_plum_blossom.js` | yes |  |  |  |
| Sinking Earth Field | Core Formation, green | spell | zone round you: slow; slow |  | family: `fam_support.js` |  |  |  |  |
| Verdant Barrier | Core Formation, green | passive | ward that regrows |  | family: `fam_support.js` |  |  |  |  |
| Azure Tide | Nascent Soul, blue | spell | wave (a wide cone); slow, knockback | burst | `fam_style_water_azure_tide.js` | yes |  |  |  |
| Blood Sea Barrier | Nascent Soul, blue | spell | ward that swallows shots; demonic |  | `fam_style_dem_blood_barrier.js` |  |  |  |  |
| Golden Wheel Discs | Nascent Soul, blue | spell | volley of 6; curves in from the side, homing, spikes stay and shred armor | bolt | `fam_style_metal_golden_wheel.js` | yes |  |  |  |
| Heavy Earth Pull | Nascent Soul, blue | spell | burst: pull and slow; slow |  | family: `fam_support.js` |  |  |  |  |
| Soul-Siphon Thread | Nascent Soul, blue | spell | tether: wires that bind, drag and cut; shock, demonic | arc | `fam_style_dem_soul_portals.js` |  |  |  |  |
| Echoing Palm | Deity Transformation, purple | series | strike (heavy palm); mark that detonates later; knockback | palm | family: `fam_melee.js` |  |  |  |  |
| Red Lotus Seeds | Deity Transformation, purple | spell | zone: 15 mines sown round the foe; burn | field | `fam_style_fire_red_lotus_seeds.js` | yes |  |  |  |
| Starsteel Thorn Rain | Deity Transformation, purple | spell | volley of 20; spikes stay and shred armor, the spikes burst together | volley | `fam_style_metal_starsteel_thorn.js` | yes |  |  |  |
| Twin Pillar Impalement | Deity Transformation, green | spell | volley of 2 formed behind you (pillars), held, then loosed; blast; root, spikes stay and shred armor, the spikes burst together | bolt | family: `fam_spell.js, fam_shaped.js` | yes |  |  |  |
| Void Seal | Deity Transformation, purple | spell | targeted root, heavy; root |  | family: `fam_support.js` |  |  |  |  |
| Blazing Comet | Void Refinement, gold | spell | bolt; blast; zone left burning; burn | burst | `fam_style_fire_blazing_comet.js` | yes |  |  |  |
| Earth Dragon Bulwark | Void Refinement, gold | passive | ward that regrows |  | family: `fam_support.js` |  |  |  |  |
| Heavenly Radiance Lances | Void Refinement, gold | spell | volley of 12; curves in from the side, homing, pierce all, spikes stay and shred armor | arc | `fam_style_metal_radiance_lances.js` | yes |  |  |  |
| Hundred Birds Facing the Phoenix | Void Refinement, gold | spell | volley of 40; blast; zone left burning; curves in from the side, homing, burn | volley | family: `fam_spell.js, fam_shaped.js` | yes |  |  |  |
| Nine Netherworld Blood Lotus | Void Refinement, gold | spell | seekers that plant marks which burst; homing, burn, demonic | field | `fam_style_dem_blood_lotus.js` |  |  |  |  |
| Purple Thunder Array | Void Refinement, gold | spell | marks on 3 foes that lash them; shock | arc | `fam_style_lightning_array.js` | yes |  |  |  |
| World Tree Canopy | Void Refinement, gold | spell | zone round you: heals allies |  | family: `fam_support.js` |  |  |  |  |
| Five Peaks Suppression | Body Integration, red | spell | blast at the foe: pull and slow; slow |  | family: `fam_support.js` |  |  |  |  |
| Four Pillars of Heaven | Body Integration, red | spell | volley of 4 formed behind you (pillars), held, then loosed; blast; root, spikes stay and shred armor, the spikes burst together | bolt | family: `fam_spell.js, fam_shaped.js` | yes |  |  |  |
| Nine Rivers Thunder Torrent | Body Integration, red | spell | wave (a cone of 9 pieces); chain 1, shock | arc | `fam_style_lightning_torrent.js` | yes |  |  |  |
| Sea of Red Lotus Fire | Body Integration, red | spell | zone: 14 mines sown round the foe; burn | field | `fam_style_fire_red_lotus_seeds.js` | yes |  |  |  |
| Ten Thousand Plum Storm | Body Integration, red | series | cut; wave (the cut flies on, 2 cuts a foe); 70 drifting petals (lingering) | cut | `fam_style_held_plum_blossom.js` | yes |  |  |  |
| White Tiger Gale of Blades | Body Integration, red | spell | wave (a cone of 90 pieces); spikes stay and shred armor | arc | `fam_style_metal_white_tiger_rend.js` |  |  |  |  |

### TP6, beams and roamers: the beam, the channel, the roamer, intercepting shots (21)

| Technique | Realm, colour | Class | Parts, as the scan read them | Budget delivery | Look source | Saved sliders | Rules | Look | Jan |
|---|---|---|---|---|---|---|---|---|---|
| Firefly Lamp | Qi Condensation, white | spell | beam: 2 pulses; shoots down shots first | beam | `fam_style_pure_firefly_lamp.js` | yes |  |  |  |
| Ember Pulse | Foundation, white | spell | beam: 3 pulses; burn | beam | `fam_style_fire_ember_pulse.js` | yes |  |  |  |
| Spirit Thread | Foundation, white | spell | beam: held 1.6 s, turning | beam | `fam_style_pure_spirit_thread.js` | yes |  |  |  |
| Ink Serpent | Core Formation, green | spell | roamer: a long body that hits all it passes; zone left burning; slow | roamer | `fam_style_water_ink_serpent.js` | yes |  |  |  |
| Repelling Tide | Core Formation, green | spell | burst: repels and turns back shots |  | family: `fam_support.js` (style `tideorb`) | yes |  |  |  |
| Thunder Drum Circles | Core Formation, green | spell | volley of 4; shoots down shots, shock | guard | `fam_style_lightning_drums.js` |  |  |  |  |
| Twin Frost Rays | Core Formation, green | spell | beam x2: held 1.6 s, turning; slow | beam | family: `fam_beam.js` (style `twinfrostbreath`) | yes |  |  |  |
| Crimson Serpent Flame | Nascent Soul, blue | spell | roamer: a long body that hits all it passes; burn | bolt | `fam_style_fire_crimson_serpent.js` |  |  |  |  |
| Searing Sun Ray | Nascent Soul, blue | spell | beam: held 1.6 s, turning; sweeps, burn | beam | `fam_style_fire_searing_sun.js` | yes |  |  |  |
| Thunder Lance | Nascent Soul, blue | spell | beam: held 0.1 s, turning; shock | beam | `fam_style_lightning_lance.js` |  |  |  |  |
| Four Heavenly Thunder Drums | Deity Transformation, purple | spell | volley of 8; shoots down shots, chain 2, shock | guard | `fam_style_lightning_drums.js` |  |  |  |  |
| Golden Piercing Line | Deity Transformation, purple | spell | beam: 1 pulses; pierce all, spikes stay and shred armor | beam | `fam_style_metal_golden_line.js` | yes |  |  |  |
| Kun Crosses the Northern Sea | Deity Transformation, purple | spell | roamer that rams and shoves; homing, slow | roamer | `fam_style_water_kun.js` | yes |  |  |  |
| Shattered Jade Disc | Deity Transformation, purple | spell | beam x4: 1 pulses; one foe each | beam | `fam_style_pure_jade_disc.js` | yes |  |  |  |
| Thunder Dragon Serpent | Deity Transformation, purple | spell | roamer: a long body that hits all it passes; chain 3, shock | roamer | `fam_style_lightning_serpent.js` | yes |  |  |  |
| Inkwash Dragon | Void Refinement, gold | spell | roamer: a long body that hits all it passes; zone left burning; slow | roamer | `fam_style_water_inkwash_dragon.js` | yes |  |  |  |
| Seven Star Lattice | Void Refinement, gold | spell | beam x7: 2 pulses; one foe each | beam | `fam_style_pure_seven_star.js` | yes |  |  |  |
| Great Desolation Beam | Body Integration, red | spell | beam: held 3.0 s, turning; half passes the Shield | beam | `fam_style_pure_great_desolation.js` | yes |  |  |  |
| Great River Sunders the Mountain | Body Integration, red | spell | beam: held 3.2 s, turning; pierce all, slow, knockback | beam | family: `fam_beam.js` | yes |  |  |  |
| Heaven-Shaking Thunderclap | Body Integration, red | series | strike, then a beam; blast; shock | palm | `fam_style_lightning_thunderclap.js` | yes |  |  |  |
| Myriad Souls Devouring Array | Body Integration, red | spell | three roamer streams that return; slow, shock, demonic | homing | `fam_style_dem_myriad_souls.js` | yes |  |  |  |

### TP7, summons: orbs and what else stays and fights (13)

| Technique | Realm, colour | Class | Parts, as the scan read them | Budget delivery | Look source | Saved sliders | Rules | Look | Jan |
|---|---|---|---|---|---|---|---|---|---|
| Spirit Motes | Qi Condensation, white | summon | summon: 6 orbs that fire by themselves (bolt) | homing | `fam_style_pure_spirit_motes.js` | yes |  |  |  |
| Corpse Fire Lanterns | Foundation, white | spell | summon of 3, flicked one at a time as seekers; burn, demonic | homing | `fam_style_dem_corpse_lanterns.js` | yes |  |  |  |
| Fox Fire Orbs | Foundation, white | summon | summon: 3 orbs that fire by themselves (dart); burn | homing | `fam_style_fire_fox_fire.js` | yes |  |  |  |
| Spirit Orbs | Foundation, white | summon | summon: 3 orbs that fire by themselves (bolt) | bolt | `fam_style_pure_spirit_orbs.js` | yes |  |  |  |
| Steel Petal Orbs | Foundation, white | summon | summon: 5 orbs that fire by themselves (needle); spikes stay and shred armor | bolt | `fam_style_metal_steel_petal.js` | yes |  |  |  |
| Thunder Orbs | Foundation, white | summon | summon: 3 orbs that fire by themselves (arc); shock | arc | `fam_style_lightning_thunder_orbs.js` | yes |  |  |  |
| White Bone Swords | Core Formation, green | spell | summon: 4 swords that pierce and come home; demonic | bolt | `fam_style_dem_bone_swords.js` |  |  |  |  |
| Five Element Orbs | Nascent Soul, blue | summon | summon: 5 orbs that fire by themselves (bolt); each orb its own element | arc | `fam_style_pure_five_element_orbs.js` | yes |  |  |  |
| Six Thunder Orbs | Nascent Soul, blue | summon | summon: 6 orbs that fire by themselves (arc); shock | arc | `fam_style_lightning_thunder_orbs.js` | yes |  |  |  |
| Starlight Orb Array | Deity Transformation, purple | summon | summon: 7 orbs that fire by themselves (bolt) | homing | `fam_style_pure_starlight_orbs.js` | yes |  |  |  |
| Wailing Ghost Heads | Deity Transformation, purple | spell | summon of 5 seekers that swoop in turn; slow, shock, demonic | homing | `fam_style_dem_ghost_heads.js` |  |  |  |  |
| Nine Thunder Orbs | Void Refinement, gold | summon | summon: 9 orbs that fire by themselves (arc); shock | arc | `fam_style_lightning_thunder_orbs.js` | yes |  |  |  |
| Sun and Moon Orbs | Body Integration, red | summon | summon: 2 orbs that fire by themselves (ray); burn, slow | arc | `fam_style_fire_eclipse_lens.js` | yes |  |  |  |

### Flying swords: after RA7's spike picks what they are (15)

| Technique | Realm, colour | Class | Parts, as the scan read them | Budget delivery | Look source | Saved sliders | Rules | Look | Jan |
|---|---|---|---|---|---|---|---|---|---|
| Iron Feather Swords | Qi Condensation, white | flying swords | summon: 2 swords, fan, stream | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Drifting Willow Guard Swords | Foundation, white | flying swords | summon: 3 swords, ring, stream; cuts shots out of the air | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Swallow Swords | Foundation, white | flying swords | summon: 3 swords, ring, stream | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Twin Sparrow Swords | Foundation, white | flying swords | summon: 2 swords, fan, stream; duels one foe, passing through it, pierce 1 | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Azure Thread Sword | Core Formation, green | flying swords | summon: 3 swords, ring, stream | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Thunder Thread Swords | Core Formation, green | flying swords | summon: 4 swords, fan, wave; zone strung between the swords | sword | `fam_style_lightning_thread_swords.js` | yes |  |  |  |
| Golden Crane Sword Array | Nascent Soul, blue | flying swords | summon: 5 swords, fan, wave | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Turning Wheel of Swords | Nascent Soul, blue | flying swords | summon: 6 swords, wheel, stream | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Flowing Light Swords | Deity Transformation, purple | flying swords | summon: 6 swords, fan, stream; pierce 2 | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Thunder Web Swords | Deity Transformation, purple | flying swords | summon: 8 swords, fan, wave; zone strung between the swords | sword | `fam_style_lightning_thread_swords.js` | yes |  |  |  |
| Dragon and Tiger Twin Swords | Void Refinement, gold | flying swords | summon: 2 swords, fan, stream; duels one foe, passing through it, pierce 2 | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Formless Sword Circle | Void Refinement, gold | flying swords | summon: 8 swords, formless, ; zone round the body | sword | family: `fam_flying.js, fam_style_flying_family.js` |  |  |  |  |
| Myriad Swords Return | Void Refinement, gold | flying swords | summon: 12 swords, ring, wave; pierce 1 | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Great Heavenly Wheel of Swords | Body Integration, red | flying swords | summon: 24 swords, wheel, stream; pierce 1 | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |
| Nine Dragons Sword Array | Body Integration, red | flying swords | summon: 9 swords, fan, wave; pierce 1 | sword | family: `fam_flying.js, fam_style_flying_family.js` | yes |  |  |  |

### Passives: never cast, so they wait for the sheet (ST6) and R6 (6)

| Technique | Realm, colour | Class | Parts, as the scan read them | Budget delivery | Look source | Saved sliders | Rules | Look | Jan |
|---|---|---|---|---|---|---|---|---|---|
| Evergreen Body | Qi Condensation, white | passive | passive: heals |  | family: `fam_support.js` |  |  |  |  |
| Stone Skin | Qi Condensation, white | passive | passive: guard, more when still |  | family: `fam_support.js` |  |  |  |  |
| Unmoving Mountain Body | Foundation, white | passive | passive: guard, more when still |  | family: `fam_support.js` |  |  |  |  |
| Thousand-Year Bark | Nascent Soul, blue | passive | passive: stacking guard layers |  | family: `fam_support.js` |  |  |  |  |
| Undying Spring | Deity Transformation, purple | passive | passive: heals more when low |  | family: `fam_support.js` |  |  |  |  |
| Ancient Banyan Body | Body Integration, red | passive | passive: heals, armor regrows, cheats death once |  | family: `fam_support.js` |  |  |  |  |

## What the mod doesn't have

Written new on the same parts, after the port's batches (plan.md, Open questions): spear arts, sabre arts and soul arts. They get no row here; their looks are made in our own studio (design § Techniques as parts, A studio of our own).

## The phases, parked

Moved verbatim from `plan.md` by the plan audit, 2026-12-07, where they sat under the fight line's RA1 to RA7 and TP1 to TP8. Jan parked the port on 2026-12-01, the day it was planned; why, and when it is looked at again, is in `plan.md` (The real-time line, 4. Techniques). Every TP phase reads design § Techniques as parts, Porting the mod's library, first.

- **TP1 to TP8, the port of the whole library, parked.** Kept as planned for when it is picked up. Written before the kinds were cut to thirteen, so a volley, a seeker, a burst and a roamer below read as design's folds, and the kinds RA2 and RA3 build are already built by then.
- **TP1 The port's tools, and the proof batch.** Everything the later batches stand on, proved on arts whose parts already exist. Two sessions if it runs long, the rules side first. **The rules side:** `tools/port-techniques.cjs`, the converter (design, Porting the mod's library: it reads the mod's `techniques.json`, `arts.json` and `tech_budget.json` and drafts each art in `RtArt`'s shape, with the numbers by the written rule), and its `--check`, which lists every ledger row whose ticks disagree with what is in the game; K set so the arts already built land near today's numbers; the library test (every art loads, casts, and lands on a still target the power its row says, inside the band). **The looks side:** the Studio layer in `src/ui/realtime/ss/` (the Studio's runner, hit and strike lists, target, knobs and `Studio.define`, answered from the fight's events, with what a look draws pinned to the rules' bodies), and the compare view (the look viewer beside the mod's Studio on the same technique, and a look's sliders saved into the repo). **The proof batch:** Ember Bolt and Ice Shard brought through the layer and compared with their hand ports, then Blood Drop Needle's look and Willow Wind Blade whole, by the recipe.
  - Talk through first: whether a Studio look file is kept as it is (plain JavaScript beside the typed code, marked with the mod's commit) or converted to TypeScript as it comes in; one length scale for everything (looks came over at 22.2 units a metre, Ember Bolt's range at 25); where the draft arts live so `realtime.ts` doesn't grow to a hundred arts in one file; how the compare view reaches the Studio (served from the mod's folder).
  - The gate: if Ember Bolt's or Ice Shard's look needs more than about a fifth of its file rewritten to run through the layer, stop and bring it to Jan before porting further (the fallback is hand ports through Core Formation and a look kit for the rest).
  - Done when: the converter drafts all 146 rows and the ledger's Parts column is replaced by its reading; the library test and `--check` run in `npm test`; the two hand-ported looks and their layer twins match side by side; Blood Drop Needle and Willow Wind Blade are ticked Rules and Look and Jan has signed the batch; the recorded duels still replay to the same end; the three checks pass.
- **TP2 Swords.** The ledger's TP2 batch (12 held swords, 4 through Core Formation, with Three Strokes Sword and Star-Piercing Edge brought forward as the models). The parts: the wave (a cut that flies on and passes through, cutting each foe a set number of times), the thrust as a heavy form, and the basic string written as data from the look's own swings.
  - Talk through first: how a wave differs from a cut in a clash; the sword string's template (which swing is the art's own third); whether every held sword keeps its own string or the low ones share Iron Edge Sword's.
  - Done when: the batch's rows through Core Formation and the two models are ticked Rules and Look; each new part has a test; a sword kit is measured in the sim against the R2c kit; Jan has signed the batch side by side, his notes in the Log; the three checks pass.
- **TP3 Fists and movement arts.** The ledger's TP3 batch (8 fist arts and the 13 movement arts; 3 and 6 through Core Formation). The parts: the strike (point blank, short and heavy, shoving), the short cone, and the charge (a dash that hits along its path, Mountain Ram). Two sessions: fists, then movement.
  - Talk through first: whether a fist art costs qi or only Focus, and what "it costs the body" means before ST4's sheet; the knockback a palm gives among peers; whether Wind Step and Mountain Leap give way to the mod's Void Step and Mountain Ram; whether a fist art may step its caster (the mod's rule said never).
  - Done when: the batch's rows through Core Formation are ticked Rules and Look; each new part has a test; a fist kit is measured against the sword kit and the R2c kit; Jan has signed the batch; the three checks pass.
- **TP4 Shots.** The ledger's TP4 batch (22 conjured bolts and volleys, 11 through Core Formation). The parts and modifiers: the volley (count, spread and gap), pierce and what each further foe keeps, chain, homing and a curved path as modifiers any shot can carry, a shot that splits, and formed and held before loosing (the orbit made general). Lightning and metal join the elements, with shock. The bolt's look kit is lifted out here, once four or more bolt looks are in.
  - Talk through first: shock's first numbers before ST8; how a volley of thirty meets a clash and a cut; the volley's make-up in our fight against the mod's 6.0, since a cultivator dodges and a ship didn't.
  - Done when: the batch's rows through Core Formation are ticked Rules and Look; each new part and modifier has a test; the sim has measured the bolt's, the homing shot's and the volley's make-ups and the converter uses them; a spell kit is measured against the melee kits; Jan has signed the batch; the three checks pass.
- **TP5 Areas and marks.** The ledger's TP5 batch (30 rows, 7 through Core Formation). The parts: the zone (an area that stays and acts: mines, a slowing field, a burning patch, drifting petals), the mark (left on the foe to burst or bite later: metal's spikes, a palm's echo), a burst as a cast, pull and root, a cast placed on the foe, and the ward (a temporary bar round you). Earth and wood join the elements.
  - Talk through first: how a zone and a mine meet a clash and a cut; whether a blast or a zone hurts its caster; root's and pull's first numbers before ST8; what the AI reads off a zone (RA4 is built by now).
  - Done when: the batch's rows through Core Formation are ticked Rules and Look; each new part has a test and the AI uses and avoids it with no AI change; a control kit is measured in RA4's league; Jan has signed the batch; the three checks pass.
- **TP6 Beams and roamers.** The ledger's TP6 batch (21 rows, 7 through Core Formation). The parts: the beam (a line that lands at once, held and turning or pulsed), the channel that holds it, the roamer (a long body that swims through foes), and intercepting shots.
  - Talk through first: what breaks a channel (poise, moving, a dodge); how fast a held beam may turn against a peer's dodge; whether intercepting is its own part or a modifier.
  - Done when: the batch's rows through Core Formation are ticked Rules and Look; each new part has a test and the AI reads it; the beam's and the roamer's make-ups are measured; Jan has signed the batch; the three checks pass.
- **TP7 Summons.** The ledger's TP7 batch (13 rows, 7 through Core Formation): the ten floating orb arts, Corpse Fire Lanterns, White Bone Swords and Wailing Ghost Heads. The part: the summon (cast once, it stays and fights by itself while it lasts), firing with the bolts, darts and arcs the earlier batches built. The 15 flying-sword arts wait for RA7.
  - Talk through first: how long a summon lasts and what holding it costs (qi while it is up, Focus, a slot); whether a foe can strike it down; how many at once.
  - Done when: the batch's rows through Core Formation are ticked Rules and Look; the summon has a test and the AI reads it; Jan has signed the batch; the three checks pass.
- **TP8 The upper realms.** Every ledger row from Nascent Soul up that its batch left (about 75), a batch at a time in the same order, by the same recipe, and the 15 flying-sword arts once RA7 has picked what flying swords are. Mostly data and looks, since the parts exist; the red arts' counts (180 swords, 120 needles) are where the look's thinning and the rules' cost are tested. The passives (6 rows) get their place on the sheet with ST6 and R6, not here. Several sessions.
  - Talk through first: which realms the dev screen can show well (R2c's arena sizes by realm); whether a red art's count is kept or thinned for the ground.
  - Done when: every row of the ledger but the passives is ticked Rules, Look and Jan; `npm run sim -- realtime` runs a league at each realm; the three checks pass.
