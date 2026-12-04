import { readFile } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";

import { ASYNC_DOCS } from "./support/helpers";
import { openDiagram, TWO_SERVICES } from "./support/studio";

const formats = [
  { value: "png", label: "PNG", extension: ".png", verify: (data: Buffer) => expect(data.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { value: "jpeg", label: "JPEG", extension: ".jpg", verify: (data: Buffer) => expect(data.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8])) },
  { value: "webp", label: "WebP", extension: ".webp", verify: (data: Buffer) => expect(data.subarray(0, 12).toString("ascii")).toMatch(/^RIFF....WEBP$/s) },
  { value: "gif", label: "Animated GIF", extension: ".gif", verify: (data: Buffer) => expect(data.subarray(0, 6).toString("ascii")).toBe("GIF89a") },
  { value: "svg", label: "SVG", extension: ".svg", verify: (data: Buffer) => expect(data.toString("utf8")).toContain("<svg") },
  { value: "pdf", label: "PDF", extension: ".pdf", verify: (data: Buffer) => expect(data.subarray(0, 5).toString("ascii")).toBe("%PDF-") },
  { value: "html", label: "HTML", extension: ".html", verify: (data: Buffer) => expect(data.toString("utf8")).toMatch(/^<!doctype html>[\s\S]*<svg/) },
  { value: "xml", label: "XML", extension: ".xml", verify: (data: Buffer) => expect(data.toString("utf8")).toMatch(/^<\?xml[\s\S]*<diagram/) },
  { value: "json", label: "JSON", extension: ".json", verify: (data: Buffer) => expect(JSON.parse(data.toString("utf8"))).toHaveProperty("id") },
  { value: "dgm", label: "DGM source", extension: ".dgm", verify: (data: Buffer) => expect(data.toString("utf8")).toMatch(/^diagram\s/m) },
] as const;

test("downloads a structurally valid artifact for every advertised export format @hosted-smoke", async ({ page }) => {
  await page.goto("/");
  const supportsWebp = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    return canvas.toDataURL("image/webp").startsWith("data:image/webp");
  });

  for (const format of formats) {
    if (format.value === "webp" && !supportsWebp) {
      await page.getByRole("button", { name: "More export formats", exact: true }).click();
      await expect(page.getByRole("menuitem", { name: /WebP/ })).toHaveCount(0);
      await page.getByRole("button", { name: "More export formats", exact: true }).click();
      continue;
    }
    await test.step(format.label, async () => {
      await page.getByRole("button", { name: "More export formats", exact: true }).click();
      const picker = page.getByRole("menu", { name: "Export as", exact: true });
      await picker.locator(".export-format-option").filter({ hasText: format.label }).click();

      const dialog = page.getByRole("dialog", { name: `Export ${format.label}` });
      const downloadPromise = page.waitForEvent("download");
      await dialog.getByRole("button", { name: `Export ${format.label}`, exact: true }).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename().endsWith(format.extension)).toBe(true);
      const path = await download.path();
      expect(path).not.toBeNull();
      const data = await readFile(path!);
      expect(data.byteLength).toBeGreaterThan(20);
      format.verify(data);
      await expect(dialog).toHaveCount(0);
    });
  }
});

test("dark SVG export keeps canonical diagram colors and a dark grid background", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(ASYNC_DOCS);
  await expect(page.locator(".edge-badge-text").first()).toHaveCount(1);

  await page.getByRole("button", { name: "More export formats", exact: true }).click();
  await page.getByRole("menu", { name: "Export as", exact: true })
    .locator(".export-format-option").filter({ hasText: "SVG" }).click();

  const dialog = page.getByRole("dialog", { name: "Export SVG" });
  await dialog.getByRole("button", { name: "Dark", exact: true }).click();
  await dialog.getByText("Advanced", { exact: true }).click();
  await dialog.getByRole("checkbox", { name: "Grid" }).check();

  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export SVG", exact: true }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).not.toBeNull();
  const svg = await readFile(path!, "utf8");

  const colors = await page.evaluate((svgText) => {
    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const circle = doc.querySelector(".edge-badge-circle");
    const text = doc.querySelector(".edge-badge-text");
    const groupBorder = doc.querySelector('[id^="group-"] rect');
    const edgePath = doc.querySelector('[id^="edge-"] path[stroke]');
    return {
      circle: circle?.getAttribute("fill")?.toLowerCase() ?? "",
      text: text?.getAttribute("fill")?.toLowerCase() ?? "",
      groupStroke: groupBorder?.getAttribute("stroke")?.toLowerCase() ?? "",
      edgeStroke: edgePath?.getAttribute("stroke")?.toLowerCase() ?? "",
      gridBackground: doc.querySelector("#export-grid rect")?.getAttribute("fill")?.toLowerCase() ?? "",
      canvasBackground: doc.querySelector("svg > rect")?.getAttribute("fill") ?? "",
    };
  }, svg);

  expect(colors.circle).toBe("#f7982c");
  expect(colors.text).toBe("#112d51");
  expect(colors.text).not.toBe(colors.circle);
  expect(colors.edgeStroke).toBe("#b8c2ce");
  expect(colors.groupStroke).not.toBe("#e6ebf0");
  expect(colors.gridBackground).toBe("#102033");
  expect(colors.canvasBackground).toBe("url(#export-grid)");
});

