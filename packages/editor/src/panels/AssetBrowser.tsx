import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  listBrowsableAssets,
  listCategories,
  listProviders,
  searchAssets,
  type CatalogEntry,
  type CatalogProviderFilter,
  type UserCloudProvider,
} from "@dumb-diagrams/runtime/catalog";
import { DIAGRAM_LIMITS, type GroupKind } from "@dumb-diagrams/runtime/core";

import { CATALOG_DRAG_MIME, serializeCatalogDragPayload } from "../catalog-dnd";
import { lockedCatalogNote, providerConflict } from "../state/catalog-actions";
import { cardClick } from "./card-activation";
import { CatalogAssetCard } from "./CatalogAssetCard";
import { CustomIconsPanel, type EmbeddedIcon } from "./CustomIconsPanel";
import type { PlaceableIcon } from "../model/custom-icon-placement";
import { IconImport, IconPlus, IconSearch } from "../ui/icons";
import { ProviderMark } from "./ProviderMark";

const PROVIDER_LABELS: Record<"all" | UserCloudProvider, string> = {
  all: "All",
  aws: "AWS",
  azure: "Azure",
  gcp: "GCP",
  sap: "SAP",
  "cloud-agnostic": "Cloud-agnostic",
};

export const RECENT_KEY = "dumb-diagrams.recent-assets";
export const FAVORITE_KEY = "dumb-diagrams.favorite-assets";
const ASSET_PAGE_SIZE = 80;

export function readIds(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed
          .filter((value): value is string => typeof value === "string" && value.length <= DIAGRAM_LIMITS.idCharacters)
          .slice(0, 24)
      : [];
  } catch {
    return [];
  }
}

export function writeIds(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids.slice(0, 24)));
  } catch {
    // Storage restrictions should not break catalog interactions.
  }
}

export function rememberRecent(type: string) {
  const next = [type, ...readIds(RECENT_KEY).filter((id) => id !== type)];
  writeIds(RECENT_KEY, next);
}

export function toggleFavorite(type: string) {
  const current = readIds(FAVORITE_KEY);
  const next = current.includes(type) ? current.filter((id) => id !== type) : [type, ...current];
  writeIds(FAVORITE_KEY, next);
  return next;
}

function AssetGrid({
  entries,
  favorites,
  variant,
  onActivate,
  onDragHint,
  onToggleFavorite,
  onNearEnd,
  leading,
  lockedProvider,
}: {
  leading?: ReactNode;
  lockedProvider?: CatalogEntry["provider"];
  entries: CatalogEntry[];
  favorites: string[];
  variant: "service" | "group";
  onActivate: (entry: CatalogEntry) => void;
  onDragHint: () => void;
  onToggleFavorite: (type: string) => void;
  onNearEnd: () => void;
}) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const end = endRef.current;
    if (!end) return;
    // Observe the end of the grid so pagination works whether the grid itself
    // scrolls or a short-window drawer scrolls the controls and results together.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onNearEnd();
      },
      { rootMargin: "280px" },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [entries.length, onNearEnd]);

  if (!entries.length && !leading) {
    return <div className="palette-empty">No matching assets for this view.</div>;
  }

  return (
    <div className={`palette-grid asset-grid${variant === "group" ? " is-group-grid" : ""}`}>
      {leading}
      {entries.map((entry) => (
        <CatalogAssetCard
          key={entry.type}
          entry={entry}
          providerLabel={PROVIDER_LABELS[entry.provider]}
          isFavorite={favorites.includes(entry.type)}
          variant={variant}
          unavailableReason={providerConflict(lockedProvider, entry.provider)}
          onActivate={() => onActivate(entry)}
          onDragHint={onDragHint}
          onToggleFavorite={() => onToggleFavorite(entry.type)}
        />
      ))}
      <div ref={endRef} className="asset-grid-end" aria-hidden="true" />
    </div>
  );
}

