/** Canvas frames stay separate from the portrait so art and names can change independently. */
export function drawPoiFrame(
  g: CanvasRenderingContext2D, image: HTMLCanvasElement,
  x: number, anchorY: number, width: number, major: boolean,
  active: boolean,
) {
  const r = width / 2, cy = anchorY - r - 7;
  const diamond = (inset: number) => {
    const q = r - inset;
    g.beginPath(); g.moveTo(x, cy - q); g.lineTo(x + q, cy);
    g.lineTo(x, cy + q); g.lineTo(x - q, cy); g.closePath();
  };
  g.save();
  g.lineJoin = 'miter';
  g.shadowColor = 'rgba(3,9,12,.8)'; g.shadowBlur = major ? 7 : 3; g.shadowOffsetY = 2;
  diamond(0); g.fillStyle = '#231f1c'; g.fill();
  g.shadowColor = 'transparent'; g.shadowOffsetY = 0;
  g.save(); diamond(major ? 6 : 3); g.clip();
  const backing = g.createLinearGradient(x, cy - r, x, cy + r);
  backing.addColorStop(0, '#af9d7c'); backing.addColorStop(1, '#283b40');
  g.fillStyle = backing; g.fillRect(x - r, cy - r, width, width);
  const scale = Math.max(width / image.width, width / image.height);
  const iw = image.width * scale, ih = image.height * scale;
  g.drawImage(image, x - iw / 2, cy - ih / 2, iw, ih);
  g.restore();
  const metal = g.createLinearGradient(x - r, cy - r, x + r, cy + r);
  metal.addColorStop(0, major ? '#fff0b4' : '#b39b7c');
  metal.addColorStop(.35, major ? '#be8437' : '#685143');
  metal.addColorStop(.6, major ? '#f5d68a' : '#a78a65');
  metal.addColorStop(1, major ? '#886022' : '#49382e');
  diamond(1); g.lineWidth = major ? 4 : 2; g.strokeStyle = metal; g.stroke();
  diamond(major ? 6 : 4); g.lineWidth = major ? 1.3 : .7;
  g.strokeStyle = major ? '#f3d88e' : '#b49972'; g.stroke();
  if (major) {
    // Four small geometric corner ornaments, aligned with the diamond rather than the image.
    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      g.save(); g.translate(x, cy); g.rotate(angle);
      g.beginPath(); g.moveTo(0, -r + 6); g.lineTo(6, -r + 14);
      g.lineTo(0, -r + 22); g.lineTo(-6, -r + 14); g.closePath();
      g.strokeStyle = '#e8c77c'; g.lineWidth = 1; g.stroke(); g.restore();
    }
  }
  if (active) {
    diamond(-2); g.strokeStyle = '#fff0b4'; g.lineWidth = 1;
    g.shadowColor = '#dfae54'; g.shadowBlur = 5; g.stroke(); g.shadowColor = 'transparent';
  }
  g.restore();
}
