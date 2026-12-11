/** Removable screen-space grounding. Samples the actual painted ground; never edits terrain. */
export function drawGroundedSymbol(
  g: CanvasRenderingContext2D,
  stamp: HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number,
  dpr: number,
  strength: number,
) {
  const left = x - w / 2, top = y - h + 3;
  const ground = document.createElement('canvas');
  ground.width = stamp.width;
  ground.height = stamp.height;
  const bg = ground.getContext('2d')!;
  // Includes the current zoom's terrain and fog, so the contact area shares their atmosphere.
  bg.drawImage(g.canvas, left * dpr, top * dpr, w * dpr, h * dpr,
    0, 0, ground.width, ground.height);

  // Local reflected colour, confined to existing architecture alpha.
  const sg = stamp.getContext('2d')!;
  sg.globalCompositeOperation = 'source-atop';
  sg.globalAlpha = 0.19 * strength;
  sg.drawImage(ground, 0, 0);
  sg.globalAlpha = 1;
  sg.globalCompositeOperation = 'source-over';

  g.save();
  // Broad contact shadow stays on the ground, rather than outlining every roof.
  g.translate(x + w * 0.025, y - h * 0.065);
  g.scale(w * 0.49, h * 0.14);
  const shadow = g.createRadialGradient(0, 0, 0.12, 0, 0, 1);
  shadow.addColorStop(0, `rgba(20,32,29,${0.25 * strength})`);
  shadow.addColorStop(0.6, `rgba(20,32,29,${0.12 * strength})`);
  shadow.addColorStop(1, 'rgba(20,32,29,0)');
  g.fillStyle = shadow;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
  g.drawImage(stamp, left, top, w, h);

  // Irregular foreground edge exposes actual terrain, not a pasted grass/rock pedestal.
  const mask = document.createElement('canvas');
  mask.width = ground.width;
  mask.height = ground.height;
  const mg = mask.getContext('2d')!;
  const edge = [0.91, 0.86, 0.9, 0.82, 0.88, 0.94, 0.91, 0.85, 0.89, 0.8, 0.87, 0.92, 0.88];
  mg.beginPath();
  mg.moveTo(0, mask.height);
  edge.forEach((v, i) => mg.lineTo(i / (edge.length - 1) * mask.width, v * mask.height));
  mg.lineTo(mask.width, mask.height);
  mg.closePath();
  mg.fillStyle = '#fff';
  mg.filter = `blur(${Math.max(1, h * dpr * 0.018)}px)`;
  mg.fill();
  bg.globalCompositeOperation = 'destination-in';
  bg.drawImage(mask, 0, 0);
  g.save();
  g.globalAlpha *= strength;
  g.drawImage(ground, left, top, w, h);
  g.restore();
}
