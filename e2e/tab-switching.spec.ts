import { expect, test, type Page } from "@playwright/test";

import {
  ASYNC_DOCS,
  SIMPLE_SERVERLESS,
  readPersistedWorkspace,
  settledWorldTransform,
  waitForStudioReady,
} from "./support/helpers";

async function openDiagram(page: Page, path: string, tabCount: number) {
  await page.locator('input[type="file"][accept=".dgm,text/plain"]').setInputFiles(path);
  await expect(page.getByRole("tab")).toHaveCount(tabCount);
  await waitForStudioReady(page);
}

function renderedIds(page: Page) {
  return page
    .locator(".diagram-svg [id]")
    .evaluateAll((elements) => elements.map((element) => element.id).sort());
}

test("a first visit to a tab never shows the previous tab's diagram @hosted-smoke", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  await openDiagram(page, ASYNC_DOCS, 2);
  const firstIds = await renderedIds(page);
  await openDiagram(page, SIMPLE_SERVERLESS, 3);
  const secondIds = await renderedIds(page);
  expect(firstIds).not.toEqual(secondIds);

  // A reload empties the compilation cache. Only the active tab is compiled again.
  await expect(page.locator(".workspace-tab.is-active")).toBeVisible();
  await expect.poll(async () => (await readPersistedWorkspace(page))?.tabs?.length ?? 0).toBe(3);
  await page.reload();
  await waitForStudioReady(page);
  await expect.poll(() => renderedIds(page)).toEqual(secondIds);

  // Record every committed DOM state, so a single wrong frame cannot slip past.
  await page.evaluate(() => {
    const seen: Array<{ tab: number; ids: string[] }> = [];
    Object.assign(window, { seenCanvases: seen });
    new MutationObserver(() => {
      const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
      seen.push({
        tab: tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true"),
        ids: Array.from(document.querySelectorAll(".diagram-svg [id]"), (element) => element.id).sort(),
      });
    }).observe(document.body, { attributes: true, childList: true, subtree: true });
  });

  await page.getByRole("tab").nth(1).click();
  await expect.poll(() => renderedIds(page)).toEqual(firstIds);

  const seen = await page.evaluate(
    () => (window as unknown as { seenCanvases: Array<{ tab: number; ids: string[] }> }).seenCanvases,
  );
  const onFirstTab = seen.filter((state) => state.tab === 1 && state.ids.length > 0);
  expect(onFirstTab.length).toBeGreaterThan(0);
  for (const state of onFirstTab) expect(state.ids).toEqual(firstIds);

  // The first visit frames the right diagram, so a revisit has nothing to correct.
  const world = page.locator(".canvas-world");
  const framed = await settledWorldTransform(page);
  await page.getByRole("tab").nth(2).click();
  await expect.poll(() => renderedIds(page)).toEqual(secondIds);
  await page.getByRole("tab").nth(1).click();
  await expect.poll(() => renderedIds(page)).toEqual(firstIds);
  expect(await settledWorldTransform(page)).toBe(framed);
  await expect(world).toHaveAttribute("style", framed);
});
