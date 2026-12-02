import { DIAGRAM_LIMITS, normalizeSingleLineText, utf8ByteLength } from "@dumb-diagrams/runtime/core";
import { sanitizeSvgResult } from "@dumb-diagrams/runtime/render";
import { err, ok, type Result } from "neverthrow";

/** A personal icon collection. It lives outside documents; placing an icon embeds a copy in the diagram. */
export type CustomIcon = { id: string; name: string; folderId?: string; svg: string; hash: string };
export type CustomFolder = { id: string; name: string };
export type CustomLibrary = { version: 1; folders: CustomFolder[]; icons: CustomIcon[] };
export type NewIcon = { name: string; svg: string; folder?: string; folderId?: string };
export type IconRejection = { name: string; message: string };
export type AddedIcons = { library: CustomLibrary; added: number; duplicates: number; rejected: IconRejection[] };
export type LibraryError = { code: "name" | "folder-limit"; message: string };
type NewId = () => string;

/** The directory an exported library unzips to. */
export const EXPORT_ROOT = "custom-icons";
export const LIBRARY_LIMITS = { icons: 1000, folders: 100, totalBytes: 20 * 1024 * 1024, nameCharacters: 80 } as const;

const randomId: NewId = () => crypto.randomUUID();

export function emptyLibrary(): CustomLibrary {
  return { version: 1, folders: [], icons: [] };
}

/** A name as the library stores it: one line, cut to length. Cuts between characters, never inside one. */
export function cleanName(raw: string): string {
  return Array.from(normalizeSingleLineText(raw)).slice(0, LIBRARY_LIMITS.nameCharacters).join("").trim();
}

/** A long file or icon name cut short for a message. */
export function shortName(name: string, max = 40): string {
  const characters = Array.from(name);
  return characters.length > max
    ? `${characters
        .slice(0, max - 1)
        .join("")
        .trimEnd()}…`
    : name;
}

function folderByName(library: CustomLibrary, name: string): CustomFolder | undefined {
  const wanted = name.toLocaleLowerCase();
  return library.folders.find((folder) => folder.name.toLocaleLowerCase() === wanted);
}

/** Folder names are unique, so asking for an existing name returns that folder. */
export function createFolder(
  library: CustomLibrary,
  rawName: string,
  newId: NewId = randomId,
): Result<{ library: CustomLibrary; folderId: string }, LibraryError> {
  const name = cleanName(rawName);
  if (!name) return err({ code: "name", message: "Give the folder a name." });
  const existing = folderByName(library, name);
  if (existing) return ok({ library, folderId: existing.id });
  if (library.folders.length >= LIBRARY_LIMITS.folders)
    return err({ code: "folder-limit", message: `The library holds up to ${LIBRARY_LIMITS.folders} folders.` });
  const folder = { id: newId(), name };
  return ok({ library: { ...library, folders: [...library.folders, folder] }, folderId: folder.id });
}

export function renameFolder(
  library: CustomLibrary,
  folderId: string,
  rawName: string,
): Result<CustomLibrary, LibraryError> {
  const name = cleanName(rawName);
  if (!name) return err({ code: "name", message: "Give the folder a name." });
  const clash = folderByName(library, name);
  if (clash && clash.id !== folderId) return err({ code: "name", message: `A folder named ${name} already exists.` });
  return ok({
    ...library,
    folders: library.folders.map((folder) => (folder.id === folderId ? { ...folder, name } : folder)),
  });
}

/** Removing a folder keeps its icons; they become unfiled. */
export function deleteFolder(library: CustomLibrary, folderId: string): CustomLibrary {
  return {
    ...library,
    folders: library.folders.filter((folder) => folder.id !== folderId),
    icons: library.icons.map(({ folderId: current, ...icon }) =>
      current && current !== folderId ? { ...icon, folderId: current } : icon,
    ),
  };
}

