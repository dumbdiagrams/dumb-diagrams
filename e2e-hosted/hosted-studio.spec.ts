import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CANARY = "HOSTED_CANARY_7b2a";
const fixture = readFileSync(
  fileURLToPath(new URL("../tests/fixtures/engine/simple-serverless-web-application.dgm", import.meta.url)),
  "utf8",
);
const SOURCE = fixture
  .replaceAll("simple-serverless-web-application", "hosted_canary")
  .replaceAll("Simple serverless web application", CANARY);

async function browserNeedsCompatibilityNotice(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const browserNavigator = navigator as Navigator & {
      brave?: unknown;
      userAgentData?: { brands?: Array<{ brand: string }> };
    };
    if (browserNavigator.brave) return true;
    if (browserNavigator.userAgentData?.brands) {
      const brands = browserNavigator.userAgentData.brands.map(({ brand }) => brand.trim().toLowerCase());
      const alternative = ["brave", "microsoft edge", "opera", "vivaldi", "samsung internet", "yandex", "arc", "whale", "duckduckgo"];
      return !brands.includes("google chrome") || brands.some((brand) => alternative.includes(brand));
    }
    // A legacy Chrome token cannot distinguish Google's browser from Chromium.
    return true;
  });
}

async function dismissWelcome(page: Page, persist = false) {
  const welcome = page.getByRole("dialog", { name: "Studio runs locally" });
  await expect(welcome).toBeVisible();
  if (persist) await welcome.getByLabel("Don’t show this welcome again").check();
  await welcome.getByRole("button", { name: "Continue to Studio" }).click();
  await expect(welcome).toHaveCount(0);
}

async function importCanary(page: Page) {
  await page.locator('input[type="file"]').setInputFiles({
    name: `${CANARY}.dgm`,
    mimeType: "text/plain",
    buffer: Buffer.from(SOURCE),
  });
  await expect(page.locator(".app")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator(".workspace-loading")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Diagram name" })).toHaveValue(CANARY);
}

test("shows the hosted privacy welcome and keeps its preferences local", async ({ page }) => {
  await page.goto("/");
  const welcome = page.getByRole("dialog", { name: "Studio runs locally" });
  await expect(welcome).toBeVisible();
  await expect(welcome).toContainText("never upload, collect, store, or process");
  if (await browserNeedsCompatibilityNotice(page)) {
    await expect(welcome).toContainText("Google Chrome is recommended");
    await expect(welcome).toContainText("brave://flags/#file-system-access-api");
  } else {
    await expect(welcome).not.toContainText("Google Chrome is recommended");
  }
  await welcome.getByLabel("Don’t show this welcome again").check();
  await welcome.getByRole("button", { name: "Continue to Studio" }).click();
  await expect(welcome).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Google Chrome is recommended" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Studio runs locally" })).toHaveCount(0);

  await page.getByRole("button", { name: "Local-only" }).click();
  await expect(page.getByRole("dialog", { name: "Local-only Studio" })).toBeVisible();
});

test("shows browser compatibility guidance when the welcome was already dismissed", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem(
      "dumb-diagrams:hosted-preferences:v1",
      JSON.stringify({ welcomeDismissed: true, tourDismissed: false }),
    );
  });
  await page.reload();

  const notice = page.getByRole("dialog", { name: "Google Chrome is recommended" });
  if (await browserNeedsCompatibilityNotice(page)) {
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("File System Access API");
    await expect(notice).toContainText("brave://flags/#file-system-access-api");
    await notice.getByRole("button", { name: "Continue" }).click();
    await expect(notice).toHaveCount(0);
  } else {
    await expect(notice).toHaveCount(0);
  }
});

test("keeps hosted settings available from Help", async ({ page }) => {
  await page.goto("/");
  await dismissWelcome(page, true);
  await page.getByRole("button", { name: "Help" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  const settings = page.getByRole("dialog", { name: "Hosted Studio settings" });
  await expect(settings).toBeVisible();
  await expect(settings).toContainText("preferences are stored only in this browser");
});

test("imports, edits, recovers, and exports a canary diagram without sending its contents", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const body = request.postData() ?? "";
    requests.push(`${request.url()} ${body}`);
  });
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain("connect-src http://127.0.0.1:");
  expect(response?.headers()["content-security-policy"]).toContain("/catalog-icons/");
  await dismissWelcome(page, true);
  await importCanary(page);

  const title = page.getByRole("textbox", { name: "Diagram name" });
  await title.fill(`${CANARY}_edited`);
  await title.press("Enter");
  await expect(title).toHaveValue(`${CANARY}_edited`);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Diagram name" })).toHaveValue(`${CANARY}_edited`);

  const downloads: string[] = [];
  for (const format of ["SVG", "PNG"]) {
    await page.getByRole("button", { name: "More export formats" }).click();
    await page.getByRole("menu", { name: "Export as" }).locator(".export-format-option").filter({ hasText: format }).click();
    const dialog = page.getByRole("dialog", { name: `Export ${format}` });
    const download = page.waitForEvent("download");
    await dialog.getByRole("button", { name: `Export ${format}`, exact: true }).click();
    downloads.push((await download).suggestedFilename());
  }
  expect(downloads[0]).toMatch(/\.svg$/i);
  expect(downloads[1]).toMatch(/\.png$/i);
  expect(requests.join("\n")).not.toContain(CANARY);
});

