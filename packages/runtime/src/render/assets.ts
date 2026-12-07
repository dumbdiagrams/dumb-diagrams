import { getCatalogEntry, getCatalogEntryByBrowserPath } from "../catalog/index.js";
import { errAsync, okAsync, ResultAsync } from "neverthrow";

import type { DiagramDocument } from "../core/index.js";

import { sanitizeSvgResult, type SanitizedSvg } from "./sanitize-svg.js";

export function resolveResourceIcon(
  doc: DiagramDocument,
  resourceType: string,
  props: Record<string, unknown>,
): {
  kind: "catalog" | "asset" | "none";
  href?: string;
  assetId?: string;
  content?: string;
} {
  const assetId = props.iconAsset as string | undefined;
  if (assetId) {
    const asset = doc.assets?.find((candidate) => candidate.id === assetId);
    if (asset) return { kind: "asset", assetId, content: asset.content };
  }
  const entry = getCatalogEntry(resourceType);
  if (entry) return { kind: "catalog", href: entry.browserPath };
  return { kind: "none" };
}

export function embedAssetsInSvg(svg: string, doc: DiagramDocument): string {
  if (!doc.assets?.length) return svg;
  // compileDiagram rejects unsafe assets first; direct renderSvg callers get them omitted, never embedded.
  const defs = doc.assets
    .flatMap((asset) =>
      sanitizeSvgResult(asset.content).match(
        (sanitized) => [assetSymbol(asset.id, sanitized)],
        () => [],
      ),
    )
    .join("\n");
  return svg.replace("<defs>", `<defs>\n${defs}\n`);
}

export interface PortableSvgOptions {
  /** Typed loader used by the CLI or a static export worker. */
  loadCatalogSvg?: (browserPath: string) => ResultAsync<string, PortableSvgError>;
}

export type PortableSvgError = {
  readonly code: "catalog-loader-required" | "catalog-icon-load-failed" | "catalog-icon-unsafe";
  readonly message: string;
  readonly browserPath: string;
  readonly cause?: unknown;
};

/** Replace catalog image hrefs with data URLs for portable exports. */
export function inlineCatalogIcons(
  svg: string,
  options: PortableSvgOptions = {},
): ResultAsync<string, PortableSvgError> {
  const baseUrl = typeof document !== "undefined" ? document.baseURI : undefined;
  const hrefs = [
    ...new Set(
      [...svg.matchAll(/<image\b[^>]*\bhref="([^"]+)"[^>]*\/?>(?:<\/image>)?/gi)]
        .map((match) => match[1]!)
        .filter((href) => !href.startsWith("data:")),
    ),
  ];
  const icons = hrefs.flatMap((href) => {
    const entry = getCatalogEntryByBrowserPath(browserPathFromHref(href));
    return entry ? [{ href, browserPath: entry.browserPath }] : [];
  });
  return ResultAsync.combine(
    icons.map(({ href, browserPath }) => {
      if (!options.loadCatalogSvg && (!baseUrl || typeof fetch === "undefined")) {
        return errAsync<[string, string], PortableSvgError>({
          code: "catalog-loader-required",
          message: `Catalog icon loader required for ${browserPath}; pass loadCatalogSvg when exporting outside a browser`,
          browserPath,
        });
      }
      return loadCatalogIcon(browserPath, options, baseUrl).andThen((content) => {
        const unsafe = unsafeIconReason(content);
        return unsafe
          ? errAsync<[string, string], PortableSvgError>({ code: "catalog-icon-unsafe", message: unsafe, browserPath })
          : okAsync<[string, string], PortableSvgError>([
              href,
              `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`,
            ]);
      });
    }),
  ).map((replacements) => {
    let output = svg;
    for (const [href, replacement] of replacements) {
      output = output.split(`href="${href}"`).join(`href="${replacement}"`);
    }
    return output;
  });
}

function loadCatalogIcon(
  browserPath: string,
  options: PortableSvgOptions,
  baseUrl: string | undefined,
): ResultAsync<string, PortableSvgError> {
  const loadError = (cause: unknown): PortableSvgError => ({
    code: "catalog-icon-load-failed",
    message: cause instanceof Error ? cause.message : `Unable to load catalog icon ${browserPath}`,
    browserPath,
    cause,
  });
  const customLoader = options.loadCatalogSvg;
  if (customLoader) {
    return ResultAsync.fromPromise(
      Promise.resolve().then(() => customLoader(browserPath)),
      loadError,
    ).andThen((result) => result);
  }
  return ResultAsync.fromPromise(
    Promise.resolve().then(() => fetch(new URL(browserPath.replace(/^\/+/, ""), baseUrl).toString())),
    loadError,
  ).andThen((response) =>
    response.ok
      ? ResultAsync.fromPromise(
          Promise.resolve().then(() => response.text()),
          loadError,
        )
      : errAsync(loadError(new Error(`Unable to load catalog icon ${browserPath}`))),
  );
}

