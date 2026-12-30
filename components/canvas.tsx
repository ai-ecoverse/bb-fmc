// The endless canvas a diagram lies on. It is a frame of its own, because the annotation editor
// (https://github.com/ai-ecoverse/mcpcat) works on a whole page and can't be taken out of one
// again: here its page is the diagram, and it goes when the frame goes.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Diagram } from "@/lib/draw";
import { addFonts } from "@/lib/graphviz";
import type { Look } from "@/lib/look";
import { edgeName, frameName, nodeName, type Note } from "@/lib/notes";
import { PAGE_CSS } from "@/lib/styles";

const LEAST = 0.05;
const MOST = 8;
const STEP = 1.25;
const CANVAS_CSS = `
html, body { height: 100%; margin: 0; overflow: hidden; }
body { background-color: var(--card, var(--background)); color: var(--foreground); user-select: none; -webkit-user-select: none; cursor: grab; outline: none; touch-action: pan-y;
  background-image: radial-gradient(circle, color-mix(in srgb, var(--foreground) 18%, transparent) 1px, transparent 1px); }
body[data-wide] { touch-action: none; }
body[data-moving] { cursor: grabbing; }
body[data-annotating] { cursor: crosshair; }
#world { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
#world svg { display: block; overflow: visible; }
#world .fmc-near { fill: none; stroke: transparent; stroke-width: 12px; pointer-events: stroke; }
`;
const INSIDE = `<head><meta charset="utf-8"><style id="css"></style><style id="faces"></style></head><body tabindex="0"><div id="world"></div></body>`;

export type CanvasHandle = { zoom(by: number): void; fit(): void; annotate(): void };
type View = { x: number; y: number; scale: number };
type Editor = { annotationApi(channel: string): void; annotationEditor(channel: string, send: (payload: unknown) => void): void };
type Sent = { type: "annotation"; annotation: { id: string; comment?: string; target?: { name?: string }; metadata?: { id?: string } } } | { type: "submit" | "discard"; ids: string[] } | { type: "mode"; active: boolean } | { type: "ready" };

