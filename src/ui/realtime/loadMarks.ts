/**
 * A step of the fight's load, timed: a performance mark named `rt:<step>`, which the browser's own Performance panel
 * shows and the capture tool reads (`--eval "performance.getEntriesByType('mark').map((m) => [m.name, m.startTime])"`),
 * so where a slow load goes is measured, not guessed.
 */
export function loadMark(step: string) {
  performance.mark(`rt:${step}`);
}
