import { describe, expect, it } from "vitest";

import {
  WHEEL_DEFAULT_INTERVAL_MS,
  WHEEL_GESTURE_GAP_MS,
  WHEEL_GLIDE_MS,
  WHEEL_MAX_INTERVAL_MS,
  WheelResampler,
  isSteppedWheel,
  wheelEventTime,
} from "./wheel-resampler.js";

const at = (panX: number, panY = 0, zoom = 1) => ({ panX, panY, zoom });

/**
 * Mirror CanvasStage's frame loop: feed constant-velocity input at the given
 * event times, render a frame every `frameMs` while motion is pending, and
 * return how far the canvas moved in each frame.
 */
function frameMotion(
  eventTimes: number[],
  frameMs: number,
  pxPerMs = 0.5,
  firstFrame = eventTimes[0]!,
  dispatchLagMs = 0,
) {
  const resampler = new WheelResampler();
  let shown = at(0);
  let requested = at(0);
  let animating = false;
  let previousTime = eventTimes[0]! - WHEEL_DEFAULT_INTERVAL_MS;
  let nextEvent = 0;
  const motion: number[] = [];
  const end = eventTimes.at(-1)! + dispatchLagMs + 150;
  for (let now = firstFrame; now <= end; now += frameMs) {
    while (nextEvent < eventTimes.length && eventTimes[nextEvent]! + dispatchLagMs <= now) {
      const time = eventTimes[nextEvent]!;
      requested = at(requested.panX - pxPerMs * (time - previousTime));
      previousTime = time;
      resampler.push(time, requested, shown, !animating, time + dispatchLagMs);
      animating = true;
      nextEvent += 1;
    }
    if (!animating) {
      motion.push(0);
      continue;
    }
    const next = resampler.sample(now)!;
    motion.push(shown.panX - next.panX);
    shown = next;
    if (resampler.settled(now)) animating = false;
  }
  return { motion, shown, requested };
}

