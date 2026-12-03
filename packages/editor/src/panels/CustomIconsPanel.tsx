import { type DragEvent, useRef, useState } from "react";

import { DIAGRAM_LIMITS } from "@dumb-diagrams/runtime/core";

import { CUSTOM_ICON_DRAG_MIME, parseCustomIconDragPayload, type CustomIconDragPayload } from "../catalog-dnd";
import type { PlaceableIcon } from "../model/custom-icon-placement";
import {
  addIcons,
  createFolder,
  deleteFolder,
  libraryFiles,
  LIBRARY_LIMITS,
  removeIcon,
  renameFolder,
  shortName,
  svgDataUrl,
  updateIcon,
  type AddedIcons,
  type CustomFolder,
  type CustomIcon,
} from "../model/custom-library";
import { useCustomLibrary } from "../state/custom-library-store";
import { describeChanges, describeRejected, ICON_ACCEPT, readIconFiles } from "../state/icon-files";
import { createZip } from "../state/zip";
import { cardClick } from "./card-activation";
import { IconCaret, IconClose, IconEdit, IconExport, IconFolderOpen, IconImport, IconPlus } from "../ui/icons";
import { Select } from "../ui/Select";

export type EmbeddedIcon = { assetId: string; name: string; label?: string; svg: string };

const UNFILED = "";
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer.types).includes("Files");

function IconCard({
  name,
  svg,
  payload,
  onActivate,
  onDragHint,
  action,
}: {
  name: string;
  svg: string;
  payload: CustomIconDragPayload;
  onActivate: () => void;
  onDragHint: () => void;
  action?: { label: string; icon: React.ReactNode; onClick: () => void; pressed?: boolean };
}) {
  return (
    <div className="palette-card custom-icon-card">
      <button
        type="button"
        className="palette-item"
        onClick={cardClick(onActivate, onDragHint)}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "copyMove";
          event.dataTransfer.setData(CUSTOM_ICON_DRAG_MIME, JSON.stringify(payload));
          event.dataTransfer.setData("text/plain", name);
        }}
        title={`${name} · Drag onto the canvas`}
        aria-label={`Add ${name}`}
      >
        <span className="palette-thumb">
          <img src={svgDataUrl(svg)} alt="" width={40} height={40} draggable={false} />
        </span>
        <span className="palette-label">{name}</span>
      </button>
      <button
        type="button"
        className="palette-add"
        aria-label={`Add ${name} to canvas`}
        title={`Add ${name} to the canvas`}
        onClick={onActivate}
      >
        Add
      </button>
      {action && (
        <button
          type="button"
          className="custom-icon-action"
          aria-label={action.label}
          aria-pressed={action.pressed}
          title={action.label}
          onClick={action.onClick}
        >
          {action.icon}
        </button>
      )}
    </div>
  );
}

function NameForm({
  initial = "",
  label,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: string;
  label: string;
  submitLabel: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="custom-name-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) onSubmit(name);
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") onCancel();
      }}
    >
      <input
        // biome-ignore lint/a11y/noAutofocus: the field appears in response to the button that asks for a name.
        autoFocus
        value={name}
        maxLength={LIBRARY_LIMITS.nameCharacters}
        onChange={(event) => setName(event.target.value)}
        aria-label={label}
        placeholder={label}
      />
      <button type="submit" disabled={!name.trim()}>
        {submitLabel}
      </button>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}

