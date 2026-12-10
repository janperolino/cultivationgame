# Capturing how the game looks and moves

To show Jan how something looks or moves, record it with `tools/capture.mjs` and send him the files (SendUserFile), not the app's preview pane. The pane runs throttled whenever its window is hidden (Jan switching sessions or tabs): its animation frames slow down and its screenshots come back stale. The capture tool runs its own headless Chromium, which is never hidden.

## Use

```powershell
npm run capture -- --url "?rt&f3d&vfx" --before "click:text=Qi explosion" --before "click:text=16 at once"
```

```powershell
npm run capture -- --url "?rt&f3d&ground=canyon&foes=8&allies=7&fight" --name skirmish --seconds 10 --step --do "move:1300,500;hold:KeyD:1200;key:1;wait:700;key:Space"
```

It writes `output/capture/<name>.mp4` (1280 wide, 30 fps, H.264, a few hundred KB to a few MB: small enough to send and to watch on a phone) and `<name>-1.png` and on (stills at the full 1920×1080 stage, spread over the recording). `output/` is ignored by git. Quote the URL in both PowerShell and Git Bash, for its `&`.

What it does: reuses this checkout's dev server if one is running (it asks each on :5173 to :5199 for `/__root`, so it never records another worktree's code), else starts one for the run; opens the page at 1920×1080; waits until it is ready (`window.rtReady` once a fight's loading screen lifts, `window.fig3dReady` on `&fig3d`, else the page's load); waits `--settle` seconds more; runs the `--before` steps; then records for `--seconds` while it runs the `--do` steps in order. The first run after a change waits a minute or so on Vite's first build of the page.

Steps: `key:Space`, `key:1`, `hold:KeyW:800` (held for 800 ms), `click:960,540`, `click:text=Qi explosion` (any Playwright selector), `move:960,540` (the cursor, which aims), `wait:500`, `eval:<js>`. Several in one flag split by `;`. `npm run capture -- --help` lists every option (`--clip` the clip's width, `--stills`, `--out`, `--ready`, `--settle`, `--gl`, `--base`).

**Realtime or `--step`.** By default the clip is what the page drew, as it drew it. A heavy page draws slowly headless (the 16-fighter skirmish at ~14 fps against the VFX lab's ~55), and the tool says so. `--step` takes the page's clock over (Playwright's fake timers: `requestAnimationFrame`, `performance.now`, timers) and moves it on 1/30 s at a time with a frame grabbed after each, so the clip is smooth in the page's own time however slowly it draws (10 s of the skirmish took ~2 minutes). In `--step` the waits in `--do` are the page's time too.

It prints which WebGL ran: the GPU through ANGLE (D3D11 on Windows: the GTX 1650 on Jan's laptop) first, SwiftShader on the CPU if the GPU gives none (`--gl swiftshader` forces it). It uses Playwright's headless shell: Playwright's full Chromium won't start on Jan's laptop (Windows' side-by-side check fails on its version manifest).

## Frame rates are Jan's

Don't measure frame rate here. Headless Chromium draws without a window or vsync, beside the recorder, so its numbers don't match the game in Jan's own window. Frame-rate checks still need the game in Jan's own visible window.

## One-time setup

```powershell
npm install
```

```powershell
npx playwright install --only-shell chromium
```

The second downloads Playwright's headless Chromium (about 100 MB, once per machine). The clip is made with the `ffmpeg-static` that `npm install` brings.
