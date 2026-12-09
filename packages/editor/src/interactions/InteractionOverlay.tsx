import type {
  DiagramDocument,
  EdgeBadgeSide,
  EdgeLabelSide,
  LayoutResult,
  Point,
  Rect,
  Side,
} from "@dumb-diagrams/runtime/core";
import { getDefaultView, normalizePortOffset, portPoint, portAnchors } from "@dumb-diagrams/runtime/core";
import {
  getEdgeBadgePlacement,
  getEdgeLabelPlacementOnPath,
  normalizeOrthogonalRoute,
  projectPointToPolyline,
  routeConnectionPreview,
  routeEdgePreview,
} from "@dumb-diagrams/runtime/route";
import { fitAnnotationRect, resolveAnnotationBounds } from "@dumb-diagrams/runtime/render";
import { memo, useEffect, useMemo, useRef, useState } from "react";

import { isSelected } from "../editor-model";
import { dragSelection, outermostMovableBoundary } from "../model/grouping";
import type { Selection, SelectionItem } from "../model/types";
import { snapCoordinate } from "../grid.js";
import { attachmentPoints, nearestEdgeIdAt, nearestNodePortAt, resolvePortPointerAction } from "./edge-targeting.js";
import {
  anchorOrthogonalRouteEndpoints,
  collapseOrthogonalRoute,
  moveOrthogonalBend,
  segmentStep,
} from "./route-editing.js";
import {
  distanceToResource,
  marqueeSelectionCandidates,
  mergeSelection,
  selectionModeForModifiers,
  pointInRect,
  resourceHitRects,
  resourceVisualBounds,
  type SelectionMode,
} from "./selection-targeting.js";
import { createInteractionIndex, isEntityVisible, type InteractionCandidates } from "./interaction-index.js";
import { createFramePreview, startOverlayPointerGesture, type OverlayPointerGesture } from "./overlay-gestures.js";
import {
  beginMove,
  beginResize,
  createAlignmentGuidePreview,
  createMovePreview,
  type ResizeHandle,
  type StartOverlayGesture,
} from "./move-resize-gestures.js";

type Tool = "select" | "connector" | "resources" | "groups" | "code" | "layers" | "note" | "text";
type RewireTarget = { nodeId: string; side: Side; offset: number };
type BadgeDrag = {
  edgeId: string;
  t: number;
  side: EdgeBadgeSide;
} | null;
type LabelDrag = {
  edgeId: string;
  t: number;
  side: EdgeLabelSide;
} | null;

/** Selection and drag gestures respond to the primary button only. */
function isPrimaryPointerButton(event: { button: number }): boolean {
  return event.button === 0;
}

