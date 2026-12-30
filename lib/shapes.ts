// A drawing as a list of shapes and texts, for an app that paints it itself. It is read from the
// SVG that lib/fmc.js made, so it can't show anything else than the web version does.
import { z } from "zod";
import type { Diagram } from "./draw";
import { TINTS } from "./dot.js";
import { halfShape, type Measure } from "./fmc.js";
import { measuredBy, textWidth } from "./fmc.js";
import { edgeName, frameName, nodeName } from "./notes";

const widthsOf = z.record(z.string().min(1).max(40), z.number().min(0).max(10)).refine((widths) => Object.keys(widths).length <= 4000, "Too many signs.");
/** How wide each sign is at a font size of 1. */
export const widthsSchema = z.object({ text: widthsOf, bold: widthsOf, code: widthsOf }).strict();
export type Widths = z.infer<typeof widthsSchema>;

const box = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const role = z.enum(["ink", "paper", "area", "area2", ...TINTS.flatMap((hue) => [`tint-${hue}`, `name-${hue}`])] as [string, ...string[]]);
const part = z.number().int().nullable();
const paint = { fill: role.nullable(), stroke: role.nullable(), width: z.number(), dash: z.array(z.number()).nullable(), part };
export const shapeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("rect"), x: z.number(), y: z.number(), w: z.number(), h: z.number(), r: z.number(), ...paint }),
  z.object({ kind: z.literal("circle"), x: z.number(), y: z.number(), r: z.number(), ...paint }),
  z.object({ kind: z.literal("path"), d: z.string(), ...paint }),
  z.object({
    kind: z.literal("text"), x: z.number(), y: z.number(), size: z.number(), weight: z.union([z.literal(400), z.literal(600), z.literal(700)]), anchor: z.enum(["start", "middle", "end"]),
    /** Degrees around x, y. */ turn: z.number(), /** From one line's baseline to the next. */ lead: z.number(),
    lines: z.array(z.array(z.object({ text: z.string(), code: z.boolean() }))), fill: role, halo: role.nullable(), part,
  }),
]);
export type Shape = z.infer<typeof shapeSchema>;
export const partSchema = z.object({ kind: z.enum(["node", "line", "frame"]), on: z.string(), id: z.string().nullable(), box, points: z.array(z.tuple([z.number(), z.number()])).nullable() });
export type Part = z.infer<typeof partSchema>;
export const shownSchema = z.object({ title: z.string(), box, shapes: z.array(shapeSchema), parts: z.array(partSchema), /** What a note on all of it is "on". */ whole: z.string(), problems: z.array(z.string()) });
export type Shown = z.infer<typeof shownSchema>;

/** Text as wide as the signs' widths say; a sign that is missing is guessed. */
export function measureBySigns(widths: Widths): Measure {
  const signs = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const tables = { text: new Map(Object.entries(widths.text)), bold: new Map(Object.entries(widths.bold)), code: new Map(Object.entries(widths.code)) };
  return (string, size, mono, bold) => {
    const table = mono ? tables.code : bold ? tables.bold : tables.text;
    let sum = 0;
    for (const { segment } of signs.segment(string)) sum += table.get(segment) ?? measuredBy(null, () => textWidth(segment, 1, mono, bold));
    return sum * size;
  };
}

const plain = (text: string) => text.replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[name]!);

type Tag = { name: string; attrs: Record<string, string>; classes: string[] };
type Look = { fill: string | null; stroke: string | null; width: number; dash: number[] | null };
const SHAPES: Record<string, Look> = {
  "fmc-edge": { fill: null, stroke: "ink", width: 1, dash: null },
  "fmc-figure": { fill: null, stroke: "ink", width: 1, dash: null },
  "fmc-divider": { fill: null, stroke: "ink", width: 1, dash: [8, 6] },
  "fmc-inner": { fill: null, stroke: "ink", width: 1, dash: null },
  "fmc-dot": { fill: "ink", stroke: null, width: 0, dash: null },
  "fmc-arrow": { fill: "ink", stroke: null, width: 0, dash: null },
  "fmc-rarrow": { fill: "ink", stroke: null, width: 0, dash: null },
};

/** What the rules in lib/styles.ts make of a shape: its own classes, and those it lies in. */
function lookOf(own: string[], around: string[]): Look {
  const known = own.find((name) => SHAPES[name]);
  if (known) return { ...SHAPES[known]!, ...(own.includes("fmc-edge-dashed") ? { dash: [3, 3] } : {}) };
  if (!own.includes("fmc-shape")) throw new Error(`A shape of the class "${own.join(" ")}" has no look.`);
  const has = (name: string) => around.includes(name);
  const tint = TINTS.find((hue) => has(`fmc-tint-${hue}`));
  const group = has("fmc-frame-group");
  return {
    fill: tint ? `tint-${tint}` : group ? (["fmc-depth-1", "fmc-depth-2", "fmc-depth-3"].some(has) ? "area2" : "area") : "paper",
    stroke: group ? null : "ink",
    width: group ? 0 : has("fmc-frame-set") ? 1 : 2,
    dash: has("fmc-frame-structure") || has("fmc-dashed") ? [8, 5] : null,
  };
}

