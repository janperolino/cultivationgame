#!/usr/bin/env node
// Looks at a page of the game in headless Chromium, for a session checking its own work without the app's preview
// pane (which runs throttled whenever its window is off Jan's screen). docs/capture.md.
//
// By default it saves PNG frames spread over a few seconds and a strip of them in one picture, at paths it prints, to
// look at with the Read tool; prints the page's errors; and prints what --eval expressions give. --video adds an MP4
// clip for Jan.
//
//   npm run capture -- --url "?rt&f3d&vfx"
//   npm run capture -- --url "?rt&f3d&foes=8&allies=7&fight" --step --do "key:1" --eval "window.rtReady"
//
// One-time setup: npm install, then npx playwright install --only-shell chromium.
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import ffmpeg from 'ffmpeg-static';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HELP = `npm run capture -- [options]
  --url <u>        the page: "?rt&f3d&vfx", a path, or a full URL (default "?rt&f3d&vfx")
  --frames <n>     PNG frames, the first as recording starts and the last as it ends (default 4); with more than
                   one, also <name>-strip.png, all of them in one picture, left to right, top to bottom
  --seconds <n>    how long to watch (default 2); --frames 1 --seconds 0 is one still straight away
  --video          also an MP4 clip of the whole time (1280 wide, 30 fps), small enough to send Jan
  --clip <W>       the clip's width (default 1280)
  --step           take the page's clock over and move it 1/30 s at a time: frames at exact times and a smooth
                   clip however slowly the page draws here (a big fight); waits in --do are the page's time
  --before <step>  done once the page is ready, before watching; repeatable, or several split by ";"
  --do <step>      done in order while watching; repeatable, or several split by ";"
                   steps: key:Space  key:1  hold:KeyW:800  click:960,540  click:text=Duel  move:960,540
                          wait:500  eval:<js> (its result printed)
  --eval <js>      run in the page at the end, its result printed; repeatable
  --console        print every console message, not only the errors
  --size <WxH>     the browser's viewport (default 1920x1080, the game's stage)
  --out <dir>      where the files go (default output/capture, ignored by git)
  --name <s>       the files' name (default from the URL)
  --ready <js>     what to wait for (default: window.fig3dReady on &fig3d, window.rtReady in a fight, else load)
  --settle <s>     seconds to wait after ready (default 1)
  --timeout <s>    how long to wait for ready before giving up and saying what the page waits on (default 600)
  --gl <how>       auto (the GPU, else SwiftShader), gpu or swiftshader (default auto)
  --base <url>     a dev server to use; otherwise one of this checkout's is reused, or one is started`;

