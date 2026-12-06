// R5.10.6, the arena editor (plan.md; docs/mockups/level-editor-survey.md): the state of an arena being made by hand,
// its brushes and its undo. The brushes paint the kit's tier grid the way Warcraft III's cliff tool and Dota 2's tile
// editor paint theirs: raise or lower a tier (each cell once a stroke, so a drag lifts an area by one), a plateau
// (an area set to the tier first clicked), the breakable blocks, and erase. A stroke is one step of undo, kept as the
// grid before it (the three.js editor's way, keyed by cell, never by a rebuilt object). The rules of what may stand
// where are core's (core/realtime/arena.ts); this holds the editing.
import {
  addBlock,
  brushCells,
  cloneKit,
  emptyKit,
  kitArena,
  removeBlockAt,
  setTiers,
  arenaKit,
  arenaSalt,
  type RtArena,
  type RtArenaKind,
} from '../../core/realtime/arena.ts';
import type { RtKit } from '../../core/realtime/kit.ts';
import { RT_KIT } from '../../content/realtimeGround.ts';

export type ArenaTool = 'raise' | 'lower' | 'plateau' | 'mesa' | 'erase';

export const ARENA_TOOLS: readonly { id: ArenaTool; name: string; key: string; tip: string }[] = [
  { id: 'raise', name: 'Raise', key: 'R', tip: 'a tier up (right: down)' },
  { id: 'lower', name: 'Lower', key: 'F', tip: 'a tier down (right: up)' },
  { id: 'plateau', name: 'Plateau', key: 'P', tip: 'to the tier first clicked (right: pick a tier)' },
  { id: 'mesa', name: 'Mesa', key: 'M', tip: 'a breakable block on the floor (right: take away)' },
  { id: 'erase', name: 'Erase', key: 'X', tip: 'back to the floor' },
];

/** The most strokes undo keeps. */
const UNDO = 200;

export class ArenaEditor {
  /** The grid being edited, once there is one. */
  kit: RtKit | null = null;
  name = 'my-arena';
  kind: RtArenaKind = 'canyon';
  seed = 1;
  tool: ArenaTool = 'raise';
  size = 3;
  /** A new block's levels. */
  levels = 2;
  /** The plateau's tier (set by its first click, or picked with the right button). */
  plateau = 1;
  /** Draws the rules' stop lines over the walls (&kitgrid). */
  grid = true;
  /** Changed since it was saved or opened. */
  dirty = false;
  status = '';
  private undos: RtKit[] = [];
  private redos: RtKit[] = [];
  private stroke: { base: RtKit; touched: Set<number>; changed: boolean; inverse: boolean; last: [number, number] | null } | null =
    null;
  private listeners = new Set<() => void>();
  /** Bumped on every change, for the panel. */
  version = 0;

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  /** Tells the panel something changed. */
  emit() {
    this.version++;
    for (const fn of this.listeners) fn();
  }
  /** Sets the panel's choices (the tool, brush, levels, stop lines, name, saved) and tells the panel. */
  set(fields: Partial<Pick<ArenaEditor, 'tool' | 'size' | 'levels' | 'grid' | 'name' | 'dirty'>>) {
    Object.assign(this, fields);
    this.emit();
  }
  setStatus(text: string) {
    this.status = text;
    this.emit();
  }

  /** Starts from a grid already laid (a seeded layout snapped to the kit), keeping its kind and seed. */
  adopt(kit: RtKit, kind: RtArenaKind, seed: number) {
    this.kit = cloneKit(kit);
    this.kind = kind;
    this.seed = seed >>> 0;
    this.name = `${kind}-${this.seed}`;
    this.undos = [];
    this.redos = [];
    this.dirty = false;
    this.emit();
  }

  /** Lets the grid go, so the next fight's ground is taken up afresh (a new seeded layout). */
  clear() {
    this.kit = null;
    this.emit();
  }

  /** Opens a saved arena. */
  load(a: RtArena) {
    this.kit = arenaKit(a);
    this.kind = a.kind;
    this.seed = a.seed;
    this.name = a.name;
    this.undos = [];
    this.redos = [];
    this.dirty = false;
    this.emit();
  }

  /** The arena as it stands, to save or fight on. */
  arena(): RtArena | null {
    return this.kit ? kitArena(this.kit, this.name, this.kind, this.seed) : null;
  }

  /** Clears to a flat floor of the same size (one step of undo). */
  flat() {
    if (!this.kit) return;
    this.push();
    this.kit = emptyKit(this.kit.n, arenaSalt(this.kind, this.seed));
    this.dirty = true;
    this.emit();
  }

  /** The seed changed: the kit's rolls follow it (the grid stays). */
  reseed(seed: number) {
    this.seed = seed >>> 0;
    if (this.kit) this.kit.salt = arenaSalt(this.kind, this.seed);
    this.dirty = true;
    this.emit();
  }

