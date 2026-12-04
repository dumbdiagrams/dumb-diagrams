import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { ASYNC_DOCS, openSourceDrawer, waitForStudioReady } from "./support/helpers";
import { diskSource, linkMockFile, setDiskSource } from "./support/mock-file";
import { entity, openDiagram, TWO_SERVICES } from "./support/studio";

async function disableAutoSave(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "File", exact: true }).click();
  const autoSave = page.getByRole("menuitemcheckbox", { name: "Auto-save", exact: true });
  await expect(autoSave).toBeChecked();
  await autoSave.click();
  await page.getByRole("button", { name: "File", exact: true }).click();
  await expect(autoSave).not.toBeChecked();
  await page.keyboard.press("Escape");
}

test("prompts before overwriting a file changed on disk", async ({ page }) => {
  const original = readFileSync(ASYNC_DOCS, "utf8");
  const edited = original.replace("diagram async-docs", "diagram edited");
  const external = original.replace("diagram async-docs", "diagram external");
  await linkMockFile(page, { source: original, filename: "async-docs.dgm" });
  await expect(page.locator(".workspace-tab.is-active")).toContainText("Async Docs");
  await disableAutoSave(page);

  const drawer = await openSourceDrawer(page);
  const editor = drawer.locator(".cm-content");
  await editor.click();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
  await page.keyboard.insertText(edited);
  await editor.blur();
  await setDiskSource(page, external);

  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: "Save", exact: true }).click();
  const conflict = page.getByRole("dialog", { name: "File changed on disk" });
  await expect(conflict).toBeVisible();
  await expect(conflict.getByRole("button", { name: "Reload from disk", exact: true })).toBeVisible();
  await expect(conflict.getByRole("button", { name: "Overwrite anyway", exact: true })).toBeVisible();
  await conflict.getByRole("button", { name: "Reload from disk", exact: true }).click();

  const reloadedDrawer = await openSourceDrawer(page);
  await expect(reloadedDrawer.locator(".cm-content")).toContainText("diagram external");
});

test("overwrites a file changed on disk when explicitly confirmed", async ({ page }) => {
  const original = readFileSync(ASYNC_DOCS, "utf8");
  const edited = original.replace("diagram async-docs", "diagram edited");
  const external = original.replace("diagram async-docs", "diagram external");
  await linkMockFile(page, { source: original, filename: "async-docs.dgm" });
  await disableAutoSave(page);

  const drawer = await openSourceDrawer(page);
  const editor = drawer.locator(".cm-content");
  await editor.click();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
  await page.keyboard.insertText(edited);
  await editor.blur();
  await setDiskSource(page, external);

  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: "Save", exact: true }).click();
  const conflict = page.getByRole("dialog", { name: "File changed on disk" });
  await conflict.getByRole("button", { name: "Overwrite anyway", exact: true }).click();

  await expect(conflict).toBeHidden();
  expect(await diskSource(page)).toBe(edited);
});

