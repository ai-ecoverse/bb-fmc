// A diagram from its DOT: sizes for what the author gave none, Graphviz's layout, the drawing.
import type { Viz } from "@viz-js/viz";
import { bodyOf, checkDot, dotInfo } from "./dot.js";
import { drawLayout, edgeLines, FONT, halfShape, linesWidth, measuredBy, readGraph, wrap, type Drawn, type Graph, type GraphNode, type Measure } from "./fmc.js";
import { drawPlaced, isPlaced } from "./placed";
import { review } from "./review";

const PT = 72;
/** Defaults nobody writes by hand, so that a size the author did write is told apart. */
const UNSET = { width: "0.7501", height: "0.5001", nodesep: "0.3501" };
const DEFAULTS = ` graph [compound=true, nodesep=${UNSET.nodesep}, ranksep=0.35, fontsize=12]; node [shape=box, fixedsize=true, width=${UNSET.width}, height=${UNSET.height}]; `;

export type Diagram = Drawn & { title: string; problems: string[] };

const labelOf = (node: GraphNode) => (node.attrs["label"] === undefined || node.attrs["label"] === "\\N" ? node.name : node.attrs["label"]).trim();

/** Nodes of one kind are alike in size: size says how important a node is, not how long its name. */
function boxes(nodes: GraphNode[], most: number, pad: number, least: [number, number]): [number, number] {
  let [w, h] = least;
  for (const node of nodes) {
    const label = wrap(labelOf(node), most, FONT.label, 3);
    const note = node.attrs["note"] ? wrap(node.attrs["note"], most, FONT.note, 3) : [];
    w = Math.max(w, linesWidth(label, FONT.label) + pad, linesWidth(note, FONT.note) + pad);
    h = Math.max(h, label.length * 15 + note.length * 13 + 14);
  }
  return [w, h];
}

function sizes(graph: Graph): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  const of = (...kinds: string[]) => graph.nodes.filter((node) => kinds.includes(node.kind));
  const all = (nodes: GraphNode[], size: [number, number]) => nodes.forEach((node) => out.set(node.name, size));
  const long = (length: number, thick: number): [number, number] => (graph.lr ? [thick, length] : [length, thick]);
  all(of("agent", "storage"), boxes(of("agent", "storage"), 130, 26, [84, 38]));
  all(of("transition"), boxes(of("transition"), 130, 20, [84, 32]));
  all(of("entity"), boxes(of("entity"), 120, 32, [72, 40]));
  all(of("person"), [Math.max(72, ...of("person").map((node) => linesWidth(wrap(labelOf(node), 140, FONT.label, 1), FONT.label) + 16)), 56]);
  all(of("nop"), long(44, 9));
  all(of("bar"), long(84, 9));
  all(of("partition"), long(72, 18));
  all(of("dots"), [28, 12]);
  all(of("invis", "wall"), [8, 8]);
  for (const node of of("caption")) out.set(node.name, [linesWidth(wrap(labelOf(node), 200, FONT.label, 2), FONT.label) + 8, 30]);
  for (const node of of("channel", "place", "relation")) {
    const [hw, hh] = halfShape(node)!;
    const label = node.kind === "place" && node.attrs["label"] === "\\N" ? "" : labelOf(node);
    const lines = label ? wrap(label, 110, FONT.small, 2) : [];
    const text = linesWidth(lines, FONT.small);
    const arcs = graph.edges.filter((edge) => edge.tail === node || edge.head === node);
    const across = graph.lr || (node.kind === "relation" && arcs.length > 0 && arcs.every((edge) => edge.tail.rank === edge.head.rank));
    // The label is beside the shape, or above it; the node is centered on the shape either way.
    if (across) out.set(node.name, [Math.max(2 * hw, node.kind === "channel" ? text : linesWidth(wrap(label, 400, FONT.small, 1), FONT.small)) + 4, 2 * (hh + (label ? 5 + 13 * (node.kind === "channel" ? lines.length : 1) : 0))]);
    else out.set(node.name, [2 * (hw + (label ? 8 + text + (node.attrs["request"] ? 18 : 0) : 0)), Math.max(2 * hh, lines.length * 13)]);
  }
  return out;
}

const quoted = (name: string) => `"${name.replace(/"/g, '\\"')}"`;

export type DrawOptions = { title?: string; /** How wide text is in the font it will be shown in. */ measure?: Measure | null };

export const draw = (viz: Viz, dot: string, { title, measure = null }: DrawOptions = {}): Diagram => measuredBy(measure, () => drawing(viz, dot, title));

function drawing(viz: Viz, dot: string, title?: string): Diagram {
  const wrong = checkDot(dot);
  if (wrong !== null) throw new Error(wrong);
  const { start, end } = bodyOf(dot);
  const layout = (more: string) => viz.renderJSON(dot.slice(0, start) + DEFAULTS + dot.slice(start, end) + more + dot.slice(end)) as { nodesep?: string };
  const first = layout("");
  const graph = readGraph(first);
  const more: string[] = [];
  for (const [name, [w, h]] of sizes(graph)) {
    const { attrs } = graph.nodes.find((node) => node.name === name)!;
    const set = [
      ...(attrs["width"] === UNSET.width ? [`width=${(w / PT).toFixed(3)}`] : ["width_set=1"]),
      ...(attrs["height"] === UNSET.height ? [`height=${(h / PT).toFixed(3)}`] : []),
    ];
    more.push(`${quoted(name)} [${set.join(", ")}];`);
  }
  // Between nodes side by side there has to be room for what is written at the edge.
  const beside = graph.edges.filter((edge) => edge.tail.rank === edge.head.rank).map((edge) => linesWidth(edgeLines(edge.attrs), FONT.small));
  const widest = Math.max(0, ...beside);
  if (widest > 0 && first.nodesep === UNSET.nodesep) more.push(`nodesep=${Math.max(0.35, (widest + 22) / PT).toFixed(3)};`);
  // Lanes stand side by side, and time runs through all of them alike.
  if (graph.clusters.some((cluster) => cluster.kind === "lane")) more.push("newrank=true;");
  const name = title?.trim() || dotInfo("", dot).title;
  const second = layout(` ${more.join(" ")} `);
  const drawn = isPlaced(graph) ? drawPlaced(second, { title: name }) : drawLayout(second, { title: name });
  return { ...drawn, title: name, problems: review(drawn, dot) };
}