  /** The tier of a cell (a block's top where one stands), or −1 off the grid. */
  tierOf(i: number, j: number): number {
    const k = this.kit;
    if (!k || i < 0 || j < 0 || i >= k.n || j >= k.n) return -1;
    const c = j * k.n + i;
    const b = k.blockOf[c]!;
    return b >= 0 ? k.blocks[b]!.levels : k.tiers[c]!;
  }

  /** The cells the brush covers at (i, j): its first cell and size across (a block's square for the mesa). */
  footprint(i: number, j: number): { i0: number; j0: number; size: number } {
    if (this.tool === 'mesa') return { i0: i, j0: j, size: RT_KIT.block };
    const s = Math.max(1, Math.round(this.size));
    return { i0: i - Math.floor((s - 1) / 2), j0: j - Math.floor((s - 1) / 2), size: s };
  }

  /** A stroke starts at cell (i, j); `inverse` is the right button. Returns whether the grid changed. */
  begin(i: number, j: number, inverse: boolean): boolean {
    const k = this.kit;
    if (!k) return false;
    if (this.tool === 'plateau' && inverse) {
      // (the right button picks the tier under it)
      const t = this.tierOf(i, j);
      if (t >= 0) this.plateau = k.tiers[j * k.n + i]!;
      this.emit();
      return false;
    }
    if (this.tool === 'plateau') this.plateau = Math.max(0, k.tiers[j * k.n + i] ?? 0);
    this.stroke = { base: cloneKit(k), touched: new Set(), changed: false, inverse, last: null };
    return this.drag(i, j);
  }

  /**
   * The stroke moves to cell (i, j), painting every cell on the way from where it last was (a quick mouse skips
   * cells between its moves). Returns whether the grid changed.
   */
  drag(i: number, j: number): boolean {
    const s = this.stroke;
    if (!this.kit || !s) return false;
    const [fi, fj] = s.last ?? [i, j];
    s.last = [i, j];
    const steps = Math.max(Math.abs(i - fi), Math.abs(j - fj));
    let changed = false;
    for (let t = steps ? 1 : 0; t <= steps; t++) {
      const a = steps ? Math.round(fi + ((i - fi) * t) / steps) : i;
      const b = steps ? Math.round(fj + ((j - fj) * t) / steps) : j;
      if (this.paint(a, b)) changed = true;
    }
    if (changed && !s.changed) {
      // (the grid before the stroke is one step of undo, kept only once something changed)
      s.changed = true;
      this.undos.push(s.base);
      if (this.undos.length > UNDO) this.undos.shift();
      this.redos = [];
    }
    if (changed) {
      this.dirty = true;
      this.emit();
    }
    return changed;
  }

  /** The brush at one cell of the stroke. */
  private paint(i: number, j: number): boolean {
    const k = this.kit!;
    const s = this.stroke!;
    let changed = false;
    if (this.tool === 'mesa') {
      if (s.inverse) {
        const c = i >= 0 && j >= 0 && i < k.n && j < k.n ? j * k.n + i : -1;
        changed = c >= 0 && removeBlockAt(k, c);
      } else changed = addBlock(k, i, j, this.levels);
    } else
      for (const c of brushCells(k, i, j, this.size)) {
        if (s.touched.has(c)) continue;
        s.touched.add(c);
        const was = s.base.tiers[c]!;
        let to = was;
        const up = (this.tool === 'raise') !== s.inverse;
        if (this.tool === 'raise' || this.tool === 'lower') to = was + (up ? 1 : -1);
        else if (this.tool === 'plateau') to = this.plateau;
        else if (this.tool === 'erase') {
          to = 0;
          if (removeBlockAt(k, c)) changed = true;
        }
        if (setTiers(k, [c], to)) changed = true;
      }
    return changed;
  }

  /** The stroke ends. */
  end() {
    this.stroke = null;
  }
  get stroking() {
    return !!this.stroke;
  }

  private push() {
    if (!this.kit) return;
    this.undos.push(cloneKit(this.kit));
    if (this.undos.length > UNDO) this.undos.shift();
    this.redos = [];
  }

  get canUndo() {
    return this.undos.length > 0;
  }
  get canRedo() {
    return this.redos.length > 0;
  }

  /** Steps a stroke back. Returns whether it did. */
  undo(): boolean {
    const was = this.undos.pop();
    if (!was || !this.kit) return false;
    this.redos.push(this.kit);
    this.kit = was;
    this.dirty = true;
    this.emit();
    return true;
  }

  /** Steps a stroke forward again. */
  redo(): boolean {
    const next = this.redos.pop();
    if (!next || !this.kit) return false;
    this.undos.push(this.kit);
    this.kit = next;
    this.dirty = true;
    this.emit();
    return true;
  }
}
