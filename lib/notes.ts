// What a reader writes at parts of a diagram, and how the agent gets it.
import { z } from "zod";
import type { Graph, GraphNode } from "./fmc.js";

export const noteSchema = z.object({ /** What it is about, such as: storage "Cache". */ on: z.string().max(400), /** Its name in the DOT, if it has one. */ id: z.string().max(200).nullable(), comment: z.string().trim().min(1).max(4000) }).strict();
export type Note = z.infer<typeof noteSchema>;

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** One message for all notes. The names come from the diagram, the comments from the reader. */
export function notesText(title: string, file: string | null, notes: Note[]): string {
  const about = [title ? `“${oneLine(title)}”` : "", file ? `(\`${oneLine(file).replace(/`/g, "")}\`)` : ""].filter(Boolean).join(" ");
  const lines = notes.map(({ on, id, comment }, i) => `${i + 1}. ${oneLine(on)}${id ? ` (\`${oneLine(id).replace(/`/g, "")}\`)` : ""}: ${comment.replace(/\n/g, "\n   ")}`);
  return [`My notes on the FMC diagram ${about}`.trimEnd() + ":", "", ...lines].join("\n");
}

const label = (node: GraphNode) => { const text = node.attrs["label"]; return oneLine(text === undefined || text === "\\N" ? node.name : text.replace(/\\n/g, " ").replace(/`/g, "")); };
const cut = (text: string) => (text.length > 120 ? `${text.slice(0, 119)}…` : text);
const KINDS: Record<string, string> = { nop: "NOP", dots: "ellipsis", ushape: "agent", structure: "structure", set: "set" };

/** What a part of a diagram is called: "agent Reservation desk", or for one without a name what it is between. */
export function nodeName(graph: Graph, node: GraphNode): string {
  const kind = KINDS[node.kind] ?? node.kind;
  const text = label(node);
  if (text) return cut(`${kind} “${text}”`);
  const ends = graph.edges.filter((edge) => edge.tail === node || edge.head === node).map((edge) => (edge.tail === node ? edge.head : edge.tail)).map(label).filter(Boolean);
  return cut(ends.length > 1 ? `${kind} between “${ends[0]}” and “${ends[1]}”` : `${kind} ${node.name}`);
}
export function edgeName({ clusters, edges }: Graph, index: number): string {
  const edge = edges[index];
  if (!edge) return "line";
  const end = (node: GraphNode, frame: string | null) => clusters.find((cluster) => cluster.name === frame)?.label || label(node) || node.name;
  return cut(`line from “${end(edge.tail, edge.ltail)}” to “${end(edge.head, edge.lhead)}”`);
}
export const frameName = ({ clusters }: Graph, name: string): string => {
  const cluster = clusters.find((other) => other.name === name);
  return cut(`${KINDS[cluster?.kind ?? ""] ?? cluster?.kind ?? "group"} “${oneLine(cluster?.label ?? "") || name}”`);
};
