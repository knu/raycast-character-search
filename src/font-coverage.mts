import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { create, type Font, type Glyph } from "fontkit";

export const emojiFamilies = new Set([
  "Apple Color Emoji",
  "Segoe UI Emoji",
  "Noto Emoji",
  "Noto Color Emoji",
]);

export function relevantFont(name: string, character: string) {
  // Avoid reading the large Apple bitmap collection for ordinary text.
  return (
    !emojiFamilies.has(name) ||
    /[\p{Emoji}\p{Extended_Pictographic}]/u.test(character)
  );
}

export const monospaced = new Set([
  ...emojiFamilies,
  "Moralerspace Argon HW",
  "Moralerspace 3 Argon HW",
  "Monaspace Argon NF",
  "HackGen Console",
  "Menlo",
  "DejaVu Sans Mono",
  "JetBrains Mono",
  "Fira Code",
  "SF Mono",
  "Monaco",
  "Andale Mono",
  "Consolas",
  "Courier New",
  "Cascadia Code",
  "Cascadia Mono",
  "Source Code Pro",
  "Inconsolata",
  "Roboto Mono",
  "Droid Sans Mono",
  "Liberation Mono",
  "Ubuntu Mono",
  "SauceCodePro Nerd Font Mono",
  "Lucida Console",
  "MS Gothic",
]);

const families = [
  ...monospaced,
  "Aptos",
  "Aptos Display",
  "Calibri",
  "Cambria",
  "Candara",
  "Corbel",
  "Century Gothic",
  "Franklin Gothic Book",
  "Segoe UI",
  "Helvetica",
  "Helvetica Neue",
  "Arial",
  "Avenir",
  "Avenir Next",
  "Futura",
  "Gill Sans",
  "Verdana",
  "Tahoma",
  "Trebuchet MS",
  "Georgia",
  "Times New Roman",
  "Palatino",
  "Baskerville",
  "Optima",
  "Inter",
  "Roboto",
  "Open Sans",
  "Montserrat",
  "Lato",
  "Poppins",
  "Hiragino Sans W3",
  "Hiragino Mincho ProN",
  "Yu Gothic",
  "Meiryo",
  "Noto Sans JP",
  "Apple Symbols",
  "Noto Sans Math",
  "Noto Sans Symbols",
  "Noto Sans Symbols 2",
];

const aliases = new Map([
  ["seguiemj", "Segoe UI Emoji"],
  ["consola", "Consolas"],
  ["cour", "Courier New"],
  ["ubuntumonor", "Ubuntu Mono"],
  ["yugothr", "Yu Gothic"],
  ["trebuc", "Trebuchet MS"],
  ["ヒラギノ明朝pron", "Hiragino Mincho ProN"],
  ["ヒラギノ角ゴシックw3", "Hiragino Sans W3"],
]);

function familyKey(name: string) {
  return name.normalize("NFC").toLowerCase().replace(/[ _-]/g, "");
}

for (const family of families) aliases.set(familyKey(family), family);

const home = homedir();
const directories =
  process.platform === "darwin"
    ? [
        join(home, "Library/Fonts"),
        "/Library/Fonts",
        "/System/Library/Fonts",
        "/System/Applications/Utilities/Terminal.app/Contents/Resources/Fonts",
        "/Applications/Microsoft PowerPoint.app/Contents/Resources/DFonts",
      ]
    : [
        join(process.env.XDG_DATA_HOME || join(home, ".local/share"), "fonts"),
        join(home, ".fonts"),
        "/usr/local/share/fonts",
        "/usr/share/fonts",
      ];

export type FontResult = {
  name: string;
  file: string;
  glyphs?: {
    code: string;
    image?: string;
    sample?: string;
    combined?: boolean;
    present: boolean;
  }[];
  error?: string;
};

function svgImage(width: number, height: number, fill: string, path: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path fill="${fill}" d="${path}"/></svg>`;
  return "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
}

function sampleLine(font: Font, glyph: Glyph, fill: string) {
  const [upper, lower, zero, one] = Array.from("Aa01", (char) =>
    font.glyphForCodePoint(char.codePointAt(0)!),
  );
  const line = [upper, lower, glyph, zero, one];
  if (line.some((item) => !item.id || !item.path.commands.length)) return;
  const width = line.reduce((sum, item) => sum + item.advanceWidth, 0);
  const top = Math.max(font.ascent, glyph.bbox.maxY);
  const bottom = Math.min(font.descent, glyph.bbox.minY);
  const scale = Math.min(208 / width, 60 / (top - bottom));
  const baseline = 32 + ((top + bottom) * scale) / 2;
  let x = (224 - width * scale) / 2;
  const paths = line.map((item) => {
    const path = item.path.transform(scale, 0, 0, -scale, x, baseline);
    x += item.advanceWidth * scale;
    return path.toSVG();
  });
  return svgImage(224, 64, fill, paths.join(""));
}

// Fontkit exposes this method only on SBIX glyphs.
function bitmapFor(glyph: Glyph): { type: string; data: Uint8Array } | null {
  if ("getImageForSize" in glyph && typeof glyph.getImageForSize === "function")
    return glyph.getImageForSize(112);
  return null;
}

function bitmapImage(
  font: Font,
  bitmap: NonNullable<ReturnType<typeof bitmapFor>>,
) {
  const flip = bitmap.type === "flip";
  const original =
    flip || bitmap.type === "dupe"
      ? bitmapFor(font.getGlyph(Buffer.from(bitmap.data).readUInt16BE()))
      : bitmap;
  if (original?.type !== "png ") return;
  const png =
    "data:image/png;base64," + Buffer.from(original.data).toString("base64");
  if (!flip) return png;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="112" height="112"><image width="112" height="112" transform="translate(112 0) scale(-1 1)" xlink:href="${png}"/></svg>`;
  return "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
}