function InteractionOverlayComponent({
  doc,
  layout,
  tool,
  zoom,
  snapToGrid,
  showAlignmentGuides = true,
  showSpacingGuides = true,
  selection,
  externalMarquee,
  pendingPort,
  onSelect,
  onEditText,
  onChoosePort,
  onClearPendingPort,
  onConnectPorts,
  onReconnect,
  onGestureBegin,
  onGestureEnd,
  onGestureCancel,
  onMove,
  onDuplicateMove,
  onResize,
  onRoute,
  onBadgeMove,
  onLabelMove,
  onContextMenu,
}: {
  doc: DiagramDocument;
  layout: LayoutResult;
  tool: Tool;
  zoom: number;
  snapToGrid: boolean;
  showAlignmentGuides?: boolean;
  showSpacingGuides?: boolean;
  selection: Selection;
  externalMarquee?: { rect: Rect; mode: SelectionMode } | null;
  pendingPort: { nodeId: string; side: Side; offset: number } | null;
  onSelect: (item: SelectionItem, mode: SelectionMode) => void;
  onEditText: (item: SelectionItem) => void;
  onChoosePort: (nodeId: string, side: Side, offset: number) => void;
  onClearPendingPort: () => void;
  onConnectPorts: (
    sourceNodeId: string,
    sourceSide: Side,
    sourceOffset: number,
    targetNodeId: string,
    targetSide: Side,
    targetOffset: number,
  ) => void;
  onReconnect: (edgeId: string, endpoint: "source" | "target", nodeId: string, side: Side, offset: number) => void;
  onGestureBegin: () => void;
  onGestureEnd: () => void;
  onGestureCancel?: () => void;
  onMove: (moving: Selection, dx: number, dy: number) => boolean | undefined;
  onDuplicateMove?: (moving: Selection, dx: number, dy: number) => boolean | undefined;
  onResize: (
    kind: "resource" | "group" | "annotation",
    id: string,
    bounds: Rect,
    unlockAspect?: boolean,
  ) => boolean | undefined;
  onRoute: (edgeId: string, points: Point[]) => void;
  onBadgeMove: (edgeId: string, t: number, side: EdgeBadgeSide) => void;
  onLabelMove: (edgeId: string, t: number, side: EdgeLabelSide) => void;
  onContextMenu: (clientX: number, clientY: number, item: SelectionItem | null) => void;
}) {
  const view = useMemo(() => getDefaultView(doc), [doc]);
  const annotationBounds = useMemo(() => resolveAnnotationBounds(doc, layout), [doc, layout]);
  const canvas = layout.canvasBounds ?? {
    x: 0,
    y: 0,
    w: layout.width,
    h: layout.height,
  };
  const activeMarquee = externalMarquee ?? null;
  const [rewire, setRewire] = useState<{
    edgeId: string;
    endpoint: "source" | "target";
  } | null>(null);
  const [rewireTarget, setRewireTarget] = useState<RewireTarget | null>(null);
  const [rewirePreview, setRewirePreview] = useState<Point[] | null>(null);
  const [connectorDrag, setConnectorDrag] = useState<{
    source: RewireTarget;
    cursor: Point;
    target: RewireTarget | null;
    preview: Point[];
  } | null>(null);
  const [hoveredItem, setHoveredItem] = useState<SelectionItem | null>(null);
  const [badgeDrag, setBadgeDrag] = useState<BadgeDrag>(null);
  const [resizePreview, setResizePreview] = useState<{
    kind: SelectionItem["kind"];
    id: string;
    bounds: { x: number; y: number; w: number; h: number };
  } | null>(null);
  const labelDragRef = useRef<LabelDrag>(null);
  const hoverFrameRef = useRef<number | null>(null);
  const activeGestureRef = useRef<OverlayPointerGesture | null>(null);
  const movingItemRef = useRef(false);
  const pendingHoverRef = useRef<{
    clientX: number;
    clientY: number;
    svg: SVGSVGElement | null;
    fallback: SelectionItem;
    edgeLabel: boolean;
  } | null>(null);

  useEffect(() => {
    setResizePreview(null);
    setBadgeDrag(null);
  }, [layout]);

  useEffect(
    () => () => {
      if (hoverFrameRef.current !== null) {
        window.cancelAnimationFrame(hoverFrameRef.current);
      }
      activeGestureRef.current?.dispose();
    },
    [],
  );

  const startGesture = (
    event: React.PointerEvent<SVGElement>,
    options: Omit<Parameters<typeof startOverlayPointerGesture>[0], "event">,
  ) => {
    activeGestureRef.current?.dispose();
    const gesture = startOverlayPointerGesture({ event, ...options });
    activeGestureRef.current = gesture;
    return gesture;
  };

  const groups = useMemo(
    () =>
      [...layout.groups].sort((a, b) => {
        const az = view.places[a.id]?.zIndex ?? 0;
        const bz = view.places[b.id]?.zIndex ?? 0;
        return az - bz || b.bounds.w * b.bounds.h - a.bounds.w * a.bounds.h;
      }),
    [layout.groups, view.places],
  );
  const edges = useMemo(
    () => [...layout.edges].sort((a, b) => (view.places[a.id]?.zIndex ?? 0) - (view.places[b.id]?.zIndex ?? 0)),
    [layout.edges, view.places],
  );
  const nodes = useMemo(
    () => [...layout.nodes].sort((a, b) => (view.places[a.id]?.zIndex ?? 0) - (view.places[b.id]?.zIndex ?? 0)),
    [layout.nodes, view.places],
  );
  const interactionIndex = useMemo(() => createInteractionIndex(layout, doc, view), [doc, layout, view]);
  const displayedSelection = activeMarquee
    ? mergeSelection(selection, marqueeSelectionCandidates(doc, layout, view, activeMarquee.rect), activeMarquee.mode)
    : selection;
  const showAllPorts = tool === "connector" || rewire !== null;
  const quickConnectNodeIds = new Set([
    ...selection.filter((item) => item.kind === "resource").map((item) => item.id),
    ...(hoveredItem?.kind === "resource" ? [hoveredItem.id] : []),
  ]);

  // Route handles edit one connector, so they only appear when it is the whole selection.
  const selectedEdge = selection.length === 1 && selection[0]!.kind === "edge" ? selection[0] : undefined;
  const edgeGeom = selectedEdge ? layout.edges.find((edge) => edge.id === selectedEdge.id) : undefined;
  const edgeModel = selectedEdge ? doc.edges.find((edge) => edge.id === selectedEdge.id) : undefined;
  const showEdgeHandles = Boolean(edgeGeom && tool === "select");
  const showBendHandles = showEdgeHandles;
  const editableEdgePoints = edgeGeom?.points;

  const commitRoute = (edgeId: string, points: Point[]) => {
    const edge = doc.edges.find((candidate) => candidate.id === edgeId);
    const source = edge ? layout.nodes.find((node) => node.id === edge.source) : undefined;
    const target = edge ? layout.nodes.find((node) => node.id === edge.target) : undefined;
    const anchored = source && target ? anchorOrthogonalRouteEndpoints(points, source.icon, target.icon) : points;
    onRoute(edgeId, collapseOrthogonalRoute(anchored));
  };

  const closestTargetAt = (
    clientX: number,
    clientY: number,
    svg = document.querySelector<SVGSVGElement>('[data-testid="canvas-interaction-overlay"]'),
  ): SelectionItem | null => {
    const point = pointFromClient(svg, clientX, clientY, zoom);
    return closestInteractiveTarget(point, layout, doc, view, interactionIndex.at(point), annotationBounds);
  };

  const resolveHoverTarget = (pending: NonNullable<typeof pendingHoverRef.current>): SelectionItem | null => {
    const { clientX, clientY, svg, fallback, edgeLabel } = pending;
    const target = closestTargetAt(clientX, clientY, svg);
    if (fallback.kind !== "edge" || edgeLabel) {
      return target ?? fallback;
    }

    // Transparent connector hit strokes can overlap. Resolve only among
    // nearby edges using the same SVG that received the event, with the
    // browser-hit edge as the tie-breaker for coincident routes.
    if (target?.kind !== "edge") return target ?? fallback;
    const hoverPoint = pointFromClient(svg, clientX, clientY, zoom);
    return nearestEdgeAt(hoverPoint, layout, doc, view, fallback.id, interactionIndex.at(hoverPoint).edges) ?? fallback;
  };

  const cancelPendingHover = () => {
    pendingHoverRef.current = null;
    if (hoverFrameRef.current !== null) {
      window.cancelAnimationFrame(hoverFrameRef.current);
      hoverFrameRef.current = null;
    }
  };

  const startMoveGesture: StartOverlayGesture = (event, options) => {
    // Captured pointer events still reach the dragged item while crossing other targets.
    cancelPendingHover();
    setHoveredItem(null);
    const gesture = startGesture(event, {
      ...options,
      onCleanup: () => {
        movingItemRef.current = false;
        options.onCleanup?.();
      },
    });
    movingItemRef.current = true;
    return gesture;
  };

  const updateHover = (event: React.PointerEvent<SVGElement>) => {
    if (tool !== "select" || movingItemRef.current) return;
    const badgeId =
      event.currentTarget.getAttribute("data-edge-badge-hit") ?? event.currentTarget.getAttribute("data-edge-badge");
    const kind = (event.currentTarget.getAttribute("data-entity-kind") ?? (badgeId ? "edge" : null)) as
      | SelectionItem["kind"]
      | null;
    const id = event.currentTarget.getAttribute("data-entity-id") ?? badgeId;
    if (!kind || !id) return;
    pendingHoverRef.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      svg: event.currentTarget.ownerSVGElement,
      fallback: { kind, id },
      edgeLabel: event.currentTarget.hasAttribute("data-edge-label-hit"),
    };
    if (hoverFrameRef.current !== null) return;
    hoverFrameRef.current = window.requestAnimationFrame(() => {
      hoverFrameRef.current = null;
      const pending = pendingHoverRef.current;
      pendingHoverRef.current = null;
      if (!pending) return;
      const next = resolveHoverTarget(pending);
      setHoveredItem((current) => (current?.kind === next?.kind && current?.id === next?.id ? current : next));
    });
  };

  const highlightEdge = (edgeId: string) => {
    if (tool !== "select" || movingItemRef.current) return;
    cancelPendingHover();
    setHoveredItem((current) =>
      current?.kind === "edge" && current.id === edgeId ? current : { kind: "edge", id: edgeId },
    );
  };

  const clearHover = (kind: SelectionItem["kind"], id: string) => {
    cancelPendingHover();
    setHoveredItem((current) => (current?.kind === kind && current.id === id ? null : current));
  };

  const activePortTarget = rewireTarget ?? connectorDrag?.target;

  const portTargetAt = (
    svg: SVGSVGElement | null,
    clientX: number,
    clientY: number,
    preferred?: RewireTarget | null,
  ): RewireTarget | null => {
    const nearest = nearestNodePortAt(
      pointFromClient(svg, clientX, clientY, zoom),
      layout.nodes,
      Math.max(24, 14 / zoom),
      preferred,
    );
    const hit = portAt(clientX, clientY);
    // Neighbouring dots on a face sit 12 units apart and their hit circles overlap, so DOM order decides which
    // one the browser reports. The geometrically nearest dot is what the user aimed at.
    return hit && nearest && hit.nodeId === nearest.nodeId ? nearest : (hit ?? nearest);
  };

  const beginRewire = (event: React.PointerEvent<SVGElement>, edgeId: string, endpoint: "source" | "target") => {
    const handle = event.currentTarget;
    const svg = handle.ownerSVGElement;
    const mapClientPoint = createClientPointMapper(svg, zoom);
    const hitPadding = Math.max(24, 14 / zoom);
    const edge = doc.edges.find((candidate) => candidate.id === edgeId);
    const initialEdgePoints = layout.edges.find((candidate) => candidate.id === edgeId)?.points;
    const fixedEndpoint = endpoint === "source" ? initialEdgePoints?.at(-1) : initialEdgePoints?.[0];
    const currentTarget = edge
      ? {
          nodeId: endpoint === "source" ? edge.source : edge.target,
          side: endpoint === "source" ? edge.sourcePort : edge.targetPort,
          offset: normalizePortOffset(endpoint === "source" ? edge.sourcePortOffset : edge.targetPortOffset),
        }
      : null;
    const dragStart = { x: event.clientX, y: event.clientY };
    let didDrag = false;
    let latestTarget: RewireTarget | null = null;
    let renderedTargetKey = "";
    let previewPathEl: SVGPolylineElement | null = null;
    let previewEndpointEl: SVGCircleElement | null = null;

    onGestureBegin();
    setRewire({ edgeId, endpoint });
    setRewireTarget(null);
    setRewirePreview(initialEdgePoints ?? null);

    const routeCache = new Map<string, Point[]>();
    let routeTimer: number | undefined;
    const cancelPendingRoute = () => {
      if (routeTimer !== undefined) {
        window.clearTimeout(routeTimer);
        routeTimer = undefined;
      }
    };
    const fastPreviewFor = (cursor: Point, target: RewireTarget | null): Point[] => {
      const targetNode = target ? layout.nodes.find((node) => node.id === target.nodeId) : null;
      const activePoint = target && targetNode ? portPoint(targetNode.icon, target.side, target.offset) : cursor;
      if (!fixedEndpoint) return [activePoint, activePoint];
      return endpoint === "source"
        ? normalizeOrthogonalRoute([activePoint, fixedEndpoint])
        : normalizeOrthogonalRoute([fixedEndpoint, activePoint]);
    };
    const computeExactRoute = (cursor: Point, target: RewireTarget): Point[] => {
      const key = `${target.nodeId}:${target.side}:${target.offset}`;
      const cached = routeCache.get(key);
      if (cached) return cached;
      const routed =
        routeEdgePreview(
          doc,
          layout,
          edgeId,
          endpoint === "source"
            ? {
                source: target.nodeId,
                sourcePort: target.side,
                sourcePortOffset: target.offset,
              }
            : {
                target: target.nodeId,
                targetPort: target.side,
                targetPortOffset: target.offset,
              },
        ) ?? fastPreviewFor(cursor, target);
      routeCache.set(key, routed);
      return routed;
    };

    const syncPreviewDom = (points: Point[], snapped: boolean) => {
      if (!previewPathEl || !previewPathEl.isConnected) {
        previewPathEl = svg?.querySelector<SVGPolylineElement>("[data-rewire-drag-preview] .rewire-preview") ?? null;
      }
      if (!previewEndpointEl || !previewEndpointEl.isConnected) {
        previewEndpointEl = svg?.querySelector<SVGCircleElement>("[data-rewire-preview-endpoint]") ?? null;
      }
      if (!previewPathEl) return false;
      previewPathEl.setAttribute("points", points.map((point) => `${point.x},${point.y}`).join(" "));
      previewPathEl.classList.toggle("is-snapped", snapped);
      const activePoint = endpoint === "source" ? points[0] : points.at(-1);
      if (previewEndpointEl && activePoint) {
        previewEndpointEl.setAttribute("cx", String(activePoint.x));
        previewEndpointEl.setAttribute("cy", String(activePoint.y));
        previewEndpointEl.setAttribute("r", snapped ? "5.5" : "4.5");
        previewEndpointEl.classList.toggle("is-snapped", snapped);
      }
      return true;
    };

    const move = (next: PointerEvent) => {
      if (Math.hypot(next.clientX - dragStart.x, next.clientY - dragStart.y) >= 3) {
        didDrag = true;
      }
      const cursor = mapClientPoint(next.clientX, next.clientY);
      const target = nearestNodePortAt(cursor, layout.nodes, hitPadding, latestTarget);
      latestTarget = target;
      const nextTargetKey = target ? `${target.nodeId}:${target.side}:${target.offset}` : "";
      const cachedRoute = nextTargetKey ? routeCache.get(nextTargetKey) : undefined;
      const points = cachedRoute ?? fastPreviewFor(cursor, target);
      const snapped = Boolean(cachedRoute);
      const domSynced = syncPreviewDom(points, snapped);

      if (!target || cachedRoute) {
        cancelPendingRoute();
        if (!domSynced || nextTargetKey !== renderedTargetKey) {
          renderedTargetKey = nextTargetKey;
          setRewireTarget(target);
          setRewirePreview(points);
        }
        return;
      }

      if (!domSynced) {
        setRewirePreview(points);
      }
      // Defer full A* routing while the cursor is sweeping across nodes so
      // 360-degree drags never stall the main thread; once the pointer settles
      // on a port for 40ms, compute and snap to the exact routed path.
      cancelPendingRoute();
      routeTimer = window.setTimeout(() => {
        routeTimer = undefined;
        if (!latestTarget || `${latestTarget.nodeId}:${latestTarget.side}:${latestTarget.offset}` !== nextTargetKey) {
          return;
        }
        const routed = computeExactRoute(cursor, latestTarget);
        syncPreviewDom(routed, true);
        renderedTargetKey = nextTargetKey;
        setRewireTarget(latestTarget);
        setRewirePreview(routed);
      }, 40);
    };
    const finish = (next: PointerEvent) => {
      cancelPendingRoute();
      move(next);
      cancelPendingRoute();
      // Commit the exact mount represented by the last rendered preview.
      // Re-resolving on pointerup can see a different DOM layer after React
      // updates and used to make a highlighted port silently fail to attach.
      // Re-resolve on pointerup so a click without drag can still snap to a port.
      const releaseTarget = next ? portTargetAt(svg, next.clientX, next.clientY, latestTarget) : null;
      const target = didDrag ? latestTarget : releaseTarget;
      if (
        target &&
        (!currentTarget ||
          target.nodeId !== currentTarget.nodeId ||
          target.side !== currentTarget.side ||
          target.offset !== currentTarget.offset)
      ) {
        onReconnect(edgeId, endpoint, target.nodeId, target.side, target.offset);
      }
      setRewire(null);
      setRewireTarget(null);
      setRewirePreview(null);
      onGestureEnd();
    };
    const cancelGesture = () => {
      cancelPendingRoute();
      setRewire(null);
      setRewireTarget(null);
      setRewirePreview(null);
      onGestureEnd();
    };
    startGesture(event, {
      onMove: move,
      onUp: finish,
      onCancel: cancelGesture,
      onCleanup: cancelPendingRoute,
      onDispose: cancelGesture,
    });
  };

  const beginConnectorDrag = (event: React.PointerEvent<SVGElement>, source: RewireTarget) => {
    const handle = event.currentTarget;
    const svg = handle.ownerSVGElement;
    const mapClientPoint = createClientPointMapper(svg, zoom);
    const hitPadding = Math.max(24, 14 / zoom);
    const sourceNode = layout.nodes.find((node) => node.id === source.nodeId);
    const sourcePoint = sourceNode
      ? portPoint(sourceNode.icon, source.side, source.offset)
      : mapClientPoint(event.clientX, event.clientY);
    let latestTarget: RewireTarget | null = null;
    let renderedTargetKey = "";
    let previewPathEl: SVGPolylineElement | null = null;
    let previewCursorEl: SVGCircleElement | null = null;

    const routeCache = new Map<string, Point[]>();
    let routeTimer: number | undefined;
    const cancelPendingRoute = () => {
      if (routeTimer !== undefined) {
        window.clearTimeout(routeTimer);
        routeTimer = undefined;
      }
    };
    const fastPreviewFor = (cursor: Point, target: RewireTarget | null): Point[] => {
      const targetNode = target ? layout.nodes.find((node) => node.id === target.nodeId) : null;
      const endPoint = target && targetNode ? portPoint(targetNode.icon, target.side, target.offset) : cursor;
      return [sourcePoint, endPoint];
    };
    const computeExactRoute = (cursor: Point, target: RewireTarget): Point[] => {
      const key = `${target.nodeId}:${target.side}:${target.offset}`;
      const cached = routeCache.get(key);
      if (cached) return cached;
      const routed =
        routeConnectionPreview(doc, layout, source.nodeId, target.nodeId, {
          sourcePort: source.side,
          targetPort: target.side,
          sourcePortOffset: source.offset,
          targetPortOffset: target.offset,
          style: "solid",
          kind: "flow",
        }) ?? fastPreviewFor(cursor, target);
      routeCache.set(key, routed);
      return routed;
    };

    const syncPreviewDom = (cursor: Point, points: Point[], snapped: boolean) => {
      if (!previewPathEl || !previewPathEl.isConnected) {
        previewPathEl = svg?.querySelector<SVGPolylineElement>("[data-connector-drag-path]") ?? null;
      }
      if (!previewCursorEl || !previewCursorEl.isConnected) {
        previewCursorEl = svg?.querySelector<SVGCircleElement>("[data-connector-drag-cursor]") ?? null;
      }
      if (!previewPathEl) return false;
      previewPathEl.setAttribute("points", points.map((point) => `${point.x},${point.y}`).join(" "));
      previewPathEl.classList.toggle("is-snapped", snapped);
      if (previewCursorEl) {
        previewCursorEl.setAttribute("cx", String(cursor.x));
        previewCursorEl.setAttribute("cy", String(cursor.y));
        previewCursorEl.setAttribute("r", snapped ? "7" : "5");
      }
      return true;
    };

    const update = (next: PointerEvent) => {
      const cursor = mapClientPoint(next.clientX, next.clientY);
      const candidate = nearestNodePortAt(cursor, layout.nodes, hitPadding, latestTarget);
      const target = candidate?.nodeId === source.nodeId ? null : candidate;
      latestTarget = target;
      const nextTargetKey = target ? `${target.nodeId}:${target.side}:${target.offset}` : "";
      const cachedRoute = nextTargetKey ? routeCache.get(nextTargetKey) : undefined;
      const points = cachedRoute ?? fastPreviewFor(cursor, target);
      const snapped = Boolean(cachedRoute);
      const domSynced = syncPreviewDom(cursor, points, snapped);

      if (!target || cachedRoute) {
        cancelPendingRoute();
        if (!domSynced || nextTargetKey !== renderedTargetKey) {
          renderedTargetKey = nextTargetKey;
          setConnectorDrag({
            source,
            cursor,
            target,
            preview: points,
          });
        }
        return;
      }

      if (!domSynced) {
        setConnectorDrag({
          source,
          cursor,
          target: null,
          preview: points,
        });
      }
      cancelPendingRoute();
      routeTimer = window.setTimeout(() => {
        routeTimer = undefined;
        if (!latestTarget || `${latestTarget.nodeId}:${latestTarget.side}:${latestTarget.offset}` !== nextTargetKey) {
          return;
        }
        const routed = computeExactRoute(cursor, latestTarget);
        syncPreviewDom(cursor, routed, true);
        renderedTargetKey = nextTargetKey;
        setConnectorDrag({
          source,
          cursor,
          target: latestTarget,
          preview: routed,
        });
      }, 40);
    };
    const finish = (next: PointerEvent) => {
      cancelPendingRoute();
      update(next);
      cancelPendingRoute();
      const target = latestTarget;
      if (target) {
        onConnectPorts(source.nodeId, source.side, source.offset, target.nodeId, target.side, target.offset);
      }
      setConnectorDrag(null);
    };
    setConnectorDrag({ source, cursor: sourcePoint, target: null, preview: [sourcePoint, sourcePoint] });
    startGesture(event, {
      onMove: update,
      onUp: finish,
      onCancel: () => {
        cancelPendingRoute();
        setConnectorDrag(null);
      },
      onCleanup: cancelPendingRoute,
      onDispose: () => {
        cancelPendingRoute();
        setConnectorDrag(null);
      },
    });
  };

  const beginBadgeMove = (
    event: React.PointerEvent<SVGGElement>,
    edgeId: string,
    points: Point[],
    initialT: number,
    initialSide: EdgeBadgeSide,
  ) => {
    const handle = event.currentTarget;
    const svg = handle.ownerSVGElement;
    let lastT = initialT;
    let lastSide = initialSide;
    const renderedBadge = handle
      .closest(".canvas-artboard")
      ?.querySelector<SVGGElement>(`.diagram-svg g[id="edge-${edgeId}"]`);
    const renderedBadgeParts = renderedBadge
      ? Array.from(renderedBadge.querySelectorAll<SVGElement>(".edge-badge-circle, .edge-badge-text"))
      : [];
    // The compiled SVG keeps the old badge until the async recompilation
    // lands. Hide that copy while the overlay preview owns the position.
    for (const part of renderedBadgeParts) part.setAttribute("visibility", "hidden");
    const preview = createFramePreview<{ t: number; side: EdgeBadgeSide }>((placement) => {
      setBadgeDrag({ edgeId, t: placement.t, side: placement.side });
    });

    onGestureBegin();
    setBadgeDrag({ edgeId, t: initialT, side: initialSide });

    const move = (next: PointerEvent) => {
      const pointer = pointFromClient(svg, next.clientX, next.clientY, zoom);
      const projection = projectPointToPolyline(pointer, points);
      if (!projection) return;
      lastT = projection.t;
      lastSide = badgeSideAt(pointer, projection.point, projection.tangent);
      preview.schedule({ t: lastT, side: lastSide });
    };
    const finish = (next: PointerEvent) => {
      move(next);
      preview.flush();
      const changed = lastT !== initialT || lastSide !== initialSide;
      if (changed) {
        onBadgeMove(edgeId, lastT, lastSide);
      }
      // Keep the committed preview visible until the worker returns the new
      // layout, avoiding a one-frame snap back to the old badge position.
      if (!changed) {
        for (const part of renderedBadgeParts) part.removeAttribute("visibility");
        setBadgeDrag(null);
      }
      onGestureEnd();
    };
    const cancelGesture = () => {
      preview.cancel();
      for (const part of renderedBadgeParts) part.removeAttribute("visibility");
      setBadgeDrag(null);
      onGestureEnd();
    };
    startGesture(event, {
      onMove: move,
      onUp: finish,
      onCancel: cancelGesture,
      onCleanup: preview.cancel,
      onDispose: cancelGesture,
    });
  };

  const beginLabelMove = (
    event: React.PointerEvent<SVGRectElement>,
    edgeId: string,
    points: Point[],
    label: string,
    initialT: number,
    initialSide: EdgeLabelSide,
    initialPoint: Point,
    initialRect: { x: number; y: number; w: number; h: number },
  ) => {
    const handle = event.currentTarget;
    const svg = handle.ownerSVGElement;
    let lastT = initialT;
    let lastSide = initialSide;
    let didDrag = false;
    const dragStart = { x: event.clientX, y: event.clientY };
    // Diagram previews (for example the Examples modal) render complete SVGs
    // and can therefore repeat an edge's DOM id. Keep the imperative drag
    // preview scoped to the artboard that owns this interaction overlay so a
    // duplicate edge in another SVG cannot steal the label update.
    const artboard = handle.closest(".canvas-artboard");
    const labelText = Array.from(artboard?.querySelectorAll<SVGTextElement>(".diagram-svg text.edge-label") ?? []).find(
      (candidate) => candidate.getAttribute("data-edge-label") === edgeId,
    );
    let selectionOutlines: SVGRectElement[] | undefined;

    const applyPlacement = (placement: { point: Point; rect: typeof initialRect } | undefined) => {
      if (!placement) return;
      labelText?.setAttribute("x", String(placement.point.x));
      labelText?.setAttribute("y", String(placement.point.y));
      handle.setAttribute("x", String(placement.rect.x));
      handle.setAttribute("y", String(placement.rect.y));
      handle.setAttribute("width", String(placement.rect.w));
      handle.setAttribute("height", String(placement.rect.h));

      // React may render the selection outline after the pointerdown event.
      // Resolve it lazily so the outline follows the same imperative preview.
      if (!selectionOutlines?.length) {
        selectionOutlines = Array.from(document.querySelectorAll<SVGRectElement>("[data-selection-edge-label]")).filter(
          (candidate) => candidate.getAttribute("data-selection-edge-label") === edgeId,
        );
      }
      for (const outline of selectionOutlines) {
        outline.setAttribute("x", String(placement.rect.x));
        outline.setAttribute("y", String(placement.rect.y));
        outline.setAttribute("width", String(placement.rect.w));
        outline.setAttribute("height", String(placement.rect.h));
      }
    };

    const restoreInitialPlacement = () =>
      applyPlacement({
        point: initialPoint,
        rect: initialRect,
      });

    onGestureBegin();
    setHoveredItem(null);
    labelDragRef.current = { edgeId, t: initialT, side: initialSide };

    const move = (next: PointerEvent) => {
      if (!didDrag && Math.hypot(next.clientX - dragStart.x, next.clientY - dragStart.y) < 3) return;
      didDrag = true;
      const pointer = pointFromClient(svg, next.clientX, next.clientY, zoom);
      const projection = projectPointToPolyline(pointer, points);
      if (!projection) return;
      lastT = projection.t;
      lastSide = labelSideAt(pointer, projection.point, projection.tangent);
      labelDragRef.current = { edgeId, t: lastT, side: lastSide };
      applyPlacement(getEdgeLabelPlacementOnPath(points, label, lastT, lastSide));
    };
    const finish = (next: PointerEvent) => {
      if (didDrag) move(next);
      const final = labelDragRef.current;
      if (didDrag && final && (final.t !== initialT || final.side !== initialSide)) {
        onLabelMove(final.edgeId, final.t, final.side);
      }
      labelDragRef.current = null;
      onGestureEnd();
    };
    const cancelGesture = () => {
      if (didDrag) restoreInitialPlacement();
      labelDragRef.current = null;
      onGestureEnd();
    };
    startGesture(event, {
      onMove: move,
      onUp: finish,
      onCancel: cancelGesture,
      onDispose: cancelGesture,
    });
  };

  /**
   * Selects what was pressed and returns what a drag from here carries. Pressing a member of a multi-selection
   * leaves it whole so all of it can be dragged; releasing without a drag then narrows to the pressed item.
   */
  const pressForMove = (event: React.PointerEvent<SVGElement>, target: SelectionItem) => {
    const mode = selectionModeForModifiers(event);
    const keepsSelection =
      mode === "replace" && !event.altKey && selection.length > 1 && isSelected(selection, target.kind, target.id);
    if (!keepsSelection) onSelect(target, mode);
    const grabbed = mode === "add" ? mergeSelection(selection, [target], mode) : selection;
    return {
      moving: dragSelection(doc, grabbed, target, event.altKey),
      onClick: keepsSelection ? () => onSelect(target, "replace") : undefined,
    };
  };

  const pressGroup = (event: React.PointerEvent<SVGElement>, targetId: string) => {
    const target = { kind: "group" as const, id: targetId };
    const targetGroup = layout.groups.find((candidate) => candidate.id === target.id);
    if (tool !== "select" || !targetGroup || view.places[targetGroup.id]?.locked) {
      onSelect(target, selectionModeForModifiers(event));
      return;
    }
    const { moving, onClick } = pressForMove(event, target);
    // Snap and align by the boundary that leads the drag, which may be an ancestor of the grabbed one.
    const leadId = event.altKey ? target.id : outermostMovableBoundary(doc, target.id);
    const lead = layout.groups.find((candidate) => candidate.id === leadId) ?? targetGroup;
    beginMove(
      event,
      zoom,
      snapToGrid,
      lead.bounds,
      (_x, _y, dx, dy) => onMove(moving, dx, dy),
      createMovePreview(event.currentTarget.ownerSVGElement, doc, moving),
      showAlignmentGuides ? alignmentTargets(layout, doc, moving) : [],
      createAlignmentGuidePreview(event.currentTarget.ownerSVGElement, {
        showGuides: showAlignmentGuides,
        showSpacing: showSpacingGuides,
      }),
      startMoveGesture,
      onGestureBegin,
      onGestureEnd,
      onGestureCancel,
      onClick,
    );
  };

  return (
    <svg
      className={`interaction-overlay${tool === "select" ? " is-select-tool" : ""}${tool === "text" ? " is-text-tool" : ""}${hoveredItem?.kind === "group" ? " has-group-hover" : ""}`}
      data-testid="canvas-interaction-overlay"
      width={canvas.w}
      height={canvas.h}
      viewBox={`${canvas.x} ${canvas.y} ${canvas.w} ${canvas.h}`}
      aria-label="Diagram editing layer"
      onContextMenu={(event) => {
        // CanvasStage owns empty-space menus so right-click also works beyond
        // the artboard and retains the exact clicked world coordinate.
        const handle = (event.target as Element).closest("[data-interactive]");
        if (!handle) return;
        // A port or handle stands for the item it edits.
        event.preventDefault();
        event.stopPropagation();
        onContextMenu(event.clientX, event.clientY, handleOwner(handle, doc));
      }}
    >
      <defs>
        <marker
          id="connector-preview-arrow"
          markerWidth="10"
          markerHeight="10"
          refX="9.5"
          refY="5"
          viewBox="0 0 10 10"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M0,0 L10,5 L0,10 Z" className="connector-preview-arrow" />
        </marker>
      </defs>
      <rect
        className="marquee-hit-surface"
        x={canvas.x}
        y={canvas.y}
        width={canvas.w}
        height={canvas.h}
        pointerEvents={tool === "select" ? "all" : "none"}
      />
      <g data-alignment-guides />
      {groups.map((group) => {
        if (!isEntityVisible(doc, view, group.id)) return null;
        return (
          <rect
            key={group.id}
            data-interactive
            data-entity-kind="group"
            data-entity-id={group.id}
            aria-selected={isSelected(selection, "group", group.id)}
            aria-label={group.label ? `Group ${group.label}` : "Group"}
            className={`hit-group ${isSelected(displayedSelection, "group", group.id) ? "is-selected" : ""}`}
            x={group.bounds.x}
            y={group.bounds.y}
            width={group.bounds.w}
            height={group.bounds.h}
            pointerEvents="all"
            strokeWidth={18}
            onPointerEnter={updateHover}
            onPointerMove={updateHover}
            onPointerLeave={() => clearHover("group", group.id)}
            onPointerDown={(event) => {
              if (!isPrimaryPointerButton(event)) return;
              event.stopPropagation();
              // The hit rectangle covers the whole group, so empty interior
              // space should move the group just like its border or icon.
              pressGroup(event, group.id);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onContextMenu(
                event.clientX,
                event.clientY,
                closestTargetAt(event.clientX, event.clientY) ?? { kind: "group", id: group.id },
              );
            }}
          />
        );
      })}

      {edges.map((edge) => {
        const edgePlace = view.places[edge.id];
        if (
          edgePlace?.visible === false ||
          !isEntityVisible(doc, view, edge.source) ||
          !isEntityVisible(doc, view, edge.target)
        )
          return null;
        return (
          <polyline
            key={edge.id}
            data-interactive
            data-entity-kind="edge"
            data-entity-id={edge.id}
            data-edge-id={edge.id}
            aria-selected={isSelected(selection, "edge", edge.id)}
            aria-label={`Connector ${edge.id}`}
            className={`hit-edge ${isSelected(displayedSelection, "edge", edge.id) ? "is-selected" : ""}`}
            points={edge.points.map((point) => `${point.x},${point.y}`).join(" ")}
            pointerEvents="stroke"
            onDoubleClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (view.places[edge.id]?.locked) return;
              const point = pointFromClient(event.currentTarget.ownerSVGElement, event.clientX, event.clientY, zoom);
              const projection = projectPointToPolyline(point, edge.points);
              if (!projection) return;
              const insertAt = projection.segmentIndex + 1;
              const next = normalizeOrthogonalRoute([
                ...edge.points.slice(0, insertAt),
                projection.point,
                ...edge.points.slice(insertAt),
              ]);
              onSelect({ kind: "edge", id: edge.id }, "replace");
              // A double-click intentionally authors a straight-through break.
              // Keep it until the user later collapses it through a drag.
              onRoute(edge.id, next);
            }}
            onPointerEnter={updateHover}
            onPointerMove={updateHover}
            onPointerLeave={() => clearHover("edge", edge.id)}
            onPointerDown={(event) => {
              if (!isPrimaryPointerButton(event)) return;
              event.stopPropagation();
              // Resolve the nearest connector at the pointer rather than using
              // whichever widened SVG stroke happens to be on top. This keeps
              // adjacent routes selectable independently.
              const point = pointFromClient(event.currentTarget.ownerSVGElement, event.clientX, event.clientY, zoom);
              const overlapTarget = closestInteractiveTarget(
                point,
                layout,
                doc,
                view,
                interactionIndex.at(point),
                annotationBounds,
              );
              const target =
                overlapTarget?.kind === "group"
                  ? overlapTarget
                  : (nearestEdgeAt(point, layout, doc, view, edge.id) ?? { kind: "edge" as const, id: edge.id });
              if (target.kind === "group") pressGroup(event, target.id);
              else onSelect(target, selectionModeForModifiers(event));
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onContextMenu(event.clientX, event.clientY, { kind: "edge", id: edge.id });
            }}
          />
        );
      })}

      {connectorDrag && (
        <g data-connector-drag-preview>
          <polyline
            data-connector-drag-path
            className={`connector-drag-preview${connectorDrag.target ? " is-snapped" : ""}`}
            points={connectorDrag.preview.map((point) => `${point.x},${point.y}`).join(" ")}
            markerEnd="url(#connector-preview-arrow)"
          />
          <circle
            data-connector-drag-cursor
            className="connector-drag-cursor"
            cx={connectorDrag.cursor.x}
            cy={connectorDrag.cursor.y}
            r={connectorDrag.target ? 7 : 5}
          />
        </g>
      )}

      {rewire &&
        rewirePreview &&
        edgeGeom &&
        rewire.edgeId === edgeGeom.id &&
        (() => {
          const activePoint = rewire.endpoint === "source" ? rewirePreview[0] : rewirePreview.at(-1);
          return (
            <g data-rewire-drag-preview>
              <polyline
                className={`rewire-preview${rewireTarget ? " is-snapped" : ""}`}
                points={rewirePreview.map((point) => `${point.x},${point.y}`).join(" ")}
                markerEnd="url(#connector-preview-arrow)"
              />
              {activePoint && (
                <circle
                  data-rewire-preview-endpoint
                  className={`rewire-preview-endpoint${rewireTarget ? " is-snapped" : ""}`}
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r={rewireTarget ? 5.5 : 4.5}
                />
              )}
            </g>
          );
        })()}

      {nodes.map((node) => {
        if (!isEntityVisible(doc, view, node.id)) return null;
        const hitRects = resourceHitRects(node);
        const onNodePointerDown = (event: React.PointerEvent<SVGRectElement>) => {
          if (!isPrimaryPointerButton(event)) return;
          event.stopPropagation();
          const target = closestTargetAt(event.clientX, event.clientY) ?? { kind: "resource" as const, id: node.id };
          const targetNode = layout.nodes.find((candidate) => candidate.id === target.id);
          if (tool !== "select" || target.kind !== "resource" || !targetNode || view.places[targetNode.id]?.locked) {
            onSelect(target, selectionModeForModifiers(event));
            return;
          }
          const duplicateOnDrop = event.altKey && Boolean(onDuplicateMove);
          const { moving, onClick } = pressForMove(event, target);
          beginMove(
            event,
            zoom,
            snapToGrid,
            { ...targetNode.icon },
            (_x, _y, dx, dy) => (duplicateOnDrop ? onDuplicateMove!(moving, dx, dy) : onMove(moving, dx, dy)),
            createMovePreview(event.currentTarget.ownerSVGElement, doc, moving, { duplicate: duplicateOnDrop }),
            showAlignmentGuides ? alignmentTargets(layout, doc, duplicateOnDrop ? [] : moving) : [],
            createAlignmentGuidePreview(event.currentTarget.ownerSVGElement, {
              showGuides: showAlignmentGuides,
              showSpacing: showSpacingGuides,
            }),
            startMoveGesture,
            onGestureBegin,
            onGestureEnd,
            onGestureCancel,
            onClick,
          );
        };
        const onNodeContextMenu = (event: React.MouseEvent<SVGRectElement>) => {
          event.preventDefault();
          event.stopPropagation();
          onContextMenu(
            event.clientX,
            event.clientY,
            closestTargetAt(event.clientX, event.clientY) ?? { kind: "resource", id: node.id },
          );
        };
        return hitRects.map((rect, index) => (
          <rect
            key={`${node.id}-${index === 0 ? "icon" : "label"}`}
            data-interactive
            data-entity-kind={index === 0 ? "resource" : undefined}
            data-entity-id={index === 0 ? node.id : undefined}
            data-node-id={index === 0 ? node.id : undefined}
            data-resource-hit-part={index === 0 ? "icon" : "label"}
            aria-selected={index === 0 ? isSelected(selection, "resource", node.id) : undefined}
            aria-label={index === 0 ? `Resource ${node.serviceLabel}` : undefined}
            aria-hidden={index === 1 ? true : undefined}
            className={`hit-node hit-node-${index === 0 ? "icon" : "label"}${isSelected(displayedSelection, "resource", node.id) ? " is-selected" : ""}`}
            x={rect.x}
            y={rect.y}
            width={rect.w}
            height={rect.h}
            onPointerEnter={updateHover}
            onPointerMove={updateHover}
            onPointerLeave={() => clearHover("resource", node.id)}
            onPointerDown={onNodePointerDown}
            onContextMenu={onNodeContextMenu}
            onDoubleClick={(event) => {
              if (tool !== "select" || event.shiftKey || event.metaKey || event.ctrlKey) return;
              event.preventDefault();
              event.stopPropagation();
              if (!view.places[node.id]?.locked) onEditText({ kind: "resource", id: node.id });
            }}
          />
        ));
      })}

      {doc.annotations.map((annotation) => {
        const place = view.annotations?.[annotation.id];
        if (place?.visible === false) return null;
        const isText = annotation.style === "text";
        const rect = annotationBounds[annotation.id]!;
        return (
          <rect
            key={annotation.id}
            data-interactive
            data-entity-kind="annotation"
            data-entity-id={annotation.id}
            data-hit-annotation-style={annotation.style ?? "paper"}
            aria-selected={isSelected(selection, "annotation", annotation.id)}
            aria-label={`${isText ? "Text" : "Note"} ${annotation.text}`}
            className={`hit-annotation${isText ? " hit-annotation-text" : ""}${isSelected(displayedSelection, "annotation", annotation.id) ? " is-selected" : ""}`}
            x={rect.x}
            y={rect.y}
            width={rect.w}
            height={rect.h}
            onPointerEnter={updateHover}
            onPointerMove={updateHover}
            onPointerLeave={() => clearHover("annotation", annotation.id)}
            onPointerDown={(event) => {
              if (!isPrimaryPointerButton(event)) return;
              event.stopPropagation();
              const target = closestTargetAt(event.clientX, event.clientY) ?? {
                kind: "annotation" as const,
                id: annotation.id,
              };
              if (tool !== "select" || target.kind !== "annotation" || place?.locked) {
                onSelect(target, selectionModeForModifiers(event));
                return;
              }
              const { moving, onClick } = pressForMove(event, target);
              beginMove(
                event,
                zoom,
                snapToGrid,
                rect,
                (_x, _y, dx, dy) => onMove(moving, dx, dy),
                createMovePreview(event.currentTarget.ownerSVGElement, doc, moving),
                showAlignmentGuides ? alignmentTargets(layout, doc, moving) : [],
                createAlignmentGuidePreview(event.currentTarget.ownerSVGElement, {
                  showGuides: showAlignmentGuides,
                  showSpacing: showSpacingGuides,
                }),
                startMoveGesture,
                onGestureBegin,
                onGestureEnd,
                onGestureCancel,
                onClick,
              );
            }}
            onDoubleClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (place?.locked) return;
              onSelect({ kind: "annotation", id: annotation.id }, "replace");
              onEditText({ kind: "annotation", id: annotation.id });
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onContextMenu(
                event.clientX,
                event.clientY,
                closestTargetAt(event.clientX, event.clientY) ?? { kind: "annotation", id: annotation.id },
              );
            }}
          />
        );
      })}

      {/* Connector labels intentionally sit above broad node/group targets. */}
      {edges.map((edge) => {
        if (
          !edge.label ||
          !edge.labelRect ||
          view.places[edge.id]?.visible === false ||
          !isEntityVisible(doc, view, edge.source) ||
          !isEntityVisible(doc, view, edge.target)
        )
          return null;
        const rect = edge.labelRect;
        const label = edge.label;
        const labelT = edge.labelT ?? 0.5;
        const labelSide = edge.labelSide ?? "top";
        return (
          <rect
            key={`${edge.id}-label-hit`}
            data-interactive
            data-entity-kind="edge"
            data-entity-id={edge.id}
            data-edge-label-hit
            data-edge-label-handle={edge.id}
            aria-label={`Connector label ${label}`}
            className="hit-edge-label"
            x={rect.x}
            y={rect.y}
            width={rect.w}
            height={rect.h}
            pointerEvents="all"
            onPointerEnter={updateHover}
            onPointerMove={(event) => {
              if (!labelDragRef.current) updateHover(event);
            }}
            onPointerLeave={() => clearHover("edge", edge.id)}
            onPointerDown={(event) => {
              if (!isPrimaryPointerButton(event)) return;
              event.stopPropagation();
              onSelect({ kind: "edge", id: edge.id }, selectionModeForModifiers(event));
              if (tool === "select" && !view.places[edge.id]?.locked) {
                beginLabelMove(
                  event,
                  edge.id,
                  edge.points,
                  label,
                  labelT,
                  labelSide,
                  edge.labelPoint ?? { x: rect.x + rect.w / 2, y: rect.y + 11 },
                  rect,
                );
              }
            }}
            onDoubleClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onSelect({ kind: "edge", id: edge.id }, "replace");
              onEditText({ kind: "edge", id: edge.id });
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onContextMenu(event.clientX, event.clientY, { kind: "edge", id: edge.id });
            }}
          />
        );
      })}

      {hoveredItem?.kind === "edge" &&
        (() => {
          const hoveredEdge = layout.edges.find((edge) => edge.id === hoveredItem.id);
          if (!hoveredEdge) return null;
          return (
            <g>
              <polyline
                data-hover-kind="edge"
                data-hover-id={hoveredItem.id}
                className="hover-edge"
                points={hoveredEdge.points.map((point) => `${point.x},${point.y}`).join(" ")}
              />
              {hoveredEdge.badge && (
                <circle
                  data-hover-kind="edge-badge"
                  data-hover-id={hoveredItem.id}
                  className="hover-edge-badge"
                  cx={stableBadgePoint(hoveredEdge.badge).x}
                  cy={stableBadgePoint(hoveredEdge.badge).y}
                  r={15}
                />
              )}
              {hoveredEdge.labelRect && (
                <rect
                  data-hover-kind="edge-label"
                  data-hover-id={hoveredItem.id}
                  className="hover-edge-label"
                  x={hoveredEdge.labelRect.x}
                  y={hoveredEdge.labelRect.y}
                  width={hoveredEdge.labelRect.w}
                  height={hoveredEdge.labelRect.h}
                  rx={5}
                />
              )}
            </g>
          );
        })()}
      {hoveredItem &&
        hoveredItem.kind !== "edge" &&
        (() => {
          const bounds = boundsFor(hoveredItem, layout, doc, annotationBounds);
          if (!bounds) return null;
          return (
            <rect
              data-hover-kind={hoveredItem.kind}
              data-hover-id={hoveredItem.id}
              className={`hover-outline hover-${hoveredItem.kind}`}
              x={bounds.x}
              y={bounds.y}
              width={bounds.w}
              height={bounds.h}
              rx={hoveredItem.kind === "group" ? 10 : 8}
            />
          );
        })()}

      {displayedSelection.map((item) => {
        const bounds =
          resizePreview?.kind === item.kind && resizePreview.id === item.id
            ? resizePreview.bounds
            : boundsFor(item, layout, doc, annotationBounds);
        if (!bounds || !isEntityVisible(doc, view, item.id)) return null;
        // Keep a selected group's authored boundary visible. Drawing the
        // selection stroke on the same pixels concealed live color changes.
        const selectionGap = item.kind === "group" ? 4 : 0;
        const selectionBounds = {
          x: bounds.x - selectionGap,
          y: bounds.y - selectionGap,
          w: bounds.w + selectionGap * 2,
          h: bounds.h + selectionGap * 2,
        };
        const radius = item.kind === "group" ? 10 : 8;
        const isText =
          item.kind === "annotation" &&
          doc.annotations.some((annotation) => annotation.id === item.id && annotation.style === "text");
        const isEdgeLabel =
          item.kind === "edge" && Boolean(layout.edges.find((edge) => edge.id === item.id)?.labelRect);
        return (
          <g
            key={`selection-outline-${item.kind}-${item.id}`}
            data-drag-overlay-kind={item.kind}
            data-drag-overlay-id={item.id}
          >
            <rect
              className="selection-outline-halo"
              data-selection-edge-label={isEdgeLabel ? item.id : undefined}
              x={selectionBounds.x}
              y={selectionBounds.y}
              width={selectionBounds.w}
              height={selectionBounds.h}
              rx={radius}
            />
            <rect
              className={`selection-outline selection-${item.kind}${isText ? " selection-text" : ""}${isEdgeLabel ? " selection-edge-label" : ""}`}
              data-selection-edge-label={isEdgeLabel ? item.id : undefined}
              x={selectionBounds.x}
              y={selectionBounds.y}
              width={selectionBounds.w}
              height={selectionBounds.h}
              rx={radius}
            />
          </g>
        );
      })}

      {selection.map((item) => {
        const bounds =
          resizePreview?.kind === item.kind && resizePreview.id === item.id
            ? resizePreview.bounds
            : boundsFor(item, layout, doc, annotationBounds);
        const place = item.kind === "annotation" ? view.annotations?.[item.id] : view.places[item.id];
        if (!bounds || item.kind === "edge" || item.kind === "resource" || place?.locked) return null;
        // Keep group handles comfortably targetable in screen space when the
        // canvas is zoomed out. Non-group handles retain their established
        // geometry and behavior.
        const handleSize = Math.max(12, 12 / Math.max(zoom, 0.01));
        return (
          <g key={`resize-${item.kind}-${item.id}`} data-drag-overlay-kind={item.kind} data-drag-overlay-id={item.id}>
            {resizeHandles(bounds, true).map((handle) => (
              <rect
                key={handle.name}
                data-interactive
                data-resize-kind={item.kind}
                data-resize-handle={handle.name}
                aria-label={item.kind === "group" ? `Resize group ${handle.name}` : `Resize ${handle.name}`}
                className={`resize-handle resize-handle-${handle.name}${item.kind === "group" ? " group-resize-handle" : ""}`}
                x={handle.x - handleSize / 2}
                y={handle.y - handleSize / 2}
                width={handleSize}
                height={handleSize}
                onPointerDown={(event) => {
                  if (!isPrimaryPointerButton(event)) return;
                  event.stopPropagation();
                  // Notes reflow their text while resizing: height follows the wrapped text.
                  const note = item.kind === "annotation" ? doc.annotations.find((a) => a.id === item.id) : undefined;
                  const fitNote = (next: Rect): Rect => (note ? fitAnnotationRect(note, next, handle.name) : next);
                  beginResize(
                    event,
                    zoom,
                    snapToGrid,
                    bounds,
                    handle.name,
                    (next) =>
                      setResizePreview({
                        kind: item.kind,
                        id: item.id,
                        bounds: fitNote(next),
                      }),
                    (next) =>
                      onResize(
                        item.kind as "resource" | "group" | "annotation",
                        item.id,
                        fitNote(next),
                        event.shiftKey,
                      ),
                    () => setResizePreview(null),
                    startGesture,
                    onGestureBegin,
                    onGestureEnd,
                    onGestureCancel,
                  );
                }}
              />
            ))}
          </g>
        );
      })}

      {nodes.flatMap((node) => {
        const showQuickPorts = showAllPorts || Boolean(pendingPort) || quickConnectNodeIds.has(node.id);
        if (!showQuickPorts) return [];
        const compact = !showAllPorts && !pendingPort;
        return (
          <g
            key={`${node.id}-ports`}
            className={`quick-connect-control${compact ? " is-compact" : ""}`}
            data-quick-connect={node.id}
            aria-label={`Connect from ${node.serviceLabel}`}
            onPointerEnter={() => {
              if (!movingItemRef.current) setHoveredItem({ kind: "resource", id: node.id });
            }}
            onPointerLeave={() => clearHover("resource", node.id)}
          >
            {compact && (
              <rect
                className="quick-connect-frame"
                x={node.icon.x - 10}
                y={node.icon.y - 10}
                width={node.icon.w + 20}
                height={node.icon.h + 20}
                rx={12}
              />
            )}
            {portPoints(node.icon).map(({ side, offset, point }) => (
              <g key={`${node.id}-${side}-${offset}`} className="port-control">
                <ellipse
                  data-interactive
                  data-node-id={node.id}
                  data-port-side={side}
                  data-port-offset={offset}
                  aria-label={`${node.serviceLabel} ${side.toUpperCase()} port at ${Math.round(offset * 100)}%`}
                  aria-pressed={
                    pendingPort?.nodeId === node.id && pendingPort.side === side && pendingPort.offset === offset
                  }
                  className="port-hit-area"
                  {...portHitArea(node, side, point, zoom)}
                  onPointerDown={(event) => {
                    if (!isPrimaryPointerButton(event)) return;
                    event.stopPropagation();
                    const clickedPort = { nodeId: node.id, side, offset };
                    const action = resolvePortPointerAction({
                      tool,
                      selectedEdge: edgeModel,
                      pendingPort,
                      nodeId: node.id,
                      side,
                      offset,
                    });
                    if (action.type === "rewire" && edgeGeom) {
                      onClearPendingPort();
                      beginRewire(event, edgeGeom.id, action.endpoint);
                      return;
                    }
                    if (action.type === "drag-pending" && pendingPort) {
                      beginConnectorDrag(event, pendingPort);
                      return;
                    }
                    if (action.type === "complete-pending") {
                      onChoosePort(node.id, side, offset);
                      return;
                    }
                    onChoosePort(node.id, side, offset);
                    beginConnectorDrag(event, clickedPort);
                  }}
                  onClick={(event) => event.stopPropagation()}
                />
                <circle className="port-handle-halo" cx={point.x} cy={point.y} r={compact ? 8 : 7} />
                <circle
                  data-port-visual
                  className={`port-handle ${pendingPort?.nodeId === node.id && pendingPort.side === side && pendingPort.offset === offset ? "is-pending" : ""} ${activePortTarget?.nodeId === node.id && activePortTarget.side === side && activePortTarget.offset === offset ? "is-rewire-target" : ""}`}
                  cx={point.x}
                  cy={point.y}
                  r={compact ? 4.5 : 4}
                />
              </g>
            ))}
            {attachmentPoints(node.id, node.icon, layout.edges).map((point) => (
              <circle
                key={`${node.id}-attached-${point.x}-${point.y}`}
                className="port-handle port-attached"
                data-port-attached
                cx={point.x}
                cy={point.y}
                r={compact ? 4.5 : 4}
              />
            ))}
          </g>
        );
      })}

      {edges.map((edge) => {
        if (
          edge.step === undefined ||
          !edge.badge ||
          view.places[edge.id]?.visible === false ||
          !isEntityVisible(doc, view, edge.source) ||
          !isEntityVisible(doc, view, edge.target)
        )
          return null;
        const point = stableBadgePoint(edge.badge);
        return (
          <g
            key={`${edge.id}-badge-hit`}
            data-interactive
            data-edge-badge-hit={edge.id}
            data-edge-id={edge.id}
            aria-label={`Select connector ${edge.id} via number ${edge.step}`}
            className="edge-badge-hit"
            transform={`translate(${point.x} ${point.y})`}
            onPointerEnter={() => highlightEdge(edge.id)}
            onPointerMove={() => highlightEdge(edge.id)}
            onPointerLeave={() => clearHover("edge", edge.id)}
            onPointerDown={(event) => {
              if (!isPrimaryPointerButton(event)) return;
              event.stopPropagation();
              onSelect({ kind: "edge", id: edge.id }, selectionModeForModifiers(event));
            }}
            onClick={(event) => event.stopPropagation()}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onContextMenu(event.clientX, event.clientY, { kind: "edge", id: edge.id });
            }}
          >
            <circle r={15} />
          </g>
        );
      })}

      {edgeGeom &&
        edgeModel?.step !== undefined &&
        edgeGeom.badge &&
        (() => {
          const dragging = badgeDrag?.edgeId === edgeGeom.id ? badgeDrag : null;
          const current = dragging
            ? getEdgeBadgePlacement(edgeGeom.points, dragging.t, dragging.side)
            : {
                point: edgeGeom.badge!,
                t: edgeGeom.badgeT ?? 0.5,
                side: edgeGeom.badgeSide ?? ("top" as const),
              };
          if (!current) return null;
          const oppositeSide: EdgeBadgeSide = current.side === "top" ? "bottom" : "top";
          const predictedBadge = dragging ? getEdgeBadgePlacement(edgeGeom.points, current.t, oppositeSide) : undefined;
          const currentPoint = stableBadgePoint(current.point);
          const predictedPoint = predictedBadge ? stableBadgePoint(predictedBadge.point) : undefined;
          return (
            <g key={`${edgeGeom.id}-badge`}>
              {predictedPoint && (
                <g
                  data-edge-badge-preview
                  data-edge-id={edgeGeom.id}
                  className="edge-badge-prediction"
                  transform={`translate(${predictedPoint.x} ${predictedPoint.y})`}
                >
                  <circle className="edge-badge-preview-ring" r={15} />
                  <circle className="edge-badge-preview-core" r={10} />
                  <text className="edge-badge-preview-text" x={0} y={0} textAnchor="middle">
                    {edgeModel.step}
                  </text>
                </g>
              )}
              <g
                data-interactive
                data-edge-badge={edgeGeom.id}
                data-edge-id={edgeGeom.id}
                aria-label={`Move number ${edgeModel.step}`}
                className="edge-badge-handle"
                transform={`translate(${currentPoint.x} ${currentPoint.y})`}
                onPointerEnter={() => highlightEdge(edgeGeom.id)}
                onPointerMove={() => highlightEdge(edgeGeom.id)}
                onPointerLeave={() => clearHover("edge", edgeGeom.id)}
                onPointerDown={(event) => {
                  if (!isPrimaryPointerButton(event)) return;
                  event.stopPropagation();
                  if (view.places[edgeGeom.id]?.locked) return;
                  beginBadgeMove(event, edgeGeom.id, edgeGeom.points, current.t, current.side);
                }}
              >
                <title>Arrow number {edgeModel.step}</title>
                <circle className="edge-badge-handle-ring" r={15} />
                <circle className="edge-badge-handle-core" r={10} />
                <text className="edge-badge-handle-text" x={0} y={0} textAnchor="middle">
                  {edgeModel.step}
                </text>
              </g>
            </g>
          );
        })()}

      {edgeGeom && showEdgeHandles && view.places[edgeGeom.id]?.visible !== false && (
        <g
          data-route-editor={edgeGeom.id}
          aria-label="Connector route controls"
          className={`route-editor${rewire?.edgeId === edgeGeom.id ? " is-rewiring" : ""}`}
          pointerEvents="all"
        >
          <polyline
            className="route-edit-rail"
            points={editableEdgePoints!.map((point) => `${point.x},${point.y}`).join(" ")}
          />

          {editableEdgePoints!.map((point, index) => {
            const endpoint = index === 0 || index === editableEdgePoints!.length - 1;
            const endpointName =
              index === 0 ? "source" : index === editableEdgePoints!.length - 1 ? "target" : undefined;
            if (endpoint) {
              return (
                <rect
                  key={`${edgeGeom.id}-endpoint-${index}`}
                  data-interactive
                  data-edge-id={edgeGeom.id}
                  data-bend-index={index}
                  data-endpoint={endpointName}
                  data-endpoint-handle={`${edgeGeom.id}:${endpointName}`}
                  aria-label={endpointName === "source" ? "Reconnect source endpoint" : "Reconnect target endpoint"}
                  className={`bend-handle endpoint-handle${rewire?.edgeId === edgeGeom.id && rewire.endpoint === endpointName ? " is-rewiring" : ""}`}
                  x={point.x - 5}
                  y={point.y - 5}
                  width={10}
                  height={10}
                  rx={2}
                  onPointerDown={(event) => {
                    if (!isPrimaryPointerButton(event)) return;
                    event.stopPropagation();
                    if (view.places[edgeGeom.id]?.locked) return;
                    beginRewire(event, edgeGeom.id, endpointName!);
                  }}
                />
              );
            }

            return (
              <g
                key={`${edgeGeom.id}-bend-${index}`}
                data-interactive
                data-edge-id={edgeGeom.id}
                data-bend-index={index}
                data-bend-handle={`${edgeGeom.id}:${index}`}
                aria-label={`Move turn point ${index}`}
                className="turn-handle"
                pointerEvents="all"
                onPointerDown={(event) => {
                  if (!isPrimaryPointerButton(event)) return;
                  event.stopPropagation();
                  if (view.places[edgeGeom.id]?.locked) return;
                  beginPointMove(
                    event,
                    zoom,
                    snapToGrid,
                    editableEdgePoints!,
                    index,
                    createRouteEditPreview(event.currentTarget.ownerSVGElement, edgeGeom.id, editableEdgePoints!),
                    commitRoute.bind(null, edgeGeom.id),
                    startGesture,
                    onGestureBegin,
                    onGestureEnd,
                  );
                }}
              >
                <circle className="bend-handle-halo" cx={point.x} cy={point.y} r={10} />
                <circle className="bend-handle" cx={point.x} cy={point.y} r={6} />
                <circle className="bend-handle-core" cx={point.x} cy={point.y} r={2} />
              </g>
            );
          })}

          {showBendHandles &&
            editableEdgePoints!.slice(0, -1).map((point, index) => {
              const next = editableEdgePoints![index + 1]!;
              const horizontal = point.y === next.y;
              const segmentLength = Math.abs(next.x - point.x) + Math.abs(next.y - point.y);
              if (segmentLength < 32) return null;
              const centerX = (point.x + next.x) / 2;
              const centerY = (point.y + next.y) / 2;
              return (
                <g
                  key={`${edgeGeom.id}-segment-${index}`}
                  data-interactive
                  data-edge-id={edgeGeom.id}
                  data-segment-index={index}
                  data-segment-handle={`${edgeGeom.id}:${index}`}
                  aria-label={`Move connector segment ${index}`}
                  className={`segment-handle-group ${horizontal ? "is-horizontal" : "is-vertical"}`}
                  pointerEvents="all"
                  onPointerDown={(event) => {
                    if (!isPrimaryPointerButton(event)) return;
                    event.stopPropagation();
                    if (view.places[edgeGeom.id]?.locked) return;
                    beginSegmentMove(
                      event,
                      zoom,
                      snapToGrid,
                      editableEdgePoints!,
                      index,
                      createRouteEditPreview(event.currentTarget.ownerSVGElement, edgeGeom.id, editableEdgePoints!),
                      commitRoute.bind(null, edgeGeom.id),
                      startGesture,
                      onGestureBegin,
                      onGestureEnd,
                    );
                  }}
                >
                  <rect className="segment-handle" x={centerX - 8} y={centerY - 8} width={16} height={16} rx={5} />
                  <line
                    className="segment-handle-glyph"
                    x1={horizontal ? centerX : centerX - 3}
                    y1={horizontal ? centerY - 3 : centerY}
                    x2={horizontal ? centerX : centerX + 3}
                    y2={horizontal ? centerY + 3 : centerY}
                  />
                </g>
              );
            })}
        </g>
      )}

      {activeMarquee && (
        <rect
          className="marquee"
          x={activeMarquee.rect.x}
          y={activeMarquee.rect.y}
          width={activeMarquee.rect.w}
          height={activeMarquee.rect.h}
        />
      )}
    </svg>
  );
}

