// Canvas renderer and hit-tester for nested City / POI Maps (Phase 1: River-Bend City).
// Zoom-reveal transition (1A): overview shows district emblems & city geography; zooming in
// smoothly reveals individual destinations, notable shops, NPC presences, and local discoveries.
import type { PlaceDistrict, PlaceMap, PlaceNode } from '../../core/map/placeMap.ts';
import { smoothstep } from '../../core/map/geometry.ts';
import type { BuildingKind } from '../../content/map/placeMaps.ts';
import { rgba } from '../colors.ts';
import {
  type CameraView,
  type LabelCandidate,
  placeLabels,
  roundRect,
  toScreen,
  toWorld,
} from './viewport.ts';

export interface CityFrame {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  dpr: number;
  view: CameraView;
}

export interface CityScene {
  placeMap: PlaceMap;
  hoverDistrictId: string | null;
  hoverNodeId: string | null;
}

export type CityHit =
  | { kind: 'node'; node: PlaceNode }
  | { kind: 'district'; district: PlaceDistrict };

const C = {
  ground: '#12100e',
  warmGlow: '#241c13',
  hillBase: '#211c17',
  hillRidge: '#3b3024',
  riverDeep: '#0d222b',
  riverShallow: '#163844',
  riverFoam: '#7fc7d9',
  wall: '#574a3a',
  wallEdge: '#c8a35c',
  roadCase: '#0b0908',
  roadCore: '#3a3025',
  plaza: '#241e18',
  text: '#e9e5da',
  gold: '#d9b46a',
  brightGold: '#f5c95a',
  qi: '#7fc7d9',
  warn: '#e08a6a',
};

function pointInPoly(px: number, py: number, poly: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  pts: readonly (readonly [number, number])[],
  closed = true,
) {
  if (pts.length === 0) return;
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  if (closed) ctx.closePath();
}

