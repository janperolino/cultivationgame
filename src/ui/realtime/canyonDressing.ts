// Deferred scene dressing. Deliberately not connected to the cliff renderer.
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { tierAt, type RtGround } from '../../core/realtime/ground.ts';
import { mulberry32 } from '../../core/rng.ts';

export function createCanyonDressing(
  g: RtGround,
  material: MeshStandardMaterial,
  seed: number,
): Group {
  const dressing = new Group();
  const stones: Matrix4[] = [],
    blades: number[] = [],
    bladeColors: number[] = [];
  const matrix = new Matrix4();
  for (let s = 0; s < 10000; s++) {
    const random = mulberry32(seed + s * 7919);
    const x = (random() * 2 - 1) * g.half,
      y = (random() * 2 - 1) * g.half;
    const h = tierAt(g, x, y);
    const bank =
      Math.max(tierAt(g, x - 3, y), tierAt(g, x + 3, y), tierAt(g, x, y - 3), tierAt(g, x, y + 3)) >
      h + 1.5;
    const meadow = Math.sin(x * 0.33 + Math.sin(y * 0.21)) * Math.sin(y * 0.24 + 1) > 0.3;
    if (!bank && random() > (meadow ? 0.25 : 0.025)) continue;
    const size = 0.1 + random() ** 3 * 0.9;
    matrix.makeRotationY(random() * 6.28);
    matrix.scale(new Vector3(size * (1 + random()), size * 0.65, size));
    matrix.setPosition(x, h + size * 0.18, y);
    stones.push(matrix.clone());
    if (random() < 0.65) {
      for (let b = 0; b < 18; b++) {
        const bx = x + (random() - 0.5) * 1.5,
          by = y + (random() - 0.5) * 1.5;
        const bh = tierAt(g, bx, by);
        if (Math.abs(bh - h) > 0.6) continue;
        const length = 0.45 + random() * 0.8,
          w = 0.025 + random() * 0.035;
        const angle = random() * Math.PI * 2,
          bend = 0.25 + random() * 0.45;
        const dx = Math.cos(angle),
          dy = Math.sin(angle),
          gold = random();
        const vertex = (t: number, side: number) => [
          bx + dx * bend * t * t - dy * w * (1 - t) * side,
          bh + length * (t - t * t * 0.18),
          by + dy * bend * t * t + dx * w * (1 - t) * side,
        ];
        for (let segment = 0; segment < 3; segment++) {
          const t0 = segment / 3,
            t1 = (segment + 1) / 3;
          const a = vertex(t0, -1),
            b = vertex(t0, 1),
            c = vertex(t1, 1),
            d = vertex(t1, -1);
          blades.push(...a, ...b, ...c, ...a, ...c, ...d);
          for (let v = 0; v < 6; v++)
            bladeColors.push(0.25 + gold * 0.18, 0.19 + gold * 0.13, 0.055 + gold * 0.04);
        }
      }
    }
  }
  const pebbleGeometry = new IcosahedronGeometry(1, 0);
  const pebbles = new InstancedMesh(pebbleGeometry, material, stones.length);
  stones.forEach((m, i) => pebbles.setMatrixAt(i, m));
  pebbles.castShadow = pebbles.receiveShadow = true;
  dressing.add(pebbles);
  const grassGeometry = new BufferGeometry();
  grassGeometry.setAttribute('position', new Float32BufferAttribute(blades, 3));
  grassGeometry.setAttribute('color', new Float32BufferAttribute(bladeColors, 3));
  grassGeometry.computeVertexNormals();
  const grass = new Mesh(
    grassGeometry,
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      side: DoubleSide,
      emissive: 0x36301a,
      emissiveIntensity: 0.2,
    }),
  );
  grass.receiveShadow = true;
  dressing.add(grass);

  return dressing;
}
