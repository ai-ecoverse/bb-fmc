import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { noteSchema } from "./lib/notes";
import { shownSchema, widthsSchema } from "./lib/shapes";
import { MAX_DOT } from "./lib/dot.js";
import { lookSchema } from "./lib/look";

const threadId = z.string().regex(/^thr_[a-z0-9]{4,40}$/);
const path = z.string().min(1).max(1000);

export const targetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("workspace"), environmentId: z.string().min(1).max(200), path }).strict(),
  z.object({ kind: z.literal("thread-storage"), threadId, path }).strict(),
]);
export type DiagramTarget = z.infer<typeof targetSchema>;

export const rpcContract = defineRpcContract({
  /** The fonts and the theme from the settings. */
  look: { input: z.object({}).strict(), output: lookSchema },
  /** A diagram as shapes and texts, for an app that paints it itself in its own fonts. */
  draw: {
    input: z.object({ dot: z.string().max(MAX_DOT * 4), widths: widthsSchema.optional() }).strict(),
    output: z.object({ diagram: shownSchema.nullable(), /** Why there is none. */ why: z.string() }),
  },
  /** What the reader wrote at parts of a diagram, sent to the thread as one message. */
  annotate: {
    input: z.object({ threadId, title: z.string().max(300), file: path.nullable(), notes: z.array(noteSchema).min(1).max(50) }).strict(),
    output: z.object({ delivery: z.enum(["sent", "archived"]) }).strict(),
  },
  /** The text of a diagram's file, or null when there is none. */
  read: { input: z.object({ target: targetSchema }).strict(), output: z.object({ text: z.string().nullable() }).strict() },
});
