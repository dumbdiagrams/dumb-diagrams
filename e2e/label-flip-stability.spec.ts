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
    await page.locator('[data-entity-kind="resource"][data-entity-id="adh"]').click();
    await page.getByRole("group", { name: "Display label position" }).getByRole("button", { name: "Above icon" }).click();
    await page.waitForTimeout(800);
    const after = await pts();
    expect(after).toEqual(before);
  });
}
