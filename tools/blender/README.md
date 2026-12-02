# The figure in 3D (R4.1)

`npm run figure` renders an outfit's actions straight down in Blender and writes the strips the fight plays:
`public/figure/<outfit>/<action>.webp` (square frames side by side) and `public/figure/<outfit>.json` (frames, rate,
looping, the frame's size in px and metres). `npm run figure -- scholar punch` renders one action.

- `figure.py`: the Blender script (run headless, `blender -b --factory-startup -P figure.py -- <outfit.json> <action> <out>`).
  It loads the body and its clips, builds the clothes from the outfit's numbers, runs the cloth simulation through the
  action and renders the frames kept. `FIGURE_DEBUG=top` or `side` renders one bigger frame on a dark ground, to
  work on the clothes: `... figure.py -- tools/blender/scholar.json run <dir> 74`.
- `<outfit>.json`: an outfit's clothes as numbers (colours, the robe's bell, the sleeves, the topknot and crown).
- `../figure.ts`: runs Blender per action and lays the frames into strips with sharp.

Blender: 5.3 or later, found under `C:\Program Files\Blender Foundation`, or set `BLENDER`.

## Sources (not committed; `art/source/3d/`, ignored)

Both are Quaternius's, CC0 (no credit owed), the free "Standard" tier from itch.io, unzipped as they come:

- `art/source/3d/ual/`: [Universal Animation Library](https://quaternius.itch.io/universal-animation-library), 15 MB.
  45 clips on a 65-bone humanoid: idle, walk, jog, sprint, jab, cross, a sword attack, a spell, hits, a death, a roll.
- `art/source/3d/ubc/`: [Universal Base Characters](https://quaternius.itch.io/universal-base-characters), 122 MB.
  Two bodies on the same skeleton and five hairstyles.