function IconEditor({
  icon,
  folders,
  onChange,
  onDelete,
  onClose,
}: {
  icon: CustomIcon;
  folders: CustomFolder[];
  onChange: (change: { name?: string; folderId?: string | null }) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(icon.name);
  const [confirming, setConfirming] = useState(false);
  const commitName = () => {
    if (name.trim() && name !== icon.name) onChange({ name });
  };
  return (
    <section
      className="custom-icon-editor"
      aria-label={`Edit ${icon.name}`}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") onClose();
      }}
    >
      <label>
        <span>Name</span>
        <input
          value={name}
          maxLength={LIBRARY_LIMITS.nameCharacters}
          onChange={(event) => setName(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            commitName();
            onClose();
          }}
        />
      </label>
      <div className="custom-icon-editor__folder">
        <span id={`folder-of-${icon.id}`}>Folder</span>
        <Select
          aria-labelledby={`folder-of-${icon.id}`}
          value={icon.folderId ?? UNFILED}
          options={[
            { value: UNFILED, label: "Unfiled" },
            ...folders.map((folder) => ({ value: folder.id, label: folder.name })),
          ]}
          onChange={(folderId) => onChange({ folderId: folderId || null })}
        />
      </div>
      <div className="custom-icon-editor__actions">
        <button type="button" className="is-danger" onClick={() => (confirming ? onDelete() : setConfirming(true))}>
          {confirming ? "Confirm delete" : "Delete from library"}
        </button>
        <button type="button" onClick={onClose}>
          Done
        </button>
      </div>
    </section>
  );
}