const { values: o } = parseArgs({
  options: {
    url: { type: 'string', default: '?rt&f3d&vfx' },
    frames: { type: 'string', default: '4' },
    seconds: { type: 'string', default: '2' },
    video: { type: 'boolean' },
    clip: { type: 'string', default: '1280' },
    step: { type: 'boolean' },
    before: { type: 'string', multiple: true, default: [] },
    do: { type: 'string', multiple: true, default: [] },
    eval: { type: 'string', multiple: true, default: [] },
    console: { type: 'boolean' },
    size: { type: 'string', default: '1920x1080' },
    out: { type: 'string', default: 'output/capture' },
    name: { type: 'string' },
    ready: { type: 'string' },
    settle: { type: 'string', default: '1' },
    timeout: { type: 'string', default: '600' },
    gl: { type: 'string', default: 'auto' },
    base: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
});
if (o.help) {
  console.log(HELP);
  process.exit(0);
}
const [W, H] = o.size.split(/x/i).map(Number);
const END = Number(o.seconds) * 1000;
const N = Math.max(0, Math.round(Number(o.frames)));
// the frames' times: the first as watching starts, the last as it ends (one alone at the end)
const TIMES = Array.from({ length: N }, (_, i) => (N === 1 ? END : (END * i) / (N - 1)));
const CLIP_W = Math.round(Number(o.clip) / 2) * 2;
const DT = 1000 / 30;
const steps = (list) => list.flatMap((s) => s.split(';')).map((s) => s.trim()).filter(Boolean);
const name =
  o.name ??
  (o.url.replace(/^.*\?/, '').replace(/[^a-z0-9=]+/gi, '-').replace(/=/g, '').replace(/^-|-$/g, '').slice(0, 60) ||
    'page');
const OUT = path.resolve(ROOT, o.out);
const log = (...a) => console.log('[capture]', ...a);

// ---- the dev server: this checkout's, never another session's
async function rootOf(base) {
  try {
    const r = await fetch(`${base}/__root`, { signal: AbortSignal.timeout(800) });
    return r.ok ? (await r.text()).trim() : null;
  } catch {
    return null;
  }
}
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
async function devServer() {
  if (o.base) return { base: o.base.replace(/\/$/, ''), close: async () => {}, how: `using ${o.base}` };
  for (let port = 5173; port <= 5199; port++) {
    const base = `http://localhost:${port}`;
    const root = await rootOf(base);
    if (root && samePath(root, ROOT)) return { base, close: async () => {}, how: `reused this checkout's dev server on :${port}` };
  }
  const { createServer } = await import('vite');
  const server = await createServer({ root: ROOT, logLevel: 'warn', clearScreen: false, server: { port: 5200, open: false, forwardConsole: false } });
  await server.listen();
  const base = server.resolvedUrls.local[0].replace(/\/$/, '');
  return { base, close: () => server.close(), how: `started a dev server at ${base}` };
}

// ---- the browser: the GPU through ANGLE first, SwiftShader (the CPU) if that gives no hardware WebGL
const GPU_ARGS = [
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=default',
];
const SOFT_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;

async function webglOf(page) {
  return page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') ?? c.getContext('webgl');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  });
}
async function launch() {
  // Playwright's headless shell: it reaches the GPU through ANGLE (the GTX 1650 on Jan's laptop). Playwright's full
  // Chromium won't start there (Windows' side-by-side check fails on its version manifest).
  const tries = o.gl === 'swiftshader' ? [SOFT_ARGS] : o.gl === 'gpu' ? [GPU_ARGS] : [GPU_ARGS, SOFT_ARGS];
  for (const args of tries) {
    const browser = await chromium.launch({ headless: true, args });
    const page = await browser.newPage();
    const gl = await webglOf(page);
    await page.close();
    const soft = !gl || SOFTWARE.test(gl);
    if (gl && (!soft || args === tries.at(-1))) return { browser, gl, how: soft ? 'SwiftShader (the CPU)' : 'the GPU' };
    log(`no hardware WebGL with ${args.join(' ')} (${gl ?? 'none'}), falling back`);
    await browser.close();
  }
  throw new Error('no WebGL at all');
}

// ---- in the page: an expression's value, as text
async function evalIn(page, js) {
  const said = await page.evaluate(async (src) => {
    try {
      const v = await (0, eval)(src);
      try {
        return JSON.stringify(v) ?? String(v);
      } catch {
        return String(v);
      }
    } catch (e) {
      return `threw ${e}`;
    }
  }, js);
  log(`eval ${js} => ${said.length > 4000 ? `${said.slice(0, 4000)}… (${said.length} chars)` : said}`);
}

// ---- steps (wait: real time, or in --step the page's clock moved on)
async function step(page, s, wait) {
  const at = s.indexOf(':');
  const [kind, arg] = at < 0 ? [s, ''] : [s.slice(0, at), s.slice(at + 1)];
  const xy = /^(\d+),(\d+)$/.exec(arg);
  switch (kind) {
    case 'key':
      return page.keyboard.press(arg);
    case 'hold': {
      const cut = arg.lastIndexOf(':');
      await page.keyboard.down(arg.slice(0, cut));
      await wait(Number(arg.slice(cut + 1)));
      return page.keyboard.up(arg.slice(0, cut));
    }
    case 'click':
      return xy ? page.mouse.click(Number(xy[1]), Number(xy[2])) : page.click(arg);
    case 'move':
      return page.mouse.move(Number(xy?.[1]), Number(xy?.[2]));
    case 'wait':
      return wait(Number(arg));
    case 'eval':
      return evalIn(page, arg);
    default:
      throw new Error(`unknown step "${s}" (key, hold, click, move, wait, eval)`);
  }
}

function defaultReady(url) {
  const q = url.searchParams;
  if (q.has('fig3d')) return 'window.fig3dReady === true';
  if (q.has('rt') && (q.has('f3d') || q.has('crowd'))) return 'window.rtReady === true';
  return "document.readyState === 'complete'";
}

// ---- watching: the frames at TIMES, the --do steps, and with --video the clip's frames
async function watch(page) {
  const cdp = await page.context().newCDPSession(page);
  const shots = [];
  const clip = [];
  const shoot = async (t) => {
    const file = path.join(OUT, `${name}-${shots.length + 1}.png`);
    // (Chromium's own fast PNG: Playwright's screenshot took ~0.8 s a 1920×1080 frame, so frames came late)
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
    writeFileSync(file, Buffer.from(shot.data, 'base64'));
    shots.push({ file, t });
  };
  const started = Date.now();

  if (o.step) {
    // the page's clock (requestAnimationFrame, performance.now, timers) has been Playwright's since it opened (put in
    // later, performance.now starts again at 0 under the page's running loop); held here and moved 1/30 s a go
    // (a little ahead of the page's now, further on a busy page, where the time can be gone by when the call lands)
    for (let ahead = 50; ; ahead *= 2) {
      try {
        await page.clock.pauseAt((await page.evaluate(() => Date.now())) + ahead);
        break;
      } catch (e) {
        if (ahead > 5000 || !/to the past/.test(String(e))) throw e;
      }
    }
    let t = 0;
    const due = async () => {
      while (shots.length < N && TIMES[shots.length] <= t + 0.01) await shoot(t);
    };
    const advance = async (ms) => {
      const to = t + ms;
      await due();
      while (t + DT <= to + 0.01) {
        await page.clock.runFor(DT);
        t += DT;
        if (o.video) {
          const shot = await cdp.send('Page.captureScreenshot', {
            format: 'jpeg',
            quality: 88,
            clip: { x: 0, y: 0, width: W, height: H, scale: CLIP_W / W },
          });
          clip.push({ t: t / 1000, data: shot.data });
        }
        await due();
      }
    };
    for (const s of steps(o.do)) await step(page, s, advance);
    await advance(Math.max(0, END - t));
    while (shots.length < N) await shoot(t);
    const took = (Date.now() - started) / 1000;
    log(`stepped ${(t / 1000).toFixed(2)} s of the page's time in ${took.toFixed(1)} s`);
    return { shots, clip };
  }

  // real time: the page's own frame rate counted, to tell a choppy page from a choppy clip
  await page.evaluate(() => {
    const w = window;
    w.__captureFrames = 0;
    const count = () => {
      w.__captureFrames++;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
  });
  if (o.video) {
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      clip.push({ t: metadata.timestamp, data });
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: CLIP_W, maxHeight: H, everyNthFrame: 1 });
  }
  const until = (ms) => page.waitForTimeout(Math.max(0, started + ms - Date.now()));
  const doing = (async () => {
    for (const s of steps(o.do)) await step(page, s, (ms) => page.waitForTimeout(ms));
  })();
  for (const at of TIMES) {
    await until(at);
    await shoot(Date.now() - started);
  }
  await until(END);
  const pageFrames = await page.evaluate(() => window.__captureFrames);
  if (o.video) await cdp.send('Page.stopScreencast');
  await doing;
  const took = (Date.now() - started) / 1000;
  const fps = pageFrames / took;
  log(`page ran at ${fps.toFixed(1)} fps${o.video ? `; the clip got ${(clip.length / took).toFixed(1)} frames a second` : ''}`);
  if (fps < 30 && (o.video || N > 1)) log("it ran slow here: --step gives frames at exact times and a smooth clip, in the page's own time");
  return { shots, clip };
}

