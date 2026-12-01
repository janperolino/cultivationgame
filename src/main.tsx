import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
import { startSettings } from './ui/settings.ts';
import { startSound } from './ui/sound/index.ts';
import { startStage } from './ui/stage.ts';
import { mapSpikeOpen } from './dev/mapspike/open.ts';
import './ui/theme.css';

// The busy-map spike (plan.md, RS), dev builds only: the import sits behind the DEV check so a
// production build drops it, PixiJS and its workers.
const MapSpike = import.meta.env.DEV
  ? lazy(() => import('./dev/mapspike/MapSpike.tsx').then((m) => ({ default: m.MapSpike })))
  : null;

const root = document.getElementById('root');
if (!root) throw new Error('No #root element');

// Colors, text size and motion go on the page before the first paint.
startSettings();
// The stage's size and zoom follow the window (design.md § UI and screens, The stage).
startStage();
// The sound layer hears the game's moments and follows the screen (S1).
startSound();

createRoot(root).render(
  <StrictMode>
    {MapSpike && mapSpikeOpen ? (
      // The busy-map spike (plan.md, RS) takes the page alone, so the game's own frames don't
      // muddy its readout.
      <div className="stage-frame">
        <div className="stage">
          <Suspense fallback={null}>
            <MapSpike />
          </Suspense>
        </div>
      </div>
    ) : (
      <App />
    )}
  </StrictMode>,
);
