import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { emojiSamples, fetchSample } from "../src/emoji-samples.mts";
import { inspectFont, localFonts } from "../src/font-coverage.mts";
import { cachedWebFont, downloadWebFont } from "../src/web-fonts.mts";

async function scratch(t) {
  await mkdir(".tmp", { recursive: true });
  const directory = await mkdtemp(".tmp/fonts-");
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

const example = [
  "/System/Library/Fonts/Menlo.ttc",
  "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
].find((file) => existsSync(file));

test(
  "distinguishes outlines, blanks and missing glyphs without fallback",
  {
    skip: !example,
  },
  async () => {
    const glyphs = inspectFont(
      await readFile(example),
      "∅⊘☒⧄ \u{10ffff}",
      "#fff",
    );
    assert.deepEqual(
      glyphs.map((glyph) => glyph.present),
      [true, true, true, false, true, false],
    );
    for (const glyph of glyphs.slice(0, 3)) {
      const svg = Buffer.from(glyph.image.split(",")[1], "base64").toString();
      assert.match(svg, /<path .*d="M/);
      assert.doesNotMatch(svg, /<text|NaN|Infinity/);
    }
    for (const glyph of glyphs.slice(3)) assert.equal(glyph.image, undefined);
    assert.equal(glyphs.at(-1).code, "U+10FFFF");
  },
);

test(
  "shows a same-font sample only for a supported single character",
  {
    skip: !example,
  },
  async () => {
    const data = await readFile(example);
    const [symbol] = inspectFont(data, "∅", "#fff");
    const [other] = inspectFont(data, "⊘", "#fff");
    assert.ok(symbol.sample);
    assert.notEqual(symbol.sample, other.sample);
    assert.equal(inspectFont(data, "⧄", "#fff")[0].sample, undefined);
    assert.equal(inspectFont(data, "∅⊘", "#fff")[0].sample, undefined);
  },
);

const appleEmoji = "/System/Library/Fonts/Apple Color Emoji.ttc";
test(
  "reads color emoji and shapes sequences before checking components",
  {
    skip: !existsSync(appleEmoji),
  },
  async () => {
    const data = await readFile(appleEmoji);
    const inspect = (character) => inspectFont(data, character, "#fff");
    assert.match(inspect("😀")[0].image, /^data:image\/png;base64,iVBOR/);
    const sequence = inspect("👩‍💻");
    assert.equal(sequence.length, 1);
    assert.equal(sequence[0].combined, true);
    assert.match(sequence[0].image, /^data:image\/png;/);
    assert.equal(inspect("∅")[0].present, false);
  },
);

const segoe = "/usr/share/fonts/truetype/msttcorefonts/seguiemj.ttf";
test(
  "retains the color layers of Segoe UI Emoji",
  { skip: !existsSync(segoe) },
  async () => {
    const [face] = inspectFont(await readFile(segoe), "😀", "#fff");
    const svg = Buffer.from(face.image.split(",")[1], "base64").toString();
    assert.ok(new Set(svg.match(/rgb\([^)]+\)/g)).size > 1);
    assert.doesNotMatch(svg, /NaN|Infinity/);
  },
);

test("reports unreadable fonts separately and skips unrelated faces", async (t) => {
  const root = await scratch(t);
  await writeFile(join(root, "FiraCode-Regular.ttf"), "invalid");
  await writeFile(join(root, "Menlo-Bold.ttf"), "invalid");
  const results = await localFonts("A", "#000", new AbortController().signal, {
    roots: [root],
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].name, "Fira Code");
  assert.ok(results[0].error);
  assert.equal(results[0].glyphs, undefined);
});

test("verifies downloads and cached files before using them", async (t) => {
  const root = await scratch(t);
  const bytes = Buffer.from("font data");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const signal = new AbortController().signal;
  const font = { file: "example.ttf", sha256 };
  const load = () => downloadWebFont(font, root, signal);
  const request = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(bytes),
  );
  assert.equal(await cachedWebFont(font, root), undefined);
  assert.equal(request.mock.callCount(), 0);
  assert.deepEqual(await load(), bytes);
  assert.deepEqual(await cachedWebFont(font, root), bytes);
  assert.equal(request.mock.callCount(), 1);
  await writeFile(join(root, sha256 + ".ttf"), "corrupt");
  assert.equal(await cachedWebFont(font, root), undefined);
  request.mock.mockImplementationOnce(async () => new Response("wrong file"));
  await assert.rejects(load(), /checksum/);
  assert.deepEqual(await load(), bytes);
  assert.equal(request.mock.callCount(), 3);
});

test("uses complete local emoji, never a single component as an OS example", () => {
  const entry = {
    kind: "emoji",
    codes: ["1F469", "200D", "1F4BB"],
    name: "woman technologist",
  };
  const samples = emojiSamples(entry, [
    { name: "Apple Color Emoji", glyphs: [{ image: "whole", combined: true }] },
    { name: "Segoe UI Emoji", glyphs: [{ image: "component" }] },
  ]);
  assert.equal(samples[0].image, "whole");
  assert.equal(samples[1].image, undefined);
  assert.match(
    samples[1].urls[1],
    /Woman%20technologist\/Default\/Flat\/woman_technologist_flat_default.svg$/,
  );
  assert.match(samples[2].urls[0], /1f469-200d-1f4bb.png$/);
  assert.deepEqual(emojiSamples({ kind: "unicode" }, []), []);
});

test("does not substitute another skin tone when the requested example is absent", async (t) => {
  const [, windows] = emojiSamples(
    {
      kind: "emoji",
      codes: ["1F44D", "1F3FD"],
      name: "thumbs up: medium skin tone",
    },
    [],
  );
  const request = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 404 }),
  );
  assert.equal(await fetchSample(windows, new AbortController().signal), null);
  assert.equal(request.mock.callCount(), 1);
  assert.match(
    request.mock.calls[0].arguments[0],
    /thumbs_up_flat_medium.svg$/,
  );
});
