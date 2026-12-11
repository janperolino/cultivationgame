# Looking at the game: the capture tool

To see your own work (how a page looks, whether something moves, what the page says), use `tools/capture.mjs`, not the app's preview pane. The pane runs throttled whenever it isn't on Jan's screen, and he keeps switching away: its animation frames slow down and its screenshots come back stale. The capture tool runs its own headless Chromium, which is never hidden. Only frame-rate measuring still needs the game in Jan's own visible window (below).

## Look at a page

```powershell
npm run capture -- --url "?rt&f3d&vfx"
```

It opens the page at the 1920×1080 stage, waits until it is ready, then takes 4 PNG frames over 2 seconds and puts them side by side in one picture, `<name>-strip.png` (left to right, top to bottom). It prints every file's absolute path and the time it was taken: look at them with the Read tool (the strip first: one picture, the motion in it). It also prints the page's errors (page errors, console errors, failed requests and HTTP errors), or "no errors on the page".

```powershell
npm run capture -- --url "?rt&f3d&vfx" --frames 1 --seconds 0
```

One still, straight away.

```powershell
npm run capture -- --url "?rt&f3d&foes=8&allies=7&fight" --step --frames 6 --seconds 1 --do "key:1" --eval "window.rtReady"
```

A cast, in 6 frames 0.2 s apart in the page's own time, and a value read out of the page.

Files go to `output/capture/` (ignored by git), named from the URL or `--name`; a run first clears the last run's files of the same name. Quote the URL in PowerShell and Git Bash alike, for its `&`.

**Ready.** It waits for `window.rtReady` in a fight (set as the loading screen lifts), `window.fig3dReady` on `&fig3d`, else the page's load; `--ready "<js>"` for anything else, `--settle` seconds after (default 1). It doesn't wait for the browser's load event: it follows the page's requests and, every 15 s while it waits, prints how many are done and open and the oldest still open, so a slow load shows where it is. It gives up after `--timeout` seconds (default 600) with the same line, and says so at once if the page crashes (Chromium's renderer dying, often the GPU process: run it again, or `--gl swiftshader`). If Windows aborts the page's requests with `ERR_NETWORK_CHANGED` (it tells Chromium the network changed when a VPN or a Hyper-V, WSL or Docker adapter comes and goes, which aborts localhost's requests too), it loads the page again, up to 3 times. A failure ends in one `[capture] FAILED: …` line and exit code 1.

**Slow first loads.** A dev server's first load of the page builds ~1000 modules, and after a change to `vite.config.ts` or the lockfile Vite also bundles the dependencies again: a minute in a quiet worktree, several minutes in Jan's main folder on a busy machine (measured 2026-12-09: the dependency bundle ~2½ minutes once, then ~1000 modules in 1 to 3 minutes). After that, a page load on the same server takes seconds. So keep one dev server running (`npm run dev`) in the checkout you capture from: the tool finds and reuses it, instead of starting a cold one each run.

**Doing things.** `--before` steps run once the page is ready; `--do` steps run in order while watching. Steps: `key:Space`, `key:1`, `hold:KeyW:800` (held 800 ms), `click:960,540`, `click:text=Qi explosion` (any Playwright selector), `move:960,540` (the cursor, which aims), `wait:500`, `eval:<js>` (its result printed). Several in one flag split by `;`.

**Reading the page.** `--eval "<js>"` runs at the end and prints the result as JSON (a promise is awaited; a throw is printed); repeatable. `eval:` steps do the same mid-run. `--console` prints every console message, not only errors. This stands in for the pane's JavaScript and console tools.

**Where a fight's load goes.** A fight marks each step of its load as a performance mark, `rt:<step>` (`ui/realtime/loadMarks.ts`: the duel built, the 3D view made, the ground's models in, its meshes built, its shaders compiled, the figures in and compiled, the first frame drawn, ready). Read them at the end, in real time, not `--step` (which holds the clock the marks read):

```powershell
npm run capture -- --url "?rt&f3d&ground=canyon&realm=core-formation" --frames 1 --seconds 0 --eval "performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rt:')).map((m) => m.name.slice(3) + ' ' + Math.round(m.startTime)).join(', ')"
```

The capture's browser starts with an empty shader cache each run, so its load is a first visit's: a reload in Jan's own browser has them cached and is about a second quicker (the canyon at foundation establishment on a GTX 1650, measured 2026-12-10: 8.1 s here, 7.3 s on a reload). How long the ground alone takes to build, for every kind, variant and realm, with a hash that says whether a change left each arena as it was: `npx tsx sim/ground-time.ts`.

**Real time or `--step`.** By default the frames are taken in real time, and the tool prints the page's frame rate. A heavy page draws slowly headless (the 16-fighter skirmish ~14 fps, the VFX lab ~55), and the tool says so. `--step` takes the page's clock over (Playwright's fake timers: `requestAnimationFrame`, `performance.now`, `Date`, timers; installed before the page loads) and, once watching starts, holds it and moves it on 1/30 s at a time: frames land at exact times in the page's own time, however slowly it draws (10 s of the skirmish took ~40 s). In `--step`, waits in `--do` are the page's time, and an `--eval` that awaits a timer never returns, since the clock is held.

**A clip for Jan.** `--video` also makes `<name>.mp4` of the whole time (1280 wide, 30 fps, H.264, a few hundred KB to a few MB), small enough to send him with SendUserFile and watch on a phone. With `--step` it is smooth. `--clip` sets its width.

`npm run capture -- --help` lists every option (`--size`, `--out`, `--gl`, `--base` too).

**The dev server.** It reuses this checkout's dev server if one is running (it asks each on :5173 to :5199 for `/__root`, so it never looks at another worktree's code), else starts one for the run. `--base <url>` uses a given one. In the main folder, Vite leaves the other sessions' checkouts under `.claude/` and `.worktrees/` unwatched (`vite.config.ts`): it used to watch their 46k files and reload the page whenever one of their HTML files changed, a capture's page with it.

**WebGL.** It prints which ran: the GPU through ANGLE (D3D11 on Windows: the GTX 1650 on Jan's laptop) first, SwiftShader on the CPU if the GPU gives none (`--gl swiftshader` forces it). It uses Playwright's headless shell: Playwright's full Chromium won't start on Jan's laptop (Windows' side-by-side check fails on its version manifest).

## Frame rates are Jan's

Don't measure frame rate here. Headless Chromium draws without a window or vsync, beside the recorder, so its numbers don't match the game in Jan's own window. Frame-rate checks still need the game in Jan's own visible window.

## One-time setup

```powershell
npm install
```

```powershell
npx playwright install --only-shell chromium
```

The second downloads Playwright's headless Chromium (about 100 MB, once per machine). The strip and the clip are made with the `ffmpeg-static` that `npm install` brings.
