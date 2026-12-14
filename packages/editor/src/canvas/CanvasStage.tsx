import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";

import type { Point } from "@dumb-diagrams/runtime/core";
import { isStudioDrag } from "../catalog-dnd";
import type { Viewport } from "../model/types";
import { IconFit, IconFolderOpen } from "../ui/icons";
import { WheelResampler, isSteppedWheel, wheelEventTime } from "./wheel-resampler";

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.5;
const VIEWPORT_COMMIT_DELAY_MS = 120;
const WHEEL_ZOOM_SENSITIVITY = 0.002;
/** Browsers report a pinch as deltaY = -100 * ln(scale), so this follows the fingers 1:1. */
const PINCH_ZOOM_SENSITIVITY = 0.01;
/** Keeps a notch-sized "pinch", as some touchpad drivers send, from jumping. */
const PINCH_MAX_DELTA = 25;

/** The first frame leaves the app chrome and some of the surrounding canvas visible. */
export const DEFAULT_VIEWPORT_ZOOM = 0.9;
export const DEFAULT_VIEWPORT_TOP_MARGIN = 96;
export const DEFAULT_VIEWPORT_LEFT_MARGIN = 96;
export const DEFAULT_VIEWPORT_RIGHT_MARGIN = 40;
export const DEFAULT_VIEWPORT_BOTTOM_MARGIN = 96;
export const DEFAULT_EMPTY_CANVAS_WIDTH = 480;
export const DEFAULT_EMPTY_CANVAS_HEIGHT = 240;

export type { Viewport } from "../model/types";

export interface ViewportChangeOptions {
  userInitiated?: boolean;
}

export type CanvasSelectionMode = "replace" | "add" | "toggle";

export interface CanvasMarqueeGesture {
  rect: { x: number; y: number; w: number; h: number };
  mode: CanvasSelectionMode;
}

export function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

export function normalizedWheelDelta(value: number, deltaMode: number, pageSize: number): number {
  if (deltaMode === 1) return value * 16;
  if (deltaMode === 2) return value * pageSize;
  return value;
}

export function isFileDrag(dataTransfer: DataTransfer): boolean {
  if (isStudioDrag(Array.from(dataTransfer.types))) return false;
  return (
    Array.from(dataTransfer.types).includes("Files") ||
    Array.from(dataTransfer.items).some((item) => item.kind === "file") ||
    dataTransfer.files.length > 0
  );
}

/**
 * Center a diagram when it fits, while keeping a safe starting margin when it
 * is wider or taller than the viewport. Empty diagrams use the same framing
 * as the visible empty-canvas card instead of being positioned at x=0.
 */
export function defaultViewportForContent(
  stageWidth: number,
  contentWidth: number,
  stageHeight = 0,
  contentHeight = 0,
): Viewport {
  const width = Math.max(0, contentWidth) || DEFAULT_EMPTY_CANVAS_WIDTH;
  const height = Math.max(0, contentHeight) || DEFAULT_EMPTY_CANVAS_HEIGHT;
  const horizontalFit =
    stageWidth > 0
      ? (stageWidth - DEFAULT_VIEWPORT_LEFT_MARGIN - DEFAULT_VIEWPORT_RIGHT_MARGIN) / width
      : Number.POSITIVE_INFINITY;
  const verticalFit =
    stageHeight > 0
      ? (stageHeight - DEFAULT_VIEWPORT_TOP_MARGIN - DEFAULT_VIEWPORT_BOTTOM_MARGIN) / height
      : Number.POSITIVE_INFINITY;
  const zoom = clampZoom(Math.min(DEFAULT_VIEWPORT_ZOOM, horizontalFit, verticalFit));
  const scaledWidth = width * zoom;
  const scaledHeight = height * zoom;
  const centeredX = (stageWidth - scaledWidth) / 2;
  const centeredY = (stageHeight - scaledHeight) / 2;

  return {
    panX:
      stageWidth > 0
        ? Math.max(
            DEFAULT_VIEWPORT_LEFT_MARGIN,
            Math.min(centeredX, stageWidth - scaledWidth - DEFAULT_VIEWPORT_RIGHT_MARGIN),
          )
        : DEFAULT_VIEWPORT_LEFT_MARGIN,
    panY: stageHeight > 0 ? Math.max(DEFAULT_VIEWPORT_TOP_MARGIN, centeredY) : DEFAULT_VIEWPORT_TOP_MARGIN,
    zoom,
  };
}

