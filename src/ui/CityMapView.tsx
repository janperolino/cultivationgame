// Interactive City / POI Map view (Phase 1: River-Bend City prototype).
// Shares the same pan/zoom/select feel as the World Map: overview shows districts, clicking or
// zooming reveals individual shops & buildings, and clicking a destination opens its existing Room.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  buildPlaceMap,
  discoverPlaceNodes,
  hiddenNodesInDistrict,
  type PlaceDistrict,
  type PlaceMap,
  type PlaceNode,
} from '../core/map/placeMap.ts';
import type { MapPlace, RegionMap } from '../core/map/region.ts';
import type { GameState } from '../core/state.ts';
import type { Act } from './PlaceCounters.tsx';
import type { Door } from './placeDoors.ts';
import { drawCityMap, pickCityAt, type CityHit } from './map/drawCity.ts';
import { clampCamera, lerpCamera, zoomAround, type CameraView } from './map/viewport.ts';
import { canvasDensity, pointIn, stageFactor, useStage } from './stage.ts';

interface Props {
  game: GameState;
  map: RegionMap;
  place: MapPlace;
  doors: readonly Door[];
  hidden?: boolean;
  onOpenDoor: (doorId: string, shopId?: string) => void;
  act: Act;
  say: (t: string) => void;
}

const MAX_K = 3.1;

function minZoomFor(placeMap: PlaceMap, W: number, H: number): number {
  if (!W || !H) return 0.6;
  return Math.max(0.45, Math.min(0.95, Math.min((W - 40) / placeMap.width, (H - 40) / placeMap.height)));
}

