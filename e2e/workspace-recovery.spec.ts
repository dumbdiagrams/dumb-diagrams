import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

import { ASYNC_DOCS, MOD, SIMPLE_SERVERLESS, waitForStudioReady } from "./support/helpers";
import { activeSource, openDiagram, TWO_SERVICES } from "./support/studio";

test("saves and closes a dirty tab from the unsaved changes dialog", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New diagram", exact: true }).click();
  const title = page.getByRole("textbox", { name: "Diagram name" });
  await title.fill("Saved and closed");
  await title.press("Enter");

  await page.locator(".workspace-tab.is-active .workspace-tab-close").click();
  const dialog = page.getByRole("dialog", { name: "Unsaved changes" });
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Save and close", exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/saved-and-closed\.dgm$/i);
  await expect(page.getByRole("tab")).toHaveCount(1);
});

test("restores a closed diagram from the recycle bin", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(ASYNC_DOCS);
  await waitForStudioReady(page);
  await expect(page.locator(".workspace-tab.is-active")).toContainText("Async Docs");

  await page.locator(".workspace-tab.is-active .workspace-tab-close").click();
  await expect(page.getByRole("tab")).toHaveCount(1);

  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: /Recycle bin/ }).click();
  const recycle = page.getByRole("dialog", { name: "Recycle bin" });
  await expect(recycle).toContainText("Async Docs");
  await recycle.getByRole("button", { name: "Restore", exact: true }).click();

  await expect(page.getByRole("tab")).toHaveCount(2);
  await expect(page.locator(".workspace-tab.is-active")).toContainText("Async Docs");
  await expect(page.locator("#group-use1")).toHaveCount(1);
});

test("starts from a blank workspace when persisted state is corrupt @hosted-smoke", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("dumb-diagrams:workspace-pending", "{not-json");
    localStorage.setItem("dumb-diagrams:workspace", "{also-not-json");
  });
  await page.goto("/");
  await waitForStudioReady(page);
  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(page.locator(".workspace-tab.is-active")).toContainText("Untitled Diagram");
});

test("supports CommandPalette keyboard navigation and empty search state", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);

  await page.keyboard.press(`${MOD}+KeyK`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeVisible();
  const search = palette.getByRole("searchbox", { name: "Search commands" });
  await expect(search).toBeFocused();

  await search.fill("zzzz-no-such-command");
  await expect(palette.getByText("No matching commands.", { exact: true })).toBeVisible();

  await search.fill("diagram");
  const options = palette.getByRole("option");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  const countBefore = await page.getByRole("tab").count();

  await search.fill("new diagram");
  await expect(options).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(palette).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(countBefore + 1);
});

test("opens a dropped .dgm file on the canvas", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);

  const source = readFileSync(ASYNC_DOCS, "utf8");
  const dataTransfer = await page.evaluateHandle((content) => {
    const dt = new DataTransfer();
    dt.items.add(new File([content], "dropped-async.dgm", { type: "text/plain" }));
    return dt;
  }, source);

  const stage = page.getByTestId("canvas-stage");
  await stage.dispatchEvent("dragover", { dataTransfer });
  await stage.dispatchEvent("drop", { dataTransfer });

  await waitForStudioReady(page);
  await expect(page.locator(".workspace-tab.is-active")).toContainText("Async Docs");
  await expect(page.locator("#group-use1")).toHaveCount(1);
});

test("supports per-item Delete and Empty recycle bin in RecycleBinModal", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles([ASYNC_DOCS, SIMPLE_SERVERLESS]);
  await waitForStudioReady(page);
  await expect(page.getByRole("tab")).toHaveCount(3);

  // Close both imported diagrams so they appear in the recycle bin.
  await page.locator(".workspace-tab.is-active .workspace-tab-close").click();
  await expect(page.getByRole("tab")).toHaveCount(2);
  await page.locator(".workspace-tab.is-active .workspace-tab-close").click();
  await expect(page.getByRole("tab")).toHaveCount(1);

  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: /Recycle bin/ }).click();
  const recycle = page.getByRole("dialog", { name: "Recycle bin" });
  const items = recycle.getByRole("listitem");
  await expect(items).toHaveCount(2);

  await items.first().getByRole("button", { name: "Delete", exact: true }).click();
  await expect(items).toHaveCount(1);

  await recycle.getByRole("button", { name: "Empty recycle bin", exact: true }).click();
  await expect(recycle.getByText("Recycle bin is empty", { exact: true })).toBeVisible();
});

const resources = (page: Page) => page.locator('[data-entity-kind="resource"]');

test("a render crash shows the recovery screen and Reload restores the workspace", async ({ page }) => {
  await openDiagram(page, TWO_SERVICES);
  await expect.poll(() => activeSource(page)).toContain("two-services");
  await page.getByRole("button", { name: "Resources", exact: true }).click();
  // The Custom tab lower-cases its search text while rendering; make that one render throw.
  await page.evaluate(() => {
    String.prototype.toLocaleLowerCase = () => {
      throw new Error("injected render failure");
    };
  });
  await page.getByRole("dialog", { name: "Resources", exact: true }).getByRole("tab", { name: "Custom" }).click();
  const crash = page.getByRole("alert").filter({ hasText: "The editor hit an unexpected error" });
  await expect(crash).toBeVisible();
  await crash.getByText("Technical details").click();
  await expect(crash).toContainText("injected render failure");
  await crash.getByRole("button", { name: "Reload Studio" }).click();
  await waitForStudioReady(page);
  await expect(resources(page)).toHaveCount(2);
});
