// The VFX lab (docs/vfx/library.md; `?rt&f3d&vfx`): the library's blocks and effects played in a real fight, on its
// ground, under its camera and its light, at the foe standing still (a figure for scale), so each is judged moving and
// where it will be seen. Play once or on a loop, slow it down, play 4 or 16 at once (the 16-fighter brawl's budget,
// with the frame time in the corner), and record a clip of the canvas to keep beside its reference.
import { useEffect, useState } from 'react';
import { groundAt } from '../../../core/realtime/ground.ts';
import type { RtFight } from '../../../core/realtime/fight.ts';
import {
  VFX_BLOCK_DEMOS,
  VFX_EFFECT_IDS,
  VFX_EFFECTS,
  type VfxBlock,
  type VfxEffect,
  type VfxSpan,
} from '../../../content/vfx.ts';
import type { World3d } from '../world3d/world.ts';

const SPEEDS = [1, 0.5, 0.25];
const COPIES = [1, 4, 16];

const top = (v: VfxSpan | undefined, or = 0) => (v === undefined ? or : typeof v === 'number' ? v : v[1]);

/** How long an effect runs, to its last piece's end. */
function lasts(e: VfxEffect): number {
  return Math.max(...e.layers.map((l) => (l.at ?? 0) + (l.over ?? 0) + top(l.life)));
}

type Pick = { kind: 'effect'; id: string } | { kind: 'block'; id: VfxBlock };

/** Plays an effect at the foe (or ahead of you), `n` times over a grid round it, from the same rolls each time. */
function playAt(fight: RtFight, w: World3d | null, e: VfxEffect, n: number) {
  const g = fight.ground;
  if (!w || !g) return;
  const me = fight.fighters[0]!;
  const foe = fight.fighters.find((f) => f.side !== me.side && f.hp > 0 && !f.fled);
  // (at the foe when it is near, a figure for scale; else 4 m before you toward it, where the camera is)
  const to = foe ? Math.atan2(foe.y - me.y, foe.x - me.x) : me.facing;
  const near = foe && Math.hypot(foe.x - me.x, foe.y - me.y) < 8;
  const cx = near ? foe.x : me.x + Math.cos(to) * 4;
  const cy = near ? foe.y : me.y + Math.sin(to) * 4;
  const facing = to;
  const side = Math.ceil(Math.sqrt(n));
  w.vfx.reseed(0x5eed);
  for (let i = 0; i < n; i++) {
    const x = cx + (n === 1 ? 0 : ((i % side) - (side - 1) / 2) * 3.2);
    const y = cy + (n === 1 ? 0 : (Math.floor(i / side) - (side - 1) / 2) * 3.2);
    w.vfx.play(e, { x, y, h: groundAt(g, x, y), facing });
  }
}

export function VfxLab(props: { fight: RtFight; world: { readonly current: World3d | null } }) {
  const [pick, setPick] = useState<Pick>({ kind: 'effect', id: VFX_EFFECT_IDS[0]! });
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [copies, setCopies] = useState(1);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const effect: VfxEffect =
    pick.kind === 'effect' ? VFX_EFFECTS[pick.id as keyof typeof VFX_EFFECTS] : VFX_BLOCK_DEMOS[pick.id];
  const { fight, world } = props;
  const play = () => playAt(fight, world.current, effect, copies);

  // play on a pick, and again each time it ends while looping
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    w.vfx.setSpeed(speed);
    w.vfx.clear();
    playAt(fight, w, effect, copies);
    if (!loop) return;
    const id = window.setInterval(() => playAt(fight, w, effect, copies), (lasts(effect) / speed + 0.5) * 1000);
    return () => window.clearInterval(id);
  }, [fight, world, effect, loop, speed, copies]);

  const record = () => {
    if (rec) {
      rec.stop();
      return;
    }
    const canvas = world.current?.canvas;
    if (!canvas) return;
    const r = new MediaRecorder(canvas.captureStream(60), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 12e6 });
    const parts: Blob[] = [];
    r.ondataavailable = (ev) => parts.push(ev.data);
    r.onstop = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(parts, { type: 'video/webm' }));
      a.download = `vfx-${pick.id}-${Date.now()}.webm`;
      a.click();
      setRec(null);
    };
    r.start();
    setRec(r);
  };

  const item = (p: Pick, name: string) => (
    <button
      key={`${p.kind}:${p.id}`}
      className={pick.kind === p.kind && pick.id === p.id ? 'is-on' : ''}
      onClick={() => setPick(p)}
    >
      {name}
    </button>
  );

  return (
    <div className="rt-vfxlab" onMouseDown={(e) => e.stopPropagation()}>
      <h4>Effects</h4>
      <div className="rt-vfxlab-list">
        {VFX_EFFECT_IDS.map((id) => item({ kind: 'effect', id }, VFX_EFFECTS[id].name))}
      </div>
      <h4>Blocks</h4>
      <div className="rt-vfxlab-list">
        {(Object.keys(VFX_BLOCK_DEMOS) as VfxBlock[]).map((id) => item({ kind: 'block', id }, VFX_BLOCK_DEMOS[id].name))}
      </div>
      <p className="rt-vfxlab-note">{effect.note}</p>
      <div className="rt-vfxlab-row">
        <button onClick={() => play()}>Play</button>
        <button className={loop ? 'is-on' : ''} onClick={() => setLoop(!loop)}>
          Loop
        </button>
        <button className={rec ? 'is-on' : ''} onClick={record}>
          {rec ? 'Stop and save' : 'Record'}
        </button>
      </div>
      <div className="rt-vfxlab-row">
        {SPEEDS.map((s) => (
          <button key={s} className={speed === s ? 'is-on' : ''} onClick={() => setSpeed(s)}>
            ×{s}
          </button>
        ))}
        {COPIES.map((n) => (
          <button key={n} className={copies === n ? 'is-on' : ''} onClick={() => setCopies(n)}>
            {n} at once
          </button>
        ))}
      </div>
    </div>
  );
}