/**
 * True when none of the diagram's bounding box intersects the visible stage.
 */
export function isContentOffscreen(
  viewport: Viewport,
  contentSize: { x?: number; y?: number; width: number; height: number } | undefined,
  stageWidth: number,
  stageHeight: number,
): boolean {
  if (!contentSize || stageWidth <= 0 || stageHeight <= 0) return false;
  const width = Math.max(0, contentSize.width);
  const height = Math.max(0, contentSize.height);
  if (width === 0 || height === 0) return false;
  const left = (contentSize.x ?? 0) * viewport.zoom + viewport.panX;
  const top = (contentSize.y ?? 0) * viewport.zoom + viewport.panY;
  const right = left + width * viewport.zoom;
  const bottom = top + height * viewport.zoom;
  return right <= 0 || left >= stageWidth || bottom <= 0 || top >= stageHeight;
}

/** Matches the portrait-phone block in styles/responsive.css. */
const PHONE_LAYOUT_QUERY = "(max-width: 479px)";

/** Centroid of the active touches, plus the spread of the first two for pinch zoom. */
function touchSpread(points: Iterable<Point>): Point & { distance: number } {
  const list = [...points];
  const x = list.reduce((sum, point) => sum + point.x, 0) / list.length;
  const y = list.reduce((sum, point) => sum + point.y, 0) / list.length;
  const [a, b] = list;
  return { x, y, distance: a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 };
}

