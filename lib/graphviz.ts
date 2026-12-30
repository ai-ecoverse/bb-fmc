// Graphviz is over a megabyte, so it loads with the first diagram.
import type { Viz } from "@viz-js/viz";
import type { Diagram } from "./draw";

let ready: Promise<Viz> | null = null;
const drawings = new Map<string, Diagram>();

/** A drawing made before, so that a diagram that is mounted again stands at once. */
export const drawnBefore = (dot: string) => drawings.get(dot);

export async function drawInPage(dot: string): Promise<Diagram> {
  const before = drawings.get(dot);
  if (before !== undefined) return before;
  const [{ instance }, { draw }] = await Promise.all([import("@viz-js/viz"), import("./draw")]);
  ready ??= instance();
  try {
    const drawing = draw(await ready, dot);
    drawings.set(dot, drawing);
    if (drawings.size > 50) drawings.delete(drawings.keys().next().value!);
    return drawing;
  } catch (error) {
    // What failed can leave Graphviz in a bad state: the next diagram gets a new one.
    ready = null;
    throw error;
  }
}