// ---- files
function ffmpegRun(args, cwd) {
  const r = spawnSync(ffmpeg, ['-y', '-loglevel', 'error', ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr || r.error}`);
}
function strip(shots) {
  const cols = Math.ceil(Math.sqrt(shots.length));
  const rows = Math.ceil(shots.length / cols);
  const tileW = Math.floor(W / cols / 2) * 2;
  const file = path.join(OUT, `${name}-strip.png`);
  ffmpegRun(
    ['-start_number', '1', '-i', `${name}-%d.png`, '-vf', `scale=${tileW}:-2,tile=${cols}x${rows}:padding=6:color=white`, '-frames:v', '1', file],
    OUT,
  );
  return file;
}
function encode(frames, file) {
  if (frames.length < 2) throw new Error(`only ${frames.length} frame(s) for the clip`);
  const dir = mkdtempSync(path.join(tmpdir(), 'capture-'));
  try {
    const lines = [];
    frames.forEach((f, i) => {
      const jpg = `f${String(i).padStart(5, '0')}.jpg`;
      writeFileSync(path.join(dir, jpg), Buffer.from(f.data, 'base64'));
      lines.push(`file '${jpg}'`);
      const next = frames[i + 1];
      lines.push(`duration ${next ? Math.max(0.001, next.t - f.t).toFixed(4) : '0.0333'}`);
    });
    lines.push(`file 'f${String(frames.length - 1).padStart(5, '0')}.jpg'`); // (the concat demuxer drops the last duration)
    writeFileSync(path.join(dir, 'list.txt'), lines.join('\n'));
    ffmpegRun(
      [
        '-f', 'concat', '-safe', '0', '-i', 'list.txt',
        '-vf', `fps=30,scale=${CLIP_W}:-2:flags=lanczos,format=yuv420p`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-movflags', '+faststart',
        file,
      ],
      dir,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
// (the last run's files under this name, so a shorter run leaves none of them behind)
function clearOld() {
  const mine = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(-\\d+|-strip)?\\.(png|mp4)$`);
  for (const f of readdirSync(OUT)) if (mine.test(f)) rmSync(path.join(OUT, f));
}

