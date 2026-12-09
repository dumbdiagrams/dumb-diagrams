import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { numberDuplicates } from "../model/number-duplicates";
import type { WorkspaceTab } from "../state/workspace";
import { IconClose, IconFile, IconPlus } from "../ui/icons";

const UNNAMED = { name: "Untitled diagram", number: "", full: "Untitled diagram" };

export function WorkspaceTabs({
  tabs,
  activeTabId,
  closingTabId,
  tabLimit,
  getLabel,
  onSelect,
  onClose,
  onCloseAnimationEnd,
  onNew,
  onReorder,
  onContextMenu,
  canCloseTab = () => true,
}: {
  tabs: WorkspaceTab[];
  activeTabId: string;
  closingTabId: string | null;
  tabLimit: number;
  getLabel: (tab: WorkspaceTab) => string;
  onSelect: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onCloseAnimationEnd: (tabId: string) => void;
  onNew: () => void;
  onReorder: (tabId: string, targetTabId: string) => void;
  onContextMenu: (tabId: string, x: number, y: number) => void;
  canCloseTab?: (tab: WorkspaceTab) => boolean;
}) {
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const tabRefs = useRef(new Map<string, HTMLDivElement>());
  const tabButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const knownTabIdsRef = useRef(new Set(tabs.map((tab) => tab.id)));
  const labelCacheRef = useRef(new Map<string, { source: string; label: string }>());
  const labels = useMemo(() => {
    const cache = labelCacheRef.current;
    const next = new Map<string, string>();

    for (const tab of tabs) {
      const cached = cache.get(tab.id);
      if (!cached || cached.source !== tab.source) {
        cache.set(tab.id, { source: tab.source, label: getLabel(tab) });
      }
      next.set(tab.id, cache.get(tab.id)!.label);
    }

    const openTabIds = new Set(tabs.map((tab) => tab.id));
    for (const id of cache.keys()) {
      if (!openTabIds.has(id)) cache.delete(id);
    }

    const numbered = numberDuplicates(tabs.map((tab) => [next.get(tab.id)!, tab.filename ?? ""]));
    return new Map(
      tabs.map((tab, index) => {
        const name = next.get(tab.id)!;
        return [tab.id, { name, number: numbered[index]!.slice(name.length), full: numbered[index]! }];
      }),
    );
  }, [getLabel, tabs]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState({ start: false, end: false, left: 0, right: 0 });
  const atTabLimit = tabs.length >= tabLimit;
  const newTabLabel = atTabLimit
    ? `Maximum reached: ${tabLimit} open diagrams. Close a tab to create another.`
    : "New diagram";

  const moveTabFocus = (index: number, key: string) => {
    if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "Home" && key !== "End") return;
    const nextIndex =
      key === "Home"
        ? 0
        : key === "End"
          ? tabs.length - 1
          : (index + (key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    const next = tabs[nextIndex];
    if (!next) return;
    onSelect(next.id);
    tabButtonRefs.current.get(next.id)?.focus();
  };

  useEffect(() => {
    const tab = tabRefs.current.get(activeTabId);
    if (!tab) return;
    // A smooth scroll here competes with the tab's own layout animation and is
    // especially visible as a hitch on high-refresh-rate displays.
    const reveal = () => tab.scrollIntoView({ behavior: "auto", block: "nearest", inline: "nearest" });
    reveal();
    // The tab and the strip both change width (new-tab animation, window resize).
    const observer = new ResizeObserver(reveal);
    observer.observe(tab);
    if (tab.parentElement) observer.observe(tab.parentElement);
    return () => observer.disconnect();
  }, [activeTabId, tabs.length]);

  useEffect(() => {
    const strip = scrollRef.current;
    if (!strip) return;
    const measure = () => {
      // Decorative tab corners overflow by a few px; only real overflow needs the arrows.
      const overflowing = strip.scrollWidth - strip.clientWidth > 16;
      const next = {
        start: overflowing && strip.scrollLeft > 1,
        end: overflowing && strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1,
        left: strip.offsetLeft,
        right: strip.offsetLeft + strip.clientWidth,
      };
      setHidden((current) =>
        current.start === next.start &&
        current.end === next.end &&
        current.left === next.left &&
        current.right === next.right
          ? current
          : next,
      );
    };
    measure();
    strip.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    for (const tab of strip.children) observer.observe(tab);
    return () => {
      strip.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [tabs.length]);

  const scrollTabs = (direction: -1 | 1) => {
    const strip = scrollRef.current;
    strip?.scrollBy({ left: direction * Math.max(120, strip.clientWidth * 0.8), behavior: "smooth" });
  };

  useLayoutEffect(() => {
    const knownTabIds = knownTabIdsRef.current;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    for (const tab of tabs) {
      if (knownTabIds.has(tab.id)) continue;
      const element = tabRefs.current.get(tab.id);
      if (!element || reducedMotion) continue;
      const targetWidth = element.getBoundingClientRect().width;
      element.animate(
        [
          {
            width: `${targetWidth}px`,
            minWidth: "0px",
            maxWidth: `${targetWidth}px`,
            flexGrow: 0,
            flexShrink: 0,
            flexBasis: "0px",
            opacity: 0.45,
          },
          {
            width: `${targetWidth}px`,
            minWidth: "0px",
            maxWidth: `${targetWidth}px`,
            flexGrow: 0,
            flexShrink: 0,
            flexBasis: `${targetWidth}px`,
            opacity: 1,
          },
        ],
        {
          duration: 220,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
        },
      );
    }

    knownTabIdsRef.current = new Set(tabs.map((tab) => tab.id));
  }, [tabs]);

  return (
    <div className="workspace-tabs" role="tablist" aria-label="Open diagrams">
      {hidden.start && (
        <button
          type="button"
          className="workspace-tab-more is-start"
          style={{ left: hidden.left }}
          tabIndex={-1}
          aria-label="Show earlier tabs"
          title="Show earlier tabs"
          onClick={() => scrollTabs(-1)}
        >
          ‹
        </button>
      )}
      {hidden.end && (
        <button
          type="button"
          className="workspace-tab-more is-end"
          style={{ left: hidden.right - 30 }}
          tabIndex={-1}
          aria-label="Show later tabs"
          title="Show later tabs"
          onClick={() => scrollTabs(1)}
        >
          ›
        </button>
      )}
      <div className="workspace-tab-scroll" ref={scrollRef}>
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          const closing = tab.id === closingTabId;
          const { name, number, full: label } = labels.get(tab.id) ?? UNNAMED;
          return (
            <div
              key={tab.id}
              ref={(element) => {
                if (element) {
                  tabRefs.current.set(tab.id, element);
                  if (closing && !element.style.getPropertyValue("--workspace-tab-current-width")) {
                    element.style.setProperty(
                      "--workspace-tab-current-width",
                      `${element.getBoundingClientRect().width}px`,
                    );
                  }
                } else tabRefs.current.delete(tab.id);
              }}
              className={`workspace-tab${active ? " is-active" : ""}${closing ? " is-closing" : ""}${draggedTabId === tab.id ? " is-dragging" : ""}${dropTargetId === tab.id ? " is-drop-target" : ""}`}
              draggable={!closing}
              onDragStart={(event) => {
                if (closing) return;
                setDraggedTabId(tab.id);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", tab.id);
              }}
              onDragOver={(event) => {
                if (closing) return;
                event.preventDefault();
                if (draggedTabId && draggedTabId !== tab.id) {
                  event.dataTransfer.dropEffect = "move";
                  setDropTargetId(tab.id);
                }
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setDropTargetId(null);
                }
              }}
              onDrop={(event) => {
                if (closing) return;
                event.preventDefault();
                const sourceId = event.dataTransfer.getData("text/plain") || draggedTabId;
                if (sourceId && sourceId !== tab.id) onReorder(sourceId, tab.id);
                setDraggedTabId(null);
                setDropTargetId(null);
              }}
              onDragEnd={() => {
                setDraggedTabId(null);
                setDropTargetId(null);
              }}
              onContextMenu={(event) => {
                if (closing) return;
                event.preventDefault();
                event.stopPropagation();
                onContextMenu(tab.id, event.clientX, event.clientY);
              }}
              onAnimationEnd={(event) => {
                if (closing && event.animationName === "workspace-tab-close") {
                  onCloseAnimationEnd(tab.id);
                }
              }}
            >
              <button
                type="button"
                role="tab"
                id={`workspace-tab-${tab.id}`}
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                aria-controls="diagram-canvas"
                className="workspace-tab-select"
                onClick={() => {
                  if (!closing) onSelect(tab.id);
                }}
                onKeyDown={(event) => {
                  if (closing) return;
                  moveTabFocus(
                    tabs.findIndex((candidate) => candidate.id === tab.id),
                    event.key,
                  );
                  if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) event.preventDefault();
                }}
                ref={(element) => {
                  if (element) tabButtonRefs.current.set(tab.id, element);
                  else tabButtonRefs.current.delete(tab.id);
                }}
                title={tab.filename ?? label}
              >
                {tab.source !== tab.savedSource && (
                  <span className="workspace-tab-dirty" role="img" aria-label="Unsaved changes" />
                )}
                <IconFile className="workspace-tab-icon" aria-hidden="true" />
                <span className="workspace-tab-label">{name}</span>
                {/* Kept apart from the name, so a narrow tab shortens the name and not the number. */}
                {number && <span className="workspace-tab-number">{number}</span>}
                {tab.filename && <span className="workspace-tab-filename">{tab.filename}</span>}
              </button>
              {canCloseTab(tab) && (
                <button
                  type="button"
                  className="workspace-tab-close"
                  aria-label={`Close ${label}`}
                  title={`Close ${label}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onClose(tab.id);
                  }}
                >
                  <IconClose />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <span className={`workspace-tab-new-control${atTabLimit ? " is-at-limit" : ""}`}>
        <button
          type="button"
          className="workspace-tab-new"
          onClick={onNew}
          title={newTabLabel}
          aria-label={newTabLabel}
          aria-describedby={atTabLimit ? "workspace-tab-limit-tooltip" : undefined}
          disabled={atTabLimit}
        >
          <IconPlus />
        </button>
        {atTabLimit && (
          <span id="workspace-tab-limit-tooltip" className="workspace-tab-new-tooltip" role="tooltip">
            <strong>Maximum reached</strong>
            <span>{tabLimit} open diagrams. Close a tab to create another.</span>
          </span>
        )}
      </span>
    </div>
  );
}
