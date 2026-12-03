import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import dyes from './garments/dyes.json';
import painted from './garments/painted.json';
import sheetLayout from './garments/sheet.json';
import { OUTFITS, PANELS, pieceOf } from './outfits.ts';

const allowed = dyes.sheets as Record<string, string[]>;

describe('outfits wear painted garments', () => {
  it('names only pieces and sheets that exist', () => {
    for (const o of OUTFITS)
      for (const [piece, wear] of Object.entries(o.wear ?? {})) {
        expect(Object.keys(sheetLayout.pieces), `${o.id}: ${piece}`).toContain(piece);
        expect(
          existsSync(`src/ui/realtime/garments/${wear!.sheet}.png`),
          `${o.id}: ${wear!.sheet}`,
        ).toBe(true);
      }
  });

  it('dyes a garment only in a colour its sheet allows', () => {
    for (const o of OUTFITS)
      for (const [piece, wear] of Object.entries(o.wear ?? {})) {
        if (wear?.dye === undefined) continue;
        const ok = (allowed[wear.sheet] ?? []).map((h) => parseInt(h, 16));
        expect(ok, `${o.id}: ${piece} dyed ${wear.dye.toString(16)}`).toContain(wear.dye);
      }
  });

  it('paints only pieces its own outfit hangs a panel on', () => {
    const sheets = painted.sheets as Record<string, string[]>;
    for (const [id, pieces] of Object.entries(sheets)) {
      const o = OUTFITS.find((x) => x.id === id);
      expect(o, id).toBeDefined();
      const panels = new Set((o!.panels ?? PANELS).map(pieceOf));
      for (const p of pieces) {
        expect(Object.keys(sheetLayout.pieces), `${id}: ${p}`).toContain(p);
        if (['front', 'panelL', 'panelR', 'back', 'jacket'].includes(p))
          expect([...panels], `${id} paints ${p} but hangs no panel on it`).toContain(p);
      }
    }
  });
});
