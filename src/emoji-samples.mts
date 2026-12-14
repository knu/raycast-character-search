import type { Entry } from "./catalog.mjs";
import type { FontResult } from "./font-coverage.mjs";

const fluent =
  "https://raw.githubusercontent.com/microsoft/fluentui-emoji/1ffb34c752ecf5d402f04cfb4b392c77f57c54bc/assets/";

export type Sample = {
  platform: string;
  source: string;
  urls: string[];
  image?: string;
};

function fluentUrls(name: string) {
  const tone = name.match(
    /: (light|medium-light|medium|medium-dark|dark) skin tone$/,
  );
  const base = name
    .slice(0, tone?.index)
    .toLowerCase()
    .replace(/[:(),]/g, "");
  if (!/^[a-z0-9 -]+$/.test(base)) return [];
  const folder = base[0].toUpperCase() + base.slice(1);
  const file = base.replaceAll(" ", "_") + "_flat";
  const color = tone?.[1] ?? "default";
  const variant = color.replace(/\b\w/g, (c) => c.toUpperCase());
  const paths = [`${variant}/Flat/${file}_${color}.svg`];
  if (!tone) paths.unshift(`Flat/${file}.svg`);
  return paths.map((path) => new URL(folder + "/" + path, fluent).href);
}

export function emojiSamples(entry: Entry, local: FontResult[]): Sample[] {
  if (entry.kind !== "emoji") return [];
  const code = entry.codes.join("-").toLowerCase();
  const imageFor = (name: string) => {
    const glyphs = local.find((font) => font.name === name)?.glyphs;
    if (entry.codes.length === 1 || glyphs?.[0]?.combined)
      return glyphs?.[0]?.image;
  };
  const apple = imageFor("Apple Color Emoji");
  const windows = imageFor("Segoe UI Emoji");
  const android = imageFor("Noto Color Emoji");
  return [
    {
      platform: "iOS / macOS",
      image: apple,
      source: apple
        ? "Apple Color Emoji · Local"
        : "Apple · emoji-datasource-apple 16.0",
      urls: [
        `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@16.0.0/img/apple/64/${code}.png`,
      ],
    },
    {
      platform: "Windows",
      image: windows,
      source: windows
        ? "Segoe UI Emoji · Local"
        : "Microsoft · Fluent Emoji Flat",
      urls: Array.from(
        new Set([
          ...fluentUrls(entry.emojiName ?? entry.name),
          ...fluentUrls(entry.name),
        ]),
      ),
    },
    {
      platform: "Android",
      image: android,
      source: android
        ? "Noto Color Emoji · Local"
        : "Google · emoji-datasource-google 16.0",
      urls: [
        `https://cdn.jsdelivr.net/npm/emoji-datasource-google@16.0.0/img/google/64/${code}.png`,
      ],
    },
  ];
}

export async function fetchSample(sample: Sample, signal: AbortSignal) {
  for (const url of sample.urls) {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    });
    if (response.status === 404) continue;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    const svg = url.endsWith(".svg");
    if (
      svg
        ? !data.toString("utf8", 0, 128).includes("<svg")
        : !data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
    ) {
      throw new Error("Unexpected image format");
    }
    return `data:image/${svg ? "svg+xml" : "png"};base64,${data.toString("base64")}`;
  }
  return null;
}