export const InteractionOverlay = memo(
  InteractionOverlayComponent,
  (previous, next) =>
    previous.doc === next.doc &&
    previous.layout === next.layout &&
    previous.tool === next.tool &&
    previous.zoom === next.zoom &&
    previous.snapToGrid === next.snapToGrid &&
    previous.showAlignmentGuides === next.showAlignmentGuides &&
    previous.showSpacingGuides === next.showSpacingGuides &&
    previous.selection === next.selection &&
    previous.externalMarquee === next.externalMarquee &&
    previous.pendingPort === next.pendingPort,
);

function nearestEdgeAt(
  point: Point,
  layout: LayoutResult,
  doc: DiagramDocument,
  view: ReturnType<typeof getDefaultView>,
  preferredId?: string,
  candidates: LayoutResult["edges"] = layout.edges,
): SelectionItem | null {
  const visibleEdges = candidates.filter(
    (edge) =>
      view.places[edge.id]?.visible !== false &&
      isEntityVisible(doc, view, edge.source) &&
      isEntityVisible(doc, view, edge.target),
  );
  const id = nearestEdgeIdAt(point, visibleEdges, preferredId);
  return id ? { kind: "edge", id } : null;
}

export function closestInteractiveTarget(
  point: Point,
  layout: LayoutResult,
  doc: DiagramDocument,
  view: ReturnType<typeof getDefaultView>,
  pool: InteractionCandidates = {
    nodes: layout.nodes,
    edges: layout.edges,
    groups: layout.groups,
    annotations: doc.annotations,
  },
  annotationBounds: Record<string, Rect> = resolveAnnotationBounds(doc, layout),
): SelectionItem | null {
  const candidates: Array<{
    item: SelectionItem;
    distance: number;
    priority: number;
  }> = [];

  // Labels are small, explicit targets and may legitimately overlap the
  // routing footprint of a resource. They always win inside their visible box.
  for (const edge of pool.edges) {
    if (
      edge.labelRect &&
      pointInRect(point, edge.labelRect) &&
      view.places[edge.id]?.visible !== false &&
      isEntityVisible(doc, view, edge.source) &&
      isEntityVisible(doc, view, edge.target)
    ) {
      return { kind: "edge", id: edge.id };
    }
  }

  // A pointer over a child's actual visual content should never be stolen by
  // a nearby group boundary. Keep the padded-distance candidates below for
  // forgiving edge behavior, but give direct resource/annotation interiors
  // an unconditional first-class target here.
  for (const node of pool.nodes) {
    if (isEntityVisible(doc, view, node.id) && pointInRect(point, resourceVisualBounds(node))) {
      return { kind: "resource", id: node.id };
    }
  }

  for (const annotation of pool.annotations) {
    const bounds = annotationBounds[annotation.id]!;
    if (!isEntityVisible(doc, view, annotation.id)) continue;
    if (pointInRect(point, bounds)) return { kind: "annotation", id: annotation.id };
  }

  for (const node of pool.nodes) {
    if (!isEntityVisible(doc, view, node.id)) continue;
    const distance = distanceToResource(point, node);
    if (distance <= 6) {
      candidates.push({
        item: { kind: "resource", id: node.id },
        distance,
        // A connector endpoint can sit directly on top of a resource card.
        // Keep the card draggable from its own interior; connectors still win
        // in the surrounding hit slop where their visible stroke is specific.
        priority: distance === 0 ? -2 : 0,
      });
    }
  }

  for (const annotation of pool.annotations) {
    const place = view.annotations?.[annotation.id];
    if (place?.visible === false) continue;
    const rect = annotationBounds[annotation.id]!;
    const distance = distanceToRect(point, rect);
    if (distance <= 16) {
      candidates.push({
        item: { kind: "annotation", id: annotation.id },
        distance,
        priority: distance === 0 ? -2 : 0,
      });
    }
  }

  for (const edge of pool.edges) {
    if (
      view.places[edge.id]?.visible === false ||
      !isEntityVisible(doc, view, edge.source) ||
      !isEntityVisible(doc, view, edge.target)
    )
      continue;
    const projection = projectPointToPolyline(point, edge.points);
    if (projection && projection.distance <= 16) {
      candidates.push({
        item: { kind: "edge", id: edge.id },
        distance: projection.distance,
        // A connector is the most specific target on its visible stroke unless
        // the pointer is inside a resource or annotation card. This keeps
        // arrows precise without making connected items feel locked in place.
        priority: projection.distance <= 8 ? -1 : 1,
      });
    }
  }

  for (const group of pool.groups) {
    if (!isEntityVisible(doc, view, group.id)) continue;
    const distance = distanceToRectBorder(point, group.bounds);
    if (distance <= 18) {
      candidates.push({
        item: { kind: "group", id: group.id },
        distance,
        // The visible boundary is the user's move handle. When a connector is
        // routed directly along it, the boundary must remain draggable instead
        // of becoming unreachable behind the widened connector hit stroke.
        priority: -2,
      });
    }
  }

  candidates.sort((a, b) => a.distance - b.distance || a.priority - b.priority);
  return candidates[0]?.item ?? null;
}

