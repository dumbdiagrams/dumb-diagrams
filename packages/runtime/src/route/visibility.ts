import type { Point, Rect } from "../core/index.js";
import { ROUTE_PATH_COSTS } from "./mechanics.js";

const MAX_VISIBILITY_VERTICES = 40_000;

interface ObstacleLattice {
  obsXs: number[];
  obsYs: number[];
}

const obstacleLatticeCache = new WeakMap<Rect[], ObstacleLattice>();

function getObstacleLattice(obstacles: Rect[]): ObstacleLattice {
  let cached = obstacleLatticeCache.get(obstacles);
  if (cached) return cached;
  const xSet = new Set<number>();
  const ySet = new Set<number>();
  for (let i = 0; i < obstacles.length; i++) {
    const box = obstacles[i]!;
    xSet.add(box.x - 2);
    xSet.add(box.x - 12);
    xSet.add(box.x + box.w + 2);
    xSet.add(box.x + box.w + 12);
    ySet.add(box.y - 2);
    ySet.add(box.y - 12);
    ySet.add(box.y + box.h + 2);
    ySet.add(box.y + box.h + 12);
  }
  cached = {
    obsXs: [...xSet].sort((a, b) => a - b),
    obsYs: [...ySet].sort((a, b) => a - b),
  };
  obstacleLatticeCache.set(obstacles, cached);
  return cached;
}

function mergeSortedCoordinates(base: number[], a: number, b: number, minBound: number, maxBound: number): number[] {
  const out: number[] = [];
  const extras = a === b ? [a] : a < b ? [a, b] : [b, a];
  let ei = 0;
  for (let i = 0; i < base.length; i++) {
    const v = base[i]!;
    if (v < minBound || v > maxBound) continue;
    while (ei < extras.length && extras[ei]! < v) {
      const ev = extras[ei++]!;
      if (ev >= minBound && ev <= maxBound && out[out.length - 1] !== ev) out.push(ev);
    }
    if (ei < extras.length && extras[ei] === v) ei++;
    out.push(v);
  }
  while (ei < extras.length) {
    const ev = extras[ei++]!;
    if (ev >= minBound && ev <= maxBound && out[out.length - 1] !== ev) out.push(ev);
  }
  return out;
}

let visStateCapacity = 0;
let visCosts = new Float64Array(0);
let visParent = new Int32Array(0);
let visClosed = new Uint32Array(0);
let visStateGen = new Uint32Array(0);
let visEdgeCapacity = 0;
let visSegmentCache = new Float64Array(0);
let visEdgeGen = new Uint32Array(0);
let visCurrentGen = 0;
let visQueue: VisibilityQueue | undefined;
const scratchA: Point = { x: 0, y: 0 };
const scratchB: Point = { x: 0, y: 0 };

function ensureVisibilityBuffers(stateCount: number, edgeCount: number): { queue: VisibilityQueue; gen: number } {
  if (stateCount > visStateCapacity) {
    visStateCapacity = stateCount;
    visCosts = new Float64Array(stateCount);
    visParent = new Int32Array(stateCount);
    visClosed = new Uint32Array(stateCount);
    visStateGen = new Uint32Array(stateCount);
  }
  if (edgeCount > visEdgeCapacity) {
    visEdgeCapacity = edgeCount;
    visSegmentCache = new Float64Array(edgeCount);
    visEdgeGen = new Uint32Array(edgeCount);
  }
  visCurrentGen++;
  if (visCurrentGen === 0xffffffff) {
    visStateGen.fill(0);
    visClosed.fill(0);
    visEdgeGen.fill(0);
    visCurrentGen = 1;
  }
  if (!visQueue) visQueue = new VisibilityQueue();
  else visQueue.clear();
  return { queue: visQueue, gen: visCurrentGen };
}

