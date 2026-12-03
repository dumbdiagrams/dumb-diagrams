import { useState } from "react";

import { catalogIconUrl, getCatalogEntry } from "@dumb-diagrams/runtime/catalog";

import type { SelectionItem } from "../model/types";
import { IconNote } from "./icons";

function IconConnector() {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 9h11" />
      <path d="m10.5 5.5 3.5 3.5-3.5 3.5" />
    </svg>
  );
}

/** The icon of a canvas item: `src` for a custom icon, otherwise the one from the catalog. */
export function LayerIcon({ type, src, kind }: { type?: string; src?: string; kind: SelectionItem["kind"] }) {
  const [failed, setFailed] = useState(false);
  const entry = type ? getCatalogEntry(type) : undefined;
  if (kind === "annotation") {
    return (
      <span className="layer-icon layer-icon-note" aria-hidden="true">
        <IconNote />
      </span>
    );
  }
  if (kind === "edge") {
    return (
      <span className="layer-icon layer-icon-note" aria-hidden="true">
        <IconConnector />
      </span>
    );
  }
  const url = src ?? (entry?.browserPath ? catalogIconUrl(entry.browserPath) : undefined);
  if (!url || failed) {
    return <span className="layer-icon layer-icon-fallback" aria-hidden="true" />;
  }
  return (
    <img className="layer-icon" src={url} alt="" draggable={false} loading="lazy" onError={() => setFailed(true)} />
  );
}
