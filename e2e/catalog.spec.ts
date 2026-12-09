import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { ASYNC_DOCS, ROOT, SIMPLE_SERVERLESS, entityBox, openSourceDrawer, waitForStudioReady } from "./support/helpers";
import { runCommand } from "./support/studio";

const PROVIDER_SAMPLES = [
  { provider: "aws", type: "aws.elastic-container-registry", search: "Elastic Container Registry" },
  { provider: "azure", type: "azure.sql-database", search: "SQL Database" },
  { provider: "gcp", type: "gcp.bigquery", search: "BigQuery" },
  { provider: "cloud-agnostic", type: "cloud-agnostic.database", search: "Database" },
] as const;

const PROVIDER_GROUP_SAMPLES = [
  { grammar: "aws", type: "aws.account", id: "aws_group", label: "AWS account" },
  { grammar: "azure", type: "azure.subscription", id: "azure_group", label: "Azure subscription" },
  { grammar: "gcp", type: "gcp.project", id: "gcp_group", label: "GCP project" },
  { grammar: "cloud-agnostic", type: "cloud-agnostic.boundary", id: "neutral_group", label: "Boundary" },
] as const;

async function openResources(page: Page, parentGroupId?: string) {
  await page.goto("/");
  if (parentGroupId) {
    await page.locator('input[type="file"]').setInputFiles(ASYNC_DOCS);
    const parentGroup = page.locator(
      `[data-entity-kind="group"][data-entity-id="${parentGroupId}"]`,
    );
    await expect(parentGroup).toHaveCount(1);
    // The region hit area surrounds nested resources; choose its empty upper-left
    // corner so a child resource does not intercept the pointer event.
    await parentGroup.click({ position: { x: 20, y: 20 } });
  }
  const resources = page.getByRole("button", { name: "Resources", exact: true });
  await expect(resources).toHaveCount(1);
  await resources.click();
  await expect(page.getByRole("tab", { name: "All", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
}

async function expectLoadedIcon(card: Locator) {
  const image = card.locator("img");
  await expect(image).toHaveCount(1);
  await expect
    .poll(() => image.evaluate((element) => element.complete && element.naturalWidth > 0))
    .toBe(true);
  await expect(card).toHaveAttribute("data-icon-status", "loaded");
}

test("keeps groups before resources in the left tool dock", async ({ page }) => {
  await page.goto("/");
  const labels = await page
    .getByRole("navigation", { name: "Diagram tools" })
    .getByRole("button")
    .evaluateAll((buttons) => buttons.slice(0, 3).map((button) => button.getAttribute("aria-label")));
  expect(labels).toEqual(["Select", "Boundaries", "Resources"]);
});

test("progressively renders real catalog icons in the all-provider view @hosted-smoke", async ({ page }) => {
  const failedIconResponses: string[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/catalog-icons/") && !response.ok()) {
      failedIconResponses.push(`${response.status()} ${response.url()}`);
    }
  });
  page.on("requestfailed", (request) => {
    if (request.url().includes("/catalog-icons/")) failedIconResponses.push(request.url());
  });

  await openResources(page);
  const cards = page.locator('[data-catalog-type][data-asset-kind="resource"]');
  const initialCount = await cards.count();
  expect(initialCount).toBeGreaterThan(0);
  expect(initialCount).toBeLessThanOrEqual(80);
  await expect(page.locator(".asset-browser-footer")).toContainText(/\d[\d,]* services/);

  const firstTypes = await cards.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-catalog-type")),
  );
  await page.locator(".asset-grid").evaluate((element) => {
    element.scrollTop = Math.min(element.scrollHeight, 3000);
    element.dispatchEvent(new Event("scroll", { bubbles: true }));
  });
  await expect
    .poll(() =>
      cards.evaluateAll((elements) => elements.map((element) => element.getAttribute("data-catalog-type"))),
    )
    .not.toEqual(firstTypes);
  const scrolledCount = await cards.count();
  expect(scrolledCount).toBeGreaterThan(0);
  expect(scrolledCount).toBeLessThanOrEqual(80);

  await expect
    .poll(
      () =>
        cards.locator("img").evaluateAll((images) =>
          images.filter((image) => image.complete && image.naturalWidth > 0).length,
        ),
      { timeout: 30_000, intervals: [250, 500, 1_000] },
    )
    .toBe(scrolledCount);
  await expect(page.locator('[data-icon-status="error"]')).toHaveCount(0);
  expect(failedIconResponses).toEqual([]);

  for (const sample of PROVIDER_SAMPLES) {
    await page.getByRole("textbox", { name: "Search catalog", exact: true }).fill(sample.search);
    const card = page.locator(`[data-catalog-type="${sample.type}"]`);
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute("data-provider", sample.provider);
    await expectLoadedIcon(card);
  }
});

