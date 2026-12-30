import {
  experimental_BbHttpError as BbHttpError,
  cliCommand,
  defineCli,
  experimental_isHostPathWithin as isHostPathWithin,
  experimental_resolveHostPath as resolveHostPath,
  type BbPluginApi,
} from "@get-bb/plugin-sdk";
import { instance } from "@viz-js/viz";
import { rpcContract, type DiagramTarget } from "./contract";
import { fontOf, MAX_DOT } from "./lib/dot.js";
import { draw } from "./lib/draw";
import { measureWith, readFont } from "./lib/font-file";
import { notesText } from "./lib/notes";
import { PLAIN, THEMES, type Look } from "./lib/look";
import { measureBySigns, shownOf } from "./lib/shapes";
import { standalone } from "./lib/styles";

export type { rpcContract } from "./contract";

const FILE = /\.fmc\.dot$/i;
const TEACH =
  "To show a system's structure, its behavior or its data as an FMC diagram (block diagram, Petri net, E/R diagram), write an `fmc` fenced block as the `fmc` skill says. This is the one kind of diagram that is not an A2UI surface.";

export default async function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    font: { type: "string", label: "Font", description: "Names, the first one there is wins, such as Adobe Clean, Helvetica. Empty is bb's own font.", default: "" },
    codeFont: { type: "string", label: "Code font", description: "For what stands in backticks.", default: "" },
    fontFile: { type: "string", label: "Font file", description: "A WOFF2, WOFF, TTF or OTF file on bb's machine, for a font that not every device has.", default: "" },
    codeFontFile: { type: "string", label: "Code font file", default: "" },
    savedTheme: { type: "select", label: "Colors of saved pictures", options: [...THEMES], experimental_optionLabels: { auto: "Like the reader's device", light: "Light", dark: "Dark" }, default: "auto" },
    embedFonts: { type: "boolean", label: "Put the font files into saved pictures", description: "Others then see the same font. Check that its license allows it.", default: false },
  });
  /** What the settings say; a font file that can't be read is left out, and why is logged. */
  async function look(): Promise<Look> {
    const values = await settings.get();
    const font = (path: string) => readFont(path).catch((error: unknown) => {
      bb.log.warn(`A font was left out: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    });
    const [fontFile, codeFontFile] = await Promise.all([font(values.fontFile), font(values.codeFontFile)]);
    return { ...PLAIN, font: values.font, codeFont: values.codeFont, fontFile, codeFontFile, savedTheme: THEMES.find((theme) => theme === values.savedTheme) ?? "auto", embedFonts: values.embedFonts };
  }
  settings.onChange(() => bb.realtime.publish("look", {}));

  async function place(target: DiagramTarget, ending: RegExp): Promise<{ path: string; rootPath: string; hostId: string }> {
    const written = target.path.replaceAll("\\", "/");
    if (!ending.test(written)) throw new Error("A diagram's file ends in .fmc.dot, its picture in .svg.");
    if (written.startsWith("/") || written.includes("\0") || written.split("/").includes("..")) throw new Error("A diagram's file stays inside its folder.");
    let root: { rootPath: string; hostId: string };
    if (target.kind === "thread-storage") {
      const storage = await bb.sdk.threads.storageLocation({ threadId: target.threadId });
      root = { rootPath: storage.storageRootPath, hostId: storage.hostId };
    } else {
      const environment = await bb.sdk.environments.get({ environmentId: target.environmentId });
      if (environment.path === null || environment.hostId === null) throw new Error("This thread has no folder.");
      root = { rootPath: environment.path, hostId: environment.hostId };
    }
    const path = resolveHostPath({ rootPath: root.rootPath, path: written });
    if (path === null || !isHostPathWithin({ rootPath: root.rootPath, candidatePath: path })) throw new Error("A diagram's file stays inside its folder.");
    return { path, ...root };
  }

  async function textOf(target: DiagramTarget): Promise<string | null> {
    const at = await place(target, FILE);
    try {
      const file = await bb.sdk.files.read(at);
      if (file.contentEncoding !== "utf8" || file.sizeBytes > MAX_DOT * 4) throw new Error("This file is not a diagram.");
      return file.content;
    } catch (error) {
      if (error instanceof BbHttpError && error.status === 404) return null;
      throw error;
    }
  }

  let viz: ReturnType<typeof instance> | null = null;
  bb.rpc.register(rpcContract, {
    look: () => look(),
    async draw({ dot, widths }) {
      viz ??= instance();
      try {
        return { diagram: shownOf(draw(await viz, dot, { measure: widths ? measureBySigns(widths) : null })), why: "" };
      } catch (error) {
        // What failed can leave Graphviz in a bad state: the next diagram gets a new one.
        viz = null;
        return { diagram: null, why: error instanceof Error ? error.message : String(error) };
      }
    },
    async annotate({ threadId, title, file, notes }) {
      const thread = await bb.sdk.threads.get({ threadId });
      if (thread.archivedAt !== null) return { delivery: "archived" as const };
      await bb.sdk.threads.send({ threadId, mode: "queue-if-active", input: [{ type: "text", text: notesText(title, file, notes), mentions: [] }] });
      return { delivery: "sent" as const };
    },
    async read({ target }) {
      return { text: await textOf(target) };
    },
  });

  const where = {
    source: { type: "enum", values: ["thread-storage", "workspace"], default: "thread-storage", description: "Where the file is" },
    thread: { type: "string", description: "The thread it belongs to; this one if left out" },
  } as const;
  const file = { name: "file", description: "Its path there, ending in .fmc.dot", required: true } as const;

  async function targetOf(path: string, source: string, thread: string | undefined): Promise<DiagramTarget> {
    if (thread === undefined) throw new Error("Name the thread with --thread.");
    if (source === "thread-storage") return { kind: "thread-storage", threadId: thread, path };
    const { environmentId } = await bb.sdk.threads.get({ threadId: thread });
    if (environmentId === null) throw new Error("This thread has no folder.");
    return { kind: "workspace", environmentId, path };
  }

  /** The drawing of a file, or why there is none. A new Graphviz each time: a failed layout can leave one in a bad state. */
  async function drawn(target: DiagramTarget, how: Look) {
    const text = await textOf(target);
    if (text === null) return { diagram: null, own: "", why: "There is no such file." };
    const own = fontOf(text);
    try {
      return { diagram: draw(await instance(), text, { measure: measureWith(how, own) }), own, why: "" };
    } catch (error) {
      return { diagram: null, own, why: `Not drawn: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  bb.cli.register(
    defineCli({
      name: "fmc",
      summary: "Check FMC diagrams and save them as pictures.",
      commands: {
        check: cliCommand({
          summary: "Say whether a diagram can be drawn, and what the FMC guidelines say of it.",
          positionals: [file],
          options: where,
          async run({ positionals, options }, context) {
            const { diagram, why } = await drawn(await targetOf(positionals.file, options.source, options.thread ?? context.threadId), await look());
            if (diagram === null) return { exitCode: 1, stdout: `${why}\n` };
            const size = `${Math.round(diagram.width)} × ${Math.round(diagram.height)} px`;
            if (diagram.problems.length > 0) return { exitCode: 1, stdout: `${[`Drawn, ${size}, but:`, ...diagram.problems.slice(0, 40)].join("\n")}\n` };
            return { exitCode: 0, stdout: `Fine, ${size}\n` };
          },
        }),
        render: cliCommand({
          summary: "Save a diagram as an SVG beside its file.",
          positionals: [file],
          options: { ...where, theme: { type: "enum", values: [...THEMES], description: "Its colors; as in the settings if left out" } },
          async run({ positionals, options }, context) {
            const target = await targetOf(positionals.file, options.source, options.thread ?? context.threadId);
            const how = await look();
            const { diagram, own, why } = await drawn(target, how);
            if (diagram === null) return { exitCode: 1, stdout: `${why}\n` };
            const path = positionals.file.replace(FILE, ".svg");
            await bb.sdk.files.write({ ...(await place({ ...target, path }, /\.svg$/i)), content: standalone(diagram.svg, how, own, options.theme) });
            return { exitCode: 0, stdout: `${path}\n` };
          },
        }),
      },
    }),
  );

  bb.agents.contributeInstructions(() => TEACH);

  // An agent changes a diagram's file while it works; those on screen are read again when it stops.
  bb.events.on("thread.idle", ({ thread }) => bb.realtime.publish("changed", { threadId: thread.id }));
}
