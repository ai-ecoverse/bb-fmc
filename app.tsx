import {
  definePluginApp,
  experimental_WideBlock as WideBlock,
  useRealtime,
  useRpc,
  type ExperimentalCodeFenceRendererProps,
  type PluginFileOpenerProps,
} from "@get-bb/plugin-sdk/app";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Drawing, Note } from "@/components/drawing";
import type { DiagramTarget, rpcContract } from "@/contract";

function Fence({ code, status, Original }: ExperimentalCodeFenceRendererProps) {
  if (status === "streaming") return <Note>Drawing…</Note>;
  if (status === "unclosed" || code.trim() === "") return <Original />;
  return (
    <WideBlock fit="content">
      <Drawing dot={code} source={<Original />} />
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
  if (target === null) return <Original />;
  if (loading) return null;
  return <div className="h-full overflow-y-auto p-4">{text === null ? <Note>This diagram can't be found.</Note> : <Drawing dot={text} />}</div>;
}

export default definePluginApp((app) => {
  app.slots.experimental_codeFenceRenderer({ id: "fmc", languages: ["fmc"], component: Fence });
  app.slots.fileOpener({ id: "diagram", title: "Diagram", extensions: [], experimental_filenames: ["*.fmc.dot"], component: Opener });
});
