import { getDefaultView, getGroup, getResource } from "../core/index.js";
import type { DiagramDocument, GroupGeom, ID, LayoutResult, NodeGeom, Rect } from "../core/index.js";
import { GRAMMAR, GROUP_STYLES } from "../grammar-aws/index.js";

import type { LayoutState } from "./internal.js";
import { computeFlowLayers } from "./flow-layers.js";
import { LAYOUT_METRICS } from "./metrics.js";
import { findDiagramRoots, orderRootsForFlow } from "./roots.js";
import { estimateTextWidth } from "./text-metrics.js";

export function finalizeAbsoluteLayout(
  doc: DiagramDocument,
  state: LayoutState,
  canvasX = LAYOUT_METRICS.canvasPadding,
  canvasY = LAYOUT_METRICS.canvasPadding,
): LayoutResult {
  const nodes: NodeGeom[] = [];
  const groups: GroupGeom[] = [];

  const roots = orderRootsForFlow(doc, findDiagramRoots(doc), state.compoundFlow);
  const view = getDefaultView(doc);
  const flowingRoots = roots.filter((id) => {
    const place = view.places[id];
    return !place?.pin || (place.x === undefined && place.y === undefined);
  });
  const stagedRoots = roots.filter((id) => !flowingRoots.includes(id));
  const allResourceRoots = flowingRoots.length >= 2 && flowingRoots.every((id) => Boolean(getResource(doc, id)));
  const rootLayers = allResourceRoots ? computeFlowLayers(doc, flowingRoots) : undefined;
  const useTieredRoots = Boolean(
    allResourceRoots && (doc.flow === "tb" || (rootLayers && rootLayers.some((layer) => layer.length > 1))),
  );

  if (useTieredRoots) {
    const tiers = rootLayers ?? flowingRoots.map((id) => [id]);
    const rootSize = (rootId: ID): { w: number; h: number } => {
      const group = getGroup(doc, rootId);
      if (group) {
        const b = state.groupGeoms.get(group.id)?.bounds;
        return { w: b?.w ?? 0, h: b?.h ?? 0 };
      }
      const resource = getResource(doc, rootId);
      if (resource) {
        const o = state.nodeGeoms.get(resource.id)?.obstacle;
        return { w: o?.w ?? 0, h: o?.h ?? 0 };
      }
      return { w: 0, h: 0 };
    };
    const placeRoot = (rootId: ID, x: number, y: number) => {
      const group = getGroup(doc, rootId);
      const resource = getResource(doc, rootId);
      if (group) {
        positionGroupTree(doc, state, group.id, x, y, nodes, groups);
      } else if (resource) {
        const node = state.nodeGeoms.get(resource.id);
        if (node) nodes.push(translateNode(node, x, y));
      }
    };

    if (doc.flow === "tb") {
      const tierGap = LAYOUT_METRICS.verticalGap;
      const itemGap = LAYOUT_METRICS.horizontalGap;
      const tierWidths = tiers.map(
        (tier) => tier.reduce((sum, id) => sum + rootSize(id).w, 0) + Math.max(0, tier.length - 1) * itemGap,
      );
      const maxWidth = Math.max(0, ...tierWidths);
      let cursorY = canvasY;
      for (let tierIndex = 0; tierIndex < tiers.length; tierIndex++) {
        const tier = tiers[tierIndex]!;
        const tierW = tierWidths[tierIndex]!;
        const tierH = Math.max(0, ...tier.map((id) => rootSize(id).h));
        let itemX = canvasX + Math.max(0, (maxWidth - tierW) / 2);
        for (const rootId of tier) {
          const size = rootSize(rootId);
          const itemY = cursorY + Math.max(0, (tierH - size.h) / 2);
          placeRoot(rootId, itemX, itemY);
          itemX += size.w + itemGap;
        }
        cursorY += tierH + tierGap;
      }
    } else {
      const tierGap = LAYOUT_METRICS.rootGap;
      const itemGap = LAYOUT_METRICS.verticalGap;
      const tierHeights = tiers.map(
        (tier) => tier.reduce((sum, id) => sum + rootSize(id).h, 0) + Math.max(0, tier.length - 1) * itemGap,
      );
      const maxHeight = Math.max(0, ...tierHeights);
      let cursorX = canvasX;
      for (let tierIndex = 0; tierIndex < tiers.length; tierIndex++) {
        const tier = tiers[tierIndex]!;
        const tierH = tierHeights[tierIndex]!;
        const tierW = Math.max(0, ...tier.map((id) => rootSize(id).w));
        let itemY = canvasY + Math.max(0, (maxHeight - tierH) / 2);
        for (const rootId of tier) {
          const size = rootSize(rootId);
          const itemX = cursorX + Math.max(0, (tierW - size.w) / 2);
          placeRoot(rootId, itemX, itemY);
          itemY += size.h + itemGap;
        }
        cursorX += tierW + tierGap;
      }
    }
  } else {
    const rootHeight = Math.max(
      0,
      ...flowingRoots.map((rootId) => {
        const group = getGroup(doc, rootId);
        if (group) return state.groupGeoms.get(group.id)?.bounds.h ?? 0;
        const resource = getResource(doc, rootId);
        return resource ? (state.nodeGeoms.get(resource.id)?.obstacle.h ?? 0) : 0;
      }),
    );
    let cursorX = canvasX;
    let previousNodes = 0;
    let previousRoot: ID | undefined;

    for (const rootId of flowingRoots) {
      const group = getGroup(doc, rootId);
      const resource = getResource(doc, rootId);
      const height = group
        ? (state.groupGeoms.get(group.id)?.bounds.h ?? 0)
        : resource
          ? (state.nodeGeoms.get(resource.id)?.obstacle.h ?? 0)
          : 0;
      const rootY = canvasY + Math.max(0, (rootHeight - height) / 2);
      const firstNode = nodes.length;
      const firstGroup = groups.length;
      if (group) {
        const w = positionGroupTree(doc, state, group.id, cursorX, rootY, nodes, groups);
        cursorX += w + LAYOUT_METRICS.rootGap;
      } else if (resource) {
        const node = state.nodeGeoms.get(resource.id);
        if (node) {
          const abs = translateNode(node, cursorX, rootY);
          nodes.push(abs);
          cursorX += abs.obstacle.w + LAYOUT_METRICS.rootGap;
        }
      }
      const extra =
        doc.flow === "lr"
          ? labelRunShortfall(
              doc,
              nodes.slice(previousNodes, firstNode),
              nodes.slice(firstNode),
              groups.find((item) => item.id === previousRoot)?.bounds,
              groups.find((item) => item.id === rootId)?.bounds,
            )
          : 0;
      if (extra > 0) {
        for (let index = firstNode; index < nodes.length; index++)
          nodes[index] = translateNode(nodes[index]!, extra, 0);
        for (let index = firstGroup; index < groups.length; index++)
          groups[index] = translateGroup(groups[index]!, extra);
        cursorX += extra;
      }
      previousNodes = firstNode;
      previousRoot = rootId;
    }
  }

  // Authored root objects already have explicit absolute coordinates. Measure
  // and emit them so pinned overrides can place them, but do not let them take
  // a slot in the automatic root row or displace existing diagram geometry.
  for (const rootId of stagedRoots) {
    const group = getGroup(doc, rootId);
    const resource = getResource(doc, rootId);
    if (group) {
      positionGroupTree(doc, state, group.id, canvasX, canvasY, nodes, groups);
    } else if (resource) {
      const node = state.nodeGeoms.get(resource.id);
      if (node) nodes.push(translateNode(node, canvasX, canvasY));
    }
  }

  alignUnpinnedFlowRoots(doc, roots, nodes, groups, canvasX, canvasY);

  const allRects = [...nodes.map((n) => n.obstacle), ...groups.map((g) => g.bounds)];
  const bounds = union(allRects);

  return {
    nodes,
    groups,
    edges: [],
    width: Math.max(Math.ceil(bounds.x + bounds.w + LAYOUT_METRICS.canvasPadding), LAYOUT_METRICS.minCanvasWidth),
    height: Math.max(Math.ceil(bounds.y + bounds.h + LAYOUT_METRICS.canvasPadding), LAYOUT_METRICS.minCanvasHeight),
    symmetries: [],
  };
}

