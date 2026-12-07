import { expect, test } from "@playwright/test";

test("every workflow step is available while animations are still running", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // Freeze animation frames so navigation cannot depend on either animation completing.
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 1;
    window.cancelAnimationFrame = () => {};
  });
  await page.goto("/");

  const journey = page.locator("[data-hero-journey]");
  const stages = journey.getByRole("tab");
  const next = journey.locator("[data-next-step]");
  await expect(stages).toHaveCount(3);
  await expect(journey.locator("[data-terminal]")).not.toHaveAttribute("data-terminal-complete", "true");

  await stages.nth(2).click();
  await expect(stages.nth(2)).toHaveAttribute("aria-selected", "true");
  await expect(journey.locator("#journey-stage-studio")).toBeVisible();

  await stages.nth(1).click();
  await expect(journey.locator("#journey-stage-editor")).toBeVisible();
  await expect(next).toBeEnabled();
  await next.click();
  await expect(journey.locator("#journey-stage-studio")).toBeVisible();

  await next.click();
  await expect(stages.nth(0)).toHaveAttribute("aria-selected", "true");
  await stages.nth(0).press("End");
  await expect(stages.nth(2)).toHaveAttribute("aria-selected", "true");
});

test("watch again replays the terminal before leaving the first step", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");

  const journey = page.locator("[data-hero-journey]");
  const stages = journey.getByRole("tab");
  const terminal = journey.locator("[data-terminal]");
  const next = journey.locator("[data-next-step]");
  await journey.scrollIntoViewIfNeeded();
  await expect(terminal).toHaveAttribute("data-terminal-complete", "true");

  await stages.nth(2).click();
  await next.click();
  await expect(stages.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(terminal).not.toHaveAttribute("data-terminal-complete", "true");
  await expect(terminal).toHaveAttribute("data-terminal-complete", "true");
  await expect(stages.nth(1)).toHaveAttribute("aria-selected", "true");
});

test("hero Studio mockup nodes can be clicked to toggle selection and open drawers", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const journey = page.locator("[data-hero-journey]");
  await journey.getByRole("tab").nth(2).click();

  const studio = journey.locator("#journey-stage-studio .studio-window");
  await expect(studio).toBeVisible();
  // Wait for both the inline SVG swap and the lazy studioMock mount.
  await expect(studio.locator(".studio-drawer")).toBeAttached();
  const nodes = studio.locator('.studio-artboard svg g[id^="res-"]');
  await expect(nodes.first()).toBeVisible();
  expect(await nodes.count()).toBeGreaterThanOrEqual(2);

  const first = nodes.nth(0);
  const second = nodes.nth(1);
  await first.click();
  await expect(first).toHaveClass(/\bis-picked\b/);

  await second.click();
  await expect(second).toHaveClass(/\bis-picked\b/);
  await expect(first).not.toHaveClass(/\bis-picked\b/);

  await second.click();
  await expect(second).not.toHaveClass(/\bis-picked\b/);

  const layersButton = studio.locator('button[data-tool="layers"]');
  await layersButton.click();
  await expect(studio.locator(".studio-drawer")).toBeVisible();
  await expect(studio.locator(".studio-drawer")).toHaveAttribute("aria-label", "Layers");
  await page.keyboard.press("Escape");
  await expect(studio.locator(".studio-drawer")).toBeHidden();
});
