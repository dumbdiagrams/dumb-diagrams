import type { Rect } from "@dumb-diagrams/runtime/core";

import type { Viewport } from "../model/types";

const MARGIN = 24;
/** Room kept for the Inspector, which opens over the right edge once an item is added. */
const INSPECTOR_ROOM = 360;
const BOTTOM_CONTROLS_ROOM = 64;

/** The part of the canvas no left drawer or toolbar covers, in diagram coordinates. */
export function visibleCanvasRect(): Rect | undefined {
  const stage = document.querySelector('[data-testid="canvas-stage"]');
  const svg = stage?.querySelector<SVGSVGElement>(".diagram-svg svg");
  const matrix = svg?.getScreenCTM?.();
  if (!stage || !matrix) return undefined;
  const bounds = stage.getBoundingClientRect();
  const drawer = document.querySelector(".drawer-sheet:not(.edge-sheet)")?.getBoundingClientRect();
  const toolbar = document.querySelector(".floating-topbar")?.getBoundingClientRect();
  const left = Math.max(bounds.left, drawer?.right ?? 0) + MARGIN;
  const top = Math.max(bounds.top, toolbar?.bottom ?? 0) + MARGIN;
  const inspector = bounds.right - left > INSPECTOR_ROOM * 2 ? INSPECTOR_ROOM : 0;
  const right = bounds.right - inspector - MARGIN;
  const bottom = bounds.bottom - BOTTOM_CONTROLS_ROOM;
  if (right <= left || bottom <= top) return undefined;
  const inverse = matrix.inverse();
  const start = new DOMPoint(left, top).matrixTransform(inverse);
  const end = new DOMPoint(right, bottom).matrixTransform(inverse);
  return { x: start.x, y: start.y, w: end.x - start.x, h: end.y - start.y };
}

const CHROME_GAP = 16;

/**
 * The shift that keeps a page which grows about its centre from sliding under the toolbar or the rail.
 * `page` is its box before zooming, `scale` the growth, and `min` the first uncovered point.
 */
export function shiftBelowChrome(page: Rect, scale: number, min: { x: number; y: number }): { x: number; y: number } {
  const left = page.x + (page.w * (1 - scale)) / 2;
  const top = page.y + (page.h * (1 - scale)) / 2;
  return {
    x: left < Math.min(page.x, min.x) ? Math.min(page.x, min.x) - left : 0,
    y: top < Math.min(page.y, min.y) ? Math.min(page.y, min.y) - top : 0,
  };
}

/** The viewport at 100% zoom, with the top and left of the page still reachable. */
export function viewportAtFullSize(viewport: Viewport): Viewport {
  const next = { ...viewport, zoom: 1 };
  const page = document.querySelector('[data-testid="canvas-stage"] .diagram-svg svg')?.getBoundingClientRect();
  const toolbar = document.querySelector(".floating-topbar")?.getBoundingClientRect();
  const rail = document.querySelector(".tool-dock")?.getBoundingClientRect();
  if (!page || !toolbar || !rail) return next;
  const shift = shiftBelowChrome({ x: page.left, y: page.top, w: page.width, h: page.height }, 1 / viewport.zoom, {
    x: rail.right + CHROME_GAP,
    y: toolbar.bottom + CHROME_GAP,
  });
  return { ...next, panX: next.panX + shift.x, panY: next.panY + shift.y };
}
