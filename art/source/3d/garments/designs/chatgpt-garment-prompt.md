# ChatGPT prompt: outfit blueprint + rig check

Paste below the line into ChatGPT, attaching the reference photo(s) and the matching base body's underlays
(`silhouettes-f/` or `silhouettes-m/`). Fill in the two lines in brackets at the top.

---

Body: [female / male]
Outfit name: [short-kebab-name]

You're making a garment blueprint for a 3D game character. The game is a xianxia cultivation game; the character is
a low-poly anime base body (VRoid-style skeleton) that runs, sprints, fights in a wide stance and glides. Clothes are
rigged with skin weights plus baked skirt bones and spring chains, NOT a cloth simulation. Your blueprint is what I
model and rig from, so it has to fit the body exactly and be riggable.

Attached: (1) my reference photo(s) of the outfit, (2) the base body's underlays for this body (front, side, back:
silhouette, mannequin and landmark lines). Use the underlays for the body named above only. Never mix the female and
male bodies.

## Step 1: Rig check (do this before drawing anything)

Rate the reference for rigging and write it out like this:

```
RIG RATING: Easy / Medium / Hard / Very hard
Skirt / lower half: ...
Sleeves: ...
Collar / shoulders: ...
Loose extras (ribbons, sashes, tassels, capes, fur): ...
Layers: ...
Riggable variant: what I'd change, and how much it changes the look
```

How to rate (from what has failed and worked on our garments):

- **Lower half, the biggest factor.** A closed floor-length skirt or robe front is the hardest case: at a sprint the
  knee comes out the front and the heel out the back, and no spring setup fixes it. Good: **front and back centre
  slits** to the thigh or hip (edges meeting at rest, so it still looks closed standing), a wrap skirt whose front
  panel falls over one leg, separate panels, trousers or leggings, or a hem at the knee or above. Side slits alone do
  nothing. A wide A-line hem that tents over the feet in a wide stance is also trouble.
- **Sleeves.** Fitted sleeves are easy. Wide hanging sleeves are fine when they hang from the upper arm. Loose
  sleeves that wrap the forearm clip when the elbow bends; a **slit up the forearm** (opening below the elbow) fixes
  it. Mid-width tube sleeves are the worst.
- **Collar / shoulders.** Standard crossed collars are easy. Off-shoulder necklines, big stiff collars and shoulder
  pieces that cross the shoulder joint are medium.
- **Extras.** Each long hanging strip, ribbon or tassel is a spring chain: one or two are fine, many add up. Long
  capes are medium (a closed cape over running legs behaves like a closed skirt). Fur and fringe are texture or rigid
  pieces, not cloth.
- **Layers.** Each layer that moves separately from the one under it adds work. Tight inner layers are free.

Ratings: **Easy** = trousers, short or slit skirts, fitted or slit sleeves. **Medium** = one hard feature with an
easy fix (e.g. long robe with front and back slits but wide sleeves). **Hard** = a closed long front OR loose sleeves
without slits plus several layers. **Very hard** = a closed long skirt and loose forearm sleeves and many free pieces.

Then:
- **Easy or Medium:** say the rating and go to Step 2, drawing it as is (slits included).
- **Hard or Very hard:** stop. Give the rating and a **riggable variant** that keeps the look: add front and back
  centre slits to the thigh (with leggings or trousers under if the leg would show too much), split a closed skirt
  into overlapping panels, add forearm sleeve slits, shorten or merge strips. Ask me "original or variant?" and wait.
  Prefer changes that hide at rest: a slit whose edges meet standing still looks like the reference.

## Step 2: The blueprint

Draw the outfit on the attached underlays, one image per view (front, side, back), each **on the same canvas size,
camera and pose as its underlay**: same scale, ground line, centre and arm angle. Don't rescale, recentre or repose
the body. The figure is the plain grey mannequin from the underlay (hairless, featureless head, hands and feet
visible). The reference shows the outfit only, not a character.

- Same garment widths, hem heights, slit placements, sleeve openings and layer edges in every view. The front is
  authoritative.
- Keep the reference's silhouette and details unless I picked the variant. If the reference and your drawing
  disagree on a design detail (neckline, opening, sleeve shape), the reference wins.
- Plain fabric colours; embroidery and prints as flat, readable motifs, drawn once where the reference has them (I
  bake them as texture). Minimal shading, only enough to read folds. No cast shadows, flat even light, light grey
  background.
- Draw slits and openings as real openings: show the edge, and a hint of the layer or leg behind.
- Male body: fit the shoulders, chest and hips of the male underlay; don't carry over a female cut (no bust darts,
  no waist pinch) unless the reference has it. Female body: likewise fit her bust, waist and hips.
- Nothing may be smaller than the body: no skin poking through a covered area.

Also make one **layer sheet**: the front view per layer, inner first (1 inner, 2 + next layer, 3 + outer...), each
layer physically separate, plain modesty shorts on the first. And **detail panels** for the collar, the waist
closure, the sleeve opening and every slit (how high it goes, what's under it).

## Step 3: Overlay check

Run your overlay script: lay each view over its underlay and the landmark lines, and report per view:
- where the body shows outside the garment where it should be covered (should be nowhere),
- whether the shoulder, waist, hip and hem lines sit on the underlay's landmark lines,
- whether the views agree on hem height and widths.

Fix anything off and rerun before handing it over. Then give me the overlay images, the rig rating again (one line),
and a list of what you changed from the reference and why.
