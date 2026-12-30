import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { afterEach, expect, it, vi } from "vitest";
import plugin from "../server";

let dispose: (() => Promise<void>) | null = null;
afterEach(async () => { await dispose?.(); dispose = null; });

async function host(content: string, archivedAt: number | null = null) {
  const send = vi.fn(async (_: { input: { text: string }[] }) => ({ delivery: "sent" }) as never);
  const read = vi.fn(async (_: { path: string }) => ({ content, contentEncoding: "utf8", sizeBytes: content.length }) as never);
  const write = vi.fn(async (_: { path: string; content: string }) => ({ outcome: "written" }) as never);
  const { bb, harness } = createFakePluginHost({
    pluginId: "fmc",
    sdk: {
      threads: { get: async () => ({ environmentId: "env_1", archivedAt }) as never, send: send as never, storageLocation: async () => ({ storageRootPath: "/data/thr", hostId: "h" }) as never },
      environments: { get: async () => ({ path: "/work", hostId: "h" }) as never },
      files: { read: read as never, write: write as never },
    },
  });
  await plugin(bb);
  dispose = () => harness.lifecycle.dispose();
  return { harness, send, read, write, run: (...argv: string[]) => harness.behavior.runCli([...argv, "--thread", "thr_abcd2345"]) };
}
const GOOD = "digraph { Desk -> Offers; Offers [fmc=storage] }";

it("says a diagram is fine, or what is wrong with it", async () => {
  expect(await (await host(GOOD)).run("check", "a.fmc.dot")).toMatchObject({ exitCode: 0, stdout: expect.stringMatching(/^Fine, \d+ × \d+ px\n$/) });
  await dispose!();
  expect(await (await host("digraph { Desk -> Clerk }")).run("check", "a.fmc.dot")).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Put a channel") });
  await dispose!();
  expect(await (await host("digraph { Desk -> }")).run("check", "a.fmc.dot")).toMatchObject({ exitCode: 1, stdout: expect.stringMatching(/^Not drawn: line 1/) });
});
it("saves the picture beside the file, with its own colors", async () => {
  const { run, write } = await host(GOOD);
  expect(await run("render", "maps/a.fmc.dot", "--source", "workspace")).toMatchObject({ exitCode: 0, stdout: "maps/a.svg\n" });
  expect(write.mock.calls[0]![0]).toMatchObject({ path: "/work/maps/a.svg", rootPath: "/work" });
  expect(write.mock.calls[0]![0].content).toMatch(/^<svg[^>]*><style>/);
});
it("reads diagrams only, and only inside the folder", async () => {
  const { harness, read } = await host(GOOD);
  const ask = (path: string) => harness.behavior.callRpc("read", { target: { kind: "thread-storage", threadId: "thr_abcd2345", path } });
  expect(await ask("a.fmc.dot")).toEqual({ text: GOOD });
  for (const path of ["../a.fmc.dot", "/etc/a.fmc.dot", "a.txt"]) await expect(ask(path)).rejects.toThrow();
  expect(read).toHaveBeenCalledTimes(1);
});
it("sends notes as one message, and none to an archived thread", async () => {
  const input = { threadId: "thr_abcd2345", title: "Agency", file: null, notes: [{ on: "agent “Desk”", id: "desk", comment: "Call it\nReservations" }] };
  const open = await host(GOOD);
  expect(await open.harness.behavior.callRpc("annotate", input)).toEqual({ delivery: "sent" });
  expect(open.send.mock.calls[0]![0].input[0]!.text).toBe("My notes on the FMC diagram “Agency”:\n\n1. agent “Desk” (`desk`): Call it\n   Reservations");
  await dispose!();
  const archived = await host(GOOD, 1);
  expect(await archived.harness.behavior.callRpc("annotate", input)).toEqual({ delivery: "archived" });
  expect(archived.send).not.toHaveBeenCalled();
});
it("saves in the theme that is asked for", async () => {
  const { run, write } = await host(GOOD);
  await run("render", "a.fmc.dot", "--theme", "dark");
  expect(write.mock.calls[0]![0].content).not.toContain("#ffffff");
});
it("draws for an app, or says why not, and draws the next one", async () => {
  const { harness } = await host(GOOD);
  expect(await harness.behavior.callRpc("draw", { dot: "digraph { a -> }" })).toEqual({ diagram: null, why: expect.stringMatching(/^line 1/) });
  const wide = Object.fromEntries([..."DeskOffers"].map((sign) => [sign, 2]));
  const [plain, broad] = await Promise.all([harness.behavior.callRpc("draw", { dot: GOOD }), harness.behavior.callRpc("draw", { dot: GOOD, widths: { text: wide, bold: {}, code: {} } })]) as { diagram: { box: number[] } }[];
  expect(broad!.diagram.box[2]).toBeGreaterThan(plain!.diagram.box[2]!);
});
