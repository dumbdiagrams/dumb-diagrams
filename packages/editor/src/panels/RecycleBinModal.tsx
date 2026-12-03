import { useEffect, useMemo, useState } from "react";

import { diagramSummary } from "../model/diagram-summary";
import { numberDuplicates } from "../model/number-duplicates";
import { Modal } from "../ui/Modal";
import { isTabDirty, type WorkspaceTab } from "../state/workspace";
import { useMissingPreviews } from "./use-missing-previews";

const NO_TABS: WorkspaceTab[] = [];

export function closedAgo(closedAt: number | undefined, now: number): string | null {
  if (closedAt === undefined) return null;
  const minutes = Math.max(0, Math.round((now - closedAt) / 60_000));
  if (minutes < 1) return "Closed just now";
  if (minutes < 60) return `Closed ${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Closed ${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "Closed yesterday" : `Closed ${days} days ago`;
}

export function RecycleBinModal({
  open,
  tabs,
  getLabel,
  onClose,
  onRestore,
  onRemove,
  onClear,
}: {
  open: boolean;
  tabs: WorkspaceTab[];
  getLabel: (tab: WorkspaceTab) => string;
  onClose: () => void;
  onRestore: (tabId: string) => void;
  onRemove: (tabId: string) => void;
  onClear: () => void;
}) {
  const [contentReady, setContentReady] = useState(false);
  const previews = useMissingPreviews(contentReady ? tabs : NO_TABS);
  const labels = useMemo(() => numberDuplicates(tabs.map((tab) => [getLabel(tab), ""])), [getLabel, tabs]);
  const summaries = useMemo(() => new Map(tabs.map((tab) => [tab.id, diagramSummary(tab.source)])), [tabs]);

  useEffect(() => {
    if (!open) {
      setContentReady(false);
      return;
    }
    const frame = window.requestAnimationFrame(() => setContentReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  return (
    <Modal
      open={open}
      title="Recycle bin"
      subtitle="The latest 10 closed diagrams are kept here for recovery."
      onClose={onClose}
      width={560}
    >
      {!contentReady ? (
        <div className="recycle-bin-loading" role="status">
          <span className="loading-spinner" aria-hidden="true" />
          <strong>Loading recycle bin…</strong>
          <span>Checking your recoverable diagrams</span>
        </div>
      ) : tabs.length === 0 ? (
        <div className="recycle-bin-empty">
          <strong>Recycle bin is empty</strong>
          <span>Closed diagrams that are discarded from the workspace will appear here.</span>
        </div>
      ) : (
        <div className="recycle-bin-modal">
          <div className="recycle-bin-toolbar">
            <span>
              {tabs.length} recoverable diagram{tabs.length === 1 ? "" : "s"}
            </span>
            <button type="button" className="text-button" onClick={onClear}>
              Empty recycle bin
            </button>
          </div>
          <div className="recycle-bin-list" role="list" aria-label="Recoverable diagrams">
            {tabs.map((tab, index) => {
              const label = labels[index]!;
              const previewSvg = tab.previewSvg ?? previews.get(tab.id);
              return (
                <div key={tab.id} className="recycle-bin-item" role="listitem">
                  {previewSvg ? (
                    <div
                      className="recycle-bin-preview"
                      role="img"
                      aria-label={`Preview of ${label}`}
                      dangerouslySetInnerHTML={{ __html: previewSvg }}
                    />
                  ) : (
                    <div className="recycle-bin-preview recycle-bin-preview-empty" aria-hidden="true">
                      No preview
                    </div>
                  )}
                  <div className="recycle-bin-item-copy">
                    <strong>{label}</strong>
                    <span>
                      {closedAgo(tab.closedAt, Date.now()) ?? tab.filename ?? "Untitled diagram"}
                      {isTabDirty(tab) ? " · Unsaved changes" : ""}
                    </span>
                    <span className="recycle-bin-summary">{summaries.get(tab.id)}</span>
                  </div>
                  <button type="button" className="primary-button" onClick={() => onRestore(tab.id)}>
                    Restore
                  </button>
                  <button type="button" className="text-button" onClick={() => onRemove(tab.id)}>
                    Delete
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}