test("searches across providers, favorites a service, and adds it to the canvas", async ({ page }) => {
  await openResources(page, "use1");
  const search = page.getByRole("textbox", { name: "Search catalog", exact: true });
  await search.fill("Elastic Container Registry");

  const card = page.locator('[data-catalog-type="aws.elastic-container-registry"]');
  await expect(card).toHaveCount(1);
  await expectLoadedIcon(card);

  const favorite = card.getByRole("button", {
    name: "Add ECR to favorites",
    exact: true,
  });
  await favorite.click();
  await expect(
    card.getByRole("button", {
      name: "Remove ECR from favorites",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");

  await card.getByRole("button", { name: "Add ECR", exact: true }).press("Enter");
  // The drawer stays open, so several resources can be added in a row.
  await expect(page.getByRole("button", { name: "Resources", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.locator(
      '[data-entity-kind="resource"][aria-label="Resource ECR"]',
    ),
  ).toHaveCount(1);
});

test("drags a catalog resource onto the canvas", async ({ page }) => {
  await openResources(page);
  await page.getByRole("textbox", { name: "Search catalog", exact: true }).fill("Elastic Container Registry");

  const card = page.locator('[data-catalog-type="aws.elastic-container-registry"]');
  await expect(card).toHaveCount(1);
  const stage = page.locator('[data-testid="canvas-stage"]');
  const stageBox = await stage.boundingBox();
  expect(stageBox).not.toBeNull();

  await card.locator(".palette-item").dragTo(stage, {
    targetPosition: {
      x: stageBox!.width - 120,
      y: stageBox!.height - 120,
    },
  });

  await expect(page.locator('[data-entity-kind="resource"][aria-label="Resource ECR"]')).toHaveCount(1);
});

test("a card drag that also carries its picture places the service, not a custom icon", async ({ page }) => {
  await openResources(page);
  await page.getByRole("textbox", { name: "Search catalog", exact: true }).fill("Elastic Container Registry");
  const card = page.locator('[data-catalog-type="aws.elastic-container-registry"]');
  // The picture must not start a drag of its own: browsers attach a dragged picture as a file.
  await expect(card.locator(".palette-thumb img")).toHaveAttribute("draggable", "false");

  // Playwright's drag never attaches that file, so build the drop a real browser delivers.
  await page.locator('[data-testid="canvas-stage"]').evaluate((stage) => {
    const data = new DataTransfer();
    data.items.add(new File(["<svg xmlns='http://www.w3.org/2000/svg'/>"], "catalog-icon.svg", { type: "image/svg+xml" }));
    data.setData("application/x-dumb-diagrams-catalog", JSON.stringify({ type: "aws.elastic-container-registry" }));
    const box = stage.getBoundingClientRect();
    const at = { clientX: box.right - 120, clientY: box.bottom - 120, dataTransfer: data, bubbles: true, cancelable: true };
    stage.dispatchEvent(new DragEvent("dragover", at));
    stage.dispatchEvent(new DragEvent("drop", at));
  });

  await expect(page.locator('[data-entity-kind="resource"][aria-label="Resource ECR"]')).toHaveCount(1);
  await expect(page.locator('[data-entity-kind="resource"][aria-label*="catalog-icon"]')).toHaveCount(0);
});

test("places root resources in the open lane and allows manual compatibility overrides", async ({ page }) => {
  await openResources(page);
  const resources = page.locator('[data-entity-kind="resource"]');
  const existingRight = await resources.evaluateAll((elements) =>
    Math.max(...elements.map((element) =>
      Number(element.getAttribute("x") ?? 0) + Number(element.getAttribute("width") ?? 0),
    )),
  );

  const search = page.getByRole("textbox", { name: "Search catalog", exact: true });
  await search.fill("Elastic Container Registry");
  const rootCard = page.locator('[data-catalog-type="aws.elastic-container-registry"]');
  await expect(rootCard).toHaveCount(1);
  await rootCard.getByRole("button", { name: "Add ECR", exact: true }).press("Enter");

  const rootResource = page.locator('[data-entity-kind="resource"][aria-selected="true"]');
  await expect(rootResource).toHaveCount(1);
  expect(Number(await rootResource.getAttribute("x"))).toBeGreaterThan(existingRight);

  await openResources(page, "use1");
  await page.getByRole("textbox", { name: "Search catalog", exact: true }).fill("Elastic Container Service");
  const manuallyNestedCard = page.locator('[data-catalog-type="aws.elastic-container-service"]');
  await expect(manuallyNestedCard).toHaveCount(1);
  await manuallyNestedCard.getByRole("button", { name: "Add ECS", exact: true }).press("Enter");

  const inspector = page.getByRole("dialog", { name: "ECS", exact: true });
  await expect(inspector).toHaveCount(1);
  await inspector.getByText("Advanced details", { exact: true }).click();
  await expect(inspector.getByText("AWS Region (us-east-1)", { exact: true })).toBeVisible();
});

test("opens the group library and keeps provider group icons available", async ({ page }) => {
  await page.goto("/");
  const groups = page.getByRole("button", { name: "Boundaries", exact: true });
  await expect(groups).toHaveCount(1);
  await groups.click();

  const footerZ = await page.locator(".privacy-footer").evaluate((element) =>
    Number.parseInt(getComputedStyle(element).zIndex, 10),
  );
  const drawerZ = await page.locator(".floating-panel.drawer-sheet").evaluate((element) =>
    Number.parseInt(getComputedStyle(element).zIndex, 10),
  );
  expect(footerZ).toBeLessThan(drawerZ);

  const cards = page.locator('[data-catalog-type][data-asset-kind="group"]');
  const count = await cards.count();
  expect(count).toBeGreaterThan(10);
  await expect(page.locator('[data-icon-status="error"]')).toHaveCount(0);
  await expect
    .poll(() => cards.locator("img").evaluateAll((images) => images.filter((image) => image.naturalWidth > 0).length))
    .toBe(count);
});

test("adds cloud-agnostic boundaries as resizable groups", async ({ page }) => {
  await page.goto("/");
  const groups = page.locator('[data-entity-kind="group"]');
  const beforeCount = await groups.count();

  await page.getByRole("button", { name: "Boundaries", exact: true }).click();
  await page.getByRole("tab", { name: "Cloud", exact: true }).click();

  const cloud = page.locator('[data-catalog-type="cloud-agnostic.cloud"]');
  await expect(cloud).toHaveCount(1);
  await expect(cloud).toHaveAttribute("data-asset-kind", "group");

  const cluster = page.locator('[data-catalog-type="cloud-agnostic.cluster"]');
  await expect(cluster).toHaveCount(1);
  await expect(cluster).toHaveAttribute("data-asset-kind", "group");
  const boundary = page.locator('[data-catalog-type="cloud-agnostic.boundary"]');
  await expect(boundary).toHaveCount(0);
  // The header action and the dedicated dashed Boundary card in the Cloud tab both add a boundary.
  await expect(page.getByRole("button", { name: "Add boundary", exact: true })).toHaveCount(2);
  await expect(page.locator(".is-boundary-card")).toHaveCount(1);
  await cluster.locator(".palette-item").press("Enter");

  await expect(groups).toHaveCount(beforeCount + 1);
  await expect(page.locator('[data-entity-kind="group"][aria-label="Group Cluster"]')).toHaveCount(1);
  await expect(page.locator('[data-entity-kind="resource"][aria-label="Resource Cluster"]')).toHaveCount(0);
  for (const handle of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) {
    await expect(
      page.locator(`[data-resize-kind="group"][data-resize-handle="${handle}"]`),
    ).toHaveCount(1);
  }
});

test("ungroups a selected group without deleting its contents", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "group-actions.dgm",
    mimeType: "text/plain",
    buffer: Buffer.from(`diagram group-actions {
  grammar cloud-agnostic
  cloud-agnostic.boundary parent "Parent" { cloud-agnostic.database child "Child" }
}
`),
  });

  const parent = page.locator('[data-entity-kind="group"][data-entity-id="parent"]');
  const child = page.locator('[data-entity-kind="resource"][data-entity-id="child"]');
  await expect(parent).toHaveCount(1);
  await expect(child).toHaveCount(1);

  await parent.click({ button: "right", position: { x: 20, y: 20 } });
  const menu = page.getByRole("menu", { name: "Canvas context menu" });
  await expect(menu.getByRole("menuitem", { name: "Fit to contents", exact: true })).toHaveCount(1);
  await expect(menu.locator('[data-menu-item="ungroup"]')).toHaveCount(1);
  await expect(menu.getByRole("menuitem", { name: "Delete group and contents", exact: true })).toHaveCount(1);
  await menu.locator('[data-menu-item="ungroup"]').click();

  await expect(parent).toHaveCount(1);
  await expect(child).toHaveCount(1);
  await expect(child).toHaveAttribute("aria-selected", "true");
});

test("ungroups a curated aws cloud example while preserving children, geometry, and selection", async ({ page }) => {
  const example = SIMPLE_SERVERLESS;
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(example);

  const cloud = page.locator('[data-entity-kind="group"][data-entity-id="aws_cloud"]');
  const frontend = page.locator('[data-entity-kind="group"][data-entity-id="frontend"]');
  const gateway = page.locator('[data-entity-kind="resource"][data-entity-id="gateway"]');
  const handler = page.locator('[data-entity-kind="resource"][data-entity-id="handler"]');
  const appData = page.locator('[data-entity-kind="resource"][data-entity-id="app_data"]');
  const cdn = page.locator('[data-entity-kind="resource"][data-entity-id="cdn"]');
  const staticAssets = page.locator('[data-entity-kind="resource"][data-entity-id="static_assets"]');
  await expect(cloud).toHaveCount(1);
  const edgeIds = await page.locator('[data-entity-kind="edge"][data-edge-id]').evaluateAll((elements) =>
    [...new Set(elements.map((element) => element.getAttribute("data-edge-id")))],
  );
  expect(edgeIds).toHaveLength(5);

  const beforeBoxes = {
    frontend: await entityBox(page, "group", "frontend"),
    gateway: await entityBox(page, "resource", "gateway"),
    handler: await entityBox(page, "resource", "handler"),
    appData: await entityBox(page, "resource", "app_data"),
  };

  const cloudBox = await entityBox(page, "group", "aws_cloud");
  await page.mouse.click(cloudBox.x + 12, cloudBox.y + 12);
  await expect(cloud).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+G" : "Control+Shift+G");

  await expect(cloud).toHaveCount(1);
  await expect(frontend).toHaveCount(1);
  await expect(cdn).toHaveCount(1);
  await expect(staticAssets).toHaveCount(1);
  await expect(gateway).toHaveCount(1);
  await expect(handler).toHaveCount(1);
  await expect(appData).toHaveCount(1);
  const edgeIdsAfter = await page.locator('[data-entity-kind="edge"][data-edge-id]').evaluateAll((elements) =>
    [...new Set(elements.map((element) => element.getAttribute("data-edge-id")))],
  );
  expect(edgeIdsAfter).toHaveLength(5);
  await expect(frontend).toHaveAttribute("aria-selected", "true");
  await expect(gateway).toHaveAttribute("aria-selected", "true");
  await expect(handler).toHaveAttribute("aria-selected", "true");
  await expect(appData).toHaveAttribute("aria-selected", "true");

  const afterBoxes = {
    frontend: await entityBox(page, "group", "frontend"),
    gateway: await entityBox(page, "resource", "gateway"),
    handler: await entityBox(page, "resource", "handler"),
    appData: await entityBox(page, "resource", "app_data"),
  };
  for (const id of ["frontend", "gateway", "handler", "appData"] as const) {
    expect(Math.abs(afterBoxes[id].x - beforeBoxes[id].x)).toBeLessThan(8);
    expect(Math.abs(afterBoxes[id].y - beforeBoxes[id].y)).toBeLessThan(8);
  }

  await page.keyboard.press(process.platform === "darwin" ? "Meta+Z" : "Control+Z");
  await expect(cloud).toHaveCount(1);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+Z" : "Control+Shift+Z");
  await expect(cloud).toHaveCount(1);
  await expect(frontend).toHaveAttribute("aria-selected", "true");
});

test("moving a detached aws cloud after ungroup does not move promoted children", async ({ page }) => {
  const example = SIMPLE_SERVERLESS;
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(example);

  const cloud = page.locator('[data-entity-kind="group"][data-entity-id="aws_cloud"]');
  const frontend = page.locator('[data-entity-kind="group"][data-entity-id="frontend"]');
  await expect(cloud).toHaveCount(1);

  const cloudBox = await entityBox(page, "group", "aws_cloud");
  await page.mouse.click(cloudBox.x + 12, cloudBox.y + 12);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+G" : "Control+Shift+G");
  await expect(cloud).toHaveCount(1);

  const frontendBefore = await entityBox(page, "group", "frontend");
  const cloudBefore = await entityBox(page, "group", "aws_cloud");
  await page.mouse.click(cloudBefore.x + 12, cloudBefore.y + 12);
  await page.mouse.move(cloudBefore.x + 12, cloudBefore.y + 12);
  await page.mouse.down();
  await page.mouse.move(cloudBefore.x + 120, cloudBefore.y + 80);
  await page.mouse.up();

  const frontendAfter = await entityBox(page, "group", "frontend");
  expect(Math.abs(frontendAfter.x - frontendBefore.x)).toBeLessThan(8);
  expect(Math.abs(frontendAfter.y - frontendBefore.y)).toBeLessThan(8);
});

test("delete removes an empty detached aws cloud after ungroup", async ({ page }) => {
  const example = SIMPLE_SERVERLESS;
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(example);

  const cloud = page.locator('[data-entity-kind="group"][data-entity-id="aws_cloud"]');
  const frontend = page.locator('[data-entity-kind="group"][data-entity-id="frontend"]');
  await expect(cloud).toHaveCount(1);

  const cloudBox = await entityBox(page, "group", "aws_cloud");
  await page.mouse.click(cloudBox.x + 12, cloudBox.y + 12);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+G" : "Control+Shift+G");
  await expect(frontend).toHaveAttribute("aria-selected", "true");

  await page.mouse.click(cloudBox.x + 12, cloudBox.y + 12);
  await page.keyboard.press("Delete");

  await expect(cloud).toHaveCount(0);
  await expect(frontend).toHaveCount(1);
});

test("auto-fix leaves an already clean diagram unchanged", async ({ page }) => {
  const example = SIMPLE_SERVERLESS;
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(example);

  const frontendBefore = await entityBox(page, "group", "frontend");
  await page.getByRole("button", { name: "Auto-fix" }).click();
  await expect(page.getByText("Diagram already passes Auto-fix checks")).toBeVisible();

  const frontendAfter = await entityBox(page, "group", "frontend");
  expect(Math.abs(frontendAfter.x - frontendBefore.x)).toBeLessThan(8);
  expect(Math.abs(frontendAfter.y - frontendBefore.y)).toBeLessThan(8);
});

test("auto-fix after grouping mixed roots preserves left-to-right architecture flow", async ({ page }) => {
  const example = SIMPLE_SERVERLESS;
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(example);

  const cloud = page.locator('[data-entity-kind="group"][data-entity-id="aws_cloud"]');
  await expect(cloud).toHaveCount(1);

  const cloudBox = await entityBox(page, "group", "aws_cloud");
  await page.mouse.click(cloudBox.x + 12, cloudBox.y + 12);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+G" : "Control+Shift+G");

  const clientBox = await entityBox(page, "resource", "web_client");
  await page.mouse.click(clientBox.x + 12, clientBox.y + 12);
  for (const target of [
    ["group", "frontend"],
    ["resource", "gateway"],
  ] as const) {
    const box = await entityBox(page, target[0], target[1]);
    await page.keyboard.down("Shift");
    await page.mouse.click(box.x + 12, box.y + 12);
    await page.keyboard.up("Shift");
  }

  await page.keyboard.press(process.platform === "darwin" ? "Meta+G" : "Control+G");
  await page.getByRole("button", { name: "Auto-fix" }).click();
  await expect(page.getByRole("button", { name: "Auto-fix" })).toHaveAttribute("aria-busy", "false");

  const ordered = [
    await entityBox(page, "resource", "web_client"),
    await entityBox(page, "resource", "gateway"),
    await entityBox(page, "resource", "handler"),
    await entityBox(page, "resource", "app_data"),
  ];
  for (let index = 1; index < ordered.length; index++) {
    expect(ordered[index - 1]!.x).toBeLessThan(ordered[index]!.x);
  }
});

test("auto-fix after ungroup keeps the detached aws cloud fixed and preserves architecture order", async ({ page }) => {
  const example = SIMPLE_SERVERLESS;
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(example);

  const cloudBox = await entityBox(page, "group", "aws_cloud");
  await page.mouse.click(cloudBox.x + 12, cloudBox.y + 12);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+G" : "Control+Shift+G");

  const cloudAfterUngroup = await entityBox(page, "group", "aws_cloud");

  await page.getByRole("button", { name: "Auto-fix" }).click();
  await expect(page.getByRole("button", { name: "Auto-fix" })).toHaveAttribute("aria-busy", "false");

  const cloudAfterAutoFix = await entityBox(page, "group", "aws_cloud");
  const clientAfterAutoFix = await entityBox(page, "resource", "web_client");
  const gatewayAfterAutoFix = await entityBox(page, "resource", "gateway");
  expect(Math.abs(cloudAfterAutoFix.x - cloudAfterUngroup.x)).toBeLessThan(12);
  expect(Math.abs(cloudAfterAutoFix.y - cloudAfterUngroup.y)).toBeLessThan(12);
  expect(clientAfterAutoFix.x).toBeLessThan(gatewayAfterAutoFix.x);
});

test("ungroups image thumbnail pipeline aws cloud while preserving nested content", async ({ page }) => {
  const example = join(ROOT, "tests/fixtures/engine/image-thumbnail-pipeline.dgm");
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(example);

  const cloud = page.locator('[data-entity-kind="group"][data-entity-id="aws_cloud"]');
  const uploadExperience = page.locator('[data-entity-kind="group"][data-entity-id="upload_experience"]');
  const cdn = page.locator('[data-entity-kind="resource"][data-entity-id="cdn"]');
  const processor = page.locator('[data-entity-kind="resource"][data-entity-id="thumbnail_processor"]');
  const thumbnails = page.locator('[data-entity-kind="resource"][data-entity-id="thumbnail_images"]');
  await expect(cloud).toHaveCount(1);
  await expect(uploadExperience).toHaveCount(1);
  await expect(cdn).toHaveCount(1);

  const cloudBox = await entityBox(page, "group", "aws_cloud");
  await page.mouse.click(cloudBox.x + 12, cloudBox.y + 12);
  await page.mouse.click(cloudBox.x + 12, cloudBox.y + 12, { button: "right" });
  const menu = page.locator(".context-menu");
  await expect(menu.locator('[data-menu-item="ungroup"]')).toHaveCount(1);
  await menu.locator('[data-menu-item="ungroup"]').click();

  await expect(cloud).toHaveCount(1);
  await expect(uploadExperience).toHaveCount(1);
  await expect(cdn).toHaveCount(1);
  await expect(processor).toHaveCount(1);
  await expect(thumbnails).toHaveCount(1);
  await expect(uploadExperience).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-entity-kind="group"][data-entity-id="processing"]')).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-entity-kind="group"][data-entity-id="processed_assets"]')).toHaveAttribute("aria-selected", "true");
});

