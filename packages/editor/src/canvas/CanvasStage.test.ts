import { describe, expect, it } from "vitest";

import {
  DEFAULT_VIEWPORT_TOP_MARGIN,
  DEFAULT_VIEWPORT_ZOOM,
  DEFAULT_VIEWPORT_BOTTOM_MARGIN,
  clampZoom,
  defaultViewportForContent,
  isContentOffscreen,
  isFileDrag,
  normalizedWheelDelta,
} from "./CanvasStage.js";

const drag = (types: string[], files = 0) =>
  ({ types, items: files ? [{ kind: "file" }] : [], files: { length: files } }) as unknown as DataTransfer;

describe("CanvasStage drops", () => {
  it("treats files from outside as a file drop", () => {
    expect(isFileDrag(drag(["Files"], 1))).toBe(true);
  });

  it("keeps a catalog card a catalog card when the browser attaches its picture", () => {
    const card = ["text/uri-list", "text/html", "application/x-dumb-diagrams-catalog", "text/plain", "Files"];
    expect(isFileDrag(drag(card, 1))).toBe(false);
  });
});

describe("CanvasStage zoom", () => {
  it("clamps zoom between min and max", () => {
    expect(clampZoom(0.1)).toBe(0.25);
    expect(clampZoom(1)).toBe(1);
    expect(clampZoom(5)).toBe(2.5);
  });

  it("normalizes wheel units before applying pan or zoom", () => {
    expect(normalizedWheelDelta(3, 0, 800)).toBe(3);
    expect(normalizedWheelDelta(3, 1, 800)).toBe(48);
    expect(normalizedWheelDelta(1, 2, 800)).toBe(800);
  });

  it("centers a fitting artboard with visible surrounding canvas", () => {
    expect(defaultViewportForContent(2_000, 1_600, 1_000, 600)).toEqual({
      panX: 280,
      panY: 230,
      zoom: DEFAULT_VIEWPORT_ZOOM,
    });
  });

  it("keeps safe margins when the artboard is wider than the stage", () => {
    expect(defaultViewportForContent(1_000, 1_600, 800, 1_200)).toEqual({
      panX: 96,
      panY: DEFAULT_VIEWPORT_TOP_MARGIN,
      zoom: (800 - DEFAULT_VIEWPORT_TOP_MARGIN - DEFAULT_VIEWPORT_BOTTOM_MARGIN) / 1_200,
    });
  });

  it("frames an empty diagram card instead of pushing it to the edge", () => {
    expect(defaultViewportForContent(1_200, 0, 800, 0)).toEqual({
      panX: 384,
      panY: 292,
      zoom: DEFAULT_VIEWPORT_ZOOM,
    });
  });

  it("detects when the diagram has scrolled completely outside the viewport", () => {
    const content = { x: 0, y: 0, width: 600, height: 400 };
    expect(isContentOffscreen({ panX: 100, panY: 100, zoom: 1 }, content, 1200, 800)).toBe(false);
    expect(isContentOffscreen({ panX: -599, panY: 100, zoom: 1 }, content, 1200, 800)).toBe(false);
    expect(isContentOffscreen({ panX: -600, panY: 100, zoom: 1 }, content, 1200, 800)).toBe(true);
    expect(isContentOffscreen({ panX: 1200, panY: 100, zoom: 1 }, content, 1200, 800)).toBe(true);
    expect(isContentOffscreen({ panX: 100, panY: -400, zoom: 1 }, content, 1200, 800)).toBe(true);
    expect(isContentOffscreen({ panX: 100, panY: 800, zoom: 1 }, content, 1200, 800)).toBe(true);
    expect(isContentOffscreen({ panX: -300, panY: 100, zoom: 0.5 }, content, 1200, 800)).toBe(true);
  });
});
