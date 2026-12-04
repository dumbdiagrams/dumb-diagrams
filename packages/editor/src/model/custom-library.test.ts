import { createEmptyDocument, validateDocumentConstraints } from "@dumb-diagrams/runtime/core";
import { parseDgmResult, printDgm } from "@dumb-diagrams/runtime/dsl";
import { layoutDocument } from "@dumb-diagrams/runtime/layout";
import { sanitizeSvgResult } from "@dumb-diagrams/runtime/render";
import { describe, expect, it } from "vitest";
import { deleteSelection } from "../editor-model";
import { importSvgAssetResult } from "./asset-import";
import { duplicateSelectionResult } from "./clipboard";
import { documentIcons, placeCustomIcons } from "./custom-icon-placement";
import { resourceName } from "./resource-display";
import {
  addIcons,
  cleanName,
  createFolder,
  deleteFolder,
  emptyLibrary,
  libraryFiles,
  parseLibrary,
  renameFolder,
  shortName,
  updateIcon,
} from "./custom-library";

const square = (fill: string) => `<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="${fill}"/></svg>`;
const ids = () => {
  let next = 0;
  return () => `id-${++next}`;
};

describe("custom icon library", () => {
  it("files icons into folders, reusing a folder of the same name", () => {
    const result = addIcons(
      emptyLibrary(),
      [
        { name: "Red", svg: square("red"), folder: "Brand" },
        { name: "Blue", svg: square("blue"), folder: "brand" },
        { name: "Loose", svg: square("green") },
      ],
      ids(),
    );
    expect(result.added).toBe(3);
    expect(result.library.folders.map((folder) => folder.name)).toEqual(["Brand"]);
    expect(result.library.icons.map((icon) => icon.folderId)).toEqual(["id-1", "id-1", undefined]);
  });

  it("skips an icon already in the same folder and reports unsafe or oversized files", () => {
    const first = addIcons(emptyLibrary(), [{ name: "Red", svg: square("red") }], ids());
    const again = addIcons(first.library, [
      { name: "Red copy", svg: square("red") },
      { name: "Broken", svg: "<html></html>" },
      { name: "Huge", svg: `<svg viewBox="0 0 1 1"><desc>${"x".repeat(300_000)}</desc></svg>` },
    ]);
    expect(again.duplicates).toBe(1);
    expect(again.added).toBe(0);
    expect(again.rejected.map((item) => item.name)).toEqual(["Broken", "Huge"]);
  });

  it("keeps icons when their folder is removed, and moves them between folders", () => {
    const added = addIcons(emptyLibrary(), [{ name: "Red", svg: square("red"), folder: "A" }], ids());
    const other = createFolder(added.library, "B", () => "b")._unsafeUnwrap();
    const moved = updateIcon(other.library, "id-2", { folderId: "b", name: "  Crimson  " });
    expect(moved.icons[0]).toMatchObject({ folderId: "b", name: "Crimson" });
    expect(renameFolder(moved, "b", "a").isErr()).toBe(true);
    const removed = deleteFolder(moved, "b");
    expect(removed.icons).toHaveLength(1);
    expect(removed.icons[0]).not.toHaveProperty("folderId");
  });

  it("sanitizes stored data again and ignores anything malformed", () => {
    const stored = addIcons(emptyLibrary(), [{ name: "Red", svg: square("red") }], ids()).library;
    expect(parseLibrary(structuredClone(stored))).toEqual(stored);
    expect(parseLibrary({ version: 1, folders: [null], icons: [{ id: "x", name: "bad", svg: "nope" }, 4] })).toEqual(
      emptyLibrary(),
    );
    expect(parseLibrary(undefined)).toEqual(emptyLibrary());
  });

  it("trims a long downloaded file name instead of refusing it", () => {
    const long = `Arch_${"Amazon-Simple-Storage-Service_".repeat(8)}64`;
    const added = addIcons(emptyLibrary(), [{ name: long, svg: square("red") }], ids());
    expect(added.rejected).toEqual([]);
    expect(added.library.icons[0]!.name).toBe(long.slice(0, 80));
    const stored = { ...added.library, icons: [{ ...added.library.icons[0]!, name: long }] };
    expect(parseLibrary(stored).icons[0]!.name).toBe(long.slice(0, 80));
    // The cut falls between characters, so an emoji is never halved.
    expect(cleanName(`${"a".repeat(79)}😀tail`)).toBe(`${"a".repeat(79)}😀`);
    expect(shortName(long)).toBe(`${long.slice(0, 39)}…`);
    expect(shortName("Short")).toBe("Short");
  });

  it("exports one uniquely named SVG per icon inside its folder", () => {
    const library = addIcons(
      emptyLibrary(),
      [
        { name: "Mark", svg: square("red"), folder: "Brand/Logos" },
        { name: "Mark", svg: square("blue"), folder: "Brand/Logos" },
        { name: "../x", svg: square("green") },
      ],
      ids(),
    ).library;
    const files = libraryFiles(library);
    expect(files.map((file) => file.path)).toEqual([
      "custom-icons/Brand-Logos/Mark.svg",
      "custom-icons/Brand-Logos/Mark 2.svg",
      "custom-icons/-x.svg",
    ]);
    expect(files.every((file) => file.content.includes('xmlns="http://www.w3.org/2000/svg"'))).toBe(true);
  });
});