test("surfaces local persistence degradation without blocking editing", async ({ page }) => {
  await page.addInitScript(() => {
    const originalGetItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (key === "dumb-diagrams:workspace-pending" || key === "dumb-diagrams:workspace") {
        throw new Error("storage disabled");
      }
      return originalGetItem.call(this, key);
    };
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "dumb-diagrams:workspace-pending") throw new Error("storage disabled");
      return originalSetItem.call(this, key, value);
    };
  });
  await page.goto("/");
  await waitForStudioReady(page);
  await expect(page.getByRole("button", { name: /warning/i })).toBeVisible();
  await expect(page.locator(".cm-content")).toHaveCount(0);
  await page.getByRole("button", { name: "Source", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Source", exact: true });
  await expect(drawer).toBeVisible();
  const unfinished = "diagram recover-me { grammar aws";
  // Select through the editor: fill() can leave the document's trailing newline behind.
  await drawer.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(unfinished);
  await drawer.getByRole("button", { name: "Close", exact: true }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download source", exact: true }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).not.toBeNull();
  expect(readFileSync(path!, "utf8")).toBe(unfinished);
});

test("blocks workspace shortcuts until persisted tabs finish restoring", async ({ page }) => {
  await page.addInitScript(() => {
    const original = indexedDB.open.bind(indexedDB);
    Object.assign(window, { __releaseRestore: undefined });
    indexedDB.open = (...args) => {
      const request = original(...args);
      return new Proxy(request, {
        get(target, property) {
          const value = Reflect.get(target, property, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
        set(target, property, value) {
          if (property === "onsuccess") {
            target.onsuccess = (event) => {
              Object.assign(window, { __releaseRestore: () => value.call(target, event) });
            };
            return true;
          }
          return Reflect.set(target, property, value, target);
        },
      });
    };
  });
  await page.goto("/");
  await expect(page.locator(".workspace-loading")).toBeVisible();
  await page.waitForFunction(() => typeof (
    window as unknown as { __releaseRestore: unknown }
  ).__releaseRestore === "function");

  await page.keyboard.press(process.platform === "darwin" ? "Meta+n" : "Control+n");
  await expect(page.locator(".workspace-tab")).toHaveCount(1);

  await page.evaluate(() => (
    window as unknown as { __releaseRestore: () => void }
  ).__releaseRestore());
  await expect(page.locator(".workspace-loading")).toHaveCount(0);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+n" : "Control+n");
  await expect(page.locator(".workspace-tab")).toHaveCount(2);
});

const resources = (page: Page) => page.locator('[data-entity-kind="resource"]');

test("keeps editing and saving usable while offline", async ({ page, context }) => {
  await openDiagram(page, TWO_SERVICES);
  await context.setOffline(true);
  await entity(page, "resource", "client").click();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(resources(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(resources(page)).toHaveCount(2);
  const download = page.waitForEvent("download");
  await page.keyboard.press("ControlOrMeta+s");
  expect((await download).suggestedFilename()).toMatch(/\.dgm$/);
});

test("a full local storage warns but does not block editing", async ({ page }) => {
  await openDiagram(page, TWO_SERVICES);
  await page.evaluate(() => {
    const full = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    Storage.prototype.setItem = full;
    IDBObjectStore.prototype.put = full;
  });
  await entity(page, "resource", "client").click();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(resources(page)).toHaveCount(3);
  await page.getByRole("button", { name: /\d+ warnings?/ }).click();
  await expect(page.getByText(/persistence is unavailable|storage is unavailable/i).first()).toBeVisible();
  await expect(page.locator(".crash-recovery")).toHaveCount(0);
});

test("cancelling the Save As dialog downloads nothing, and a blank filename is refused", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { showSaveFilePicker: undefined });
  });
  await openDiagram(page, TWO_SERVICES);
  let downloads = 0;
  page.on("download", () => downloads++);
  await page.keyboard.press("ControlOrMeta+Shift+s");
  const dialog = page.getByRole("dialog", { name: "Save diagram as" });
  await dialog.getByRole("textbox", { name: "Filename" }).fill("   ");
  await expect(dialog.getByRole("button", { name: "Save .dgm" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  expect(downloads).toBe(0);
});

test("cancelling the native save picker changes nothing and shows no error", async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as { pickerCalls: number };
    state.pickerCalls = 0;
    Object.assign(window, {
      showSaveFilePicker: async () => {
        state.pickerCalls += 1;
        throw new DOMException("cancelled", "AbortError");
      },
    });
  });
  await openDiagram(page, TWO_SERVICES);
  let downloads = 0;
  page.on("download", () => downloads++);
  await page.keyboard.press("ControlOrMeta+Shift+s");
  await expect.poll(() => page.evaluate(() => (window as unknown as { pickerCalls: number }).pickerCalls)).toBe(1);
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog", { name: "Save diagram as" })).toHaveCount(0);
  await expect(page.locator(".toast", { hasText: /fail|could not|error/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save As", exact: true })).toBeVisible();
  expect(downloads).toBe(0);
});

test("cancelling the open-file picker changes nothing and shows no error", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, {
      showOpenFilePicker: async () => {
        throw new DOMException("cancelled", "AbortError");
      },
    });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await waitForStudioReady(page);
  const count = await page.getByRole("tab").count();
  await page.keyboard.press("ControlOrMeta+o");
  await page.waitForTimeout(500);
  await expect(page.getByRole("tab")).toHaveCount(count);
  await expect(page.locator(".toast")).toHaveCount(0);
  expect(errors).toEqual([]);
});
