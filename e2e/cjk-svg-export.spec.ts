import { readFile } from "node:fs/promises";

import { expect, test, type Browser, type Page } from "@playwright/test";

type SvgGroupBounds = {
  id: string;
  text: string | null;
  labelLeft: number;
  labelRight: number;
  svgLeft: number;
  svgRight: number;
  rectLeft: number;
  rectRight: number;
};

async function exportStandaloneGroupBounds(page: Page, browser: Browser, source: string): Promise<SvgGroupBounds[]> {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "unicode-export.dgm",
    mimeType: "text/plain",
    buffer: Buffer.from(source),
  });
  await expect(page.locator('[id^="group-"] text')).toHaveCount(1);

  await page.getByRole("button", { name: "More export formats", exact: true }).click();
  await page
    .getByRole("menu", { name: "Export as", exact: true })
    .locator(".export-format-option")
    .filter({ hasText: "SVG" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Export SVG" });
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export SVG", exact: true }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).not.toBeNull();
  const svg = await readFile(path!, "utf8");

  const standalone = await browser.newPage();
  try {
    await standalone.goto(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    await standalone.evaluate(() => document.fonts.ready);
    return await standalone.evaluate(() => {
      const root = document.documentElement;
      const viewBox = root.viewBox.baseVal;
      return [...document.querySelectorAll<SVGGElement>('g[id^="group-"]')].map((group) => {
        const label = group.querySelector("text")!;
        const box = label.getBBox();
        const border = group.querySelector("rect.group-border")!.getBBox();
        return {
          id: group.id,
          text: label.textContent,
          labelLeft: box.x,
          labelRight: box.x + box.width,
          svgLeft: viewBox.x,
          svgRight: viewBox.x + viewBox.width,
          rectLeft: border.x,
          rectRight: border.x + border.width,
        };
      });
    });
  } finally {
    await standalone.close();
  }
}

test("keeps a long CJK boundary label inside a standalone SVG", async ({ page, browser }) => {
  const cjk = "漢".repeat(120);
  const source = `dgm 1
diagram cjk-export {
  grammar cloud-agnostic
  cloud-agnostic.boundary cjk "${cjk}" {
    cloud-agnostic.server cjk_service "服務資料"
  }
}`;
  const bounds = await exportStandaloneGroupBounds(page, browser, source);

  expect(bounds).toHaveLength(1);
  expect(bounds[0]!.text).toBe(cjk);
  expect(bounds[0]!.labelLeft).toBeGreaterThanOrEqual(bounds[0]!.rectLeft + 4);
  expect(bounds[0]!.labelRight).toBeLessThanOrEqual(bounds[0]!.rectRight - 4);
  expect(bounds[0]!.labelLeft).toBeGreaterThanOrEqual(bounds[0]!.svgLeft - 1);
  expect(bounds[0]!.labelRight).toBeLessThanOrEqual(bounds[0]!.svgRight + 1);
});

test("keeps mixed RTL and combining boundary labels inside a standalone SVG", async ({ page, browser }) => {
  const mixed = "مرحبا 漢字 e\u0301";
  const source = `dgm 1
diagram mixed-export {
  grammar cloud-agnostic
  cloud-agnostic.boundary mixed "${mixed}" {
    cloud-agnostic.server mixed_service "خدمة البيانات"
  }
}`;
  const bounds = await exportStandaloneGroupBounds(page, browser, source);

  expect(bounds).toHaveLength(1);
  expect(bounds[0]!.text).toBe(mixed);
  expect(bounds[0]!.labelLeft).toBeGreaterThanOrEqual(bounds[0]!.svgLeft - 1);
  expect(bounds[0]!.labelRight).toBeLessThanOrEqual(bounds[0]!.svgRight + 1);
});
