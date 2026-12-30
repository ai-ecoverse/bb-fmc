// A font from a file on bb's machine: read for the page, and measured for `bb fmc`.
import { readFile, stat } from "node:fs/promises";
import { create, type Font } from "fontkit";
import type { Measure } from "./fmc.js";
import { measuredBy, textWidth } from "./fmc.js";
import { fontsOf, type FontFile, type Look } from "./look";

const MOST = 4 * 1024 * 1024;
const STARTS: [string, string][] = [["774f4632", "font/woff2"], ["774f4646", "font/woff"], ["00010000", "font/ttf"], ["74727565", "font/ttf"], ["4f54544f", "font/otf"]];

/** Told by its first bytes, so that nothing but a font is ever handed to the page. */
export async function readFont(path: string): Promise<FontFile | null> {
  if (path.trim() === "") return null;
  const { size } = await stat(path.trim());
  if (size > MOST) throw new Error(`${path} is larger than 4 MB.`);
  const bytes = await readFile(path.trim());
  const mime = STARTS.find(([start]) => bytes.subarray(0, 4).toString("hex") === start)?.[1];
  if (mime === undefined) throw new Error(`${path} is not a WOFF2, WOFF, TTF or OTF font.`);
  return { mime, base64: bytes.toString("base64") };
}

const fontIn = (file: FontFile | null): Font | null => {
  if (file === null) return null;
  const font = create(Buffer.from(file.base64, "base64"));
  return "layout" in font ? font : null;
};

/** Widths where there is no page: from the file, else a guess with some room, as the font isn't known here. */
export function measureWith(look: Look, own: string): Measure | null {
  const { text, ownText } = fontsOf(look, own);
  const [font, code] = [ownText ? null : fontIn(look.fontFile), fontIn(look.codeFontFile)];
  const room = text.length > 0 ? 1.08 : 1;
  if (font === null && code === null && room === 1) return null;
  return (string, size, mono, bold) => {
    const known = mono ? code : font;
    if (known !== null) return (known.layout(string).advanceWidth / known.unitsPerEm) * size * (bold && !mono ? 1.12 : 1);
    return measuredBy(null, () => textWidth(string, size, mono, bold)) * (mono ? 1 : room);
  };
}
