# Paint: the canyon's textures, in the new style

For Jan, generating in ChatGPT (or whoever paints this). R5.10.7 (`plan.md`). Written 2026-12-09.

The canyon is R5.10.13's hybrid ground now: a rolling floor, rock models standing on it (Tripo pieces, Blender
pillars), and low trees. Today it is plain clay. These textures paint it. The game lays them over the 3D shapes
itself, by world position from three sides (triplanar), so **every texture is a flat, seamless tile** and none is
painted for one model.

## The style (settled 2026-12-09)

"Painterly stylized naturalism": real geology and plants simplified into strong shapes, with painted surface
variation that gives them age. The concepts in `concepts/` share it:

- `concept-gold.webp`: **the target**. Its rock, its ground and its trees.
- `concept-dusk.webp`: the same style in other light and weather. Ignore its snow.
- `concept-soft-pink.webp`: the soft style we did not pick. Attach it only if a prompt needs "not this".

What makes it that style, and what each texture must carry:

- **Broad painted strokes that follow the form.** Down a rock face, along a ledge, across the ground. Never fine
  speckle, grain or noise (Jan: "too much noise is the biggest part" of what was wrong).
- **Matte, weathered materials.** No shine, no wet look.
- **Related, restrained colour within each material**, varying gently across it.
- **Detail where things meet**: crevices, cliff feet, ledges and roots get cracks, chips and grass. The open
  ground where fighters stand stays quiet.

The light, the shadows, the fog and the dark corners are **not** in the textures: the game does them (the hour's
light, the "dramatic" style).

The style block, pasted into every prompt word for word:

> STYLE: SEVERED HEAVEN, PAINTERLY STYLIZED NATURALISM. Hand-painted Chinese fantasy game art in the style of the
> attached target concept: real rock, earth and plants simplified into strong readable shapes, with broad painted
> strokes that follow the form and gentle painted variation that gives them age. Matte, weathered materials. Related,
> restrained colour within each material: weathered ochre, rust and pale sand sandstone with a few cool grey shale
> bands, umber earth, dry gold grass, muted olive and moss green. Detail gathers in cracks, edges and crevices; open
> surfaces stay calm. Never fine speckle, grain or noise, never photographic, never cartoony or flat-shaded, never
> saturated or neon. No people, animals, buildings, paths, text, borders or frames. Nothing European or medieval.

And for every texture here (they are lit by the game):

> MATERIAL: an albedo texture for a 3D game. Flat, even, shadowless light: no sun, no cast shadows, no broad shading
> from any side, only the material's own colour and its small-scale form (cracks darker inside, worn edges a touch
> lighter). Seen straight on, orthographic, no perspective. Seamless: it tiles left to right and top to bottom with
> no seam and no landmark that shows a repeat. The whole canvas is the surface, edge to edge, no margins.

Attach `concepts/concept-gold.webp` to every prompt as the style target, and say in the prompt that it is for the
style and palette only, not its layout or light.

## The textures, most wanted first

### 1. Rock face: `rock-face.png` (2048 × 2048)

The side of a sandstone cliff, straight on, one tile covering **12 m by 12 m**. Laid on every steep surface of every
rock model.

> A weathered sandstone cliff face seen straight on, 12 metres square. Big sculpted planes broken by a few vertical
> fractures every 2 to 4 metres and chipped corners, with uneven horizontal layers 0.5 to 2 metres thick: ochre, rust
> and pale sand, and one or two cool grey shale bands. A few long dark water stains running down from ledges, soft and
> sparse. Broad vertical brush strokes that follow the rock. Calm in the middle of each plane, detail at its fractures
> and ledges.

### 2. Rock top: `rock-top.png` (1024 × 1024)

The flat tops of the rock models and the terraces, straight down, **8 m across**.

> The flat weathered top of a sandstone block seen straight down, 8 metres square. Worn pale ochre rock with a few
> broad cracks, dust gathered in them, and a few small tufts of dry gold grass at the cracks. Broad soft painted
> variation, quieter than a cliff face.

### 3. Floor: `floor.png` (1024 × 1024)

The open canyon floor where the fight happens, straight down, **16 m across**. **The quietest texture**: figures and
spell effects must read clearly on it.

> Packed dusty canyon earth seen straight down, 16 metres square. Umber and ochre dust in broad, soft, low-contrast
> painted patches, a very few small pebbles, a few faint shallow cracks. Calm and even, no focal point, no grass.

### 4. Edge ground: `floor-edge.png` (1024 × 1024)

The floor where it meets rock: at a cliff's foot, round boulders and roots. The game blends it over `floor.png` near
every edge, so it must share that palette.

> Canyon earth at the foot of a sandstone cliff seen straight down, 8 metres square. Scattered angular sandstone chips
> and small broken rocks, cracks, and tufts of dry gold grass, denser than open ground, in the same umber and ochre
> palette as the open floor.

### 5. Tree leaves: `leaves.png` (1024 × 1024) and bark: `bark.png` (512 × 1024)

The low trees' crowns and trunks, like the concept's gnarled pines.

> `leaves.png`: foliage seen straight on, a seamless tile. The leaves grouped into clear rounded clumps, each clump a
> few broad strokes of muted olive and sage green, lighter on top, darker in the gaps. Not individual leaves, not noise.
>
> `bark.png`: weathered dark brown bark seen straight on, a seamless tile 1 metre wide by 2 metres tall. Long
> twisting vertical furrows in broad strokes, grey-brown ridges, darker grooves.

## Where they go

Save them in `outputs/` here under the names given. The game does not read them yet: the clay shader needs a texture
slot laid by world position (triplanar), blended by slope (face, top) and by nearness to an edge (floor, edge
ground). Tell the session that picks them up to wire it. Until then, the fight shows the stand-in sandstone colours.

## Checks before handing back

- Each texture laid 2 × 2 shows no seam and no repeated landmark.
- No light or shadow painted in: each should look the same turned any way up.
- `floor.png` is clearly the calmest of all; a dark figure 1 m tall reads on it at a glance.
- `floor-edge.png` blends into `floor.png` without a visible change of colour.
- Set side by side, all of them could belong to `concept-gold.webp`.
- Write `done.md` here saying what was made and anything that came out off-brief.