describe("WheelResampler", () => {
  it("is idle until wheel input arrives", () => {
    const resampler = new WheelResampler();
    expect(resampler.target).toBeNull();
    expect(resampler.sample(100)).toBeNull();
    expect(resampler.settled(100)).toBe(true);
  });

  it("starts a gesture from the displayed viewport and ends exactly on the request", () => {
    const resampler = new WheelResampler();
    resampler.push(1_000, at(-96, -48), at(0));
    expect(resampler.target).toEqual(at(-96, -48));
    expect(resampler.sample(1_000 - WHEEL_DEFAULT_INTERVAL_MS)).toEqual(at(0));
    const midway = resampler.sample(1_000 + WHEEL_DEFAULT_INTERVAL_MS / 2)!;
    expect(midway.panX).toBeCloseTo(-48);
    expect(midway.panY).toBeCloseTo(-24);
    expect(resampler.settled(1_000 + WHEEL_DEFAULT_INTERVAL_MS)).toBe(true);
    expect(resampler.sample(1_000 + WHEEL_DEFAULT_INTERVAL_MS)).toEqual(at(-96, -48));
  });

  it("turns 60 Hz input on a 120 Hz display into motion in every frame", () => {
    const events = Array.from({ length: 30 }, (_, index) => 1_000 + index * (1_000 / 60));
    const { motion, shown, requested } = frameMotion(events, 1_000 / 120);
    const steady = motion.slice(4, -16);
    expect(Math.min(...steady)).toBeGreaterThan(3.5);
    expect(Math.max(...steady)).toBeLessThan(4.9);
    expect(shown).toEqual(requested);
  });

  it("keeps sparse input moving every frame even when frames catch up between events", () => {
    // 30 Hz input whose events land just after a 60 Hz frame: the screen
    // reaches each request before the next one arrives.
    const events = Array.from({ length: 24 }, (_, index) => 1_000.5 + index * (1_000 / 30));
    const { motion, shown, requested } = frameMotion(events, 1_000 / 60, 0.5, 1_000);
    const steady = motion.slice(6, -10);
    expect(Math.min(...steady)).toBeGreaterThan(6);
    expect(Math.max(...steady)).toBeLessThan(10.7);
    expect(shown.panX).toBeCloseTo(requested.panX, 6);
  });

  it("re-anchors on the screen when something else moved the viewport between events", () => {
    const resampler = new WheelResampler();
    resampler.push(1_000, at(-10), at(0));
    resampler.push(1_040, at(-50), at(200), true);
    expect(resampler.sample(1_040 - WHEEL_DEFAULT_INTERVAL_MS)).toEqual(at(200));
  });

  it.each([60, 90, 120, 144, 165, 240])("moves every frame at %i Hz with 60 Hz input delivered a frame late", (hz) => {
    // Browsers hand wheel events to the page at the next frame, so each event
    // arrives up to a frame after its timestamp.
    const events = Array.from({ length: 40 }, (_, index) => 1_000 + index * (1_000 / 60));
    const frame = 1_000 / hz;
    const { motion, shown, requested } = frameMotion(events, frame, 0.5, 1_000, frame * 0.9);
    const expected = 0.5 * frame;
    const steady = motion.slice(Math.ceil(hz / 15), -Math.ceil(hz / 4));
    expect(Math.min(...steady)).toBeGreaterThan(expected * 0.75);
    expect(Math.max(...steady)).toBeLessThan(expected * 1.25);
    expect(shown.panX).toBeCloseTo(requested.panX, 6);
  });

  it.each([60, 144])("evens out 125 Hz input from a high-rate touchpad at %i Hz", (hz) => {
    const events = Array.from({ length: 80 }, (_, index) => 1_000 + index * 8);
    const frame = 1_000 / hz;
    const { motion } = frameMotion(events, frame, 0.5, 1_000, 3);
    const steady = motion.slice(6, -Math.ceil(hz / 4));
    expect(Math.min(...steady)).toBeGreaterThan(0.5 * frame * 0.75);
    expect(Math.max(...steady)).toBeLessThan(0.5 * frame * 1.25);
  });

  it("glides a mouse-wheel notch with ease-out and lands exactly", () => {
    const resampler = new WheelResampler();
    resampler.glide(1_000, at(-100), at(0));
    expect(resampler.target).toEqual(at(-100));
    const positions: number[] = [];
    for (let now = 1_000; now <= 1_000 + WHEEL_GLIDE_MS; now += 1_000 / 120)
      positions.push(resampler.sample(now)!.panX);
    const steps = positions.slice(1).map((value, index) => positions[index]! - value);
    expect(steps.every((step) => step >= 0)).toBe(true);
    expect(steps[0]!).toBeGreaterThan(steps.at(-1)!);
    expect(Math.max(...steps)).toBeLessThan(20);
    expect(resampler.settled(1_000 + WHEEL_GLIDE_MS)).toBe(true);
    expect(resampler.sample(1_000 + WHEEL_GLIDE_MS)).toEqual(at(-100));
  });

  it("retargets a glide from the screen when more notches arrive", () => {
    const resampler = new WheelResampler();
    resampler.glide(1_000, at(-100), at(0));
    const midway = resampler.sample(1_040)!;
    resampler.glide(1_040, at(-200), midway);
    expect(resampler.sample(1_040)).toEqual(midway);
    expect(resampler.sample(1_040 + WHEEL_GLIDE_MS)).toEqual(at(-200));
  });

  it("switches from a glide to tracking from the screen", () => {
    const resampler = new WheelResampler();
    resampler.glide(1_000, at(-100), at(0));
    resampler.push(1_050, at(-110), at(-80));
    expect(resampler.sample(1_050 - WHEEL_DEFAULT_INTERVAL_MS)).toEqual(at(-80));
    expect(resampler.sample(2_000)).toEqual(at(-110));
  });

  it("evens out irregular trackpad timing", () => {
    const pattern = [8, 14, 9, 20, 11, 16];
    const events = [1_000];
    for (let index = 0; index < 60; index += 1) events.push(events.at(-1)! + pattern[index % pattern.length]!);
    const { motion, shown, requested } = frameMotion(events, 1_000 / 60);
    const steady = motion.slice(4, -10);
    const mean = steady.reduce((sum, value) => sum + value, 0) / steady.length;
    expect(Math.min(...steady)).toBeGreaterThan(mean * 0.5);
    expect(Math.max(...steady)).toBeLessThan(mean * 1.5);
    expect(shown.panX).toBeCloseTo(requested.panX, 6);
  });

  it("keeps a cursor-anchored zoom anchored in interpolated frames", () => {
    const resampler = new WheelResampler();
    const anchor = 400;
    const zoomAround = (zoom: number) => at(anchor - ((anchor - 100) * zoom) / 1, 0, zoom);
    resampler.push(1_000, zoomAround(1.2), zoomAround(1));
    resampler.push(1_016, zoomAround(1.5), zoomAround(1));
    const frame = resampler.sample(1_024)!;
    expect(frame.zoom).toBeCloseTo(1.35, 6);
    // The world point under the anchor stays the same as at zoom 1.
    expect((anchor - frame.panX) / frame.zoom).toBeCloseTo(anchor - 100, 6);
  });

  it("folds coalesced events into the newest sample", () => {
    const resampler = new WheelResampler();
    resampler.push(1_000, at(-10), at(0));
    resampler.push(1_000, at(-20), at(0));
    expect(resampler.target).toEqual(at(-20));
    expect(resampler.sample(2_000)).toEqual(at(-20));
  });

  it("starts a new gesture from the screen after a pause", () => {
    const resampler = new WheelResampler();
    resampler.push(1_000, at(-10), at(0));
    resampler.push(1_000 + WHEEL_GESTURE_GAP_MS + 1, at(-30), at(-12));
    expect(resampler.sample(1_000 + WHEEL_GESTURE_GAP_MS + 1 - WHEEL_DEFAULT_INTERVAL_MS)).toEqual(at(-12));
  });

  it("bounds the added latency when input is sparse", () => {
    const resampler = new WheelResampler();
    resampler.push(1_000, at(-10), at(0));
    resampler.push(1_090, at(-20), at(0));
    resampler.push(1_180, at(-30), at(0));
    expect(resampler.delay()).toBe(WHEEL_MAX_INTERVAL_MS);
  });

  it("falls back to the performance clock for implausible event timestamps", () => {
    expect(wheelEventTime({ timeStamp: 5_000 }, 5_010)).toBe(5_000);
    expect(wheelEventTime({ timeStamp: 0 }, 5_010)).toBe(5_010);
    expect(wheelEventTime({ timeStamp: 1_795_000_000_000 }, 5_010)).toBe(5_010);
  });
});

