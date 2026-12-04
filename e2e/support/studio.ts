import { expect, type Page } from "@playwright/test";

import { readPersistedWorkspace, waitForStudioReady } from "./helpers";

export const TWO_SERVICES = `diagram two-services {
  grammar aws
  cloud-agnostic.actor client "Client"
  cloud-agnostic.server api "Api"
  client -> api { id e1 kind flow }
}
`;

export const BOUNDED = `diagram bounded {
  grammar aws
  cloud-agnostic.boundary box "Box" {
    cloud-agnostic.server api "Api"
  }
  cloud-agnostic.actor client "Client"
  client -> api { id e1 kind flow }
}
`;

export async function openDiagram(page: Page, source: string, name = "diagram.dgm") {
  await page.goto("/");
  await waitForStudioReady(page);
  await page.locator('input[type="file"]').first().setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(source) });
  await waitForStudioReady(page);
  await expect(page.locator('[data-entity-kind="resource"]').first()).toBeVisible();
}

export const entity = (page: Page, kind: "resource" | "group" | "edge", id: string) =>
  page.locator(`[data-entity-kind="${kind}"][data-entity-id="${id}"]`).first();

/** The persisted source of the active tab. */
export async function activeSource(page: Page) {
  const workspace = await readPersistedWorkspace(page);
  return workspace?.tabs?.find((tab) => tab.id === workspace.activeTabId)?.source ?? "";
}

export async function runCommand(page: Page, name: string) {
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  const search = palette.getByRole("searchbox", { name: "Search commands" });
  await expect(search).toBeFocused();
  await search.fill(name);
  await palette.getByRole("option", { name: new RegExp(name) }).first().click();
  await expect(palette).toHaveCount(0);
}
