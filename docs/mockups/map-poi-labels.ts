/** One name position for every map treatment, measured before collision placement. */
export function poiLabel(
  name: string, x: number, anchorY: number, major: boolean,
  measure: (text: string) => number,
) {
  const maxWidth = major ? 160 : 126;
  const lines: string[] = [];
  let line = '';
  for (const word of name.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > maxWidth) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  const w = Math.max(...lines.map(measure), 1) + 14;
  return { x: x - w / 2, y: anchorY + 12, w, h: lines.length * 14 + 8, lines };
}
