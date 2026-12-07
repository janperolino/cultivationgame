# Slope references for Tripo's canvas

2026-12-06. Jan: slopes are in. The painted arena's slopes are its front row: a rolling grassy upland with worn rock
shelves breaking through, ending in a low crumbling stepped bank where it drops to the canyon floor. These are cuts
from the painting (`art/terrain/To paint/canyon-190m/outputs/fitted/`) to give Tripo's canvas as reference images,
and prompts to iterate on there (images cost no credits; only models do).

Whether the ground itself slopes (a height field) or slopes are pieces set on the grid is the terrain session's call
(`canyon-terrain-generation`). Either way the bank edges, rock shelves and knolls (prompts 3 to 5) are models. The ramps
(1 and 2) are only needed if slopes are pieces.

## The references

| File | What it shows |
| --- | --- |
| `slope-refs/ref-1-rise-and-shelf.jpg` | The upland rising to a ridge, a rock shelf on its crest |
| `slope-refs/ref-2-ridge-and-bank.jpg` | The upland's edge: a low stepped bank with a worn lip, the floor's flagstones below |
| `slope-refs/ref-3-notch-bank.jpg` | The bank turning a V-shaped notch, rubble down its steps |
| `slope-refs/ref-4-upland-rolling.jpg` | Open rolling upland: dry grass, flat stone slabs, scattered stones |
| `slope-refs/ref-5-rock-shelves-in-grass.jpg` | Low flat rock shelves breaking through the grass |

## The style line (end every prompt with it)

> Hand-painted fantasy game art like the reference image, warm golden-hour light from the left, ochre and tan earth,
> dry golden grass tufts, weathered flat-topped sandstone with thin horizontal strata, soft painterly texture, not
> photoreal, not low-poly. Three-quarter view from about 25 degrees above. Plain flat light-grey background, no ground
> plane, no cast shadows on the background, every object whole and separate with clear gaps, nothing cropped.

## The prompts

**1. Grassy ramps (only if slopes are pieces).** A sheet of three earth ramps for a game kit, each a wedge of ground
rising evenly from flat at the front to one level higher at the back, about twice as long as it is high, the top
covered in dry grass and worn flat stone slabs, the two sides cut straight and plain so ramps can sit side by side,
the high back edge flat. Small variations: one with a rock shelf poking through, one with a few stones. *(Style line.)*

**2. Ramp corners (only if slopes are pieces).** A sheet of two pieces: a grassy slope wrapping round an outside corner
like a quarter of a low round hill, and a grassy slope filling an inside corner like a quarter of a shallow bowl, both
rising one level, the same grass and slabs as the ramps, flat top edges. *(Style line.)*

**3. Upland bank edges.** A sheet of four short sections of low crumbling earth bank, where grassy upland drops a
couple of metres to rocky ground: each a straight strip with a worn stepped edge of layered sandstone, grass right up
to the lip on top, small rubble on the steps; one turning an outside corner, one an inside corner, two straight. Flat
top and flat bottom. *(Style line, and give it `ref-2` and `ref-3`.)*

**4. Rock shelves.** A sheet of six low flat outcrops of weathered sandstone that break through grassland: wide and
thin, knee to waist high, flat cracked tops with grass growing in the cracks, rounded worn edges, thin strata on the
sides, all different shapes from long and narrow to roundish. *(Style line, and give it `ref-5`.)*

**5. Grassy knolls.** A sheet of four gentle grassy mounds of different sizes, smooth rolling shapes covered in dry
golden grass, a few flat stones and a small rock shelf on one or two, low and wide, no steep sides. *(Style line, and
give it `ref-1` and `ref-4`.)*

**A style picture (no model).** Rolling grassy upland at the edge of a sandstone canyon, seen from high above at 40
degrees, gentle rises and hollows, worn rock shelves breaking through, a low crumbling stepped bank where the upland
drops to a dark flagstone canyon floor with thin mist. *(Style line without the last sentence.)* This one is for the
look and for Codex's ground textures, not for Tripo's 3D.

## Before making a model from a sheet

- No two objects touch, so Blender splits them for free.
- Check the result from the game's camera: a picture can look right and the model still lose its shape (the long wall
  did, `model-sheets.md`).
- Then send the GLB: `tools/look-study/fit-tripo.py` remeshes, cuts down, sizes and footprints it.
