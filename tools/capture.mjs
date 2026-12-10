#!/usr/bin/env node
// Records how a page of the game looks and moves, in headless Chromium, as an MP4 clip and PNG stills (docs/capture.md).
// The app's preview pane runs throttled whenever its window is hidden; this page never is.
//
//   npm run capture -- --url "?rt&f3d&vfx" --seconds 6
//   npm run capture -- --url "?rt&f3d&ground=canyon&foes=8&allies=7&fight" --step --do "wait:800" --do "key:1"
//
// One-time setup: npm install, then npx playwright install --only-shell chromium.
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import ffmpeg from 'ffmpeg-static';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HELP = `npm run capture -- [options]
  --url <u>        the page: "?rt&f3d&vfx", a path, or a full URL (default "?rt&f3d&vfx")
  --seconds <n>    how long to record (default 6)
  --size <WxH>     the browser's viewport (default 1920x1080, the game's stage)
  --clip <W>       the clip's width; its height follows (default 1280, small enough to send to a phone)
  --stills <n>     PNG stills at full size, spread over the recording (default 3)
  --out <dir>      where the files go (default output/capture, ignored by git)
  --name <s>       the files' name (default from the URL)
  --before <step>  done once the page is ready, before recording; repeatable, or several split by ";"
  --do <step>      done in order while recording; repeatable, or several split by ";"
                   steps: key:Space  key:1  hold:KeyW:800  click:960,540  click:text=Duel  move:960,540
                          wait:500  eval:<js>
  --ready <js>     what to wait for (default: window.fig3dReady on &fig3d, window.rtReady on ?rt, else load)
  --settle <s>     seconds to wait after ready (default 1)
  --step           take the page's clock over and grab a frame every 1/30 s of its time: a smooth clip of a page
                   that draws slowly here (a big fight), and waits in --do are the page's time
  --gl <how>       auto (the GPU, else SwiftShader), gpu or swiftshader (default auto)
  --base <url>     a dev server to use; otherwise one of this checkout's is reused, or one is started`;

const { values: o } = parseArgs({
  options: {
    url: { type: 'string', default: '?rt&f3d&vfx' },
    seconds: { type: 'string', default: '6' },
    size: { type: 'string', default: '1920x1080' },
    clip: { type: 'string', default: '1280' },
    stills: { type: 'string', default: '3' },
    out: { type: 'string', default: 'output/capture' },
    name: { type: 'string' },
    before: { type: 'string', multiple: true, default: [] },
    do: { type: 'string', multiple: true, default: [] },
    ready: { type: 'string' },
    settle: { type: 'string', default: '1' },
    gl: { type: 'string', default: 'auto' },
    step: { type: 'boolean' },
    base: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
});
if (o.help) {
  console.log(HELP);
  process.exit(0);
}
const [W, H] = o.size.split(/x/i).map(Number);
const SECONDS = Number(o.seconds);
const CLIP_W = Math.round(Number(o.clip) / 2) * 2;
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

// ---- steps
// (wait: real time, or in --step mode the page's own clock moved on while frames are grabbed)
async function step(page, s, wait = (ms) => page.waitForTimeout(ms)) {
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
      return page.evaluate(arg);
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

// ---- the recording: Chromium's screencast frames, timed as they came, made into an MP4 at 30 fps
async function record(page, still) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ t: metadata.timestamp, data });
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  // the page's own frame rate while recording, to tell a choppy page from a choppy clip
  await page.evaluate(() => {
    const w = window;
    w.__captureFrames = 0;
    const count = () => {
      w.__captureFrames++;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: CLIP_W, maxHeight: H, everyNthFrame: 1 });
  const start = Date.now();
  const doing = (async () => {
    for (const s of steps(o.do)) await step(page, s);
  })();
  const nStills = Number(o.stills);
  for (let i = 1; i <= nStills; i++) {
    const due = start + (SECONDS * 1000 * i) / (nStills + 1);
    await page.waitForTimeout(Math.max(0, due - Date.now()));
    await still(i);
  }
  await page.waitForTimeout(Math.max(0, start + SECONDS * 1000 - Date.now()));
  const pageFrames = await page.evaluate(() => window.__captureFrames);
  await cdp.send('Page.stopScreencast');
  await doing;
  const took = (Date.now() - start) / 1000;
  return { frames, pageFps: pageFrames / took, took };
}

