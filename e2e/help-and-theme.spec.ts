import { expect, test } from "@playwright/test";
import { waitForStudioReady } from "./support/helpers";

test("the Support dialog opens from Help with a safe external link and closes with Escape", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  await page.getByRole("button", { name: "Help", exact: true }).click();
  await page.getByRole("menuitem", { name: "Support Dumb Diagrams", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Support Dumb Diagrams" });
  const link = dialog.getByRole("link", { name: /Leave a tip on Ko-fi/ });
  await expect(link).toHaveAttribute("href", "https://ko-fi.com/P5P31WH7UZ");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect
    .poll(() => dialog.getByRole("img", { name: "Alex Sadowski" }).evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

for (const item of ["About Dumb Diagrams", "Source and LLM workflow"]) {
  test(`Help › ${item} opens the help dialog`, async ({ page }) => {
    await page.goto("/");
    await waitForStudioReady(page);
    await page.getByRole("button", { name: "Help", exact: true }).click();
    await page.getByRole("menuitem", { name: item, exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Dumb Diagrams Studio help" })).toBeVisible();
  });
}

test("Help › Documentation opens the docs in a new tab", async ({ page }) => {
  await page.context().route("https://dumbdiagrams.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Docs</title>" }),
  );
  await page.goto("/");
  await waitForStudioReady(page);
  await page.getByRole("button", { name: "Help", exact: true }).click();
  const [docs] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("menuitem", { name: "Documentation", exact: true }).click(),
  ]);
  await expect(docs).toHaveURL("https://dumbdiagrams.com/docs/");
});

test("the theme switch survives a reload", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  const theme = page.getByRole("button", { name: "Theme", exact: true });
  const before = await theme.getAttribute("aria-pressed");
  await theme.click();
  const after = before === "true" ? "false" : "true";
  await expect(theme).toHaveAttribute("aria-pressed", after);
  await page.reload();
  await waitForStudioReady(page);
  await expect(theme).toHaveAttribute("aria-pressed", after);
});