/**
 * Align an external resource with its main connected flow. Root cards
 * are ordinarily centered against the full height of the provider boundary;
 * that can leave a simple ingress connector bending to reach the first icon.
 */
function alignUnpinnedFlowRoots(
  doc: DiagramDocument,
  roots: ID[],
  nodes: NodeGeom[],
  groups: GroupGeom[],
  canvasX: number,
  canvasY: number,
): void {
  const horizontal = doc.flow === "lr";
  const rootSet = new Set(roots);
  const view = getDefaultView(doc);
  for (const rootId of roots) {
    const resource = getResource(doc, rootId);
    if (!resource || view.places[rootId]?.pin) continue;

    const incident = doc.edges.filter((edge) => edge.source === rootId || edge.target === rootId);
    const edge =
      incident.length === 1
        ? incident[0]
        : incident.find((candidate) => {
            if (candidate.style === "dashed" || candidate.kind === "fail" || candidate.kind === "peer") return false;
            const neighborId = candidate.source === rootId ? candidate.target : candidate.source;
            return doc.edges.some(
              (continuation) =>
                continuation.source === neighborId &&
                continuation.target !== rootId &&
                continuation.style !== "dashed" &&
                continuation.kind !== "fail",
            );
          });
    if (!edge) continue;
    const neighborId = edge.source === rootId ? edge.target : edge.source;
    const neighbor = nodes.find((node) => node.id === neighborId);
    const root = nodes.find((node) => node.id === rootId);
    if (!root || !neighbor || rootSet.has(neighborId)) continue;

    const targetCenter = horizontal ? neighbor.icon.y + neighbor.icon.h / 2 : neighbor.icon.x + neighbor.icon.w / 2;
    const rootCenter = horizontal ? root.icon.y + root.icon.h / 2 : root.icon.x + root.icon.w / 2;
    const delta = targetCenter - rootCenter;
    if (Math.abs(delta) < 0.5) continue;

    const candidate = translateNode(root, horizontal ? 0 : delta, horizontal ? delta : 0);
    const crossStart = horizontal ? candidate.obstacle.y : candidate.obstacle.x;
    const canvasStart = horizontal ? canvasY : canvasX;
    if (crossStart < canvasStart) continue;

    const overlapsNode = nodes.some((other) => other.id !== rootId && rectsOverlap(candidate.obstacle, other.obstacle));
    const overlapsGroup = groups.some((group) => rectsOverlap(candidate.obstacle, group.bounds));
    if (overlapsNode || overlapsGroup) continue;
    Object.assign(root, candidate);
  }
}

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function positionGroupTree(
  doc: DiagramDocument,
  state: LayoutState,
  groupId: ID,
  x: number,
  y: number,
  nodes: NodeGeom[],
  groups: GroupGeom[],
): number {
  const group = getGroup(doc, groupId)!;
  const local = state.groupGeoms.get(groupId);
  const style = GROUP_STYLES[group.kind] ?? GROUP_STYLES.logical;
  const w = local?.bounds.w ?? 200;
  const h = local?.bounds.h ?? 120;
  const labelPosition = group.labelPosition ?? "top-left";

  const bounds = { x, y, w, h };
  const header = { x, y, w, h: style.headerHeight };
  const content = {
    x: x + style.padding,
    y: y + style.headerHeight + style.padding / 2,
    w: w - style.padding * 2,
    h: h - style.headerHeight - style.padding * 1.5,
  };
  const textW = estimateTextWidth(group.label, style.fontSize, 0.62);
  const labelW = Math.min(w, Math.max(80, style.iconSize + 12 + textW + 12));
  const labelRect = {
    x: labelPosition.endsWith("right") ? x + w - labelW : x,
    y: header.y,
    w: labelW,
    h: style.headerHeight + 10,
  };

  groups.push({
    id: groupId,
    kind: group.kind,
    bounds,
    header,
    labelRect,
    content,
    label: group.label,
    labelPosition,
  });

  if (group.kind === "region" || group.kind === "vpc" || group.kind === "az" || group.kind === "logical") {
    positionMixedChildren(doc, state, group, content, nodes, groups);
    return w;
  }
  if (group.kind === "subnet" || group.kind === "subnet-public" || group.kind === "subnet-private") {
    positionSubnetChildren(doc, state, group, content, nodes, groups);
    return w;
  }
  for (const childId of group.children) {
    const childGroup = getGroup(doc, childId);
    const childRes = getResource(doc, childId);
    if (childGroup) {
      const childGeom = state.groupGeoms.get(childGroup.id);
      positionGroupTree(
        doc,
        state,
        childGroup.id,
        content.x + (childGeom?.bounds.x ?? 0),
        content.y + (childGeom?.bounds.y ?? 0),
        nodes,
        groups,
      );
    } else if (childRes) {
      const node = state.nodeGeoms.get(childRes.id);
      if (node) {
        nodes.push(moveNodeTo(node, content.x + node.obstacle.x, content.y + node.obstacle.y));
      }
    }
  }

  return w;
}

