import type { DiagramDocument, GroupKind, ID, LayoutResult, Point, Rect } from "@dumb-diagrams/runtime/core";
import { createEmptyDocument } from "@dumb-diagrams/runtime/core";
import { GROUP_STYLES } from "@dumb-diagrams/runtime/grammar-aws";
import { layoutDocument } from "@dumb-diagrams/runtime/layout";
import { resolveAnnotationBounds } from "@dumb-diagrams/runtime/render";

import { GRID_SIZE } from "../grid";

/** Clear space kept around an item that is placed automatically. */
const GAP = 16;
/** How far, in grid cells, a free spot is looked for before giving up on staying nearby. */
const REACH = 60;

export type Piece = {
  rect: Rect;
  /** The boundary the item belongs to. It stays inside where it can, and the boundary grows where it cannot. */
  parent?: ID;
  /** Boundaries it may cover because it already sits on them without belonging to them. */
  over?: ReadonlySet<ID>;
};

/** Grid offsets from nearest to farthest. Between equally near ones, right wins over below, then the rest. */
const OFFSETS: ReadonlyArray<Point> = (() => {
  const steps: Point[] = [];
  for (let x = -REACH; x <= REACH; x += 1) {
    for (let y = -REACH; y <= REACH; y += 1) steps.push({ x: x * GRID_SIZE, y: y * GRID_SIZE });
  }
  const rank = ({ x, y }: Point) => (y === 0 && x >= 0 ? 0 : x === 0 && y > 0 ? 1 : x >= 0 && y >= 0 ? 2 : 3);
  return steps.sort((a, b) => Math.abs(a.x) + Math.abs(a.y) - (Math.abs(b.x) + Math.abs(b.y)) || rank(a) - rank(b));
})();

type Pass = { visible?: Rect; growth: "none" | "forward" | "any" };

/**
 * The shortest move that puts every piece on free canvas. The pieces move together. Spots inside their
 * boundaries come first, then spots that need a boundary to grow without running into anything.
 */
export function findFreeOffset(
  doc: DiagramDocument,
  layout: LayoutResult,
  pieces: readonly Piece[],
  visible?: Rect,
): Point {
  if (!pieces.length) return { x: 0, y: 0 };
  const groups = new Map(layout.groups.map((group) => [group.id, group]));
  const parents = parentsById(doc);
  const obstacles: Array<{ id: ID; rect: Rect }> = [
    ...layout.groups.map((group) => ({ id: group.id, rect: group.bounds })),
    ...layout.nodes.map((node) => ({ id: node.id, rect: node.obstacle })),
    ...Object.entries(resolveAnnotationBounds(doc, layout)).map(([id, rect]) => ({ id, rect })),
  ];
  const chains = pieces.map((piece) => ancestry(parents, piece.parent));

  const fits = (offset: Point, pass: Pass): boolean =>
    pieces.every((piece, index) => {
      const rect = { ...piece.rect, x: piece.rect.x + offset.x, y: piece.rect.y + offset.y };
      if (pass.visible && !contains(pass.visible, rect)) return false;
      const chain = chains[index]!;
      if (obstacles.some((other) => !chain.includes(other.id) && !piece.over?.has(other.id) && near(rect, other.rect)))
        return false;
      let inner = rect;
      for (const id of chain) {
        const group = groups.get(id);
        if (!group || contains(group.content, inner)) return true;
        if (pass.growth === "none") return false;
        // Growing rightwards and downwards leaves the boundary's corner and header where they are.
        if (pass.growth === "forward" && (inner.x < group.content.x || inner.y < group.content.y)) return false;
        const grown = grownBoundary(group.kind, group.bounds, [inner]);
        const collides = obstacles.some(
          (other) =>
            other.id !== id &&
            !chain.includes(other.id) &&
            !ancestry(parents, parents.get(other.id)).includes(id) &&
            !overlaps(group.bounds, other.rect) &&
            overlaps(grown, other.rect),
        );
        if (collides) return false;
        inner = grown;
      }
      return true;
    });

  const passes: Pass[] = [
    ...(visible ? [{ visible, growth: "none" } satisfies Pass] : []),
    { growth: "none" },
    { growth: "forward" },
    { growth: "any" },
  ];
  for (const pass of passes) {
    const offset = OFFSETS.find((candidate) => fits(candidate, pass));
    if (offset) return offset;
  }
  // Nothing nearby is free: go to the right of everything.
  const right = Math.max(0, ...obstacles.map((other) => other.rect.x + other.rect.w));
  const left = Math.min(...pieces.map((piece) => piece.rect.x));
  return { x: Math.ceil((right + GAP - left) / GRID_SIZE) * GRID_SIZE, y: 0 };
}

