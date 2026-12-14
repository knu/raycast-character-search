import {
  Action,
  ActionPanel,
  Cache,
  Color,
  environment,
  Icon,
  List,
} from "@raycast/api";
import { basename, join } from "node:path";
import { useEffect, useMemo, useState } from "react";
import { formatCodePoints, type Entry } from "./catalog.mjs";
import { emojiSamples, fetchSample, type Sample } from "./emoji-samples.mjs";
import {
  emojiFamilies,
  inspectColorEmoji,
  inspectFont,
  localFonts,
  monospaced,
  relevantFont,
  type FontResult,
} from "./font-coverage.mjs";
import {
  cachedWebFont,
  downloadWebFont,
  webFonts,
  type WebFont,
} from "./web-fonts.mjs";

const placeholderTint = { light: "#00000045", dark: "#ffffff45" };
const platforms = new Map([
  ["Apple Color Emoji", "iOS / macOS"],
  ["Segoe UI Emoji", "Windows"],
  ["Noto Color Emoji", "Android"],
]);

function statusPreview(
  status: "missing" | "download" | "Checking…" | "Downloading…",
) {
  const color = environment.theme === "light" ? "#686870" : "#b0b0ba";
  const download = status === "download";
  const loading = status === "Checking…" || status === "Downloading…";
  let title: string = status;
  if (download) title = "Download Font";
  if (status === "missing") title = "No glyph in this font";
  const hint = download ? "Press Space to download and preview this font." : "";
  const icon = download
    ? '<path d="M0 -7V3M-4 -1L0 3L4 -1M-7 3V7H7V3"/>'
    : '<circle r="7"/><path d="M-5 5L5 -5"/>';
  const x = download ? 86 : 74;
  const y = download ? 42 : 56;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="112" viewBox="0 0 280 112" font-family="sans-serif" fill="${color}">
    <g fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" transform="translate(${x} ${y})">
      ${loading ? "" : icon}
    </g>
    <text x="${loading ? 140 : x + 14}" text-anchor="${loading ? "middle" : "start"}" y="${y + 5}" font-size="14" font-weight="${download ? 600 : 400}">${title}</text>
    <text x="140" y="74" text-anchor="middle" font-size="12">${hint}</text>
  </svg>`;
  return `![${[title, hint].filter(Boolean).join(".  ")}](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}

function fontRow(
  result: FontResult,
  entry: Entry,
  source: string,
  download?: () => void,
  loading?: "Checking…" | "Downloading…",
) {
  const { name, file, glyphs, error } = result;
  const present = glyphs?.filter((glyph) => glyph.present).length ?? 0;
  const multiple =
    !glyphs?.[0]?.combined && Array.from(entry.character).length > 1;
  const complete = present === glyphs?.length;
  let status = complete ? "Present" : "Missing";
  if (multiple) status = `${present}/${glyphs?.length} points`;
  if (error) status = "Unavailable";
  if (download) status = error ? "Retry" : "Download";
  if (loading) status = loading;
  const hint = download && statusPreview("download");
  const markdown =
    (loading && statusPreview(loading)) ||
    [hint, error].filter(Boolean).join("\n\n") ||
    glyphs
      ?.map(({ code, image, sample, present }) => {
        const preview = present
          ? "Present without a visible outline"
          : statusPreview("missing");
        return [
          multiple && code,
          image ? `![${name} ${code}](${image})` : preview,
          sample && `![${name} sample](${sample})`,
        ]
          .filter(Boolean)
          .join("\n\n");
      })
      .join("\n\n");
  const first = glyphs?.[0];
  let placeholder = first?.present ? Icon.Minus : Icon.CircleDisabled;
  if (error) placeholder = Icon.Warning;
  if (download || loading) placeholder = Icon.Download;
  return (
    <List.Item
      key={source + name}
      id={source + name}
      title={
        platforms.has(name)
          ? `${platforms.get(name)} · ${name}`
          : `${monospaced.has(name) ? "Ⓜ︎" : "Ⓟ"} ${name}`
      }
      icon={
        first?.image ?? {
          source: placeholder,
          tintColor:
            placeholder === Icon.CircleDisabled || placeholder === Icon.Download
              ? placeholderTint
              : Color.SecondaryText,
        }
      }
      accessories={[
        {
          text: {
            value: status,
            color: complete ? Color.Green : Color.SecondaryText,
          },
        },
      ]}
      detail={
        <List.Item.Detail
          key={source + name}
          isLoading={!!loading}
          markdown={
            multiple && glyphs
              ? "Individual code points only.  Sequence rendering is untested.\n\n" +
                markdown
              : markdown
          }
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label title="Font" text={name} />
              <List.Item.Detail.Metadata.Label
                title="Character"
                text={entry.name}
              />
              <List.Item.Detail.Metadata.Label
                title="Code Point"
                text={formatCodePoints(entry)}
              />
              <List.Item.Detail.Metadata.Label title="Source" text={source} />
              <List.Item.Detail.Metadata.Label title="File" text={file} />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {download && (
            <Action
              title={error ? "Retry Download" : "Download Font"}
              icon={Icon.Download}
              shortcut={{ modifiers: [], key: "space" }}
              onAction={download}
            />
          )}
          <Action.CopyToClipboard
            title="Copy Character"
            content={entry.character}
          />
          <Action.CopyToClipboard title="Copy Font Name" content={name} />
        </ActionPanel>
      }
    />
  );
}

type PreviewProps = { entry: Entry; fill: string };

const previews =
  typeof Cache === "function"
    ? new Cache({ namespace: "emoji-previews" })
    : undefined;

function SampleRow({ sample, entry }: { sample: Sample; entry: Entry }) {
  const key = sample.urls.join("|");
  const [image, setImage] = useState<string | null | undefined>(
    () => sample.image ?? (key ? previews?.get(key) : null),
  );
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    fetchSample(sample, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setImage(result);
        if (result) previews?.set(key, result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [loading, key, sample]);
  let markdown =
    "Press Space to fetch this example.  The image provider receives the emoji identifier.";
  if (failed) markdown = "Could not load this example.  Press Space to retry.";
  if (loading) markdown = statusPreview("Downloading…");
  if (image === null) markdown = "No example available for this emoji.";
  if (image) markdown = `![${sample.platform}](${image})`;
  return (
    <List.Item
      id={sample.platform}
      title={sample.platform}
      icon={
        image ?? {
          source: image === null ? Icon.CircleDisabled : Icon.Download,
          tintColor: placeholderTint,
        }
      }
      accessories={[{ text: "Example" }]}
      detail={
        <List.Item.Detail
          markdown={markdown}
          isLoading={loading}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label
                title="Source"
                text={sample.source}
              />
              <List.Item.Detail.Metadata.Label
                title="Character"
                text={entry.name}
              />
              <List.Item.Detail.Metadata.Label
                title="Code Point"
                text={formatCodePoints(entry)}
              />
              <List.Item.Detail.Metadata.Label
                title="Preview"
                text="Appearance varies by OS version"
              />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {image === undefined && !loading && (
            <Action
              title="Download Example"
              icon={Icon.Download}
              shortcut={{ modifiers: [], key: "space" }}
              onAction={() => setLoading(true)}
            />
          )}
          <Action.CopyToClipboard
            title="Copy Character"
            content={entry.character}
          />
        </ActionPanel>
      }
    />
  );
}

function WebFontRow({ font, entry, fill }: PreviewProps & { font: WebFont }) {
  const [state, setState] = useState<Pick<FontResult, "glyphs" | "error">>({});
  const [phase, setPhase] = useState<"checking" | "idle" | "downloading">(
    "checking",
  );

  useEffect(() => {
    if (phase === "idle") return;
    const controller = new AbortController();
    const { signal } = controller;
    const directory = join(environment.supportPath, "fonts");
    const request =
      phase === "checking"
        ? cachedWebFont(font, directory)
        : downloadWebFont(font, directory, signal);
    request
      .then(async (data) => {
        if (signal.aborted || !data) return;
        const glyphs =
          font.name === "Noto Color Emoji"
            ? await inspectColorEmoji(
                data,
                entry.character,
                environment.assetsPath,
              )
            : inspectFont(data, entry.character, fill);
        if (!signal.aborted) setState({ glyphs });
      })
      .catch((error) => {
        if (!signal.aborted) setState({ error: String(error) });
      })
      .finally(() => {
        if (!signal.aborted) setPhase("idle");
      });
    return () => controller.abort();
  }, [font, entry.character, fill, phase]);

  const loading = (
    {
      checking: "Checking…",
      downloading: "Downloading…",
      idle: undefined,
    } as const
  )[phase];
  const download =
    !loading && !state.glyphs ? () => setPhase("downloading") : undefined;
  return fontRow(
    { name: font.name, file: basename(font.file), ...state },
    entry,
    "Google Fonts",
    download,
    loading,
  );
}

export function CompareFonts({ entry, fill }: PreviewProps) {
  const [local, setLocal] = useState<FontResult[]>();
  const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState("all");
  const loadingLocal = choice !== "web" && !local && !failed;
  useEffect(() => {
    const controller = new AbortController();
    localFonts(entry.character, fill, controller.signal, {
      assets: environment.assetsPath,
    }).then(setLocal, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [entry.character, fill]);

  const samples = useMemo(
    () => emojiSamples(entry, local ?? []),
    [entry, local],
  );
  const groups = [
    { title: "Emoji", mono: true },
    { title: "Monospaced", mono: true },
    { title: "Proportional", mono: false },
  ];
  return (
    <List
      navigationTitle={`Compare Fonts · ${formatCodePoints(entry)}`}
      isShowingDetail
      isLoading={loadingLocal}
      searchBarPlaceholder="Filter fonts by name"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Font source"
          value={choice}
          onChange={setChoice}
        >
          <List.Dropdown.Item title="All Fonts" value="all" />
          {samples.length > 0 && (
            <List.Dropdown.Item title="Platform Examples" value="samples" />
          )}
          <List.Dropdown.Item title="Local Fonts" value="local" />
          <List.Dropdown.Item title="Google Fonts" value="web" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title={failed ? "Could Not Scan Local Fonts" : "No Matching Fonts"}
      />
      {/* Raycast keeps the first selected web row when local rows appear above it. */}
      {!loadingLocal &&
        samples.length > 0 &&
        (choice === "all" || choice === "samples") && (
          <List.Section title="Emoji · Platform Examples">
            {samples.map((sample) => (
              <SampleRow key={sample.platform} sample={sample} entry={entry} />
            ))}
          </List.Section>
        )}
      {!loadingLocal &&
        choice !== "samples" &&
        groups.flatMap(({ title, mono }) => {
          const inGroup = ({ name }: { name: string }) =>
            emojiFamilies.has(name) === (title === "Emoji") &&
            monospaced.has(name) === mono &&
            relevantFont(name, entry.character);
          const installed = (local ?? []).filter(inGroup);
          const web = webFonts.filter(inGroup);
          const checked = installed.filter((result) => result.glyphs);
          const covered = checked.filter((result) =>
            result.glyphs?.every((glyph) => glyph.present),
          );
          return [
            choice !== "web" && installed.length > 0 && (
              <List.Section
                key={title + "Local"}
                title={`${title} · Local Fonts`}
                subtitle={
                  Array.from(entry.character).length === 1
                    ? `${covered.length} of ${checked.length} contain this glyph`
                    : `${installed.length} found`
                }
              >
                {installed.map((result) => fontRow(result, entry, "Local"))}
              </List.Section>
            ),
            choice !== "local" && web.length > 0 && (
              <List.Section
                key={title + "Web"}
                title={`${title} · Google Fonts`}
              >
                {web.map((font) => (
                  <WebFontRow
                    key={font.name}
                    font={font}
                    entry={entry}
                    fill={fill}
                  />
                ))}
              </List.Section>
            ),
          ];
        })}
    </List>
  );
}