test("keyboard Delete removes a group boundary while preserving its contents", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "group-actions.dgm",
    mimeType: "text/plain",
    buffer: Buffer.from(`diagram group-actions {
  grammar cloud-agnostic
  cloud-agnostic.boundary parent "Parent" { cloud-agnostic.database child "Child" }
}
`),
  });

  const parent = page.locator('[data-entity-kind="group"][data-entity-id="parent"]');
  const child = page.locator('[data-entity-kind="resource"][data-entity-id="child"]');
  await expect(parent).toHaveCount(1);
  await parent.click({ position: { x: 20, y: 20 } });
  await page.keyboard.press("Delete");

  await expect(parent).toHaveCount(0);
  await expect(child).toHaveCount(1);
});

test("creates and customizes an iconless boundary and hides icons on semantic boundaries", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Boundaries", exact: true }).click();

  const boundaryAction = page.getByRole("button", { name: "Add boundary", exact: true });
  await expect(boundaryAction).toBeVisible();
  await boundaryAction.click();

  const boundaryGroup = page.locator('[data-entity-kind="group"][aria-label="Group Boundary"]');
  await expect(boundaryGroup).toHaveCount(1);
  const boundaryId = await boundaryGroup.getAttribute("data-entity-id");
  expect(boundaryId).toBeTruthy();
  await expect(page.locator(`#group-${boundaryId} image`)).toHaveCount(0);

  const boundaryInspector = page.getByRole("dialog", { name: "Boundary", exact: true });
  await boundaryInspector.locator(".boundary-color-options").getByRole("radio", { name: "Purple" }).click();
  await boundaryInspector
    .getByRole("radiogroup", { name: "Boundary fill" })
    .getByRole("radio", { name: "None" })
    .click();
  const renderedBoundary = page.locator(`#group-${boundaryId} rect.group-border`);
  await expect(renderedBoundary).toHaveAttribute("stroke", "#7C3AED");
  await expect(renderedBoundary).toHaveAttribute("fill", "transparent");

  await page.getByRole("tab", { name: "Cloud", exact: true }).click();
  await page.locator('[data-catalog-type="cloud-agnostic.cluster"] .palette-item').press("Enter");

  const inspector = page.getByRole("dialog", { name: "Cluster", exact: true });
  await expect(inspector.getByRole("button", { name: "Hide icon", exact: true })).toBeVisible();
  await inspector.getByRole("button", { name: "Hide icon", exact: true }).click();

  const cloudGroup = page.locator('[data-entity-kind="group"][aria-label="Group Cluster"]');
  const cloudGroupId = await cloudGroup.getAttribute("data-entity-id");
  expect(cloudGroupId).toBeTruthy();
  await expect(page.locator(`#group-${cloudGroupId} image`)).toHaveCount(0);
  await expect(inspector.getByRole("button", { name: "Hide icon", exact: true })).toHaveClass(/is-active/);
});

