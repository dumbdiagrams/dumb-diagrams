import { expect, test } from "@playwright/test";

import { waitForStudioReady } from "./support/helpers";

const SOURCE = `dgm 1
diagram t {
  grammar azure
  flow lr
  azure.subscription sub "Sub" {
    azure.active-directory-connect-health adh "Sync status"
  }
}
`;

test("renames and hides a resource's main label while the display label stays", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "t.dgm", mimeType: "text/plain", buffer: Buffer.from(SOURCE) });
  await waitForStudioReady(page);

  const node = page.locator("svg g#res-adh").first();
  await expect(node).toContainText("Active Directory Connect Health");

  await page.locator('[data-entity-kind="resource"][data-entity-id="adh"]').click();
  const main = page.getByLabel("Main label", { exact: true });
  await main.fill("AD Health");
  await main.blur();
  await expect(node).toContainText("AD Health");
  await expect(node).toContainText("Sync status");

  await page.getByRole("button", { name: "Hide main label" }).click();
  await expect(node).not.toContainText("AD Health");
  await expect(node).toContainText("Sync status");
  await expect(main).toBeDisabled();

  await page.getByRole("button", { name: "Show main label" }).click();
  await expect(node).toContainText("AD Health");
});
