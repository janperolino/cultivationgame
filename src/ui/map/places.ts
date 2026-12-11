// The places on the travel map (WM, the stylized map preview's treatment; ui/map/poi.ts for the
// marks, frames and sizes): each place you know, as a chart mark far out and its framed portrait
// close in, its name centred below. They are laid out by priority, a place and its name reserving
// room together so neither jumps aside, and they fade in and out over FADE_MS as room opens and
// closes, running off past the screen's edge rather than blinking out. One layer per map view: it
// keeps what is showing from frame to frame, and the boxes a click or a hover reads.
import { known } from '../../core/map/fog.ts';
import type { Pt } from '../../core/map/geometry.ts';
import type { MapPlace } from '../../core/map/region.ts';
import type { MapLife } from '../../core/map/schema.ts';
import { artArrived } from './art.ts';
import {
  drawPoiFrame,
  drawPoiMark,
  majorPoi,
  pictureBlend,
  pictureWidth,
  poiImportance,
  poiKind,
  poiLabel,
  poiRank,
  RANK_FROM,
  type PoiKind,
} from './poi.ts';

/** How long a place takes to fade in or out, in ms. */
export const FADE_MS = 170;
/** A mark's box, in screen pixels: a place that has no room for its portrait shows this. */
const MARK = 14;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PORTRAIT_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../art/map/poi/*.webp', {
      eager: true,
      query: '?url',
      import: 'default',
    }),
  ).map(([path, url]) => [path.replace(/^.*\/(.+)\.webp$/, '$1'), url]),
);
const PORTRAITS = new Map<PoiKind, HTMLImageElement | null>();
/** A kind's portrait once it has arrived; the first ask starts it loading. */
function portraitOf(kind: PoiKind): HTMLImageElement | null {
  if (!PORTRAITS.has(kind)) {
    PORTRAITS.set(kind, null);
    const src = PORTRAIT_URLS[kind];
    if (src) {
      const img = new Image();
      img.src = src;
      img.decode().then(
        () => {
          PORTRAITS.set(kind, img);
          artArrived();
        },
        () => {},
      );
    }
  }
  return PORTRAITS.get(kind) ?? null;
}

const intersects = (a: Box, b: Box, pad = 0) =>
  a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;

interface Entry {
  p: MapPlace;
  x: number;
  y: number;
  w: number;
  compact: boolean;
  box: Box;
  label: ReturnType<typeof poiLabel>;
  alpha: number;
}

export interface PlaceDraw {
  places: readonly MapPlace[];
  life: MapLife;
  /** Screen pixels a li, and the zoom level the sizes read (poi.ts zoomLevel). */
  zoom: number;
  at: (p: Pt) => Pt;
  W: number;
  H: number;
  hover: string | null;
  selected: string | null;
  /** The place you stand at, kept on top after the selected one. */
  here: string | null;
  now: number;
}

const font = (major: boolean) =>
  `${major ? '600 13.5px' : '500 12.5px'} 'Cormorant Garamond', Georgia, serif`;

export class PlaceLayer {
  private presence = new Map<string, { alpha: number; compact: boolean }>();
  private last = 0;
  /** True while a place is still fading: the map draws again next frame. */
  fading = false;
  private hits: { place: MapPlace; box: Box }[] = [];

