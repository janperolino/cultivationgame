// R5.10.6, the arena editor's panel (plan.md): the brushes, the file and the way into a fight on what's painted. The
// painting itself happens on the fight's canvas (FightScreen.tsx); the state is the editor's (arenaEditor.ts).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ARENA_TOOLS, type ArenaEditor } from './arenaEditor.ts';
import { listArenas, loadArena, saveArena } from './arenas.ts';
import { RT_TERRAIN_KITS } from '../../content/realtimeKit.ts';
import { RT_GROUNDS } from '../../content/realtimeGround.ts';
import type { RtArenaKind } from '../../core/realtime/arena.ts';

export function ArenaPanel(props: {
  editor: ArenaEditor;
  /** The grid changed in a way the scene must show (undo, a new floor, an arena opened). */
  onChanged(): void;
  /** Opens a fight on the arena as it stands. */
  onPlay(): void;
  /** Opens a new seeded layout of a kind (the fight is made again on it). */
  onSeed(kind: RtArenaKind, seed: number): void;
}) {
  const { editor: ed } = props;
  useSyncExternalStore(
    (fn) => ed.subscribe(fn),
    () => ed.version,
  );
  const [names, setNames] = useState<string[]>([]);
  const [seed, setSeed] = useState(ed.seed);
  const refresh = () => void listArenas().then(setNames, () => setNames([]));
  useEffect(refresh, []);
  const kinds = Object.keys(RT_TERRAIN_KITS) as RtArenaKind[];

  const save = async () => {
    const a = ed.arena();
    if (!a) return;
    try {
      await saveArena(a);
      ed.set({ dirty: false });
      ed.setStatus(`Saved content/arenas/${a.name}.json`);
      refresh();
    } catch (e) {
      ed.setStatus(`Not saved: ${String(e)}`);
    }
  };
  const open = async (name: string) => {
    try {
      const a = await loadArena(name);
      if (ed.kit && a.n !== ed.kit.n) {
        ed.setStatus(`${name} is ${a.n} cells across, this fight's ground ${ed.kit.n}: open it with &level=${name}`);
        return;
      }
      ed.load(a);
      ed.setStatus(`Opened ${name}`);
      props.onChanged();
    } catch (e) {
      ed.setStatus(`Not opened: ${String(e)}`);
    }
  };

  return (
    <div className="rt-arena panel" onMouseDown={(e) => e.stopPropagation()}>
      <h3>Arena editor</h3>
      <div className="rt-arena-row">
        {ARENA_TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`button${ed.tool === t.id ? ' is-picked' : ''}`}
            title={`${t.name} (${t.key}): ${t.tip}`}
            onClick={() => {
              ed.set({ tool: t.id });
            }}
          >
            {t.name} <kbd>{t.key}</kbd>
          </button>
        ))}
      </div>
      <div className="rt-arena-row">
        {ed.tool === 'mesa' ? (
          <label>
            Levels{' '}
            {[1, 2].map((l) => (
              <button
                key={l}
                type="button"
                className={`button${ed.levels === l ? ' is-picked' : ''}`}
                onClick={() => {
                  ed.set({ levels: l });
                }}
              >
                {l}
              </button>
            ))}
          </label>
        ) : (
          <label>
            Brush <kbd>[</kbd>
            <input
              type="range"
              min={1}
              max={9}
              step={2}
              value={ed.size}
              onChange={(e) => {
                ed.set({ size: Number(e.target.value) });
              }}
            />
            <kbd>]</kbd> {ed.size} × {ed.size} cells
          </label>
        )}
        {ed.tool === 'plateau' && <span className="muted">to tier {ed.plateau} ({ed.plateau * 4} m)</span>}
      </div>
      <div className="rt-arena-row">
        <button type="button" className="button" disabled={!ed.canUndo} onClick={() => ed.undo() && props.onChanged()}>
          Undo <kbd>Ctrl Z</kbd>
        </button>
        <button type="button" className="button" disabled={!ed.canRedo} onClick={() => ed.redo() && props.onChanged()}>
          Redo <kbd>Ctrl Y</kbd>
        </button>
        <label>
          <input
            type="checkbox"
            checked={ed.grid}
            onChange={(e) => {
              ed.set({ grid: e.target.checked });
              props.onChanged();
            }}
          />{' '}
          Stop lines
        </label>
      </div>
      <hr />
      <div className="rt-arena-row">
        <label>
          Name{' '}
          <input
            type="text"
            value={ed.name}
            spellCheck={false}
            onChange={(e) => {
              ed.set({ name: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 48), dirty: true });
            }}
          />
        </label>
        <button type="button" className="button" onClick={() => void save()}>
          Save <kbd>Ctrl S</kbd>
        </button>
      </div>
      <div className="rt-arena-row">
        <label>
          Open{' '}
          <select value="" onChange={(e) => e.target.value && void open(e.target.value)}>
            <option value="">{names.length ? 'a saved arena…' : 'none saved yet'}</option>
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="rt-arena-row">
        <label>
          Kit{' '}
          <select
            value={ed.kind}
            onChange={(e) => props.onSeed(e.target.value as RtArenaKind, seed)}
            title="the terrain kinds that have a kit of pieces (the canyon's until R5.10.2 on)"
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {RT_GROUNDS.find((g) => g.id === k)?.name ?? k}
              </option>
            ))}
          </select>
        </label>
        <label>
          Seed{' '}
          <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) >>> 0)} />
        </label>
        <button type="button" className="button" title="a new seeded layout, snapped to the kit" onClick={() => props.onSeed(ed.kind, seed)}>
          New from seed
        </button>
        <button
          type="button"
          className="button"
          onClick={() => {
            ed.flat();
            props.onChanged();
          }}
        >
          New flat
        </button>
      </div>
      <hr />
      <div className="rt-arena-row">
        <button type="button" className="button is-primary" onClick={props.onPlay}>
          Fight on it <kbd>Tab</kbd>
        </button>
        <span className="muted">
          {ed.dirty ? 'unsaved' : 'saved'} · {ed.kit ? `${ed.kit.n} × ${ed.kit.n} cells, ${ed.kit.blocks.length} mesas` : 'no grid'}
        </span>
      </div>
      <p className="muted">
        Left paints, right does the opposite. Middle drag or WASD moves the view, the wheel zooms.
      </p>
      {ed.status && <p className="rt-arena-status">{ed.status}</p>}
    </div>
  );
}
