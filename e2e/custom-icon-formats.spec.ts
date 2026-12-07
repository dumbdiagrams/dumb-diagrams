import { expect, test, type Locator, type Page } from "@playwright/test";

import { waitForStudioReady } from "./support/helpers";

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const ORANGE = [232, 89, 12] as const;

const placedIcons = (page: Page) => page.locator('.diagram-svg use[href^="#asset-"]');

/** Colour painted at one point of the square an icon is drawn into, in fractions of that square. */
async function paintedAt(page: Page, icon: Locator, x: number, y: number): Promise<number[]> {
  const clip = await icon.evaluate((use) => {
    const matrix = (use.parentElement as unknown as SVGGElement).getScreenCTM()!;
    const read = (name: string) => Number(use.getAttribute(name));
    const from = new DOMPoint(read("x"), read("y")).matrixTransform(matrix);
    const to = new DOMPoint(read("x") + read("width"), read("y") + read("height")).matrixTransform(matrix);
    return { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y };
  });
  const shot = (await page.screenshot({ clip })).toString("base64");
  return page.evaluate(
    async ({ shot, x, y }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return Array.from(context.getImageData(Math.floor(image.width * x), Math.floor(image.height * y), 1, 1).data.slice(0, 3));
    },
    { shot, x, y },
  );
}

const distance = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((value, index) => Math.abs(value - b[index]!)));