/** The room a resource or boundary takes up when drawn by itself, before it has any contents. */
export function drawnSize(doc: DiagramDocument, id: ID): { w: number; h: number } {
  const alone: DiagramDocument = {
    ...createEmptyDocument("measure"),
    grammar: doc.grammar,
    assets: doc.assets,
    hideResourceLabels: doc.hideResourceLabels,
    resources: doc.resources.filter((item) => item.id === id).map((item) => ({ ...item, parent: undefined })),
    groups: doc.groups
      .filter((item) => item.id === id)
      .map((item) => ({ ...item, parent: undefined, children: [], borderChildren: undefined })),
  };
  const layout = layoutDocument(alone);
  const rect = layout.nodes[0]?.obstacle ?? layout.groups[0]?.bounds;
  return rect ? { w: rect.w, h: rect.h } : { w: 96, h: 96 };
}

/** How large each kind of boundary is, from the outermost in. Free-form kinds have no place in the order. */
const KIND_DEPTH: Partial<Record<GroupKind, number>> = {
  cloud: 0,
  account: 1,
  region: 2,
  vpc: 3,
  az: 4,
  subnet: 5,
  "subnet-public": 5,
  "subnet-private": 5,
  "auto-scaling": 6,
  "ec2-instance": 6,
  "elastic-beanstalk": 6,
  "spot-fleet": 6,
  "step-functions": 6,
};
/** Catalog boundaries drawn with a free-form kind that still have a known place. */
const TYPE_DEPTH: Record<string, number> = { "azure.resource-group": 1.5 };

function depthOf(kind: GroupKind, type: string | undefined): number | undefined {
  return (type ? TYPE_DEPTH[type] : undefined) ?? KIND_DEPTH[kind];
}

/**
 * Where a boundary added by click belongs while another one is selected. A smaller kind goes inside the
 * selection. Anything else goes beside it, climbing out of boundaries too small to hold it.
 */
export function boundaryDestination(
  doc: DiagramDocument,
  selected: ID,
  kind: GroupKind,
  type: string | undefined,
): { parent: ID | undefined; beside?: ID } {
  let anchor = doc.groups.find((group) => group.id === selected);
  if (!anchor) return { parent: undefined };
  const depth = depthOf(kind, type);
  const holds = (outer: { kind: GroupKind; type?: string }) => {
    const outerDepth = depthOf(outer.kind, outer.type);
    return outerDepth === undefined || depth === undefined ? undefined : outerDepth < depth;
  };
  if (holds(anchor) === true) return { parent: anchor.id };
  const visited = new Set<ID>([anchor.id]);
  while (anchor.parent) {
    const parent: DiagramDocument["groups"][number] | undefined = doc.groups.find(
      (group) => group.id === anchor!.parent,
    );
    if (!parent || visited.has(parent.id) || holds(parent) !== false) break;
    visited.add(parent.id);
    anchor = parent;
  }
  return { parent: anchor.parent, beside: anchor.id };
}

/** A boundary widened, on any side a member sticks out of, to hold all of `contents`. */
export function grownBoundary(kind: GroupKind, current: Rect, contents: readonly Rect[]): Rect {
  const style = GROUP_STYLES[kind] ?? GROUP_STYLES.logical;
  const minX = Math.min(...contents.map((rect) => rect.x));
  const minY = Math.min(...contents.map((rect) => rect.y));
  const maxX = Math.max(...contents.map((rect) => rect.x + rect.w));
  const maxY = Math.max(...contents.map((rect) => rect.y + rect.h));
  const x = minX < current.x ? minX - style.padding : current.x;
  const y = minY < current.y ? minY - style.headerHeight - style.padding : current.y;
  const right = maxX > current.x + current.w ? maxX + style.padding : current.x + current.w;
  const bottom = maxY > current.y + current.h ? maxY + style.padding : current.y + current.h;
  return { x, y, w: right - x, h: bottom - y };
}

function parentsById(doc: DiagramDocument): Map<ID, ID | undefined> {
  return new Map([...doc.groups, ...doc.resources].map((item) => [item.id, item.parent]));
}

/** `id` and the boundaries around it, innermost first. */
function ancestry(parents: ReadonlyMap<ID, ID | undefined>, id: ID | undefined): ID[] {
  const chain: ID[] = [];
  for (let current = id; current && !chain.includes(current); current = parents.get(current)) chain.push(current);
  return chain;
}

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function near(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x && a.y < b.y + b.h + GAP && a.y + a.h + GAP > b.y;
}
