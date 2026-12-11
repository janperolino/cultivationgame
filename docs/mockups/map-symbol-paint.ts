/** Cached Canvas paint treatment; shader-like grading confined to the symbol's existing alpha. */
export function prepareSymbol(
  image: CanvasImageSource,
  frame: { x: number; y: number; width: number; height: number },
) {
  const normal = document.createElement('canvas');
  normal.width = Math.round(frame.width);
  normal.height = Math.round(frame.height);
  normal
    .getContext('2d')!
    .drawImage(
      image,
      frame.x,
      frame.y,
      frame.width,
      frame.height,
      0,
      0,
      normal.width,
      normal.height,
    );
  const atlas = document.createElement('canvas');
  atlas.width = normal.width;
  atlas.height = normal.height;
  const g = atlas.getContext('2d')!;
  // Distant landmarks use faded pigment and compressed values, like the terrain chart.
  g.filter = 'saturate(0.22) contrast(0.62) brightness(1.12)';
  g.drawImage(normal, 0, 0);
  g.filter = 'none';
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = 0.38;
  g.fillStyle = '#a69b75';
  g.fillRect(0, 0, atlas.width, atlas.height);
  // Low contrast, deterministic brush flecks: no animated grain and no rectangular texture outside alpha.
  let seed = 731;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 2200; i++) {
    const light = random() > 0.5;
    g.fillStyle = light ? '#e4cf9d' : '#303f42';
    g.globalAlpha = 0.025 + random() * 0.03;
    const x = random() * atlas.width,
      y = random() * atlas.height;
    g.fillRect(x, y, 2 + random() * 14, 1 + random() * 3);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-in';
  const edge = g.createLinearGradient(0, 0, 0, atlas.height);
  edge.addColorStop(0, 'rgba(255,255,255,.82)');
  edge.addColorStop(0.72, 'rgba(255,255,255,.78)');
  edge.addColorStop(1, 'rgba(255,255,255,.35)');
  g.fillStyle = edge;
  g.fillRect(0, 0, atlas.width, atlas.height);
  return { normal, atlas };
}
