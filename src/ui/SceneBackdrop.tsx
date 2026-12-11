import { CaveBackdrop } from './CaveBackdrop.tsx';

// A screen's painted scene (see sceneScreens.ts), with its scrim over it.
export function SceneBackdrop({ screen }: { screen: string }) {
  return (
    <div className={`scene-backdrop is-${screen}`} aria-hidden="true">
      {screen === 'character' ? <CaveBackdrop /> : <div className="scene-painting" />}
      <div className="scene-scrim" />
    </div>
  );
}