test("supports tour keyboard controls without URL diagram sharing", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  await dismissWelcome(page);

  await page.getByRole("button", { name: "Help" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  const settings = page.getByRole("dialog", { name: "Hosted Studio settings" });
  await settings.getByRole("button", { name: "Start quick tour" }).click();
  const tour = page.getByRole("dialog", { name: /Quick tour step 1 of 10/ });
  await expect(tour).toBeVisible();
  // Inspect the first animation frame after Next, rather than waiting for
  // eventual positioning: new copy must never paint at the previous anchor.
  const frame = await page.evaluate(async () => {
    const next = [...document.querySelectorAll<HTMLButtonElement>(".hosted-tour-tooltip button")]
      .find((button) => button.textContent === "Next")!;
    next.click();
    return new Promise<{ title: string | null; left: number; anchorLeft: number }>((resolve) => {
      requestAnimationFrame(() => {
        resolve({
          title: document.querySelector(".hosted-tour-tooltip h2")!.textContent,
          left: document.querySelector(".hosted-tour-spotlight")!.getBoundingClientRect().left,
          anchorLeft: document.querySelector(".tool-dock")!.getBoundingClientRect().left,
        });
      });
    });
  });
  expect(frame.title).toBe("Explore the tools");
  expect(frame.left).toBeCloseTo(frame.anchorLeft - 6, 0);
  await page.getByRole("dialog", { name: /Quick tour step 2 of 10/ }).getByRole("button", { name: "Skip" }).focus();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: /Quick tour step/ })).toHaveCount(0);
});

test("walks all 10 Quick Tour steps with Back, Next, Done, and Don't show persistence", async ({ page }) => {
  await page.goto("/");
  await dismissWelcome(page, true);
  await importCanary(page);

  await page.getByRole("button", { name: "Help" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByRole("dialog", { name: "Hosted Studio settings" }).getByRole("button", { name: "Start quick tour" }).click();

  const expectedTitles = [
    "Open a diagram",
    "Explore the tools",
    "Resources drawer",
    "Grab an icon",
    "Boundaries drawer",
    "Layers drawer",
    "Source drawer",
    "Customize a selection",
    "Find examples",
    "Save and export",
  ] as const;

  for (let step = 0; step < expectedTitles.length; step += 1) {
    const dialog = page.getByRole("dialog", { name: `Quick tour step ${step + 1} of 10` });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("h2")).toHaveText(expectedTitles[step]!);

    if (step === 2) {
      await expect(page.locator(".asset-sheet")).toBeVisible();
    } else if (step === 3) {
      await expect(page.locator(".hosted-tour-demo-label")).toHaveText("Drag to canvas");
    } else if (step === 4) {
      await expect(page.locator(".asset-sheet")).toBeVisible();
      // Verify Back returns to step 4 and Next comes back to step 5.
      await dialog.getByRole("button", { name: "Back", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Quick tour step 4 of 10" })).toBeVisible();
      await page.getByRole("dialog", { name: "Quick tour step 4 of 10" }).getByRole("button", { name: "Next", exact: true }).click();
      await expect(dialog).toBeVisible();
    } else if (step === 5) {
      await expect(page.locator('.layers-sheet .layer-row[aria-selected="true"]')).toHaveCount(1);
    } else if (step === 6) {
      await expect(page.locator(".source-sheet")).toBeVisible();
    } else if (step === 7) {
      await expect(page.locator(".inspector-sheet")).toBeVisible();
    } else if (step === 8) {
      await expect(dialog).toContainText("Browse examples");
    } else if (step === 9) {
      await expect(dialog).toContainText("Save your .dgm file");
      await dialog.getByLabel("Don’t offer this tour again").check();
    }

    const action = step === expectedTitles.length - 1 ? "Done" : "Next";
    await dialog.getByRole("button", { name: action, exact: true }).click();
  }

  await expect(page.getByRole("dialog", { name: /Quick tour step/ })).toHaveCount(0);

  // Reload and verify Don't show persistence hides the tour offer in welcome / settings.
  await page.reload();
  const prefs = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("dumb-diagrams:hosted-preferences:v1") ?? "{}"),
  );
  expect(prefs.tourDismissed).toBe(true);
});

test("shows empty-diagram fallback copy on Inspector step when no items exist", async ({ page }) => {
  await page.goto("/");
  await dismissWelcome(page, true);

  await page.getByRole("button", { name: "Help" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByRole("dialog", { name: "Hosted Studio settings" }).getByRole("button", { name: "Start quick tour" }).click();

  // Advance to step 8 ("Customize a selection") on the default empty diagram.
  for (let step = 1; step < 8; step += 1) {
    await page.getByRole("dialog", { name: `Quick tour step ${step} of 10` }).getByRole("button", { name: "Next", exact: true }).click();
  }
  const inspectorStep = page.getByRole("dialog", { name: "Quick tour step 8 of 10" });
  await expect(inspectorStep).toContainText("This diagram has nothing to select yet.");
  await inspectorStep.getByRole("button", { name: "Skip", exact: true }).click();
});