function browserPathFromHref(href: string): string {
  try {
    const parsed = new URL(href, "http://dumb-diagrams.invalid/");
    const path = decodeURIComponent(parsed.pathname).replace(/^\/+/, "");
    const marker = path.indexOf("catalog-icons/");
    return marker >= 0 ? path.slice(marker) : path;
  } catch {
    return href.replace(/^\/+/, "");
  }
}

function unsafeIconReason(content: string): string | undefined {
  if (!/^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(content)) return "Catalog icon is not an SVG document";
  if (/<(?:script|foreignObject)\b|\bon[a-z]+\s*=|javascript:/i.test(content))
    return "Catalog icon contains unsafe SVG content";
  return undefined;
}

const ROOT_TAG = /^\s*(?:<\?xml[^>]*>\s*|<!--[\s\S]*?-->\s*)*<svg(?=[\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)>/i;
const ROOT_ATTRIBUTE = /([\w:-]+)\s*=\s*("[^"]*"|'[^']*')/g;
/** Root attributes the drawing inherits, so they have to survive the move into a <symbol>. */
const INHERITED_ROOT_ATTRIBUTES = new Set([
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "opacity",
  "clip-path",
  "clip-rule",
  "mask",
]);

/** An embedded icon as a reusable symbol that draws the same as the SVG on its own. */
function assetSymbol(assetId: string, sanitized: SanitizedSvg): string {
  const root = ROOT_TAG.exec(sanitized.content);
  const rootSource = root?.[1] ?? "";
  const attributes = new Map(
    [...rootSource.matchAll(ROOT_ATTRIBUTE)].map((match) => [match[1]!.toLowerCase(), match[2]!]),
  );
  const unquoted = (name: string) => attributes.get(name)?.slice(1, -1);
  const inner =
    !root || /\/\s*$/.test(rootSource)
      ? ""
      : sanitized.content.slice(root[0].length).replace(/<\/svg>\s*(?:<!--[\s\S]*?-->\s*)*$/i, "");
  const inherited = [...attributes]
    .filter(([name]) => INHERITED_ROOT_ATTRIBUTES.has(name))
    .map(([name, value]) => ` ${name}=${value}`)
    .join("");
  const aspect = attributes.get("preserveaspectratio");
  const viewBox =
    parseViewBox(unquoted("viewbox")) ??
    sizeViewBox(unquoted("width"), unquoted("height")) ??
    `0 0 ${sanitized.intrinsicW} ${sanitized.intrinsicH}`;
  const body = inherited ? `<g${inherited}>${inner}</g>` : inner;
  const scope = `asset-${assetId.replace(/[^\w.-]/g, "_")}--`;
  return `<symbol id="asset-${escapeAttr(assetId)}" viewBox="${viewBox}"${aspect ? ` preserveAspectRatio=${aspect}` : ""}>${scopeIds(body, scope)}</symbol>`;
}

function parseViewBox(value: string | undefined): string | undefined {
  const numbers =
    value
      ?.trim()
      .split(/[\s,]+/)
      .map(Number) ?? [];
  return numbers.length === 4 && numbers.every(Number.isFinite) && numbers[2]! > 0 && numbers[3]! > 0
    ? numbers.join(" ")
    : undefined;
}

function sizeViewBox(width: string | undefined, height: string | undefined): string | undefined {
  const pixels = (value: string | undefined) => Number(/^\s*(\d*\.?\d+)(?:px)?\s*$/.exec(value ?? "")?.[1]);
  const w = pixels(width);
  const h = pixels(height);
  return w > 0 && h > 0 ? `0 0 ${w} ${h}` : undefined;
}

/** Icons share one document, so two that both define e.g. a gradient "a" must not collide. */
function scopeIds(markup: string, scope: string): string {
  const definition = /(\sid\s*=\s*)(["'])(.*?)\2/g;
  const ids = new Set([...markup.matchAll(definition)].map((match) => match[3]!));
  if (!ids.size) return markup;
  return markup
    .replace(definition, (_match, lead: string, quote: string, id: string) => `${lead}${quote}${scope}${id}${quote}`)
    .replace(/url\(\s*(["']?)#([^"')\s]+)\1\s*\)/g, (match, _quote: string, id: string) =>
      ids.has(id) ? `url(#${scope}${id})` : match,
    )
    .replace(/(\shref\s*=\s*)(["'])#(.*?)\2/g, (match, lead: string, quote: string, id: string) =>
      ids.has(id) ? `${lead}${quote}#${scope}${id}${quote}` : match,
    );
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}
