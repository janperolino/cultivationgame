# Border Wilds 3D overview

Open `/docs/mockups/border-wilds-3d.html` through Vite. Use Border Wilds, The March, Stone Eyes, and Coast & strait to compare regional scales. The River-Bend label and header link open the local metropolis study.

The generated atlas region supplies the coastline, land polygons, regional boundary, settlement coordinates and territorial outlines. Written town positions and road connections come from `src/content/map/border-wilds.ts`. Atlas y increases downward, matching the existing map convention. The overview uses one consistent affine transform from atlas coordinates; city symbols are exaggerated for readability.

The atlas describes sixty thousand li of karst hill country, three settled territories amid the wilderness, the coastal Wall of Piled Bones and the Jade Strait crossings. It counts 110 million mortals across the Border Wilds; the March has 44 million, and River-Bend itself has three million. The view therefore keeps settlements small relative to the landscape and concentrates fields in the settled territories.

Elevation, ridge placement, canopy distribution, field patterns, and the wall's course are interpretive art. The wall's atlas record is a point, so its drawn course must not be treated as canonical geometry. The camera shows surrounding land dimmed beyond the region boundary. No precise river network or new island positions are invented. The regional view and local River-Bend valley are separate scales and do not yet blend seamlessly.

Rendering reuses `painted-relief.ts`: asymmetric ridges, erosion gullies, stepped ledges and world-space mineral/pigment shading. Land and habitat masks are rasterized once, elevations are cached on a height grid, and forest crowns and settlement roofs are instanced. Labels avoid one another at overview scale. No game saves or production map behavior are changed.
