// Standalone art-study model. No game state or save imports.
export const WIDTH = 1536;
export const HEIGHT = 1024;
export interface Point { x: number; y: number }
export interface Road { points: Point[]; width: number }
export interface Building extends Point { id: string; kind: 'home' | 'inn' | 'shrine' | 'granary' | 'well' | 'market'; sprite: number; width: number; radius: number; variant: number }
export interface Field extends Point { width: number; height: number; angle: number; color: number }
export interface Prop extends Point { sprite: number; width: number; variant: number }
export interface Village {
  seed: string; name: string; layout: 'Crossroads' | 'Riverside lane' | 'Three hamlets';
  river: { base: number; phase: number; sway: number; slope: number; width: number };
  bank: number; hub: Point; roads: Road[]; buildings: Building[]; fields: Field[]; props: Prop[];
  bridge: Point; population: number;
}
export function seedHash(seed: string) { let h = 2166136261; for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function randomFrom(seed: string) { let a = seedHash(seed); return () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export function riverX(v: Pick<Village, 'river'>, y: number) { const r = v.river; return r.base + Math.sin(y / 215 + r.phase) * r.sway + (y - 570) * r.slope; }
export function nearestOnSegment(p: Point, a: Point, b: Point): Point { const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1); return { x: a.x + t * dx, y: a.y + t * dy }; }
export function roadAccess(p: Point, roads: Road[]) { let distance = Infinity, point: Point = p; for (const road of roads) for (let i = 1; i < road.points.length; i++) { const q = nearestOnSegment(p, road.points[i - 1]!, road.points[i]!); const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < distance) { distance = d; point = q; } } return { distance, point }; }
export function generateVillage(seedText: string): Village {
  const seed = seedText.trim().slice(0, 80) || 'reedwater';
  const random = randomFrom(seed), bank = random() > .5 ? 1 : -1;
  const river = { base: bank === 1 ? 440 + random() * 125 : 960 + random() * 120, phase: random() * 6.28, sway: 35 + random() * 72, slope: (random() - .5) * .18, width: 32 + random() * 18 };
  const layout = (['Crossroads', 'Riverside lane', 'Three hamlets'] as const)[Math.floor(random() * 3)]!;
  const hub = { x: clamp(riverX({ river }, 610) + bank * (245 + random() * 80), 520, 1050), y: 555 + random() * 110 };
  const bridgeY = hub.y - 30 + random() * 90, bridge = { x: riverX({ river }, bridgeY), y: bridgeY };
  const roads: Road[] = [];
  const add = (points: Point[], width = 13) => roads.push({ points, width });
  const point = (x: number, y: number): Point => ({ x: clamp(x, 210, 1325), y: clamp(y, 315, 925) });
  add([{ x: bridge.x - bank * 120, y: bridgeY + 18 }, bridge, point(hub.x - bank * 90, hub.y + 12), hub, point(hub.x + bank * 245, hub.y + (random() - .5) * 130)], 18);
  if (layout === 'Crossroads') {
    add([point(hub.x - 40, 335), point(hub.x + 28, hub.y - 100), hub, point(hub.x - 25, hub.y + 130), point(hub.x + 65, 925)], 14);
    add([point(hub.x + bank * 180, hub.y - 150), point(hub.x + bank * 115, hub.y + 40), point(hub.x + bank * 165, hub.y + 185)], 10);
  } else if (layout === 'Riverside lane') {
    const lane = [370, 475, 600, 735, 880].map(y => point(riverX({ river }, y) + bank * 155, y));
    add(lane, 15); add([lane[2]!, hub, point(hub.x + bank * 150, hub.y - 125)], 12);
    add([lane[3]!, point(hub.x + bank * 110, 840)], 9);
  } else {
    add([hub, point(hub.x - 105, hub.y - 155), point(hub.x - 210, hub.y - 180)], 12);
    add([hub, point(hub.x + 115, hub.y - 105), point(hub.x + 210, hub.y - 130)], 12);
    add([hub, point(hub.x + 25, hub.y + 145), point(hub.x - 85, hub.y + 220)], 12);
  }
  const namesA = ['Reed', 'Plum', 'Willow', 'Stone', 'Apricot', 'Bamboo', 'Heron', 'Cloud'];
  const namesB = ['water', 'crossing', 'hollow', 'brook', 'rest', 'ford', 'grove', 'bend'];
  const v: Village = { seed, name: `${namesA[Math.floor(random() * namesA.length)]!}${namesB[Math.floor(random() * namesB.length)]!}`, layout, river, bank, hub, roads, buildings: [], fields: [], props: [], bridge, population: 0 };
  function valid(p: Point, radius: number) {
    if (p.x < 260 || p.x > 1280 || p.y < 345 || p.y > 890) return false;
    if (Math.abs(p.x - riverX(v, p.y)) < river.width / 2 + radius + 19) return false;
    if (Math.hypot(p.x - hub.x, (p.y - hub.y) * 1.15) < radius + 30) return false;
    if (roadAccess(p, roads).distance < radius * .65 + 18) return false;
    return !v.buildings.some(b => Math.hypot(b.x - p.x, (b.y - p.y) * 1.1) < b.radius + radius + 8);
  }
  function place(kind: Building['kind'], sprite: number, width: number, preferred?: Point) {
    const radius = width * .37;
    for (let attempt = 0; attempt < 1400; attempt++) {
      const road = roads[Math.floor(random() * roads.length)]!;
      const segment = 1 + Math.floor(random() * (road.points.length - 1));
      const a = road.points[segment - 1]!, b = road.points[segment]!;
      const t = .08 + random() * .84, side = random() > .5 ? 1 : -1, d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const offset = 49 + random() * (layout === 'Three hamlets' ? 55 : 35);
      let p = { x: a.x + (b.x - a.x) * t - (b.y - a.y) / d * offset * side, y: a.y + (b.y - a.y) * t + (b.x - a.x) / d * offset * side };
      if (preferred && attempt < 100) { const angle = random() * Math.PI * 2, r = 50 + random() * 70; p = { x: preferred.x + Math.cos(angle) * r, y: preferred.y + Math.sin(angle) * r }; }
      if (!valid(p, radius)) continue;
      v.buildings.push({ ...p, id: `${seed}:${kind}:${v.buildings.length}`, kind, sprite, width, radius, variant: random() }); return;
    }
  }
  place('inn', 4, 100, hub); place('shrine', 5, 85, { x: hub.x, y: hub.y - 120 }); place('granary', 6, 75, { x: hub.x + bank * 120, y: hub.y + 80 });
  const desired = 34 + Math.floor(random() * 24);
  for (let i = 0; i < desired; i++) place('home', random() > .84 ? 7 : Math.floor(random() * 4), 58 + random() * 16);
  v.buildings.push({ x: hub.x - 19, y: hub.y - 8, id: `${seed}:well`, kind: 'well', sprite: 12, width: 44, radius: 13, variant: random() });
  v.buildings.push({ x: hub.x + 23, y: hub.y + 14, id: `${seed}:market`, kind: 'market', sprite: 13, width: 51, radius: 17, variant: random() });
  for (let i = 0; i < 340; i++) {
    const p = { x: 255 + random() * 1030, y: 365 + random() * 565 }, width = 35 + random() * 42, height = 19 + random() * 25;
    if (Math.abs(p.x - riverX(v, p.y)) < river.width / 2 + width + 8 || roadAccess(p, roads).distance < 40) continue;
    if (v.buildings.some(b => Math.hypot(b.x - p.x, (b.y - p.y) * 1.2) < b.radius + width * .6 + 20)) continue;
    if (v.fields.some(f => Math.hypot(f.x - p.x, (f.y - p.y) * 1.4) < (f.width + width) * .55)) continue;
    v.fields.push({ ...p, width, height, angle: (random() - .5) * .35, color: Math.floor(random() * 5) });
  }
  for (let i = 0; i < 600; i++) {
    const p = { x: 140 + random() * 1260, y: 255 + random() * 700 };
    if (Math.abs(p.x - riverX(v, p.y)) < river.width / 2 + 35 || roadAccess(p, roads).distance < 45) continue;
    if (v.buildings.some(b => Math.hypot(b.x - p.x, b.y - p.y) < b.radius + 45)) continue;
    if (v.fields.some(f => Math.hypot(f.x - p.x, (f.y - p.y) * 1.4) < f.width * .7 + 27)) continue;
    const outer = p.x < 300 || p.x > 1230 || p.y < 380 || p.y > 880;
    if (!outer && random() > .16) continue;
    const sprite = random() > .85 ? 10 : random() > .75 ? 11 : random() > .5 ? 8 : 9;
    v.props.push({ ...p, sprite, width: sprite === 10 ? 65 + random() * 50 : 62 + random() * 58, variant: random() });
  }
  v.population = v.buildings.filter(b => b.kind === 'home').length * 6 + 28;
  return v;
}
