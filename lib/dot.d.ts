export const MAX_DOT: number;
export const NODE_KINDS: string[];
export const CLUSTER_KINDS: string[];
export const TINTS: string[];
export function fontOf(text: string): string;
export function checkDot(text: string): string | null;
export function bodyOf(text: string): { start: number; end: number };
export function dotInfo(path: string, text: string): { title: string; description: string };