function drawBuildingIcon(
  ctx: CanvasRenderingContext2D,
  kind: BuildingKind,
  x: number,
  y: number,
  r: number,
  fill: string,
  roof: string,
  edge: string,
  ruined: boolean,
) {
  ctx.save();
  ctx.translate(x, y);

  // Ground shadow
  ctx.beginPath();
  ctx.ellipse(0, r * 0.34, r * 0.85, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(4,5,7,0.62)';
  ctx.fill();

  ctx.lineWidth = 1.3;
  ctx.strokeStyle = edge;
  ctx.fillStyle = fill;

  switch (kind) {
    case 'warehouse':
    case 'caravan': {
      ctx.fillRect(-r * 0.68, -r * 0.14, r * 1.36, r * 0.44);
      ctx.strokeRect(-r * 0.68, -r * 0.14, r * 1.36, r * 0.44);
      ctx.beginPath();
      ctx.moveTo(-r * 0.82, -r * 0.14);
      ctx.lineTo(0, -r * 0.62);
      ctx.lineTo(r * 0.82, -r * 0.14);
      ctx.closePath();
      ctx.fillStyle = roof;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'stall':
    case 'small-shops': {
      const count = kind === 'small-shops' ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const ox = count === 2 ? (i === 0 ? -r * 0.32 : r * 0.32) : 0;
        const w = count === 2 ? r * 0.46 : r * 0.96;
        ctx.fillStyle = fill;
        ctx.fillRect(ox - w * 0.42, -r * 0.08, w * 0.84, r * 0.36);
        ctx.beginPath();
        ctx.moveTo(ox - w * 0.56, -r * 0.08);
        ctx.lineTo(ox - w * 0.36, -r * 0.42);
        ctx.lineTo(ox + w * 0.36, -r * 0.42);
        ctx.lineTo(ox + w * 0.56, -r * 0.08);
        ctx.closePath();
        ctx.fillStyle = roof;
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'teahouse':
    case 'inn':
    case 'pavilion':
    case 'hall': {
      // Multi-tier xianxia hall / pavilion
      ctx.fillRect(-r * 0.54, -r * 0.18, r * 1.08, r * 0.48);
      ctx.strokeRect(-r * 0.54, -r * 0.18, r * 1.08, r * 0.48);
      for (const [ry, rw, rh] of [
        [-r * 0.18, r * 1.48, r * 0.28],
        [-r * 0.48, r * 1.02, r * 0.26],
      ] as const) {
        if (ruined && ry < -r * 0.3) continue;
        ctx.beginPath();
        ctx.moveTo(-rw * 0.55, ry);
        ctx.quadraticCurveTo(-rw * 0.2, ry - rh * 0.5, 0, ry - rh);
        ctx.quadraticCurveTo(rw * 0.2, ry - rh * 0.5, rw * 0.55, ry);
        ctx.closePath();
        ctx.fillStyle = roof;
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'alchemy':
    case 'refiner':
    case 'talisman': {
      ctx.fillRect(-r * 0.48, -r * 0.2, r * 0.96, r * 0.5);
      ctx.strokeRect(-r * 0.48, -r * 0.2, r * 0.96, r * 0.5);
      ctx.beginPath();
      ctx.moveTo(-r * 0.68, -r * 0.2);
      ctx.quadraticCurveTo(0, -r * 0.72, r * 0.68, -r * 0.2);
      ctx.closePath();
      ctx.fillStyle = roof;
      ctx.fill();
      ctx.stroke();
      if (!ruined) {
        ctx.beginPath();
        ctx.arc(0, r * 0.04, r * 0.14, 0, Math.PI * 2);
        ctx.fillStyle = kind === 'alchemy' ? C.qi : kind === 'refiner' ? C.warn : C.brightGold;
        ctx.fill();
      }
      break;
    }

    case 'courtyard':
    case 'yard':
    case 'fields': {
      ctx.fillRect(-r * 0.64, -r * 0.36, r * 1.28, r * 0.66);
      ctx.strokeRect(-r * 0.64, -r * 0.36, r * 1.28, r * 0.66);
      ctx.fillStyle = roof;
      ctx.fillRect(-r * 0.56, -r * 0.36, r * 1.12, r * 0.18);
      ctx.strokeRect(-r * 0.56, -r * 0.36, r * 1.12, r * 0.18);
      break;
    }

    default: {
      // shop, changer, board, gatehouse, black-market
      ctx.fillRect(-r * 0.46, -r * 0.16, r * 0.92, r * 0.46);
      ctx.strokeRect(-r * 0.46, -r * 0.16, r * 0.92, r * 0.46);
      ctx.beginPath();
      ctx.moveTo(-r * 0.64, -r * 0.16);
      ctx.lineTo(0, -r * 0.58);
      ctx.lineTo(r * 0.64, -r * 0.16);
      ctx.closePath();
      ctx.fillStyle = roof;
      ctx.fill();
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

/** Draws the entire interactive city / POI map onto the canvas. */
export function drawCityMap(f: CityFrame, s: CityScene): void {
  const { ctx, W, H, dpr, view } = f;
  const { placeMap, hoverDistrictId, hoverNodeId } = s;
  const k = view.k;
  const at = (p: readonly [number, number]) => toScreen(view, W, H, p);

  const onScreen = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const inCity = () =>
    ctx.setTransform(
      k * dpr,
      0,
      0,
      k * dpr,
      (W / 2 - view.x * k) * dpr,
      (H / 2 - view.y * k) * dpr,
    );

  // Backdrop ground
  onScreen();
  ctx.fillStyle = C.ground;
  ctx.fillRect(0, 0, W, H);
  const bgGlow = ctx.createRadialGradient(W * 0.5, H * 0.48, 40, W * 0.5, H * 0.48, Math.max(W, H) * 0.65);
  bgGlow.addColorStop(0, C.warmGlow);
  bgGlow.addColorStop(1, C.ground);
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, W, H);

  // World-space geography features
  inCity();

  // Subtle city ground border
  ctx.strokeStyle = 'rgba(217,180,106,0.12)';
  ctx.lineWidth = 2 / k;
  ctx.strokeRect(0, 0, placeMap.width, placeMap.height);

  // Hills first
  for (const feat of placeMap.features) {
    if (feat.kind !== 'hill') continue;
    drawPolygon(ctx, feat.pts, true);
    ctx.fillStyle = C.hillBase;
    ctx.fill();
    ctx.strokeStyle = rgba(C.hillRidge, 0.8);
    ctx.lineWidth = 2 / k;
    ctx.stroke();
  }

  // River bend
  for (const feat of placeMap.features) {
    if (feat.kind !== 'river') continue;
    drawPolygon(ctx, feat.pts, true);
    ctx.fillStyle = C.riverDeep;
    ctx.fill();
    // Lighter bank edge
    ctx.beginPath();
    feat.pts.slice(0, 7).forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.strokeStyle = C.riverShallow;
    ctx.lineWidth = 28;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = rgba(C.riverFoam, 0.25);
    ctx.lineWidth = 2.5 / k;
    ctx.stroke();
  }

  // Plazas
  for (const feat of placeMap.features) {
    if (feat.kind !== 'plaza') continue;
    drawPolygon(ctx, feat.pts, true);
    ctx.fillStyle = C.plaza;
    ctx.fill();
    ctx.strokeStyle = 'rgba(217,180,106,0.16)';
    ctx.lineWidth = 1.5 / k;
    ctx.stroke();
  }

  // Wharves
  for (const feat of placeMap.features) {
    if (feat.kind !== 'wharf') continue;
    drawPolygon(ctx, feat.pts, false);
    ctx.strokeStyle = '#6f5538';
    ctx.lineWidth = feat.width ?? 10;
    ctx.lineCap = 'butt';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(217,180,106,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Roads
  for (const feat of placeMap.features) {
    if (feat.kind !== 'road') continue;
    drawPolygon(ctx, feat.pts, false);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = C.roadCase;
    ctx.lineWidth = (feat.width ?? 10) + 5;
    ctx.stroke();
    ctx.strokeStyle = C.roadCore;
    ctx.lineWidth = feat.width ?? 10;
    ctx.stroke();
  }

  // City walls
  for (const feat of placeMap.features) {
    if (feat.kind !== 'wall') continue;
    drawPolygon(ctx, feat.pts, feat.closed ?? true);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = C.roadCase;
    ctx.lineWidth = (feat.width ?? 8) + 4;
    ctx.stroke();
    ctx.strokeStyle = C.wall;
    ctx.lineWidth = feat.width ?? 8;
    ctx.stroke();
    ctx.strokeStyle = rgba(C.wallEdge, 0.4);
    ctx.lineWidth = 1.4 / k;
    ctx.stroke();
  }

  // March beacons
  for (const feat of placeMap.features) {
    if (feat.kind !== 'beacon' || feat.pts.length === 0) continue;
    const [bx, by] = feat.pts[0]!;
    const g = ctx.createRadialGradient(bx, by, 2, bx, by, 26);
    g.addColorStop(0, 'rgba(224,138,106,0.55)');
    g.addColorStop(1, 'rgba(224,138,106,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = C.warn;
    ctx.fill();
  }

  // District washes
  const th = placeMap.districtZoomThreshold;
  const detailAlpha = smoothstep(th * 0.82, th * 1.18, k);
  const overviewAlpha = 1 - detailAlpha;

  for (const d of placeMap.districts) {
    const hovered = hoverDistrictId === d.id;
    drawPolygon(ctx, d.polygon, true);
    ctx.fillStyle = rgba(d.accent, hovered ? 0.14 : 0.055);
    ctx.fill();
    ctx.save();
    ctx.setLineDash([6 / k, 6 / k]);
    ctx.strokeStyle = rgba(d.accent, hovered ? 0.65 : 0.25);
    ctx.lineWidth = (hovered ? 2 : 1.2) / k;
    ctx.stroke();
    ctx.restore();
  }

  onScreen();

  // Zoom-reveal Layer A: District overview emblems
  if (overviewAlpha > 0.02) {
    ctx.save();
    for (const d of placeMap.districts) {
      const [dx, dy] = at(d.center);
      const hovered = hoverDistrictId === d.id;
      const distNodes = placeMap.nodes.filter((n) => n.districtId === d.id && n.discovered);
      const npcCount = new Set(distNodes.flatMap((n) => n.npcs.map((p) => p.id))).size;
      const hiddenLeft = placeMap.nodes.filter((n) => n.districtId === d.id && !n.discovered).length;

      ctx.globalAlpha = overviewAlpha;
      // Soft halo
      const halo = ctx.createRadialGradient(dx, dy, 8, dx, dy, 68);
      halo.addColorStop(0, rgba(d.accent, hovered ? 0.3 : 0.14));
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(dx, dy, 68, 0, Math.PI * 2);
      ctx.fill();

      // Emblem plaque
      const pw = Math.max(158, 170);
      const ph = 54;
      roundRect(ctx, dx - pw / 2, dy - ph / 2, pw, ph, 5);
      ctx.fillStyle = 'rgba(10,10,12,0.9)';
      ctx.fill();
      ctx.strokeStyle = rgba(hovered ? C.brightGold : d.accent, hovered ? 0.95 : 0.6);
      ctx.lineWidth = hovered ? 1.8 : 1.2;
      ctx.stroke();

      // District name & hanzi
      ctx.textAlign = 'center';
      ctx.font = "600 15px 'Cormorant Garamond', Georgia, serif";
      ctx.fillStyle = C.text;
      ctx.fillText(d.name, dx, dy - 6);

      ctx.font = "12px 'Ma Shan Zheng', KaiTi, serif";
      ctx.fillStyle = rgba(d.accent, 0.95);
      const meta = `${d.hanzi} · ${distNodes.length} places${npcCount > 0 ? ` · ${npcCount} here` : ''}${hiddenLeft > 0 ? ' · ?' : ''}`;
      ctx.fillText(meta, dx, dy + 14);
    }
    ctx.restore();
  }

  // Zoom-reveal Layer B: Individual destinations & shops
  const labels: LabelCandidate[] = [];
  if (detailAlpha > 0.02) {
    ctx.save();
    for (const node of placeMap.nodes) {
      if (!node.discovered && node.revealBy.kind !== 'rumor') continue;
      const [nx, ny] = at([node.x, node.y]);
      if (nx < -80 || ny < -80 || nx > W + 80 || ny > H + 80) continue;

      const hovered = hoverNodeId === node.id;
      const r = (node.tier === 'landmark' ? 22 : 17) * (hovered ? 1.12 : 1);
      ctx.globalAlpha = detailAlpha * (node.state === 'locked' ? 0.5 : 1);

      if (!node.discovered) {
        // Unrevealed rumor node
        ctx.beginPath();
        ctx.arc(nx, ny, r * 0.9, 0, Math.PI * 2);
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = rgba(C.qi, 0.55);
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = "13px 'Ma Shan Zheng', KaiTi, serif";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = rgba(C.qi, 0.85);
        ctx.fillText('秘', nx, ny);
        ctx.textBaseline = 'alphabetic';
        continue;
      }

      if (hovered) {
        ctx.beginPath();
        ctx.ellipse(nx, ny + r * 0.14, r * 1.15, r * 0.64, 0, 0, Math.PI * 2);
        ctx.strokeStyle = C.brightGold;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      const fill =
        node.state === 'ruined'
          ? '#242226'
          : node.state === 'declining'
            ? '#2a241f'
            : '#2c251e';
      const roof =
        node.state === 'ruined'
          ? '#5e5862'
          : node.state === 'declining'
            ? '#8b7355'
            : node.tier === 'landmark'
              ? '#d9b46a'
              : '#b48f50';
      const edge = hovered ? C.brightGold : node.tier === 'landmark' ? '#f0d592' : '#9f8252';

      drawBuildingIcon(
        ctx,
        node.buildingKind,
        nx,
        ny,
        r,
        fill,
        roof,
        edge,
        node.state === 'ruined',
      );

      // Seal badge
      ctx.fillStyle = 'rgba(8,9,12,0.92)';
      ctx.strokeStyle = rgba(node.tier === 'landmark' ? C.gold : C.text, 0.72);
      ctx.lineWidth = 1;
      roundRect(ctx, nx - r - 6, ny - r * 0.5, 16, 16, 3);
      ctx.fill();
      ctx.stroke();
      ctx.font = "11px 'Ma Shan Zheng', KaiTi, serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = node.tier === 'landmark' ? C.gold : C.text;
      ctx.fillText(node.seal, nx - r + 2, ny - r * 0.5 + 8.5);
      ctx.textBaseline = 'alphabetic';

      // NPC presence pip
      if (node.npcs.length > 0) {
        ctx.beginPath();
        ctx.arc(nx + r * 0.78, ny - r * 0.52, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#08090c';
        ctx.fill();
        ctx.strokeStyle = C.qi;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.font = '600 9px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = C.qi;
        ctx.fillText(String(node.npcs.length), nx + r * 0.78, ny - r * 0.52 + 0.5);
        ctx.textBaseline = 'alphabetic';
      }

      // Queue non-overlapping label
      const font = `${node.tier === 'landmark' ? '600 13px' : '500 11.5px'} Inter, sans-serif`;
      ctx.font = font;
      const w = ctx.measureText(node.name).width;
      const ly = ny + r * 0.75 + 11;
      const pri = hovered ? 100 : node.tier === 'landmark' ? 80 : 50;
      labels.push({
        pri,
        x: nx - w / 2,
        y: ly - 10,
        w,
        h: 14,
        draw: () => {
          ctx.save();
          ctx.globalAlpha = detailAlpha;
          ctx.font = font;
          ctx.textAlign = 'center';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(4,5,7,0.88)';
          ctx.strokeText(node.name, nx, ly);
          ctx.fillStyle = hovered ? C.brightGold : node.state === 'ruined' ? '#9c969f' : C.text;
          ctx.fillText(node.name, nx, ly);
          ctx.restore();
        },
      });
    }
    placeLabels(labels);
    ctx.restore();
  }

  // Subtle screen-edge vignette so the city canvas frames into the obsidian stage
  onScreen();
  const vig = ctx.createRadialGradient(
    W * 0.5,
    H * 0.5,
    Math.min(W, H) * 0.35,
    W * 0.5,
    H * 0.5,
    Math.max(W, H) * 0.72,
  );
  vig.addColorStop(0, 'rgba(4,5,7,0)');
  vig.addColorStop(1, 'rgba(4,5,7,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

/** Hit-tests destinations (when zoomed in) or districts (at overview or background). */
export function pickCityAt(
  view: CameraView,
  W: number,
  H: number,
  placeMap: PlaceMap,
  sx: number,
  sy: number,
): CityHit | null {
  const showNodes = view.k >= placeMap.districtZoomThreshold * 0.9;
  if (showNodes) {
    let best: PlaceNode | null = null;
    let bd = Infinity;
    for (const node of placeMap.nodes) {
      if (!node.discovered) continue;
      const [nx, ny] = toScreen(view, W, H, [node.x, node.y]);
      const d = Math.hypot(nx - sx, ny - sy);
      const reach = node.tier === 'landmark' ? 30 : 25;
      if (d < reach && d < bd) {
        bd = d;
        best = node;
      }
    }
    if (best) return { kind: 'node', node: best };
  }

  // Check district emblems / polygons
  const [wx, wy] = toWorld(view, W, H, sx, sy);
  for (const d of placeMap.districts) {
    const [dx, dy] = toScreen(view, W, H, d.center);
    if (!showNodes && Math.abs(sx - dx) <= 88 && Math.abs(sy - dy) <= 30) {
      return { kind: 'district', district: d };
    }
    if (pointInPoly(wx, wy, d.polygon)) {
      return { kind: 'district', district: d };
    }
  }
  return null;
}