function stableBadgePoint(point: Point): Point {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

function distanceToRect(point: Point, rect: { x: number; y: number; w: number; h: number }): number {
  const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.w));
  const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.h));
  return Math.hypot(dx, dy);
}

function distanceToRectBorder(point: Point, rect: { x: number; y: number; w: number; h: number }): number {
  const inside = point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
  if (inside) {
    const borderDistance = Math.min(
      point.x - rect.x,
      rect.x + rect.w - point.x,
      point.y - rect.y,
      rect.y + rect.h - point.y,
    );
    // Client-to-SVG conversion can leave an exact border hit a few floating
    // point ulps inside the group. Treat that as the same zero-distance
    // boundary hit as the corresponding connector, so the boundary priority
    // remains deterministic at crossings.
    return borderDistance <= 1e-6 ? 0 : borderDistance;
  }
  return distanceToRect(point, rect);
}

function badgeSideAt(point: Point, anchor: Point, tangent: Point): EdgeBadgeSide {
  const normal = Math.abs(tangent.x) >= Math.abs(tangent.y) ? { x: 0, y: -1 } : { x: -1, y: 0 };
  const dot = (point.x - anchor.x) * normal.x + (point.y - anchor.y) * normal.y;
  return dot >= 0 ? "top" : "bottom";
}

