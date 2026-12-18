import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { waitForStudioReady } from "./support/helpers";
import { entity, openDiagram, TWO_SERVICES } from "./support/studio";

type Manifest = {
  entries: Array<{ type: string; provider: string; assetKind: "resource" | "group" }>;
  assetFiles: Array<{ browserPath: string }>;
};

const manifest: Manifest = JSON.parse(
  readFileSync(new URL("../packages/runtime/src/catalog/generated/manifest.json", import.meta.url), "utf8"),
);

const TABS: Array<[label: string, provider: string | null]> = [
  ["All", null],
  ["AWS", "aws"],
  ["Azure", "azure"],
  ["GCP", "gcp"],
  ["SAP", "sap"],
  ["Cloud", "cloud-agnostic"],
  ["Resources", "resources"],
];

function cardCount(drawer: "Resources" | "Boundaries", provider: string | null): number {
  const kind = drawer === "Resources" ? "resource" : "group";
  return manifest.entries.filter(
    (entry) =>
      entry.assetKind === kind &&
      // The plain boundary has its own card, drawn without an icon file.
      entry.type !== "cloud-agnostic.boundary" &&
      (provider === null || entry.provider === provider),
  ).length;
}

async function openDrawer(page: Page, name: "Resources" | "Boundaries") {
  await page.goto("/");
  await waitForStudioReady(page);
  await page.getByRole("button", { name, exact: true }).click();
  return page.getByRole("dialog", { name, exact: true });
}

test("serves a decodable image for every catalog icon", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  const broken = await page.evaluate(
    async (paths) => {
      const failed: string[] = [];
      for (let start = 0; start < paths.length; start += 48) {
        await Promise.all(
          paths.slice(start, start + 48).map(async (path) => {
            const image = new Image();
            image.src = new URL(path, document.baseURI).href;
            const decoded = await image.decode().then(
              () => image.naturalWidth > 0,
              () => false,
            );
            if (!decoded) failed.push(path);
          }),
        );
      }
      return failed;
    },
    manifest.assetFiles.map((asset) => asset.browserPath),
  );
  expect(broken).toEqual([]);
});

for (const drawerName of ["Resources", "Boundaries"] as const) {
  test(`offers every provider tab in ${drawerName}`, async ({ page }) => {
    const drawer = await openDrawer(page, drawerName);
    // A new tab has to be added to TABS (or here), so it cannot ship without the icon check below.
    await expect(drawer.getByRole("tab")).toHaveText([
      ...TABS.filter(([, provider]) => drawerName === "Resources" || provider !== "resources").map(
        ([label]) => new RegExp(`${label}$`),
      ),
      ...(drawerName === "Resources" ? [/Custom$/] : []),
    ]);
  });

  for (const [label, provider] of TABS) {
    // The vendor-neutral Resources provider has no boundaries.
    if (drawerName === "Boundaries" && provider === "resources") continue;
    test(`shows every icon in ${drawerName} › ${label}`, async ({ page }) => {
      test.setTimeout(150_000);
      const drawer = await openDrawer(page, drawerName);
      await drawer.getByRole("tab", { name: new RegExp(`${label}$`) }).click();
      const expected = cardCount(drawerName, provider);
      expect(expected).toBeGreaterThan(0);

      // Walk the virtualized grid top-to-bottom and verify every catalog entry
      // renders with a loaded icon and zero errors.
      const grid = drawer.locator(".asset-grid");
      const cards = drawer.locator(".palette-card[data-icon-status]");
      const seen = new Set<string>();
      const verifyVisibleLoaded = async () => {
        await expect
          .poll(
            () =>
              cards.evaluateAll((elements) =>
                elements
                  .filter((card) => {
                    const image = card.querySelector("img");
                    return card.getAttribute("data-icon-status") !== "loaded" || !image?.naturalWidth;
                  })
                  .map((card) => `${card.getAttribute("data-catalog-type")}: ${card.getAttribute("data-icon-status")}`),
              ),
            { timeout: 30_000 },
          )
          .toEqual([]);
        const types = await cards.evaluateAll((elements) =>
          elements.map((card) => card.getAttribute("data-catalog-type")).filter((value): value is string => Boolean(value)),
        );
        for (const type of types) seen.add(type);
      };

      await verifyVisibleLoaded();
      const { scrollHeight, clientHeight } = await grid.evaluate((element) => ({
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
      }));
      const step = Math.max(200, Math.floor(clientHeight * 0.8));
      for (let top = step; top <= scrollHeight + step; top += step) {
        const atEnd = await grid.evaluate((element, nextTop) => {
          const maxTop = Math.max(0, element.scrollHeight - element.clientHeight);
          const clamped = Math.min(nextTop, maxTop);
          element.scrollTop = clamped;
          element.dispatchEvent(new Event("scroll", { bubbles: true }));
          return clamped >= maxTop;
        }, top);
        await verifyVisibleLoaded();
        if (atEnd) break;
      }

      expect(seen.size).toBe(expected);
      await expect(drawer.locator(".palette-thumb-error")).toHaveCount(0);
    });
  }
}

const resources = (page: Page) => page.locator('[data-entity-kind="resource"]');

test("missing icon artwork does not stop a diagram from opening or being edited", async ({ page }) => {
  let blocked = 0;
  await page.route(/\.(svg|png)(\?.*)?$/, (route) => {
    blocked += 1;
    return route.abort();
  });
  await openDiagram(page, TWO_SERVICES);
  await page.getByRole("button", { name: "Resources", exact: true }).click();
  await expect.poll(() => blocked).toBeGreaterThan(0);
  await page.getByRole("dialog", { name: "Resources", exact: true }).getByRole("button", { name: /close/i }).first().click();
  await expect(resources(page)).toHaveCount(2);
  await entity(page, "resource", "client").click();
  await page.keyboard.press("Delete");
  await expect(resources(page)).toHaveCount(1);
});
