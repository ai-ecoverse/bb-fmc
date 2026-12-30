import { experimental_saveFile as saveFile } from "@get-bb/plugin-sdk/app";
import { useEffect, useState, type ReactNode } from "react";
import type { Diagram } from "@/lib/draw";
import { drawInPage, drawnBefore } from "@/lib/graphviz";
import { PAGE_CSS, standalone } from "@/lib/styles";

export const Note = ({ children }: { children: ReactNode }) => <p className="my-2 text-sm text-muted-foreground">{children}</p>;

type State = { dot: string; diagram: Diagram | null; error: string | null };

function useDiagram(dot: string): State {
  const at = (): State => ({ dot, diagram: drawnBefore(dot) ?? null, error: null });
  const [state, setState] = useState(at);
  useEffect(() => {
    let current = true;
    drawInPage(dot).then(
      (diagram) => { if (current) setState({ dot, diagram, error: null }); },
      (error: unknown) => { if (current) setState({ dot, diagram: null, error: error instanceof Error ? error.message : String(error) }); },
    );
    return () => { current = false; };
  }, [dot]);
  return state.dot === dot ? state : at();
}

/** The diagram in `dot`; `source` is shown with the reason when it can't be drawn. */
export function Drawing({ dot, source }: { dot: string; source?: ReactNode }) {
  const { diagram, error } = useDiagram(dot);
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
    void saveFile({ fileName: `${name}.svg`, blob: new Blob([standalone(diagram.svg)], { type: "image/svg+xml" }) });
  };
  return (
    <figure className="fmc-theme my-3">
      <style>{PAGE_CSS}</style>
      {/* lib/fmc.js makes this markup and escapes everything that comes from the diagram. */}
      <div className="overflow-x-auto" tabIndex={0} aria-label={diagram.title} role="group" dangerouslySetInnerHTML={{ __html: diagram.svg }} />
      <figcaption className="mt-1 flex items-center gap-3 text-sm text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">{diagram.title}</span>
        <button type="button" className="min-h-8 cursor-pointer rounded-md px-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" onClick={save}>Save SVG</button>
      </figcaption>
    </figure>
  );
}