/** bb's web fonts, so that text in the frame looks as outside it. */
function pageFaces(): string {
  const faces: string[] = [];
  for (const sheet of document.styleSheets) {
    try {
      const base = sheet.href ?? document.baseURI;
      for (const rule of sheet.cssRules) if (rule instanceof CSSFontFaceRule) faces.push(rule.cssText.replace(/url\((["']?)([^"')]+)\1\)/g, (_, _quote, url: string) => `url("${new URL(url, base).href}")`));
    } catch {
      // A stylesheet from elsewhere can't be read, and its fonts stay out.
    }
  }
  return faces.join("\n");
}

/** Says of each part what it is, in the attributes the annotation editor reads. */
function name(world: HTMLElement, { graph, title }: Diagram): void {
  const mark = (element: Element, text: string, id: string | null) => {
    element.setAttribute("oai-annotatable", text);
    if (id !== null) element.setAttribute("oai-annotation-metadata", JSON.stringify({ id: id.slice(0, 200) }));
  };
  world.ownerDocument.title = title;
  world.ownerDocument.body.setAttribute("oai-annotation-container", "");
  for (const element of world.querySelectorAll("[data-node]")) {
    const node = graph.nodes.find((other) => other.name === element.getAttribute("data-node"));
    if (node) mark(element, nodeName(graph, node), node.name);
  }
  for (const element of world.querySelectorAll("[data-frame]")) {
    const id = element.getAttribute("data-frame")!;
    if (graph.clusters.find((other) => other.name === id)?.kind !== "lane") mark(element, frameName(graph, id), id);
  }
  // A line is too thin to hit, so a wide one that can't be seen lies on it.
  for (const element of world.querySelectorAll<SVGPathElement>("path[data-edge]")) {
    const near = element.cloneNode() as SVGPathElement;
    near.setAttribute("class", "fmc-near");
    mark(near, edgeName(graph, Number(element.getAttribute("data-edge"))), null);
    element.before(near);
  }
}

type Props = { diagram: Diagram; look: Look; /** The fonts as CSS variables. */ fonts: Record<string, string>; /** Fills the window: then it moves with the wheel and one finger too. */ wide: boolean; onAnnotating(active: boolean): void; onSubmit(notes: Note[]): void; onEscape(): void };

export const Canvas = forwardRef<CanvasHandle, Props>(function Canvas({ diagram, look, fonts, wide, ...on }, ref) {
  const frame = useRef<HTMLIFrameElement>(null);
  /** How often the frame's page was set up; some browsers put an empty one in its place once. */
  const [ready, setReady] = useState(0);
  const view = useRef<View>({ x: 0, y: 0, scale: 1 });
  /** As long as nobody moved it, the diagram stays fitted to the frame. */
  const untouched = useRef(true);
  const size = useRef({ width: diagram.width, height: diagram.height });
  size.current = { width: diagram.width, height: diagram.height };
  const now = useRef({ ...on, wide });
  now.current = { ...on, wide };
  const editing = useRef(false);

  const page = () => frame.current?.contentDocument ?? null;
  const show = () => {
    const doc = page();
    const world = doc?.getElementById("world");
    if (!doc || !world) return;
    const { x, y, scale } = view.current;
    world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    // The dots move along, twice as far apart each time they would get too close.
    let gap = 24 * scale;
    while (gap < 16) gap *= 2;
    while (gap > 48) gap /= 2;
    doc.body.style.backgroundSize = `${gap}px ${gap}px`;
    doc.body.style.backgroundPosition = `${x}px ${y}px`;
  };
  const fit = () => {
    const element = frame.current;
    if (!element || element.clientWidth === 0) return;
    const { width, height } = size.current;
    const scale = Math.max(LEAST, Math.min(element.clientWidth / width, element.clientHeight / height, 1));
    view.current = { scale, x: (element.clientWidth - width * scale) / 2, y: (element.clientHeight - height * scale) / 2 };
    untouched.current = true;
    show();
  };
  const move = (dx: number, dy: number) => {
    const { x, y, scale } = view.current;
    view.current = { scale, x: x + dx, y: y + dy };
    untouched.current = false;
    show();
  };
  const zoomAt = (cx: number, cy: number, by: number) => {
    const { x, y, scale } = view.current;
    const next = Math.min(MOST, Math.max(LEAST, scale * by));
    view.current = { scale: next, x: cx - ((cx - x) * next) / scale, y: cy - ((cy - y) * next) / scale };
    untouched.current = false;
    show();
  };
  const zoom = (by: number) => { const element = frame.current; if (element) zoomAt(element.clientWidth / 2, element.clientHeight / 2, by); };

  /** The editor, put into the frame the first time it is asked for. */
  const annotate = () => {
    const inside = frame.current?.contentWindow as (Window & typeof globalThis & { fmcSend?: (payload: unknown) => void; document: { oai?: { annotation?: { toggle(force?: boolean): void } } } }) | null | undefined;
    if (!inside) return;
    if (editing.current) return void inside.document.oai?.annotation?.toggle();
    editing.current = true;
    const kept = new Map<string, Note>();
    const send = (payload: unknown) => {
      const event = payload as Sent;
      if (event.type === "annotation") {
        const { id, comment, target, metadata } = event.annotation;
        if (comment?.trim()) kept.set(id, { on: target?.name || "the whole diagram", id: typeof metadata?.id === "string" ? metadata.id : null, comment: comment.trim().slice(0, 4000) });
      } else if (event.type === "mode") {
        inside.document.body.toggleAttribute("data-annotating", event.active);
        now.current.onAnnotating(event.active);
      } else if (event.type !== "ready") {
        const notes = event.ids.flatMap((id) => kept.get(id) ?? []);
        kept.clear();
        if (event.type === "submit" && notes.length > 0) now.current.onSubmit(notes.slice(0, 50));
      }
    };
    void import("@ai-ecoverse/mcpcat/annotations").then((editor: Editor) => {
      inside.fmcSend = send;
      const script = inside.document.createElement("script");
      // Both are made to be written into a page.
      script.textContent = `(() => { const channel = "fmc"; (${editor.annotationApi.toString()})(channel); (${editor.annotationEditor.toString()})(channel, window.fmcSend); document.oai.annotation.toggle(true); })();`;
      inside.document.body.append(script);
    }).catch(() => { editing.current = false; });
  };
  useImperativeHandle(ref, () => ({ zoom, fit, annotate }));

  // What moves the canvas. With the editor on, it takes clicks before they get here; space gives them back.
  const listen = () => {
    const doc = page()!;
    const fingers = new Map<number, { x: number; y: number }>();
    /** The editor's own bar and form lie beside the drawing, and keep what is done on them. */
    const ours = (event: Event) => event.target === doc.body || event.target === doc.documentElement || doc.getElementById("world")!.contains(event.target as Node);
    doc.addEventListener("pointerdown", (event) => {
      if (!ours(event)) return;
      if (event.pointerType === "mouse" && event.button > 1) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      doc.body.setPointerCapture(event.pointerId);
      doc.body.toggleAttribute("data-moving", true);
    });
    doc.addEventListener("pointermove", (event) => {
      const was = fingers.get(event.pointerId);
      if (!was) return;
      const is = { x: event.clientX, y: event.clientY };
      const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
      if (other) {
        const apart = (at: { x: number; y: number }) => Math.max(1, Math.hypot(at.x - other.x, at.y - other.y));
        move((is.x - was.x) / 2, (is.y - was.y) / 2);
        zoomAt((is.x + other.x) / 2, (is.y + other.y) / 2, apart(is) / apart(was));
      } else move(is.x - was.x, is.y - was.y);
      fingers.set(event.pointerId, is);
    });
    const up = (event: PointerEvent) => { fingers.delete(event.pointerId); if (fingers.size === 0) doc.body.toggleAttribute("data-moving", false); };
    doc.addEventListener("pointerup", up);
    doc.addEventListener("pointercancel", up);
    doc.addEventListener("wheel", (event) => {
      if (!ours(event)) return;
      const pinch = event.ctrlKey || event.metaKey;
      // In the chat the wheel scrolls the chat.
      if (!pinch && !now.current.wide) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : 1;
      if (pinch) zoomAt(event.clientX, event.clientY, Math.exp(-Math.max(-60, Math.min(60, event.deltaY * unit)) * 0.01));
      else if (event.shiftKey && event.deltaX === 0) move(-event.deltaY * unit, 0);
      else move(-event.deltaX * unit, -event.deltaY * unit);
    }, { passive: false });
    doc.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const keys: Record<string, () => void> = {
        ArrowLeft: () => move(60, 0), ArrowRight: () => move(-60, 0), ArrowUp: () => move(0, 60), ArrowDown: () => move(0, -60),
        "+": () => zoom(STEP), "=": () => zoom(STEP), "-": () => zoom(1 / STEP), "0": fit, Escape: () => now.current.onEscape(),
      };
      const act = keys[event.key];
      if (!act) return;
      act();
      event.preventDefault();
    });
  };

  // The colors and fonts are bb's, and change with its theme.
  const dress = () => {
    const doc = page();
    const element = frame.current;
    if (!doc || !element) return;
    const style = getComputedStyle(element);
    const root = doc.documentElement.style;
    for (const key of ["--foreground", "--card", "--background"]) root.setProperty(key, style.getPropertyValue(key));
    root.colorScheme = style.colorScheme;
    root.fontFamily = style.fontFamily;
  };

  const start = () => {
    const doc = page();
    if (!doc || doc.getElementById("world")) return;
    doc.documentElement.innerHTML = INSIDE;
    doc.getElementById("css")!.textContent = PAGE_CSS + CANVAS_CSS;
    doc.getElementById("faces")!.textContent = pageFaces();
    editing.current = false;
    listen();
    dress();
    setReady((times) => times + 1);
  };
  useEffect(() => {
    start();
    const observer = new MutationObserver(dress);
    for (const element of [document.documentElement, document.body]) observer.observe(element, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    const dark = window.matchMedia?.("(prefers-color-scheme: dark)");
    dark?.addEventListener("change", dress);
    return () => { observer.disconnect(); dark?.removeEventListener("change", dress); };
  }, []);

  useEffect(() => {
    const doc = page();
    const world = doc?.getElementById("world");
    if (!ready || !doc || !world) return;
    // lib/fmc.js makes this markup and escapes everything that comes from the diagram.
    world.innerHTML = diagram.svg;
    name(world, diagram);
    if (untouched.current) fit(); else show();
  }, [ready, diagram]);
  useEffect(() => {
    const doc = page();
    if (!ready || !doc) return;
    for (const key of ["--fmc-font", "--fmc-code"]) doc.documentElement.style.setProperty(key, fonts[key] ?? "");
    addFonts(doc, look).catch(() => undefined);
  }, [ready, look, JSON.stringify(fonts)]);
  useEffect(() => { page()?.body?.toggleAttribute("data-wide", wide); }, [ready, wide]);
  useEffect(() => {
    if (!ready || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => { if (untouched.current) fit(); });
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, [ready]);

  return <iframe ref={frame} title={diagram.title} onLoad={start} className="block h-full w-full rounded-md border-0" />;
});
