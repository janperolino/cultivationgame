# The court official's garment sheet: repaint (R4.3)

> In the game's repo this request is `docs/garment-repaints/official.md`; its files are `src/ui/realtime/garments/template.png` (the template), `sheet.json` beside it, `official.png` (the sheet worn now, the request's `references/current-sheet.png`) and `scholar.png` (`references/scholar-sheet.png`). The painted sheet goes back to `src/ui/realtime/garments/official.png`.

Repaint the texture sheet for a court official's long plain red robe with a square rank badge, a belt of jade plaques, on `template.png` (in this folder). Save it as `outputs/official.png`, then write `done.md`.

## What's in this folder

- `template.png`: the layout, 2048×2048. Every labelled rectangle is one piece of cloth laid flat. `sheet.json` gives the same rectangles in pixels.
- `references/current-sheet.png`: this outfit's sheet as it is worn now. Keep its colours and cloth; what changes is below.
- `references/scholar-sheet.png`: the scholar's finished sheet on the same layout. **Match its finish**, not its colours: painted cloth with folds, sheen and light, every piece filled edge to edge.

## How the game uses the sheet

The game bends each piece over a moving figure seen from straight above, so the painting carries the cloth's whole look: its folds, light and sheen. The game only bends and moves it. Each piece may later be worn on its own by other people, mixed with other outfits' pieces, so make each piece complete in itself.

## What changes in this repaint

The first sheet was painted before the rig could fold cloth. Now the rig itself hangs each skirt in stepped tiers, ruffles the hems and spreads wide sleeves like wings, so the folds and layers come from the game, and many small painted motifs on top of that read as noise. Jan: "the shapes in the texture should be bigger and fewer". Where this section and the table below disagree, this section wins.

- **Few and big.** At most one or two motifs a piece, each a quarter of the piece or more, with plain cloth round them. No all-over small patterns, no rows of little repeats.
- **The top two fifths of every skirt panel and of the sleeve stay plain** (front, panelL, panelR, back, jacket: from the waist down 40%; sleeve: from the shoulder down 40%): cloth, folds and sheen only. The rig cuts its upper tiers from there, so a motif there would repeat on every tier.
- **Motifs sit in the lower three fifths**, upright, clear of the left and right edges.
- **One slim hem band**, inside the gold strip at the bottom edge, about 6% of the piece's height. No second border above it.
- **The side panels are quieter than the front and back**: the front and back carry the motif, panelL and panelR at most a trailing end of it.
- **Keep the colours and the cloth** of `references/current-sheet.png`, the sheet worn now. Only the motifs and borders change.

For this outfit: One large rank badge, on the torso and again on the back; the robe otherwise plain red with big folds, one wave band along the hem.

## The look

Semi-realistic painted xianxia fantasy, like high-end Chinese cultivation-game key art: rich painterly cloth, never cel-shaded, never flat print, never plastic 3D. Colours: deep court red (#7a1e22), ivory inner (#e8e2d4), gold and jade on the belt. The figure is small on screen, so keep big shapes readable: clear borders and strong light-and-dark folds.

## The pieces to paint (x, y, width, height in pixels)

Top edge = waist or shoulder, bottom edge = hem or cuff, for every piece.

| Piece | Rect | What to paint |
|---|---|---|
| inner | 0, 0, 2048, 384 | The inner robe, all the way round: ivory silk, long straight folds. Left and right edges must match. |
| front | 0, 384, 512, 768 | The robe's front: deep red brocade with a faint round-medallion weave, long straight folds, a plain hem. |
| back | 1536, 384, 512, 768 | The robe's back, very wide: the same red brocade, a square gold-embroidered rank badge (a crane among clouds) near the top. |
| sleeve | 0, 1152, 768, 512 | A wide sleeve: deep red brocade, heavy folds, plain cuff. |
| torso | 768, 1664, 384, 384 | Shoulders from above: red brocade, a round collar, the rank badge's top edge on the back. |
| collar | 1152, 1792, 896, 128 | Trim: plain ivory silk band. Tiles left to right. |
| belt | 1152, 1920, 896, 128 | The belt, all the way round: black leather set with square white-jade and gold plaques. Left and right edges must match. |

Fill every other rectangle with flat mid-grey (#808080): this outfit doesn't use panelL, panelR, drape, jacket, trousers, boot, scarf.

## Rules

- Soft light from straight above; no hard cast shadows, no background, no perspective. Each piece stays a flat panel facing the viewer.
- Keep every piece exactly inside its rectangle, at the same position and size. Paint over all labels, red outlines and notes: none may show.
- Pieces that wrap all the way round (inner robe, belt, trouser leg, boot) must match at their left and right edges.
- One slim trim along the hem band at the bottom edge, the full width. Motifs stand upright with the waist at the top, few and big.
- No bodies, skin, hats, weapons or gear: cloth, leather and armour only.
- Inspired by the reference, never copied. No text, logos or signatures.

Output: a 2048×2048 PNG with the same layout as the template, saved as `outputs/official.png`. In `done.md`, say what you made and anything that went wrong or that you changed.
