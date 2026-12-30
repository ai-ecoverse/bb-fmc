import {
  definePluginApp,
  experimental_WideBlock as WideBlock,
  useRealtime,
  useRpc,
  type ExperimentalCodeFenceRendererProps,
  type PluginFileOpenerProps,
} from "@get-bb/plugin-sdk/app";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Drawing, Note, type Send } from "@/components/drawing";
import { PLAIN, type Look } from "@/lib/look";
import type { DiagramTarget, rpcContract } from "@/contract";

/** The fonts and the theme from the settings, asked for once for the page; null until they are there. */
let known: Look | null = null;
let asked: Promise<Look> | null = null;
function useLook(): Look | null {
  const rpc = useRpc<typeof rpcContract>();
  const [look, setLook] = useState(known);
  const load = useCallback(() => {
    asked ??= rpc.call("look", {}).catch(() => PLAIN).then((found) => (known = found));
    void asked.then(setLook);
  }, [rpc]);
  useEffect(load, [load]);
  useRealtime("look", () => {
    // Every diagram on the page hears this; the first one asks for all.
    if (asked !== null && known !== null) { asked = null; known = null; }
    load();
  });
  return look;
}

/** Sends notes to the diagram's thread; null when it has none. */
function useSend(threadId: string | null, file: string | null): Send | null {
  const rpc = useRpc<typeof rpcContract>();
  return useMemo(() => (threadId === null ? null : async (title, notes) => {
    const { delivery } = await rpc.call("annotate", { threadId, title: title.slice(0, 300), file, notes });
    if (delivery === "archived") throw new Error("This thread is archived. Take it out of the archive first.");
  }), [rpc, threadId, file]);
}

function Fence({ code, status, message, Original }: ExperimentalCodeFenceRendererProps) {
  const look = useLook();
  const send = useSend(message.threadId, null);
  if (status === "streaming" || (look === null && status === "closed")) return <Note>Drawing…</Note>;
  if (status === "unclosed" || look === null || code.trim() === "") return <Original />;
  return (
    <WideBlock fit="content">
      <Drawing dot={code} look={look} send={send} source={<Original />} />
    </WideBlock>
  );
}

/** The text of a diagram's file, read again when its thread stops. */
function useFile(target: DiagramTarget | null): { text: string | null; loading: boolean } {
  const rpc = useRpc<typeof rpcContract>();
  const [state, setState] = useState<{ text: string | null; loading: boolean }>({ text: null, loading: true });
  const key = JSON.stringify(target);
  const load = useCallback(() => {
    const at = JSON.parse(key) as DiagramTarget | null;
    if (at === null) return;
    rpc.call("read", { target: at }).then(({ text }) => setState({ text, loading: false }), () => setState({ text: null, loading: false }));
  }, [rpc, key]);
  useEffect(load, [load]);
  useRealtime("changed", (payload) => {
    const { threadId } = payload as { threadId?: string };
    if (target?.kind !== "thread-storage" || target.threadId === threadId) load();
  });
  return state;
}

function Opener({ path, source, Original }: PluginFileOpenerProps) {
  const threadId = "threadId" in source ? source.threadId : null;
  const environmentId = "environmentId" in source ? source.environmentId : null;
  const target = useMemo<DiagramTarget | null>(() => {
    if (source.kind === "thread-storage" && threadId !== null) return { kind: "thread-storage", threadId, path };
    if (source.kind === "workspace" && environmentId !== null) return { kind: "workspace", environmentId, path };
    return null;
  }, [source.kind, threadId, environmentId, path]);
  const { text, loading } = useFile(target);
  const look = useLook();
  const send = useSend(threadId, path);
  if (target === null) return <Original />;
  if (loading || look === null) return null;
  return <div className="h-full p-3">{text === null ? <Note>This diagram can't be found.</Note> : <Drawing dot={text} look={look} send={send} fill />}</div>;
}

export default definePluginApp((app) => {
  app.slots.experimental_codeFenceRenderer({ id: "fmc", languages: ["fmc"], component: Fence });
  app.slots.fileOpener({ id: "diagram", title: "Diagram", extensions: [], experimental_filenames: ["*.fmc.dot"], component: Opener });
});