export function AssetBrowser({
  mode,
  onAddService,
  onAddGroup,
  onAddBoundary,
  onImportSvg,
  onDragHint,
  custom,
  lockedProvider,
}: {
  /** A card was clicked; it is added by dragging. */
  onDragHint: () => void;
  /** The cloud already on the canvas; other clouds are shown as unavailable. */
  lockedProvider?: CatalogEntry["provider"];
  /** Supplied for the resources drawer, which gains a "Custom" library tab. */
  custom?: {
    embedded: EmbeddedIcon[];
    onPlace: (icons: PlaceableIcon[]) => void;
    onNotify: (message: string) => void;
  };
  mode: "resources" | "groups";
  onAddService: (entry: CatalogEntry) => void;
  onAddGroup: (entry: CatalogEntry, kind: GroupKind) => void;
  onAddBoundary?: () => void;
  onImportSvg: (file: File) => void;
}) {
  const [provider, setProvider] = useState<CatalogProviderFilter>("all");
  const [showCustom, setShowCustom] = useState(false);
  const customActive = showCustom && mode === "resources" && Boolean(custom);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("");
  const [filter, setFilter] = useState<"all" | "favorites" | "recent">("all");
  const [favorites, setFavorites] = useState<string[]>(() => readIds(FAVORITE_KEY));
  const [recents, setRecents] = useState<string[]>(() => readIds(RECENT_KEY));
  const [importingSvg, setImportingSvg] = useState(false);
  const [visibleCount, setVisibleCount] = useState(ASSET_PAGE_SIZE);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLDivElement>(null);
  const categoryTypeahead = useRef("");
  const categoryTypeaheadTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    setActionSlot(
      rootRef.current?.closest(".floating-panel")?.querySelector<HTMLElement>("[data-panel-actions]") ?? null,
    );
  }, []);

  // "/" jumps to the catalog search, like the key badge in the field promises.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const categories = useMemo(() => listCategories(provider, mode), [provider, mode]);
  const allEntries = useMemo(
    () =>
      listBrowsableAssets(provider, mode).filter(
        (entry) => mode !== "groups" || entry.type !== "cloud-agnostic.boundary",
      ),
    [provider, mode],
  );

  useEffect(() => {
    if (category && !categories.includes(category)) setCategory("");
    setFilter("all");
  }, [provider, mode, categories, category]);

  const filteredEntries = useMemo(() => {
    let entries: CatalogEntry[];
    if (query.trim()) {
      // Already ordered by relevance.
      entries = searchAssets(query, provider).filter((entry) =>
        mode === "groups"
          ? entry.assetKind === "group" && entry.type !== "cloud-agnostic.boundary"
          : entry.assetKind === "resource",
      );
    } else {
      entries = !category ? allEntries : allEntries.filter((entry) => entry.categories.includes(category));
    }
    if (filter === "favorites") entries = entries.filter((entry) => favorites.includes(entry.type));
    if (filter === "recent") entries = entries.filter((entry) => recents.includes(entry.type));
    return entries;
  }, [allEntries, category, filter, favorites, mode, provider, query, recents]);
  // Make the "add a movable boundary" action discoverable inside the Cloud tab as well as in the header.
  const showBoundaryCard =
    mode === "groups" &&
    Boolean(onAddBoundary) &&
    provider === "cloud-agnostic" &&
    filter === "all" &&
    (!query.trim() || "boundary movable dashed".includes(query.trim().toLowerCase()));
  const boundaryCard = (
    <div className="palette-card is-group is-boundary-card" data-asset-kind="boundary">
      <button
        type="button"
        className="palette-item"
        onClick={cardClick(() => onAddBoundary?.(), onDragHint)}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "copy";
          event.dataTransfer.setData(
            CATALOG_DRAG_MIME,
            serializeCatalogDragPayload({ type: "cloud-agnostic.boundary", assetKind: "group" }),
          );
          event.dataTransfer.setData("text/plain", "cloud-agnostic.boundary");
        }}
        title="Add a movable boundary · Drag onto the canvas"
        aria-label="Add boundary"
      >
        <span className="palette-thumb">
          <span className="boundary-card-icon" aria-hidden="true" />
        </span>
        <span className="palette-label">Boundary</span>
        <span className="group-card-meta">
          <span className="group-kind-badge">Movable</span>
        </span>
      </button>
    </div>
  );
  const visibleEntries = filteredEntries.slice(0, visibleCount);
  const hasMore = visibleCount < filteredEntries.length;
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of allEntries) {
      for (const cat of entry.categories) counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return counts;
  }, [allEntries]);
  const filteredLengthRef = useRef(filteredEntries.length);
  filteredLengthRef.current = filteredEntries.length;
  const handleNearEnd = useCallback(() => {
    setVisibleCount((current) => Math.min(current + ASSET_PAGE_SIZE, filteredLengthRef.current));
  }, []);

  useEffect(() => {
    setVisibleCount(ASSET_PAGE_SIZE);
  }, [category, filter, mode, provider, query]);

  useEffect(() => {
    if (!categoryOpen) return;
    const close = (event: PointerEvent) => {
      if (!categoryRef.current?.contains(event.target as Node)) setCategoryOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [categoryOpen]);

  useEffect(
    () => () => {
      if (categoryTypeaheadTimer.current !== undefined) {
        window.clearTimeout(categoryTypeaheadTimer.current);
      }
    },
    [],
  );

  const selectCategoryByTyping = (key: string) => {
    if (key.length !== 1 || !/[\p{L}\p{N}]/u.test(key)) return false;
    if (categoryTypeaheadTimer.current !== undefined) {
      window.clearTimeout(categoryTypeaheadTimer.current);
    }
    categoryTypeahead.current += key.toLocaleLowerCase();
    categoryTypeaheadTimer.current = window.setTimeout(() => {
      categoryTypeahead.current = "";
    }, 700);
    const typed = categoryTypeahead.current;
    const match =
      categories.find((item) => item.toLocaleLowerCase().startsWith(typed)) ??
      categories.find((item) => item.toLocaleLowerCase().startsWith(key.toLocaleLowerCase()));
    if (match) setCategory(match);
    return true;
  };

  const activate = (entry: CatalogEntry) => {
    // The add handler explains why; an item that cannot be placed is not "recent".
    if (providerConflict(lockedProvider, entry.provider)) {
      if (mode === "groups") onAddGroup(entry, (entry.groupKind as GroupKind) ?? "logical");
      else onAddService(entry);
      return;
    }
    const next = [entry.type, ...recents.filter((id) => id !== entry.type)];
    setRecents(next);
    rememberRecent(entry.type);
    if (mode === "groups") {
      onAddGroup(entry, (entry.groupKind as GroupKind) ?? "logical");
    } else {
      onAddService(entry);
    }
  };

  return (
    <div className="asset-browser" ref={rootRef}>
      {actionSlot &&
        createPortal(
          mode === "groups" ? (
            onAddBoundary && (
              <button
                type="button"
                className="drawer-header-action add-boundary-button"
                onClick={onAddBoundary}
                title="Add a movable boundary"
              >
                <IconPlus aria-hidden="true" />
                <span className="add-boundary-button__label">Add boundary</span>
              </button>
            )
          ) : customActive ? null : (
            <button
              type="button"
              className="drawer-header-action"
              disabled={importingSvg}
              onClick={() => fileRef.current?.click()}
            >
              <IconImport aria-hidden="true" />
              {importingSvg ? "Importing…" : "Import SVG"}
            </button>
          ),
          actionSlot,
        )}
      {mode === "resources" && (
        <input
          ref={fileRef}
          type="file"
          accept=".svg,image/svg+xml"
          hidden
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.currentTarget.value = "";
            if (!file) return;
            setImportingSvg(true);
            try {
              await onImportSvg(file);
            } finally {
              setImportingSvg(false);
            }
          }}
        />
      )}
      <div className={`asset-browser-toolbar${mode === "groups" ? " groups-toolbar" : ""}`}>
        <label className="drawer-search">
          <IconSearch aria-hidden="true" />
          <input
            ref={searchRef}
            className="drawer-search-input"
            value={query}
            maxLength={DIAGRAM_LIMITS.searchCharacters}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Escape") event.currentTarget.blur();
            }}
            placeholder={
              mode === "groups"
                ? "Search boundaries"
                : customActive
                  ? "Search your icons"
                  : "Search services across providers"
            }
            aria-label="Search catalog"
          />
          <span className="drawer-search-key" aria-hidden="true">
            <kbd>/</kbd>
          </span>
        </label>
      </div>

      <div className="asset-browser-controls">
        <div className="provider-tabs" role="tablist">
          {["all" as const, ...listProviders()].map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={!customActive && provider === item}
              className={!customActive && provider === item ? "is-active" : ""}
              onClick={() => {
                setShowCustom(false);
                setProvider(item);
                setCategory("");
              }}
            >
              <ProviderMark provider={item} />
              <span>{item === "cloud-agnostic" ? "Cloud" : PROVIDER_LABELS[item]}</span>
            </button>
          ))}
          {mode === "resources" && custom && (
            <button
              type="button"
              role="tab"
              aria-selected={customActive}
              className={customActive ? "is-active" : ""}
              onClick={() => {
                setShowCustom(true);
                setCategoryOpen(false);
              }}
            >
              <span>Custom</span>
            </button>
          )}
        </div>

        {mode === "resources" && !customActive && categories.length > 0 && (
          <div className="category-picker" ref={categoryRef}>
            <button
              type="button"
              className="category-picker__trigger"
              aria-haspopup="listbox"
              aria-expanded={categoryOpen}
              onClick={() => setCategoryOpen((open) => !open)}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setCategoryOpen(true);
                  return;
                }
                if (event.key === "Escape") {
                  setCategoryOpen(false);
                  return;
                }
                if (selectCategoryByTyping(event.key)) event.preventDefault();
              }}
            >
              <span>{category || "All categories"}</span>
              <span className="category-picker__chevron" aria-hidden="true" />
            </button>
            <span className="category-picker__count">
              {(category
                ? allEntries.filter((entry) => entry.categories.includes(category)).length
                : allEntries.length
              ).toLocaleString("en-US")}
            </span>
            {categoryOpen && (
              <div className="category-picker__menu" role="listbox" aria-label="Category">
                {
                  <button
                    type="button"
                    role="option"
                    aria-selected={!category}
                    className={!category ? "is-selected" : ""}
                    onClick={() => {
                      setCategory("");
                      setCategoryOpen(false);
                    }}
                  >
                    <span>All categories</span>
                    <small>{allEntries.length}</small>
                  </button>
                }
                {categories.map((item) => (
                  <button
                    key={item}
                    type="button"
                    role="option"
                    aria-selected={category === item}
                    className={category === item ? "is-selected" : ""}
                    onClick={() => {
                      setCategory(item);
                      setCategoryOpen(false);
                    }}
                  >
                    <span>{item}</span>
                    <small>{categoryCounts.get(item) ?? 0}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {!customActive && (
          <div className="asset-filters" role="group" aria-label="Catalog filters">
            <button type="button" className={filter === "all" ? "is-active" : ""} onClick={() => setFilter("all")}>
              All
            </button>
            <button
              type="button"
              className={filter === "favorites" ? "is-active" : ""}
              onClick={() => setFilter("favorites")}
            >
              Favorites
            </button>
            <button
              type="button"
              className={filter === "recent" ? "is-active" : ""}
              onClick={() => setFilter("recent")}
            >
              Recent
            </button>
          </div>
        )}
      </div>

      {customActive && custom ? (
        <CustomIconsPanel query={query} onDragHint={onDragHint} {...custom} />
      ) : (
        <>
          {visibleEntries.some((entry) => providerConflict(lockedProvider, entry.provider)) && (
            <p className="asset-unavailable-note">{lockedCatalogNote(lockedProvider)}</p>
          )}
          <div className="asset-browser-body">
            <AssetGrid
              lockedProvider={lockedProvider}
              leading={showBoundaryCard ? boundaryCard : undefined}
              entries={visibleEntries}
              favorites={favorites}
              variant={mode === "groups" ? "group" : "service"}
              onActivate={activate}
              onDragHint={onDragHint}
              onToggleFavorite={(type) => setFavorites(toggleFavorite(type))}
              onNearEnd={handleNearEnd}
            />
          </div>
          <div className="asset-browser-footer" aria-live="polite">
            {`Showing ${visibleEntries.length} of ${filteredEntries.length}${hasMore ? " · scroll for more" : ""}`}
          </div>
        </>
      )}
    </div>
  );
}
