import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const distAstroDir = resolve(import.meta.dirname, "../dist/_astro");
const consentKey = "dumb-diagrams:analytics-consent:v1";

function findAnalyticsBundle(): string {
  const match = readdirSync(distAstroDir).find(
    (name) => name.startsWith("Analytics.astro_astro_type_script_index_0_lang.") && name.endsWith(".js"),
  );
  if (!match) {
    throw new Error(`Could not find compiled Analytics script in ${distAstroDir}`);
  }
  return match;
}

const analyticsBannerMarkup = (scriptFile: string) => `
<section class="analytics-consent" data-analytics-banner data-analytics-id="G-TEST12345" data-analytics-cloudflare="0123456789abcdef" data-analytics-enabled="true" role="dialog" aria-modal="false" aria-labelledby="analytics-title" aria-describedby="analytics-description" hidden>
  <button class="consent-close" type="button" data-analytics-close hidden aria-label="Close cookie preferences">×</button>
  <div>
    <h2 id="analytics-title">Cookies, on your terms.</h2>
    <p id="analytics-description">Optional analytics test fixture.</p>
  </div>
  <div class="analytics-actions">
    <button class="consent-reject" type="button" data-analytics-choice="denied">Reject</button>
    <button class="consent-secondary" type="button" data-analytics-choice="denied">Necessary only</button>
    <button class="consent-primary" type="button" data-analytics-choice="granted">Accept all</button>
  </div>
</section>
<script type="module" src="/_astro/${scriptFile}"></script>`;

test("homepage engine exhibit plays to completion and replays on click", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await page.goto("/");

  const exhibit = page.locator("[data-engine-exhibit]");
  const replay = exhibit.locator("[data-exhibit-replay]");
  const keptRow = exhibit.locator('[data-row="3"]');
  const firstRow = exhibit.locator('[data-row="1"]');

  await exhibit.scrollIntoViewIfNeeded();
  await expect(exhibit).toHaveAttribute("data-armed", "");
  await expect(replay).toBeHidden();

  await page.clock.runFor(5400);
  await expect(replay).toBeVisible();
  await expect(keptRow).toHaveClass(/\bis-final\b/);
  await expect(firstRow).toHaveClass(/\bis-faded\b/);

  await replay.click();
  await expect(replay).toBeHidden();
  await expect(keptRow).not.toHaveClass(/\bis-final\b/);

  await page.clock.runFor(5400);
  await expect(replay).toBeVisible();
  await expect(keptRow).toHaveClass(/\bis-final\b/);
});

test("homepage has no horizontal overflow across responsive widths", async ({ page }) => {
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 375, height: 812 },
    { width: 390, height: 844 },
    { width: 768, height: 500 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
      `homepage overflows horizontally at ${viewport.width}x${viewport.height}`,
    ).toBe(true);
  }
});

test("mobile navigation opens, locks scroll, and closes via Escape or toggle", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const nav = page.locator("details[data-mobile-nav]");
  const toggle = nav.locator("summary");
  const sheet = nav.locator(".mobile-nav__sheet");

  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-label", "Open menu");
  await expect(page.locator("html")).not.toHaveClass(/\bmobile-nav-open\b/);

  await toggle.click();
  await expect(nav).toHaveAttribute("open", "");
  await expect(toggle).toHaveAttribute("aria-label", "Close menu");
  await expect(page.locator("html")).toHaveClass(/\bmobile-nav-open\b/);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Documentation" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(nav).not.toHaveAttribute("open", "");
  await expect(toggle).toHaveAttribute("aria-label", "Open menu");
  await expect(toggle).toBeFocused();
  await expect(page.locator("html")).not.toHaveClass(/\bmobile-nav-open\b/);

  await toggle.click();
  await expect(nav).toHaveAttribute("open", "");
  await expect(page.locator("html")).toHaveClass(/\bmobile-nav-open\b/);

  await toggle.click();
  await expect(nav).not.toHaveAttribute("open", "");
  await expect(page.locator("html")).not.toHaveClass(/\bmobile-nav-open\b/);
});

test("analytics consent banner handles decline, accept, and revoke cleanly", async ({ page }) => {
  const analyticsScript = findAnalyticsBundle();

  // Never send real analytics traffic during E2E runs.
  await page.route(/googletagmanager\.com|cloudflareinsights\.com/, (route) => route.abort());
  // Inject the banner + real compiled analytics script when dist/ was built without analytics env vars.
  await page.route((url) => url.pathname === "/", async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const body = html.includes("data-analytics-banner")
      ? html
      : html.replace("</body>", `${analyticsBannerMarkup(analyticsScript)}</body>`);
    await route.fulfill({ response, body });
  });

  await page.goto("/");

  const banner = page.locator("[data-analytics-banner]");
  const revoke = page.locator("[data-analytics-revoke]").first();
  const settings = page.locator("[data-analytics-settings]").first();

  await expect(banner).toBeVisible();
  await expect(revoke).toBeHidden();
  await expect(page.locator('script[src*="googletagmanager.com"]')).toHaveCount(0);
  await expect(page.locator('script[src*="cloudflareinsights.com"]')).toHaveCount(0);

  await banner.getByRole("button", { name: "Reject" }).click();
  await expect(banner).toBeHidden();
  await expect(revoke).toBeHidden();
  const denied = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), consentKey);
  expect(denied?.choice).toBe("denied");
  await expect(page.locator('script[src*="googletagmanager.com"]')).toHaveCount(0);

  await page.reload();
  await expect(banner).toBeHidden();

  await settings.click();
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: "Accept all" }).click();
  await expect(banner).toBeHidden();
  await expect(revoke).toBeVisible();
  const granted = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), consentKey);
  expect(granted?.choice).toBe("granted");
  await expect(page.locator('script[src*="googletagmanager.com"]')).toHaveCount(1);
  await expect(page.locator('script[src*="cloudflareinsights.com"]')).toHaveCount(1);

  await Promise.all([page.waitForEvent("load"), revoke.click()]);
  await expect(banner).toBeHidden();
  await expect(revoke).toBeHidden();
  const revoked = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), consentKey);
  expect(revoked?.choice).toBe("denied");
  await expect(page.locator('script[src*="googletagmanager.com"]')).toHaveCount(0);
});

test("404 page renders cleanly with animated logo and navigation links", async ({ page }) => {
  await page.goto("/404.html");

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page.getByRole("heading", { level: 1, name: /Oops, someone ate that page/ })).toBeVisible();

  const logo = page.locator("img.not-found__logo");
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

  await expect(page.getByRole("link", { name: "back home" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("link", { name: /Open the documentation/ })).toHaveAttribute("href", "/docs/");
});
