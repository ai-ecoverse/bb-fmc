// Nodes are drawn twice as thick as edges, and colors are few, as the FMC guidelines ask.
const RULES = `
.fmc { color: var(--fmc-ink); font-family: var(--fmc-font); }
.fmc text { fill: var(--fmc-ink); }
.fmc .fmc-label, .fmc .fmc-flabel { font-size: 12px; }
.fmc .fmc-flabel { font-weight: 600; }
.fmc .fmc-note, .fmc .fmc-clabel, .fmc .fmc-rlabel, .fmc .fmc-elabel { font-size: 11px; }
.fmc .fmc-elabel, .fmc .fmc-clabel { paint-order: stroke; stroke: var(--fmc-paper); stroke-width: 3px; stroke-linejoin: round; }
.fmc .fmc-code { font-family: ui-monospace, Menlo, Consolas, monospace; }
.fmc .fmc-shape { fill: var(--fmc-paper); stroke: var(--fmc-ink); stroke-width: 2; }
.fmc .fmc-edge, .fmc .fmc-figure { fill: none; stroke: var(--fmc-ink); stroke-width: 1; }
.fmc .fmc-dot, .fmc .fmc-arrow, .fmc .fmc-rarrow { fill: var(--fmc-ink); stroke: none; }
.fmc .fmc-divider { fill: none; stroke: var(--fmc-ink); stroke-width: 1; stroke-dasharray: 8 6; }
.fmc .fmc-frame-group .fmc-shape { fill: var(--fmc-area); stroke: none; }
.fmc .fmc-frame-group.fmc-depth-1 .fmc-shape, .fmc .fmc-frame-group.fmc-depth-2 .fmc-shape, .fmc .fmc-frame-group.fmc-depth-3 .fmc-shape { fill: var(--fmc-area-2); }
.fmc .fmc-frame-set .fmc-shape, .fmc .fmc-frame-set .fmc-inner { stroke: var(--fmc-ink); stroke-width: 1; }
.fmc .fmc-frame-set .fmc-inner { fill: none; }
.fmc .fmc-frame-structure .fmc-shape, .fmc .fmc-dashed .fmc-shape { stroke-dasharray: 8 5; }
`;
/** In bb, in the colors of its theme. */
export const PAGE_CSS = `.fmc-theme { --fmc-ink: var(--foreground); --fmc-paper: var(--card, var(--background)); --fmc-area: color-mix(in srgb, var(--foreground) 8%, var(--card, var(--background))); --fmc-area-2: color-mix(in srgb, var(--foreground) 16%, var(--card, var(--background))); --fmc-font: inherit; }${RULES}`;
/** In a file of its own, which is for paper: always dark on white. */
const FILE_CSS = `.fmc { --fmc-ink: #1a1a1a; --fmc-paper: #fff; --fmc-area: #ececec; --fmc-area-2: #dadada; --fmc-font: Helvetica, Arial, sans-serif; background: #fff; }${RULES}`;

export const standalone = (svg: string) => svg.replace(/^(<svg[^>]*>)/, (open) => `${open}<style>${FILE_CSS}</style>`);
