# The immortal maiden's garment sheet: repaint (R4.3)

> In the game's repo this request is `docs/garment-repaints/maiden.md`; its files are `src/ui/realtime/garments/template.png` (the template), `sheet.json` beside it, `maiden.png` (the sheet worn now, the request's `references/current-sheet.png`) and `scholar.png` (`references/scholar-sheet.png`). The painted sheet goes back to `src/ui/realtime/garments/maiden.png`.

Repaint the texture sheet for an immortal maiden's gown of sheer silk: pale blush organza in layers over a lilac inner robe, a sheer pale blue shawl, on `template.png` (in this folder). Save it as `outputs/maiden.png`, then write `done.md`.

## What's in this folder

- `template.png`: the layout, 2048×2048. Every labelled rectangle is one piece of cloth laid flat. `sheet.json` gives the same rectangles in pixels.
- `references/current-sheet.png`: the maiden's sheet as it is worn now. Keep its pinks and lilac; what changes is below.
- `references/concept-01.png`: Jan's concept for how the cloth should feel, seen from above: sheer, pale, layered, almost plain. The cloth to match, not the colours or the hair.
- `references/scholar-sheet.png`: the scholar's finished sheet on the same layout. **Match its finish**: painted cloth with folds, sheen and light, every piece filled edge to edge.

## How the game uses the sheet

The game bends each piece over a moving figure seen from straight above, lights it, hangs the skirt in three stepped tiers, ruffles every hem and spreads the sleeves like wings. So the layers, the ruffles and the outline come from the game; the painting carries the cloth itself: its soft folds, its sheen, how thin it is. Each piece may later be worn on its own by other people, so make each piece complete in itself.

## What changes in this repaint

The first sheet was painted before the rig could fold cloth. Now the rig itself hangs each skirt in stepped tiers, ruffles the hems and spreads wide sleeves like wings, so the folds and layers come from the game, and many small painted motifs on top of that read as noise. Jan: "the shapes in the texture should be bigger and fewer". Where this section and the table below disagree, this section wins.

- **Few and big.** At most one or two motifs a piece, each a quarter of the piece or more, with plain cloth round them. No all-over small patterns, no rows of little repeats.
- **The top two fifths of every skirt panel and of the sleeve stay plain** (front, panelL, panelR, back, jacket: from the waist down 40%; sleeve: from the shoulder down 40%): cloth, folds and sheen only. The rig cuts its upper tiers from there, so a motif there would repeat on every tier.
- **Motifs sit in the lower three fifths**, upright, clear of the left and right edges.
- **One slim hem band**, inside the gold strip at the bottom edge, about 6% of the piece's height. No second border above it.
- **The side panels are quieter than the front and back**: the front and back carry the motif, panelL and panelR at most a trailing end of it.
- **Keep the colours and the cloth** of `references/current-sheet.png`, the sheet worn now. Only the motifs and borders change.

For this outfit: This is the sheet that most needs it: Jan said the maiden looked like a carpet or a curtain, from the thick gold borders and a peony on every panel. Paint organza: thin, pale, light passing through it, long soft folds. One large peony spray low on the back panel and one on the sleeve toward the cuff, in pale thread a little lighter than the cloth, not gold. The front and side panels are plain. The hem band is a hairline pale edge, not a gold border. Gold only as a few fine threads in the two peonies and on the collar.

## The look

Semi-realistic painted xianxia fantasy, like high-end Chinese cultivation-game key art: rich painterly cloth, never cel-shaded, never flat print, never plastic 3D. Colours: blush pink (#f0d4dc) organza, a deeper rose in its folds, a lilac inner robe, a sheer pale blue (#cfe6ef) shawl, pale gold (#e6c983) thread, very little. The figure is small on screen, so keep big shapes readable: strong light-and-dark folds, large quiet areas.

## The pieces to paint (x, y, width, height in pixels)

Top edge = waist or shoulder, bottom edge = hem or cuff, for every piece.

| Piece | Rect | What to paint |
|---|---|---|
| inner | 0, 0, 2048, 384 | The inner robe, all the way round: lilac silk, long soft folds, plain, a hairline pale hem. Left and right edges must match. |
| front | 0, 384, 512, 768 | The gown's front: blush organza, plain, soft folds from the waist. |
| panelL | 512, 384, 512, 768 | A side of the gown: blush organza, plain, soft folds. |
| panelR | 1024, 384, 512, 768 | The other side: the same cloth, its folds falling the other way. |
| back | 1536, 384, 512, 768 | The gown's back, the longest: blush organza, soft folds, one large pale peony spray in its lower half. |
| sleeve | 0, 1152, 768, 512 | A very wide sleeve that spreads like a wing: blush organza, long folds toward the hanging edge, one large pale peony spray toward the cuff. No straight cuff band: the cuff is a soft pale edge. |
| torso | 768, 1664, 384, 384 | Shoulders from above: blush silk, folds from the neck, a crossed collar edged in pale gold. |
| collar | 1152, 1792, 896, 128 | Trim: a pale rose band with a fine pale gold scroll. Tiles left to right. |
| scarf | 1152, 1664, 896, 128 | A sheer shawl: pale blue gauze, almost plain, soft ripples along its length, a hairline pale edge. |

Fill every other rectangle with flat mid-grey (#808080): this outfit doesn't use drape, jacket, trousers, boot, belt.

## Rules

- Soft light from straight above; no hard cast shadows, no background, no perspective. Each piece stays a flat panel facing the viewer.
- Keep every piece exactly inside its rectangle, at the same position and size. Paint over all labels, red outlines and notes: none may show.
- Pieces that wrap all the way round (inner robe) must match at their left and right edges.
- Motifs stand upright with the waist at the top, few and big.
- No bodies, skin, hats, weapons or gear: cloth only.
- Inspired by the references, never copied. No text, logos or signatures.

Output: a 2048×2048 PNG with the same layout as the template, saved as `outputs/maiden.png`. In `done.md`, say what you made and anything that went wrong or that you changed.
