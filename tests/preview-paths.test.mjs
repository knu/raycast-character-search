import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { createPreviewPathLookup } from "../src/preview-paths.mts";

test("bundles outlines for all Han ideographs in the catalog", () => {
  const catalog = JSON.parse(
    gunzipSync(readFileSync(new URL("../assets/catalog.json.gz", import.meta.url))),
  );
  const pathFor = createPreviewPathLookup(
    fileURLToPath(new URL("../assets/han-paths.bin", import.meta.url)),
  );
  for (const [range, name] of catalog.names) {
    if (!/^CJK (?:UNIFIED|COMPATIBILITY) IDEOGRAPH-/.test(name)) continue;
    const [first, last = first] = range.split("..");
    for (let code = parseInt(first, 16); code <= parseInt(last, 16); code++) {
      assert.ok(pathFor(code)?.startsWith("M"), `U+${code.toString(16)}`);
    }
  }
  for (const code of [0x41, 0x2b81f, 0x10ffff]) {
    assert.equal(pathFor(code), undefined);
  }
});

test("bundles kana and symbol outlines for offline previews", () => {
  const pathFor = createPreviewPathLookup(
    fileURLToPath(new URL("../assets/kana-symbol-paths.bin", import.meta.url)),
  );
  for (let code = 0x1b000; code <= 0x1b0ff; code++) {
    assert.ok(pathFor(code)?.startsWith("M"), `U+${code.toString(16)}`);
  }
  for (const code of [0x1b000, 0x1b001, 0x1b123, 0x1d109, 0x1d250, 0x1fa00, 0x1fb00, 0x1cc00, 0x2192, 0x2200]) {
    assert.ok(pathFor(code)?.startsWith("M"), `U+${code.toString(16)}`);
  }
  for (const code of [0x41, 0x2800, 0x3000, 0x1f600]) {
    assert.equal(pathFor(code), undefined);
  }
});
