// The package has no types for this entry.
declare module "@ai-ecoverse/mcpcat/annotations" {
  export function annotationApi(channel: string): void;
  export function annotationEditor(channel: string, send: (payload: unknown) => void): void;
}
