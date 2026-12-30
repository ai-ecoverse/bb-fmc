// Diagrams whose author placed the nodes (`at` on each): what is left to do is to run the lines.
// Each line takes the cheapest orthogonal way around the nodes: short, with few corners, crossing
// few others, and beside them rather than on them.
import { halfShape, readGraph, simplify, svg, type Cluster, type Drawn, type Graph, type GraphEdge, type GraphNode, type Point, type Route } from "./fmc.js";

/** Between a line and the next, and between a line and a node it passes. */
const GAP = 9;
const CLEAR = 7;
/** How far a line runs straight out of a node, so that its arrowhead and corner have room. */
const LEAD = 29;
const BEND = 45;
const CROSS = 55;
const ON_TOP = 12;
const OVER_TEXT = 6;

type Box = { x0: number; y0: number; x1: number; y1: number };
type Side = { dx: number; dy: number };
type Port = { x: number; y: number; side: Side; out: Point; extra: number };

/** `at="x,y"` or `at="x,y,width,height"`, in px, x and y the middle. */
function placeOf(at: string | undefined): number[] | null {
  if (at === undefined || at.trim() === "") return null;
  const parts = at.trim().split(/\s*[,\s]\s*/).map(Number);
  if ((parts.length !== 2 && parts.length !== 4) || !parts.every((part) => Number.isFinite(part) && Math.abs(part) <= 20_000) || parts.slice(2).some((part) => part < 4)) {
    throw new Error(`at="${at}" is no place. Write at="x,y" or at="x,y,width,height" in px, x and y being the middle.`);
  }
  return parts;
}

export const isPlaced = (graph: Graph) => graph.nodes.some((node) => node.attrs["at"] !== undefined && node.attrs["at"].trim() !== "");

const SOLID = ["agent", "storage", "set", "entity", "structure"];
const boxOf = (x: number, y: number, w: number, h: number): Box => ({ x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 });

/** The nodes and frames where the author wants them, frames without a place around what is in them. */
function place(graph: Graph): void {
  const missing = graph.nodes.filter((node) => node.kind !== "invis" && placeOf(node.attrs["at"]) === null);
  if (missing.length > 0) throw new Error(`When one node has "at", all need it. Missing on ${missing.slice(0, 8).map((node) => node.name).join(", ")}${missing.length > 8 ? " and more" : ""}.`);
  graph.nodes = graph.nodes.filter((node) => placeOf(node.attrs["at"]) !== null);
  const boxes = new Map<Cluster, Box>();
  const around = (cluster: Cluster): Box => {
    const known = boxes.get(cluster);
    if (known) return known;
    const at = placeOf(cluster.attrs["at"]);
    const inside = [
      ...cluster.members.filter((node) => graph.nodes.includes(node)).map((node) => { const [x, y, w = node.w, h = node.h] = placeOf(node.attrs["at"])!; return boxOf(x!, y!, w, h); }),
      ...graph.clusters.filter((other) => other.up === cluster.name).map(around),
    ];
    const pad = 12;
    const below = cluster.attrs["labelloc"] === "b";
    const label = cluster.label ? 14 : 0;
    const box = at?.length === 4 ? boxOf(at[0]!, at[1]!, at[2]!, at[3]!) : {
      x0: Math.min(...inside.map((b) => b.x0)) - pad,
      y0: Math.min(...inside.map((b) => b.y0)) - pad - (below ? 0 : label),
      x1: Math.max(...inside.map((b) => b.x1)) + pad,
      y1: Math.max(...inside.map((b) => b.y1)) + pad + (below ? label : 0),
    };
    if (at?.length === 2) throw new Error(`The frame "${cluster.name}" needs its size too: at="x,y,width,height".`);
    if (!Number.isFinite(box.x0)) throw new Error(`The frame "${cluster.name}" is empty. Give it at="x,y,width,height".`);
    boxes.set(cluster, box);
    return box;
  };
  graph.clusters.forEach(around);
  const all = [...boxes.values(), ...graph.nodes.map((node) => { const [x, y, w = node.w, h = node.h] = placeOf(node.attrs["at"])!; return boxOf(x!, y!, w, h); })];
  const [left, top] = [Math.min(...all.map((b) => b.x0)), Math.min(...all.map((b) => b.y0))];
  graph.lr = false;
  graph.toXY = (u, v) => [u, v];
  graph.width = Math.max(...all.map((b) => b.x1)) - left;
  graph.height = Math.max(...all.map((b) => b.y1)) - top;
  for (const node of graph.nodes) {
    const [x, y, w = node.w, h = node.h] = placeOf(node.attrs["at"])!;
    const [cx, cy] = [x! - left, y! - top];
    Object.assign(node, { lr: false, x: cx, y: cy, w, h, u: cx, v: cy, u0: cx - w / 2, u1: cx + w / 2, v0: cy - h / 2, v1: cy + h / 2 });
  }
  for (const [cluster, b] of boxes) {
    const at = { x0: b.x0 - left, y0: b.y0 - top, x1: b.x1 - left, y1: b.y1 - top };
    Object.assign(cluster, at, { u0: at.x0, u1: at.x1, v0: at.y0, v1: at.y1, lp: [(at.x0 + at.x1) / 2, cluster.attrs["labelloc"] === "b" ? at.y1 - 12 : at.y0 + 12] });
  }
}