function codeLabel(text: string) {
  return Array.from(
    text,
    (scalar) =>
      "U+" + scalar.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0"),
  ).join(" ");
}

export async function inspectColorEmoji(
  data: Buffer,
  character: string,
  assets: string,
) {
  const url = pathToFileURL(join(assets, "harfbuzz/index.mjs"));
  const hb: typeof import("harfbuzzjs") = await import(url.href);
  const font = new hb.Font(new hb.Face(new hb.Blob(data)));
  if (!font.face.hasColorPng()) throw new Error("No embedded PNG glyphs");
  function preview(text: string) {
    const buffer = new hb.Buffer();
    buffer.addText(text);
    buffer.guessSegmentProperties();
    hb.shape(font, buffer);
    const glyphs = buffer.getGlyphInfos();
    const id = glyphs.length === 1 && glyphs[0].codepoint;
    const png = id && font.getGlyphColorPng(id);
    return {
      code: codeLabel(text),
      present: !!png,
      combined: !!png && Array.from(text).length > 1,
      image: png
        ? "data:image/png;base64," + Buffer.from(png).toString("base64")
        : undefined,
    };
  }
  const result = preview(character);
  if (result.present || Array.from(character).length === 1) return [result];
  return Array.from(new Set(character), preview);
}

export function inspectFont(data: Buffer, character: string, fill: string) {
  const source = create(data);
  const faces = "fonts" in source ? source.fonts : [source];
  // Avenir Next labels several weights, including DemiBold, as "Regular".
  const face =
    faces.find((candidate) => candidate.postscriptName?.endsWith("-Regular")) ??
    faces[0];
  const font = face.variationAxes.wght
    ? face.getVariation({ wght: 400 })
    : face;
  const emoji = font.familyName !== null && emojiFamilies.has(font.familyName);
  const combined =
    emoji && Array.from(character).length > 1
      ? font.layout(character).glyphs
      : [];
  const singleGlyph = combined.length === 1 && combined[0].id !== 0;
  const parts = singleGlyph ? [character] : Array.from(new Set(character));
  return parts.map((part) => {
    const code = codeLabel(part);
    const glyph = singleGlyph
      ? combined[0]
      : font.glyphForCodePoint(part.codePointAt(0)!);
    if (!glyph.id) return { code, present: false };
    if ("getImageForSize" in glyph) {
      const bitmap = bitmapFor(glyph);
      if (!bitmap) return { code, present: false };
      return {
        code,
        present: true,
        combined: singleGlyph,
        image: bitmapImage(font, bitmap),
      };
    }
    const layers = glyph.layers;
    if (!layers?.length && !glyph.path.commands.length)
      return { code, present: true };
    const { minX, minY, maxX, maxY } = glyph.bbox;
    const size =
      Math.max(maxX - minX, maxY - minY, font.unitsPerEm * 0.75) * 1.2;
    const scale = 112 / size;
    const x = 56 - ((minX + maxX) * scale) / 2;
    const y = 56 + ((minY + maxY) * scale) / 2;
    if (layers?.length) {
      const paths = layers.map(({ glyph: layer, color }) => {
        const path = layer.path.transform(scale, 0, 0, -scale, x, y);
        const ink = color
          ? `rgb(${color.red},${color.green},${color.blue})`
          : fill;
        return `<path fill="${ink}" fill-opacity="${(color?.alpha ?? 255) / 255}" d="${path.toSVG()}"/>`;
      });
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112" viewBox="0 0 112 112">${paths.join("")}</svg>`;
      return {
        code,
        present: true,
        combined: singleGlyph,
        image:
          "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"),
      };
    }
    const path = glyph.path.transform(scale, 0, 0, -scale, x, y);
    return {
      code,
      present: true,
      combined: singleGlyph,
      image: svgImage(112, 112, fill, path.toSVG()),
      sample:
        !emoji && part === character
          ? sampleLine(font, glyph, fill)
          : undefined,
    };
  });
}

export async function localFonts(
  character: string,
  fill: string,
  signal: AbortSignal,
  {
    roots = directories,
    assets = "assets",
  }: { roots?: string[]; assets?: string } = {},
) {
  const files = new Map<string, string>();
  for (const root of roots) {
    const paths = await readdir(root, { recursive: true }).catch((error) => {
      if (["ENOENT", "EACCES", "EPERM"].includes(error.code)) return [];
      throw error;
    });
    for (const path of paths.sort()) {
      const file = basename(path);
      if (!/\.(ttf|otf|ttc)$/i.test(file)) continue;
      const key = familyKey(file.slice(0, -4)).replace(
        /(regular|variablefontwght|\[(?:opsz,|wdth,)?wght\])$/,
        "",
      );
      const family = aliases.get(key);
      if (family && !files.has(family)) files.set(family, join(root, path));
    }
  }

  const results: FontResult[] = [];
  for (const name of families) {
    signal.throwIfAborted();
    const path = files.get(name);
    if (!path || !relevantFont(name, character)) continue;
    const file = basename(path);
    try {
      const data = await readFile(path);
      const glyphs =
        name === "Noto Color Emoji"
          ? await inspectColorEmoji(data, character, assets)
          : inspectFont(data, character, fill);
      results.push({ name, file, glyphs });
    } catch {
      results.push({ name, file, error: "Could not read this font" });
    }
  }
  return results;
}