function segmentClearOfObstacles(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  horizontal: boolean,
  obstacles: Rect[],
): boolean {
  const minX = Math.min(ax, bx);
  const maxX = Math.max(ax, bx);
  const minY = Math.min(ay, by);
  const maxY = Math.max(ay, by);
  for (let i = 0; i < obstacles.length; i++) {
    const box = obstacles[i]!;
    if (horizontal) {
      if (ay >= box.y && ay <= box.y + box.h && maxX >= box.x && minX <= box.x + box.w) return false;
    } else {
      if (ax >= box.x && ax <= box.x + box.w && maxY >= box.y && minY <= box.y + box.h) return false;
    }
  }
  return true;
}

/** Exact-coordinate escape routing for narrow corridors a snapped grid misses. */
export function routeVisibility(
  start: Point,
  goal: Point,
  obstacles: Rect[],
  segmentCost: (a: Point, b: Point) => number = () => 0,
  consume: () => boolean = () => true,
  bounds?: Rect,
): Point[] | null {
  const lattice = getObstacleLattice(obstacles);
  const xs = mergeSortedCoordinates(
    lattice.obsXs,
    start.x,
    goal.x,
    bounds ? bounds.x : -Infinity,
    bounds ? bounds.x + bounds.w : Infinity,
  );
  const ys = mergeSortedCoordinates(
    lattice.obsYs,
    start.y,
    goal.y,
    bounds ? bounds.y : -Infinity,
    bounds ? bounds.y + bounds.h : Infinity,
  );
  const width = xs.length;
  const height = ys.length;
  const vertices = width * height;
  const startCol = xs.indexOf(start.x);
  const goalCol = xs.indexOf(goal.x);
  const startRow = ys.indexOf(start.y);
  const goalRow = ys.indexOf(goal.y);
  if (startCol < 0 || goalCol < 0 || startRow < 0 || goalRow < 0) return null;
  if (vertices > MAX_VISIBILITY_VERTICES) return null;
  for (let i = 0; i < width; i++) if (!Number.isFinite(xs[i])) return null;
  for (let i = 0; i < height; i++) if (!Number.isFinite(ys[i])) return null;
  const startIndex = startRow * width + startCol;
  const goalIndex = goalRow * width + goalCol;
  if (
    !segmentClearOfObstacles(start.x, start.y, start.x, start.y, false, obstacles) ||
    !segmentClearOfObstacles(goal.x, goal.y, goal.x, goal.y, false, obstacles)
  )
    return null;
  const horizontalEdges = Math.max(0, width - 1) * height;
  const totalEdges = horizontalEdges + Math.max(0, height - 1) * width;
  const { queue, gen } = ensureVisibilityBuffers(vertices * 3, totalEdges);
  const costs = visCosts;
  const parent = visParent;
  const closed = visClosed;
  const stateGen = visStateGen;
  const segmentCache = visSegmentCache;
  const edgeGen = visEdgeGen;
  const initial = startIndex * 3;
  stateGen[initial] = gen;
  costs[initial] = 0;
  parent[initial] = -1;
  queue.push(initial, Math.abs(start.x - goal.x) + Math.abs(start.y - goal.y));
  const goalX = goal.x;
  const goalY = goal.y;
  while (queue.length) {
    if (!consume()) return null;
    const state = queue.pop()!;
    if (closed[state] === gen) continue;
    closed[state] = gen;
    const vertex = (state / 3) | 0;
    if (vertex === goalIndex) {
      const path: Point[] = [];
      for (let next = state; next >= 0; next = parent[next]!) {
        const v = (next / 3) | 0;
        const c = v % width;
        path.push({ x: xs[c]!, y: ys[(v - c) / width]! });
      }
      return simplifyVisibilityPath(path.reverse());
    }
    const column = vertex % width;
    const row = (vertex - column) / width;
    const stateDir = state - vertex * 3;
    const stateCost = costs[state]!;
    const ax = xs[column]!;
    const ay = ys[row]!;
    // Keep the original left, right, up, down visitation order for tie stability.
    for (let neighbor = 0; neighbor < 4; neighbor++) {
      if (
        (neighbor === 0 && column === 0) ||
        (neighbor === 1 && column + 1 === width) ||
        (neighbor === 2 && row === 0) ||
        (neighbor === 3 && row + 1 === height)
      )
        continue;
      const horizontal = neighbor < 2;
      const other =
        neighbor === 0 ? vertex - 1 : neighbor === 1 ? vertex + 1 : neighbor === 2 ? vertex - width : vertex + width;
      const direction = horizontal ? 1 : 2;
      const nextState = other * 3 + direction;
      if (closed[nextState] === gen) continue;
      const otherCol = neighbor === 0 ? column - 1 : neighbor === 1 ? column + 1 : column;
      const otherRow = neighbor === 2 ? row - 1 : neighbor === 3 ? row + 1 : row;
      const edgeIndex = horizontal
        ? row * (width - 1) + Math.min(column, otherCol)
        : horizontalEdges + Math.min(row, otherRow) * width + column;
      let travel: number;
      const bx = xs[otherCol]!;
      const by = ys[otherRow]!;
      if (edgeGen[edgeIndex] === gen) {
        travel = segmentCache[edgeIndex]!;
      } else {
        const isClear = segmentClearOfObstacles(ax, ay, bx, by, horizontal, obstacles);
        if (isClear) {
          scratchA.x = ax;
          scratchA.y = ay;
          scratchB.x = bx;
          scratchB.y = by;
          travel = Math.abs(ax - bx) + Math.abs(ay - by) + segmentCost(scratchA, scratchB);
        } else {
          travel = Infinity;
        }
        edgeGen[edgeIndex] = gen;
        segmentCache[edgeIndex] = travel;
      }
      const turn = stateDir !== 0 && stateDir !== direction ? ROUTE_PATH_COSTS.astarTurn : 0;
      const cost = stateCost + travel + turn;
      if (stateGen[nextState] === gen && cost >= costs[nextState]!) continue;
      stateGen[nextState] = gen;
      costs[nextState] = cost;
      parent[nextState] = state;
      queue.push(nextState, cost + Math.abs(bx - goalX) + Math.abs(by - goalY));
    }
  }
  return null;
}