const SIDES: Side[] = [{ dx: 0, dy: -1 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 1, dy: 0 }];
const contains = (outer: Box, inner: Box) => inner.x0 >= outer.x0 - 0.5 && inner.x1 <= outer.x1 + 0.5 && inner.y0 >= outer.y0 - 0.5 && inner.y1 <= outer.y1 + 0.5;
const nodeBox = (node: GraphNode): Box => {
  const half = halfShape(node);
  return half ? boxOf(node.x, node.y, half[0] * 2, half[1] * 2) : boxOf(node.x, node.y, node.w, node.h);
};

type End = { box: Box; key: string; small: boolean };
type Job = { edge: GraphEdge; pair: GraphEdge | null; a: End; b: End };

class Heap {
  private readonly items: number[] = [];
  private readonly costs: number[] = [];
  get size() { return this.items.length; }
  push(item: number, cost: number) {
    const { items, costs } = this;
    let i = items.length;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (costs[up]! <= cost) break;
      items[i] = items[up]!; costs[i] = costs[up]!; i = up;
    }
    items[i] = item; costs[i] = cost;
  }
  pop(): number {
    const { items, costs } = this;
    const top = items[0]!;
    const item = items.pop()!, cost = costs.pop()!;
    const n = items.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let kid = 2 * i + 1;
        if (kid >= n) break;
        if (kid + 1 < n && costs[kid + 1]! < costs[kid]!) kid += 1;
        if (costs[kid]! >= cost) break;
        items[i] = items[kid]!; costs[i] = costs[kid]!; i = kid;
      }
      items[i] = item; costs[i] = cost;
    }
    return top;
  }
}

