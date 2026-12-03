import type { Rect } from "@dumb-diagrams/runtime/core";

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
