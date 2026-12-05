# Four-facing painted rig study

The active version is now rebuilt from the approved complete standing painting. See
[`AUTHORED.md`](../src/ui/realtime/four-rig/AUTHORED.md) for its source images, generation prompts,
layering and independent robe simulation. The older parts-atlas experiment described below is retained
for reference and is no longer rendered by the study.

Open `?rt&four-rig`, or Real-time fight → Tests → Four-facing rig study.

This is an interactive visual prototype, separate from the current combat renderer and rules.
Four separately painted sets of parts supply front, back, left and right views. Images are never
mirrored. The sword stays attached to the anatomical right-hand joint; draw order changes by view.

The study opens with a sixteen-second choreography. Take control switches to WASD/arrows movement,
movement-based facing, Shift walking, Space dashing and click/J sword attacks aimed at the pointer.
Pointer movement alone never turns an idle or walking figure. Hold click/J to chain three
cuts. View buttons select a facing. Show bones exposes the articulated limbs; slow motion and scale
help inspect the movement. Recenter returns to the middle.

`sideRig.ts` supplies four-view poses, two-bone IK, combo input buffering and fixed-step movement.
`fourRigPaint.ts` skins the painted torso, articulated sleeves and a subdivided skirt onto the bones.
The skirt hem, hair and sash have secondary motion. Boots, hands and sword are drawn placeholders.
One image supplies sixteen parts, not sixteen baked animation frames. The sleeve currently reuses
one painted sleeve within each view for both arms; truly asymmetric sleeves would need another part.
Attack silhouettes, sleeve bends, directional foreshortening and the ground are first-pass study work.
The study has no enemies or collision/hit detection; its impact pause marks the attack's contact time.

## Generated artwork

Built-in imagegen produced `src/ui/realtime/four-rig/parts.png` (1261 × 1247, alpha).
`parts.json` records the alpha bounds of each cell. The atlas retains its generated resolution;
it was not upscaled. Re-index another atlas with:

```powershell
node tools/four-rig-atlas.cjs 'C:\path\to\generated.png'
```

Generation prompt:

> Use case: stylized-concept. Production sprite PARTS ATLAS for a 2D skeletal Chinese xianxia game character, NOT a sprite animation sheet and NOT whole figures. EXACT square 4 by 4 grid of sixteen cells on transparent background. All cells equal size, leave 15% transparent margin inside EACH cell, no part crosses into another cell. NO grid lines, NO labels, NO text. Each row depicts the SAME handsome adult male swordsman in faded ink-indigo hanfu, ivory crossed collar, restrained aged gold trim, black hair tied half-up, painterly fantasy rendering with soft sculpted folds, dimensional cloth shadows and selective fine ink edges. Elegant mature proportions, not chibi. The game's environment is a rich painted Chinese landscape; parts need beautiful painterly volume, NOT plastic 3D, NOT flat icon graphics. Uniform soft light from above. Rows are four separately drawn views: row 1 faces SOUTH toward the viewer; row 2 faces NORTH away from viewer, back of head and back of robe; row 3 faces WEST left profile; row 4 faces EAST right profile. Never mirror the entire character's accessories: keep a small gold knot on his anatomical LEFT side of waist. COLUMNS: column 1 ONLY detached HEAD with hair/topknot, cropped at neck, no shoulders, upright; column 2 ONLY sleeveless TORSO garment from neck to belt, no head, no arms, no skirt, upright narrow tapered shape; column 3 ONLY one detached LONG SLEEVE AND ARM garment from shoulder at top to cuff at bottom, hanging down, broad elegant bell cuff, no skin or hand, upright; column 4 ONLY detached ROBE SKIRT waist at top to hem at bottom, hanging vertically in an A shape, split overlapping indigo and ivory panels, broad painted folds, slim gold hem. Each part individually isolated, occupies most of its own cell without touching edges. All rows same scale and same costume, design clear enough to read at small gameplay size. Every cell contains just its named part. Transparent background throughout. No bodies connecting the parts, no weapons, no scenery, no shadows outside parts, no frames, no watermark.

The generated costume and accessory placement are provisional; costume continuity should be refined
after the movement direction is approved.

## Verification

The initial implementation passed 117 test files / 1,705 tests, ESLint and the production build.
Motion tests cover all four views, view locking during strikes, queued combos through impact pauses,
diagonal dash speed and finite IK joints. Browser preview inspected the painted front, side and back
views and the bone overlay, movement, dash and sword poses, plus view/control buttons.