/** The lines, the shortest first, since they have the fewest ways to go. */
function route(graph: Graph): Route[] {
  const solids: { box: Box; owner: GraphNode | Cluster }[] = [
    ...graph.nodes.filter((node) => node.kind !== "invis" && node.kind !== "wall").map((node) => ({ box: nodeBox(node), owner: node })),
    ...graph.clusters.filter((cluster) => SOLID.includes(cluster.kind)).map((cluster) => ({ box: cluster as Box, owner: cluster })),
  ];
  const texts: Box[] = [
    ...graph.nodes.filter((node) => node.kind === "channel" && (node.attrs["request"] || node.attrs["label"])).map((node) => ({ x0: node.x + 8, x1: node.x + 30, y0: node.y - 7, y1: node.y + 7 })),
    ...graph.clusters.filter((cluster) => cluster.label && cluster.lp).map((cluster) => {
      const just = (cluster.attrs["labeljust"] ?? graph.labeljust ?? "c").toLowerCase();
      const half = Math.min((cluster.x1 - cluster.x0) / 2, 4 + cluster.label.length * 3.4);
      const x = just === "l" ? cluster.x0 + 8 + half : just === "r" ? cluster.x1 - 8 - half : cluster.lp![0];
      return boxOf(x, cluster.lp![1], 2 * half, 16);
    }),
  ];
  const endOf = (node: GraphNode, frame: string | null): End => {
    const cluster = frame === null ? undefined : graph.clusters.find((other) => other.name === frame);
    return cluster ? { box: cluster, key: cluster.name, small: false } : { box: nodeBox(node), key: `n:${node.name}`, small: ["channel", "place", "relation"].includes(node.kind) };
  };
  const jobs: Job[] = graph.edges
    .filter((edge) => !(edge as { second?: boolean }).second)
    .map((edge) => ({
      edge,
      pair: graph.edges.find((other) => (other as { second?: boolean }).second && other.attrs === edge.attrs) ?? null,
      a: endOf(edge.tail, edge.ltail),
      b: endOf(edge.head, edge.lhead),
    }));
  const far = ({ a, b }: Job) => Math.max(0, a.box.x0 - b.box.x1, b.box.x0 - a.box.x1) + Math.max(0, a.box.y0 - b.box.y1, b.box.y0 - a.box.y1);
  jobs.sort((p, q) => far(p) - far(q));

  const drawn: [Point, Point][] = [];
  const used = new Map<string, number[]>();
  const sideKey = (end: End, side: Side) => `${end.key}/${side.dx},${side.dy}`;
  const taken = (end: End, side: Side, at: number, room: number) => (used.get(sideKey(end, side)) ?? []).some((other) => Math.abs(other - at) < room - 0.1);

  const blocksFor = ({ a, b }: Job) => solids.filter(({ box }) => {
    // A line may leave the frames its ends are in; what is in a frame it ends at stays closed by the frame.
    const [holdsA, holdsB] = [contains(box, a.box) && box !== a.box, contains(box, b.box) && box !== b.box];
    if (holdsA || holdsB) return false;
    if (box === a.box) return !contains(a.box, b.box);
    if (box === b.box) return !contains(b.box, a.box);
    return true;
  }).map(({ box }) => box);

  /** Where the two ends face each other with nothing between them, the line is straight. */
  const straight = (job: Job, blocks: Box[], room: number): Point[] | null => {
    const { a, b } = job;
    for (const side of SIDES) {
      const across = side.dx === 0;
      const from = side.dx + side.dy > 0 ? (across ? a.box.y1 : a.box.x1) : (across ? a.box.y0 : a.box.x0);
      const to = side.dx + side.dy > 0 ? (across ? b.box.y0 : b.box.x0) : (across ? b.box.y1 : b.box.x1);
      if ((to - from) * (side.dx + side.dy) < 1) continue;
      const edgeOf = (end: End): [number, number] => {
        const [lo, hi] = across ? [end.box.x0, end.box.x1] : [end.box.y0, end.box.y1];
        const inset = end.small ? (hi - lo) / 2 : Math.min(10, (hi - lo) / 3);
        return [lo + inset, hi - inset];
      };
      const [a0, a1] = edgeOf(a);
      const [b0, b1] = edgeOf(b);
      const [lo, hi] = [Math.max(a0, b0), Math.min(a1, b1)];
      if (hi < lo - 0.01) continue;
      const middle = a1 - a0 < b1 - b0 ? (a0 + a1) / 2 : (b0 + b1) / 2;
      const wanted = Math.min(hi, Math.max(lo, middle));
      const tries = [wanted];
      for (let k = 1; k <= (hi - lo) / GAP + 1; k += 1) tries.push(wanted + k * GAP, wanted - k * GAP);
      for (const at of tries) {
        if (at < lo - 0.01 || at > hi + 0.01) continue;
        const back = { dx: -side.dx, dy: -side.dy };
        if ((!a.small && taken(a, side, at, room)) || (!b.small && taken(b, back, at, room))) continue;
        const [f, t] = [Math.min(from, to), Math.max(from, to)];
        const hit = blocks.some((box) => box !== a.box && box !== b.box && (across ? box.x0 - 3 < at && box.x1 + 3 > at && box.y0 < t && box.y1 > f : box.y0 - 3 < at && box.y1 + 3 > at && box.x0 < t && box.x1 > f));
        const over = drawn.some(([p, q]) => (across ? Math.abs(p[0] - q[0]) < 0.01 && Math.abs(p[0] - at) < GAP - 2 && Math.min(p[1], q[1]) < t && Math.max(p[1], q[1]) > f : Math.abs(p[1] - q[1]) < 0.01 && Math.abs(p[1] - at) < GAP - 2 && Math.min(p[0], q[0]) < t && Math.max(p[0], q[0]) > f));
        if (!hit && !over) return across ? [[at, from], [at, to]] : [[from, at], [to, at]];
      }
    }
    return null;
  };

  /** A line goes straight through a channel: out of it opposite to where it came in. */
  const through = (end: End, side: Side): number => {
    const sides = SIDES.filter((other) => used.has(sideKey(end, other)));
    if (sides.length === 0) return 0;
    if (sides.includes(side)) return 200;
    return sides.some((other) => other.dx === -side.dx && other.dy === -side.dy) ? 0 : 90;
  };

  const portsOf = (end: End, other: End, blocks: Box[], room: number): Port[] => {
    const out: Port[] = [];
    const inside = contains(end.box, other.box) && end.box !== other.box;
    for (const side of SIDES) {
      const across = side.dx === 0;
      const [lo, hi] = across ? [end.box.x0, end.box.x1] : [end.box.y0, end.box.y1];
      const edge = side.dx + side.dy > 0 ? (across ? end.box.y1 : end.box.x1) : (across ? end.box.y0 : end.box.x0);
      const middle = (lo + hi) / 2;
      const inset = Math.min(10, (hi - lo) / 3);
      const toward = across ? (other.box.x0 + other.box.x1) / 2 : (other.box.y0 + other.box.y1) / 2;
      const places = new Set([middle]);
      if (!end.small) {
        const near = Math.min(hi - inset, Math.max(lo + inset, toward));
        for (const base of [middle, near, lo + inset, hi - inset]) for (let k = -4; k <= 4; k += 1) places.add(Math.round((base + k * GAP) * 10) / 10);
      }
      const way = inside ? { dx: -side.dx, dy: -side.dy } : side;
      for (const at of places) {
        if (at < lo + inset - 0.1 || at > hi - inset + 0.1) { if (!end.small) continue; }
        if (taken(end, side, at, room)) { if (!end.small) continue; }
        const [x, y] = across ? [at, edge] : [edge, at];
        // As far out as there is room for, before the next node.
        let free = LEAD * 2;
        for (const box of blocks) {
          if (box === end.box) continue;
          if (across ? box.x0 < x && box.x1 > x : box.y0 < y && box.y1 > y) {
            const gap = across ? (way.dy > 0 ? box.y0 - y : y - box.y1) : (way.dx > 0 ? box.x0 - x : x - box.x1);
            if (gap >= 0) free = Math.min(free, gap);
          }
        }
        if (free < 6) continue;
        const lead = free >= LEAD * 2 ? LEAD : free / 2;
        out.push({ x, y, side, out: [x + way.dx * lead, y + way.dy * lead], extra: Math.abs(at - middle) * 0.15 + (end.small ? through(end, side) : 0) });
      }
    }
    return out;
  };

  const search = (job: Job, blocks: Box[], room: number): { points: Point[]; from: Port; to: Port } | null => {
    const starts = portsOf(job.a, job.b, blocks, room);
    const goals = portsOf(job.b, job.a, blocks, room);
    if (starts.length === 0 || goals.length === 0) return null;
    const lines = (size: number, exact: number[]) => {
      const list = [...new Set(exact.map((value) => Math.round(value * 10) / 10))];
      for (let at = -3 * GAP; at <= size + 3 * GAP; at += GAP) if (!list.some((value) => Math.abs(value - at) < GAP / 2)) list.push(at);
      return list.sort((p, q) => p - q);
    };
    const xs = lines(graph.width, [...starts, ...goals].flatMap((port) => port.out[0]));
    const ys = lines(graph.height, [...starts, ...goals].flatMap((port) => port.out[1]));
    const [nx, ny] = [xs.length, ys.length];
    const at = (list: number[], value: number) => {
      let [lo, hi] = [0, list.length - 1];
      while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid]! < value - 0.06) lo = mid + 1; else hi = mid; }
      return lo;
    };
    const shut = new Uint8Array(nx * ny);
    const text = new Uint8Array(nx * ny);
    const fill = (grid: Uint8Array, box: Box, margin: number) => {
      for (let i = at(xs, box.x0 - margin + 0.2); i < nx && xs[i]! < box.x1 + margin - 0.1; i += 1) for (let j = at(ys, box.y0 - margin + 0.2); j < ny && ys[j]! < box.y1 + margin - 0.1; j += 1) grid[i * ny + j] = 1;
    };
    for (const box of blocks) fill(shut, box, CLEAR);
    for (const box of texts) fill(text, box, 2);
    // Along the border of a frame that the line leaves, it could not be told from the border.
    for (const { box } of solids) {
      if (blocks.includes(box) || !(contains(box, job.a.box) || contains(box, job.b.box))) continue;
      for (const x of [box.x0, box.x1]) fill(text, { ...box, x0: x, x1: x }, 6);
      for (const y of [box.y0, box.y1]) fill(text, { ...box, y0: y, y1: y }, 6);
    }
    // What it costs to run along or across the lines there are: from a point to the next one right (flat) or down (steep).
    const flat = new Float32Array(nx * ny);
    const steep = new Float32Array(nx * ny);
    for (const [p, q] of drawn) {
      const [x0, x1, y0, y1] = [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1])];
      const level = y1 - y0 < 0.01;
      const [along, over] = level ? [flat, steep] : [steep, flat];
      const [ls, cs, l0, l1, c] = level ? [xs, ys, x0, x1, y0] : [ys, xs, y0, y1, x0];
      const cell = (l: number, k: number) => (level ? l * ny + k : k * ny + l);
      for (let l = Math.max(0, at(ls, l0) - 1); l + 1 < ls.length && ls[l]! < l1; l += 1) {
        const shared = Math.min(l1, ls[l + 1]!) - Math.max(l0, ls[l]!);
        if (shared > 0) for (let k = at(cs, c - room + 1.5); k < cs.length && cs[k]! < c + room - 1.5; k += 1) along[cell(l, k)]! += shared * ON_TOP;
      }
      for (let l = at(ls, l0); l < ls.length && ls[l]! <= l1 + 0.05; l += 1) {
        const k = at(cs, c) - 1;
        if (k >= 0) over[cell(l, k)]! += CROSS;
      }
    }
    // A state is a point and the way it was reached: 0 flat, 1 steep.
    const best = new Float32Array(nx * ny * 2).fill(Infinity);
    const before = new Int32Array(nx * ny * 2).fill(-1);
    const heap = new Heap();
    const startAt = new Map<number, Port>();
    const goalAt = new Map<number, Port>();
    const stateOf = (port: Port) => (at(xs, port.out[0]) * ny + at(ys, port.out[1])) * 2 + (port.side.dx === 0 ? 1 : 0);
    const [gx0, gx1] = [Math.min(...goals.map((p) => p.out[0])), Math.max(...goals.map((p) => p.out[0]))];
    const [gy0, gy1] = [Math.min(...goals.map((p) => p.out[1])), Math.max(...goals.map((p) => p.out[1]))];
    const guess = (i: number, j: number) => Math.max(0, gx0 - xs[i]!, xs[i]! - gx1) + Math.max(0, gy0 - ys[j]!, ys[j]! - gy1);
    for (const goal of goals) {
      const state = stateOf(goal);
      if (!goalAt.has(state) || goalAt.get(state)!.extra > goal.extra) goalAt.set(state, goal);
      shut[state >> 1] = 0;
    }
    for (const start of starts) {
      const state = stateOf(start);
      shut[state >> 1] = 0;
      if (best[state]! <= start.extra) continue;
      best[state] = start.extra;
      startAt.set(state, start);
      const cell = state >> 1;
      heap.push(state, start.extra + guess(Math.floor(cell / ny), cell % ny));
    }
    const done = new Uint8Array(nx * ny * 2);
    let end = -1;
    let least = Infinity;
    while (heap.size > 0) {
      const state = heap.pop();
      if (done[state]) continue;
      done[state] = 1;
      const cell = state >> 1;
      const way = state & 1;
      const [i, j] = [Math.floor(cell / ny), cell % ny];
      const cost = best[state]!;
      if (cost + guess(i, j) >= least) break;
      const goal = goalAt.get(state);
      if (goal && cost + goal.extra < least) { least = cost + goal.extra; end = state; }
      const go = (to: number, price: number) => {
        if (price < best[to]! - 1e-3 && !done[to]) { best[to] = price; before[to] = state; const c = to >> 1; heap.push(to, price + guess(Math.floor(c / ny), c % ny)); }
      };
      go(state ^ 1, cost + BEND);
      const step = (i2: number, j2: number, extra: number) => {
        const next = i2 * ny + j2;
        if (shut[next]) return;
        const length = Math.abs(xs[i2]! - xs[i]!) + Math.abs(ys[j2]! - ys[j]!);
        go(next * 2 + way, cost + length * (text[next] || text[cell] ? OVER_TEXT : 1) + extra);
      };
      if (way === 0) {
        if (i + 1 < nx) step(i + 1, j, flat[cell]!);
        if (i > 0) step(i - 1, j, flat[cell - ny]!);
      } else {
        if (j + 1 < ny) step(i, j + 1, steep[cell]!);
        if (j > 0) step(i, j - 1, steep[cell - 1]!);
      }
    }
    if (end < 0) return null;
    const to = goalAt.get(end)!;
    const back: Point[] = [[to.x, to.y]];
    let state = end;
    for (; before[state]! >= 0; state = before[state]!) back.push([xs[Math.floor((state >> 1) / ny)]!, ys[(state >> 1) % ny]!]);
    back.push([xs[Math.floor((state >> 1) / ny)]!, ys[(state >> 1) % ny]!]);
    const from = startAt.get(state)!;
    back.push([from.x, from.y]);
    return { points: simplify(back.reverse()), from, to };
  };

  /** `points` moved to its left by `by`, corner by corner. */
  const beside = (points: Point[], by: number): Point[] => points.map((point, i) => {
    const normal = (p: Point, q: Point): Point => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(-(q[1] - p[1]) / l) * by, ((q[0] - p[0]) / l) * by]; };
    const into = i > 0 ? normal(points[i - 1]!, point) : null;
    const from = i + 1 < points.length ? normal(point, points[i + 1]!) : null;
    const moves = into && from && (into[0] !== from[0] || into[1] !== from[1]) ? [into, from] : [(into ?? from)!];
    return [point[0] + moves.reduce((sum, move) => sum + move[0], 0), point[1] + moves.reduce((sum, move) => sum + move[1], 0)];
  });
  const routes: Route[] = [];
  for (const job of jobs) {
    const { edge, pair, a, b } = job;
    const blocks = blocksFor(job);
    const room = pair ? GAP * 2 : GAP;
    const points = straight(job, blocks, room) ?? search(job, blocks, room)?.points ?? search(job, blocks, 1)?.points
      // No way at all, as between nodes that touch: the shortest line there is.
      ?? simplify([[(a.box.x0 + a.box.x1) / 2, (a.box.y0 + a.box.y1) / 2], [(b.box.x0 + b.box.x1) / 2, (a.box.y0 + a.box.y1) / 2], [(b.box.x0 + b.box.x1) / 2, (b.box.y0 + b.box.y1) / 2]]);
    const both = pair ? [beside(points, 4.5), beside(points, -4.5)] : [points];
    [edge, ...(pair ? [pair] : [])].forEach((one, i) => {
      const line = both[i]!;
      const plan = { a: one.tail, b: one.head, e: one };
      routes.push({ plan, edge: one, points: line, arrowA: one.arrowTail, arrowB: one.arrowHead });
      for (let k = 1; k < line.length; k += 1) drawn.push([line[k - 1]!, line[k]!]);
      for (const [end, tip, next] of [[a, line[0]!, line[1]!], [b, line[line.length - 1]!, line[line.length - 2]!]] as const) {
        if (!next) continue;
        const side = SIDES.find(({ dx, dy }) => Math.abs((dx > 0 ? end.box.x1 : dx < 0 ? end.box.x0 : tip[0]) - tip[0]) < 0.6 && Math.abs((dy > 0 ? end.box.y1 : dy < 0 ? end.box.y0 : tip[1]) - tip[1]) < 0.6 && (dx === 0 ? Math.abs(next[0] - tip[0]) < 0.01 : Math.abs(next[1] - tip[1]) < 0.01));
        if (!side) continue;
        const key = sideKey(end, side);
        used.set(key, [...(used.get(key) ?? []), side.dx === 0 ? tip[0] : tip[1]]);
      }
    });
  }
  return routes;
}

export function drawPlaced(json: unknown, options: { title?: string }): Drawn {
  const graph = readGraph(json);
  graph.labeljust = (json as { labeljust?: string }).labeljust;
  place(graph);
  const routes = route(graph);
  // Beside a channel its label would lie on a line that runs across, so there it is above.
  for (const node of graph.nodes) {
    if (node.kind !== "channel" || node.attrs["labelloc"]) continue;
    const across = routes.some(({ edge, points }) => (edge.tail === node && Math.abs(points[1]![1] - points[0]![1]) < 0.01) || (edge.head === node && Math.abs(points.at(-1)![1] - points.at(-2)![1]) < 0.01));
    if (across) node.attrs = { ...node.attrs, labelloc: "t" };
  }
  const drawn = svg(graph, { routes }, options);
  const [, width, height] = /width="([\d.]+)" height="([\d.]+)"/.exec(drawn)!.map(Number);
  return { svg: drawn, width: width!, height: height!, graph, routes };
}
