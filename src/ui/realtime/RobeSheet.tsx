// R4.2 spike: the robe sheet (?rt&robes), the robe's folds up close. Three figures in one outfit: the folded cloth
// turning on the spot, the flat bell turning beside it, and the folded cloth walking a circle so the hem swings.
// N and B step through the outfits; P flips the folds on the right two. Dev only: it reads no save and changes nothing.
import { useEffect, useRef, useState } from 'react';
import { Application, Container, Graphics } from 'pixi.js';
import { createFight } from '../../core/realtime/fight.ts';
import { OUTFITS } from './outfits.ts';
import { Rig } from './rig.ts';

// &one shows only the folded figure turning, as large as the window allows
const ONE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('one');
const COLS = ONE ? 1 : 3;

export function RobeSheet() {
  const host = useRef<HTMLDivElement>(null);
  const [outfit, setOutfit] = useState(OUTFITS.findIndex((o) => o.id === 'maiden'));
  const live = useRef({ outfit, flat: true });
  useEffect(() => {
    live.current.outfit = outfit;
  });

  useEffect(() => {
    const el = host.current!;
    let disposed = false;
    let raf = 0;
    const app = new Application();
    const fight = createFight(
      3,
      [0, 1, 2].map((i) => ({
        id: `r${i}`,
        name: `R${i}`,
        side: 0,
        realm: 'qi-condensation' as const,
        stage: 5,
        mastery: 0,
        x: 0,
        y: 0,
        ai: false,
      })),
    );
    (async () => {
      await app.init({
        width: el.clientWidth,
        height: el.clientHeight,
        background: 0x1b1a18,
        antialias: true,
        resolution: Math.min(2, window.devicePixelRatio || 1),
        autoDensity: true,
        preference: 'webgl',
        autoStart: false,
      });
      if (disposed) {
        app.destroy(true);
        return;
      }
      el.appendChild(app.canvas);
      const PX = Math.min(el.clientWidth / COLS / 2.1, el.clientHeight / 2.3);
      const world = new Container();
      world.scale.set(PX);
      app.stage.addChild(world);
      const floor = new Graphics();
      world.addChild(floor);
      const colW = el.clientWidth / COLS / PX;
      const midY = el.clientHeight / 2 / PX;
      for (let i = 1; i < COLS; i++)
        floor
          .moveTo(colW * i, 0)
          .lineTo(colW * i, midY * 2)
          .stroke({ color: 0x33302b, width: 0.01 });
      const rigs = fight.fighters.slice(0, COLS).map((f, i) => {
        const rig = new Rig(
          f,
          { robe: 0xd8dde6, trim: 0xd9a441, aura: 0x7fe0d0 },
          OUTFITS[live.current.outfit]!,
        );
        rig.foldsOwn = i !== 1;
        world.addChild(rig.root);
        return rig;
      });
      let shown = live.current.outfit;
      let t = 0;
      let last = performance.now();
      const frame = (dt: number) => {
        const L = live.current;
        if (L.outfit !== shown) {
          shown = L.outfit;
          for (const r of rigs) r.setOutfit(OUTFITS[shown]!);
        }
        if (rigs[1]) rigs[1].foldsOwn = !L.flat;
        if (rigs[2]) rigs[2].foldsOwn = true;
        t += dt;
        fight.fighters.slice(0, COLS).forEach((f, i) => {
          const cx = colW * (i + 0.5);
          let x = cx;
          let y = midY;
          if (i < 2) {
            // turning on the spot, facing down the sheet, swinging the hem side to side
            f.facing = Math.PI / 2 + (ONE ? 0.25 : 0.7) * Math.sin(t * 1.1);
          } else {
            // walking a circle
            const a = t * 1.4;
            x = cx + Math.cos(a) * 0.55;
            y = midY + Math.sin(a) * 0.55;
            f.facing = a + Math.PI / 2;
          }
          f.x = x;
          f.y = y;
          const rig = rigs[i]!;
          rig.root.position.set(x, y);
          rig.root.rotation = f.facing;
          rig.step(f, dt, dt, x, y, 0);
          rig.draw('full', i);
        });
        app.renderer.render(app.stage);
      };
      const tick = (now: number) => {
        if (disposed) return;
        raf = requestAnimationFrame(tick);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        frame(dt);
      };
      raf = requestAnimationFrame(tick);
      // hidden panes hold frames back: this steps the sheet by hand (n frames of 1/60 s)
      (window as unknown as { __robes?: unknown }).__robes = (n: number) => {
        for (let i = 0; i < n; i++) frame(1 / 60);
      };
    })();
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'n') setOutfit((o) => (o + 1) % OUTFITS.length);
      if (k === 'b') setOutfit((o) => (o + OUTFITS.length - 1) % OUTFITS.length);
      if (k === 'p') live.current.flat = !live.current.flat;
    };
    window.addEventListener('keydown', onKey);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      if (app.renderer) app.destroy(true, { children: true });
    };
  }, []);

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: '#1b1a18' }}>
      <div ref={host} style={{ position: 'absolute', inset: 0 }} />
      <div
        style={{
          position: 'absolute',
          left: 16,
          top: 12,
          color: '#cfc8bb',
          font: '14px monospace',
          pointerEvents: 'none',
        }}
      >
        {OUTFITS[outfit]!.name} · folds | flat (P flips) | folds walking · N/B outfit
      </div>
    </div>
  );
}
