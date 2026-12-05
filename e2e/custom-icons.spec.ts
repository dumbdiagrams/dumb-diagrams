import { expect, test, type Page } from "@playwright/test";

import { waitForStudioReady } from "./support/helpers";

const icon = (name: string, fill: string) => ({
  name: `${name}.svg`,
  mimeType: "image/svg+xml",
  buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="${fill}"/></svg>`),
});

async function openCustomTab(page: Page) {
  await page.getByRole("button", { name: "Resources", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Resources", exact: true });
  await drawer.getByRole("tab", { name: "Custom" }).click();
  return drawer;
}

test("keeps a personal icon library with folders and places icons on the canvas", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  let drawer = await openCustomTab(page);
  await drawer.getByTestId("custom-icon-files").setInputFiles([icon("Ledger", "purple"), icon("Worker", "green")]);
  const cards = drawer.locator('section[aria-label="My library"] .custom-icon-card');
  await expect(cards).toHaveCount(2);
  await expect
    .poll(() => cards.locator("img").evaluateAll((images) => images.every((image) => (image as HTMLImageElement).naturalWidth > 0)))
    .toBe(true);

  await drawer.getByRole("button", { name: "New folder" }).click();
  await drawer.getByRole("textbox", { name: "Folder name" }).fill("Platform");
  await drawer.getByRole("textbox", { name: "Folder name" }).press("Enter");
  const folder = drawer.locator('.custom-folder[data-folder="Platform"]');
  await drawer.getByRole("button", { name: "Add Worker", exact: true }).dragTo(folder.locator(".custom-folder__header"));
  await expect(folder.locator(".custom-icon-card")).toHaveCount(1);

  const canvas = page.getByTestId("canvas-stage");
  const box = (await canvas.boundingBox())!;
  const resources = page.locator('[data-entity-kind="resource"]');
  await drawer
    .getByRole("button", { name: "Add Ledger", exact: true })
    .dragTo(canvas, { targetPosition: { x: box.width * 0.6, y: box.height * 0.4 } });
  await expect(resources).toHaveCount(1);
  await expect(drawer.locator('section[aria-label="In this diagram"] .custom-icon-card')).toHaveCount(1);

  // An image dropped straight onto the canvas becomes an icon there.
  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></svg>';
    transfer.items.add(new File([svg], "Dropped.svg", { type: "image/svg+xml" }));
    return transfer;
  });
  const drop = { clientX: box.x + box.width * 0.7, clientY: box.y + box.height * 0.65, dataTransfer: data };
  await canvas.dispatchEvent("dragover", drop);
  await canvas.dispatchEvent("drop", drop);
  await expect(resources).toHaveCount(2);

  const download = page.waitForEvent("download");
  await drawer.getByRole("button", { name: "Export .zip" }).click();
  expect((await download).suggestedFilename()).toBe("dumb-diagrams-custom-icons.zip");

  await page.reload();
  await waitForStudioReady(page);
  drawer = await openCustomTab(page);
  await expect(drawer.locator('section[aria-label="My library"] .custom-icon-card')).toHaveCount(2);
  await expect(drawer.locator('.custom-folder[data-folder="Platform"] .custom-icon-card')).toHaveCount(1);
});

test("keeps the accepted formats visible when the library has only empty folders", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  const drawer = await openCustomTab(page);
  const formats = drawer.getByText("SVG is best; PNG, JPEG, WebP work");
  await expect(formats).toBeVisible();
  await drawer.getByRole("button", { name: "New folder" }).click();
  await drawer.getByRole("textbox", { name: "Folder name" }).fill("Empty");
  await drawer.getByRole("textbox", { name: "Folder name" }).press("Enter");
  await expect(drawer.locator('.custom-folder[data-folder="Empty"]')).toBeVisible();
  await expect(drawer.locator('.custom-folder[data-folder="Unfiled"]')).toHaveCount(0);
  await expect(formats).toBeVisible();
});

test("accepts very long downloaded file names without labelling the icon", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  const long = `Arch_${"Amazon-Simple-Storage-Service_".repeat(7)}64`;
  expect(long.length).toBeGreaterThan(120);
  const resources = page.locator('[data-entity-kind="resource"]');
  const canvasText = page.locator(".diagram-svg text", { hasText: "Amazon" });
  await page.getByRole("button", { name: "Resources", exact: true }).click();
  await page.locator('input[type="file"][accept=".svg,image/svg+xml"]').setInputFiles(icon(long, "teal"));
  await expect(resources).toHaveCount(1);
  await expect(page.locator(".toast")).toContainText("Imported Arch_Amazon");
  await expect(page.locator(".toast")).toContainText("…");
  await expect(canvasText).toHaveCount(0);

  const drawer = page.getByRole("dialog", { name: "Resources", exact: true });
  await drawer.getByRole("tab", { name: "Custom" }).click();
  await drawer.getByTestId("custom-icon-files").setInputFiles(icon(long, "orange"));
  const card = drawer.locator('section[aria-label="My library"] .custom-icon-card');
  await expect(card.locator(".palette-label")).toHaveText(long.slice(0, 80));
  // Two lines at most, ending in an ellipsis, inside the card.
  expect(
    await card.locator(".palette-label").evaluate((label) => {
      const style = getComputedStyle(label);
      const box = label.getBoundingClientRect();
      return style.webkitLineClamp === "2" && box.height <= 2 * parseFloat(style.lineHeight) + 2;
    }),
  ).toBe(true);
  await card.locator(".palette-item").press("Enter");
  await expect(resources).toHaveCount(2);

  // A file dropped on the canvas goes the same way.
  const canvas = page.getByTestId("canvas-stage");
  const box = (await canvas.boundingBox())!;
  const data = await page.evaluateHandle((name) => {
    const transfer = new DataTransfer();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></svg>';
    transfer.items.add(new File([svg], `${name}.svg`, { type: "image/svg+xml" }));
    return transfer;
  }, long);
  const drop = { clientX: box.x + box.width * 0.7, clientY: box.y + box.height * 0.65, dataTransfer: data };
  await canvas.dispatchEvent("dragover", drop);
  await canvas.dispatchEvent("drop", drop);
  await expect(resources).toHaveCount(3);
  await expect(canvasText).toHaveCount(0);
  await expect(page.getByText("service label must be")).toHaveCount(0);

  // Labels stay the user's choice: a secondary one alone stays secondary, and a main one can follow.
  const inspector = page.locator(".inspector-sheet");
  const main = inspector.getByRole("textbox", { name: "Main label", exact: true });
  const secondary = inspector.getByRole("textbox", { name: "Secondary label", exact: true });
  await expect(main).toHaveValue("");
  await secondary.fill("Backups");
  await secondary.press("Enter");
  await expect(page.locator(".diagram-svg text", { hasText: "Backups" })).toHaveAttribute("font-style", "italic");
  await expect(main).toHaveValue("");
  await expect(main).toBeEnabled();
  await main.fill("Object store");
  await main.press("Enter");
  await expect(page.locator(".diagram-svg text", { hasText: "Object store" })).toHaveCount(1);
  await expect(secondary).toHaveValue("Backups");
});

async function newFolder(page: Page, name: string) {
  const drawer = page.getByRole("dialog", { name: "Resources", exact: true });
  await drawer.getByRole("button", { name: "New folder" }).click();
  await drawer.getByRole("textbox", { name: "Folder name" }).fill(name);
  await drawer.getByRole("textbox", { name: "Folder name" }).press("Enter");
  await expect(drawer.locator(`.custom-folder[data-folder="${name}"]`)).toBeVisible();
}

async function setup(page: Page, ...names: string[]) {
  await page.goto("/");
  await waitForStudioReady(page);
  const drawer = await openLibrary(page);
  const cards = drawer.locator('section[aria-label="My library"] .custom-icon-card');
  if (names.length) {
    await drawer.getByTestId("custom-icon-files").setInputFiles(names.map((name, i) => svg(name, `#${i + 1}${i + 1}8`)));
    await expect(cards).toHaveCount(names.length);
  }
  return { drawer, cards };
}

