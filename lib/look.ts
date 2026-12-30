// How diagrams look: their fonts, and the theme of saved pictures.
import { z } from "zod";

export const THEMES = ["auto", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

const file = z.object({ mime: z.string(), base64: z.string() }).strict().nullable();
export const lookSchema = z
  .object({ font: z.string(), codeFont: z.string(), fontFile: file, codeFontFile: file, savedTheme: z.enum(THEMES), embedFonts: z.boolean() })
  .strict();
export type Look = z.infer<typeof lookSchema>;
export type FontFile = NonNullable<Look["fontFile"]>;

export const PLAIN: Look = { font: "", codeFont: "", fontFile: null, codeFontFile: null, savedTheme: "auto", embedFonts: false };

/** What the fonts of the files in the settings are called in CSS. */
export const FILE_FAMILY = { text: "FMC Text", code: "FMC Code" } as const;
const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-(serif|sans-serif|monospace|rounded))$/i;

/** A list of font names as CSS. What is no name is left out, so it can't be anything else in a stylesheet. */
export function families(names: string): string[] {
  return names
    .split(",")
    .map((name) => name.trim().replace(/^["']|["']$/g, "").trim())
    .filter((name) => /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,60}$/u.test(name))
    .map((name) => (GENERIC.test(name) ? name.toLowerCase() : `'${name}'`));
}

/** The fonts of a diagram: its own, else the file's, else the ones named in the settings, else none. */
export function fontsOf(look: Look, own: string): { text: string[]; code: string[]; ownText: boolean } {
  const asked = families(own);
  return {
    ownText: asked.length > 0,
    text: [...asked, ...(look.fontFile ? [`'${FILE_FAMILY.text}'`] : []), ...families(look.font)],
    code: [...(look.codeFontFile ? [`'${FILE_FAMILY.code}'`] : []), ...families(look.codeFont), "ui-monospace", "Menlo", "Consolas", "monospace"],
  };
}