test("changes and restores authored colors for every provider group", async ({ page }) => {
  for (const sample of PROVIDER_GROUP_SAMPLES) {
    await page.goto("/");
    const source = `diagram ${sample.id} {\n  grammar ${sample.grammar}\n  ${sample.type} ${sample.id} "${sample.label}" {}\n}\n`;
    await page.locator('input[type="file"]').setInputFiles({
      name: `${sample.id}.dgm`,
      mimeType: "text/plain",
      buffer: Buffer.from(source),
    });

    const groupHit = page.locator(`[data-entity-kind="group"][data-entity-id="${sample.id}"]`);
    await expect(groupHit).toHaveCount(1);
    await groupHit.click({ position: { x: 20, y: 20 } });
    const inspector = page.getByRole("dialog", { name: sample.label, exact: true });
    const purple = inspector.locator(".boundary-color-options").getByRole("radio", { name: "Purple" });
    await purple.click();
    await expect(purple).toHaveAttribute("aria-checked", "true");
    const renderedBoundary = page.locator(`#group-${sample.id} rect.group-border`);
    await expect(renderedBoundary).toHaveAttribute("stroke", "#7C3AED");
    const selectionOutline = page.locator(
      `[data-drag-overlay-kind="group"][data-drag-overlay-id="${sample.id}"] .selection-group`,
    );
    await expect(selectionOutline).toHaveCount(1);
    expect(Number(await selectionOutline.getAttribute("x"))).toBeLessThan(
      Number(await renderedBoundary.getAttribute("x")),
    );

    await inspector.locator(".boundary-color-options").getByRole("radio", { name: "Default" }).click();
    await expect(purple).toHaveAttribute("aria-checked", "false");
    await expect(page.locator(`#group-${sample.id} rect.group-border`)).not.toHaveAttribute("stroke", "#7C3AED");
  }
});