export function addIcons(library: CustomLibrary, items: readonly NewIcon[], newId: NewId = randomId): AddedIcons {
  let next = library;
  let totalBytes = library.icons.reduce((sum, icon) => sum + utf8ByteLength(icon.svg), 0);
  let added = 0;
  let duplicates = 0;
  const rejected: IconRejection[] = [];
  for (const item of items) {
    const name = cleanName(item.name) || "Icon";
    const reject = (message: string) => rejected.push({ name, message });
    if (utf8ByteLength(item.svg) > DIAGRAM_LIMITS.svgBytes) {
      reject("larger than 256 KiB");
      continue;
    }
    const safe = sanitizeSvgResult(item.svg);
    if (safe.isErr()) {
      reject(safe.error.message);
      continue;
    }
    let folderId = next.folders.some((folder) => folder.id === item.folderId) ? item.folderId : undefined;
    if (item.folder && !folderId) {
      const folder = createFolder(next, item.folder, newId);
      if (folder.isErr()) {
        reject(folder.error.message);
        continue;
      }
      next = folder.value.library;
      folderId = folder.value.folderId;
    }
    if (next.icons.some((icon) => icon.hash === safe.value.hash && icon.folderId === folderId)) {
      duplicates += 1;
      continue;
    }
    const bytes = utf8ByteLength(safe.value.content);
    if (next.icons.length >= LIBRARY_LIMITS.icons || totalBytes + bytes > LIBRARY_LIMITS.totalBytes) {
      reject("the library is full");
      continue;
    }
    totalBytes += bytes;
    added += 1;
    const icon: CustomIcon = { id: newId(), name, svg: safe.value.content, hash: safe.value.hash };
    next = { ...next, icons: [...next.icons, folderId ? { ...icon, folderId } : icon] };
  }
  return { library: next, added, duplicates, rejected };
}

export function updateIcon(
  library: CustomLibrary,
  iconId: string,
  change: { name?: string; folderId?: string | null },
): CustomLibrary {
  return {
    ...library,
    icons: library.icons.map((icon) => {
      if (icon.id !== iconId) return icon;
      const { folderId: current, ...rest } = icon;
      const requested = change.folderId === undefined ? current : (change.folderId ?? undefined);
      const folderId = library.folders.some((folder) => folder.id === requested) ? requested : undefined;
      const name = change.name === undefined ? icon.name : cleanName(change.name) || icon.name;
      return folderId ? { ...rest, name, folderId } : { ...rest, name };
    }),
  };
}

export function removeIcon(library: CustomLibrary, iconId: string): CustomLibrary {
  return { ...library, icons: library.icons.filter((icon) => icon.id !== iconId) };
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object";

/** Stored data is untrusted: every folder is re-checked and every icon sanitized again. */
export function parseLibrary(value: unknown): CustomLibrary {
  if (!isRecord(value) || value.version !== 1) return emptyLibrary();
  const folders = (Array.isArray(value.folders) ? value.folders : []).filter(
    (folder): folder is CustomFolder =>
      isRecord(folder) && typeof folder.id === "string" && typeof folder.name === "string",
  );
  const icons = (Array.isArray(value.icons) ? value.icons : []).flatMap((icon): CustomIcon[] => {
    if (!isRecord(icon) || typeof icon.id !== "string" || typeof icon.name !== "string" || typeof icon.svg !== "string")
      return [];
    const safe = sanitizeSvgResult(icon.svg);
    if (safe.isErr()) return [];
    const base = { id: icon.id, name: cleanName(icon.name) || "Icon", svg: safe.value.content, hash: safe.value.hash };
    return [
      folders.some((folder) => folder.id === icon.folderId) ? { ...base, folderId: icon.folderId as string } : base,
    ];
  });
  return { version: 1, folders, icons };
}

function fileSafe(name: string): string {
  return (
    name
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
      .replace(/^\.+/, "")
      .trim() || "icon"
  );
}

/** One SVG per icon, one directory per folder: the layout "Import folder" reads back. */
export function libraryFiles(library: CustomLibrary): Array<{ path: string; content: string }> {
  const used = new Set<string>();
  return library.icons.map((icon) => {
    const folder = library.folders.find((candidate) => candidate.id === icon.folderId);
    const directory = folder ? `${fileSafe(folder.name)}/` : "";
    const base = fileSafe(icon.name);
    let path = `${EXPORT_ROOT}/${directory}${base}.svg`;
    for (let copy = 2; used.has(path.toLocaleLowerCase()); copy += 1)
      path = `${EXPORT_ROOT}/${directory}${base} ${copy}.svg`;
    used.add(path.toLocaleLowerCase());
    const content = icon.svg.includes("xmlns=")
      ? icon.svg
      : icon.svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    return { path, content };
  });
}

export function svgDataUrl(svg: string): string {
  const standalone = svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standalone)}`;
}
