import { rtWear, type RtGround } from '../../core/realtime/ground.ts';

/** Visual stress around struck rock, without changing neighbouring chunks' integrity. */
export function groundDamage(g: RtGround): Float32Array {
  const field = new Float32Array(g.n * g.n);
  for (const id of new Set(g.changed)) {
    const c = g.chunks[id]!;
    if (c.solid || (!c.broken && c.hp >= c.hpMax)) continue;
    const stress = c.broken ? 1 : rtWear(c) / 2;
    if (stress <= 0) continue;
    const radius = c.r + Math.max(3, g.cell * 2);
    const i0 = Math.max(0, Math.floor((c.x - radius + g.half) / g.cell));
    const i1 = Math.min(g.n - 1, Math.ceil((c.x + radius + g.half) / g.cell));
    const j0 = Math.max(0, Math.floor((c.y - radius + g.half) / g.cell));
    const j1 = Math.min(g.n - 1, Math.ceil((c.y + radius + g.half) / g.cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = -g.half + (i + 0.5) * g.cell;
      const y = -g.half + (j + 0.5) * g.cell;
      const fade = Math.max(0, Math.min(1, (radius - Math.hypot(x - c.x, y - c.y)) / Math.max(3, g.cell * 2)));
      const q = j * g.n + i;
      field[q] = Math.max(field[q]!, stress * fade);
    }
    // A long or irregular chunk's actual footprint always shows its own damage.
    for (const q of c.cells) field[q] = Math.max(field[q]!, stress);
  }
  return field;
}
