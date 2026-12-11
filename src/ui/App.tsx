import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { CultivateScreen } from './CultivateScreen.tsx';
import { CreationScreen } from './CreationScreen.tsx';
import { DevConsole } from './dev/DevConsole.tsx';
import { RealtimeDev } from './realtime/RealtimeDev.tsx';
import { useRtOpen } from './realtime/open.ts';
import { RoutineScreen } from './RoutineScreen.tsx';
import { GlassBackground } from './GlassBackground.tsx';
import { ShellHeader } from './ShellHeader.tsx';
import { AbodeMark, ScreenIcon } from './icons.tsx';
import { clearItemTip } from './itemTip.ts';
import { ItemTipLayer } from './ItemTip.tsx';
import { Toasts } from './Toasts.tsx';
import { readyLadders, useScene } from './scene.ts';
import { useNav } from './nav.ts';
import { markMoving } from './moving.ts';
import { reducedMotion, useSettings } from './settings.ts';
import { LATE_GLYPHS, screens, type ScreenId } from './screens.ts';
import { useGame } from './store.ts';
import { placeIndex, setPlaces } from '../core/resolver/knows.ts';
import { screenDot, screenIsNew } from '../core/seen.ts';
import { useBeacons } from './useBeacons.ts';
import { Square } from './Square.tsx';
import { SceneBackdrop } from './SceneBackdrop.tsx';
import { SCENIC_SCREENS } from './sceneScreens.ts';
import { unseenEncounters, useSquare } from './square.ts';
import { useFight } from './fight.ts';
// The go-in store takes a scene's fight back from the Combat screen, so it loads with the shell.
import { useGoIn } from './goin.ts';
import { built } from '../core/guides.ts';
import { GuideLayer } from './GuideLayer.tsx';
import { lookAt } from './guide.ts';

function SlotNotice() {
  const phase = useGame((s) => s.phase);
  const slot = useGame((s) => s.slot);
  const takeOver = useGame((s) => s.takeOver);
  if (phase !== 'busy' && phase !== 'lost') return null;
  return (
    <div className="modal-scrim">
      <section className="panel modal" role="alertdialog" aria-labelledby="slot-notice">
        <h2 id="slot-notice" className="panel-heading">
          {phase === 'busy'
            ? 'This life is open in another tab'
            : 'Another tab took over this life'}
        </h2>
        <p>
          {phase === 'busy'
            ? `Slot ${slot} is being played in another tab. Only one tab plays a slot at a time, so two autosaves never overwrite each other.`
            : 'This tab has stopped and will not save. Its progress up to the last autosave carries on in the other tab.'}
        </p>
        <button type="button" className="button" onClick={() => void takeOver()}>
          {phase === 'busy' ? 'Take over here' : 'Take it back'}
        </button>
      </section>
    </div>
  );
}

/** The two screens that share the cave, between which a change sinks and rises (theme.css). */
const SCENE_PAIR: ReadonlySet<ScreenId> = new Set<ScreenId>(['cultivate', 'routine']);
/**
 * The screens past Cultivate and Routine load on their own, off the first screen's path, and are
 * fetched once the page is idle so the first open never waits.
 */
const SCREENS = {
  BagScreen: () => import('./BagScreen.tsx'),
  CharacterScreen: () => import('./CharacterScreen.tsx'),
  ChronicleScreen: () => import('./ChronicleScreen.tsx'),
  CraftsScreen: () => import('./CraftsScreen.tsx'),
  DwellingScreen: () => import('./DwellingScreen.tsx'),
  CombatScreen: () => import('./CombatScreen.tsx'),
  GoInScreen: () => import('./GoInScreen.tsx'),
  MapScreen: () => import('./MapScreen.tsx'),
  PeopleScreen: () => import('./PeopleScreen.tsx'),
  SettingsScreen: () => import('./SettingsScreen.tsx'),
  TreesScreen: () => import('./TreesScreen.tsx'),
  JournalScreen: () => import('./JournalScreen.tsx'),
};
const BagScreen = lazy(() => SCREENS.BagScreen().then((m) => ({ default: m.BagScreen })));
const CharacterScreen = lazy(() =>
  SCREENS.CharacterScreen().then((m) => ({ default: m.CharacterScreen })),
);
const ChronicleScreen = lazy(() =>
  SCREENS.ChronicleScreen().then((m) => ({ default: m.ChronicleScreen })),
);
const CraftsScreen = lazy(() => SCREENS.CraftsScreen().then((m) => ({ default: m.CraftsScreen })));
const DwellingScreen = lazy(() =>
  SCREENS.DwellingScreen().then((m) => ({ default: m.DwellingScreen })),
);
const CombatScreen = lazy(() => SCREENS.CombatScreen().then((m) => ({ default: m.CombatScreen })));
const GoInScreen = lazy(() => SCREENS.GoInScreen().then((m) => ({ default: m.GoInScreen })));
const MapScreen = lazy(() => SCREENS.MapScreen().then((m) => ({ default: m.MapScreen })));
const PeopleScreen = lazy(() => SCREENS.PeopleScreen().then((m) => ({ default: m.PeopleScreen })));
const SettingsScreen = lazy(() =>
  SCREENS.SettingsScreen().then((m) => ({ default: m.SettingsScreen })),
);
const TreesScreen = lazy(() => SCREENS.TreesScreen().then((m) => ({ default: m.TreesScreen })));
const JournalScreen = lazy(() =>
  SCREENS.JournalScreen().then((m) => ({ default: m.JournalScreen })),
);