function textLook(own: string[]) {
  const zone = TINTS.find((hue) => own.includes(`fmc-zone-${hue}`));
  return {
    size: ["fmc-note", "fmc-clabel", "fmc-rlabel", "fmc-elabel"].some((name) => own.includes(name)) ? 11 : 12,
    weight: (own.includes("fmc-zone") ? 700 : own.includes("fmc-flabel") ? 600 : 400) as 400 | 600 | 700,
    fill: zone ? `name-${zone}` : "ink",
    halo: own.includes("fmc-elabel") || own.includes("fmc-clabel") ? "paper" : null,
  };
}

export function shownOf({ svg, graph, routes, title, problems }: Diagram): Shown {
  const parts: Part[] = [];
  const index = new Map<string, number>();
  const add = (key: string, found: Part) => { index.set(key, parts.length); parts.push(found); };
  for (const cluster of graph.clusters) {
    if (cluster.kind !== "lane") add(`frame ${cluster.name}`, { kind: "frame", on: frameName(graph, cluster.name), id: cluster.name.slice(0, 200), box: [cluster.x0, cluster.y0, cluster.x1 - cluster.x0, cluster.y1 - cluster.y0], points: null });
  }
  graph.edges.forEach((edge, i) => {
    const points = routes.find((route) => route.edge === edge)?.drawn;
    if (!points || points.length === 0) return;
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    add(`line ${i}`, { kind: "line", on: edgeName(graph, i), id: null, box: [x, y, Math.max(...xs) - x, Math.max(...ys) - y], points });
  });
  for (const node of graph.nodes) {
    if (node.kind === "invis" || node.kind === "wall") continue;
    const [hw, hh] = halfShape(node) ?? [node.w / 2, node.h / 2];
    add(`node ${node.name}`, { kind: "node", on: nodeName(graph, node), id: node.name.slice(0, 200), box: [node.x - hw, node.y - hh, 2 * hw, 2 * hh], points: null });
  }

  const shapes: Shape[] = [];
  const open: Tag[] = [];
  let bounds: [number, number, number, number] = [0, 0, 0, 0];
  let text: Extract<Shape, { kind: "text" }> | null = null;
  const partOf = (tag: Tag): number | null => {
    for (const { attrs } of [tag, ...[...open].reverse()]) {
      const key = attrs["data-node"] !== undefined ? `node ${attrs["data-node"]}` : attrs["data-frame"] !== undefined ? `frame ${attrs["data-frame"]}` : attrs["data-edge"] !== undefined ? `line ${attrs["data-edge"]}` : null;
      if (key !== null) return index.get(key) ?? null;
    }
    return null;
  };
  for (const [, words, close, name, rest, ends] of svg.matchAll(/([^<]*)<(\/?)([a-z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/gi)) {
    if (words && text !== null && open.at(-1)?.name !== "title") {
      if (text.lines.length === 0) text.lines.push([]);
      text.lines.at(-1)!.push({ text: plain(words), code: open.some((tag) => tag.classes.includes("fmc-code")) });
    }
    if (close) {
      if (name === "text" && text !== null) { shapes.push(text); text = null; }
      open.pop();
      continue;
    }
    const attrs = Object.fromEntries([...rest!.matchAll(/([\w:-]+)="([^"]*)"/g)].map((match) => [match[1]!, plain(match[2]!)]));
    const tag: Tag = { name: name!, attrs, classes: (attrs["class"] ?? "").split(/\s+/).filter(Boolean) };
    const number = (key: string) => Number(attrs[key] ?? 0);
    if (name === "svg") bounds = attrs["viewBox"]!.split(" ").map(Number) as typeof bounds;
    else if (name === "rect" || name === "circle" || name === "path") {
      const look = { ...lookOf(tag.classes, open.flatMap((outer) => outer.classes)), part: partOf(tag) };
      if (name === "path") shapes.push({ kind: "path", d: attrs["d"]!, ...look });
      else if (name === "circle") shapes.push({ kind: "circle", x: number("cx"), y: number("cy"), r: number("r"), ...look });
      else shapes.push({ kind: "rect", x: number("x"), y: number("y"), w: number("width"), h: number("height"), r: number("rx"), ...look });
    } else if (name === "text") {
      const look = textLook(tag.classes);
      const size = attrs["font-size"] === undefined ? look.size : number("font-size");
      text = { kind: "text", x: number("x"), y: number("y"), ...look, size, anchor: (attrs["text-anchor"] ?? "start") as "start", turn: Number(/^rotate\((-?[\d.]+)/.exec(attrs["transform"] ?? "")?.[1] ?? 0), lead: size * 1.22, lines: [], part: partOf(tag) };
    } else if (name === "tspan" && text !== null && !tag.classes.includes("fmc-code")) {
      if (attrs["dy"] !== undefined) text.lead = number("dy");
      text.lines.push([]);
    }
    if (!ends) open.push(tag);
  }
  return { title, box: bounds, shapes, parts, whole: "the whole diagram", problems };
}
