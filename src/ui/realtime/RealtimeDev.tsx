// Mounts the real-time fight prototype when it is open; PixiJS loads only then, off the game's path.
import { lazy, Suspense } from 'react';
import { useRtOpen } from './open.ts';

const FightScreen = lazy(() =>
  import('./FightScreen.tsx').then((m) => ({ default: m.FightScreen })),
);

export function RealtimeDev() {
  const open = useRtOpen((s) => s.open);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <FightScreen />
    </Suspense>
  );
}