function positionSubnetChildren(
  doc: DiagramDocument,
  state: LayoutState,
  group: ReturnType<typeof getGroup> & object,
  content: { x: number; y: number; w?: number },
  nodes: NodeGeom[],
  _groups: GroupGeom[],
): number {
  let maxW = 0;
  for (const childId of group.children) {
    const r = getResource(doc, childId);
    if (!r) continue;
    const node = state.nodeGeoms.get(r.id);
    if (!node) continue;
    nodes.push(moveNodeTo(node, content.x + node.obstacle.x, content.y + node.obstacle.y));
    maxW = Math.max(maxW, node.obstacle.x + node.obstacle.w);
  }
  return maxW;
}

function positionMixedChildren(
  doc: DiagramDocument,
  state: LayoutState,
  group: ReturnType<typeof getGroup> & object,
  content: { x: number; y: number },
  nodes: NodeGeom[],
  groups: GroupGeom[],
): number {
  let maxW = 0;
  for (const childId of group.children) {
    const childGroup = getGroup(doc, childId);
    const childResource = getResource(doc, childId);
    if (childGroup) {
      const local = state.groupGeoms.get(childGroup.id);
      positionGroupTree(
        doc,
        state,
        childGroup.id,
        content.x + (local?.bounds.x ?? 0),
        content.y + (local?.bounds.y ?? 0),
        nodes,
        groups,
      );
      maxW = Math.max(maxW, (local?.bounds.x ?? 0) + (local?.bounds.w ?? 0));
    } else if (childResource) {
      const node = state.nodeGeoms.get(childResource.id);
      if (!node) continue;
      nodes.push(moveNodeTo(node, content.x + node.obstacle.x, content.y + node.obstacle.y));
      maxW = Math.max(maxW, node.obstacle.x + node.obstacle.w);
    }
  }
  return maxW;
}