// ---- opening: the page's requests followed, so a slow or stuck load says what it waits on instead of hanging. Not
// the load event: a cold dev server can take minutes over a thousand modules, and the ready flag comes after it anyway.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(page, url, ready) {
  const limit = Number(o.timeout) * 1000;
  const pending = new Map();
  let done = 0;
  let aborted = 0;
  let crashed = false;
  let loads = 0;
  let reloading = false;
  page.on('request', (r) => pending.set(r, Date.now()));
  page.on('requestfinished', (r) => {
    pending.delete(r);
    done++;
  });
  page.on('requestfailed', (r) => {
    pending.delete(r);
    const why = r.failure()?.errorText ?? '';
    // (Windows telling Chromium its network changed, a VPN or a Hyper-V, WSL or Docker adapter coming and going, aborts
    // every request in flight, localhost's too)
    if (why.includes('ERR_NETWORK_CHANGED')) aborted++;
    else errors.push(`request failed: ${r.url()} (${why})`);
  });
  page.on('crash', () => (crashed = true));
  page.on('framenavigated', (f) => {
    if (f !== page.mainFrame() || ++loads === 1 || reloading) return;
    log('the page loaded again by itself: Vite reloads it when a file it watches changes or it optimizes new dependencies');
  });
  const started = Date.now();
  const secs = () => ((Date.now() - started) / 1000).toFixed(0);
  const status = () => {
    const [oldest] = [...pending].sort((a, b) => a[1] - b[1]);
    if (!oldest) return `${done} requests done, none open: the page isn't waiting on the server, so it never set ${ready} (the wrong page? see its errors)`;
    return `${done} requests done, ${pending.size} open, the oldest for ${((Date.now() - oldest[1]) / 1000).toFixed(0)} s: ${oldest[0].url().replace(server.base, '')}`;
  };
  // (a crashed page never answers, so every look into it is given up after a while)
  const isReady = () =>
    crashed ? false : Promise.race([page.evaluate(ready).catch(() => false), sleep(5000).then(() => false)]);

  log(`opening ${url.href}, then waiting for ${ready}`);
  await page.goto(url.href, { waitUntil: 'commit', timeout: limit });
  let tries = 0;
  let seen = 0;
  let said = Date.now();
  for (;;) {
    if (crashed)
      throw new Error(`the page crashed after ${secs()} s (Chromium's renderer died, often its GPU process): run it again, or with --gl swiftshader`);
    if (await isReady()) {
      log(`ready after ${secs()} s (${done} requests)`);
      return;
    }
    if (aborted > seen) {
      seen = aborted;
      if (++tries > 3)
        throw new Error(
          `Windows keeps telling Chromium its network changed: ${aborted} requests aborted with ERR_NETWORK_CHANGED, and 3 fresh loads didn't get past it. A VPN or a virtual network adapter (Hyper-V, WSL, Docker) coming and going does it; try again once it settles.`,
        );
      log(`${aborted} request(s) aborted with ERR_NETWORK_CHANGED (Windows told Chromium its network changed); loading again, ${tries} of 3`);
      await sleep(1000);
      reloading = true;
      await page.reload({ waitUntil: 'commit', timeout: limit }).catch(() => {});
      reloading = false;
      continue;
    }
    if (Date.now() - started > limit) throw new Error(`not ready after ${o.timeout} s: ${status()}`);
    if (Date.now() - said > 15_000) {
      said = Date.now();
      log(`still loading after ${secs()} s: ${status()}`);
    }
    await sleep(500);
  }
}

