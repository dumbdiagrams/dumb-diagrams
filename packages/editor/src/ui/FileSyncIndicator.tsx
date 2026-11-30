import "../styles/file-sync.css";
import { useId } from "react";
import type { FileSyncStatus } from "../state/file-sync";

type IndicatorStatus = FileSyncStatus | "browser-only";

export const LIVE_SYNC_DOCS_URL = "https://dumbdiagrams.com/docs/studio/#auto-save-and-live-file-updates";

/** Live sync rides on the File System Access API (Chrome and Edge on desktop). */
function supportsLiveSync() {
  return typeof window !== "undefined" && "showOpenFilePicker" in window && "showSaveFilePicker" in window;
}

/** Hover card copy for the two states people ask about most. */
export function hoverCard(
  status: IndicatorStatus,
  filename: string | undefined,
  liveSyncSupported: boolean = supportsLiveSync(),
) {
  const file = filename ?? "the linked .dgm file";
  if (status === "watching") {
    return {
      title: "Live sync is on",
      body: `Studio is linked to ${file} on your computer. Changes you or your coding agent make to the file show up here automatically, and Studio edits save back to it.`,
      hint: "Click to check for changes now.",
    };
  }
  if (status === "browser-only") {
    return liveSyncSupported
      ? {
          title: "Not saved to a file yet",
          body: "This diagram only lives in this browser tab. Save it as a .dgm file to turn on live sync with your editor and coding agent.",
          hint: "Click to Save As.",
        }
      : {
          title: "Live sync isn’t available in this browser",
          body: "Live sync uses the File System Access API, which Chrome and Edge on desktop support. Here your work stays in the browser; use Save As to download the .dgm file.",
          hint: "Click to Save As.",
        };
  }
  return undefined;
}

const messages: Record<IndicatorStatus, { label: string; description: string }> = {
  connecting: {
    label: "Connecting…",
    description: "Reading the linked file to start live sync.",
  },
  watching: {
    label: "Live",
    description:
      "Studio matches the linked file. External changes refresh automatically. Click to check for changes now.",
  },
  pending: {
    label: "Updating…",
    description: "Waiting for file changes to settle before refreshing the diagram.",
  },
  conflict: {
    label: "File changed",
    description: "The file changed on disk. Click to review before replacing your unsaved Studio edits.",
  },
  invalid: {
    label: "Waiting…",
    description: "The file is incomplete or invalid. Keeping the current diagram and retrying automatically.",
  },
  unavailable: {
    label: "Disconnected",
    description:
      "The file could not be read. Keeping the current diagram and retrying automatically. Click to retry now.",
  },
  saving: {
    label: "Saving…",
    description: "Saving Studio changes to the linked file. Wait for saving to finish before closing.",
  },
  unsaved: {
    label: "Unsaved",
    description: "Studio has changes that have not reached the linked file. Click to save now.",
  },
  "save-error": {
    label: "Save failed",
    description:
      "Studio changes could not be saved to the file. Your work is kept in the browser. Click to retry Save.",
  },
  "browser-only": {
    label: "Browser only",
    description: "This tab is not linked to a writable file. Use Save As to enable file autosave.",
  },
};

export function FileSyncIndicator({
  status,
  filename,
  onReload,
  onSave,
  onSaveAs,
}: {
  status: IndicatorStatus;
  filename?: string;
  onReload: () => void;
  onSave: () => void;
  onSaveAs: () => void;
}) {
  const message = messages[status];
  const needsSave = status === "unsaved" || status === "save-error";
  const browserOnly = status === "browser-only";
  const card = hoverCard(status, filename);
  const cardId = useId();
  return (
    <span className={`file-sync-control${card ? " has-card" : ""}`}>
      <button
        type="button"
        className={`file-sync-indicator is-${status}`}
        aria-label={browserOnly ? "Save As" : needsSave ? "Save" : "Reload from disk"}
        aria-describedby={card ? cardId : undefined}
        disabled={status === "saving" || status === "connecting"}
        aria-busy={status === "saving" || status === "connecting"}
        title={card ? undefined : message.description}
        onClick={browserOnly ? onSaveAs : needsSave ? onSave : onReload}
      >
        <span className="file-sync-dot" aria-hidden="true" />
        <span role="status" aria-live="polite">
          {message.label}
        </span>
      </button>
      {card && (
        <span id={cardId} className={`file-sync-card is-${status}`} role="tooltip">
          <strong>
            <span className="file-sync-card-dot" aria-hidden="true" />
            {card.title}
          </strong>
          <span>{card.body}</span>
          <span className="file-sync-card-foot">
            <span>{card.hint}</span>
            <a href={LIVE_SYNC_DOCS_URL} target="_blank" rel="noreferrer">
              How live sync works <span aria-hidden="true">↗</span>
            </a>
          </span>
        </span>
      )}
    </span>
  );
}
