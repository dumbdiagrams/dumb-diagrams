import { expect, type Page } from "@playwright/test";
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..", "..");

export const ASYNC_DOCS = `${ROOT}/tests/fixtures/engine/async-docs.dgm`;
export const SIMPLE_SERVERLESS = `${ROOT}/tests/fixtures/engine/simple-serverless-web-application.dgm`;
export const MOD = process.platform === "darwin" ? "Meta" : "Control";

export async function waitForStudioReady(page: Page) {
  await expect(page.locator(".app")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator(".workspace-loading")).toHaveCount(0);
}

export async function openSourceDrawer(page: Page) {
  const button = page.getByRole("button", { name: "Source", exact: true });
  // The rail icon toggles, so leave a drawer that is already open alone.
  if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
  const drawer = page.getByRole("dialog", { name: "Source", exact: true });
  await expect(drawer).toBeVisible();
  return drawer;
}

export async function entityBox(
  page: Page,
  kind: "resource" | "group",
  id: string,
) {
  const entity = page.locator(`[data-entity-kind="${kind}"][data-entity-id="${id}"]`).first();
  await expect(entity).toHaveCount(1);
  const box = await entity.boundingBox();
  expect(box, `${kind}:${id} should have a rendered box`).not.toBeNull();
  return box!;
}

/** Polls the canvas world transform until it stays unchanged across two intervals. */
export async function settledWorldTransform(page: Page) {
  const world = page.locator(".canvas-world");
  let previous = await world.getAttribute("style");
  let stablePolls = 0;
  await expect
    .poll(
      async () => {
        const current = await world.getAttribute("style");
        if (current !== null && current === previous) {
          stablePolls += 1;
        } else {
          previous = current;
          stablePolls = 0;
        }
        return stablePolls >= 2;
      },
      { intervals: [200] },
    )
    .toBe(true);
  return previous!;
}

/** Reads the latest persisted workspace snapshot (journal, IndexedDB, or fallback). */
export async function readPersistedWorkspace(page: Page): Promise<{
  activeTabId?: string;
  tabs?: Array<{ id?: string; title?: string; source?: string; viewport?: { x?: number; y?: number; zoom?: number } }>;
} | null> {
  return page.evaluate(async () => {
    for (const key of ["dumb-diagrams:workspace-pending", "dumb-diagrams:workspace"]) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        return JSON.parse(raw);
      } catch {
        // continue to IndexedDB
      }
    }
    return new Promise((resolve) => {
      const request = indexedDB.open("dumb-diagrams-studio", 1);
      request.onerror = () => resolve(null);
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("workspace")) {
          db.close();
          resolve(null);
          return;
        }
        const tx = db.transaction("workspace", "readonly");
        const get = tx.objectStore("workspace").get("current");
        get.onerror = () => {
          db.close();
          resolve(null);
        };
        get.onsuccess = () => {
          db.close();
          resolve(get.result ?? null);
        };
      };
    });
  });
}