  /** The place whose mark, portrait or name is under a screen point, the topmost first. */
  hitAt(x: number, y: number): MapPlace | null {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const { place, box } = this.hits[i]!;
      if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) return place;
    }
    return null;
  }

  /** How tall a place stands above its anchor at a zoom, for sliding it clear of the edges. */
  static height(p: MapPlace, zoom: number): number {
    const t = pictureBlend(zoom, p);
    return t > 0 ? MARK + (pictureWidth(p, zoom) - MARK) * t + 16 : 20;
  }

  /** Lays the places out and draws them; returns the boxes they hold, for other labels to avoid. */
  draw(ctx: CanvasRenderingContext2D, d: PlaceDraw): Box[] {
    const fadeStep = Math.min(50, this.last ? d.now - this.last : 50) / FADE_MS;
    this.last = d.now;
    // The greater place wins the room: the selected one, then by rank and importance, yours only
    // breaking a tie, since your own mark already shows where you stand.
    const priority = (p: MapPlace) =>
      p.id === d.selected
        ? 1000
        : poiRank(p) * 100 + poiImportance(p) * 10 + (p.id === d.here ? 0.5 : 0);
    const candidates = d.places
      .filter((p) => {
        const st = known(d.life, p.id);
        if (st !== 'seen' && st !== 'sketched') return false;
        return p.id === d.selected || p.id === d.here || d.zoom >= RANK_FROM[poiRank(p)];
      })
      .sort((p, q) => priority(q) - priority(p) || p.id.localeCompare(q.id));

    const make = (p: MapPlace, x: number, y: number, compact: boolean): Entry => {
      const t = compact ? 0 : pictureBlend(d.zoom, p);
      const w = t > 0 ? MARK + (pictureWidth(p, d.zoom) - MARK) * t : MARK;
      const h = t > 0 ? w + 9 : MARK;
      ctx.font = font(majorPoi(p));
      return {
        p,
        x,
        y,
        w,
        compact: compact || t === 0,
        alpha: 1,
        box: { x: x - w / 2 - 3, y: y - h - 1, w: w + 6, h: h + 9 },
        label: poiLabel(p.name, x, y, majorPoi(p), (s) => ctx.measureText(s).width),
      };
    };
    const entries: Entry[] = [];
    const fits = (e: Entry) =>
      [e.box, e.label].every(
        (b) => !entries.some((o) => intersects(o.box, b, 4) || intersects(o.label, b, 4)),
      );
    // Places run off past the screen's edge and are dropped only once clear of it.
    const onScreen = (x: number, y: number) =>
      x > -130 && x < d.W + 130 && y > -40 && y < d.H + 230;
    const spots = new Map<string, Pt>();
    for (const p of candidates) {
      const [x, y] = d.at([p.x, p.y]);
      if (!onScreen(x, y)) continue;
      spots.set(p.id, [x, y]);
      const e = make(p, x, y, false);
      if (fits(e)) entries.push(e);
      // A crowded minor portrait stays a usable chart mark rather than vanishing.
      else if (!majorPoi(p) && e.w > 22) {
        const c = make(p, x, y, true);
        if (fits(c)) entries.push(c);
      }
    }
    this.fading = false;
    const placed = new Set<string>();
    for (const e of entries) {
      const was = this.presence.get(e.p.id)?.alpha ?? 0;
      e.alpha = Math.min(1, was + fadeStep);
      this.presence.set(e.p.id, { alpha: e.alpha, compact: e.compact });
      placed.add(e.p.id);
      if (e.alpha < 1) this.fading = true;
    }
    // Places that just lost their room fade where they stand, under whatever took it.
    const leaving: Entry[] = [];
    for (const [id, was] of this.presence) {
      if (placed.has(id)) continue;
      const spot = spots.get(id);
      const place = d.places.find((p) => p.id === id);
      const alpha = was.alpha - fadeStep;
      if (!spot || !place || alpha <= 0) {
        this.presence.delete(id);
        continue;
      }
      was.alpha = alpha;
      leaving.push({ ...make(place, spot[0], spot[1], was.compact), alpha });
      this.fading = true;
    }

    // Lowest priority first, so the selected place and yours stand on top.
    ctx.save();
    ctx.setLineDash([]);
    for (const e of [...leaving, ...[...entries].reverse()]) this.paint(ctx, e, d);
    this.hits = [];
    for (const e of [...entries].reverse()) {
      this.hits.push({ place: e.p, box: e.box }, { place: e.p, box: e.label });
    }
    for (const e of [...leaving, ...entries]) this.name(ctx, e, d);
    ctx.restore();
    return entries.flatMap((e) => [e.box, e.label]);
  }

  private paint(ctx: CanvasRenderingContext2D, e: Entry, d: PlaceDraw) {
    const { p, x, y, w } = e;
    const active = p.id === d.selected;
    const lit = active || p.id === d.hover;
    const kind = poiKind(p);
    const major = majorPoi(p);
    const t = e.compact ? 0 : pictureBlend(d.zoom, p);
    ctx.save();
    const look = {
      state: known(d.life, p.id) === 'sketched' ? ('sketched' as const) : ('seen' as const),
      been: d.life.been.includes(p.id),
    };
    ctx.globalAlpha = (look.state === 'sketched' ? 0.92 : 1) * e.alpha;
    const base = ctx.globalAlpha;
    if (lit) {
      ctx.strokeStyle = active ? '#f0cf8e' : 'rgba(240,207,142,.55)';
      ctx.lineWidth = active ? 1.4 : 1;
      ctx.beginPath();
      ctx.ellipse(x, y + 3, Math.max(14, w * 0.32), 5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const picture = t > 0 ? portraitOf(kind) : null;
    if (t < 1 || !picture) {
      ctx.globalAlpha = base * (picture ? 1 - t : 1);
      drawPoiMark(ctx, kind, x, y, poiImportance(p) * (major ? 1.2 : 0.85), lit, look);
    }
    if (picture) {
      ctx.globalAlpha = base * t;
      drawPoiFrame(ctx, picture, x, y, w, major, lit, { kind, ...look });
    }
    ctx.globalAlpha = base;
    ctx.fillStyle = '#152b2d';
    ctx.strokeStyle = active ? '#ffe3a0' : '#c7b68a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y + 4, active ? 2.7 : 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private name(ctx: CanvasRenderingContext2D, e: Entry, d: PlaceDraw) {
    const { p, x, label } = e;
    const lit = p.id === d.selected || p.id === d.hover;
    const major = majorPoi(p);
    const sketched = known(d.life, p.id) === 'sketched';
    ctx.save();
    ctx.globalAlpha = e.alpha * (sketched ? 0.7 : 1);
    ctx.font = font(major);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const ribbon = major && !e.compact && pictureBlend(d.zoom, p) > 0.65;
    if (ribbon) {
      ctx.fillStyle = '#17242a';
      ctx.strokeStyle = lit ? '#f5dd9f' : '#ba995c';
      ctx.lineWidth = 1;
      ctx.fillRect(label.x, label.y, label.w, label.h);
      ctx.strokeRect(label.x, label.y, label.w, label.h);
    }
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = 'rgba(3,8,12,.95)';
    ctx.fillStyle = lit ? '#fff0cc' : major ? '#f5dd9f' : '#e1dfcf';
    label.lines.forEach((line, i) => {
      const ly = label.y + 4 + i * 14;
      if (!ribbon) ctx.strokeText(line, x, ly);
      ctx.fillText(line, x, ly);
    });
    ctx.restore();
  }
}
