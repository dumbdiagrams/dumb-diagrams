/**
 * Turn whatever was imported into an icon the diagram can embed. SVG stays vector
 * whenever it can; images are shrunk, trimmed and centred on a square.
 */
import { DIAGRAM_LIMITS, utf8ByteLength } from "@dumb-diagrams/runtime/core";
import { sanitizeSvgResult } from "@dumb-diagrams/runtime/render";
import { err, errAsync, ok, okAsync, Result, ResultAsync } from "neverthrow";

import { cleanSvg, parseSvgDocument, svgSize } from "./svg-cleanup";

export const ICON_INPUT_LIMITS = {
  svgBytes: 2 * 1024 * 1024,
  imageBytes: 5 * 1024 * 1024,
  imagePixels: 40_000_000,
} as const;

/** Largest side of a stored image icon; icons draw at 48px, so this stays sharp in large exports. */
const ICON_SIZES = [256, 192, 128, 96] as const;
const LOW_RESOLUTION = 96;
const WORK_SIDE = 2048;
const SVG_RENDER_SIDE = 512;
const VISIBLE_ALPHA = 8;

export type NormalizedIcon = { svg: string; convertedToPng: boolean; lowResolution: boolean };
export type IconNormalizeError = { message: string };

const fail = (message: string): Result<never, IconNormalizeError> => err({ message });

function usable(svg: string): boolean {
  return utf8ByteLength(svg) <= DIAGRAM_LIMITS.svgBytes && sanitizeSvgResult(svg).isOk();
}

const vector = (svg: string): NormalizedIcon => ({ svg, convertedToPng: false, lowResolution: false });

export function normalizeSvgIcon(source: string): ResultAsync<NormalizedIcon, IconNormalizeError> {
  if (usable(source)) return okAsync(vector(source));
  // Without a DOM there is nothing to repair with; the sanitizer reports why the file is refused.
  if (typeof DOMParser === "undefined") return okAsync(vector(source));
  const cleaned = cleanSvg(source);
  if (cleaned && usable(cleaned)) return okAsync(vector(cleaned));
  const parsed = parseSvgDocument(source);
  if (!parsed) return errAsync({ message: "not a valid SVG" });
  return ResultAsync.fromPromise(drawSvg(parsed), drawFailure).andThen((canvas) =>
    squareImage(canvas, canvas.width, canvas.height).map(({ svg }) => ({
      svg,
      convertedToPng: true,
      lowResolution: false,
    })),
  );
}

export function normalizeImageIcon(image: Blob): ResultAsync<NormalizedIcon, IconNormalizeError> {
  return ResultAsync.fromPromise(
    Promise.resolve().then(() => createImageBitmap(image)),
    (): IconNormalizeError => ({ message: "could not be read" }),
  ).andThen((bitmap) => {
    const { width, height } = bitmap;
    const icon =
      width * height > ICON_INPUT_LIMITS.imagePixels
        ? fail("has too many pixels")
        : squareImage(bitmap, width, height, image.type === "image/jpeg");
    bitmap.close();
    return icon.map(({ svg, side }) => ({ svg, convertedToPng: false, lowResolution: side < LOW_RESOLUTION }));
  });
}

const drawFailure = (): IconNormalizeError => ({ message: "could not be drawn" });

/** Canvas calls throw when a browser refuses the pixels, so keep that a result too. */
function squareImage(source: CanvasImageSource, width: number, height: number, photo = false) {
  return Result.fromThrowable(squareIcon, drawFailure)(source, width, height, photo).andThen((icon) => icon);
}

/** Browsers run no scripts and load nothing external while drawing an SVG as an image. */
async function drawSvg(parsed: Document): Promise<HTMLCanvasElement> {
  const root = parsed.documentElement;
  const size = svgSize(root);
  const scale = size ? SVG_RENDER_SIDE / Math.max(size.width, size.height) : 0;
  const width = size ? Math.max(1, Math.round(size.width * scale)) : SVG_RENDER_SIDE;
  const height = size ? Math.max(1, Math.round(size.height * scale)) : SVG_RENDER_SIDE;
  if (size && !size.hasViewBox) root.setAttribute("viewBox", `0 0 ${size.width} ${size.height}`);
  root.setAttribute("width", String(width));
  root.setAttribute("height", String(height));
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(root))}`;
  await image.decode();
  const canvas = createCanvas(width, height);
  canvas.getContext("2d")?.drawImage(image, 0, 0, width, height);
  return canvas;
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

type Box = { x: number; y: number; width: number; height: number };

function visibleBox({ data, width, height }: ImageData): { box: Box; opaque: boolean } | undefined {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  let opaque = true;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = data[(y * width + x) * 4 + 3]!;
      if (alpha < 255) opaque = false;
      if (alpha <= VISIBLE_ALPHA) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return undefined;
  return { box: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }, opaque };
}

/** Halve until close to the target first: one big downscale step aliases badly. */
function shrink(source: HTMLCanvasElement, box: Box, width: number, height: number): HTMLCanvasElement {
  let current = createCanvas(box.width, box.height);
  current.getContext("2d")?.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
  while (current.width > width * 2 && current.height > height * 2) {
    const half = createCanvas(Math.ceil(current.width / 2), Math.ceil(current.height / 2));
    half.getContext("2d")?.drawImage(current, 0, 0, half.width, half.height);
    current = half;
  }
  return current;
}

/** Trim transparent edges, centre on a square and never enlarge. */
function squareIcon(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  photo: boolean,
): Result<{ svg: string; side: number }, IconNormalizeError> {
  const scale = Math.min(1, WORK_SIDE / Math.max(sourceWidth, sourceHeight));
  const work = createCanvas(
    Math.max(1, Math.round(sourceWidth * scale)),
    Math.max(1, Math.round(sourceHeight * scale)),
  );
  const context = work.getContext("2d", { willReadFrequently: true });
  if (!context) return fail("could not be drawn");
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, work.width, work.height);
  const visible = visibleBox(context.getImageData(0, 0, work.width, work.height));
  if (!visible) return fail("has nothing visible");
  const { box, opaque } = visible;
  const side = Math.max(box.width, box.height);
  for (const size of ICON_SIZES) {
    const target = Math.min(size, side);
    const width = Math.max(1, Math.round((box.width * target) / side));
    const height = Math.max(1, Math.round((box.height * target) / side));
    const output = createCanvas(target, target);
    const drawing = output.getContext("2d");
    if (!drawing) return fail("could not be drawn");
    drawing.imageSmoothingQuality = "high";
    drawing.drawImage(shrink(work, box, width, height), (target - width) / 2, (target - height) / 2, width, height);
    let url = output.toDataURL("image/png");
    // A photo with no transparency is far smaller as the JPEG it came in as.
    if (photo && opaque && width === height) {
      const jpeg = output.toDataURL("image/jpeg", 0.9);
      if (jpeg.length < url.length) url = jpeg;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${target}" height="${target}" viewBox="0 0 ${target} ${target}"><image href="${url}" x="0" y="0" width="${target}" height="${target}"/></svg>`;
    if (utf8ByteLength(svg) <= DIAGRAM_LIMITS.svgBytes) return ok({ svg, side });
  }
  return fail("is too detailed to embed");
}
