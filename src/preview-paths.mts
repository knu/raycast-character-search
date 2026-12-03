import { closeSync, openSync, readSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";

type PreviewPage = Partial<Record<number, string>>;

export function createPreviewPathLookup(assetPath: string) {
  const pages = new Map<number, PreviewPage>();

  function readPage(page: number): PreviewPage {
    const file = openSync(assetPath, "r");
    try {
      // Consecutive offsets delimit the compressed paths for one Unicode page.
      const offsets = Buffer.alloc(8);
      if (readSync(file, offsets, 0, offsets.length, page * 4) !== offsets.length)
        throw new Error("Incomplete glyph preview index");
      const start = offsets.readUInt32LE(0);
      const length = offsets.readUInt32LE(4) - start;
      if (!length) return {};
      const data = Buffer.alloc(length);
      if (readSync(file, data, 0, length, start) !== length)
        throw new Error("Incomplete glyph preview page");
      return JSON.parse(
        brotliDecompressSync(data).toString("ascii"),
      ) as PreviewPage;
    } finally {
      closeSync(file);
    }
  }

  return (codePoint: number): string | undefined => {
    const page = codePoint >>> 8;
    const paths = pages.get(page) ?? readPage(page);
    pages.delete(page);
    pages.set(page, paths);
    if (pages.size > 16) pages.delete(pages.keys().next().value!);
    return paths[codePoint & 0xff];
  };
}