// ---- the run
const server = await devServer();
log(server.how);
const errors = [];
const messages = [];
let browser;
try {
  const launched = await launch();
  browser = launched.browser;
  log(`WebGL on ${launched.how}: ${launched.gl}`);
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
  page.on('pageerror', (e) => errors.push(`page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console error: ${m.text()}`);
    else if (o.console) messages.push(`console ${m.type()}: ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`);
  });
  const url = new URL(o.url, `${server.base}/`);
  if (o.step) await page.clock.install(); // (flowing as real time does until watching starts)
  await open(page, url, o.ready ?? defaultReady(url));
  await page.waitForTimeout(Number(o.settle) * 1000);
  for (const s of steps(o.before)) await step(page, s, (ms) => page.waitForTimeout(ms));

  mkdirSync(OUT, { recursive: true });
  clearOld();
  log(`watching ${END / 1000} s${o.step ? ', stepped' : ''}`);
  const { shots, clip } = await watch(page);
  for (const js of o.eval) await evalIn(page, js);

  const files = shots.map((s) => `${s.file}  (at ${(s.t / 1000).toFixed(2)} s)`);
  if (shots.length > 1) files.push(`${strip(shots)}  (the ${shots.length} frames, left to right, top to bottom)`);
  if (o.video) {
    const file = path.join(OUT, `${name}.mp4`);
    encode(clip, file);
    files.push(`${file}  (${(statSync(file).size / 1024).toFixed(0)} KB)`);
  }
  for (const f of files) log(`saved ${f}`);
  log(`WebGL ran on ${launched.how}`);
} catch (e) {
  log(`FAILED: ${String(e.message ?? e).split('\n')[0]}`);
  process.exitCode = 1;
} finally {
  for (const m of messages.slice(0, 40)) log(`  ${m.slice(0, 300)}`);
  if (errors.length) {
    log(`${errors.length} error(s) on the page${errors.length > 20 ? ', the first 20' : ''}:`);
    for (const e of errors.slice(0, 20)) log(`  ${e.slice(0, 300)}`);
  } else log('no errors on the page');
  await browser?.close();
  await server.close();
}
