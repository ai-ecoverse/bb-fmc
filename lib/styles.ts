// Nodes are drawn twice as thick as edges, and colors are few, as the FMC guidelines ask.
import { FILE_FAMILY, fontsOf, type FontFile, type Look, type Theme } from "./look";

type Colors = { ink: string; paper: string; area: string; area2: string; tints: Record<string, string>; /** The large names of the zones. */ names: Record<string, string> };

const HUES = { yellow: "#e6b800", green: "#2fb344", cyan: "#12a5c0", blue: "#5b63e6", pink: "#d946c4", gray: "#808080" };

/** `share` of `hue` on `paper`, both #rrggbb: written out, because many programs that open an SVG know no color-mix. */
function mixed(hue: string, share: number, paper: string): string {
  const parts = (color: string) => [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
  const under = parts(paper);
  return `#${parts(hue).map((part, i) => Math.round(part * share + under[i]! * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}
const fixed = (ink: string, paper: string, share: number): Colors => ({
  ink,
  paper,
  area: mixed(ink, 0.08, paper),
  area2: mixed(ink, 0.16, paper),
  tints: Object.fromEntries(Object.entries(HUES).map(([name, hue]) => [name, mixed(hue, share, paper)])),
  names: Object.fromEntries(Object.entries(HUES).map(([name, hue]) => [name, mixed(hue, 0.65, paper)])),
});
const LIGHT = fixed("#1a1a1a", "#ffffff", 0.2);
const DARK = fixed("#ededed", "#1b1b1d", 0.26);
/** bb's own colors, which change with its theme. */
const PAPER = "var(--card, var(--background))";
const PAGE: Colors = {
  ink: "var(--foreground)",
  paper: PAPER,
  area: `color-mix(in srgb, var(--foreground) 8%, ${PAPER})`,
  area2: `color-mix(in srgb, var(--foreground) 16%, ${PAPER})`,
  tints: Object.fromEntries(Object.entries(HUES).map(([name, hue]) => [name, `color-mix(in srgb, ${hue} 22%, ${PAPER})`])),
  names: Object.fromEntries(Object.entries(HUES).map(([name, hue]) => [name, `color-mix(in srgb, ${hue} 65%, ${PAPER})`])),
};

const colored = ({ ink, paper, area, area2, tints, names }: Colors) => `
.fmc text { fill: ${ink}; }
.fmc .fmc-elabel, .fmc .fmc-clabel { stroke: ${paper}; }
.fmc .fmc-paper { fill: ${paper}; }
.fmc .fmc-shape { fill: ${paper}; stroke: ${ink}; }
.fmc .fmc-edge, .fmc .fmc-figure, .fmc .fmc-divider { stroke: ${ink}; }
.fmc .fmc-dot, .fmc .fmc-arrow, .fmc .fmc-rarrow { fill: ${ink}; }
.fmc .fmc-frame-group .fmc-shape { fill: ${area}; }
.fmc .fmc-frame-group.fmc-depth-1 .fmc-shape, .fmc .fmc-frame-group.fmc-depth-2 .fmc-shape, .fmc .fmc-frame-group.fmc-depth-3 .fmc-shape { fill: ${area2}; }
.fmc .fmc-frame-set .fmc-inner { stroke: ${ink}; }
${Object.entries(names).map(([name, color]) => `.fmc text.fmc-zone-${name} { fill: ${color}; }`).join("\n")}
${Object.entries(tints).map(([name, color]) => `.fmc .fmc-tint.fmc-tint-${name} .fmc-shape { fill: ${color}; }`).join("\n")}
`;
const LINES = `
.fmc .fmc-label, .fmc .fmc-flabel { font-size: 12px; }
.fmc .fmc-flabel { font-weight: 600; }
.fmc .fmc-zone { font-weight: 700; }
.fmc .fmc-note, .fmc .fmc-clabel, .fmc .fmc-rlabel, .fmc .fmc-elabel { font-size: 11px; }
.fmc .fmc-elabel, .fmc .fmc-clabel { paint-order: stroke; stroke-width: 3px; stroke-linejoin: round; }
.fmc .fmc-shape { stroke-width: 2; }
.fmc .fmc-edge, .fmc .fmc-figure { fill: none; stroke-width: 1; }
.fmc .fmc-dot, .fmc .fmc-arrow, .fmc .fmc-rarrow { stroke: none; }
.fmc .fmc-divider { fill: none; stroke-width: 1; stroke-dasharray: 8 6; }
.fmc .fmc-frame-group .fmc-shape { stroke: none; }
.fmc .fmc-frame-set .fmc-shape { stroke-width: 1; }
.fmc .fmc-frame-set .fmc-inner { fill: none; stroke-width: 1; }
.fmc .fmc-frame-structure .fmc-shape, .fmc .fmc-dashed .fmc-shape { stroke-dasharray: 8 5; }
.fmc .fmc-edge-dashed { stroke-dasharray: 3 3; }
`;

/** In bb: its colors, light or dark, and the fonts the figure around the drawing sets. */
export const PAGE_CSS = `.fmc { font-family: var(--fmc-font, inherit); } .fmc .fmc-code { font-family: var(--fmc-code, monospace); }${LINES}${colored(PAGE)}`;

const face = (family: string, { mime, base64 }: FontFile) => `@font-face { font-family: '${family}'; src: url(data:${mime};base64,${base64}); }`;

/** The drawing as a file of its own. In the theme "auto" it is dark where its reader is, and light on paper. */
export function standalone(svg: string, look: Look, own: string, theme: Theme = look.savedTheme): string {
  const { text, code } = fontsOf(look, own);
  const css = [
    look.embedFonts && look.fontFile ? face(FILE_FAMILY.text, look.fontFile) : "",
    look.embedFonts && look.codeFontFile ? face(FILE_FAMILY.code, look.codeFontFile) : "",
    `.fmc { font-family: ${[...text, "Helvetica", "Arial", "sans-serif"].join(", ")}; } .fmc .fmc-code { font-family: ${code.join(", ")}; }`,
    LINES,
    colored(theme === "dark" ? DARK : LIGHT),
    theme === "auto" ? `@media screen and (prefers-color-scheme: dark) {${colored(DARK)}}` : "",
  ].join("\n");
  return svg.replace(/^<svg[^>]*viewBox="(\S+) (\S+) (\S+) (\S+)"[^>]*>/, (open, x: string, y: string, w: string, h: string) => `${open}<style>${css}</style><rect class="fmc-paper" x="${x}" y="${y}" width="${w}" height="${h}"/>`);
}
