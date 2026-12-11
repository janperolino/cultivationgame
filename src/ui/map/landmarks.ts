// World-map modular landmark renderer: stylized, exaggerated painterly architectural emblems
// drawn above the terrain so settlements can grow, decline, or fall to ruins independently of
// the underlying landscape, with drop-in sprite hooks for painted landmark assets.
import type { WorldLandmark } from '../../core/map/landmarks.ts';
import type { LandmarkState } from '../../core/map/schema.ts';
import { rgba } from '../colors.ts';
import { artArrived } from './art.ts';

const LANDMARK_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../art/map/landmarks/*.webp', {
      eager: true,
      query: '?url',
      import: 'default',
    }),
  ).map(([path, url]) => [path.replace(/^.*\/(.+)\.webp$/, '$1'), url]),
);

const SPRITE_IMGS = new Map<string, HTMLImageElement>();

function spriteFor(landmark: WorldLandmark): HTMLImageElement | null {
  const keys = [
    `${landmark.placeArtKey}-${landmark.state}`,
    landmark.placeArtKey,
    landmark.artKey,
    `landmark-${landmark.silhouette}`,
  ];
  const key = keys.find((k) => LANDMARK_URLS[k]);
  if (!key) return null;
  let img = SPRITE_IMGS.get(key);
  if (!img) {
    img = new Image();
    img.onload = () => artArrived();
    img.src = LANDMARK_URLS[key]!;
    SPRITE_IMGS.set(key, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

const STATE_PALETTE: Record<
  LandmarkState,
  { fill: string; shade: string; roof: string; accent: string; halo: string }
> = {
  thriving: {
    fill: '#3c3124',
    shade: '#1e1915',
    roof: '#d9b46a',
    accent: '#f5c95a',
    halo: '#f5c95a',
  },
  normal: {
    fill: '#2e2720',
    shade: '#171412',
    roof: '#c8a35c',
    accent: '#e2b65a',
    halo: '#d6ab4c',
  },
  declining: {
    fill: '#2b2522',
    shade: '#161312',
    roof: '#8c7656',
    accent: '#a98a5b',
    halo: '#997c52',
  },
  ruined: {
    fill: '#282529',
    shade: '#141316',
    roof: '#6d6770',
    accent: '#8b818c',
    halo: '#7a707c',
  },
  razed: {
    fill: '#201b1a',
    shade: '#110e0e',
    roof: '#524743',
    accent: '#6f5c55',
    halo: '#5b4c46',
  },
};

/** Screen-space radius for a world landmark at zoom k (in px/li). */
export function landmarkScreenRadius(landmark: WorldLandmark, k: number): number {
  const minPx = landmark.tier === 3 ? 21 : landmark.tier === 2 ? 16 : 12;
  const maxPx = landmark.tier === 3 ? 58 : landmark.tier === 2 ? 44 : 34;
  return Math.max(minPx, Math.min(maxPx, landmark.radiusLi * k * 0.42));
}

function drawUpturnedRoof(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  edge: string,
) {
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.62, y);
  ctx.quadraticCurveTo(cx - w * 0.25, y - h * 0.45, cx, y - h);
  ctx.quadraticCurveTo(cx + w * 0.25, y - h * 0.45, cx + w * 0.62, y);
  ctx.quadraticCurveTo(cx, y - h * 0.16, cx - w * 0.62, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.1;
  ctx.stroke();
}

