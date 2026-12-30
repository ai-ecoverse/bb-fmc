// @vitest-environment jsdom
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { cleanup, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, it } from "vitest";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => { app = await loadPluginApp(() => import("../app")); });
afterEach(cleanup);
const message = { id: "msg_1", threadId: "thr_abcd2345", turnId: "turn_1", projectId: "proj_1" };
const PLAIN = { font: "", codeFont: "", fontFile: null, codeFontFile: null, savedTheme: "auto", embedFonts: false };
/** The drawing in the canvas, which is a frame of its own. */
const drawn = (container: Element) => container.querySelector("iframe")?.contentDocument?.querySelector("svg.fmc");
const fence = (code: string, status = "closed") =>
  renderSlot(app.codeFenceRenderers[0]!, { code, language: "fmc", status, index: 0, message, Original: () => <pre>{code}</pre> } as never, { rpc: { look: () => PLAIN } }).container;

it("draws a block when it is complete", async () => {
  expect(fence("digraph { Desk", "streaming").textContent).toBe("Drawing…");
  cleanup();
  const container = fence('digraph { label="Agency"; Desk -> Offers; Offers [fmc=storage] }');
  await waitFor(() => expect(drawn(container)?.querySelector(".fmc-storage")).toBeTruthy());
  expect(container.querySelector("figcaption")!.textContent).toContain("Agency");
});
it("shows the text and the reason when it can't draw, and draws the next one", async () => {
  const container = fence("digraph { Desk -> }");
  await waitFor(() => expect(container.textContent).toContain("can't be drawn: line 1"));
  expect(container.querySelector("pre")).not.toBeNull();
  cleanup();
  const next = fence("digraph { Clerk }");
  await waitFor(() => expect(drawn(next)).toBeTruthy());
});
it("opens a file as a diagram", async () => {
  const { container } = renderSlot(app.fileOpeners[0]!, { path: "a.fmc.dot", source: { kind: "thread-storage", threadId: message.threadId, environmentId: null }, Original: () => null } as never, { rpc: { look: () => PLAIN, read: () => ({ text: "digraph { Desk }" }) } });
  await waitFor(() => expect(drawn(container)).toBeTruthy());
});
it("names every part for the annotation editor, and gives thin lines room to be hit", async () => {
  const container = fence('digraph { desk [label="Desk <b>"]; ask [fmc=channel, label=""]; clerk; desk -> ask -> clerk [dir=none]; }');
  await waitFor(() => expect(drawn(container)).toBeTruthy());
  const names = [...drawn(container)!.querySelectorAll("[oai-annotatable]")].map((element) => element.getAttribute("oai-annotatable"));
  expect(names).toEqual(expect.arrayContaining(["agent “Desk <b>”", "channel between “Desk <b>” and “clerk”", "line from “ask” to “clerk”"]));
  expect(drawn(container)!.querySelector("b")).toBeNull();
});
