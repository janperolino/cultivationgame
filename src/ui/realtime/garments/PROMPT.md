# Painting a garment sheet

One outfit, one sheet. Give ChatGPT `template.png` (in this folder), a reference photo or drawing of the outfit, and the prompt below. Fill in the two bracketed parts. Save the result here as `<outfit id>.png`, for example `general.png`. The outfit ids are in `src/ui/realtime/outfits.ts`.

The rig moves the cloth and lights it, so the sheet only carries the paint. `sheet.json` holds where every piece sits. `python tools/garment-sheet.py template src/ui/realtime/garments/template.png` remakes the template whenever that layout changes.

## Which pieces each outfit uses

Leave unused pieces as flat mid-grey. Paint only these:

| Outfit | Pieces |
|---|---|
| scholar | inner, front, panelL, panelR, back, sleeve, torso, collar |
| swordsman | front, back, sleeve, torso, collar, trousers, boot, scarf |
| monk | inner, sleeve, torso, collar, drape (kasaya) |
| disciple | front, back, sleeve, torso, collar, trousers, boot, belt |
| daoist | inner, front, back (tails), sleeve, torso, collar |
| brawler | back (sash tails), trousers, belt |
| maiden | inner, front, panelL, panelR, back, sleeve, torso, collar, scarf (shawl) |
| assassin | jacket, sleeve, torso, trousers, boot, drape (torn cloak) |
| general | inner (war robe), front, panelL, panelR, back (armour tassets), sleeve, torso, drape (cape), trousers, boot |
| demonic | front, panelL, panelR, back, sleeve, torso, collar, trousers, boot |
| wanderer | jacket, back (torn coat), sleeve, torso, trousers, boot |
| hunter | jacket, back, sleeve, torso, drape (fur mantle), trousers, boot |
| swordswoman | front, back, sleeve, torso, trousers, boot, scarf |
| archer | inner (black skirt), front, panelL, panelR, back (sheer over-robe), sleeve, torso, collar |
| official | inner, front, back, sleeve, torso, collar, belt |

Hats, swords, sword boxes, gourds and shoulder plates stay drawn in code. Leave them off the sheet.

## The prompt

The look to aim for is Sol's scholar (`scholar.png` here): painted silk with folds and sheen, not flat print. A flat first try came out like wallpaper.

> Paint a high-detail garment texture sheet for a xianxia (Chinese cultivation fantasy) character, on the attached template.
>
> The template is a sewing pattern: each labelled rectangle is one piece of cloth laid flat, and the note on it says which way it hangs (waist or shoulder at the top edge, hem or cuff at the bottom). Paint each piece edge to edge, filling its whole rectangle, and keep every piece exactly inside its own rectangle, at the same position and size. Paint over the labels, red outlines and notes completely: none of them may show in the result.
>
> The outfit: [what it is, e.g. "a general's lacquered war armour: dark blue-black plates laced with red cord, gold rims"]. Paint only these pieces: [the pieces from the table]. Fill every other rectangle with flat mid-grey (#808080).
>
> Rules:
> - Paint it as rich, painterly cloth, the way a xianxia concept artist would: soft folds gathered at the waist and falling to the hem, silk sheen, see-through layers where the fabric is gauze, embroidery with raised gold thread. Light it softly from straight above. No hard cast shadows, no background and no perspective: each piece stays a flat panel facing the viewer, so it can be wrapped on the body.
> - The gold-outlined strip along a piece's bottom edge is its hem band. Put trims, borders and embroidered hems there, running the full width.
> - Pieces whose left and right edges have blue lines wrap all the way round (inner robe, belt, trouser leg, boot). Their left and right edges must match so the seam doesn't show.
> - Patterns run along the cloth the way real cloth does: stripes and borders horizontal, a motif upright with the waist at the top.
> - Few and big: at most one or two large motifs a piece (a crane, a peony, a cloud band), each a quarter of the piece or more, with plain cloth round them. The character is small on screen and the rig folds, tiers and ruffles the cloth itself, so many small motifs read as noise. Clear borders and strong light-and-dark folds read best.
> - Inspired by the reference, never copied. No text, logos or signatures.
>
> Output a 2048×2048 PNG with the same layout as the template.

## After painting

Save the sheet here as `<outfit id>.png` and the outfit wears it: no code needed. P in the rig gallery (`?rt&rigs`) flips the painted sheets against the code-made cloth. Every piece is worn: the inner robe, the panels (by each panel's `piece` in `outfits.ts`), the sleeves, the torso (its top edge toward the head), the collar, the drapes, the trouser legs, the boots, the scarf and the belt.
