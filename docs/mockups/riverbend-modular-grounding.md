# River-Bend modular grounding trial

User requested a single River-Bend trial that sits in the terrain while remaining modular. This iteration reuses `03-broad-shape-river-city.png`; no new generated image or baked terrain patch.

`map-symbol-ground.ts` samples the current screen's terrain/fog behind the city, adds restrained local colour to its architecture, draws a soft contact shadow, and restores that terrain over an irregular lower edge. These are disposable compositing layers, rebuilt with zoom/pan. They do not alter the base paintings, city raster or atlas coordinates. No actual terrain depth map is available: foreground overlap is an illustrative mask, not geometric terrain occlusion. City placement and silhouette may still need artistic revision.

Only River-Bend uses this trial. `Ground River-Bend in terrain` toggles it independently of the city layer and far-view wash. Switching off `Painted landmark symbols` removes the architecture and contact treatment together, revealing clean terrain.

Standalone Vite build passed. Browser checked grounding on/off, complete city removal, overview and return to the 7.2× city view. Frozen approved-terrain bundle unchanged. Artistic approval pending.