export function CanvasStage({
  children,
  id,
  viewport,
  onViewportChange,
  onBackgroundClick,
  onFitRequest,
  onCatalogDragOver,
  onCatalogDrop,
  onFileDrop,
  onContextMenu,
  marqueeEnabled = false,
  onMarqueePreview,
  onMarqueeCommit,
  contentSize,
  contentBounds,
  defaultFrameKey = 0,
}: {
  children: ReactNode;
  id?: string;
  viewport: Viewport;
  onViewportChange: (next: Viewport, options?: ViewportChangeOptions) => void;
  onBackgroundClick: () => void;
  onFitRequest?: (fit: () => void) => void;
  onCatalogDragOver?: (event: DragEvent<HTMLDivElement>) => void;
  onCatalogDrop?: (event: DragEvent<HTMLDivElement>, point: { x: number; y: number }) => void;
  onFileDrop?: (files: FileList, point: Point) => void;
  onContextMenu?: (clientX: number, clientY: number, point: { x: number; y: number }) => void;
  marqueeEnabled?: boolean;
  onMarqueePreview?: (gesture: CanvasMarqueeGesture | null) => void;
  onMarqueeCommit?: (rect: CanvasMarqueeGesture["rect"], mode: CanvasSelectionMode) => void;
  contentSize?: { x?: number; y?: number; width: number; height: number };
  contentBounds?: { x?: number; y?: number; width: number; height: number };
  defaultFrameKey?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const [panning, setPanning] = useState(false);
  const [fileDropActive, setFileDropActive] = useState(false);
  const [contentOffscreen, setContentOffscreen] = useState(false);
  const contentOffscreenRef = useRef(false);
  const activeBounds = contentBounds ?? contentSize;
  const contentBoundsRef = useRef(activeBounds);
  contentBoundsRef.current = activeBounds;
  const stageSizeRef = useRef({ width: 0, height: 0 });
  const spaceRef = useRef(false);
  const interactivePointerRef = useRef(false);
  const framedKeyRef = useRef<number | null>(null);
  const viewportRef = useRef(viewport);
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;
  const pendingViewportRef = useRef<Viewport | null>(null);
  const pendingViewportOptionsRef = useRef<ViewportChangeOptions | undefined>(undefined);
  const viewportCommitTimerRef = useRef<number | null>(null);
  const wheelFrameRef = useRef<number | null>(null);
  const wheelResamplerRef = useRef<WheelResampler | null>(null);
  wheelResamplerRef.current ??= new WheelResampler();

  const syncOffscreen = useCallback((next: Viewport) => {
    const { width, height } = stageSizeRef.current;
    const offscreen = isContentOffscreen(next, contentBoundsRef.current, width, height);
    if (offscreen !== contentOffscreenRef.current) {
      contentOffscreenRef.current = offscreen;
      setContentOffscreen(offscreen);
    }
  }, []);

  const applyViewport = useCallback(
    (next: Viewport) => {
      viewportRef.current = next;
      if (worldRef.current) {
        worldRef.current.style.transform = `translate3d(${next.panX}px, ${next.panY}px, 0) scale(${next.zoom})`;
      }
      syncOffscreen(next);
    },
    [syncOffscreen],
  );

  const flushViewportChange = useCallback(() => {
    if (viewportCommitTimerRef.current !== null) {
      window.clearTimeout(viewportCommitTimerRef.current);
      viewportCommitTimerRef.current = null;
    }
    const next = pendingViewportRef.current;
    if (!next) return;
    pendingViewportRef.current = null;
    const options = pendingViewportOptionsRef.current;
    pendingViewportOptionsRef.current = undefined;
    onViewportChangeRef.current(next, options);
  }, []);

  const previewViewportChange = useCallback(
    (next: Viewport, options?: ViewportChangeOptions) => {
      applyViewport(next);
      pendingViewportRef.current = next;
      pendingViewportOptionsRef.current = options;
    },
    [applyViewport],
  );

  const enqueueViewportChange = useCallback(
    (next: Viewport, options?: ViewportChangeOptions) => {
      previewViewportChange(next, options);
      if (viewportCommitTimerRef.current !== null) {
        window.clearTimeout(viewportCommitTimerRef.current);
      }
      viewportCommitTimerRef.current = window.setTimeout(flushViewportChange, VIEWPORT_COMMIT_DELAY_MS);
    },
    [flushViewportChange, previewViewportChange],
  );

  useLayoutEffect(() => {
    // During a wheel or pan gesture the DOM transform is intentionally ahead
    // of persisted React state. Do not snap it back if unrelated UI rerenders.
    if (pendingViewportRef.current === null) applyViewport(viewport);
  }, [applyViewport, viewport]);

  useEffect(
    () => () => {
      if (viewportCommitTimerRef.current !== null) {
        window.clearTimeout(viewportCommitTimerRef.current);
      }
      viewportCommitTimerRef.current = null;
      pendingViewportRef.current = null;
      pendingViewportOptionsRef.current = undefined;
      if (wheelFrameRef.current !== null) window.cancelAnimationFrame(wheelFrameRef.current);
      wheelFrameRef.current = null;
      wheelResamplerRef.current?.reset();
    },
    [],
  );

  /** Stop wheel motion where it is, e.g. when a drag pan takes over. */
  const cancelWheelMotion = useCallback(() => {
    if (wheelFrameRef.current !== null) window.cancelAnimationFrame(wheelFrameRef.current);
    wheelFrameRef.current = null;
    wheelResamplerRef.current?.reset();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.target as Element)?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (event.code === "Space" && !event.repeat) spaceRef.current = true;
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") spaceRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !contentSize) return;

    const frameIfNeeded = () => {
      if (framedKeyRef.current === defaultFrameKey) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;

      framedKeyRef.current = defaultFrameKey;
      const framed = defaultViewportForContent(rect.width, contentSize.width, rect.height, contentSize.height);
      onViewportChange(
        {
          ...framed,
          panX: framed.panX - (contentSize.x ?? 0) * framed.zoom,
          panY: framed.panY - (contentSize.y ?? 0) * framed.zoom,
        },
        { userInitiated: false },
      );
    };

    frameIfNeeded();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(frameIfNeeded);
    observer.observe(el);
    return () => observer.disconnect();
  }, [contentSize, defaultFrameKey, onViewportChange]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const updateSize = () => {
      stageSizeRef.current = { width: el.clientWidth, height: el.clientHeight };
      syncOffscreen(viewportRef.current);
    };
    updateSize();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeBounds, syncOffscreen]);

  const fitToCanvas = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const world = el.querySelector(".canvas-world") as HTMLElement | null;
    if (!world) return;
    const content = world.querySelector(".canvas-artboard, .empty-canvas") as HTMLElement | null;
    if (!content) return;
    cancelWheelMotion();
    if (viewportCommitTimerRef.current !== null) {
      window.clearTimeout(viewportCommitTimerRef.current);
      viewportCommitTimerRef.current = null;
    }
    pendingViewportRef.current = null;
    pendingViewportOptionsRef.current = undefined;
    const rect = el.getBoundingClientRect();
    const cw = content.scrollWidth || parseInt(content.getAttribute("width") ?? "800", 10);
    const ch = content.scrollHeight || parseInt(content.getAttribute("height") ?? "600", 10);
    const padding = 48;
    const scale = clampZoom(Math.min((rect.width - padding * 2) / cw, (rect.height - padding * 2) / ch));
    const next = {
      panX: (rect.width - cw * scale) / 2 - content.offsetLeft * scale,
      panY: (rect.height - ch * scale) / 2 - content.offsetTop * scale,
      zoom: scale,
    };
    applyViewport(next);
    onViewportChange(next);
  }, [applyViewport, cancelWheelMotion, onViewportChange]);

  useEffect(() => {
    onFitRequest?.(fitToCanvas);
  }, [fitToCanvas, onFitRequest]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const resampler = wheelResamplerRef.current!;
    let lastContinuousWheelAt = Number.NEGATIVE_INFINITY;
    const step = (now: number) => {
      wheelFrameRef.current = null;
      const next = resampler.sample(now);
      if (!next) return;
      enqueueViewportChange(next, { userInitiated: true });
      // Keep the input history: the next event may still belong to this gesture.
      if (resampler.settled(now)) return;
      wheelFrameRef.current = window.requestAnimationFrame(step);
    };

    // A pinch gesture is delivered as a wheel event with ctrlKey set even though
    // Ctrl is not held. Tracking the real key tells it apart from Ctrl+mouse wheel.
    let ctrlHeld = false;
    const onKey = (e: KeyboardEvent) => {
      ctrlHeld = e.ctrlKey;
    };
    const onBlur = () => {
      ctrlHeld = false;
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("blur", onBlur);

    const onWheel = (e: WheelEvent) => {
      const pinch = e.ctrlKey && !ctrlHeld;
      e.preventDefault();
      e.stopPropagation();
      // While frames are pending, continue from the requested viewport rather
      // than the resampled frame on screen.
      const idle = wheelFrameRef.current === null;
      const cur = (idle ? null : resampler.target) ?? viewportRef.current;
      const deltaX = normalizedWheelDelta(e.deltaX, e.deltaMode, el.clientWidth);
      const deltaY = normalizedWheelDelta(e.deltaY, e.deltaMode, el.clientHeight);
      let next: Viewport;
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        const exponent = pinch
          ? -Math.max(-PINCH_MAX_DELTA, Math.min(PINCH_MAX_DELTA, deltaY)) * PINCH_ZOOM_SENSITIVITY
          : -deltaY * WHEEL_ZOOM_SENSITIVITY;
        const zoom = clampZoom(cur.zoom * Math.exp(exponent));
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        next = {
          panX: cx - ((cx - cur.panX) * zoom) / cur.zoom,
          panY: cy - ((cy - cur.panY) * zoom) / cur.zoom,
          zoom,
        };
      } else {
        next = {
          ...cur,
          panX: cur.panX - deltaX,
          panY: cur.panY - deltaY,
        };
      }
      const receivedAt = performance.now();
      const time = wheelEventTime(e, receivedAt);
      if (isSteppedWheel(e, time - lastContinuousWheelAt, pinch)) {
        resampler.glide(time, next, viewportRef.current);
      } else {
        lastContinuousWheelAt = time;
        resampler.push(time, next, viewportRef.current, idle, receivedAt);
      }
      if (idle) wheelFrameRef.current = window.requestAnimationFrame(step);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [enqueueViewportChange]);

  return (
    <div
      ref={ref}
      id={id}
      className={`canvas-stage${panning ? " is-panning" : ""}`}
      data-testid="canvas-stage"
      role="tabpanel"
      tabIndex={0}
      aria-label="Diagram canvas"
      data-marquee-enabled={marqueeEnabled ? "true" : "false"}
      onDragEnter={(event) => {
        if (!isFileDrag(event.dataTransfer)) return;
        event.preventDefault();
        setFileDropActive(true);
      }}
      onDragOver={(event) => {
        if (isFileDrag(event.dataTransfer)) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setFileDropActive(true);
          return;
        }
        onCatalogDragOver?.(event);
      }}
      onDragLeave={(event) => {
        if (!fileDropActive) return;
        const nextTarget = event.relatedTarget;
        if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
        setFileDropActive(false);
      }}
      onDrop={(event) => {
        setFileDropActive(false);
        const rect = event.currentTarget.getBoundingClientRect();
        const current = viewportRef.current;
        const point = {
          x: (event.clientX - rect.left - current.panX) / current.zoom,
          y: (event.clientY - rect.top - current.panY) / current.zoom,
        };
        if (isFileDrag(event.dataTransfer)) {
          event.preventDefault();
          onFileDrop?.(event.dataTransfer.files, point);
          return;
        }
        onCatalogDrop?.(event, point);
      }}
      onClick={(event) => {
        if (interactivePointerRef.current) {
          interactivePointerRef.current = false;
          return;
        }
        const target = event.target as Element;
        if (!target.closest("[data-interactive]")) onBackgroundClick();
      }}
      onContextMenu={(event) => {
        if (event.defaultPrevented) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        const current = viewportRef.current;
        onContextMenu?.(event.clientX, event.clientY, {
          x: (event.clientX - rect.left - current.panX) / current.zoom,
          y: (event.clientY - rect.top - current.panY) / current.zoom,
        });
      }}
      onPointerDownCapture={(event) => {
        // Keep this through the corresponding click. Some engines dispatch
        // click after zero-delay timers, and selection can replace its target.
        interactivePointerRef.current = Boolean((event.target as Element).closest("[data-interactive]"));
        if (
          !(event.target as Element).closest("input, textarea, select, [contenteditable=true]") &&
          document.activeElement instanceof HTMLElement
        )
          document.activeElement.blur();
      }}
      onPointerDown={(e) => {
        // Phones have no room for marquee selection: one finger pans the canvas and two pinch-zoom it.
        if (
          e.pointerType === "touch" &&
          window.matchMedia(PHONE_LAYOUT_QUERY).matches &&
          !(e.target as Element).closest("[data-interactive]")
        ) {
          e.preventDefault();
          cancelWheelMotion();
          const rect = e.currentTarget.getBoundingClientRect();
          const points = new Map<number, Point>([[e.pointerId, { x: e.clientX, y: e.clientY }]]);
          let origin = viewportRef.current;
          let start = touchSpread(points.values());
          const reanchor = () => {
            origin = viewportRef.current;
            start = touchSpread(points.values());
          };
          const add = (ev: PointerEvent) => {
            if (ev.pointerType !== "touch") return;
            // A second finger joins the gesture even when it lands on a diagram item.
            ev.preventDefault();
            ev.stopPropagation();
            points.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
            reanchor();
          };
          const move = (ev: PointerEvent) => {
            if (!points.has(ev.pointerId)) return;
            points.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
            const now = touchSpread(points.values());
            if (Math.hypot(now.x - start.x, now.y - start.y) < 1 && now.distance === start.distance) return;
            setPanning(true);
            interactivePointerRef.current = true;
            const zoom =
              start.distance && now.distance ? clampZoom((origin.zoom * now.distance) / start.distance) : origin.zoom;
            const worldX = (start.x - rect.left - origin.panX) / origin.zoom;
            const worldY = (start.y - rect.top - origin.panY) / origin.zoom;
            previewViewportChange(
              { zoom, panX: now.x - rect.left - worldX * zoom, panY: now.y - rect.top - worldY * zoom },
              { userInitiated: true },
            );
          };
          const end = (ev: PointerEvent) => {
            if (!points.delete(ev.pointerId)) return;
            if (points.size) {
              reanchor();
              return;
            }
            flushViewportChange();
            setPanning(false);
            window.removeEventListener("pointerdown", add, true);
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", end);
            window.removeEventListener("pointercancel", end);
          };
          window.addEventListener("pointerdown", add, true);
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", end);
          window.addEventListener("pointercancel", end);
          return;
        }
        const shouldPan = e.button === 1 || (e.button === 0 && spaceRef.current);
        if (shouldPan) {
          if (e.button === 0 && (e.target as Element).closest("[data-interactive]")) return;
          e.preventDefault();
          cancelWheelMotion();
          const startX = e.clientX;
          const startY = e.clientY;
          const origin = viewportRef.current;
          let dragged = false;
          const move = (ev: PointerEvent) => {
            const dx = ev.clientX - startX;
            const dy = ev.clientY - startY;
            if (!dragged && (dx !== 0 || dy !== 0)) {
              dragged = true;
              setPanning(true);
              interactivePointerRef.current = true;
            }
            if (!dragged) return;
            previewViewportChange(
              {
                ...origin,
                panX: origin.panX + dx,
                panY: origin.panY + dy,
              },
              { userInitiated: true },
            );
          };
          const finishPan = () => {
            flushViewportChange();
            setPanning(false);
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", finishPan);
            window.removeEventListener("pointercancel", finishPan);
          };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", finishPan);
          window.addEventListener("pointercancel", finishPan);
          return;
        }

        if (e.button !== 0 || !marqueeEnabled || (e.target as Element).closest("[data-interactive]")) return;
        e.preventDefault();
        const stageRect = e.currentTarget.getBoundingClientRect();
        const toWorld = (clientX: number, clientY: number) => {
          const current = viewportRef.current;
          return {
            x: (clientX - stageRect.left - current.panX) / current.zoom,
            y: (clientY - stageRect.top - current.panY) / current.zoom,
          };
        };
        const startClient = { x: e.clientX, y: e.clientY };
        const start = toWorld(e.clientX, e.clientY);
        const mode: CanvasSelectionMode = e.metaKey || e.ctrlKey ? "toggle" : e.shiftKey ? "add" : "replace";
        let dragged = false;
        const worldEl = worldRef.current;
        const gestureAt = (clientX: number, clientY: number): CanvasMarqueeGesture => {
          const current = toWorld(clientX, clientY);
          return {
            mode,
            rect: {
              x: Math.min(start.x, current.x),
              y: Math.min(start.y, current.y),
              w: Math.abs(current.x - start.x),
              h: Math.abs(current.y - start.y),
            },
          };
        };
        let pendingMarquee: CanvasMarqueeGesture | null = null;
        let marqueeRafId = 0;
        const cancelMarqueeRaf = () => {
          if (marqueeRafId) {
            window.cancelAnimationFrame(marqueeRafId);
            marqueeRafId = 0;
          }
          pendingMarquee = null;
        };
        const move = (event: PointerEvent) => {
          if (!dragged && Math.hypot(event.clientX - startClient.x, event.clientY - startClient.y) <= 4) return;
          if (!dragged) {
            dragged = true;
            interactivePointerRef.current = true;
            if (worldEl) worldEl.style.pointerEvents = "none";
          }
          pendingMarquee = gestureAt(event.clientX, event.clientY);
          if (!marqueeRafId) {
            marqueeRafId = window.requestAnimationFrame(() => {
              marqueeRafId = 0;
              if (pendingMarquee) {
                const next = pendingMarquee;
                pendingMarquee = null;
                onMarqueePreview?.(next);
              }
            });
          }
        };
        const cleanup = () => {
          cancelMarqueeRaf();
          if (worldEl) worldEl.style.pointerEvents = "";
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          window.removeEventListener("pointercancel", cancel);
        };
        const up = (event: PointerEvent) => {
          cleanup();
          if (!dragged) return;
          const gesture = gestureAt(event.clientX, event.clientY);
          onMarqueePreview?.(null);
          onMarqueeCommit?.(gesture.rect, gesture.mode);
        };
        const cancel = () => {
          cleanup();
          onMarqueePreview?.(null);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", cancel);
      }}
    >
      <div
        ref={worldRef}
        className="canvas-world"
        style={{
          transform: `translate3d(${viewport.panX}px, ${viewport.panY}px, 0) scale(${viewport.zoom})`,
        }}
      >
        {children}
      </div>
      {contentOffscreen && (
        <button
          type="button"
          className="canvas-recenter-pill"
          data-interactive
          onClick={(event) => {
            event.stopPropagation();
            fitToCanvas();
          }}
        >
          <IconFit aria-hidden="true" />
          <span>Back to diagram</span>
        </button>
      )}
      {fileDropActive && (
        <div className="canvas-file-drop-overlay" role="status" aria-live="polite">
          <div className="canvas-file-drop-prompt">
            <IconFolderOpen className="canvas-file-drop-icon" />
            <strong>Drop .dgm files here to open them</strong>
            <span>Each diagram opens in a new workspace tab.</span>
          </div>
        </div>
      )}
    </div>
  );
}

export { MIN_ZOOM, MAX_ZOOM };
