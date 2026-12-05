import { getDefaultView } from "@dumb-diagrams/runtime/core";
import { describe, expect, it } from "vitest";

import { compileDiagramSource } from "../diagram-compiler";
import { GRID_SIZE } from "../grid";
import { prepareDocumentMutation } from "../state/document-actions";
import { alignToGrid, gridAlignmentMoves, nudgeSelectionOnGrid } from "./grid-alignment";
import type { Selection } from "./types";

const SOURCE = `dgm 1
diagram grid {
  grammar aws
  flow lr

  aws.cloud vpc "VPC" {
    cloud-agnostic.server api "API"
  }
  cloud-agnostic.server worker "Worker"

  api -> worker { id call }
}
view default {
  place vpc { x 53 y 61 w 320 h 240 pin manual }
  place api { x 131 y 139 pin manual }
  place worker { x 509 y 187 pin manual }
}
`;

function compile(source: string) {
  const compiled = compileDiagramSource(source, true);
  if (!compiled.ok) throw new Error(JSON.stringify([compiled.issues, compiled.compilationError?.message]));
  return compiled;
}

function edit(source: string, change: Parameters<typeof prepareDocumentMutation>[1]) {
  const result = prepareDocumentMutation(source, change, true);
  if (result.isErr()) throw new Error(result.error.message);
  return result.value.source;
}

const icon = (source: string, id: string) => compile(source).layout.nodes.find((node) => node.id === id)!.icon;
const bounds = (source: string, id: string) => compile(source).layout.groups.find((group) => group.id === id)!.bounds;
/** Distance to the nearest grid line; saved positions are whole pixels. */
const offGrid = (value: number) => Math.abs(value - Math.round(value / GRID_SIZE) * GRID_SIZE);

function align(source: string, selection: Selection) {
  const { layout } = compile(source);
  return edit(source, (doc) => alignToGrid(doc, layout, selection));
}

describe("align to grid", () => {
  it("puts every icon and boundary on the grid when nothing is selected", () => {
    const next = align(SOURCE, []);
    for (const rect of [bounds(next, "vpc"), icon(next, "api"), icon(next, "worker")]) {
      expect(offGrid(rect.x)).toBeLessThanOrEqual(0.5);
      expect(offGrid(rect.y)).toBeLessThanOrEqual(0.5);
    }
    const compiled = compile(next);
    expect(gridAlignmentMoves(compiled.doc, compiled.layout, []).size).toBe(0);
  });

  it("moves only the selected item", () => {
    const next = align(SOURCE, [{ kind: "resource", id: "worker" }]);
    expect(offGrid(icon(next, "worker").x)).toBeLessThanOrEqual(0.5);
    expect(icon(next, "api")).toEqual(icon(SOURCE, "api"));
    expect(bounds(next, "vpc")).toEqual(bounds(SOURCE, "vpc"));
  });

  it("carries the contents of a selected boundary without rearranging them", () => {
    const next = align(SOURCE, [{ kind: "group", id: "vpc" }]);
    const moved = bounds(next, "vpc");
    const before = bounds(SOURCE, "vpc");
    expect(offGrid(moved.x)).toBe(0);
    expect(offGrid(moved.y)).toBe(0);
    expect(icon(next, "api").x - moved.x).toBeCloseTo(icon(SOURCE, "api").x - before.x, 0);
    expect(icon(next, "api").y - moved.y).toBeCloseTo(icon(SOURCE, "api").y - before.y, 0);
  });

  it("leaves locked items where they are", () => {
    const locked = SOURCE.replace("x 509 y 187 pin manual", "x 509 y 187 pin manual locked");
    const { doc, layout } = compile(locked);
    expect(getDefaultView(doc).places.worker?.locked).toBe(true);
    expect(gridAlignmentMoves(doc, layout, [{ kind: "resource", id: "worker" }]).size).toBe(0);
    expect(gridAlignmentMoves(doc, layout, []).has("worker")).toBe(false);
  });
});

describe("arrow keys with snap to grid", () => {
  const worker: Selection = [{ kind: "resource", id: "worker" }];
  const press = (source: string, dx: number, dy: number) => {
    const { layout } = compile(source);
    return edit(source, (doc) => nudgeSelectionOnGrid(doc, worker, layout, dx, dy));
  };

  it("moves an aligned icon one grid cell per press, in both directions", () => {
    const start = align(SOURCE, worker);
    const right = press(start, 8, 0);
    expect(icon(right, "worker").x - icon(start, "worker").x).toBeCloseTo(GRID_SIZE, 0);
    expect(icon(right, "worker").y).toBeCloseTo(icon(start, "worker").y, 0);
    expect(icon(press(right, -8, 0), "worker").x).toBeCloseTo(icon(start, "worker").x, 0);
    expect(icon(press(start, 0, -32), "worker").y - icon(start, "worker").y).toBeCloseTo(-2 * GRID_SIZE, 0);
  });

  it("brings an off-grid icon to the next grid line", () => {
    const next = press(SOURCE, 8, 0);
    expect(icon(next, "worker").x).toBeGreaterThan(icon(SOURCE, "worker").x);
    expect(offGrid(icon(next, "worker").x)).toBeLessThanOrEqual(0.5);
  });
});
