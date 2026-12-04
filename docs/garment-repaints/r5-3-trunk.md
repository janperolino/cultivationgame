# The trunk, and the skirt's inside (R5.3)

Written 2026-12-04 with R5.3 (plan.md Log). Not started: Jan starts each job, as with R4.3's repaints. Nothing waits on it; the rig draws both in code from the outfit's dyes until a painting lands.

## Why

The figures now lean with the view (20°). The lean bares two stretches of cloth no garment sheet ever showed, because every sheet was painted for a figure seen from straight above:

1. **The trunk**: the body between the waist and the shoulders, about 0.45 m tall, seen from the front, the back and the sides as the figure turns. Today it is a plain column in the robe's colour (the coat's where there is one), with the sash round its foot. On the scholar and the official it reads as a blank band between a painted chest and a painted skirt.
2. **The skirt's inside**: on the side away from the eye the skirt shows its lining above the far hem. Today that is the inner robe's dark tone.

## What to paint, one outfit a job

A new piece on the sheet, **TRUNK**, wrapped all the way round like `inner` and `belt`: the back in the middle, the front at both ends (left edge meets right edge), shoulders at the top, waist at the bottom. About 4 : 1, wide and short.

- The crossed collar's two bands meeting down the front, in the outfit's collar colours.
- The sash or belt along the bottom edge, where the outfit has one; armour's lames on the general; bare skin and the kasaya's strap on the monk and the body cultivator.
- The same cloth, weave and light as the outfit's `torso` and panels, so the chest, the trunk and the skirt read as one garment. Few, large motifs (R4.3's rule), or none: this is a narrow band and plain cloth is right for most outfits.
- No shading from a fixed sun: the rig lights it as a column.

No painting is asked for the skirt's inside: a flat lining tone per outfit (a `lining` dye in `garments/dyes.json`) is enough, and is a code change.

## Where it goes

The sheet (`src/ui/realtime/garments/sheet.json`, version 2) has no free rectangle. The slot is settled when the first job starts; the least disruptive is version 3 with `trousers` narrowed from 512 to 384 px and `boot` moved left, freeing 128 × 384, or the trunk painted as its own small file beside the sheet, as the hair is (`hair/<style>.png`). The rig's side is one `band` call in `rigFinish.ts` (the trunk, under "R5.3, the trunk") switching from the cloth to the piece.

## Order

The scholar first (his sheet is the finish the others match), then the official, the daoist and the general, whose trunks carry the most. The swordsman, the archer and the assassin last: a hat or a hood covers most of theirs.
