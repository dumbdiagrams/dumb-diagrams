import { expect, test, type Page } from "@playwright/test";
import { MOD, waitForStudioReady } from "./support/helpers";
import { activeSource, entity, openDiagram, TWO_SERVICES } from "./support/studio";

test("a modal owns keyboard input without changing the diagram behind it", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: "modal-keyboard.dgm",
    mimeType: "text/plain",
    buffer: Buffer.from('diagram modal-keyboard { grammar aws cloud-agnostic.actor client "Client" }'),
  });
  await waitForStudioReady(page);
  const resource = page.locator('[data-entity-kind="resource"][data-entity-id="client"]');
  await resource.click();
  const before = await resource.boundingBox();
  const tabCount = await page.getByRole("tab").count();
  await page.getByRole("button", { name: "Help", exact: true }).click();
  await page.getByRole("menuitem", { name: "Keyboard shortcuts", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "Dumb Diagrams Studio help" });
  const close = modal.getByRole("button", { name: "Close", exact: true });
  await expect(close).toBeFocused();
  for (const shortcut of ["Delete", "Backspace", `${MOD}+x`, `${MOD}+z`, `${MOD}+g`, `${MOD}+n`, `${MOD}+w`, "ArrowRight"]) {
    await close.press(shortcut);
    await expect(modal).toBeVisible();
    await expect(resource).toHaveCount(1);
    await expect(page.getByRole("tab")).toHaveCount(tabCount);
    expect(await resource.boundingBox()).toEqual(before);
  }
  await close.press("Tab");
  await expect(modal.getByRole("button", { name: "Browse examples", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await page.getByRole("tabpanel", { name: "Diagram canvas" }).focus();
  await page.keyboard.press("Delete");
  await expect(resource).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(resource).toHaveCount(1);
});

const resources = (page: Page) => page.locator('[data-entity-kind="resource"]');

test("edit shortcuts with nothing selected leave the diagram untouched", async ({ page }) => {
  await openDiagram(page, TWO_SERVICES);
  await expect.poll(() => activeSource(page)).toContain("two-services");
  const before = await activeSource(page);
  await page.getByRole("tabpanel", { name: "Diagram canvas" }).focus();
  for (const key of ["Delete", "Backspace", "ControlOrMeta+d", "ControlOrMeta+x", "ControlOrMeta+g", "ArrowLeft", "Escape"]) {
    await page.keyboard.press(key);
  }
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  await expect(page.locator('[data-entity-kind="resource"]')).toHaveCount(2);
  expect(await activeSource(page)).toBe(before);
});

test("typing in a text field never triggers canvas shortcuts", async ({ page }) => {
  await openDiagram(page, TWO_SERVICES);
  await entity(page, "resource", "client").click();
  const label = page.locator(".inspector-sheet").getByRole("textbox", { name: "Main label", exact: true });
  await label.click();
  await label.press("End");
  for (const key of ["v", "t", "Backspace", "Delete", "ArrowLeft"]) await label.press(key);
  await expect(resources(page)).toHaveCount(2);
  await expect(label).toBeFocused();
});