function moveNodeTo(node: NodeGeom, absX: number, absY: number): NodeGeom {
  return translateNode(node, absX - node.obstacle.x, absY - node.obstacle.y);
}

function translateNode(node: NodeGeom, dx: number, dy: number): NodeGeom {
  return {
    ...node,
    icon: { ...node.icon, x: node.icon.x + dx, y: node.icon.y + dy },
    label: { ...node.label, x: node.label.x + dx, y: node.label.y + dy },
    obstacle: {
      ...node.obstacle,
      x: node.obstacle.x + dx,
      y: node.obstacle.y + dy,
    },
  };
}

function translateGroup(group: GroupGeom, dx: number): GroupGeom {
  const shift = <T extends { x: number }>(rect: T): T => ({ ...rect, x: rect.x + dx });
  return {
    ...group,
    bounds: shift(group.bounds),
    header: shift(group.header),
    content: shift(group.content),
    ...(group.labelRect ? { labelRect: shift(group.labelRect) } : {}),
  };
}

/**
 * Root cards sit one fixed gap apart, which can leave a labelled connector
 * from an outside actor into the first boundary shorter than its own copy.
 * The run is measured to the boundary frames so the copy sits clear of them.
 */
function labelRunShortfall(
  doc: DiagramDocument,
  left: NodeGeom[],
  right: NodeGeom[],
  leftFrame?: Rect,
  rightFrame?: Rect,
): number {
  let extra = 0;
  for (const edge of doc.edges) {
    if (!edge.label && edge.step === undefined) continue;
    const from = left.find((node) => node.id === edge.source || node.id === edge.target);
    const to = right.find((node) => node.id === edge.source || node.id === edge.target);
    if (!from || !to || from.id === to.id) continue;
    const labelWidth = edge.label ? Math.max(16, estimateTextWidth(edge.label, 11)) : 0;
    const badgeWidth = edge.step === undefined ? 0 : GRAMMAR.badgeRadius * 2 + 16;
    const start = leftFrame ? leftFrame.x + leftFrame.w : from.icon.x + from.icon.w;
    const end = rightFrame ? rightFrame.x : to.icon.x;
    // Icon and frame clearances plus one placement step.
    extra = Math.max(extra, labelWidth + badgeWidth + 32 - (end - start));
  }
  return Math.ceil(extra / GRAMMAR.grid) * GRAMMAR.grid;
}

function union(rects: Array<{ x: number; y: number; w: number; h: number }>) {
  if (!rects.length) return { x: 0, y: 0, w: 0, h: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}