test("places a new root group outside the tiled canvas with resize controls", async ({ page }) => {
  await page.goto("/");

  const existingGroups = page.locator('[data-entity-kind="group"]');
  const beforeCount = await existingGroups.count();
  const existingRight = await existingGroups.evaluateAll((elements) =>
    Math.max(...elements.map((element) =>
      Number(element.getAttribute("x") ?? 0) + Number(element.getAttribute("width") ?? 0),
    )),
  );

  await page.getByRole("button", { name: "Boundaries", exact: true }).click();
  await page.locator('[data-catalog-type="aws.account"] .palette-item').press("Enter");

  await expect(existingGroups).toHaveCount(beforeCount + 1);
  const newGroup = page.locator('[data-entity-kind="group"][aria-selected="true"]');
  await expect(newGroup).toHaveCount(1);
  expect(Number(await newGroup.getAttribute("x"))).toBeGreaterThan(existingRight);

  const resizeHandle = page.locator('[data-resize-kind="group"][data-resize-handle="se"]');
  await expect(resizeHandle).toHaveCount(1);
  const beforeWidth = Number(await newGroup.getAttribute("width"));
  const handleBox = await resizeHandle.boundingBox();
  expect(handleBox).not.toBeNull();
  const startX = handleBox!.x + handleBox!.width / 2;
  const startY = handleBox!.y + handleBox!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 48, startY + 48, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await newGroup.getAttribute("width"))).toBeGreaterThan(beforeWidth);
});

