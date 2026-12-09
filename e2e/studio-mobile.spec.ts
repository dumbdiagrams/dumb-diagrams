import { expect, type Locator, type Page, test } from "@playwright/test";

import { SIMPLE_SERVERLESS, waitForStudioReady } from "./support/helpers";

const WIDTH = 390;
const HEIGHT = 844;

test.use({ viewport: { width: WIDTH, height: HEIGHT }, isMobile: true, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  await page.locator('input[type="file"]').setInputFiles(SIMPLE_SERVERLESS);
  await waitForStudioReady(page);
});

/** A bottom sheet spans the width and rests on the tab bar, below the toolbar. */
async function expectBottomSheet(page: Page, sheet: Locator) {
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const dock = document.querySelector(".tool-dock")!.getBoundingClientRect();
    const toolbar = document.querySelector(".floating-topbar")!.getBoundingClientRect();
    return [rect.left, Math.round(rect.right), Math.round(rect.bottom) <= Math.round(dock.top), rect.top >= toolbar.bottom];
  })).toEqual([0, WIDTH, true, true]);
}

test("lays Studio out as a phone flow with bottom sheets", async ({ page }) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(WIDTH);

  const dock = page.getByRole("navigation", { name: "Diagram tools" });
  const dockBox = (await dock.boundingBox())!;
  expect(dockBox.y + dockBox.height).toBeCloseTo(HEIGHT, 0);
  for (const button of await dock.getByRole("button").all()) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }

  await page.getByRole("button", { name: "Resources", exact: true }).tap();
  const resources = page.getByRole("dialog", { name: "Resources", exact: true });
  await expectBottomSheet(page, resources);
  await page.locator(".sheet-scrim").tap({ position: { x: WIDTH / 2, y: 10 } });
  await expect(resources).toHaveCount(0);

  const handler = page.locator('[data-entity-kind="resource"][data-entity-id="handler"]').first();
  await handler.tap();
  await expectBottomSheet(page, page.getByRole("dialog").filter({ has: page.locator("#inspector-label") }));

  await page.getByRole("button", { name: "Export selection", exact: true }).tap();
  const exportDialog = page.getByRole("dialog", { name: /^Export / });
  await expect(exportDialog).toBeInViewport({ ratio: 1 });
  expect((await exportDialog.boundingBox())!.width).toBe(WIDTH);
});

test("pans and pinch-zooms the canvas with touch", async ({ page }) => {
  const readout = page.locator(".status-capsule-readout");
  const zoom = async () => Number.parseInt((await readout.textContent()) ?? "", 10);
  const before = await zoom();
  const world = page.locator(".canvas-world");
  const transform = await world.getAttribute("style");

  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, points: Array<[number, number]>) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });

  await touch("touchStart", [[195, 280]]);
  await touch("touchMove", [[215, 320]]);
  await touch("touchEnd", []);
  await expect(world).not.toHaveAttribute("style", transform!);
  expect(await zoom()).toBe(before);

  await touch("touchStart", [[160, 260], [230, 260]]);
  await touch("touchMove", [[120, 260], [270, 260]]);
  await touch("touchEnd", []);
  await expect.poll(zoom).toBeGreaterThan(before);
});
