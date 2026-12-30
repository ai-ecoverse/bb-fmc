// Graphviz is over a megabyte, so it loads with the first diagram.
import type { Viz } from "@viz-js/viz";
import { fontOf } from "./dot.js";
import type { Diagram } from "./draw";
import type { Measure } from "./fmc.js";
import { FILE_FAMILY, fontsOf, type FontFile, type Look } from "./look";

let ready: Promise<Viz> | null = null;
const drawings = new Map<string, Diagram>();
const added = new WeakMap<Document, Map<string, { base64: string; face: FontFace }>>();

async function addFont(doc: Document, family: string, file: FontFile | null): Promise<void> {
  const Face = (doc.defaultView as (Window & typeof globalThis) | null)?.FontFace;
  const there = added.get(doc) ?? new Map<string, { base64: string; face: FontFace }>();
  added.set(doc, there);
  const before = there.get(family);
  if (before?.base64 === file?.base64 || Face === undefined) return;
  if (before) doc.fonts.delete(before.face);
  there.delete(family);
  if (file === null) return;
  const face = new Face(family, Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0)));
  there.set(family, { base64: file.base64, face });
  doc.fonts.add(await face.load());
}
/** The fonts of the files in the settings, for a page or a frame. */
export const addFonts = (doc: Document, look: Look) => Promise.all([addFont(doc, FILE_FAMILY.text, look.fontFile), addFont(doc, FILE_FAMILY.code, look.codeFontFile)]);

const familiesOf = (dot: string, look: Look) => {
  const { text, code } = fontsOf(look, fontOf(dot));
  return { text: text.length > 0 ? [...text, "sans-serif"].join(", ") : getComputedStyle(document.body).fontFamily || "sans-serif", code: code.join(", ") };
};
const keyOf = (dot: string, look: Look) => {
  const { text, code } = familiesOf(dot, look);
  return [text, code, look.fontFile?.base64.length, look.codeFontFile?.base64.length, dot].join("\n");
};

/** Widths as this browser draws them. */
async function measureIn({ text, code }: { text: string; code: string }): Promise<Measure | null> {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return null;
  await Promise.all([text, code].map((family) => document.fonts?.load(`12px ${family}`).catch(() => [])));
  return (string, size, mono, bold) => {
    context.font = `${bold ? 700 : 400} ${size}px ${mono ? code : text}`;
    return context.measureText(string).width;
  };
}

/** A drawing made before, so that a diagram that is mounted again stands at once. */
export const drawnBefore = (dot: string, look: Look) => drawings.get(keyOf(dot, look));

export async function drawInPage(dot: string, look: Look): Promise<Diagram> {
  const key = keyOf(dot, look);
  const before = drawings.get(key);
  if (before !== undefined) return before;
  const [{ instance }, { draw }] = await Promise.all([import("@viz-js/viz"), import("./draw")]);
  // A font that doesn't load is no reason for no diagram.
  await addFonts(document, look).catch(() => undefined);
  const measure = await measureIn(familiesOf(dot, look));
  ready ??= instance();
  try {
    const drawing = draw(await ready, dot, { measure });
    drawings.set(key, drawing);
    if (drawings.size > 50) drawings.delete(drawings.keys().next().value!);
    return drawing;
  } catch (error) {
    // What failed can leave Graphviz in a bad state: the next diagram gets a new one.
    ready = null;
    throw error;
  }
}