function labelSideAt(point: Point, anchor: Point, tangent: Point): EdgeLabelSide {
  const normal = Math.abs(tangent.x) >= Math.abs(tangent.y) ? { x: 0, y: -1 } : { x: -1, y: 0 };
  const dot = (point.x - anchor.x) * normal.x + (point.y - anchor.y) * normal.y;
  return dot >= 0 ? "top" : "bottom";
}

function boundsFor(
  item: SelectionItem,
  layout: LayoutResult,
  doc: DiagramDocument,
  annotationBounds: Record<string, Rect>,
): { x: number; y: number; w: number; h: number } | null {
  if (item.kind === "resource") {
    const node = layout.nodes.find((candidate) => candidate.id === item.id);
    return node ? resourceVisualBounds(node) : null;
  }
  if (item.kind === "group") {
    const group = layout.groups.find((candidate) => candidate.id === item.id);
    return group?.bounds ?? null;
  }
  if (item.kind === "annotation") {
    if (!doc.annotations.some((candidate) => candidate.id === item.id)) return null;
    return annotationBounds[item.id] ?? null;
  }
  if (item.kind === "edge") {
    return layout.edges.find((candidate) => candidate.id === item.id)?.labelRect ?? null;
  }
  return null;
}

/** Alignment follows the boxes people perceive: resource icons rather than
 * their variable-width label/routing obstacles, and visual container bounds. */
