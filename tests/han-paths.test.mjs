import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { createHanPathLookup } from "../src/han-paths.mts";

test("bundles outlines for all Han ideographs in the catalog", () => {
  const catalog = JSON.parse(
    gunzipSync(readFileSync(new URL("../assets/catalog.json.gz", import.meta.url))),
  );
  const pathFor = createHanPathLookup(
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