describe("isSteppedWheel", () => {
  const event = (deltaY: number, wheelDeltaY: number, extra: Record<string, number> = {}) => ({
    deltaMode: 0,
    deltaX: 0,
    deltaY,
    wheelDeltaX: 0,
    wheelDeltaY,
    ...extra,
  });

  it("recognizes Chromium mouse-wheel notches on Windows, Linux and macOS", () => {
    expect(isSteppedWheel(event(100, -120))).toBe(true);
    expect(isSteppedWheel(event(53, -120))).toBe(true);
    expect(isSteppedWheel(event(-200, 240))).toBe(true);
    expect(isSteppedWheel(event(0, 0, { deltaX: 100, wheelDeltaX: -120 }))).toBe(true);
  });

  it("treats line and page deltas as notches", () => {
    expect(isSteppedWheel({ deltaMode: 1, deltaX: 0, deltaY: 3 })).toBe(true);
    expect(isSteppedWheel({ deltaMode: 2, deltaX: 0, deltaY: 1 })).toBe(true);
  });

  it("keeps trackpads, pinch and free-spinning wheels continuous", () => {
    expect(isSteppedWheel(event(4, -12))).toBe(false);
    expect(isSteppedWheel(event(2.5, -3, { deltaX: 7, wheelDeltaX: -21 }))).toBe(false);
    expect(isSteppedWheel(event(12, -15))).toBe(false);
    expect(isSteppedWheel({ deltaMode: 0, deltaX: 3, deltaY: 1 })).toBe(false);
  });

  it("keeps a notch-like value inside continuous input continuous", () => {
    expect(isSteppedWheel(event(40, -120), 10)).toBe(false);
    expect(isSteppedWheel(event(40, -120), 500)).toBe(true);
  });

  it("never treats a touchpad pinch as a stepped wheel", () => {
    expect(isSteppedWheel(event(100, -120), Number.POSITIVE_INFINITY, true)).toBe(false);
    expect(isSteppedWheel({ deltaMode: 1, deltaX: 0, deltaY: 1 }, Number.POSITIVE_INFINITY, true)).toBe(false);
  });
});
