import { expect, test, type Page } from "@playwright/test";

async function openExport(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "More export formats", exact: true }).click();
  await page.getByRole("menu", { name: "Export as", exact: true })
    .locator(".export-format-option").filter({ hasText: "PNG" }).click();
  return page.getByRole("dialog", { name: "Export PNG" });
}

test("export format picker stays reachable in short viewports", async ({ page }) => {
  for (const viewport of [{ width: 640, height: 360 }, { width: 1024, height: 600 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/");

    const trigger = page.getByRole("button", { name: "More export formats", exact: true });
    await trigger.click();
    const picker = page.getByRole("menu", { name: "Export as", exact: true });
    await expect(picker).toBeVisible();

    const box = await picker.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);

    const list = picker.locator(".export-format-list");
    await expect.poll(() => list.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);

    // End reaches the final format even though it starts below the fold.
    await trigger.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("End");
    await expect(picker.getByRole("menuitem").last()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Export DGM source" })).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();

    await trigger.click();
    await expect(picker).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
});

test("collapsed export studio fits common laptop heights without body scrolling", async ({ page }) => {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 1728, height: 960 }]) {
    await page.setViewportSize(viewport);
    const dialog = await openExport(page);
    const body = dialog.locator(".modal-body");
    await expect(dialog).toBeVisible();
    await expect.poll(() => body.evaluate((element) => element.scrollHeight <= element.clientHeight)).toBe(true);
    await expect(dialog).toBeInViewport();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
  }
});

test("export studio keeps scrolling available when constrained", async ({ page }) => {
  await page.setViewportSize({ width: 520, height: 480 });
  const dialog = await openExport(page);
  const body = dialog.locator(".modal-body");
  await expect(body).toHaveCSS("overflow-y", "auto");
  await dialog.getByText("Advanced", { exact: true }).click();
  const exportButton = dialog.getByRole("button", { name: "Export PNG", exact: true });
  await exportButton.scrollIntoViewIfNeeded();
  await expect(exportButton).toBeInViewport();
});

test("expanded advanced options restore laptop-height scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const dialog = await openExport(page);
  const body = dialog.locator(".modal-body");
  await dialog.getByText("Advanced", { exact: true }).click();
  await expect(body).toHaveCSS("overflow-y", "auto");
  await expect.poll(() => body.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
});

test("oversized DPI-scaled raster exports fail visibly without closing the dialog", async ({ page }) => {
  const dialog = await openExport(page);
  await dialog.getByText("Advanced", { exact: true }).click();
  await dialog.getByRole("combobox", { name: "Size" }).click();
  await page.getByRole("option", { name: "Custom dimensions" }).click();
  await dialog.getByRole("spinbutton", { name: "Width px", exact: true }).fill("8192");
  await dialog.getByRole("spinbutton", { name: "Height px", exact: true }).fill("8192");
  await dialog.getByRole("combobox", { name: "DPI" }).click();
  await page.getByRole("option", { name: "300 dpi" }).click();

  await dialog.getByRole("button", { name: "Export PNG", exact: true }).click();

  await expect(page.locator(".toast")).toContainText("Raster export dimensions exceed");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Export PNG", exact: true })).toBeEnabled();
});

test("loads the live preview image and updates preview state for appearance and transparency", async ({ page }) => {
  const dialog = await openExport(page);
  const previewImg = dialog.getByRole("img", { name: "Preview of the exported diagram" });
  await expect(previewImg).toBeVisible();
  await expect
    .poll(() => previewImg.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
    .toBe(true);

  const previewSheet = dialog.locator(".export-preview-sheet");
  await expect(dialog.locator(".export-preview-caption")).toContainText("Preview · Light");
  await expect(previewSheet).not.toHaveClass(/is-dark/);

  await dialog.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(dialog.locator(".export-preview-caption")).toContainText("Preview · Dark");
  await expect(previewSheet).toHaveClass(/is-dark/);

  await dialog.getByRole("checkbox", { name: "Transparent background" }).check();
  await expect(previewSheet).toHaveClass(/is-transparent/);
});