test("aligns left drawers with the tool rail and animates closed", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Resources", exact: true }).click();

  const drawer = page.getByRole("dialog", { name: "Resources", exact: true });
  const toolDock = page.locator(".tool-dock");
  await expect(drawer).toBeVisible();
  await expect(drawer).toHaveCSS("transform", "none");

  const toolBox = await toolDock.boundingBox();
  const drawerBox = await drawer.boundingBox();
  expect(toolBox).not.toBeNull();
  expect(drawerBox).not.toBeNull();
  // Drawers float 12px inside the rail and the chrome, as on the design boards.
  expect(drawerBox!.y).toBe(toolBox!.y + 12);
  expect(drawerBox!.x).toBe(toolBox!.x + toolBox!.width + 12);

  await drawer.evaluate((element) => {
    const observer = new MutationObserver(() => {
      if (element.classList.contains("is-closing")) {
        document.documentElement.dataset.drawerClosingObserved = "true";
        observer.disconnect();
      }
    });
    observer.observe(element, { attributes: true, attributeFilter: ["class"] });
  });
  await drawer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-drawer-closing-observed", "true");
  await expect(drawer).toHaveCount(0);
});

test("supports paper, code, callout, and checklist note styles", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add note", exact: true }).click();

  const stage = page.locator('[data-testid="canvas-stage"]');
  const stageBox = await stage.boundingBox();
  expect(stageBox).not.toBeNull();
  const composer = page.getByRole("dialog", { name: "Choose note style", exact: true });
  await expect(composer).toHaveCount(1);
  await expect(composer).toHaveClass(/drawer-sheet/);
  await expect(composer).toHaveCSS("transform", "none");
  const drawerLayer = await composer.evaluate((element) => Number(getComputedStyle(element).zIndex));
  const toolDockLayer = await page
    .locator(".tool-dock")
    .evaluate((element) => Number(getComputedStyle(element).zIndex));
  expect(drawerLayer).toBeLessThan(toolDockLayer);
  const composerBox = await composer.boundingBox();
  expect(composerBox).not.toBeNull();
  expect(composerBox!.width).toBeGreaterThan(300);
  expect(composerBox!.width).toBeLessThan(600);
  expect(composerBox!.x).toBeLessThan(stageBox!.x + stageBox!.width / 2);
  await expect(composer.locator(".note-style-grid-with-previews [data-note-style-preview]")).toHaveCount(5);
  const selectedNote = page.locator('[data-entity-kind="annotation"][aria-selected="true"]');
  await expect(selectedNote).toHaveCount(0);
  await expect(composer.getByRole("button", { name: "Paper", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  for (const style of ["Code snippet", "Callout", "Checklist"]) {
    await composer.getByRole("button", { name: style, exact: true }).click();
    await expect(selectedNote).toHaveCount(0);
  }

  await composer.getByRole("button", { name: "Code snippet", exact: true }).click();
  await composer.getByRole("button", { name: "Place note", exact: true }).click();
  await expect(composer).toHaveCount(0);
  await expect(selectedNote).toHaveCount(1);
  await expect(page.locator('[data-annotation-style="code"]')).toHaveCount(1);

  const inspector = page.getByRole("dialog", { name: "Note", exact: true });
  await expect(inspector).toHaveCount(1);
  const inspectorBox = await inspector.boundingBox();
  expect(inspectorBox).not.toBeNull();
  expect(inspectorBox!.x).toBeGreaterThan(stageBox!.x + stageBox!.width / 2);
  await expect(inspector.getByText("Note style", { exact: true })).toBeVisible();
});

test("formats plain text from the composer and selection inspector", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Text", exact: true }).click();

  const composer = page.getByRole("dialog", { name: "Add text", exact: true });
  await expect(composer).toBeVisible();
  await composer.getByRole("textbox", { name: "Text content" }).fill("Architecture note");
  await composer.getByRole("button", { name: "Serif", exact: true }).click();
  await composer.getByLabel("Size", { exact: true }).fill("20");
  await composer.getByLabel("Size", { exact: true }).press("Enter");
  await composer.getByRole("button", { name: "Center", exact: true }).click();
  await composer.getByRole("button", { name: "Add text", exact: true }).click();

  const renderedText = page.locator('.diagram-svg [data-annotation-style="text"] text');
  await expect(renderedText).toHaveAttribute("font-family", /Georgia/);
  await expect(renderedText).toHaveAttribute("font-size", "20");
  await expect(renderedText).toHaveAttribute("text-anchor", "middle");

  const inspector = page.locator(".inspector-sheet");
  await expect(inspector.getByLabel("Font", { exact: true })).toHaveAttribute("data-value", "serif");
  await inspector.getByLabel("Font", { exact: true }).click();
  await page.getByRole("option", { name: "Monospace" }).click();
  await expect(renderedText).toHaveAttribute("font-family", /ui-monospace/);
});

test("a drawer stays open while dragging items and closes on one click of its rail icon", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Boundaries", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Boundaries", exact: true });
  await expect(drawer).toBeVisible();
  const stage = page.locator(".canvas-stage").first();
  const box = (await stage.boundingBox())!;
  const groups = page.locator('[data-entity-kind="group"]');
  const before = await groups.count();
  await drawer.locator('[data-catalog-type="cloud-agnostic.cluster"], .palette-card.is-group:not(.is-boundary-card)').first().dragTo(stage, {
    targetPosition: { x: box.width * 0.4, y: box.height * 0.4 },
  });
  await expect(groups).toHaveCount(before + 1);
  await expect(drawer).toBeVisible();
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await page.getByRole("button", { name: "Callout", exact: true }).dragTo(stage, { targetPosition: { x: box.width * 0.7, y: box.height * 0.6 } });
  await expect(page.getByRole("dialog", { name: "Choose note style" })).toBeVisible();
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Choose note style" })).toHaveCount(0);
  await page.getByRole("button", { name: "Boundaries", exact: true }).click();
  await expect(drawer).toBeVisible();
  await page.getByRole("button", { name: "Boundaries", exact: true }).click();
  await expect(drawer).toHaveCount(0);
});