function alignmentTargets(
  layout: LayoutResult,
  doc: DiagramDocument,
  moving: Selection,
): Array<{ x: number; y: number; w: number; h: number }> {
  const annotationBounds = resolveAnnotationBounds(doc, layout);
  const excluded = new Set(moving.map((item) => item.id));
  const excludeChildren = (groupId: string) => {
    const group = doc.groups.find((candidate) => candidate.id === groupId);
    for (const childId of group?.children ?? []) {
      if (excluded.has(childId)) continue;
      excluded.add(childId);
      if (doc.groups.some((candidate) => candidate.id === childId)) excludeChildren(childId);
    }
    for (const child of group?.borderChildren ?? []) excluded.add(child.id);
  };
  for (const item of moving) {
    if (item.kind === "group") excludeChildren(item.id);
  }

  const view = getDefaultView(doc);
  return [
    ...layout.groups
      .filter((group) => !excluded.has(group.id) && isEntityVisible(doc, view, group.id))
      .map((group) => group.bounds),
    ...layout.nodes
      .filter((node) => !excluded.has(node.id) && isEntityVisible(doc, view, node.id))
      .map((node) => node.icon),
    ...doc.annotations.flatMap((annotation) => {
      if (excluded.has(annotation.id)) return [];
      const place = view.annotations?.[annotation.id];
      if (place?.visible === false) return [];
      return [annotationBounds[annotation.id]!];
    }),
  ];
}