describe("custom icons in a diagram", () => {
  const place = (count: number) => {
    const placed = placeCustomIcons(
      createEmptyDocument("icons"),
      Array.from({ length: count }, () => ({ name: "Red", svg: square("red") })),
      undefined,
      { x: 10, y: 20 },
    );
    expect(placed.failures).toEqual([]);
    return placed;
  };

  it("embeds an icon once however often it is placed or duplicated", () => {
    const placed = place(2);
    expect(placed.doc.assets).toHaveLength(1);
    const copy = duplicateSelectionResult(
      placed.doc,
      [{ kind: "resource", id: placed.ids[0]! }],
      layoutDocument(placed.doc),
    )._unsafeUnwrap();
    expect(copy.doc.assets).toHaveLength(1);
    expect(copy.doc.resources).toHaveLength(3);
  });

  it("does not embed an icon twice after the diagram is reopened from source", () => {
    const source = printDgm(place(1).doc);
    const reopened = parseDgmResult(source)._unsafeUnwrap();
    const again = importSvgAssetResult(reopened, square("red"))._unsafeUnwrap();
    expect(again.doc.assets).toHaveLength(1);
    const asset = reopened.assets![0]!;
    expect(sanitizeSvgResult(asset.content)._unsafeUnwrap().content).toBe(asset.content);
    expect(documentIcons(reopened)).toMatchObject([{ assetId: asset.id, name: "red" }]);
  });

  it("places an icon without a label and keeps its file name in the asset id", () => {
    const long = `1_${"Very Long Downloaded Icon Name ".repeat(10)}`;
    const placed = placeCustomIcons(
      createEmptyDocument("icons"),
      [
        { name: long, svg: square("red") },
        { name: "图标", svg: square("blue") },
        { name: long, svg: square("green") },
      ],
      undefined,
      { x: 0, y: 0 },
    );
    expect(placed.failures).toEqual([]);
    expect(placed.doc.resources.map((resource) => resource.label)).toEqual([{}, {}, {}]);
    const assetIds = placed.doc.assets!.map((asset) => asset.id);
    expect(assetIds).toEqual([
      "very-long-downloaded-icon-name-very-long-downloa",
      "icon",
      "very-long-downloaded-icon-name-very-long-downloa-2",
    ]);
    const reopened = parseDgmResult(printDgm(placed.doc))._unsafeUnwrap();
    expect(validateDocumentConstraints(reopened)).toEqual([]);
    expect(reopened.resources.map((resource) => resourceName(resource, "Server"))).toEqual([
      assetIds[0],
      "Custom",
      assetIds[2],
    ]);
    expect(layoutDocument(reopened).nodes.flatMap((node) => node.serviceLines ?? [])).toEqual([]);
  });

  it("names an embedded icon after any of its users that has a label", () => {
    const placed = place(2);
    expect(documentIcons(placed.doc)[0]!.label).toBeUndefined();
    placed.doc.resources[1]!.label = { service: "Billing" };
    expect(documentIcons(placed.doc)[0]).toMatchObject({ name: "Billing", label: "Billing" });
  });

  it("drops an embedded icon only when its last user is deleted", () => {
    const placed = place(2);
    const one = deleteSelection(placed.doc, [{ kind: "resource", id: placed.ids[0]! }]);
    expect(one.assets).toHaveLength(1);
    const none = deleteSelection(one, [{ kind: "resource", id: placed.ids[1]! }]);
    expect(none.assets).toEqual([]);
    expect(placed.doc.assets).toHaveLength(1);
  });

  it("reports the embedding limit instead of exceeding it", () => {
    const placed = placeCustomIcons(
      createEmptyDocument("icons"),
      Array.from({ length: 51 }, (_, index) => ({ name: `Icon ${index}`, svg: square(`rgb(${index},0,0)`) })),
      undefined,
      { x: 0, y: 0 },
    );
    expect(placed.doc.assets).toHaveLength(50);
    expect(placed.failures).toHaveLength(1);
  });
});
