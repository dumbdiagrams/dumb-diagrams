import { expect, test, type Page } from "@playwright/test";
import { MOD, openSourceDrawer, waitForStudioReady } from "./support/helpers";
import { entity, openDiagram, TWO_SERVICES } from "./support/studio";

const payload = JSON.stringify({
  type: "dumb-diagrams/clipboard",
  annotations: [{ annotation: { id: "late-note", text: "Late clipboard note", style: "paper" }, place: { x: 24, y: 24, w: 220, h: 96 } }],
});

for (const change of ["tab", "source"] as const) {
  test(`pending clipboard paste preserves a changed ${change}`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        read: async () => [],
        readText: () => new Promise<string>((resolve) => {
          Object.assign(window, { pendingClipboardRead: resolve });
        }),
      } });
    });
    await page.goto("/");
    await waitForStudioReady(page);
    await page.getByRole("button", { name: "New diagram", exact: true }).click();
    await page.getByTestId("canvas-stage").click();
    await page.keyboard.press(`${MOD}+v`);
    await page.waitForFunction(() => typeof (window as unknown as { pendingClipboardRead?: unknown }).pendingClipboardRead === "function");
    if (change === "tab") {
      await page.getByRole("tab").first().click();
    } else {
      const drawer = await openSourceDrawer(page);
      const input = drawer.locator(".cm-content");
      await input.click();
      await page.keyboard.press(`${MOD}+A`);
      await page.keyboard.insertText("diagram newer-draft { grammar aws flow lr }");
      await input.blur();
    }
    await page.evaluate(async (text) => {
      (window as unknown as { pendingClipboardRead: (text: string) => void }).pendingClipboardRead(text);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    }, payload);
    await expect(page.locator('.diagram-svg [id^="annotation-"]')).toHaveCount(0);
    if (change === "tab") {
      await page.getByRole("tab").nth(1).click();
      await expect(page.locator('.diagram-svg [id^="annotation-"]')).toHaveCount(0);
    } else {
      await expect(page.getByRole("dialog", { name: "Source", exact: true }).locator(".cm-content")).toContainText("diagram newer-draft");
    }
  });
}

async function stubClipboard(page: Page, mode: "denied" | "empty" | "foreign" | "bad-image") {
  await page.addInitScript((kind) => {
    const denied = async () => {
      throw new DOMException("denied", "NotAllowedError");
    };
    const clipboard = {
      writeText: kind === "denied" ? denied : async () => {},
      readText: kind === "denied" ? denied : async () => (kind === "foreign" ? "just some prose" : ""),
      read:
        kind === "denied"
          ? denied
          : async () =>
              kind === "bad-image"
                ? [{ types: ["image/png"], getType: async () => new Blob(["not a png"], { type: "image/png" }) }]
                : [],
    };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
  }, mode);
}

const resources = (page: Page) => page.locator('[data-entity-kind="resource"]');

for (const [mode, message] of [
  ["denied", "clipboard access was denied"],
  ["empty", "copy a diagram selection first"],
  ["foreign", "copy a diagram selection first"],
  ["bad-image", "Unable to read clipboard image"],
] as const) {
  test(`pasting with a ${mode} clipboard explains why and changes nothing`, async ({ page }) => {
    await stubClipboard(page, mode);
    await openDiagram(page, TWO_SERVICES);
    await page.getByRole("tabpanel", { name: "Diagram canvas" }).focus();
    await page.keyboard.press("ControlOrMeta+v");
    await expect(page.locator(".toast")).toContainText(message);
    await expect(resources(page)).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  });
}

test("copy and paste inside the Studio still works when the system clipboard is denied", async ({ page }) => {
  await stubClipboard(page, "denied");
  await openDiagram(page, TWO_SERVICES);
  await entity(page, "resource", "client").click();
  await page.keyboard.press("ControlOrMeta+c");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(resources(page)).toHaveCount(3);
});
