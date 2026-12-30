import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

const threadId = z.string().regex(/^thr_[a-z0-9]{4,40}$/);
const path = z.string().min(1).max(1000);

export const targetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("workspace"), environmentId: z.string().min(1).max(200), path }).strict(),
  z.object({ kind: z.literal("thread-storage"), threadId, path }).strict(),
]);
export type DiagramTarget = z.infer<typeof targetSchema>;

export const rpcContract = defineRpcContract({
  /** The text of a diagram's file, or null when there is none. */
  read: { input: z.object({ target: targetSchema }).strict(), output: z.object({ text: z.string().nullable() }).strict() },
});