export function resizeHandles(
  rect: Rect,
  allDirections = false,
): Array<{
  name: ResizeHandle;
  x: number;
  y: number;
}> {
  const handles: Array<{ name: ResizeHandle; x: number; y: number }> = [
    { name: "se", x: rect.x + rect.w, y: rect.y + rect.h },
    { name: "e", x: rect.x + rect.w, y: rect.y + rect.h / 2 },
    { name: "s", x: rect.x + rect.w / 2, y: rect.y + rect.h },
  ];
  if (!allDirections) return handles;
  return [
    { name: "n", x: rect.x + rect.w / 2, y: rect.y },
    { name: "s", x: rect.x + rect.w / 2, y: rect.y + rect.h },
    { name: "e", x: rect.x + rect.w, y: rect.y + rect.h / 2 },
    { name: "w", x: rect.x, y: rect.y + rect.h / 2 },
    { name: "ne", x: rect.x + rect.w, y: rect.y },
    { name: "nw", x: rect.x, y: rect.y },
    { name: "se", x: rect.x + rect.w, y: rect.y + rect.h },
    { name: "sw", x: rect.x, y: rect.y + rect.h },
  ];
}

interface RouteEditPreviewController {
  update: (points: Point[]) => void;
  commit: () => void;
  restore: () => void;
}