test("SVG export honors Selection only, Transparent background, and Include source options @hosted-smoke", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(ASYNC_DOCS);
  await expect(page.locator('[data-entity-kind="resource"][data-entity-id="jobs"]')).toHaveCount(1);

  await page.locator('[data-entity-kind="resource"][data-entity-id="jobs"]').click();
  await expect(page.locator('[data-entity-kind="resource"][data-entity-id="jobs"]')).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await page.getByRole("button", { name: "More export formats", exact: true }).click();
  await page
    .getByRole("menu", { name: "Export as", exact: true })
    .locator(".export-format-option")
    .filter({ hasText: "SVG" })
    .click();

  const dialog = page.getByRole("dialog", { name: "Export SVG" });
  await expect(dialog.locator(".export-choice-card.selected")).toContainText("Selection only");
  await dialog.getByRole("checkbox", { name: "Transparent background" }).check();
  // The copy holds the whole diagram, so a selection export includes it only on request.
  const copy = dialog.getByRole("checkbox", { name: "Include a copy of my diagram" });
  await expect(copy).not.toBeChecked();
  await copy.check();

  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export SVG", exact: true }).click();
  const path = await (await downloadPromise).path();
  expect(path).not.toBeNull();
  const svg = await readFile(path!, "utf8");

  const inspection = await page.evaluate((svgText) => {
    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const metadata = doc.querySelector("metadata#dumb-diagrams-source");
    return {
      hasJobs: Boolean(doc.querySelector("#res-jobs")),
      hasClient: Boolean(doc.querySelector("#res-client")),
      backgroundFill: doc.querySelector("svg > rect")?.getAttribute("fill") ?? "none",
      metadataText: metadata?.textContent ?? "",
    };
  }, svg);

  expect(inspection.hasJobs).toBe(true);
  expect(inspection.hasClient).toBe(false);
  expect(inspection.backgroundFill).toBe("none");
  expect(inspection.metadataText).toContain("diagram async-docs");

  // Unchecking Include source omits the metadata tag.
  await page.getByRole("button", { name: "More export formats", exact: true }).click();
  await page
    .getByRole("menu", { name: "Export as", exact: true })
    .locator(".export-format-option")
    .filter({ hasText: "SVG" })
    .click();
  const secondDialog = page.getByRole("dialog", { name: "Export SVG" });
  await expect(secondDialog.getByRole("checkbox", { name: "Include a copy of my diagram" })).not.toBeChecked();
  const secondDownload = page.waitForEvent("download");
  await secondDialog.getByRole("button", { name: "Export SVG", exact: true }).click();
  const secondPath = await (await secondDownload).path();
  expect(secondPath).not.toBeNull();
  const secondSvg = await readFile(secondPath!, "utf8");
  expect(secondSvg).not.toContain('id="dumb-diagrams-source"');
});

async function exportSubmenu(page: Page, item: string) {
  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: "Export", exact: true }).hover();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

test("File › Export › Source downloads the .dgm text", async ({ page }) => {
  await openDiagram(page, TWO_SERVICES);
  const download = page.waitForEvent("download");
  await exportSubmenu(page, "Source (.dgm)");
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.dgm$/);
  expect(await readFile(await file.path(), "utf8")).toContain("diagram two-services");
});
