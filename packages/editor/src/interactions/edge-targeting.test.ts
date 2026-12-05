import { describe, expect, it } from "vitest";

import {
  attachmentPoints,
  nearestEdgeIdAt,
  nearestNodePortAt,
  endpointForSelectedEdgePort,
  resolvePortPointerAction,
} from "./edge-targeting.js";

describe("nearestEdgeIdAt", () => {
  const edges = [
    {
      id: "upper",
      points: [
        { x: 0, y: 100 },
        { x: 240, y: 100 },
      ],
    },
    {
      id: "lower",
      points: [
        { x: 0, y: 116 },
        { x: 240, y: 116 },
      ],
    },
  ];

  it("selects the closest route when widened hit areas overlap", () => {
    expect(nearestEdgeIdAt({ x: 120, y: 111 }, edges)).toBe("lower");
    expect(nearestEdgeIdAt({ x: 120, y: 105 }, edges)).toBe("upper");
  });

  it("uses the current DOM target only to break an exact tie", () => {
    expect(nearestEdgeIdAt({ x: 120, y: 108 }, edges, "lower")).toBe("lower");
    expect(nearestEdgeIdAt({ x: 120, y: 108 }, edges, "upper")).toBe("upper");
  });
});

describe("nearestNodePortAt", () => {
  const nodes = [
    {
      id: "api",
      icon: { x: 100, y: 100, w: 80, h: 80 },
    },
  ];

  it("infers a top-face anchor from a drop on the top area of an icon", () => {
    expect(nearestNodePortAt({ x: 120, y: 108 }, nodes)).toEqual({
      nodeId: "api",
      side: "n",
      offset: 0.25,
    });
  });

  it("chooses the closest legal offset along the inferred face", () => {
    expect(nearestNodePortAt({ x: 174, y: 138 }, nodes)).toEqual({
      nodeId: "api",
      side: "e",
      offset: 0.5,
    });
  });

  it("accepts a forgiving near-icon drop but ignores distant canvas space", () => {
    expect(nearestNodePortAt({ x: 140, y: 82 }, nodes)?.side).toBe("n");
    expect(nearestNodePortAt({ x: 140, y: 60 }, nodes)).toBeNull();
  });

  it("keeps the highlighted mount stable until another port is clearly nearer", () => {
    const preferred = { nodeId: "api", side: "n" as const, offset: 0.5 };
    expect(nearestNodePortAt({ x: 140, y: 141 }, nodes, 24, preferred)).toEqual(preferred);
    expect(nearestNodePortAt({ x: 140, y: 168 }, nodes, 24, preferred)).toEqual({
      nodeId: "api",
      side: "s",
      offset: 0.5,
    });
  });
});

describe("endpointForSelectedEdgePort", () => {
  const edge = {
    source: "cdn",
    target: "gateway",
    sourcePort: "e" as const,
    targetPort: "w" as const,
    sourcePortOffset: 0.5,
    targetPortOffset: 0.5,
  };

  it("maps a port click on the source node to source rewire", () => {
    expect(endpointForSelectedEdgePort(edge, "cdn", "e", 0.5)).toBe("source");
  });

  it("maps a port click on the target node to target rewire", () => {
    expect(endpointForSelectedEdgePort(edge, "gateway", "w", 0.5)).toBe("target");
  });

  it("ignores ports on unrelated nodes", () => {
    expect(endpointForSelectedEdgePort(edge, "handler", "e", 0.5)).toBeNull();
  });

  it("ignores other ports on an endpoint node so a new connector can start there", () => {
    expect(endpointForSelectedEdgePort(edge, "cdn", "w", 0.5)).toBeNull();
    expect(endpointForSelectedEdgePort(edge, "cdn", "e", 0.25)).toBeNull();
    expect(endpointForSelectedEdgePort(edge, "gateway", "s", 0.5)).toBeNull();
  });
});

describe("resolvePortPointerAction", () => {
  const edge = {
    source: "cdn",
    target: "gateway",
    sourcePort: "e" as const,
    targetPort: "w" as const,
  };

  it("rewires when a selected connector endpoint port is pressed", () => {
    expect(
      resolvePortPointerAction({
        tool: "select",
        selectedEdge: edge,
        pendingPort: null,
        nodeId: "cdn",
        side: "e",
        offset: 0.5,
      }),
    ).toEqual({ type: "rewire", endpoint: "source" });
  });

  it("starts a new connector from another port on the selected connector's node", () => {
    expect(
      resolvePortPointerAction({
        tool: "select",
        selectedEdge: edge,
        pendingPort: null,
        nodeId: "cdn",
        side: "n",
        offset: 0.5,
      }),
    ).toEqual({ type: "start-connector" });
  });

  it("drags from a pending source port instead of forcing click-to-connect only", () => {
    expect(
      resolvePortPointerAction({
        tool: "select",
        selectedEdge: undefined,
        pendingPort: { nodeId: "cdn", side: "e", offset: 0.5 },
        nodeId: "cdn",
        side: "e",
        offset: 0.5,
      }),
    ).toEqual({ type: "drag-pending" });
  });

  it("completes a pending connector when a different port is pressed", () => {
    expect(
      resolvePortPointerAction({
        tool: "select",
        selectedEdge: undefined,
        pendingPort: { nodeId: "cdn", side: "e", offset: 0.5 },
        nodeId: "gateway",
        side: "w",
        offset: 0.5,
      }),
    ).toEqual({ type: "complete-pending" });
  });
});

describe("attachmentPoints", () => {
  const icon = { x: 100, y: 100, w: 48, h: 48 };

  it("returns off-anchor edge endpoints and omits standard port anchors and duplicates", () => {
    const points = attachmentPoints("api", icon, [
      // Standard east midpoint anchor (148, 124) should be omitted.
      {
        source: "api",
        target: "db",
        points: [
          { x: 148, y: 124 },
          { x: 240, y: 124 },
        ],
      },
      // Custom offset along east face (148, 118) should be returned once despite two edges.
      {
        source: "api",
        target: "cache",
        points: [
          { x: 148, y: 118 },
          { x: 240, y: 118 },
        ],
      },
      {
        source: "queue",
        target: "api",
        points: [
          { x: 240, y: 118 },
          { x: 148, y: 118 },
        ],
      },
      // Unrelated edge is ignored.
      {
        source: "db",
        target: "cache",
        points: [
          { x: 240, y: 124 },
          { x: 300, y: 124 },
        ],
      },
    ]);

    expect(points).toEqual([{ x: 148, y: 118 }]);
  });
});
