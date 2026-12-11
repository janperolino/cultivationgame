import { describe, expect, it } from 'vitest';
import {
  clampCam, createMapCamera, flightAt, flightMs, releaseSpeed, wheelFactor, FEEL,
  type Cam, type Frame, type Limits,
} from '../docs/mockups/map-camera.ts';

const frame = (): Frame => ({ cx: 600, cy: 400, w: 800, h: 600 });
const limits = (): Limits => ({ bounds: [0, 0, 100000, 80000], minScale: 0.008, maxScale: 0.144 });
const make = (cam: Cam = { x: 50000, y: 40000, scale: 0.02 }) => createMapCamera(cam, frame(), limits());
/** Runs the camera at 60 frames a second until it rests; returns the frames it took. */
const run = (camera: ReturnType<typeof make>, from = 0) => {
  let frames = 0;
  while (camera.step(from + ++frames * 16.7) && frames < 600);
  return frames;
};

describe('the map camera', () => {
  it('keeps the scale in range and the world in the frame', () => {
    const far = clampCam({ x: -9e6, y: 9e6, scale: 5 }, frame(), limits());
    expect(far.scale).toBe(0.144);
    expect(far.x).toBeGreaterThanOrEqual(0);
    expect(far.y).toBeLessThanOrEqual(80000);
    // Fully zoomed out on a frame wider than the world, the world sits centred.
    const wide = clampCam({ x: 0, y: 0, scale: 0.008 }, { cx: 0, cy: 0, w: 4000, h: 3000 }, limits());
    expect([wide.x, wide.y]).toEqual([50000, 40000]);
  });

  it('eases a wheel zoom to its target and holds the point under the pointer', () => {
    const camera = make();
    const at = [820, 310] as const;
    const held = camera.toWorld(at);
    camera.zoomAt(2, at);
    camera.step(0);
    expect(camera.cam.scale).toBeGreaterThan(0.02);
    expect(camera.cam.scale).toBeLessThan(0.04);
    expect(camera.toWorld(at)[0]).toBeCloseTo(held[0], 3);
    const frames = run(camera);
    expect(camera.cam.scale).toBeCloseTo(0.04, 6);
    expect(camera.toWorld(at)[0]).toBeCloseTo(held[0], 3);
    expect(camera.toWorld(at)[1]).toBeCloseTo(held[1], 3);
    expect(frames * 16.7).toBeLessThan(700);
  });

  it('adds up wheel notches that arrive while it eases', () => {
    const camera = make();
    camera.zoomAt(1.5, [600, 400]);
    camera.step(0);
    camera.zoomAt(1.5, [600, 400]);
    expect(camera.target.scale).toBeCloseTo(0.045, 6);
    run(camera);
    expect(camera.cam.scale).toBeCloseTo(0.045, 6);
  });

  it('does not zoom past either end', () => {
    const camera = make();
    for (let i = 0; i < 40; i++) camera.zoomAt(1.5, [600, 400]);
    run(camera);
    expect(camera.cam.scale).toBe(0.144);
    for (let i = 0; i < 80; i++) camera.zoomAt(1 / 1.5, [600, 400]);
    run(camera);
    expect(camera.cam.scale).toBe(0.008);
  });

  it('holds the grabbed point under the pointer through a drag', () => {
    const camera = make();
    const grabbed = camera.toWorld([700, 450]);
    camera.dragTo(grabbed, [640, 380]);
    expect(camera.toScreen(grabbed)[0]).toBeCloseTo(640, 6);
    expect(camera.toScreen(grabbed)[1]).toBeCloseTo(380, 6);
    expect(camera.moving).toBe(false);
  });

  it('glides on after a moving release, slows, and stops', () => {
    const camera = make();
    const start = camera.cam.x;
    camera.release(900, 0);
    expect(camera.moving).toBe(true);
    camera.step(0);
    const first = start - camera.cam.x;
    expect(first).toBeGreaterThan(0);
    run(camera);
    const travelled = (start - camera.cam.x) * camera.cam.scale;
    // About speed × the glide's time constant, in screen pixels.
    expect(travelled).toBeGreaterThan(150);
    expect(travelled).toBeLessThan(900 * FEEL.glideEase / 1000 * 1.3);
    expect(camera.moving).toBe(false);
  });

  it('does not glide from a slow or stopped release', () => {
    const camera = make();
    camera.release(30, 20);
    expect(camera.moving).toBe(false);
    expect(releaseSpeed([{ t: 0, x: 0, y: 0 }, { t: 40, x: 80, y: 0 }], 200)).toEqual([0, 0]);
    const [vx] = releaseSpeed([{ t: 0, x: 0, y: 0 }, { t: 50, x: 50, y: 0 }], 60);
    expect(vx).toBeCloseTo(1000, 6);
  });

  it('flies to a view, arrives exactly, and takes longer the further it goes', () => {
    const camera = make();
    camera.flyTo({ x: 20000, y: 60000, scale: 0.09 });
    expect(camera.target).toEqual({ x: 20000, y: 60000, scale: 0.09 });
    const frames = run(camera);
    expect(camera.cam).toEqual({ x: 20000, y: 60000, scale: 0.09 });
    expect(frames * 16.7).toBeLessThanOrEqual(FEEL.flyMost + 40);
    const a = { x: 0, y: 0, scale: 0.02 };
    expect(flightMs(a, { x: 500, y: 0, scale: 0.02 })).toBeLessThan(flightMs(a, { x: 30000, y: 0, scale: 0.02 }));
  });

  it('flies in a straight zoom, never swinging wide of the path', () => {
    const from = { x: 50000, y: 40000, scale: 0.01 }, to = { x: 20000, y: 60000, scale: 0.08 };
    let before = from;
    for (let i = 1; i <= 20; i++) {
      const cam = flightAt(from, to, i / 20);
      expect(cam.x).toBeLessThanOrEqual(before.x);
      expect(cam.y).toBeGreaterThanOrEqual(before.y);
      expect(cam.scale).toBeGreaterThan(before.scale);
      before = cam;
    }
    expect(before.x).toBeCloseTo(to.x, 6);
    // Zooming in, most of the sideways travel happens early, while the view is still wide.
    expect(flightAt(from, to, 0.5).x).toBeLessThan((from.x + to.x) / 2);
  });

  it('lets new input take over from a flight', () => {
    const camera = make();
    camera.flyTo({ x: 20000, y: 60000 });
    camera.step(0);
    camera.step(100);
    const grabbed = camera.toWorld([600, 400]);
    camera.dragTo(grabbed, [600, 400]);
    expect(camera.moving).toBe(false);
    const rest = { ...camera.cam };
    camera.step(200);
    expect(camera.cam).toEqual(rest);
  });

  it('reads a mouse notch, a line-mode notch and a pinch as sensible steps', () => {
    const notch = wheelFactor({ deltaY: -100, deltaMode: 0, ctrlKey: false });
    expect(notch).toBeGreaterThan(1.15);
    expect(notch).toBeLessThan(1.3);
    expect(wheelFactor({ deltaY: -3, deltaMode: 1, ctrlKey: false })).toBeCloseTo(notch, 1);
    expect(wheelFactor({ deltaY: 100, deltaMode: 0, ctrlKey: false })).toBeCloseTo(1 / notch, 6);
    expect(wheelFactor({ deltaY: -5000, deltaMode: 0, ctrlKey: false })).toBeLessThan(1.7);
    expect(wheelFactor({ deltaY: -8, deltaMode: 0, ctrlKey: true })).toBeGreaterThan(1.05);
  });
});
