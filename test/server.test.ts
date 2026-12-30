import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { afterEach, expect, it, vi } from "vitest";
import plugin from "../server";

let dispose: (() => Promise<void>) | null = null;
afterEach(async () => { await dispose?.(); dispose = null; });

async function host(content: string) {
  const read = vi.fn(async (_: { path: string }) => ({ content, contentEncoding: "utf8", sizeBytes: content.length }) as never);
  const write = vi.fn(async (_: { path: string; content: string }) => ({ outcome: "written" }) as never);
  const { bb, harness } = createFakePluginHost({
    pluginId: "fmc",
    sdk: {
      threads: { get: async () => ({ environmentId: "env_1" }) as never, storageLocation: async () => ({ storageRootPath: "/data/thr", hostId: "h" }) as never },
      environments: { get: async () => ({ path: "/work", hostId: "h" }) as never },
      files: { read: read as never, write: write as never },
    },
  });
  await plugin(bb);
  dispose = () => harness.lifecycle.dispose();
  return { harness, read, write, run: (...argv: string[]) => harness.behavior.runCli([...argv, "--thread", "thr_abcd2345"]) };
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
