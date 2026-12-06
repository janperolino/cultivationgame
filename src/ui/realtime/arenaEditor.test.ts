// R5.10.6, the arena editor's strokes (plan.md): a drag paints every cell it crosses, raises each once a stroke, and
// a stroke is one step of undo.
import { describe, expect, it } from 'vitest';
import { ArenaEditor } from './arenaEditor.ts';
import { emptyKit } from '../../core/realtime/arena.ts';

const fresh = () => {
  const ed = new ArenaEditor();
  ed.adopt(emptyKit(20), 'canyon', 3);
  ed.set({ size: 1 });
  return ed;
};

describe('the arena editor', () => {
  it('paints every cell a quick drag crosses, each once a stroke', () => {
    const ed = fresh();
    ed.begin(2, 5, false);
    ed.drag(12, 5);
    ed.drag(2, 5);
    ed.end();
    const k = ed.kit!;
    for (let i = 2; i <= 12; i++) expect(k.tiers[5 * 20 + i]).toBe(1);
    expect(k.tiers[5 * 20 + 13]).toBe(0);
    // (a second stroke raises again)
    ed.begin(4, 5, false);
    ed.end();
    expect(k.tiers[5 * 20 + 4]).toBe(2);
  });

  it('steps strokes back and forward again', () => {
    const ed = fresh();
    ed.begin(3, 3, false);
    ed.end();
    ed.set({ tool: 'plateau', size: 3 });
    ed.begin(10, 10, false);
    ed.end();
    expect(ed.canUndo).toBe(true);
    // (a plateau at the floor's tier changes nothing, so it is no step)
    ed.undo();
    expect(ed.kit!.tiers[3 * 20 + 3]).toBe(0);
    expect(ed.canUndo).toBe(false);
    ed.redo();
    expect(ed.kit!.tiers[3 * 20 + 3]).toBe(1);
  });

  it('sets and takes away blocks with the mesa', () => {
    const ed = fresh();
    ed.set({ tool: 'mesa', levels: 1 });
    ed.begin(6, 6, false);
    ed.end();
    expect(ed.kit!.blocks).toHaveLength(1);
    expect(ed.tierOf(7, 7)).toBe(1);
    ed.begin(7, 7, true);
    ed.end();
    expect(ed.kit!.blocks).toHaveLength(0);
    expect(ed.arena()!.blocks).toEqual([]);
  });
});