/** The "Custom" library: icons already embedded in this diagram, plus a personal collection kept in this browser. */
export function CustomIconsPanel({
  query,
  embedded,
  onPlace,
  onNotify,
  onDragHint,
}: {
  onDragHint: () => void;
  query: string;
  embedded: EmbeddedIcon[];
  onPlace: (icons: PlaceableIcon[]) => void;
  onNotify: (message: string) => void;
}) {
  const { library, change } = useCustomLibrary(onNotify);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [naming, setNaming] = useState<{ folderId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  const needle = query.trim().toLocaleLowerCase();
  const matches = (name: string) => !needle || name.toLocaleLowerCase().includes(needle);
  const icons = library.icons.filter((icon) => matches(icon.name));
  const libraryNames = new Map(library.icons.map((icon) => [icon.svg, icon.name]));
  // Placed icons have no label of their own, so the library's name for the same picture comes next.
  const inDiagram = embedded
    .map((icon) => ({ ...icon, name: icon.label ?? libraryNames.get(icon.svg) ?? icon.name }))
    .filter((icon) => matches(icon.name));
  const stored = new Set(library.icons.map((icon) => icon.svg));

  const importFiles = async (files: File[], folderId?: string) => {
    if (!files.length) return;
    setBusy(true);
    const read = await readIconFiles(files);
    let summary: AddedIcons | undefined;
    const saved =
      read.icons.length > 0 &&
      (await change((current) => {
        summary = addIcons(
          current,
          read.icons.map((icon) => (folderId ? { ...icon, folder: undefined, folderId } : icon)),
        );
        return summary.library;
      }));
    setBusy(false);
    if (read.icons.length > 0 && !saved) return;
    const rejected = [...read.rejected, ...(summary?.rejected ?? [])];
    const parts = [
      summary ? `Added ${plural(summary.added, "icon")}` : "",
      summary?.duplicates ? `${summary.duplicates} already there` : "",
      ...describeChanges(read),
      rejected.length ? `skipped ${describeRejected(rejected)}` : "",
    ].filter(Boolean);
    onNotify(parts.join(" · ") || "No SVG, PNG, JPEG or WebP images found");
  };

  const save = async (icon: EmbeddedIcon) => {
    let summary: AddedIcons | undefined;
    const saved = await change((current) => {
      summary = addIcons(current, [{ name: icon.name, svg: icon.svg }]);
      return summary.library;
    });
    if (!saved || !summary) return;
    const [rejected] = summary.rejected;
    if (rejected) onNotify(`Not saved: ${rejected.message}`);
    else
      onNotify(
        summary.duplicates
          ? `${shortName(icon.name)} is already in your library`
          : `Saved ${shortName(icon.name)} to your library`,
      );
  };

  const exportLibrary = () => {
    const url = URL.createObjectURL(new Blob([createZip(libraryFiles(library))], { type: "application/zip" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "dumb-diagrams-custom-icons.zip";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  const submitFolder = async (name: string) => {
    const folderId = naming?.folderId;
    let failure: string | undefined;
    const saved = await change((current) => {
      const result = folderId
        ? renameFolder(current, folderId, name)
        : createFolder(current, name).map((created) => created.library);
      if (result.isErr()) {
        failure = result.error.message;
        return current;
      }
      return result.value;
    });
    if (failure) onNotify(failure);
    else if (saved) setNaming(null);
  };

  /** Folder headers accept library icons (to move them) and files (to import into the folder). */
  const dropZone = (folderId: string) => ({
    onDragOver: (event: DragEvent) => {
      const types = Array.from(event.dataTransfer.types);
      if (!types.includes(CUSTOM_ICON_DRAG_MIME) && !types.includes("Files")) return;
      event.preventDefault();
      event.stopPropagation();
      setDropTarget(folderId);
    },
    onDragLeave: () => setDropTarget(null),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setDropTarget(null);
      if (hasFiles(event)) {
        void importFiles(Array.from(event.dataTransfer.files), folderId || undefined);
        return;
      }
      const payload = parseCustomIconDragPayload(event.dataTransfer.getData(CUSTOM_ICON_DRAG_MIME));
      if (!payload) return;
      if (payload.id) {
        const { id } = payload;
        void change((current) => updateIcon(current, id, { folderId: folderId || null }));
        return;
      }
      // An icon from "In this diagram" is not in the library yet, so dropping it on a folder saves it there.
      const svg = "svg" in payload ? payload.svg : embedded.find((icon) => icon.assetId === payload.assetId)?.svg;
      if (svg) void change((current) => addIcons(current, [{ name: payload.name, svg, folderId }]).library);
    },
  });

  const grid = (items: CustomIcon[]) => (
    <>
      <div className="palette-grid asset-grid custom-icon-grid">
        {items.map((icon) => (
          <IconCard
            key={icon.id}
            name={icon.name}
            svg={icon.svg}
            payload={{ id: icon.id, name: icon.name, svg: icon.svg }}
            onDragHint={onDragHint}
            onActivate={() => onPlace([{ name: icon.name, svg: icon.svg }])}
            action={{
              label: `Edit ${icon.name}`,
              icon: <IconEdit />,
              pressed: editing === icon.id,
              onClick: () => setEditing(editing === icon.id ? null : icon.id),
            }}
          />
        ))}
      </div>
      {items
        .filter((icon) => icon.id === editing)
        .map((icon) => (
          <IconEditor
            key={icon.id}
            icon={icon}
            folders={library.folders}
            onChange={(update) => void change((current) => updateIcon(current, icon.id, update))}
            onDelete={() => void change((current) => removeIcon(current, icon.id))}
            onClose={() => setEditing(null)}
          />
        ))}
    </>
  );

  const unfiled = icons.filter((icon) => !icon.folderId);
  const folders = [...library.folders]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((folder) => ({ folder, items: icons.filter((icon) => icon.folderId === folder.id) }))
    .filter(({ folder, items }) => !needle || items.length > 0 || matches(folder.name));
  const isEmpty = library.icons.length === 0 && library.folders.length === 0;

  return (
    <>
      <div className="custom-icon-toolbar" role="toolbar" aria-label="Custom icon library">
        <button type="button" className="is-primary" disabled={busy} onClick={() => filesRef.current?.click()}>
          <IconImport />
          {busy ? "Importing…" : "Import icons"}
        </button>
        <button type="button" disabled={busy} onClick={() => folderRef.current?.click()}>
          <IconFolderOpen />
          Import folder
        </button>
        <button type="button" onClick={() => setNaming({})}>
          <IconPlus />
          New folder
        </button>
        <input
          ref={filesRef}
          type="file"
          accept={ICON_ACCEPT}
          multiple
          hidden
          data-testid="custom-icon-files"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.currentTarget.value = "";
            void importFiles(files);
          }}
        />
        <input
          ref={(input) => {
            folderRef.current = input;
            input?.setAttribute("webkitdirectory", "");
          }}
          type="file"
          multiple
          hidden
          data-testid="custom-icon-folder"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.currentTarget.value = "";
            void importFiles(files);
          }}
        />
      </div>
      <p className="custom-icon-formats">SVG is best; PNG, JPEG, WebP work · square, transparent, 128px+</p>
      {naming && !naming.folderId && (
        <NameForm label="Folder name" submitLabel="Create" onSubmit={submitFolder} onCancel={() => setNaming(null)} />
      )}

      <div
        className="asset-browser-body custom-icon-body"
        onDragOver={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDrop={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          void importFiles(Array.from(event.dataTransfer.files));
        }}
      >
        {inDiagram.length > 0 && (
          <section className="custom-section" aria-label="In this diagram">
            <h3>
              In this diagram <small>{`${embedded.length} of ${DIAGRAM_LIMITS.assets}`}</small>
            </h3>
            <div className="palette-grid asset-grid custom-icon-grid">
              {inDiagram.map((icon) => (
                <IconCard
                  key={icon.assetId}
                  name={icon.name}
                  svg={icon.svg}
                  payload={{ name: icon.name, assetId: icon.assetId }}
                  onDragHint={onDragHint}
                  onActivate={() => onPlace([{ name: icon.name, assetId: icon.assetId }])}
                  action={
                    stored.has(icon.svg)
                      ? undefined
                      : { label: `Save ${icon.name} to library`, icon: <IconPlus />, onClick: () => void save(icon) }
                  }
                />
              ))}
            </div>
          </section>
        )}

        <section className="custom-section" aria-label="My library">
          <h3>My library</h3>
          {isEmpty && (
            <div className="palette-empty custom-icon-empty">
              <strong>No icons yet</strong>
              <span>Import files or drop them here. They stay in this browser and are available in every diagram.</span>
            </div>
          )}
          {needle && !isEmpty && !icons.length && !folders.length && (
            <div className="palette-empty">No icons match this search.</div>
          )}
          {folders.map(({ folder, items }) => {
            const open = Boolean(needle) || !collapsed.has(folder.id);
            return (
              <div key={folder.id} className="custom-folder" data-folder={folder.name}>
                <div
                  className={`custom-folder__header${dropTarget === folder.id ? " is-drop-target" : ""}`}
                  {...dropZone(folder.id)}
                >
                  {naming?.folderId === folder.id ? (
                    <NameForm
                      initial={folder.name}
                      label="Folder name"
                      submitLabel="Rename"
                      onSubmit={submitFolder}
                      onCancel={() => setNaming(null)}
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        className="custom-folder__toggle"
                        aria-expanded={open}
                        onClick={() =>
                          setCollapsed((current) => {
                            const next = new Set(current);
                            if (!next.delete(folder.id)) next.add(folder.id);
                            return next;
                          })
                        }
                      >
                        <IconCaret />
                        <span>{folder.name}</span>
                        <small>{items.length}</small>
                      </button>
                      <button
                        type="button"
                        aria-label={`Rename folder ${folder.name}`}
                        title="Rename folder"
                        onClick={() => setNaming({ folderId: folder.id })}
                      >
                        <IconEdit />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove folder ${folder.name}`}
                        title="Remove folder (its icons move to Unfiled)"
                        onClick={() => void change((current) => deleteFolder(current, folder.id))}
                      >
                        <IconClose />
                      </button>
                    </>
                  )}
                </div>
                {open &&
                  (items.length ? (
                    grid(items)
                  ) : (
                    <p className="custom-folder__hint">Drag icons or files onto the folder name.</p>
                  ))}
              </div>
            );
          })}
          {library.folders.length > 0 && library.icons.length > 0 && (!needle || unfiled.length > 0) && (
            <div className="custom-folder" data-folder="Unfiled">
              <div
                className={`custom-folder__header is-unfiled${dropTarget === UNFILED ? " is-drop-target" : ""}`}
                {...dropZone(UNFILED)}
              >
                <span className="custom-folder__title">
                  Unfiled <small>{unfiled.length}</small>
                </span>
              </div>
              {unfiled.length > 0 && grid(unfiled)}
            </div>
          )}
          {library.folders.length === 0 && unfiled.length > 0 && grid(unfiled)}
        </section>
      </div>
      <div className="asset-browser-footer custom-icon-footer">
        <span aria-live="polite">{`${plural(library.icons.length, "icon")} · stored in this browser`}</span>
        <button
          type="button"
          disabled={!library.icons.length}
          onClick={exportLibrary}
          title="Download the library as folders of SVG files"
        >
          <IconExport />
          Export .zip
        </button>
      </div>
    </>
  );
}
