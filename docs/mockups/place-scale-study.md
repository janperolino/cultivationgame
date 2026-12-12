# Panorama place study

Serve this checkout with Vite. Open [Jade Gate](./place-scale-study.html?mode=pano&place=city&d=2). Only Panorama reads the extended roster. The other study tabs and the five map symbols are still the earlier comparison.

## Three routes to try

- In Jade Gate, choose Cloud Terrace under Deep and select **Explore here**. Scroll Repository appears. Hanlin Academy similarly leads to Hall of Records. The ghost market still appears by proximity.
- At [River-Bend](./place-scale-study.html?place=bend&d=19&focus=1), follow the local strip along Pill Street. Press Esc to return to the skyline. Compare the free market with a single buying office. Larger shop counts increase street length, stall frequency and pedestrian density.
- Start at [Spirit Road](./place-scale-study.html?place=tomb&d=0&focus=1). Explore each site, then choose the revealed destination. Break the formation using the recovered relic. Search the last chamber for the legacy. Honour does not bypass a seal.

## What comes from main

The atlas snapshot in [place-atlas.js](./place-atlas.js) was taken from main at 8bbd9dd7. The sources are content/atlas/entries.json and the output of doorsAt and shop in src/content/shops.ts. The mockup needs no connection to the main checkout at runtime.

River-Bend has 3 million mortals over 50 li. Its four district names come from src/content/map/placeMaps.ts. Its 6 economic entries together represent 165 sellers in 18 shop records, including grouped small shops. Heaven’s Eye has 5 million mortals over 60 li. The City of Returning Spring has 20 million over 250 li. Clear Heaven Sword Sect spans 20,000 li and has about 30,000 disciples on 72 peaks. The names of the individually generated peaks, additional scenery, trade streets and rewards are illustrative.

Starfall uses the 150-li ruin, Blackpine Forest, ruined halls, stairs, crater and remnant from docs/border-wilds-places.md. The study substitutes a seal for the thirty-year opening cycle. The other ruin sizes, tomb, secret realm and highland citadel are examples. The sample does not update the campaign, inventory, fog or economy.

## Adding a place

1. In [place-plans.js](./place-plans.js), add a profiles entry with a stable ID, base family, biome, name, hanzi and width in li. An atlas snapshot entry with the same ID supplies the last three fields when available. The base family selects the depth bands and rendering rules.
2. Include the ID in an atlasControls group in the HTML. For settlements and sects, plan extends the existing PD landmarks. A row’s f is its fraction along the panorama and band is its depth. Keep band indices within the family’s PN array. The city’s last playable band is 7. Background wards are scenery.
3. For an expedition, add matching sites and loot arrays with one reward per stop. Choose a small or grand base. The default rule reveals each stop from its predecessor and seals the last. For branches use reveal to reference the index of the prerequisite search. Use ward for a required relic’s index, need for standing, or hidden for proximity. Keep dependencies reachable and indices stable.
4. Reuse an existing drawing type or add a brush to drawPEl. Landscape, shoreline, terraceRise and paintSite in the HTML control geography. Add a biome there if its silhouette needs different terrain.

The seed determines generated streets, features and rewards around authored anchors. Travel and navigation use world coordinates. Session storage records searches and broken seals by place, seed and district index. Use Next seed for a fresh run, or return to the previous seed to resume. If indices change meaning, bump the storage version in logFor. Progress survives reloading the same tab when browser storage is available.

## What stands in front of a district

Each district keeps a sightline. Seen from where the camera stands to look at it, nothing in front may rise above the near curb of its street. So the only open ground is the street itself, paved and with people on it, and the houses nearer than that stay: their roofs line the bottom of the view on arrival. Nothing is cleared, faded or sunk during a flight. The rule is in clearings, openFrom and cleared in the HTML: STREET_DEPTH is how far the street reaches in front of a district, LOW is an ordinary roof's height, and taller things (pagodas, trees) give way from further back.

The open ground is drawn in depth order with the roof rows (innerRoofs), and a chosen district's street is clipped to it, so a roadbed is never painted over the roofs in front.


## Browser smoke test

Start Vite in this checkout and run `node docs/mockups/check-place-scale.cjs http://localhost:5180` with Playwright and Chrome installed. It uses a fresh headless context, checks the tomb route and seed isolation, opens the roster and checks the Cloud Terrace reveal.