function drawSilhouette(
  ctx: CanvasRenderingContext2D,
  landmark: WorldLandmark,
  r: number,
  dim: number,
) {
  const pal = STATE_PALETTE[landmark.state];
  const ink = rgba('#0b0a09', 0.88 * dim);
  const wallFill = rgba(pal.fill, 0.96 * dim);
  const roofFill = rgba(pal.roof, 0.94 * dim);
  const edge = rgba(pal.accent, 0.82 * dim);
  const broken = landmark.state === 'ruined' || landmark.state === 'razed';

  if (landmark.state === 'razed') {
    // Scorched rubble mound
    ctx.beginPath();
    ctx.ellipse(0, r * 0.12, r * 0.56, r * 0.24, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = wallFill;
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    return;
  }

  switch (landmark.silhouette) {
    case 'river-city': {
      // River bend arc under the city
      ctx.beginPath();
      ctx.moveTo(-r * 0.82, r * 0.36);
      ctx.quadraticCurveTo(0, r * 0.62, r * 0.82, r * 0.28);
      ctx.strokeStyle = rgba('#7fc7d9', 0.55 * dim);
      ctx.lineWidth = Math.max(2, r * 0.14);
      ctx.lineCap = 'round';
      ctx.stroke();
      // Wharf pilings
      ctx.strokeStyle = rgba('#c8a35c', 0.6 * dim);
      ctx.lineWidth = 1.3;
      for (const px of [-0.45, -0.22, 0.08, 0.34]) {
        ctx.beginPath();
        ctx.moveTo(r * px, r * 0.26);
        ctx.lineTo(r * px, r * 0.44);
        ctx.stroke();
      }
      // City wall base
      ctx.fillStyle = wallFill;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.rect(-r * 0.64, -r * 0.04, r * 1.28, r * 0.32);
      ctx.fill();
      ctx.stroke();
      // Flanking watchtowers + central hall
      ctx.fillRect(-r * 0.58, -r * 0.28, r * 0.24, r * 0.26);
      ctx.strokeRect(-r * 0.58, -r * 0.28, r * 0.24, r * 0.26);
      if (!broken) {
        ctx.fillRect(r * 0.34, -r * 0.28, r * 0.24, r * 0.26);
        ctx.strokeRect(r * 0.34, -r * 0.28, r * 0.24, r * 0.26);
        ctx.fillRect(-r * 0.26, -r * 0.44, r * 0.52, r * 0.42);
        ctx.strokeRect(-r * 0.26, -r * 0.44, r * 0.52, r * 0.42);
        drawUpturnedRoof(ctx, -r * 0.46, -r * 0.28, r * 0.34, r * 0.18, roofFill, edge);
        drawUpturnedRoof(ctx, r * 0.46, -r * 0.28, r * 0.34, r * 0.18, roofFill, edge);
        drawUpturnedRoof(ctx, 0, -r * 0.44, r * 0.68, r * 0.28, roofFill, edge);
        drawUpturnedRoof(ctx, 0, -r * 0.68, r * 0.44, r * 0.2, roofFill, edge);
      } else {
        drawUpturnedRoof(ctx, -r * 0.46, -r * 0.28, r * 0.3, r * 0.14, roofFill, edge);
      }
      break;
    }

    case 'walled-city': {
      ctx.fillStyle = wallFill;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.rect(-r * 0.62, -r * 0.06, r * 1.24, r * 0.34);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-r * 0.28, -r * 0.42, r * 0.56, r * 0.38);
      ctx.strokeRect(-r * 0.28, -r * 0.42, r * 0.56, r * 0.38);
      if (!broken) {
        drawUpturnedRoof(ctx, 0, -r * 0.42, r * 0.72, r * 0.26, roofFill, edge);
        drawUpturnedRoof(ctx, 0, -r * 0.64, r * 0.46, r * 0.2, roofFill, edge);
      }
      break;
    }

    case 'fortress':
    case 'wall-bastion': {
      ctx.fillStyle = wallFill;
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.68, r * 0.26);
      ctx.lineTo(-r * 0.54, -r * 0.28);
      ctx.lineTo(-r * 0.24, -r * 0.28);
      ctx.lineTo(-r * 0.24, -r * 0.46);
      ctx.lineTo(r * 0.24, -r * 0.46);
      ctx.lineTo(r * 0.24, -r * 0.28);
      ctx.lineTo(r * 0.54, -r * 0.28);
      ctx.lineTo(r * 0.68, r * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (!broken) {
        drawUpturnedRoof(ctx, 0, -r * 0.46, r * 0.56, r * 0.22, roofFill, edge);
        // Beacon flame tip
        ctx.beginPath();
        ctx.arc(0, -r * 0.75, Math.max(2, r * 0.09), 0, Math.PI * 2);
        ctx.fillStyle = rgba('#e08a6a', 0.9 * dim);
        ctx.fill();
      }
      break;
    }

    case 'sect-peaks': {
      ctx.fillStyle = wallFill;
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.1;
      // Twin spires
      ctx.beginPath();
      ctx.moveTo(-r * 0.66, r * 0.28);
      ctx.lineTo(-r * 0.28, -r * 0.56);
      ctx.lineTo(0, r * 0.06);
      ctx.lineTo(r * 0.3, -r * 0.74);
      ctx.lineTo(r * 0.66, r * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (!broken) {
        drawUpturnedRoof(ctx, r * 0.28, -r * 0.7, r * 0.42, r * 0.2, roofFill, edge);
      }
      // Subtle qi cloud ribbon
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, r * 0.14);
      ctx.quadraticCurveTo(0, r * 0.02, r * 0.58, r * 0.16);
      ctx.strokeStyle = rgba('#7fc7d9', 0.5 * dim);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      break;
    }

    case 'town-gate': {
      ctx.fillStyle = wallFill;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.1;
      ctx.fillRect(-r * 0.46, -r * 0.14, r * 0.92, r * 0.36);
      ctx.strokeRect(-r * 0.46, -r * 0.14, r * 0.92, r * 0.36);
      // Gate arch
      ctx.fillStyle = rgba('#0b0a09', 0.85 * dim);
      ctx.beginPath();
      ctx.arc(0, r * 0.22, r * 0.16, Math.PI, 0);
      ctx.fill();
      if (!broken) {
        drawUpturnedRoof(ctx, 0, -r * 0.14, r * 0.72, r * 0.34, roofFill, edge);
      }
      break;
    }

    case 'village-roofs': {
      ctx.fillStyle = wallFill;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.fillRect(-r * 0.42, -r * 0.04, r * 0.36, r * 0.24);
      ctx.fillRect(r * 0.06, -r * 0.08, r * 0.36, r * 0.28);
      if (!broken) {
        drawUpturnedRoof(ctx, -r * 0.24, -r * 0.04, r * 0.42, r * 0.24, roofFill, edge);
        drawUpturnedRoof(ctx, r * 0.24, -r * 0.08, r * 0.44, r * 0.26, roofFill, edge);
      }
      break;
    }

    case 'secret-realm': {
      ctx.beginPath();
      ctx.arc(0, -r * 0.05, r * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = rgba('#0a1014', 0.88 * dim);
      ctx.fill();
      ctx.strokeStyle = rgba('#7fc7d9', 0.85 * dim);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -r * 0.05, r * 0.22, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(pal.accent, 0.7 * dim);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      break;
    }

    default: {
      // crag-landmark
      ctx.fillStyle = wallFill;
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, r * 0.26);
      ctx.lineTo(-r * 0.16, -r * 0.62);
      ctx.lineTo(r * 0.18, -r * 0.42);
      ctx.lineTo(r * 0.48, r * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
  }
}

/**
 * Draws a world-map modular landmark at screen coordinates (x, y).
 * Automatically uses painted sprite art if present, else draws the stylized architectural emblem.
 */
export function drawWorldLandmark(
  ctx: CanvasRenderingContext2D,
  landmark: WorldLandmark,
  x: number,
  y: number,
  k: number,
  opts: { dim: number; hover: boolean; isHere: boolean },
): void {
  const r = landmarkScreenRadius(landmark, k);
  const pal = STATE_PALETTE[landmark.state];
  const dim = opts.dim;

  ctx.save();
  ctx.translate(x, y);

  // Grounded soft shadow & state halo
  const halo = ctx.createRadialGradient(0, r * 0.14, r * 0.1, 0, r * 0.14, r * 1.15);
  halo.addColorStop(0, rgba(pal.halo, (opts.hover ? 0.42 : 0.22) * dim));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.14, r * 1.15, r * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(0, r * 0.24, r * 0.68, r * 0.26, 0, 0, Math.PI * 2);
  ctx.fillStyle = rgba('#040507', 0.65 * dim);
  ctx.fill();

  // Hover or player-location rim ring
  if (opts.hover || opts.isHere) {
    ctx.beginPath();
    ctx.ellipse(0, r * 0.16, r * 0.86, r * 0.42, 0, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(opts.hover ? '#f5c95a' : '#7fc7d9', 0.85);
    ctx.lineWidth = opts.hover ? 2 : 1.5;
    ctx.stroke();
  }

  const sprite = spriteFor(landmark);
  if (sprite) {
    const w = r * 2.1;
    const h = (w * sprite.naturalHeight) / sprite.naturalWidth;
    ctx.globalAlpha = dim;
    ctx.drawImage(sprite, -w / 2, -h * 0.56, w, h);
    ctx.globalAlpha = 1;
  } else {
    drawSilhouette(ctx, landmark, r, dim);
  }

  // Nested city/POI map badge (double-diamond crest) when this landmark has an interactive local map
  if (landmark.hasCityMap) {
    const bx = r * 0.66;
    const by = -r * 0.56;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#08090c';
    ctx.strokeStyle = rgba('#f5c95a', 0.95 * dim);
    ctx.lineWidth = 1.4;
    ctx.fillRect(-5, -5, 10, 10);
    ctx.strokeRect(-5, -5, 10, 10);
    ctx.fillStyle = rgba('#7fc7d9', 0.95 * dim);
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
  }

  ctx.restore();
}