test("every drawer icon in the rail toggles its drawer with one click", async ({ page }) => {
  await page.goto("/");
  const select = page.getByRole("button", { name: "Select", exact: true });
  for (const [label, title] of [
    ["Boundaries", "Boundaries"],
    ["Resources", "Resources"],
    ["Text", "Add text"],
    ["Add note", "Choose note style"],
    ["Layers", "Layers"],
    ["Source", "Source"],
  ]) {
    const button = page.getByRole("button", { name: label, exact: true });
    const drawer = page.getByRole("dialog", { name: title, exact: true });
    await button.click();
    await expect(drawer).toBeVisible();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(select).toHaveAttribute("aria-pressed", "true");
    await expect(drawer).toHaveCount(0);
    // A second click during the closing animation reopens the drawer.
    await button.click();
    await expect(drawer).toBeVisible();
    await button.evaluate((element: HTMLButtonElement) => element.click());
    await button.evaluate((element: HTMLButtonElement) => element.click());
    await expect(drawer).toBeVisible();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await button.click();
    await expect(drawer).toHaveCount(0);
  }
});

test("supports boundary line style None, boundary number, and resource icon size", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "inspector-controls.dgm",
    mimeType: "text/plain",
    buffer: Buffer.from(`diagram inspector-controls {
  grammar cloud-agnostic
  cloud-agnostic.boundary region "Region" {
    cloud-agnostic.server api "API"
  }
}
`),
  });
  await waitForStudioReady(page);

  const region = page.locator('[data-entity-kind="group"][data-entity-id="region"]');
  await region.click({ position: { x: 20, y: 20 } });
  const boundaryInspector = page.getByRole("dialog", { name: "Region", exact: true });
  await expect(boundaryInspector.getByRole("radiogroup", { name: "Boundary color" })).toBeVisible();
  await expect(boundaryInspector.getByRole("radiogroup", { name: "Boundary fill" })).toBeVisible();

  await boundaryInspector
    .getByRole("radiogroup", { name: "Boundary line style" })
    .getByRole("radio", { name: "None" })
    .click();
  await expect(boundaryInspector.getByRole("radiogroup", { name: "Boundary color" })).toHaveCount(0);
  await expect(boundaryInspector.getByRole("radiogroup", { name: "Boundary fill" })).toHaveCount(0);
  await expect(boundaryInspector.getByText("No line or fill is drawn. The items stay grouped.")).toBeVisible();
  const regionBorder = page.locator("#group-region rect.group-border");
  await expect(regionBorder).toHaveAttribute("stroke", "none");
  await expect(regionBorder).toHaveAttribute("fill", "transparent");

  const stepInput = boundaryInspector.getByRole("spinbutton", { name: "Boundary number" });
  await stepInput.fill("3");
  await expect(page.locator("#group-region .group-badge-text")).toHaveText("3");
  await boundaryInspector.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.locator("#group-region .group-badge-text")).toHaveCount(0);

  const sourceDrawer = await openSourceDrawer(page);
  await expect(sourceDrawer.locator(".cm-content")).toContainText("style none");
  await sourceDrawer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(sourceDrawer).toHaveCount(0);

  await page.locator('[data-entity-kind="resource"][data-entity-id="api"]').click();
  const apiInspector = page.locator(".inspector-sheet");
  const iconBefore = await page.locator("#res-api image").first().evaluate((el) => Number(el.getAttribute("width")));
  await apiInspector.getByRole("button", { name: /Small \(/ }).click();
  await expect
    .poll(() => page.locator("#res-api image").first().evaluate((el) => Number(el.getAttribute("width"))))
    .toBeLessThan(iconBefore);
});

