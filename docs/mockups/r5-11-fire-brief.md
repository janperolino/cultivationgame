# R5.11: a brief for the painted fire

Written 2026-12-09 at R5.11, after the procedural fire missed the style (Jan: "that fire doesnt match our style", of hard colour bands and spikes). Three more procedural shapes (soft spikes, round fireballs, three-pronged crowns) didn't land either, so the fire takes painted images, which the fight then moves. This is how painterly games do it: hand-painted flame textures distorted by a flow of noise (a flow-map dissolve), or painted frames played in turn. Image generation is weak at consistent animation frames and good at single painted images, so this brief asks for a few single flames, and the shader animates them (sway, flicker, a slow upward distortion), on the cards `src/ui/realtime/world3d/flames.ts` already draws.

## What to make

**One sheet, 2 × 2, four flames**, each a different small grass-and-brush fire seen from the side, the base on the bottom edge of its square.

- **Style.** The painted canyon's (`art/terrain/To paint/canyon-190m/outputs/canyon-190m.png`): soft digital painting, visible but gentle brushwork, warm golden light. No outlines, no cel bands, no hard vector shapes, no photo realism.
- **Shape.** A rounded bed of fire at the base, rising into two to four soft tongues of different heights that lean a little with a breeze. The tongues end in soft wisps, not sharp points. Each of the four differs in width and height: one low and wide, one tall, two in between.
- **Colour.** A deep red rim, orange body, yellow inside, a pale warm core near the base. A soft glow fades out round the flame, painted in.
- **Background.** Pure black (it is read as glow: black is transparent) or a transparent PNG. Nothing else in the picture: no ground, no logs, no smoke, no sparks.
- **Size.** 2048 × 2048 for the sheet (each flame 1024 × 1024), the flame filling about 80% of its square's height and centred left to right.

**Optional, a second 2 × 2 sheet of smoke wisps**: four soft grey-brown wisps in the same painted style on black, for the smoke above the fire.

## A prompt to start from

> Hand-painted fantasy game VFX sprite sheet, 2 by 2 grid of four separate small fires seen from the side on a pure black background. Soft digital painting with gentle visible brushwork, warm golden palette, like a painterly xianxia game. Each fire has a rounded glowing bed at the bottom rising into two to four soft flame tongues of different heights that end in soft wisps, deep red edges, orange body, yellow inside, pale warm core, a soft painted glow around it. No outlines, no cel shading, no ground, no logs, no smoke, no sparks, no text. Each fire different: one low and wide, one tall and narrow, two medium.

## Where it goes

Save the sheet as `public/fx/fire-sheet.png` (and `public/fx/smoke-sheet.png` if made). The fight picks one of the four per card by its seed, and the shader keeps the card's sway, flicker and glow. The ground's marks, the embers and the warm light on the ground stay as they are.
