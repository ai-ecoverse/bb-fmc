// @vitest-environment jsdom
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { cleanup, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, it } from "vitest";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => { app = await loadPluginApp(() => import("../app")); });
afterEach(cleanup);
const message = { id: "msg_1", threadId: "thr_abcd2345", turnId: "turn_1", projectId: "proj_1" };
const fence = (code: string, status = "closed") =>
  renderSlot(app.codeFenceRenderers[0]!, { code, language: "fmc", status, index: 0, message, Original: () => <pre>{code}</pre> } as never).container;

it("draws a block when it is complete", async () => {
  expect(fence("digraph { Desk", "streaming").textContent).toBe("Drawing…");
  cleanup();
  const container = fence('digraph { label="Agency"; Desk -> Offers; Offers [fmc=storage] }');
  await waitFor(() => expect(container.querySelector("svg.fmc .fmc-storage")).not.toBeNull());
  expect(container.querySelector("figcaption")!.textContent).toContain("Agency");
});
it("shows the text and the reason when it can't draw, and draws the next one", async () => {
  const container = fence("digraph { Desk -> }");
  await waitFor(() => expect(container.textContent).toContain("can't be drawn: line 1"));
  expect(container.querySelector("pre")).not.toBeNull();
  cleanup();
  const next = fence("digraph { Clerk }");
  await waitFor(() => expect(next.querySelector("svg.fmc")).not.toBeNull());
});
it("opens a file as a diagram", async () => {
  const { container } = renderSlot(app.fileOpeners[0]!, { path: "a.fmc.dot", source: { kind: "thread-storage", threadId: message.threadId, environmentId: null }, Original: () => null } as never, { rpc: { read: () => ({ text: "digraph { Desk }" }) } });
  await waitFor(() => expect(container.querySelector("svg.fmc")).not.toBeNull());
});
