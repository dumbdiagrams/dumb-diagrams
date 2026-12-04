import { expect, test } from "@playwright/test";
import { activeSource, entity, openDiagram, TWO_SERVICES, runCommand } from "./support/studio";
import { waitForStudioReady } from "./support/helpers";

test("palette arrange commands act on the selected item", async ({ page }) => {
  await openDiagram(page, TWO_SERVICES);
  const client = entity(page, "resource", "client");
  await client.click();
  await runCommand(page, "Bring to front");
  await expect.poll(() => activeSource(page)).toMatch(/\bz\s+[1-9]/);
  await client.click();
  await runCommand(page, "Toggle lock");
  await expect.poll(() => activeSource(page)).toMatch(/lock/);
  await client.click();
  await runCommand(page, "Toggle visibility");
  await expect(entity(page, "resource", "client")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(entity(page, "resource", "client")).toHaveCount(1);
});

test("palette zoom commands change the zoom level", async ({ page }) => {
  await openDiagram(page, TWO_SERVICES);
  const world = page.locator(".canvas-world");
  await runCommand(page, "Fit to screen");
  await page.waitForTimeout(400);
  const fitted = await world.getAttribute("style");
  await runCommand(page, "Zoom in");
  await expect.poll(() => world.getAttribute("style")).not.toBe(fitted);
});

test("the palette hides commands that cannot run and reports an empty search", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: /command/i });
  const search = palette.getByRole("searchbox", { name: "Search commands" });
  for (const hidden of ["Delete selection", "Reload from disk", "Reopen closed tab", "Undo"]) {
    await search.fill(hidden);
    await expect(palette.getByRole("option", { name: new RegExp(hidden) })).toHaveCount(0);
  }
  await search.fill("no such command");
  await expect(palette.getByText("No matching commands.")).toBeVisible();
  await search.press("Enter");
  await expect(palette).toBeVisible();
});