function simplifyVisibilityPath(path: Point[]): Point[] {
  const result: Point[] = [];
  for (const point of path) {
    const a = result.at(-2);
    const b = result.at(-1);
    if (a && b && ((a.x === b.x && b.x === point.x) || (a.y === b.y && b.y === point.y))) result.pop();
    result.push(point);
  }
  return result;
}

class VisibilityQueue {
  private readonly states: number[] = [];
  private readonly costs: number[] = [];
  get length(): number {
    return this.states.length;
  }
  clear(): void {
    this.states.length = 0;
    this.costs.length = 0;
  }
  push(state: number, cost: number): void {
    let index = this.states.push(state) - 1;
    this.costs.push(cost);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.costs[parent]! <= cost) break;
      this.states[index] = this.states[parent]!;
      this.costs[index] = this.costs[parent]!;
      index = parent;
    }
    this.states[index] = state;
    this.costs[index] = cost;
  }
  pop(): number | undefined {
    const len = this.states.length;
    if (len === 0) return undefined;
    const firstState = this.states[0]!;
    const lastState = this.states.pop()!;
    const lastCost = this.costs.pop()!;
    const remaining = len - 1;
    if (remaining > 0) {
      let index = 0;
      while (index * 2 + 1 < remaining) {
        let child = index * 2 + 1;
        if (child + 1 < remaining && this.costs[child + 1]! < this.costs[child]!) child++;
        if (this.costs[child]! >= lastCost) break;
        this.states[index] = this.states[child]!;
        this.costs[index] = this.costs[child]!;
        index = child;
      }
      this.states[index] = lastState;
      this.costs[index] = lastCost;
    }
    return firstState;
  }
}
