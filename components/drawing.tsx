import { experimental_saveFile as saveFile } from "@get-bb/plugin-sdk/app";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, type CanvasHandle } from "@/components/canvas";
import { fontOf } from "@/lib/dot.js";
import type { Diagram } from "@/lib/draw";
import { fontsOf, type Look } from "@/lib/look";
import { drawInPage, drawnBefore } from "@/lib/graphviz";
import type { Note as Written } from "@/lib/notes";
import { standalone } from "@/lib/styles";

export const Note = ({ children }: { children: ReactNode }) => <p className="my-2 text-sm text-muted-foreground">{children}</p>;

type State = { dot: string; look: Look; diagram: Diagram | null; error: string | null };

function useDiagram(dot: string, look: Look): State {
  const at = (): State => ({ dot, look, diagram: drawnBefore(dot, look) ?? null, error: null });
  const [state, setState] = useState(at);
  useEffect(() => {
    let current = true;
    drawInPage(dot, look).then(
      (diagram) => { if (current) setState({ dot, look, diagram, error: null }); },
      (error: unknown) => { if (current) setState({ dot, look, diagram: null, error: error instanceof Error ? error.message : String(error) }); },
    );
    return () => { current = false; };
  }, [dot, look]);
  return state.dot === dot && state.look === look ? state : at();
}

const Button = ({ label, title, pressed, onClick }: { label: string; title?: string; pressed?: boolean; onClick(): void }) => (
  <button type="button" title={title} aria-label={title} aria-pressed={pressed} className="min-h-8 min-w-8 cursor-pointer rounded-md px-2 hover:bg-accent aria-pressed:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" onClick={onClick}>{label}</button>
);

/** Sends what the reader wrote at the diagram, and says in words when that fails. */
export type Send = (title: string, notes: Written[]) => Promise<void>;

type DrawingProps = { dot: string; look: Look; /** Takes the reader's notes; null where there is no thread for them. */ send: Send | null; /** Fills what is around it, as in a file's tab. */ fill?: boolean; /** Shown with the reason when the diagram can't be drawn. */ source?: ReactNode };

export function Drawing({ dot, look, send, fill = false, source }: DrawingProps) {
  const { diagram, error } = useDiagram(dot, look);
  const canvas = useRef<CanvasHandle>(null);
  const figure = useRef<HTMLElement>(null);
  const [large, setLarge] = useState(false);
  const [annotating, setAnnotating] = useState(false);
  const [unsent, setUnsent] = useState<{ notes: Written[]; why: string } | null>(null);
  const [said, setSaid] = useState("");
  const shown = diagram !== null;
  // In the top layer it covers bb without being moved in the page, which would load its frame again.
  useEffect(() => {
    const element = figure.current;
    if (!large || !shown || !element?.showPopover) return;
    element.showPopover();
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); setLarge(false); } };
    window.addEventListener("keydown", escape, true);
    return () => { window.removeEventListener("keydown", escape, true); if (element.isConnected) element.hidePopover(); };
  }, [large, shown]);

  if (error !== null) {
    return (
      <div role="alert">
        <Note>This diagram can't be drawn: {error}</Note>
        {source}
      </div>
    );
  }
  if (diagram === null) return <Note>Drawing…</Note>;
  const save = () => {
    const name = diagram.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "diagram";
    void saveFile({ fileName: `${name}.svg`, blob: new Blob([standalone(diagram.svg, look, fontOf(dot))], { type: "image/svg+xml" }) });
  };
  const submit = (notes: Written[]) => {
    if (send === null) return;
    setUnsent(null);
    setSaid("Sending…");
    send(diagram.title, notes).then(
      () => setSaid(notes.length === 1 ? "Note sent" : `${notes.length} notes sent`),
      (reason: unknown) => { setSaid(""); setUnsent({ notes, why: reason instanceof Error ? reason.message : String(reason) }); },
    );
  };
  const { text, code } = fontsOf(look, fontOf(dot));
  const fonts: Record<string, string> = { "--fmc-font": text.length > 0 ? [...text, "sans-serif"].join(", ") : "", "--fmc-code": code.join(", ") };
  const wide = large || fill;
  return (
    <figure
      ref={figure}
      popover="manual"
      className={large ? "fixed inset-0 m-0 flex h-dvh w-screen max-w-none flex-col border-0 bg-background p-2 text-foreground" : fill ? "static m-0 flex h-full w-full max-w-none flex-col border-0 bg-transparent p-0 text-foreground" : "static mx-0 my-3 flex max-w-full flex-col border-0 bg-transparent p-0 text-foreground"}
      style={wide ? undefined : { width: Math.max(440, diagram.width + 24) }}
    >
      <div className={wide ? "min-h-0 flex-1" : "max-h-[70vh]"} style={wide ? undefined : { aspectRatio: `${Math.max(440, diagram.width + 24)} / ${diagram.height + 24}`, minHeight: annotating ? 360 : Math.min(160, diagram.height + 24) }}>
        <Canvas ref={canvas} diagram={diagram} look={look} fonts={fonts} wide={wide} onAnnotating={(active) => { setAnnotating(active); if (active) setSaid(""); }} onSubmit={submit} onEscape={() => setLarge(false)} />
      </div>
      {unsent && (
        <p role="alert" className="mt-1 text-sm text-destructive">
          Your notes weren't sent: {unsent.why} <Button label="Try again" onClick={() => submit(unsent.notes)} />
        </p>
      )}
      <figcaption className="mt-1 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">{diagram.title}</span>
        <span role="status">{said}</span>
        <Button label="−" title="Zoom out" onClick={() => canvas.current?.zoom(0.8)} />
        <Button label="+" title="Zoom in" onClick={() => canvas.current?.zoom(1.25)} />
        <Button label="Fit" title="Show all of it" onClick={() => canvas.current?.fit()} />
        {send !== null && <Button label="Annotate" pressed={annotating} onClick={() => canvas.current?.annotate()} />}
        {!fill && <Button label={large ? "Close" : "Expand"} onClick={() => setLarge(!large)} />}
        <Button label="Save SVG" onClick={save} />
      </figcaption>
    </figure>
  );
}
