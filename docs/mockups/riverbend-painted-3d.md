# River-Bend painted relief: final art experiment

Open `/docs/mockups/riverbend-painted-3d.html` through Vite. This is a separate study; previous procedural previews remain intact.

The terrain uses a generated painting projected onto an 82,497-vertex Three.js heightfield, with an orthographic camera and a restrained camera angle. The material is unlit: illumination and atmosphere are baked into the artwork. No procedural tree or city models are placed over the surface. This preserves tiny roof marks, coherent forest masses, and painted rock faces at regional scale.

Drag to pan, scroll to zoom, right-drag to tilt within a narrow range. Valley, city and ridge presets compare framing. Painted relief and Flat artwork use the same painting and camera, switching height displacement on and off. View settings include a 0–70% relief scale and an optional wireframe overlay. Default relief is 35%.

The image was generated with the built-in imagegen tool from the user's painted mountain reference and a deterministic overhead layout guide. Project assets are saved in `output/imagegen/riverbend-painted-surface/`: `terrain-paint.png`, `surface-layout-guide.png`, and the complete `prompt.txt`. `tools/riverbend-surface-guide.ts` regenerates the guide from the shared `riverbend-surface.ts` height function.

This is a 2.5D painted surface, not a set of independently textured mountains and buildings. It supports depth, pan, zoom, and modest tilt; broad camera rotations would expose the baked perspective and lighting. Generated paint follows the layout guide approximately, so exact ridge and river registration is not guaranteed. Local geography is illustrative and no game saves or production map coordinates are changed.

The experiment tests whether the painted look is worth keeping with limited relief. Scaling it into the full Border Wilds would require geographically registered painting tiles and heightfields; this preview does not establish that pipeline or seamless transitions.
