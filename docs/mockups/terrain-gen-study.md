# How shipped games lay out terrain, and the canyon rebuilt on it (2026-12-09)

Jan finds the canyon repetitive, and every layout reads as a bowl or a ring: the hybrid ground (R5.10.13) lays its
models in radial bands round the map's middle, and the arena is a circle. Since 2026-12-09 the camera is fixed
facing north at 45° (tiltable by middle-drag), so tall rock on the near side hides the fighters (the `raked` trial).
This is the study the rebuild started from, its recommendation, and what was built (`&variant=gorge`).

The notes behind it, with every source's URL and what was read in the source against what came from a summary,
are in `terrain-gen-study/sources-a.md` (the dungeon and roguelike games) and `sources-b.md` (terrain and
placement); the rules here are the ones we can use.

## What the games do

**Diablo (II to V).** Blizzard never generates the big shape of an outdoor zone. Diablo III's zones are hand-made
with holes cut in them that random "adventure" pieces fill; Diablo II's wilderness is a fixed-size frame filled with
tiles; Diablo IV's dungeons are tile-sets with themed dressing layers switched on or off, and its outdoors are
hand-built from biomes with landmarks picked for contrast. Diablo V keeps recognisable anchors (a ruined church)
while the terrain changes round them. Its fixed camera is a design rule: foreground pieces go only where they never
block play, and detail is added or taken away per spot for readability. Fading a rock that hides the player is the
backup, not the plan. Diablo II marked its occluding walls as data that pop away when you step behind them.

**Path of Exile.** Outdoor areas are a graph of nodes, joined by edges of a type (an outer wall, a cliff), with tiles
laid along each edge. The walkable area's boundary is a generated line, not a ring of props. When optional nodes
failed to appear, a wall snapped inward and ate the map: GGG's fix was to make those anchor nodes always present.

**Hades.** Every chamber is hand-made; each biome has its own rules (Tartarus walled, Asphodel islands in magma), and
chambers are mirrored to face the way you came, which doubles them for free. Its designer found making rooms modular
cost more than making more rooms. Collision comes in two classes: full cover, and cover you can't walk through but
can shoot over.

**Spelunky.** A 4×4 grid of rooms; the path from entrance to exit is laid first, so it is never left to chance. Then
three nested layers of variation: 8 to 16 hand-made templates per room type, mirrored at random; fixed slots in each
for small obstacle blocks from their own pools; and single cells with their own odds. The room keeps its character
while its detail rolls freely.

**Dead Cells.** The world's frame is fixed. Each biome has a hand-written concept graph: entrance and exit first,
then the special rooms, then combat and exploration tiles to fill. The graph sets how long and how mazy a level is,
so biomes differ in structure, not just in look. Monsters scale with the length of combat space, and some need a big
open area.

**Horizon Zero Dawn** (GDC 2017, procedural placement). Each asset or group has its own density map, made by curves
and maths over world maps; exclusion is multiplication by an inverted mask (trees × (1 − rocks) × (1 − roads)), and
what is placed becomes a mask for what comes after ("next to a rock" is a zone). Points come from a dither pattern
scaled to each asset's footprint. Rows showed at high density; a seeded offset fixed it. A local edit must never
reshuffle the rest of the world.

**Minecraft 1.18.** Raw noise never sets height. Three very slow fields (continentalness, erosion, peaks and valleys)
go through hand-drawn curves that set height, ruggedness and where plateaus flatten; terraces and cliffs come out of
the curves by design. Kniberg's point: the work is in tuning the curves, not the noise.

**Townscaper, Bad North, wave function collapse.** Data lives on grid corners and a piece is picked from its corners'
values, so outer corners, inner corners, straights and ends close any outline from a handful of pieces; Bad North
bans identical or mirrored neighbours and uses two-cell pieces to break the grid. Stålberg's rule: big shapes
predictable, small details varied. WFC is local: on its own it has no large structure, so a coarse field or a fixed
outline has to drive it, and large maps look samey unless regions get their own settings (Caves of Qud).

**Composition** (Frozenbyte's level-art guide, Unreal's PCG samples). Large, medium and small, and within each tier
large, medium and small again; scatter of similar sizes at even spacing reads as repetitive however random it is.
Empty areas matter as much as detailed ones. Vary the rhythm and don't let a pattern run too long. Avoid long
straight walls and right-angled rock. Hero rocks go down as built clusters on flat enough ground, then medium, then
small, each pass pruned against the ones before.

## The rules, gathered

1. **The big shape first, and authored.** A few layouts per terrain, picked by the seed, mirrored and jittered
   (Spelunky, Hades, Diablo III, Dead Cells). Never bands round the middle.
