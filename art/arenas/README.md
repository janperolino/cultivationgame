# Arenas, concept art to paint

References for building the real-time fight's arenas in 3D (docs/mockups/r5-10-14-arenas.md): each terrain and built
place of the Border Wilds as a cultivator sees it from a height, then each of its variants as the fight's camera sees
it, nearly top-down. They set the layout, the landforms and the scale the terrain generation builds toward; the game
doesn't ship them.

Each folder in `To paint/` holds a `brief.md` with the ChatGPT prompts, written by `py -3 tools/arena-briefs.py .`
(edit the entries there and run it again). Run one chat per folder, the establishing view first; save the results in
the folder under the names the brief gives, and move it to `Done/` once all are in.

In this order: the Canyon first (the arena the game builds now), then Karst hills, Sinkholes, Needle peaks and the
Stone forest (the Border Wilds' own country), then the rest of the terrains, then the built places.
