import { expect, test, type Page } from "@playwright/test";
import { entity, openDiagram, TWO_SERVICES } from "./support/studio";

const resources = (page: Page) => page.locator('[data-entity-kind="resource"]');

test("falls back to working diagrams when the compiler worker cannot start", async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw new Error("workers blocked");
      }
    } as unknown as typeof Worker;
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openDiagram(page, TWO_SERVICES);
  await entity(page, "resource", "client").click();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(resources(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Auto-fix" }).click();
  await expect(page.getByRole("button", { name: "Auto-fix" })).toHaveAttribute("aria-busy", "false");
  await expect(page.locator(".crash-recovery")).toHaveCount(0);
  expect(errors).toEqual([]);
});
