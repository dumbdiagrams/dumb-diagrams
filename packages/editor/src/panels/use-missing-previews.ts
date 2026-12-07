import { useEffect, useState } from "react";

import { catalogIconUrl } from "@dumb-diagrams/runtime/catalog";
import { renderSvg } from "@dumb-diagrams/runtime/render";

import { compileDiagramSource } from "../diagram-compiler";
import type { WorkspaceTab } from "../state/workspace";

/** Larger diagrams keep their summary line only: laying them out here would stall the dialog. */
const MAX_PREVIEW_SOURCE = 12_000;

/** Thumbnails are not stored across reloads, so draw the small ones again, one per frame. */
export function useMissingPreviews(tabs: readonly WorkspaceTab[]): ReadonlyMap<string, string> {
  const [previews, setPreviews] = useState<ReadonlyMap<string, string>>(() => new Map());

  useEffect(() => {
    const pending = tabs.filter((tab) => !tab.previewSvg && tab.source.length <= MAX_PREVIEW_SOURCE);
    let frame = 0;
    const next = () => {
      const tab = pending.shift();
      if (!tab) return;
      const compilation = compileDiagramSource(tab.source, true);
      const hasItems = compilation.ok && compilation.doc.resources.length + compilation.doc.groups.length > 0;
      if (compilation.ok && hasItems) {
        const svg = renderSvg(compilation.doc, compilation.layout, { resolveIconHref: catalogIconUrl });
        setPreviews((current) => new Map(current).set(tab.id, svg));
      }
      frame = window.requestAnimationFrame(next);
    };
    frame = window.requestAnimationFrame(next);
    return () => window.cancelAnimationFrame(frame);
  }, [tabs]);

  return previews;
}
