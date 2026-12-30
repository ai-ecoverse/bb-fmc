// What the FMC guidelines say of a drawn diagram (https://www.fmc-modeling.org/visualization_guidelines).
// They are advice, so nothing here stops a diagram from being drawn.
import { edgeText, type Drawn, type Graph, type GraphNode } from "./fmc.js";

const DIAGRAM: Record<string, string> = {
  agent: "block diagram", storage: "block diagram", channel: "block diagram", person: "block diagram",
  place: "Petri net", transition: "Petri net", nop: "Petri net", bar: "Petri net",
  entity: "E/R diagram", relation: "E/R diagram", partition: "E/R diagram",
};
/** Of the two sorts of nodes each diagram has, the angular one. */
const ANGULAR = ["agent", "person", "transition", "nop", "bar", "relation", "partition"];
const TRANSITIONS = ["transition", "nop", "bar"];
const MANY = 30;
const CODE = /&&|\|\||[=!<>]=|[<>]|\bnull\b|\(\)/i;

const nameOf = (node: GraphNode) => (node.attrs["label"] === undefined || node.attrs["label"] === "\\N" ? node.name : node.attrs["label"].replace(/\\n|\n/g, " "));

/** Where the lines of two edges cross, each place once. */
export function crossings({ routes }: Pick<Drawn, "routes">): number {
  const lines = routes.flatMap(({ edge, points }) => points.slice(1).map((to, i) => ({ edge, from: points[i]!, to })));
  const flat = lines.filter(({ from, to }) => Math.abs(from[1] - to[1]) < 0.01);
  const steep = lines.filter(({ from, to }) => Math.abs(from[0] - to[0]) < 0.01);
  const between = (x: number, a: number, b: number) => x > Math.min(a, b) + 0.5 && x < Math.max(a, b) - 0.5;
  const places = new Set<string>();
  for (const f of flat) {
    for (const s of steep) {
      if (f.edge !== s.edge && between(s.from[0], f.from[0], f.to[0]) && between(f.from[1], s.from[1], s.to[1])) places.add(`${Math.round(s.from[0])},${Math.round(f.from[1])}`);
    }
  }
  return places.size;
}

function connections(graph: Graph): string[] {
  const out: string[] = [];
  for (const { tail, head, lhead, ltail, attrs, arrowHead, arrowTail } of graph.edges) {
    // An edge to a frame is an edge to what the frame is.
    const kindAt = (node: GraphNode, frame: string | null) => {
      const kind = graph.clusters.find((cluster) => cluster.name === frame)?.kind;
      return kind === undefined ? node.kind : { structure: "entity" }[kind] ?? (["agent", "storage", "entity"].includes(kind) ? kind : node.kind);
    };
    const [a, b] = [kindAt(tail, ltail), kindAt(head, lhead)];
    const pair = `"${nameOf(tail)}" and "${nameOf(head)}"`;
    if (DIAGRAM[a] === undefined || DIAGRAM[b] === undefined) continue;
    if (a === "partition" || b === "partition") continue;
    // The places of a strict sequence may be left out.
    if (TRANSITIONS.includes(a) && TRANSITIONS.includes(b)) continue;
    if (ANGULAR.includes(a) === ANGULAR.includes(b)) {
      const need = { "block diagram": ANGULAR.includes(a) ? "a channel or a storage" : "an agent", "Petri net": "a transition", "E/R diagram": ANGULAR.includes(a) ? "an entity set" : "a relation" }[DIAGRAM[a]];
      out.push(`${pair} are joined directly. Put ${need} between them.`);
    } else if ([a, b].includes("storage") && !arrowHead && !arrowTail) {
      out.push(`The line between ${pair} doesn't say whether it reads or writes. Give it a direction.`);
    }
    if (CODE.test(attrs["condition"] ?? "")) out.push(`The condition "${attrs["condition"]}" reads like code. Say it in words.`);
  }
  return out;
}

function nodes(graph: Graph): string[] {
  const out: string[] = [];
  let bare = 0;
  /** What is in a structured agent or storage is part of it, and need not be joined to anything itself. */
  const isPart = (node: GraphNode) => graph.clusters.some((cluster) => ["agent", "storage"].includes(cluster.kind) && cluster.members.includes(node));
  for (const node of graph.nodes) {
    const arcs = graph.edges.filter((edge) => edge.tail === node || edge.head === node);
    const name = nameOf(node).trim();
    const unnamed = name === "" || (node.attrs["label"] === "\\N" && /^[a-z]{0,3}\d*$/.test(node.name));
    if (["agent", "storage", "channel", "person", "transition", "entity", "relation"].includes(node.kind)) {
      const reified = node.kind === "relation" && graph.clusters.some((cluster) => cluster.kind === "entity" && cluster.label && cluster.members.includes(node));
      if (node.kind === "channel" && node.attrs["label"]?.trim() === "") bare += 1;
      else if (unnamed && !reified) out.push(`The ${node.kind} "${node.name}" needs a label.`);
      else if (name.toLowerCase() === node.kind) out.push(`"${name}" only says what the shape says already. Name its purpose.`);
    }
    if (node.kind === "channel" && arcs.length < 2) out.push(`The channel "${name}" needs an agent at both ends.`);
    if (node.kind === "relation") {
      if (arcs.length < 2) out.push(`The relation "${name}" needs at least two arcs.`);
      const ends = arcs.flatMap(({ tail, head, lhead, ltail }) => {
        const [other, frame] = tail === node ? [head, lhead] : [tail, ltail];
        return [other.name, nameOf(other), frame, graph.clusters.find((cluster) => cluster.name === frame)?.label];
      });
      for (const key of ["one", "from"]) {
        for (const wanted of (node.attrs[key] ?? "").split(",").map((part) => part.trim()).filter(Boolean)) {
          if (!ends.includes(wanted)) out.push(`The relation "${name}" has ${key}="${wanted}", which it isn't joined to.`);
        }
      }
    }
    if (node.kind === "place") {
      const ways = graph.edges.filter((edge) => edge.tail === node && edge.arrowHead);
      if (ways.length > 1 && ways.filter((edge) => !edgeText(edge.attrs)).length > 1) out.push(`After the place "${name}" one of ${ways.length} ways is taken. Give all but one a condition.`);
    }
    if (arcs.length === 0 && DIAGRAM[node.kind] !== undefined && !isPart(node)) out.push(`"${name}" isn't joined to anything.`);
  }
  if (bare > 0) out.push(`${bare} ${bare === 1 ? "channel has" : "channels have"} no label. Say what passes over it, unless its ends make that plain.`);
  return out;
}

export function review(drawn: Drawn, dot: string): string[] {
  const { graph, svg } = drawn;
  const kinds = [...new Set(graph.nodes.map((node) => DIAGRAM[node.kind]).filter((kind) => kind !== undefined))];
  const out: string[] = [];
  if (kinds.length > 1) out.push(`This mixes a ${kinds.join(" and a ")}. Make one diagram of each: who acts, what happens, what there is.`);
  out.push(...connections(graph), ...nodes(graph));
  if (/…<\/tspan>/.test(svg) && !dot.includes("…")) out.push("A label is cut off. Shorten it, or give its node a larger width.");
  const count = graph.nodes.filter((node) => DIAGRAM[node.kind] !== undefined).length;
  if (count > MANY) out.push(`${count} nodes are many for one page. Split it, or stand one for several with multi=true or dots.`);
  const crossed = crossings(drawn);
  if (crossed > 0) out.push(`Lines cross in ${crossed} ${crossed === 1 ? "place" : "places"}. Another order of the nodes may avoid it.`);
  return [...new Set(out)];
}
