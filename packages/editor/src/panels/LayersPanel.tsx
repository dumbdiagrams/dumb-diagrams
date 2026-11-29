import { useState } from "react";

import { catalogIconUrl, getCatalogEntry } from "@dumb-diagrams/runtime/catalog";
import type { DiagramDocument } from "@dumb-diagrams/runtime/core";
import { DIAGRAM_LIMITS, getDefaultView } from "@dumb-diagrams/runtime/core";

import type { Selection, SelectionItem } from "../model/types";
import { selectionModeForModifiers, type SelectionMode } from "../interactions/selection-targeting";
import { IconCaret, IconEye, IconEyeOff, IconGroups, IconNote, IconSearch, IconUngroup } from "../ui/icons";

export function LayersPanel({
  doc,
  selection,
  query,
  onQuery,
  onSelect,
  onGroup,
  onUngroup,
  canGroup,
  canUngroup,
  onToggleVisible,
  onToggleLocked,
}: {
  doc: DiagramDocument;
  selection: Selection;
  query: string;
  onQuery: (value: string) => void;
  onSelect: (item: SelectionItem, mode: SelectionMode) => void;
  onGroup: () => void;
  onUngroup: () => void;
  canGroup: boolean;
  canUngroup: boolean;
  onToggleVisible: (item: SelectionItem) => void;
  onToggleLocked: (item: SelectionItem) => void;
}) {
  const view = getDefaultView(doc);
  const needle = query.trim().toLowerCase();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const matches = (label: string, id: string) => !needle || label.toLowerCase().includes(needle) || id.includes(needle);

  const labelOf = (id: string): string => {
    const resource = doc.resources.find((candidate) => candidate.id === id);
    if (resource) return resource.label.role ?? resource.label.service ?? resource.id;
    const group = doc.groups.find((candidate) => candidate.id === id);
    return group ? group.label || "Unlabeled boundary" : id;
  };

  type Row = {
    item: SelectionItem;
    label: string;
    type: string;
    depth: number;
    iconType?: string;
    expandable: boolean;
  };
  const rows: Row[] = [];
  const childrenOf = (parent: string | undefined): Row[] => [
    ...doc.groups
      .filter((group) => group.parent === parent)
      .map(
        (group): Row => ({
          item: { kind: "group", id: group.id },
          label: group.label || "Unlabeled boundary",
          type: "Group",
          depth: 0,
          iconType: group.type,
          expandable: true,
        }),
      ),
    ...doc.resources
      .filter((resource) => resource.parent === parent)
      .map((resource): Row => {
        const label = resource.label.role ?? resource.label.service ?? resource.id;
        return {
          item: { kind: "resource", id: resource.id },
          label,
          type: resource.label.role && resource.label.service ? resource.label.service : "Resource",
          depth: 0,
          iconType: resource.type,
          expandable: false,
        };
      }),
  ];
  const walk = (parent: string | undefined, depthLevel: number) => {
    for (const row of childrenOf(parent)) {
      const hasChildren = row.item.kind === "group" && childrenOf(row.item.id).length > 0;
      if (matches(row.label, row.item.id)) rows.push({ ...row, depth: depthLevel, expandable: hasChildren });
      if (row.item.kind === "group" && (needle || !collapsed.has(row.item.id))) walk(row.item.id, depthLevel + 1);
    }
  };
  walk(undefined, 0);
  for (const annotation of doc.annotations) {
    if (!matches(annotation.text, annotation.id)) continue;
    rows.push({
      item: { kind: "annotation", id: annotation.id },
      label: annotation.text,
      type: "Note",
      depth: 0,
      expandable: false,
    });
  }
  const canvasCount = doc.groups.length + doc.resources.length + doc.annotations.length;
  const edgeRows = doc.edges
    .map((edge, index) => ({ edge, step: edge.step ?? index + 1 }))
    .filter(({ edge }) => matches(edge.label ?? edge.id, edge.id));

  const toggleCollapsed = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderActions = (item: SelectionItem) => {
    const place = item.kind === "annotation" ? view.annotations?.[item.id] : view.places[item.id];
    return (
      <div className="layer-actions">
        <button
          type="button"
          className={`layer-visibility-toggle${place?.visible === false ? " is-hidden" : ""}`}
          data-layer-visibility={item.id}
          data-visible={place?.visible === false ? "false" : "true"}
          aria-label={place?.visible === false ? "Show" : "Hide"}
          title={place?.visible === false ? "Show layer" : "Hide layer"}
          onClick={() => onToggleVisible(item)}
        >
          {place?.visible === false ? (
            <IconEyeOff className="layer-visibility-icon" />
          ) : (
            <IconEye className="layer-visibility-icon" />
          )}
        </button>
        <button
          type="button"
          className={`layer-lock-toggle${place?.locked ? " is-locked" : ""}`}
          data-layer-lock={item.id}
          data-locked={place?.locked ? "true" : "false"}
          aria-label={place?.locked ? "Unlock" : "Lock"}
          title={place?.locked ? "Unlock position" : "Lock position"}
          onClick={() => onToggleLocked(item)}
        >
          <LockIcon locked={place?.locked === true} />
        </button>
      </div>
    );
  };

  return (
    <div className="layers-panel">
      <label className="layers-search-field">
        <IconSearch aria-hidden="true" />
        <input
          className="layers-search"
          value={query}
          maxLength={DIAGRAM_LIMITS.searchCharacters}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Search layers"
          aria-label="Search layers"
        />
      </label>
      <div className="layers-toolbar" role="toolbar" aria-label="Layer grouping controls">
        <button
          type="button"
          onClick={onGroup}
          disabled={!canGroup}
          title={canGroup ? "Group selected layers" : "Select at least two sibling resources or groups"}
        >
          <IconGroups aria-hidden="true" />
          Group
        </button>
        <button
          type="button"
          onClick={onUngroup}
          disabled={!canUngroup}
          title={canUngroup ? "Release items from the selected boundaries" : "Select a boundary that contains items"}
        >
          <IconUngroup aria-hidden="true" />
          Ungroup
        </button>
        <span className="layers-selected-count" aria-live="polite">
          {selection.length ? `${selection.length} selected` : ""}
        </span>
      </div>
      <div className="layers-scroll">
        <h3 className="layers-section">Canvas · {canvasCount}</h3>
        <div className="layers-list" role="listbox" aria-label="Canvas items" aria-multiselectable="true">
          {rows.map((row) => {
            const place = row.item.kind === "annotation" ? view.annotations?.[row.item.id] : view.places[row.item.id];
            const selected = selection.some((item) => item.kind === row.item.kind && item.id === row.item.id);
            const isCollapsed = row.item.kind === "group" && collapsed.has(row.item.id);
            return (
              <div
                key={`${row.item.kind}-${row.item.id}`}
                className={`layer-row${selected ? " is-selected" : ""}${place?.visible === false ? " is-hidden-layer" : ""}`}
                style={{ paddingLeft: `${8 + row.depth * 22}px` }}
                role="option"
                aria-selected={selected}
                data-layer-kind={row.item.kind}
              >
                {row.expandable ? (
                  <button
                    type="button"
                    className="layer-chevron"
                    aria-label={isCollapsed ? `Expand ${row.label}` : `Collapse ${row.label}`}
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleCollapsed(row.item.id)}
                  >
                    <IconCaret aria-hidden="true" />
                  </button>
                ) : (
                  <span className="layer-chevron-spacer" aria-hidden="true" />
                )}
                <button
                  type="button"
                  className="layer-select"
                  onClick={(event) => onSelect(row.item, selectionModeForModifiers(event))}
                >
                  <LayerIcon type={row.iconType} kind={row.item.kind} />
                  <span className="layer-label">{row.label}</span>
                  <span className="layer-kind">{row.type}</span>
                </button>
                {renderActions(row.item)}
              </div>
            );
          })}
        </div>
        {edgeRows.length > 0 && (
          <>
            <h3 className="layers-section">Connections · {doc.edges.length}</h3>
            <div className="layers-list" role="listbox" aria-label="Connections" aria-multiselectable="true">
              {edgeRows.map(({ edge, step }) => {
                const item: SelectionItem = { kind: "edge", id: edge.id };
                const place = view.places[edge.id];
                const selected = selection.some((candidate) => candidate.kind === "edge" && candidate.id === edge.id);
                return (
                  <div
                    key={`edge-${edge.id}`}
                    className={`layer-row layer-row-edge${selected ? " is-selected" : ""}${place?.visible === false ? " is-hidden-layer" : ""}`}
                    role="option"
                    aria-selected={selected}
                    data-layer-kind="edge"
                  >
                    <button
                      type="button"
                      className="layer-select"
                      onClick={(event) => onSelect(item, selectionModeForModifiers(event))}
                    >
                      <span className="layer-step" aria-hidden="true">
                        {step}
                      </span>
                      <span className="layer-label">{edge.label ?? edge.id}</span>
                      <span className="layer-kind">
                        {labelOf(edge.source)} → {labelOf(edge.target)}
                      </span>
                    </button>
                    {renderActions(item)}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function LayerIcon({ type, kind }: { type?: string; kind: SelectionItem["kind"] }) {
  const [failed, setFailed] = useState(false);
  const entry = type ? getCatalogEntry(type) : undefined;
  if (kind === "annotation") {
    return (
      <span className="layer-icon layer-icon-note" aria-hidden="true">
        <IconNote />
      </span>
    );
  }
  if (!entry?.browserPath || failed) {
    return <span className="layer-icon layer-icon-fallback" aria-hidden="true" />;
  }
  return (
    <img
      className="layer-icon"
      src={catalogIconUrl(entry.browserPath)}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

function LockIcon({ locked }: { locked: boolean }) {
  return (
    <svg
      className={`layer-lock-icon${locked ? " is-locked" : " is-unlocked"}`}
      viewBox="0 0 24 24"
      role="img"
      aria-hidden="true"
    >
      <rect className="lock-body" x="5" y="10" width="14" height="10" rx="2" />
      {locked ? (
        <path className="lock-shackle" d="M8 10V7a4 4 0 0 1 8 0v3" />
      ) : (
        <>
          <path className="lock-shackle" d="M8 10V7a4 4 0 0 1 7.5-2.6" />
          <path className="lock-shackle lock-shackle-open" d="M17 10V8.5" />
        </>
      )}
      <circle className="lock-keyhole" cx="12" cy="14" r="1.25" />
      <path className="lock-keyhole-stem" d="M12 15.25v2" />
    </svg>
  );
}