// ---- --step: the page's clock (requestAnimationFrame, performance.now, timers) taken over by Playwright's, and moved
// on 1/30 s a frame with a screenshot after each, so the clip is smooth however slowly the page draws. The steps'
// waits are the page's time too.
async function recordStepped(page, still) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  const DT = 1000 / 30;
  const nStills = Number(o.stills);
  let t = 0;
  let stillsDone = 0;
  const start = Date.now();
  await page.clock.install();
  const advance = async (ms) => {
    const end = t + ms;
    while (t + DT <= end + 0.01) {
      await page.clock.runFor(DT);
      t += DT;
      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 88,
        clip: { x: 0, y: 0, width: W, height: H, scale: CLIP_W / W },
      });
      frames.push({ t: t / 1000, data: shot.data });
      if (stillsDone < nStills && t >= (SECONDS * 1000 * (stillsDone + 1)) / (nStills + 1)) await still(++stillsDone);
    }
  };
  for (const s of steps(o.do)) await step(page, s, advance);
  await advance(Math.max(0, SECONDS * 1000 - t));
  const took = (Date.now() - start) / 1000;
  return { frames, pageFps: frames.length / took, took: frames.length / 30 };
}

function encode(frames, file) {
  if (frames.length < 2) throw new Error(`only ${frames.length} frame(s) came from the screencast`);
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
    const r = spawnSync(
      ffmpeg,
      [
        '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'list.txt',
        '-vf', `fps=30,scale=${CLIP_W}:-2:flags=lanczos,format=yuv420p`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-movflags', '+faststart',
        file,
      ],
      { cwd: dir, encoding: 'utf8' },
    );
    if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr || r.error}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---- the run
const server = await devServer();
log(server.how);
const problems = [];
let browser;
try {
  const launched = await launch();
  browser = launched.browser;
  const how = launched.how;
  log(`WebGL on ${how}: ${launched.gl}`);
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  const url = new URL(o.url, `${server.base}/`);
  log(`opening ${url.href}`);
  await page.goto(url.href, { waitUntil: 'load', timeout: 120_000 });
  const ready = o.ready ?? defaultReady(url);
  log(`waiting for ${ready}`);
  await page.waitForFunction(ready, null, { timeout: 180_000, polling: 250 });
  await page.waitForTimeout(Number(o.settle) * 1000);
  for (const s of steps(o.before)) await step(page, s);

  mkdirSync(OUT, { recursive: true });
  const files = [];
  log(`recording ${SECONDS} s`);
  const { frames, pageFps, took } = await (o.step ? recordStepped : record)(page, async (i) => {
    const file = path.join(OUT, `${name}-${i}.png`);
    await page.screenshot({ path: file });
    files.push(file);
  });
  const clip = path.join(OUT, `${name}.mp4`);
  encode(frames, clip);
  files.unshift(clip);
  if (o.step) log(`stepped: ${frames.length} frames of 1/30 s, drawn at ${pageFps.toFixed(1)} a second`);
  else {
    log(`page ran at ${pageFps.toFixed(1)} fps; the clip got ${(frames.length / took).toFixed(1)} frames a second`);
    if (pageFps < 30) log("the page ran slow here: --step makes a smooth clip of it, in the page's own time");
  }
  for (const f of files) log(`saved ${path.relative(ROOT, f)} (${(statSync(f).size / 1024).toFixed(0)} KB)`);
  log(`WebGL ran on ${how}`);
} finally {
  if (problems.length) {
    log(`${problems.length} error(s) on the page, the first ones:`);
    for (const p of problems.slice(0, 8)) log(`  ${p.slice(0, 300)}`);
  }
  await browser?.close();
  await server.close();
}