function createRouteEditPreview(
  overlay: SVGSVGElement | null,
  edgeId: string,
  originPoints: Point[],
): RouteEditPreviewController {
  if (!overlay) return { update: () => {}, commit: () => {}, restore: () => {} };

  const artboard = overlay.closest(".canvas-artboard");
  const renderedPaths = Array.from(
    artboard?.querySelectorAll<SVGPathElement>(`.diagram-svg g[id="edge-${edgeId}"] path`) ?? [],
  );
  const editor = overlay.querySelector<SVGGElement>(`[data-route-editor="${edgeId}"]`);
  const rail = editor?.querySelector<SVGPolylineElement>(".route-edit-rail") ?? null;
  const hitEdge = overlay.querySelector<SVGPolylineElement>(`polyline.hit-edge[data-edge-id="${edgeId}"]`);
  const endpointHandles = Array.from(editor?.querySelectorAll<SVGRectElement>("[data-endpoint-handle]") ?? []).map(
    (element) => ({
      element,
      endpoint: element.getAttribute("data-endpoint"),
    }),
  );
  const bendHandles = Array.from(editor?.querySelectorAll<SVGGElement>("[data-bend-handle]") ?? []).map((element) => ({
    element,
    index: Number(element.getAttribute("data-bend-index")),
    circles: Array.from(element.querySelectorAll<SVGCircleElement>("circle")),
  }));
  const segmentHandles = Array.from(editor?.querySelectorAll<SVGGElement>("[data-segment-handle]") ?? []).map(
    (element) => ({
      element,
      index: Number(element.getAttribute("data-segment-index")),
      rect: element.querySelector<SVGRectElement>("rect"),
      line: element.querySelector<SVGLineElement>("line"),
    }),
  );

  const apply = (points: Point[]) => {
    if (points.length < 2) return;
    const pointsAttr = points.map((point) => `${point.x},${point.y}`).join(" ");
    const pathD = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");

    for (const path of renderedPaths) path.setAttribute("d", pathD);
    rail?.setAttribute("points", pointsAttr);
    hitEdge?.setAttribute("visibility", "hidden");

    for (const handle of endpointHandles) {
      const point = handle.endpoint === "source" ? points[0] : points.at(-1);
      if (!point) continue;
      handle.element.setAttribute("x", String(point.x - 5));
      handle.element.setAttribute("y", String(point.y - 5));
    }

    for (const handle of bendHandles) {
      const point = handle.index > 0 && handle.index < points.length - 1 ? points[handle.index] : undefined;
      if (!point) {
        handle.element.setAttribute("visibility", "hidden");
        continue;
      }
      handle.element.removeAttribute("visibility");
      const cx = String(point.x);
      const cy = String(point.y);
      for (const circle of handle.circles) {
        circle.setAttribute("cx", cx);
        circle.setAttribute("cy", cy);
      }
    }

    for (const handle of segmentHandles) {
      const point = points[handle.index];
      const next = points[handle.index + 1];
      if (!point || !next || Math.abs(next.x - point.x) + Math.abs(next.y - point.y) < 32) {
        handle.element.setAttribute("visibility", "hidden");
        continue;
      }
      handle.element.removeAttribute("visibility");
      const horizontal = point.y === next.y;
      const centerX = (point.x + next.x) / 2;
      const centerY = (point.y + next.y) / 2;
      handle.rect?.setAttribute("x", String(centerX - 8));
      handle.rect?.setAttribute("y", String(centerY - 8));
      handle.line?.setAttribute("x1", String(horizontal ? centerX : centerX - 3));
      handle.line?.setAttribute("y1", String(horizontal ? centerY - 3 : centerY));
      handle.line?.setAttribute("x2", String(horizontal ? centerX : centerX + 3));
      handle.line?.setAttribute("y2", String(horizontal ? centerY + 3 : centerY));
    }
  };

  return {
    update: apply,
    restore: () => {
      apply(originPoints);
      hitEdge?.removeAttribute("visibility");
    },
    commit: () => {
      hitEdge?.removeAttribute("visibility");
    },
  };
}

function beginSegmentMove(
  event: React.PointerEvent<SVGElement>,
  zoom: number,
  snapToGrid: boolean,
  points: Point[],
  index: number,
  preview: RouteEditPreviewController,
  onCommit: (points: Point[]) => void,
  startGesture: StartOverlayGesture,
  onBegin?: () => void,
  onEnd?: () => void,
) {
  onBegin?.();
  const start = { x: event.clientX, y: event.clientY };
  const origin = points.map((point) => ({ ...point }));
  let latest = origin;
  const horizontal = origin[index]!.y === origin[index + 1]!.y;
  const move = (next: PointerEvent) => {
    const updated = origin.map((point) => ({ ...point }));
    if (horizontal) {
      const y = origin[index]!.y + segmentStep((next.clientY - start.y) / zoom, snapToGrid, next.altKey);
      updated[index]!.y = y;
      updated[index + 1]!.y = y;
    } else {
      const x = origin[index]!.x + segmentStep((next.clientX - start.x) / zoom, snapToGrid, next.altKey);
      updated[index]!.x = x;
      updated[index + 1]!.x = x;
    }
    latest = collapseOrthogonalRoute(updated);
    preview.update(latest);
  };
  const up = (next: PointerEvent) => {
    move(next);
    preview.commit();
    onCommit(latest);
    onEnd?.();
  };
  const cancel = () => {
    preview.restore();
    onEnd?.();
  };
  startGesture(event, {
    onMove: move,
    onUp: up,
    onCancel: cancel,
    onDispose: cancel,
  });
}

function beginPointMove(
  event: React.PointerEvent<SVGElement>,
  zoom: number,
  snapToGrid: boolean,
  points: Point[],
  index: number,
  preview: RouteEditPreviewController,
  onCommit: (points: Point[]) => void,
  startGesture: StartOverlayGesture,
  onBegin?: () => void,
  onEnd?: () => void,
) {
  onBegin?.();
  const start = { x: event.clientX, y: event.clientY };
  const origin = points.map((point) => ({ ...point }));
  let latest = origin;
  const move = (next: PointerEvent) => {
    const target = {
      x: snapCoordinate(origin[index]!.x + (next.clientX - start.x) / zoom, snapToGrid),
      y: snapCoordinate(origin[index]!.y + (next.clientY - start.y) / zoom, snapToGrid),
    };
    latest = moveOrthogonalBend(origin, index, target);
    preview.update(latest);
  };
  const up = (next: PointerEvent) => {
    move(next);
    preview.commit();
    onCommit(latest);
    onEnd?.();
  };
  const cancel = () => {
    preview.restore();
    onEnd?.();
  };
  startGesture(event, {
    onMove: move,
    onUp: up,
    onCancel: cancel,
    onDispose: cancel,
  });
}

/** Hit circles stay inside half the 12-unit spacing between neighbouring dots so they never overlap. */
const PORT_HIT_RADIUS = 5.5;
const PORT_MIN_REACH = 11;
const PORT_MAX_REACH = 18;

/**
 * Ports sit close together along a side and close to the icon, which must stay draggable. So the
 * target grows outward only, further when zoomed out, and not over the name that drags the item.
 */
export function portHitArea(
  node: { icon: Rect; label: Rect },
  side: Side,
  point: { x: number; y: number },
  zoom: number,
) {
  const { icon, label } = node;
  const horizontal = side === "n" || side === "s";
  const facesLabel = label.h > 0 && (side === "s" ? label.y > icon.y : side === "n" && label.y < icon.y);
  const along = Math.max(PORT_HIT_RADIUS, (horizontal ? icon.w : icon.h) / 8);
  const outward = facesLabel
    ? PORT_HIT_RADIUS
    : Math.min(PORT_MAX_REACH, Math.max(PORT_MIN_REACH, PORT_MIN_REACH / Math.max(zoom, 0.01)));
  const depth = (outward + PORT_HIT_RADIUS) / 2;
  const shift = (outward - PORT_HIT_RADIUS) / 2;
  const direction = side === "n" || side === "w" ? -1 : 1;
  return {
    cx: horizontal ? point.x : point.x + direction * shift,
    cy: horizontal ? point.y + direction * shift : point.y,
    rx: horizontal ? along : depth,
    ry: horizontal ? depth : along,
  };
}

function portPoints(rect: { x: number; y: number; w: number; h: number }) {
  return portAnchors(rect);
}

function portAt(clientX: number, clientY: number): RewireTarget | null {
  const target =
    document
      .elementFromPoint(clientX, clientY)
      ?.closest<SVGElement>("[data-node-id][data-port-side][data-port-offset]") ?? null;
  return readPortTarget(target);
}

function readPortTarget(element: Element | null): RewireTarget | null {
  const nodeId = element?.getAttribute("data-node-id");
  const side = element?.getAttribute("data-port-side") as Side | null;
  const offsetValue = Number(element?.getAttribute("data-port-offset"));
  if (!nodeId || !side || !Number.isFinite(offsetValue)) return null;
  if (side !== "n" && side !== "s" && side !== "e" && side !== "w") return null;
  return { nodeId, side, offset: normalizePortOffset(offsetValue) };
}

function createClientPointMapper(svg: SVGSVGElement | null, zoom: number): (clientX: number, clientY: number) => Point {
  const rect = svg?.getBoundingClientRect();
  if (!rect || rect.width === 0 || rect.height === 0) {
    return (clientX, clientY) => pointFromClient(svg, clientX, clientY, zoom);
  }
  const viewBox = svg?.viewBox.baseVal;
  const viewX = viewBox?.x ?? 0;
  const viewY = viewBox?.y ?? 0;
  const scaleX = (viewBox?.width || Number(svg?.getAttribute("width")) || rect.width / zoom) / rect.width;
  const scaleY = (viewBox?.height || Number(svg?.getAttribute("height")) || rect.height / zoom) / rect.height;
  const left = rect.left;
  const top = rect.top;
  return (clientX, clientY) => ({
    x: viewX + (clientX - left) * scaleX,
    y: viewY + (clientY - top) * scaleY,
  });
}

function pointFromClient(svg: SVGSVGElement | null, clientX: number, clientY: number, zoom: number): Point {
  const rect = svg?.getBoundingClientRect();
  if (!rect) return { x: clientX, y: clientY };
  const viewBox = svg?.viewBox.baseVal;
  const width = viewBox?.width || Number(svg?.getAttribute("width")) || rect.width / zoom;
  const height = viewBox?.height || Number(svg?.getAttribute("height")) || rect.height / zoom;
  return {
    x: (viewBox?.x ?? 0) + ((clientX - rect.left) / rect.width) * width,
    y: (viewBox?.y ?? 0) + ((clientY - rect.top) / rect.height) * height,
  };
}

/** The item whose port, handle, or badge this is. */
function handleOwner(handle: Element, doc: DiagramDocument): SelectionItem | null {
  const edge = handle.getAttribute("data-edge-id");
  if (edge) return { kind: "edge", id: edge };
  const resized = handle.closest("[data-drag-overlay-id]");
  if (resized) {
    return {
      kind: resized.getAttribute("data-drag-overlay-kind") as SelectionItem["kind"],
      id: resized.getAttribute("data-drag-overlay-id")!,
    };
  }
  const node = handle.getAttribute("data-node-id");
  if (!node) return null;
  return { kind: doc.groups.some((group) => group.id === node) ? "group" : "resource", id: node };
}