export function CityMapView({
  game,
  map,
  place,
  doors,
  hidden = false,
  onOpenDoor,
  act,
  say,
}: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ W: 0, H: 0, dpr: 1 });
  const [view, setView] = useState<CameraView | null>(null);
  const [hover, setHover] = useState<CityHit | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);

  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const anim = useRef<{ from: CameraView; to: CameraView; start: number; dur: number } | null>(null);
  const viewRef = useRef<CameraView | null>(null);

  const placeMap = useMemo(
    () => buildPlaceMap(game, map, place, doors),
    [game, map, place, doors],
  );

  const stageZoom = useStage((s) => s.factor);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el || hidden) return;
    const fit = () => {
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (W <= 0 || H <= 0) return;
      const dpr = canvasDensity();
      if (canvas.current) {
        canvas.current.width = Math.round(W * dpr);
        canvas.current.height = Math.round(H * dpr);
      }
      setSize({ W, H, dpr });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stageZoom, hidden]);

  const minK = placeMap ? minZoomFor(placeMap, size.W, size.H) : 0.6;
  const activeView: CameraView = useMemo(() => {
    if (!placeMap) return { x: 800, y: 500, k: 1 };
    const fallback: CameraView = {
      x: placeMap.defaultCenter[0],
      y: placeMap.defaultCenter[1],
      k: Math.max(minK, Math.min(MAX_K, Math.min(size.W / placeMap.width, size.H / placeMap.height) * 0.96 || placeMap.defaultZoom)),
    };
    return view ?? fallback;
  }, [placeMap, view, minK, size.W, size.H]);

  useEffect(() => {
    viewRef.current = activeView;
  }, [activeView]);

  const clamp = (v: CameraView): CameraView => {
    if (!placeMap) return v;
    return clampCamera(v, [60, 40, placeMap.width - 60, placeMap.height - 40], minK, MAX_K);
  };

  const glideTo = (target: CameraView, dur = 280) => {
    const startView = viewRef.current ?? activeView;
    anim.current = { from: startView, to: clamp(target), start: performance.now(), dur };
    const step = (now: number) => {
      const curAnim = anim.current;
      if (!curAnim) return;
      const raw = Math.min(1, (now - curAnim.start) / curAnim.dur);
      const eased = 1 - Math.pow(1 - raw, 3);
      setView(lerpCamera(curAnim.from, curAnim.to, eased));
      if (raw < 1) requestAnimationFrame(step);
      else anim.current = null;
    };
    requestAnimationFrame(step);
  };

  const revealDistrict = (district: PlaceDistrict) => {
    if (!placeMap) return;
    const found = hiddenNodesInDistrict(placeMap, district.id);
    if (found.length === 0) return;
    const ids = found.map((n) => n.id);
    act((s) => ({ ok: true, state: discoverPlaceNodes(s, place.id, ids) }));
    say(`Discovered in ${district.name}: ${found.map((n) => n.name).join(', ')}`);
  };

  const focusDistrict = (district: PlaceDistrict) => {
    revealDistrict(district);
    glideTo({ x: district.center[0], y: district.center[1], k: district.focusZoom });
  };

  const resetOverview = () => {
    if (!placeMap) return;
    glideTo({
      x: placeMap.defaultCenter[0],
      y: placeMap.defaultCenter[1],
      k: minK,
    });
  };

  // Draw canvas
  useEffect(() => {
    if (hidden || !placeMap || !canvas.current || !size.W || !size.H) return;
    const ctx = canvas.current.getContext('2d');
    if (!ctx) return;
    const id = requestAnimationFrame(() => {
      drawCityMap(
        { ctx, W: size.W, H: size.H, dpr: size.dpr, view: activeView },
        {
          placeMap,
          hoverDistrictId: hover?.kind === 'district' ? hover.district.id : null,
          hoverNodeId: hover?.kind === 'node' ? hover.node.id : null,
        },
      );
    });
    return () => cancelAnimationFrame(id);
  }, [hidden, placeMap, size, activeView, hover]);

  // Wheel zoom
  useEffect(() => {
    const c = canvas.current;
    if (!c || hidden || !placeMap) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      anim.current = null;
      const p = pointIn(e, c);
      setView((cur) => {
        const base = cur ?? viewRef.current ?? activeView;
        return clamp(
          zoomAround(base, size.W, size.H, p.x, p.y, Math.exp(-e.deltaY * 0.0015), minK, MAX_K),
        );
      });
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  });

  const zoomedIn = !!placeMap && activeView.k >= placeMap.districtZoomThreshold * 0.9;
  const focusedDistrict =
    zoomedIn && placeMap
      ? placeMap.districts.reduce<PlaceDistrict | null>((best, d) => {
          if (!best) return d;
          const db = Math.hypot(best.center[0] - activeView.x, best.center[1] - activeView.y);
          const dd = Math.hypot(d.center[0] - activeView.x, d.center[1] - activeView.y);
          return dd < db ? d : best;
        }, null)
      : null;

  useEffect(() => {
    if (hidden || !zoomedIn || !focusedDistrict || !placeMap) return;
    const found = hiddenNodesInDistrict(placeMap, focusedDistrict.id);
    if (found.length === 0) return;
    const ids = found.map((n) => n.id);
    act((s) => ({ ok: true, state: discoverPlaceNodes(s, place.id, ids) }));
    say(`Discovered in ${focusedDistrict.name}: ${found.map((n) => n.name).join(', ')}`);
  }, [hidden, zoomedIn, focusedDistrict, placeMap, place.id, act, say]);

  if (!placeMap) return null;

  const local = (e: { clientX: number; clientY: number }): [number, number] => {
    const p = pointIn(e, canvas.current!);
    return [p.x, p.y];
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    anim.current = null;
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      vx: activeView.x,
      vy: activeView.y,
      moved: false,
    };
    (e.target as Element).setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d) {
      const dx = (e.clientX - d.x) / stageFactor();
      const dy = (e.clientY - d.y) / stageFactor();
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true;
      if (d.moved) {
        setView(clamp({ ...activeView, x: d.vx - dx / activeView.k, y: d.vy - dy / activeView.k }));
      }
      return;
    }
    const [sx, sy] = local(e);
    const hit = pickCityAt(activeView, size.W, size.H, placeMap, sx, sy);
    setHover(hit);
    setTip(hit ? { x: sx, y: sy } : null);
  };

  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const [sx, sy] = local(e);
    const hit = pickCityAt(activeView, size.W, size.H, placeMap, sx, sy);
    if (!hit) return;
    if (hit.kind === 'district') {
      focusDistrict(hit.district);
    } else if (hit.node.state === 'locked') {
      say(`${hit.node.name} is not open to you yet.`);
    } else {
      onOpenDoor(hit.node.doorId, hit.node.shopId);
    }
  };

  const discoveredCount = placeMap.nodes.filter((n) => n.discovered).length;
  const totalCount = placeMap.nodes.length;

  return (
    <div
      className="city-map-stage panel"
      ref={stage}
      style={hidden ? { display: 'none' } : undefined}
    >
      <canvas
        ref={canvas}
        className={`city-map-canvas${hover ? ' is-hit' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={() => {
          setHover(null);
          setTip(null);
        }}
      />

      {/* District & zoom controls */}
      <div className="city-map-bar">
        <button
          type="button"
          className={`city-map-pill${!zoomedIn ? ' is-active' : ''}`}
          onClick={resetOverview}
        >
          Overview <span className="hanzi">全图</span>
        </button>
        {placeMap.districts.map((d) => (
          <button
            key={d.id}
            type="button"
            className={`city-map-pill${focusedDistrict?.id === d.id ? ' is-active' : ''}`}
            onClick={() => focusDistrict(d)}
          >
            {d.name} <span className="hanzi">{d.hanzi}</span>
          </button>
        ))}
        <span className="city-map-found muted">
          {discoveredCount}/{totalCount} spots
        </span>
      </div>

      <div className="map-float map-zoom city-map-zoom">
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => glideTo({ ...activeView, k: activeView.k * 1.45 }, 180)}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => glideTo({ ...activeView, k: activeView.k / 1.45 }, 180)}
        >
          −
        </button>
        <button type="button" className="is-word" onClick={resetOverview}>
          All
        </button>
      </div>

      <div className="city-map-hint muted">
        {zoomedIn
          ? 'Click a shop or hall to enter · Drag to pan · Scroll to zoom out'
          : 'Click a district to zoom in · Drag to pan · Scroll to zoom'}
      </div>

      {tip && hover && (
        <div
          className="map-tip panel city-map-tip"
          style={{
            left: Math.min(tip.x + 14, size.W - 290),
            top: Math.min(tip.y + 14, size.H - 120),
          }}
        >
          {hover.kind === 'district' ? (
            <>
              <b>{hover.district.name}</b> <span className="hanzi">{hover.district.hanzi}</span>
              <p className="muted">{hover.district.sub}</p>
              <p className="city-map-tip-act">Click to zoom in &amp; explore</p>
            </>
          ) : (
            <NodeTip node={hover.node} />
          )}
        </div>
      )}
    </div>
  );
}

function NodeTip({ node }: { node: PlaceNode }) {
  return (
    <>
      <b>{node.name}</b> {node.hanzi && <span className="hanzi">{node.hanzi}</span>}
      <p className="muted">{node.sub}</p>
      {node.npcs.length > 0 && (
        <p className="city-map-tip-npc">
          Here: {node.npcs.slice(0, 3).map((p) => (p.named ? p.label : p.read)).join(', ')}
          {node.npcs.length > 3 ? ` +${node.npcs.length - 3}` : ''}
        </p>
      )}
      <p className="city-map-tip-act">
        {node.state === 'locked'
          ? 'Locked'
          : node.state === 'ruined'
            ? 'In ruins · Click to inspect'
            : 'Click to enter'}
      </p>
    </>
  );
}
