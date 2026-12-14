import type { Viewport } from "../model/types";

/** A new wheel gesture starts when input pauses for longer than this. */
export const WHEEL_GESTURE_GAP_MS = 100;
/** Assumed input interval before a gesture has produced two real events. */
export const WHEEL_DEFAULT_INTERVAL_MS = 16;
export const WHEEL_MIN_INTERVAL_MS = 4;
export const WHEEL_MAX_INTERVAL_MS = 34;
/** Upper bound on the dispatch latency the resampler compensates for. */
export const WHEEL_MAX_DISPATCH_LAG_MS = 24;
/** How long one notch of a stepped mouse wheel glides, like native smooth scrolling. */
export const WHEEL_GLIDE_MS = 150;
/** A notch-like event this soon after continuous input is still part of that input. */
const PRECISE_STREAM_MS = 120;
const MAX_SAMPLES = 8;

interface ViewportSample {
  t: number;
  /** How long after `t` the event reached the page. */
  lag: number;
  viewport: Viewport;
}

interface Glide {
  start: number;
  from: Viewport;
  to: Viewport;
}

function sameViewport(a: Viewport, b: Viewport): boolean {
  return a.panX === b.panX && a.panY === b.panY && a.zoom === b.zoom;
}

function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

function lerpViewport(from: Viewport, to: Viewport, amount: number): Viewport {
  return {
    panX: lerp(from.panX, to.panX, amount),
    panY: lerp(from.panY, to.panY, amount),
    zoom: lerp(from.zoom, to.zoom, amount),
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const easeOutCubic = (amount: number) => 1 - (1 - amount) ** 3;

/**
 * Turns wheel input into evenly paced viewport motion on any device, OS and
 * display refresh rate. Everything is driven by timestamps, never by frame
 * counts, so 60, 120, 144 or 240 Hz displays all get motion in every frame.
 *
 * Continuous input (trackpads, touchpad pinch, free-spinning wheels) is
 * resampled. Input devices do not report in step with the display, and the
 * browser delivers wheel events to the page once per frame, so applying each
 * event as it arrives moves the canvas twice as far in some frames and not at
 * all in others: judder at a steady frame rate (worst with 60 Hz momentum on a
 * 120 Hz display). Native scrolling hides this by resampling input; the canvas
 * pans in script, so it does the same here. Each frame shows the requested
 * viewport as it was one input interval plus one delivery delay ago,
 * interpolated between the two surrounding events.
 *
 * Stepped mouse wheels jump ~100 px per notch with long pauses in between, so
 * there is nothing to interpolate. Each notch instead glides with ease-out,
 * retargeting when further notches arrive, as native smooth scrolling does.
 *
 * Motion is exact either way: once input stops, the final request is shown.
 * Linear interpolation is also exact for cursor-anchored zoom: with a fixed
 * anchor, pan is linear in zoom, so in-between frames keep the anchor still.
 */
export class WheelResampler {
  private samples: ViewportSample[] = [];
  private gliding: Glide | null = null;

  /** The latest requested viewport, or null when no wheel motion is pending. */
  get target(): Viewport | null {
    return this.gliding?.to ?? this.samples.at(-1)?.viewport ?? null;
  }

  /**
   * Record the viewport requested by a continuous wheel event at `time` (its
   * timestamp) that reached the page at `receivedAt`. `displayed` is what is
   * on screen now; it anchors the first frame of a new gesture.
   *
   * Pass `idle` when no frame is pending, i.e. the screen has caught up with
   * every earlier request. The input history is kept across such pauses so
   * sparse input (for example 30 Hz momentum) keeps its cadence, unless
   * something else moved the viewport in the meantime.
   */
  push(time: number, viewport: Viewport, displayed: Viewport, idle = false, receivedAt = time): void {
    const lag = clamp(receivedAt - time, 0, WHEEL_MAX_DISPATCH_LAG_MS);
    const last = this.samples.at(-1);
    if (
      this.gliding ||
      !last ||
      time - last.t > WHEEL_GESTURE_GAP_MS ||
      time < last.t - WHEEL_GESTURE_GAP_MS ||
      (idle && !sameViewport(last.viewport, displayed))
    ) {
      this.gliding = null;
      this.samples = [{ t: time - WHEEL_DEFAULT_INTERVAL_MS, lag, viewport: { ...displayed } }];
    } else if (time <= last.t && this.samples.length > 1) {
      // Coalesced or out-of-order timestamps: fold into the newest sample.
      last.viewport = { ...viewport };
      return;
    }
    const previous = this.samples.at(-1)!;
    this.samples.push({ t: Math.max(time, previous.t + 1), lag, viewport: { ...viewport } });
    if (this.samples.length > MAX_SAMPLES) this.samples.splice(0, this.samples.length - MAX_SAMPLES);
  }

  /** Glide from what is on screen to `viewport`, starting at the event time. */
  glide(time: number, viewport: Viewport, displayed: Viewport): void {
    this.samples = [];
    this.gliding = { start: time, from: { ...displayed }, to: { ...viewport } };
  }

  /**
   * How far behind the newest input frames are rendered: one input interval,
   * so a frame always lies between two events, plus the delivery delay, so it
   * still does in the frames before the next event reaches the page.
   */
  delay(): number {
    const { samples } = this;
    if (samples.length === 0) return WHEEL_DEFAULT_INTERVAL_MS;
    const intervals: number[] = [];
    for (let index = 1; index < samples.length; index += 1) intervals.push(samples[index]!.t - samples[index - 1]!.t);
    const interval =
      intervals.length === 0
        ? WHEEL_DEFAULT_INTERVAL_MS
        : clamp(median(intervals), WHEEL_MIN_INTERVAL_MS, WHEEL_MAX_INTERVAL_MS);
    return interval + median(samples.map((sample) => sample.lag));
  }

  /** The viewport to show in a frame starting at `now`. */
  sample(now: number): Viewport | null {
    const { gliding, samples } = this;
    if (gliding) {
      const progress = clamp((now - gliding.start) / WHEEL_GLIDE_MS, 0, 1);
      return progress >= 1 ? { ...gliding.to } : lerpViewport(gliding.from, gliding.to, easeOutCubic(progress));
    }
    if (samples.length === 0) return null;
    const at = now - this.delay();
    const first = samples[0]!;
    const last = samples.at(-1)!;
    if (at <= first.t) return { ...first.viewport };
    if (at >= last.t) return { ...last.viewport };
    let index = 1;
    while (samples[index]!.t < at) index += 1;
    const before = samples[index - 1]!;
    const after = samples[index]!;
    return lerpViewport(before.viewport, after.viewport, (at - before.t) / (after.t - before.t));
  }

  /** True once the frame at `now` shows the final requested viewport. */
  settled(now: number): boolean {
    if (this.gliding) return now - this.gliding.start >= WHEEL_GLIDE_MS;
    const last = this.samples.at(-1);
    return !last || now - this.delay() >= last.t;
  }

  reset(): void {
    this.samples = [];
    this.gliding = null;
  }
}

/**
 * Event timestamps share the performance clock in current engines; fall back
 * to it when an engine reports something else (epoch time or zero).
 */
export function wheelEventTime(event: Pick<Event, "timeStamp">, now = performance.now()): number {
  const time = event.timeStamp;
  return Number.isFinite(time) && time > 0 && Math.abs(now - time) < 1_000 ? time : now;
}

type WheelLike = Pick<WheelEvent, "deltaMode" | "deltaX" | "deltaY"> & {
  wheelDeltaX?: number;
  wheelDeltaY?: number;
};

const isNotch = (value: number) => value !== 0 && Math.abs(value) % 120 === 0;

/**
 * Tells stepped mouse-wheel notches from continuous input. Line and page
 * deltas are always notches. Chromium reports pixel deltas for every device on
 * every OS but keeps the legacy `wheelDelta` at exact multiples of 120 per
 * notch, while trackpads and free-spinning wheels produce arbitrary values.
 * A notch-like value inside a stream of continuous input is treated as part
 * of that stream, so a trackpad event that happens to hit a multiple of 120
 * does not switch modes mid-gesture.
 */
export function isSteppedWheel(
  event: WheelLike,
  msSinceContinuousInput = Number.POSITIVE_INFINITY,
  pinch = false,
): boolean {
  // Touchpad pinch arrives as a ctrl+wheel stream with no physical Ctrl key.
  // Windows precision touchpads can report it with line deltas or deltas that
  // look like mouse notches, so never glide it as a stepped wheel.
  if (pinch) return false;
  if (event.deltaMode !== 0) return true;
  if (msSinceContinuousInput < PRECISE_STREAM_MS) return false;
  const x = event.wheelDeltaX ?? 0;
  const y = event.wheelDeltaY ?? 0;
  if (x === 0 && y === 0) return false;
  return (y === 0 || isNotch(y)) && (x === 0 || isNotch(x));
}
