// Mounts the real-time fight prototype when it is open; PixiJS loads only then, off the game's path.
import { lazy, Suspense } from 'react';
import { useRtOpen } from './open.ts';

const FightScreen = lazy(() =>
  import('./FightScreen.tsx').then((m) => ({ default: m.FightScreen })),
);
// R4.2 spike: ?rt&robes opens the robe sheet (the robe's folds up close) instead
const RobeSheet = lazy(() => import('./RobeSheet.tsx').then((m) => ({ default: m.RobeSheet })));
const robes = typeof location !== 'undefined' && new URLSearchParams(location.search).has('robes');

export function RealtimeDev() {
  const open = useRtOpen((s) => s.open);
  if (!open) return null;
  return <Suspense fallback={null}>{robes ? <RobeSheet /> : <FightScreen />}</Suspense>;
}