/** Kept one array, so the shell doesn't re-render on every tick for a fresh empty list. */
const NO_UNLOCKS: readonly string[] = [];
const LEAVE_MS = 170;
const ENTER_MS = 420;

export function App() {
  const [screen, setScreen] = useState<ScreenId>('cultivate');
  const phase = useGame((s) => s.phase);
  const notice = useGame((s) => s.notice);
  const creating = useGame((s) => s.creating);
  // A life begins at home: once creation closes, Cultivate shows.
  const [wasCreating, setWasCreating] = useState(false);
  if (!!creating !== wasCreating) {
    setWasCreating(!!creating);
    if (!creating) setScreen('cultivate');
  }
  // A breakthrough scene plays on Cultivate's figure, and its panel opens there, wherever either
  // was called from.
  const sceneStarted = useScene((s) => s.play?.started ?? 0);
  const panelOpen = useScene((s) => (s.panel ? `${s.panel.ladder}/${s.panel.lastChance}` : ''));
  const [lastScene, setLastScene] = useState({ started: 0, panel: '' });
  if (sceneStarted !== lastScene.started || panelOpen !== lastScene.panel) {
    setLastScene({ started: sceneStarted, panel: panelOpen });
    if (sceneStarted || panelOpen) setScreen('cultivate');
  }
  // A link on one screen to another (the Character screen's manuals line, say) shows it, from
  // its top.
  const main = useRef<HTMLElement>(null);
  const nav = useNav((s) => s.seq);
  useEffect(() => {
    if (nav === 0) return;
    window.scrollTo(0, 0);
    main.current?.scrollTo(0, 0);
  }, [nav]);
  const [lastNav, setLastNav] = useState(0);
  if (nav !== lastNav) {
    setLastNav(nav);
    const to = useNav.getState().screen;
    if (to) setScreen(to);
  }
  // Between Cultivate and Routine, which stand in the same cave, what the screen we leave shows
  // sinks and fades before the next rises into place (A4, Jan's call); every other change is at
  // once, and so is this one under reduced motion. The rail answers at once either way.
  const [shown, setShown] = useState<ScreenId>('cultivate');
  const [entering, setEntering] = useState(false);
  const reduced = useSettings((s) => reducedMotion(s));
  const glide = SCENE_PAIR.has(screen) && SCENE_PAIR.has(shown) && !reduced;
  if (screen !== shown && !glide) setShown(screen);
  useEffect(() => {
    if (screen === shown) return;
    const t = setTimeout(() => {
      setShown(screen);
      setEntering(true);
    }, LEAVE_MS);
    return () => clearTimeout(t);
  }, [screen, shown]);
  useEffect(() => {
    if (!entering) return;
    const t = setTimeout(() => setEntering(false), ENTER_MS);
    return () => clearTimeout(t);
  }, [entering]);
  const leaving = screen !== shown;
  // A mark on Cultivate in the menu while a breakthrough is ready.
  const ready = useGame((s) => (s.game ? readyLadders(s.game).length > 0 : false));
  const dismissNotice = useGame((s) => s.dismissNotice);

  useEffect(() => {
    void useGame.getState().init();
    const fetchScreens = () => {
      Object.values(SCREENS).forEach((load) => void load());
      void import('./map/art.ts').then((art) => art.prefetchPaintings());
    };
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 2000));
    idle(fetchScreens);
    // What people know of places reads the atlas's index (core/resolver/knows.ts); it loads on its
    // own, after the game, so the first screen never waits for it.
    void import('../content/generated/atlas-index.json').then((index) =>
      setPlaces(placeIndex(index.default)),
    );
  }, []);

  const unlocks = useGame((s) => s.game?.unlocks ?? NO_UNLOCKS);
  // The first seclusion builds the rail a glyph at a time (core/guides.ts): Settings alone at
  // first, then Cultivate and Routine, then the rest after the first minor breakthrough.
  const build = useGame((s) =>
    s.game ? `${built(s.game, 'rail') ? 1 : 0}${built(s.game, 'rail-rest') ? 1 : 0}` : '11',
  );
  const railShows = (id: ScreenId) =>
    build[0] !== '1' ? id === 'settings' : build[1] === '1' || !LATE_GLYPHS.has(id);
  const open = screens.filter((s) => !s.unlock || unlocks.includes(s.unlock));
  const available = open.filter((s) => railShows(s.id));
  // A dot on a menu item while its screen holds something new you haven't opened it on.
  const dots = useGame((s) =>
    s.game
      ? available
          .filter((x) => screenDot(s.game!, x.id))
          .map((x) => x.id)
          .join(',')
      : '',
  ).split(',');
  // A screen just opened glows in the menu, beside its dot, until it is first looked at.
  const fresh = useGame((s) =>
    s.game
      ? available
          .filter((x) => screenIsNew(s.game!, x.id))
          .map((x) => x.id)
          .join(',')
      : '',
  ).split(',');
  // A first time waiting glows its screen's menu button with drifting motes (ui/beacons.ts),
  // over the "new screen" glow.
  const beaconsNow = useBeacons();
  const beaconed = new Set(beaconsNow.map((b) => b.screen));
  // An encounter on the road not yet seen on the Map lights its glyph with the beacons' still glow
  // and a dot (F1), until the Map is looked at.
  const seenEnc = useSquare((s) => s.seen);
  const roadAlert = useGame((s) => (s.game ? unseenEncounters(s.game, seenEnc).length > 0 : false));
  // With no life open, Settings is where you pick or start one.
  const pickScreen = (id: ScreenId) =>
    creating
      ? { id: 'creation', name: 'A New Life', hanzi: '新生' }
      : phase === 'no-slot'
        ? screens.find((s) => s.id === 'settings')!
        : (open.find((s) => s.id === id) ?? open[0]!);
  // What the main column shows, and what the rail lights (ahead of it while a glide runs).
  const current = pickScreen(shown);
  const wanted = pickScreen(screen);

  // Scrolling anywhere (the page, the main column, a list) pauses the looping animations.
  useEffect(() => {
    document.addEventListener('scroll', markMoving, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', markMoving, { capture: true });
  }, []);

  // A fight takes the whole stage, the rail hidden, until you leave it (Fights you play).
  const lifeFights = useGame((s) => !!s.game?.fight);
  const stageFights = useFight((s) => s.fight !== null || s.after !== null);
  // A scene's fight plays inside the go-in screen (P3.9c), never on the Combat screen.
  const sceneFights = useGame((s) => s.game?.fight?.from.kind === 'scene');
  const fighting = (lifeFights || stageFights) && !sceneFights;
  // A scene you went into takes the stage the same way (P3.9), and its leaving card after it.
  const inScene = useGame((s) => !!s.game?.goin);
  const leavingCard = useGoIn((u) => u.leaving !== null);
  const going = !fighting && (inScene || leavingCard);
  const rtOpen = useRtOpen((s) => s.open);

  // Opening a screen clears its dot, and so does something new arriving while it is open.
  const here = phase === 'playing' && !creating ? current.id : null;
  const hereNow = fighting || going ? null : here;
  useEffect(() => {
    useNav.setState({ here: hereNow as ScreenId | null });
  }, [hereNow]);
  const hereDot = here !== null && dots.includes(here);
  useEffect(() => {
    if (here) useGame.getState().openScreen(here);
  }, [here, hereDot]);
  // The guides fire where their feature lives (ui/guide.ts).
  useEffect(() => lookAt({ screen: fighting ? 'fight' : current.id }), [fighting, current.id]);
  // A hovered item's card goes with the screen it was on.
  useEffect(() => clearItemTip(), [current.id]);

  return (
    <>
      <GlassBackground />
      <div className="stage-frame">
        <div className="stage">
          {fighting && phase === 'playing' && (
            <div className="shell is-fight">
              <main className="main fight-main">
                <Suspense fallback={null}>
                  <CombatScreen />
                </Suspense>
              </main>
            </div>
          )}
          {going && phase === 'playing' && (
            <div className="shell is-goin">
              <Suspense fallback={null}>
                <GoInScreen />
              </Suspense>
            </div>
          )}
          {phase === 'playing' && !creating && !rtOpen && <GuideLayer />}
          {!rtOpen && <ItemTipLayer />}
          <div
            className={`shell is-${current.id}${SCENIC_SCREENS.has(current.id) ? ' is-scenic' : ''}`}
            hidden={(fighting || going) && phase === 'playing'}
          >
            <nav id="side-menu" className="side-rail" aria-label="Screens">
              <div className="rail-mark" aria-hidden="true">
                <AbodeMark />
              </div>
              <ul>
                {available.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className={`rail-item${s.id === wanted.id ? ' is-active' : ''}${beaconed.has(s.id) ? ' is-beacon' : s.id === 'world' && roadAlert && s.id !== wanted.id ? ' is-alert' : fresh.includes(s.id) && s.id !== wanted.id ? ' is-new' : ''}`}
                      aria-current={s.id === wanted.id ? 'page' : undefined}
                      aria-label={s.name}
                      onClick={() => setScreen(s.id)}
                    >
                      <ScreenIcon id={s.id} />
                      {s.id === 'cultivate' && ready && (
                        <span
                          className="menu-mark"
                          role="img"
                          aria-label="a breakthrough is ready"
                        />
                      )}
                      {s.id === 'world' && roadAlert && s.id !== wanted.id && (
                        <span
                          className="menu-mark is-alert"
                          role="img"
                          aria-label="something on the road"
                        />
                      )}
                      {dots.includes(s.id) && s.id !== wanted.id && (
                        <span className="menu-mark is-new" role="img" aria-label="something new" />
                      )}
                      <span className="rail-tip" aria-hidden="true">
                        {s.name} <span className="hanzi">{s.hanzi}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="main-column">
              {SCENIC_SCREENS.has(current.id) && <SceneBackdrop screen={current.id} />}
              {build[0] === '1' && <ShellHeader purse={current.id !== 'cultivate'} />}
              <main
                className={`main${leaving ? ' is-leaving' : ''}${entering ? ' is-entering' : ''}`}
                ref={main}
              >
                {current.id !== 'cultivate' &&
                  current.id !== 'routine' &&
                  current.id !== 'world' && (
                    <h1 className="screen-title">
                      {current.name} <span className="hanzi">{current.hanzi}</span>
                    </h1>
                  )}
                {notice && (
                  <section className="panel notice" role="status">
                    <p>{notice}</p>
                    <button type="button" className="button" onClick={dismissNotice}>
                      Dismiss
                    </button>
                  </section>
                )}
                {phase === 'loading' && <p className="muted">Opening your abode…</p>}
                {creating && <CreationScreen />}
                {phase === 'no-slot' && !creating && (
                  <p className="muted">No life is open. Start one or pick a slot below.</p>
                )}
                {phase !== 'loading' && current.id === 'cultivate' && <CultivateScreen />}
                {phase !== 'loading' && current.id === 'routine' && <RoutineScreen />}
                <Suspense fallback={null}>
                  {phase !== 'loading' && current.id === 'world' && <MapScreen />}
                  {phase !== 'loading' && current.id === 'trees' && <TreesScreen />}
                  {phase !== 'loading' && current.id === 'crafts' && <CraftsScreen />}
                  {phase !== 'loading' && current.id === 'dwelling' && <DwellingScreen />}
                  {phase !== 'loading' && current.id === 'bag' && <BagScreen />}
                  {phase !== 'loading' && current.id === 'character' && <CharacterScreen />}
                  {phase !== 'loading' && current.id === 'people' && <PeopleScreen />}
                  {phase !== 'loading' && current.id === 'chronicle' && <ChronicleScreen />}
                  {phase !== 'loading' && current.id === 'settings' && <SettingsScreen />}
                  {phase !== 'loading' && current.id === 'journal' && <JournalScreen />}
                </Suspense>
              </main>
              {/* A card or an encounter read in the square, over Cultivate and the World (F1). */}
              {here !== null && (current.id === 'cultivate' || current.id === 'world') && (
                <Square />
              )}
            </div>

            {!rtOpen && <Toasts />}
            <SlotNotice />
            {import.meta.env.DEV && <DevConsole />}
          </div>
          {/* The real-time prototype opens on ?rt in every build, so friends can try it (Jan). */}
          <RealtimeDev />
        </div>
      </div>
    </>
  );
}
