import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const revision = "a3ce071dcb9e6fee84b92523b8064a9eee8742ad";
export type WebFont = {
  name: string;
  file: string;
  sha256: string;
  url?: string;
};

export const webFonts: WebFont[] = [
  {
    name: "Noto Color Emoji",
    file: "NotoColorEmoji.ttf",
    url: "https://raw.githubusercontent.com/googlefonts/noto-emoji/v2.051/fonts/NotoColorEmoji.ttf",
    sha256: "72a635cb3d2f3524c51620cdde406b217204e8a6a06c6a096ff8ed4b5fd6e27b",
  },
  {
    name: "Noto Emoji",
    file: "notoemoji/NotoEmoji[wght].ttf",
    sha256: "de6c18832938afc99caf132b39d6a30a19bac7f2e812e28db2535b4608d27551",
  },
  {
    name: "Fira Code",
    file: "firacode/FiraCode[wght].ttf",
    sha256: "9335b082b3c7850d98a64b584f3417f65355f3471278bb5eeb8c6c0e8657aeeb",
  },
  {
    name: "JetBrains Mono",
    file: "jetbrainsmono/JetBrainsMono[wght].ttf",
    sha256: "48715a42ec242c21e9f02692891e147d022299a52e48d5e413e1a942193ffeda",
  },
  {
    name: "Roboto Mono",
    file: "robotomono/RobotoMono[wght].ttf",
    sha256: "66a80e79d17e4c7cabd162e2916578a4cc08fd19eef6e2a643305eae9c567b2b",
  },
  {
    name: "Source Code Pro",
    file: "sourcecodepro/SourceCodePro[wght].ttf",
    sha256: "b400fc584e10aff25d0e775ce181b4fc1c5ea1b5dc37b81aeb2084375b945790",
  },
  {
    name: "Inter",
    file: "inter/Inter[opsz,wght].ttf",
    sha256: "29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031",
  },
  {
    name: "Roboto",
    file: "roboto/Roboto[wdth,wght].ttf",
    sha256: "d7598e12c5dbef095ff8272cfc55da0250bd07fbdecbac8a530b9b277872a134",
  },
  {
    name: "Montserrat",
    file: "montserrat/Montserrat[wght].ttf",
    sha256: "0f7b311b2f3279e4eef9b2f968bcdbab6e28f4daeb1f049f4f278a902bcd82f7",
  },
  {
    name: "Lato",
    file: "lato/Lato-Regular.ttf",
    sha256: "d636e4683231f931eda222d588e944d082bfd3bdba02f928bee461c0f185b251",
  },
  {
    name: "Open Sans",
    file: "opensans/OpenSans[wdth,wght].ttf",
    sha256: "36643644f318a812aab2d2ed3bb98f8cf0872527f835fe9398d95fe6b9adb878",
  },
  {
    name: "Poppins",
    file: "poppins/Poppins-Regular.ttf",
    sha256: "7e65201e9b79159e2300267cc885e16c8dcef2424cdfa09a29bfb0980a94a7ba",
  },
  {
    name: "Noto Sans Math",
    file: "notosansmath/NotoSansMath-Regular.ttf",
    sha256: "3f495fe933c06786e4d5f6d86b8ee70b6753a68ee3b9d87528726de0f6e2c47d",
  },
  {
    name: "Noto Sans Symbols",
    file: "notosanssymbols/NotoSansSymbols[wght].ttf",
    sha256: "f7e7e04b4a24b6c78893d50cbfd2b2f6cae49617ab047bfef668d252adb128f7",
  },
  {
    name: "Noto Sans Symbols 2",
    file: "notosanssymbols2/NotoSansSymbols2-Regular.ttf",
    sha256: "7d5fb73b7ca67a6798101741f5d280a3d016a56a197afcd4199dbb57b4b82a21",
  },
  {
    name: "Noto Sans JP",
    file: "notosansjp/NotoSansJP[wght].ttf",
    sha256: "c2f3b4d463500a2ddcd3849cded1fceeb9fd6d1c32e6cbecd568453ba50fc68f",
  },
];

function verified(font: WebFont, data: Buffer) {
  return createHash("sha256").update(data).digest("hex") === font.sha256;
}

export async function cachedWebFont(font: WebFont, directory: string) {
  try {
    const cached = await readFile(join(directory, font.sha256 + ".ttf"));
    if (verified(font, cached)) return cached;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function downloadWebFont(
  font: WebFont,
  directory: string,
  signal: AbortSignal,
) {
  const path = join(directory, font.sha256 + ".ttf");
  const response = await fetch(
    font.url ??
      `https://raw.githubusercontent.com/google/fonts/${revision}/ofl/${font.file}`,
    { signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]) },
  );
  if (!response.ok)
    throw new Error(`Google Fonts returned HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (!verified(font, data)) throw new Error("Font checksum mismatch");

  await mkdir(directory, { recursive: true });
  const temporary = path + "." + randomUUID();
  try {
    await writeFile(temporary, data);
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
  return data;
}
