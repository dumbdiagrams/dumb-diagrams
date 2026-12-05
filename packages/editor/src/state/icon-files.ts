import { cleanName, EXPORT_ROOT, shortName, type IconRejection, type NewIcon } from "../model/custom-library";
import { ResultAsync } from "neverthrow";
import { ICON_INPUT_LIMITS, normalizeImageIcon, normalizeSvgIcon } from "./icon-normalize";

const RASTER = /\.(png|jpe?g|webp)$/i;
const SVG = /\.svg$/i;
const MiB = 1024 * 1024;

export const ICON_ACCEPT = ".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp";

export function isIconFile(file: File): boolean {
  return SVG.test(file.name) || RASTER.test(file.name);
}

export type ReadIcons = {
  icons: NewIcon[];
  rejected: IconRejection[];
  /** SVGs that could not stay vector. */
  converted: string[];
  lowResolution: string[];
};

/** The directory an icon sits in; the root of our own export holds the unfiled ones. */
function folderOf(file: File): string | undefined {
  const parts = file.webkitRelativePath?.split("/") ?? [];
  if (parts.length < 2 || (parts.length === 2 && parts[0] === EXPORT_ROOT)) return undefined;
  return parts.at(-2);
}

function normalizeFile(file: File) {
  if (RASTER.test(file.name)) return normalizeImageIcon(file);
  return ResultAsync.fromPromise(
    Promise.resolve().then(() => file.text()),
    () => ({ message: "could not be read" }),
  ).andThen(normalizeSvgIcon);
}

/**
 * Turn picked or dropped files into icons. Other files are ignored, so a whole
 * folder can be imported as is.
 */
export async function readIconFiles(files: readonly File[]): Promise<ReadIcons> {
  const result: ReadIcons = { icons: [], rejected: [], converted: [], lowResolution: [] };
  const sorted = files
    .filter((file) => isIconFile(file) && !file.name.startsWith("."))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const file of sorted) {
    const limit = RASTER.test(file.name) ? ICON_INPUT_LIMITS.imageBytes : ICON_INPUT_LIMITS.svgBytes;
    if (file.size > limit) {
      result.rejected.push({ name: file.name, message: `larger than ${limit / MiB} MiB` });
      continue;
    }
    // One at a time: decoding many large images at once can exhaust memory.
    const normalized = await normalizeFile(file);
    if (normalized.isErr()) {
      result.rejected.push({ name: file.name, message: normalized.error.message });
      continue;
    }
    const name = cleanName(file.name.replace(SVG, "").replace(RASTER, "")) || "Icon";
    const folder = folderOf(file);
    const { svg, convertedToPng, lowResolution } = normalized.value;
    if (convertedToPng) result.converted.push(name);
    if (lowResolution) result.lowResolution.push(name);
    result.icons.push(folder ? { name, svg, folder } : { name, svg });
  }
  return result;
}

function listed(names: readonly string[]): string {
  const shown = names
    .slice(0, 2)
    .map((name) => shortName(name))
    .join(", ");
  return names.length > 2 ? `${shown} and ${names.length - 2} more` : shown;
}

/** What changed on the way in, so nobody is surprised by a soft icon. */
export function describeChanges({ converted, lowResolution }: ReadIcons): string[] {
  return [
    converted.length ? `converted to PNG: ${listed(converted)}` : "",
    lowResolution.length ? `may look blurry (under 96px): ${listed(lowResolution)}` : "",
  ].filter(Boolean);
}

export function describeRejected(rejected: readonly IconRejection[]): string {
  const shown = rejected.slice(0, 2).map((item) => `${shortName(item.name)} (${item.message})`);
  const more = rejected.length - shown.length;
  return `${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}
