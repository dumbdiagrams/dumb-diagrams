import { expect, test } from "@playwright/test";
import { waitForStudioReady } from "./support/helpers";

const variants: Record<string, string> = {
  pinned: `dgm 1
diagram t {
  grammar azure
  flow lr
  azure.subscription sub "Sub" {
    azure.active-directory-connect-health adh "Active Directory Connect Health"
    azure.ai-foundry foundry "AI Foundry"
    azure.activity-log log "Activity Log"
  }
  adh -> foundry
  adh -> log
}
view default {
  place adh { x 100 y 100 pin manual }
  place foundry { x 400 y 100 pin manual }
  place log { x 700 y 100 pin manual }
}
`,
  auto: `dgm 1
diagram t {
  grammar azure
  flow lr
  azure.subscription sub "Sub" {
    azure.active-directory-connect-health adh "Active Directory Connect Health"
    azure.ai-foundry foundry "AI Foundry"
    azure.activity-log log "Activity Log"
  }
  adh -> foundry
  adh -> log
}
`,
};
for (const [name, src] of Object.entries(variants)) {
  test(`keeps connectors untouched when a label flips above the icon (${name} layout)`, async ({ page }) => {
    await page.goto("/");
    await page.locator('input[type="file"]').setInputFiles({ name: "t.dgm", mimeType: "text/plain", buffer: Buffer.from(src) });
    await waitForStudioReady(page);
    const pts = async () =>
      page.locator('[data-entity-kind="edge"]').evaluateAll((els) => els.map((e) => `${e.getAttribute("data-entity-id")}:${e.getAttribute("points")}`));
    const before = await pts();
    const iconY = async () =>
      Number(await page.locator("svg g#res-adh image").first().getAttribute("y"));
    const labelY = async () =>
      Number(await page.locator("svg g#res-adh text").first().getAttribute("y"));
    expect(await labelY()).toBeGreaterThan(await iconY());
    await page.locator('[data-entity-kind="resource"][data-entity-id="adh"]').click();
    await page.getByRole("group", { name: "Display label position" }).getByRole("button", { name: "Above", exact: true }).click();
    await expect.poll(async () => (await labelY()) < (await iconY())).toBe(true);
    const after = await pts();
    expect(after).toEqual(before);
  });
}

for (const [name, src] of Object.entries(variants)) {
  test(`keeps connectors and icon untouched when the main label is hidden (${name} layout)`, async ({ page }) => {
    await page.goto("/");
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: "t.dgm", mimeType: "text/plain", buffer: Buffer.from(src) });
    await waitForStudioReady(page);
    const snapshot = async () => ({
      edges: await page
        .locator('[data-entity-kind="edge"]')
        .evaluateAll((els) => els.map((e) => `${e.getAttribute("data-entity-id")}:${e.getAttribute("points")}`)),
      icon: await page.locator("svg g#res-adh image").first().evaluate((e) => `${e.getAttribute("x")},${e.getAttribute("y")}`),
    });
    const before = await snapshot();
    const serviceLabels = page.locator('svg g#res-adh text[font-weight="500"]');
    const countBefore = await serviceLabels.count();
    expect(countBefore).toBeGreaterThan(0);
    await page.locator('[data-entity-kind="resource"][data-entity-id="adh"]').click();
    await page.getByRole("button", { name: "Hide main label" }).click();
    await expect(page.getByRole("button", { name: "Hide main label" })).toHaveAttribute("aria-pressed", "true");
    await expect(serviceLabels).toHaveCount(0);
    expect(await snapshot()).toEqual(before);
    await page.getByRole("button", { name: "Show main label" }).click();
    await expect(page.getByRole("button", { name: "Show main label" })).toHaveAttribute("aria-pressed", "true");
    await expect(serviceLabels).toHaveCount(countBefore);
    expect(await snapshot()).toEqual(before);
  });
}