async function openLibrary(page: Page) {
  await page.getByRole("button", { name: "Resources", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Resources", exact: true });
  await drawer.getByRole("tab", { name: "Custom" }).click();
  return drawer;
}

const svg = (name: string, fill: string) => ({
  name: `${name}.svg`,
  mimeType: "image/svg+xml",
  buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="${fill}"/></svg>`),
});

test("renames a folder, rejects a clashing name, and keeps the result after reload", async ({ page }) => {
  const { drawer } = await setup(page);
  await newFolder(page, "Alpha");
  await newFolder(page, "Beta");

  await drawer.getByRole("button", { name: "Rename folder Beta" }).click();
  const field = drawer.getByRole("textbox", { name: "Folder name" });
  await field.fill("alpha");
  await field.press("Enter");
  await expect(page.locator(".toast")).toContainText("A folder named alpha already exists.");
  await expect(field).toBeVisible();

  await field.fill("Gamma");
  await field.press("Enter");
  await expect(drawer.locator('.custom-folder[data-folder="Gamma"]')).toBeVisible();
  await expect(drawer.locator('.custom-folder[data-folder="Beta"]')).toHaveCount(0);

  await page.reload();
  await waitForStudioReady(page);
  const reopened = await openLibrary(page);
  await expect(reopened.locator('.custom-folder[data-folder="Gamma"]')).toBeVisible();
  await expect(reopened.locator('.custom-folder[data-folder="Alpha"]')).toBeVisible();
});

test("a blank folder name cannot be created and Escape abandons the form", async ({ page }) => {
  const { drawer } = await setup(page);
  await drawer.getByRole("button", { name: "New folder" }).click();
  const field = drawer.getByRole("textbox", { name: "Folder name" });
  await field.fill("   ");
  await expect(drawer.getByRole("button", { name: "Create" })).toBeDisabled();
  await field.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(drawer).toBeVisible();
  await expect(drawer.locator(".custom-folder")).toHaveCount(0);
});

test("removing a folder keeps its icons as unfiled", async ({ page }) => {
  const { drawer, cards } = await setup(page, "Ledger");
  await newFolder(page, "Platform");
  const folder = drawer.locator('.custom-folder[data-folder="Platform"]');
  await drawer.getByRole("button", { name: "Add Ledger", exact: true }).dragTo(folder.locator(".custom-folder__header"));
  await expect(folder.locator(".custom-icon-card")).toHaveCount(1);

  await drawer.getByRole("button", { name: "Remove folder Platform" }).click();
  await expect(folder).toHaveCount(0);
  await expect(cards).toHaveCount(1);
});

test("renames an icon and moves it between folders from its editor", async ({ page }) => {
  const { drawer } = await setup(page, "Ledger");
  await newFolder(page, "Platform");
  await drawer.getByRole("button", { name: "Edit Ledger", exact: true }).click();
  const editor = drawer.locator(".custom-icon-editor");
  await editor.getByRole("textbox", { name: "Name" }).fill("Accounts");
  await editor.getByRole("textbox", { name: "Name" }).press("Enter");
  await expect(drawer.getByRole("button", { name: "Add Accounts", exact: true })).toBeVisible();

  await drawer.getByRole("button", { name: "Edit Accounts", exact: true }).click();
  await editor.getByRole("combobox", { name: "Folder" }).click();
  await page.getByRole("option", { name: "Platform" }).click();
  await expect(drawer.locator('.custom-folder[data-folder="Platform"] .custom-icon-card')).toHaveCount(1);
});

test("deleting a library icon needs confirmation and leaves placed copies on the canvas", async ({ page }) => {
  const { drawer, cards } = await setup(page, "Ledger");
  await drawer.getByRole("button", { name: "Add Ledger", exact: true }).press("Enter");
  const resources = page.locator('[data-entity-kind="resource"]');
  await expect(resources).toHaveCount(1);

  await drawer.getByRole("button", { name: "Edit Ledger", exact: true }).click();
  await drawer.getByRole("button", { name: "Delete from library" }).click();
  await expect(cards).toHaveCount(1);
  await drawer.getByRole("button", { name: "Confirm delete" }).click();
  await expect(cards).toHaveCount(0);
  await expect(resources).toHaveCount(1);
  await expect(drawer.getByRole("button", { name: "Export .zip" })).toBeDisabled();
});

test("collapses folders and filters the library by search", async ({ page }) => {
  const { drawer, cards } = await setup(page, "Ledger", "Worker");
  await newFolder(page, "Platform");
  const folder = drawer.locator('.custom-folder[data-folder="Platform"]');
  await drawer.getByRole("button", { name: "Add Worker", exact: true }).dragTo(folder.locator(".custom-folder__header"));
  await expect(folder.locator(".custom-icon-card")).toHaveCount(1);
  const toggle = folder.locator(".custom-folder__toggle");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(folder.locator(".custom-icon-card")).toHaveCount(0);
  await toggle.click();

  const search = drawer.getByLabel("Search catalog");
  await search.fill("ledg");
  await expect(cards).toHaveCount(1);
  await search.fill("zzzz-nothing");
  await expect(cards).toHaveCount(0);
  await search.fill("");
  await expect(cards).toHaveCount(2);
});

test("skips a duplicate upload and says so", async ({ page }) => {
  const { drawer, cards } = await setup(page, "Ledger");
  await drawer.getByTestId("custom-icon-files").setInputFiles(svg("Ledger", "#118"));
  await expect(page.locator(".toast")).toContainText("1 already there");
  await expect(cards).toHaveCount(1);
});

test("reports an unavailable icon store without breaking the editor", async ({ page }) => {
  await page.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name: string, version?: number) => {
      if (name === "dumb-diagrams.custom-icons") throw new DOMException("blocked", "SecurityError");
      return open(name, version);
    };
  });
  const { drawer, cards } = await setup(page);
  await expect(page.locator(".toast")).toContainText("would not store the icon library");
  await drawer.getByTestId("custom-icon-files").setInputFiles(svg("Ledger", "red"));
  await expect(page.locator(".toast")).toContainText("would not store the icon library");
  await expect(cards).toHaveCount(0);
  await expect(drawer.getByRole("button", { name: "Import icons" })).toBeEnabled();
});