async function openCustomTab(page: Page) {
  await page.goto("/");
  await waitForStudioReady(page);
  await page.getByRole("button", { name: "Resources", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Resources", exact: true });
  await drawer.getByRole("tab", { name: "Custom" }).click();
  return drawer;
}

async function importAndPlace(page: Page, name: string, mimeType: string, buffer: Buffer) {
  const drawer = await openCustomTab(page);
  await drawer.getByTestId("custom-icon-files").setInputFiles({ name, mimeType, buffer });
  const card = drawer.locator('section[aria-label="My library"] .custom-icon-card');
  await expect(card).toHaveCount(1);
  const source = await card.locator("img").getAttribute("src");
  const stored = decodeURIComponent(source!.slice(source!.indexOf(",") + 1));
  const toast = await page.locator(".toast").innerText();
  await card.locator(".palette-item").press("Enter");
  await expect(drawer).toBeVisible();
  const icon = placedIcons(page);
  await expect(icon).toHaveCount(1);
  return { stored, toast, icon };
}

const circle = (paint: string) => `<circle cx="32" cy="32" r="30" ${paint}/>`;

const vectorCases: Array<[string, string]> = [
  ["a stylesheet with classes", `<svg ${NS} viewBox="0 0 64 64"><style>.st0{fill:#e8590c}</style>${circle('class="st0"')}</svg>`],
  ["inline styles and exporter attributes", `<svg ${NS} id="Layer_1" data-name="Layer 1" viewBox="0 0 64 64">${circle('style="fill:#e8590c;stroke-miterlimit:10"')}</svg>`],
  [
    "editor namespaces and xlink gradients",
    `<?xml version="1.0"?><svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" inkscape:version="1.3" viewBox="0 0 64 64"><metadata>made somewhere</metadata><defs><linearGradient id="a"><stop offset="0" stop-color="#e8590c"/></linearGradient><linearGradient id="b" xlink:href="#a"/></defs>${circle('fill="url(#b)"')}</svg>`,
  ],
  ["a size that differs from its viewBox", `<svg ${NS} width="32" height="32" viewBox="0 0 64 64">${circle('fill="#e8590c"')}</svg>`],
  ["an offset viewBox", `<svg ${NS} viewBox="-32 -32 64 64"><circle r="30" fill="#e8590c"/></svg>`],
  ["a tiny viewBox", `<svg ${NS} viewBox="0 0 8 8"><circle cx="4" cy="4" r="3.9" fill="#e8590c"/></svg>`],
];

for (const [label, svg] of vectorCases) {
  test(`keeps an SVG with ${label} vector and draws it whole`, async ({ page }) => {
    const { stored, icon } = await importAndPlace(page, "Icon.svg", "image/svg+xml", Buffer.from(svg));
    expect(stored).not.toContain("data:image/png");
    for (const [x, y] of [[0.5, 0.5], [0.85, 0.5], [0.5, 0.85]] as const)
      expect(distance(await paintedAt(page, icon, x, y), ORANGE)).toBeLessThan(40);
    // A cropped drawing spills into the corner that a whole circle leaves empty.
    expect(distance(await paintedAt(page, icon, 0.96, 0.96), ORANGE)).toBeGreaterThan(100);
  });
}

test("keeps an outline icon an outline", async ({ page }) => {
  const svg = `<svg ${NS} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="lucide"><rect width="20" height="20" x="2" y="2"/></svg>`;
  const { stored, icon } = await importAndPlace(page, "Outline.svg", "image/svg+xml", Buffer.from(svg));
  expect(stored).not.toContain("data:image/png");
  expect(Math.min(...(await paintedAt(page, icon, 0.5, 0.5)))).toBeGreaterThan(180);
  expect(Math.max(...(await paintedAt(page, icon, 0.5, 2 / 24)))).toBeLessThan(120);
});

test("converts an SVG it cannot keep vector into a PNG and says so", async ({ page }) => {
  const svg = `<svg ${NS} viewBox="0 0 64 64"><filter id="f"/><rect width="64" height="64" fill="#e8590c"/><text x="4" y="20">hi</text><script>window.__ran = true</script></svg>`;
  const { stored, toast, icon } = await importAndPlace(page, "Fancy.svg", "image/svg+xml", Buffer.from(svg));
  expect(toast).toContain("converted to PNG: Fancy");
  expect(stored).toContain("data:image/png;base64,");
  expect(stored).not.toContain("<script");
  expect(distance(await paintedAt(page, icon, 0.5, 0.8), ORANGE)).toBeLessThan(40);
  expect(await page.evaluate(() => "__ran" in window)).toBe(false);
});

async function png(page: Page, width: number, height: number, mark: number) {
  const url = await page.evaluate(
    ({ width, height, mark }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#e8590c";
      context.fillRect((width - mark) / 2, (height - mark) / 2, mark, mark);
      return canvas.toDataURL("image/png");
    },
    { width, height, mark },
  );
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

test("shrinks a large image and trims its transparent padding", async ({ page }) => {
  await page.goto("/");
  const image = await png(page, 2400, 1600, 800);
  const { stored, icon } = await importAndPlace(page, "Logo.png", "image/png", image);
  expect(stored).toContain('viewBox="0 0 256 256"');
  // Untrimmed, the mark would cover only the middle third. Sampled clear of the selection ring on the edge.
  expect(distance(await paintedAt(page, icon, 0.22, 0.22), ORANGE)).toBeLessThan(40);
});

test("warns about a small image and does not enlarge it", async ({ page }) => {
  await page.goto("/");
  const { stored, toast } = await importAndPlace(page, "Dot.png", "image/png", await png(page, 32, 32, 32));
  expect(stored).toContain('viewBox="0 0 32 32"');
  expect(toast).toContain("may look blurry");
});

test("refuses files that are not usable icons", async ({ page }) => {
  const drawer = await openCustomTab(page);
  await drawer.getByTestId("custom-icon-files").setInputFiles([
    { name: "Broken.svg", mimeType: "image/svg+xml", buffer: Buffer.from("not markup") },
    { name: "Empty.svg", mimeType: "image/svg+xml", buffer: Buffer.from(`<svg ${NS} viewBox="0 0 8 8"><text>  </text></svg>`) },
  ]);
  await expect(page.locator(".toast")).toContainText("Broken.svg (not a valid SVG)");
  await expect(page.locator(".toast")).toContainText("Empty.svg (has nothing visible)");
});

test("offers icon import in the Custom tab", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  await page.getByRole("button", { name: "Resources", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Resources", exact: true });
  await expect(drawer.getByRole("button", { name: "Import SVG", exact: true })).toHaveCount(0);
  await expect(drawer.getByRole("button", { name: "Import icons", exact: true })).toHaveCount(0);
  await drawer.getByRole("tab", { name: "Custom" }).click();
  await expect(drawer.getByRole("button", { name: "Import icons", exact: true })).toBeVisible();
});