test("the Text rail icon can be dragged onto the canvas to place ready-made text", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(ASYNC_DOCS);
  await waitForStudioReady(page);
  const stage = page.getByTestId("canvas-stage");
  const box = (await stage.boundingBox())!;
  const before = await page.locator('.diagram-svg [data-annotation-style="text"]').count();
  await page.getByRole("button", { name: "Text", exact: true }).dragTo(stage, {
    targetPosition: { x: box.width * 0.6, y: box.height * 0.6 },
  });
  await expect(page.locator('.diagram-svg [data-annotation-style="text"]')).toHaveCount(before + 1);
});

test("catalog search understands service abbreviations", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(ASYNC_DOCS);
  await waitForStudioReady(page);
  await page.getByRole("button", { name: "Resources", exact: true }).click();
  await page.getByLabel("Search catalog").fill("SQS");
  await expect(page.locator(".palette-label").first()).toHaveText("Simple Queue Service");
});

test("searching the catalog for nonsense shows an empty state and recovers", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  await page.getByRole("button", { name: "Resources", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Resources", exact: true });
  const search = drawer.getByLabel("Search catalog");
  await search.fill("qqzzxx-not-a-service");
  await expect(drawer.getByText("No matching assets for this view.").first()).toBeVisible();
  await search.fill("lambda");
  await expect(drawer.getByRole("button", { name: /lambda/i }).first()).toBeVisible();
});

test("auto-fix on an empty diagram is harmless", async ({ page }) => {
  await page.goto("/");
  await waitForStudioReady(page);
  await runCommand(page, "Auto-fix");
  await expect(page.locator(".crash-recovery")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
});