2. **Play space first.** The floor that joins the fighters is laid before any rock and is never left to chance
   (Spelunky's path, PoE's anchor nodes, Dead Cells' combat tiles).
3. **Height from curves over the shape**, not from noise (Minecraft): steps by distance from the floor, so they
   follow its line.
4. **Rhythm along a wall**: runs, buttresses, ramps, of varied lengths (Frozenbyte).
5. **The camera decides where height may go** (Diablo IV): tall at the back and the sides, low where the camera looks
   over the play space. Fading is the backup.
6. **Three tiers by context**: one or two landmarks in chosen places, medium groups by them and on ledges, small
   at the feet of walls; each tier a density over the layout times exclusion by what came before (Horizon).
7. **Pieces never twice side by side**, mirrored and stretched within limits; corners from the line bending, not
   from one baked corner piece (Bad North, Townscaper).

## Recommendation: plan, carve, dress

Rebuild the canyon as three passes over data, beside the old variants:

- **Plan.** A layout (a gorge that bends, forks, pinches or opens into a bay) is a few floor nodes and the channels
  joining them, in shares of the arena's radius, with slots for its landmarks. The seed picks one, mirrors it east
  to west and jitters it; the fighters' starts are always joined to it. The floor runs off the map's edge, so the
  gorge goes on past the arena and no layout is a bowl.
- **Carve.** The ground climbs in steps by distance from the floor (a curve, as Minecraft's), the line wobbled by a
  slow warp. Along each wall, sections a few dozen metres long take a character: a straight bedded run, a buttress
  pushed out into the floor, a ramp of fallen rock (a way up). The view rule caps height wherever the camera looks
  over the floor: a point may stand (5 m + its distance south of the floor) ÷ tan(tilt) over the floor, so the side
  toward the camera climbs back in low steps like theatre seating, and the north and the sides climb in full. The
  raked trial's check stays after it as the guard.
- **Dress.** Layers are placed by where they are, not by rings: their distance from the floor's edge (on the floor,
  at a wall's foot, on the ledges, behind), the wall's section, and what was placed before them. Landmarks stand in
  the layout's slots on the far side and the flanks. The floor's middle stays open.

**Why this and not the others.** Our pieces are free-standing models on smooth ground, not grid tiles, so WFC and
Townscaper's corner modules would need a modelled tile kit first; their lesson that we can use now is the corner rule
(corners from the line, the L split into straight blocks) and the neighbour ban. Hand-made arenas alone (Hades)
would need the editor first (R5.10.11) and many arenas per terrain. The graph-and-curve plan gets the authored big
shape from a few lines of data per layout, and every later terrain kit (karst, sinkholes, the stone forest) can use
the same three passes with its own layouts and curves.

**The turning camera.** The view rule is a rule for one view direction. If the camera turns (the `&turn` trial), no
fixed ground keeps every side low, and a turning camera needs the runtime backup: rock between the camera and a
fighter fades or is cut away, as Diablo IV and Diablo II do. The layout, the curve and the dressing stand either way;
only the view rule would be switched off.

## What was built

Jan's calls at the talk: plan, carve, dress; all four layouts; and the near side the same as the north for now
(Jan: "Same as north for now cuz im testing out camera fixes"), so the view rule is not built.

The canyon's `gorge` variant, by id only: `?rt&f3d&ground=canyon&foes=2&seed=1&variant=gorge`. The seed picks the
layout; `npx tsx sim/variant-map.ts canyon 1 out.png gorge@1 gorge@2 gorge@3` draws them from above, each panel
named by its layout (seeds 3 fork, 4 bay, 9 narrows, 14 bend).

![The gorge's layouts from above, against the old terraces (bottom right); the ring is the arena's edge](terrain-gen-study/gorge-layouts.png)

- **Plan** (`RtPlan.layouts`, `core/realtime/plan.ts`): four layouts of floor nodes and channels, picked, mirrored
  and jittered by the seed. The starts are always joined to the floor with a 24 m clearing, and the warp and the
  buttresses fade out near them. Off-map nodes run the gorge out both ways.
- **Carve**: four steps by distance from the floor's edge (16 to 26 m apart, 10 to 18 m high, swelling ±30% along
  the wall). Walls are cut into sections about 38 m across: bedded runs, buttresses pushed 7 m out, recesses
  pulled 6 m back, and ramps whose steps ease over 30 m with their rows left open.
- **Dress**: the rows are walked along each step's line, with no piece twice beside itself. The layers take
  `near` (metres from the floor's edge), `sections` and `marks` in place of rings. Landmarks stand in the layout's
  slots; pillars go up the terraces; buttes are set into the walls; stacks, fallen pillars and boulder fields line
  the walls' feet; talus lies on the ramps; and only stones go out into the floor's middle.

The rows use the L terrace split at its bend (a6e8e9d, the hub): `T_terrace_short` and `T_terrace_long`, through the
terraces' `rows`, `styles` and `cover`, so the walls run as straight bedded bands along each step's line and turn
with the line, not at a baked corner (about 700 models a layout, up from 600).

Left for Jan's walk: whether the layouts read from the fight camera, and the near side (the view rule is ready to
write as one field).
